/**
 * Mapping Elf — Elevation Profile
 * Queries Open-Meteo Elevation API and renders Chart.js profile
 */
import { Chart, registerables } from 'chart.js';
import { samplePoints, cumulativeDistances, formatDistance, formatElevation, interpolateRouteColor, interpolateRouteColorRgb, interpolateReturnColor, interpolateReturnColorRgb } from './utils.js';
import { translatePhrase } from './i18n.js';

Chart.register(...registerables);

const ELEVATION_API = 'https://api.open-meteo.com/v1/elevation';

export class ElevationProfile {
  constructor(canvasId, emptyStateId, onHover, onMarkerClick) {
    this.canvas = document.getElementById(canvasId);
    this.emptyState = document.getElementById(emptyStateId);
    this.onHover = onHover;
    this.onMarkerClick = onMarkerClick || null;
    this.chart = null;
    this.elevations = [];
    this.distances = [];
    this.points = [];
    this._markers = []; // [{cumDistM, label, colIdx, isWaypoint}]
    this.isRoundTrip = false;
    this.turnaroundFrac = null; // 0-1 fraction where outbound ends; null = no split
    this.isCollapsed = false;
    this.zoomMin = 0;
    this.zoomMax = 0;
    this.yZoomMin = null;
    this.yZoomMax = null;
    this.chartHeightScale = 1;
    this._baseChartHeight = null;
    this._interactionAbort = null;
    this._activePointers = new Map();
    this._lastPinchDistance = null;
    this._lastPinchSpans = null;
    this._pinchStartSpans = null;
    this._pinchAxis = null;
    this._isPanning = false;
    this._panPointerId = null;
    this._panStartX = 0;
    this._panStartMin = 0;
    this._panStartMax = 0;
    this._suppressNextClick = false;
  }

  toggleCollapse() {
    this.isCollapsed = !this.isCollapsed;
    const container = this.canvas?.closest?.('.elevation-chart-container');
    if (container && this.isCollapsed) container.style.height = '';
    if (container && !this.isCollapsed) this._applyChartHeightScale();
    this._renderChart();
  }

  /** Programmatically show the chart tooltip/crosshair at a sampled point index */
  showCrosshairAtIndex(idx) {
    if (!this.chart || idx < 0 || idx >= this.elevations.length) return;
    const meta = this.chart.getDatasetMeta(0);
    const pt = meta.data[idx];
    if (!pt) return;
    this.chart.tooltip.setActiveElements([{ datasetIndex: 0, index: idx }], { x: pt.x, y: pt.y });
    this.chart.update('active');
  }

  /** Pan the horizontal zoom window so a sampled point is as centered as possible. */
  centerHorizontallyAtIndex(idx) {
    if (!this.chart || idx < 0 || idx >= this.elevations.length || !this._isHorizontallyZoomed()) return;

    const span = this.zoomMax - this.zoomMin;
    const range = this._normalizeZoomRange(idx - span / 2, idx + span / 2);
    this.zoomMin = range.min;
    this.zoomMax = range.max;
    this.chart.options.scales.x.min = this.zoomMin;
    this.chart.options.scales.x.max = this.zoomMax;
    this.chart.update('none');
  }

  /** Hide the programmatic crosshair */
  hideCrosshair() {
    if (!this.chart) return;
    this.chart.tooltip.setActiveElements([], { x: 0, y: 0 });
    this.chart.update('none');
  }

  /** Set waypoint/intermediate markers to draw on the chart */
  setWaypointMarkers(markers) {
    this._markers = markers || [];
    if (this.chart) this.chart.update('none');
  }

  /** Interpolate elevation at a given cumulative distance (metres) */
  _interpolateElevAtCumM(cumM) {
    const D = this.distances;
    const E = this.elevations;
    if (!D.length || !E.length) return 0;
    if (cumM <= D[0]) return E[0] ?? 0;
    for (let i = 1; i < D.length; i++) {
      if (D[i] >= cumM) {
        const span = D[i] - D[i - 1];
        const f = span > 0 ? (cumM - D[i - 1]) / span : 0;
        return E[i - 1] + f * (E[i] - E[i - 1]);
      }
    }
    return E[E.length - 1] ?? 0;
  }

  /**
   * Fetch elevations for route points and render chart
   * @param {Array} routeCoords
   * @param {boolean} [isRoundTrip=false]
   */
  async update(routeCoords, isRoundTrip = false, turnaroundLatLng = null) {
    this.isRoundTrip = isRoundTrip;
    if (!routeCoords || routeCoords.length < 2) {
      this.turnaroundFrac = null;
      this.clear();
      return { ascent: 0, descent: 0, maxElev: 0, minElev: 0 };
    }

    // Sample points to limit API calls
    this.points = samplePoints(routeCoords, 80);

    // Batch query (Open-Meteo supports up to 100 coordinates)
    const lats = this.points.map((p) => p[0].toFixed(4)).join(',');
    const lngs = this.points.map((p) => p[1].toFixed(4)).join(',');

    try {
      const resp = await fetch(`${ELEVATION_API}?latitude=${lats}&longitude=${lngs}`);
      if (!resp.ok) throw new Error(`Elevation API error: ${resp.status}`);
      const data = await resp.json();
      this.elevations = data.elevation || [];
    } catch (err) {
      console.warn('Elevation API failed:', err.message);
      // Fallback: zero elevations
      this.elevations = this.points.map(() => 0);
    }

    // Calculate cumulative distances
    this.distances = cumulativeDistances(this.points);
    this.turnaroundFrac = this._computeTurnaroundFrac(turnaroundLatLng);
    this._resetHorizontalZoom();
    this._resetVerticalZoom();

    // Calculate stats
    const stats = this._calcStats();

    // Render chart
    this._renderChart();

    return stats;
  }

  /** Find the fraction along the sampled polyline closest to turnaround latlng. */
  _computeTurnaroundFrac(turnaroundLatLng) {
    if (!turnaroundLatLng || !this.points || this.points.length < 3) return null;
    const [tlat, tlng] = turnaroundLatLng;
    let minD = Infinity, minI = -1;
    for (let i = 1; i < this.points.length - 1; i++) {
      const d = (this.points[i][0] - tlat) ** 2 + (this.points[i][1] - tlng) ** 2;
      if (d < minD) { minD = d; minI = i; }
    }
    if (minI < 0) return null;
    const total = this.distances[this.distances.length - 1] || 0;
    if (total <= 0) return null;
    const f = this.distances[minI] / total;
    return (f > 0.01 && f < 0.99) ? f : null;
  }

  /**
   * Update chart with pre-fetched elevation data (no API call)
   * @param {Array} sampledCoords
   * @param {Array} elevations
   * @param {boolean} [isRoundTrip=false]
   */
  updateWithData(sampledCoords, elevations, isRoundTrip = false, turnaroundLatLng = null) {
    if (!sampledCoords || sampledCoords.length < 2) {
      this.turnaroundFrac = null;
      this.clear();
      return;
    }

    this.isRoundTrip = isRoundTrip;
    this.points = sampledCoords;
    this.elevations = elevations;
    this.distances = cumulativeDistances(this.points);
    this.turnaroundFrac = this._computeTurnaroundFrac(turnaroundLatLng);
    this._resetHorizontalZoom();
    this._resetVerticalZoom();
    this._renderChart();
  }

  clear() {
    if (this.chart) {
      this.chart.destroy();
      this.chart = null;
    }
    this._unbindInteractions();
    this.elevations = [];
    this.distances = [];
    this.points = [];
    this._markers = [];
    this._resetHorizontalZoom();
    this._resetVerticalZoom();
    this.emptyState.classList.remove('hidden');
  }

  _resetHorizontalZoom() {
    this.zoomMin = 0;
    this.zoomMax = Math.max(0, this.elevations.length - 1);
  }

  _fullYRange() {
    const values = this.elevations.filter((e) => Number.isFinite(e));
    if (!values.length) return { min: 0, max: 1 };

    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) {
      min -= 10;
      max += 10;
    }

    const pad = Math.max(8, (max - min) * 0.08);
    return { min: min - pad, max: max + pad };
  }

  _resetVerticalZoom() {
    const range = this._fullYRange();
    this.yZoomMin = range.min;
    this.yZoomMax = range.max;
    this.chartHeightScale = 1;
    this._applyChartHeightScale();
  }

  _normalizeYRange(min, max) {
    const full = this._fullYRange();
    const fullSpan = Math.max(1, full.max - full.min);
    const minSpan = Math.max(10, fullSpan * 0.12);
    const maxSpan = fullSpan * 4;
    const span = Math.max(minSpan, Math.min(maxSpan, max - min));
    const center = Number.isFinite((min + max) / 2) ? (min + max) / 2 : (full.min + full.max) / 2;

    return {
      min: center - span / 2,
      max: center + span / 2,
    };
  }

  _valueFromCanvasY(clientY) {
    if (!this.chart) return (this.yZoomMin + this.yZoomMax) / 2;
    const area = this.chart.chartArea;
    if (!area || area.bottom <= area.top) return (this.yZoomMin + this.yZoomMax) / 2;

    const rect = this.canvas.getBoundingClientRect();
    const y = Math.max(area.top, Math.min(area.bottom, clientY - rect.top));
    const frac = (area.bottom - y) / (area.bottom - area.top);
    return this.yZoomMin + frac * (this.yZoomMax - this.yZoomMin);
  }

  _applyChartHeightScale() {
    const container = this.canvas?.closest?.('.elevation-chart-container');
    if (!container || this.isCollapsed) return;
    if (!this._baseChartHeight) this._baseChartHeight = container.getBoundingClientRect().height || 140;

    const nextHeight = Math.round(this._baseChartHeight * this.chartHeightScale);
    container.style.height = `${nextHeight}px`;
    requestAnimationFrame(() => this.chart?.resize());
  }

  _minZoomSpan() {
    const count = this.elevations.length;
    if (count <= 2) return Math.max(1, count - 1);
    return Math.min(Math.max(4, Math.round(count * 0.08)), count - 1);
  }

  _normalizeZoomRange(min, max) {
    const last = Math.max(0, this.elevations.length - 1);
    if (last <= 0) return { min: 0, max: last };

    const minSpan = this._minZoomSpan();
    const span = Math.max(minSpan, Math.min(last, max - min));
    const center = Number.isFinite((min + max) / 2) ? (min + max) / 2 : last / 2;
    let nextMin = center - span / 2;
    let nextMax = center + span / 2;

    if (nextMin < 0) {
      nextMax -= nextMin;
      nextMin = 0;
    }
    if (nextMax > last) {
      nextMin -= nextMax - last;
      nextMax = last;
    }

    return {
      min: Math.max(0, nextMin),
      max: Math.min(last, nextMax),
    };
  }

  _applyHorizontalZoom(factor, centerIndex) {
    if (!this.chart || this.isCollapsed || this.elevations.length < 3) return;

    const last = this.elevations.length - 1;
    const currentMin = Number.isFinite(this.zoomMin) ? this.zoomMin : 0;
    const currentMax = Number.isFinite(this.zoomMax) ? this.zoomMax : last;
    const span = Math.max(1, currentMax - currentMin);
    const boundedCenter = Math.max(currentMin, Math.min(currentMax, centerIndex));
    const ratio = span > 0 ? (boundedCenter - currentMin) / span : 0.5;
    const nextSpan = span * factor;
    const range = this._normalizeZoomRange(
      boundedCenter - nextSpan * ratio,
      boundedCenter + nextSpan * (1 - ratio),
    );

    this.zoomMin = range.min;
    this.zoomMax = range.max;
    this.chart.options.scales.x.min = this.zoomMin;
    this.chart.options.scales.x.max = this.zoomMax;
    this.chart.update('none');
  }

  _applyVerticalZoom(factor, centerValue) {
    if (!this.chart || this.isCollapsed || this.elevations.length < 2) return;

    const range = this._fullYRange();
    this.yZoomMin = range.min;
    this.yZoomMax = range.max;
    this.chartHeightScale = Math.max(0.7, Math.min(1.8, this.chartHeightScale / factor));
    this.chart.options.scales.y.min = this.yZoomMin;
    this.chart.options.scales.y.max = this.yZoomMax;
    this._applyChartHeightScale();
    this.chart.update('none');
  }

  _indexFromCanvasX(clientX) {
    if (!this.chart) return 0;
    const area = this.chart.chartArea;
    if (!area || area.right <= area.left) return (this.zoomMin + this.zoomMax) / 2;

    const rect = this.canvas.getBoundingClientRect();
    const x = Math.max(area.left, Math.min(area.right, clientX - rect.left));
    const frac = (x - area.left) / (area.right - area.left);
    return this.zoomMin + frac * (this.zoomMax - this.zoomMin);
  }

  _isPointerOverYAxis(clientX) {
    if (!this.chart) return false;
    const area = this.chart.chartArea;
    if (!area) return false;

    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    return x >= 0 && x <= area.left;
  }

  _unbindInteractions() {
    this._interactionAbort?.abort();
    this._interactionAbort = null;
    this._activePointers.clear();
    this._lastPinchDistance = null;
    this._lastPinchSpans = null;
    this._pinchStartSpans = null;
    this._pinchAxis = null;
    this._isPanning = false;
    this._panPointerId = null;
  }

  _isHorizontallyZoomed() {
    return this.elevations.length > 2 && (this.zoomMax - this.zoomMin) < (this.elevations.length - 1) - 0.01;
  }

  _applyHorizontalPan(deltaPx) {
    if (!this.chart || this.isCollapsed || !this._isHorizontallyZoomed()) return;
    const area = this.chart.chartArea;
    if (!area || area.right <= area.left) return;

    const span = this._panStartMax - this._panStartMin;
    const indexDelta = (deltaPx / (area.right - area.left)) * span;
    const range = this._normalizeZoomRange(this._panStartMin - indexDelta, this._panStartMax - indexDelta);

    this.zoomMin = range.min;
    this.zoomMax = range.max;
    this.chart.options.scales.x.min = this.zoomMin;
    this.chart.options.scales.x.max = this.zoomMax;
    this.chart.update('none');
  }

  _bindZoomInteractions() {
    this._unbindInteractions();
    if (!this.canvas) return;

    const controller = new AbortController();
    const { signal } = controller;
    this._interactionAbort = controller;

    this.canvas.addEventListener('wheel', (e) => {
      if (!this.chart || this.isCollapsed || this.elevations.length < 3) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 0.82 : 1.22;
      if (this._isPointerOverYAxis(e.clientX)) {
        this._applyVerticalZoom(factor, this._valueFromCanvasY(e.clientY));
      } else {
        this._applyHorizontalZoom(factor, this._indexFromCanvasX(e.clientX));
      }
    }, { passive: false, signal });

    const pinchDistance = () => {
      const pointers = [...this._activePointers.values()];
      if (pointers.length < 2) return null;
      return Math.hypot(pointers[0].clientX - pointers[1].clientX, pointers[0].clientY - pointers[1].clientY);
    };

    const pinchCenterX = () => {
      const pointers = [...this._activePointers.values()];
      if (pointers.length < 2) return null;
      return (pointers[0].clientX + pointers[1].clientX) / 2;
    };

    const pinchCenterY = () => {
      const pointers = [...this._activePointers.values()];
      if (pointers.length < 2) return null;
      return (pointers[0].clientY + pointers[1].clientY) / 2;
    };

    const pinchSpans = () => {
      const pointers = [...this._activePointers.values()];
      if (pointers.length < 2) return null;
      return {
        x: Math.max(16, Math.abs(pointers[0].clientX - pointers[1].clientX)),
        y: Math.max(16, Math.abs(pointers[0].clientY - pointers[1].clientY)),
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this._activePointers.set(e.pointerId, e);
      if (e.pointerType === 'touch' && this._activePointers.size >= 2) {
        e.preventDefault();
        this._isPanning = false;
        this._panPointerId = null;
        this._lastPinchDistance = pinchDistance();
        this._lastPinchSpans = pinchSpans();
        this._pinchStartSpans = this._lastPinchSpans;
        this._pinchAxis = null;
        this.canvas.setPointerCapture?.(e.pointerId);
        return;
      }

      if (!this.chart || this.isCollapsed || e.button > 0) return;
      this._isPanning = true;
      this._panPointerId = e.pointerId;
      this._panStartX = e.clientX;
      this._panStartMin = this.zoomMin;
      this._panStartMax = this.zoomMax;
      this.canvas.setPointerCapture?.(e.pointerId);
      if (this._isHorizontallyZoomed()) this.canvas.style.cursor = 'grabbing';
    }, { passive: false, signal });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && this._activePointers.has(e.pointerId)) {
        this._activePointers.set(e.pointerId, e);
        if (this._activePointers.size >= 2) {
          e.preventDefault();
          const distance = pinchDistance();
          const centerX = pinchCenterX();
          const centerY = pinchCenterY();
          const spans = pinchSpans();
          if (!distance || !centerX || !centerY || !spans || !this._lastPinchDistance || !this._lastPinchSpans) {
            this._lastPinchDistance = distance;
            this._lastPinchSpans = spans;
            this._pinchStartSpans = spans;
            return;
          }

          if (!this._pinchAxis) {
            const startSpans = this._pinchStartSpans || this._lastPinchSpans;
            const xDelta = Math.abs(Math.log(spans.x / startSpans.x));
            const yDelta = Math.abs(Math.log(spans.y / startSpans.y));
            if (Math.max(xDelta, yDelta) < 0.04) return;
            this._pinchAxis = yDelta > xDelta * 1.6 ? 'y' : 'x';
          }

          if (this._pinchAxis === 'x') {
            this._applyHorizontalZoom(this._lastPinchSpans.x / spans.x, this._indexFromCanvasX(centerX));
          } else {
            this._applyVerticalZoom(this._lastPinchSpans.y / spans.y, this._valueFromCanvasY(centerY));
          }
          this._lastPinchDistance = distance;
          this._lastPinchSpans = spans;
          return;
        }
      }

      if (!this._isPanning || e.pointerId !== this._panPointerId) return;
      const deltaX = e.clientX - this._panStartX;
      if (Math.abs(deltaX) > 3) this._suppressNextClick = true;
      this._applyHorizontalPan(deltaX);
    }, { passive: false, signal });

    const endPan = (e) => {
      if (e.pointerId !== this._panPointerId) return;
      this._isPanning = false;
      this._panPointerId = null;
      this.canvas.releasePointerCapture?.(e.pointerId);
      this.canvas.style.cursor = 'default';
    };

    const removePointer = (e) => {
      if (e.pointerType !== 'touch') return;
      this._activePointers.delete(e.pointerId);
      if (this._activePointers.size < 2) {
        this._lastPinchDistance = null;
        this._lastPinchSpans = null;
        this._pinchStartSpans = null;
        this._pinchAxis = null;
      }
    };

    this.canvas.addEventListener('pointerup', endPan, { signal });
    this.canvas.addEventListener('pointercancel', endPan, { signal });
    this.canvas.addEventListener('pointerup', removePointer, { signal });
    this.canvas.addEventListener('pointercancel', removePointer, { signal });
  }

  _calcStats() {
    let ascent = 0, descent = 0;
    let maxElev = -Infinity, minElev = Infinity;

    for (let i = 0; i < this.elevations.length; i++) {
      const e = this.elevations[i];
      if (e > maxElev) maxElev = e;
      if (e < minElev) minElev = e;
      if (i > 0) {
        const diff = e - this.elevations[i - 1];
        if (diff > 0) ascent += diff;
        else descent += Math.abs(diff);
      }
    }

    const startElev = this.elevations[0] || 0;
    const endElev = this.elevations[this.elevations.length - 1] || 0;
    let turnaroundElev = null;
    if (this.turnaroundFrac != null) {
      const totalDist = this.distances[this.distances.length - 1] || 1;
      const targetDist = totalDist * this.turnaroundFrac;
      turnaroundElev = this._interpolateElevAtCumM(targetDist);
    }

    return {
      ascent: Math.round(ascent),
      descent: Math.round(descent),
      maxElev: maxElev === -Infinity ? 0 : Math.round(maxElev),
      minElev: minElev === Infinity ? 0 : Math.round(minElev),
      startElev: Math.round(startElev),
      endElev: Math.round(endElev),
      turnaroundElev: turnaroundElev != null ? Math.round(turnaroundElev) : null,
    };
  }

  _themeColors() {
    const isLight = typeof document !== 'undefined'
      && document.documentElement.classList.contains('light-theme');
    if (isLight) {
      return {
        labelFill: '#0f172a',
        labelHalo: 'rgba(255, 255, 255, 0.92)',
        dotStroke: '#ffffff',
        tickColor: '#475569',
        gridColor: 'rgba(15, 23, 42, 0.08)',
        borderColor: 'rgba(15, 23, 42, 0.14)',
        tooltipBg: 'rgba(255, 255, 255, 0.96)',
        tooltipText: '#0f172a',
        tooltipBorder: 'rgba(15, 23, 42, 0.14)',
      };
    }
    return {
      labelFill: 'rgba(241, 245, 249, 0.95)',
      labelHalo: 'rgba(15, 17, 23, 0.78)',
      dotStroke: 'rgba(255, 255, 255, 0.85)',
      tickColor: '#9ca3af',
      gridColor: 'rgba(255, 255, 255, 0.05)',
      borderColor: 'rgba(255, 255, 255, 0.08)',
      tooltipBg: 'rgba(22, 24, 34, 0.94)',
      tooltipText: '#f1f5f9',
      tooltipBorder: 'rgba(255, 255, 255, 0.12)',
    };
  }

  refreshTheme() {
    if (!this.chart) return;
    const theme = this._themeColors();
    const tooltip = this.chart.options.plugins?.tooltip;
    if (tooltip) {
      tooltip.backgroundColor = theme.tooltipBg;
      tooltip.titleColor = theme.tooltipText;
      tooltip.bodyColor = theme.tooltipText;
      tooltip.borderColor = theme.tooltipBorder;
    }
    ['x', 'y'].forEach((axisKey) => {
      const axis = this.chart.options.scales?.[axisKey];
      if (!axis) return;
      if (axis.title) axis.title.color = theme.tickColor;
      if (axis.ticks) axis.ticks.color = theme.tickColor;
      if (axis.grid) axis.grid.color = theme.gridColor;
      if (axis.border) axis.border.color = theme.borderColor;
    });
    this.chart.update('none');
  }

  _truncateCanvasText(ctx, text, maxWidth) {
    const str = String(text || '');
    if (!str || ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  _renderChart() {
    this.emptyState.classList.add('hidden');

    if (this.chart) {
      this.chart.destroy();
    }
    this._unbindInteractions();

    const labels = this.distances.map((d) => (d / 1000).toFixed(1));
    const ctx = this.canvas.getContext('2d');
    const theme = this._themeColors();

    // Gradient fill
    const gradient = ctx.createLinearGradient(0, 0, 0, 160);
    gradient.addColorStop(0, 'rgba(110, 231, 183, 0.4)');
    gradient.addColorStop(1, 'rgba(59, 130, 246, 0.05)');

    // Plugin: draw waypoint / intermediate markers on the chart
    const self = this;
    const isCompactViewport = () => (
      typeof window !== 'undefined' && (window.innerWidth <= 640 || window.innerHeight <= 500)
    );
    const isLandscapeCompactViewport = () => (
      typeof window !== 'undefined' && window.innerHeight <= 500 && window.innerWidth > window.innerHeight
    );
    const boxesOverlap = (a, b, pad = 0) => (
      a.x1 - pad < b.x2 &&
      a.x2 + pad > b.x1 &&
      a.y1 - pad < b.y2 &&
      a.y2 + pad > b.y1
    );

    const markerPlugin = {
      id: 'wpMarkers',
      afterDraw(chart) {
        const markers = self._markers;
        if (!markers || markers.length === 0) return;
        const { ctx: c, chartArea: { top, bottom, left, right }, scales } = chart;
        const totalM = self.distances[self.distances.length - 1] || 1;
        const markerTheme = self._themeColors();
        const isCompactChart = isCompactViewport();
        const isLandscapeChart = isLandscapeCompactViewport();
        const meta = chart.getDatasetMeta(0);

        // Pass 1: resolve positions, draw vertical guide lines and curve dots
        const resolved = [];
        let lastGuideX = -Infinity;
        markers.forEach((m, idx) => {
          let xPx, yPx, xFrac;
          const ptMeta = m.dataIdx != null ? meta.data[m.dataIdx] : null;
          xFrac = Math.max(0, Math.min(1, m.cumDistM / totalM));
          if (ptMeta) {
            xPx = ptMeta.x;
            yPx = ptMeta.y;
          } else {
            const dIdx = self.distances.findIndex((d) => d >= m.cumDistM);
            xPx = scales.x.getPixelForValue(dIdx >= 0 ? dIdx : self.distances.length - 1);
            const elev = self.isCollapsed ? 0 : self._interpolateElevAtCumM(m.cumDistM);
            yPx = scales.y.getPixelForValue(elev);
          }
          if (xPx < left - 8 || xPx > right + 8) return;

          let rgb;
          if (self.turnaroundFrac != null && xFrac > self.turnaroundFrac) {
            const denom = 1 - self.turnaroundFrac;
            const tRet = denom > 0 ? (xFrac - self.turnaroundFrac) / denom : 0;
            rgb = interpolateReturnColorRgb(Math.max(0, Math.min(1, tRet)));
          } else if (self.turnaroundFrac != null) {
            const tOut = self.turnaroundFrac > 0 ? xFrac / self.turnaroundFrac : 0;
            rgb = interpolateRouteColorRgb(Math.max(0, Math.min(1, tOut)));
          } else {
            const tColor = self.isRoundTrip ? 1 - Math.abs(2 * xFrac - 1) : xFrac;
            rgb = interpolateRouteColorRgb(tColor);
          }
          const baseColor = `rgb(${rgb.r},${rgb.g},${rgb.b})`;
          const lineColor = `rgba(${rgb.r},${rgb.g},${rgb.b},0.5)`;
          const r = m.isWaypoint ? 5 : 3.5;

          c.save();
          const drawGuide = !isCompactChart || m.isWaypoint || (xPx - lastGuideX >= 14);
          if (drawGuide) {
            c.strokeStyle = lineColor;
            c.lineWidth = 1;
            c.setLineDash([3, 3]);
            c.beginPath();
            c.moveTo(xPx, top);
            c.lineTo(xPx, bottom);
            c.stroke();
            c.setLineDash([]);
            lastGuideX = xPx;
          }

          c.fillStyle = baseColor;
          c.beginPath();
          c.arc(xPx, yPx, r, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = markerTheme.dotStroke;
          c.lineWidth = 1.5;
          c.stroke();
          c.restore();

          resolved.push({ m, idx, xPx, yPx, r });
        });

        if (self.isCollapsed || resolved.length === 0) return;

        // Pass 2: draw weather icons and waypoint labels with collision avoidance
        const placedIconBoxes = [];
        const placedLabelBoxes = [];

        // On landscape phones .route-summary-bar is hidden, so #bp-view-toggle
        // sits over the chart canvas edge. Reserve its footprint if overlapping.
        const toggleEl = typeof document !== 'undefined' ? document.getElementById('bp-view-toggle') : null;
        if (toggleEl && chart.canvas) {
          const tRect = toggleEl.getBoundingClientRect();
          const cRect = chart.canvas.getBoundingClientRect();
          if (tRect.width > 0 && tRect.height > 0 && cRect.width > 0 && cRect.height > 0) {
            const excl = {
              x1: tRect.left - cRect.left - 2,
              y1: tRect.top - cRect.top - 2,
              x2: tRect.right - cRect.left + 2,
              y2: tRect.bottom - cRect.top + 2,
            };
            if (excl.x1 < cRect.width && excl.x2 > 0 && excl.y1 < cRect.height && excl.y2 > 0) {
              placedIconBoxes.push(excl);
              placedLabelBoxes.push(excl);
            }
          }
        }

        const isEndpoint = (idx) => idx === 0 || idx === markers.length - 1;
        const prioritized = [...resolved].sort((a, b) => {
          const pa = isEndpoint(a.idx) ? 0 : (a.m.isWaypoint ? 1 : 2);
          const pb = isEndpoint(b.idx) ? 0 : (b.m.isWaypoint ? 1 : 2);
          return pa - pb || a.idx - b.idx;
        });

        const iconSize = isCompactChart ? 13 : 16;
        const labelFont = isCompactChart
          ? 'bold 9.5px Inter, "Noto Sans TC", sans-serif'
          : 'bold 10.5px Inter, "Noto Sans TC", sans-serif';
        const labelMaxW = isLandscapeChart ? 56 : 66;

        prioritized.forEach(({ m, xPx, yPx, r }) => {
          c.save();
          c.textBaseline = 'bottom';

          let drewOwnIcon = false;
          let ownIconBox = null;
          if (m.weatherIcon) {
            const iconY = yPx - r - (isCompactChart ? 3 : 5);
            const iconBox = {
              x1: xPx - iconSize / 2 - 2,
              y1: iconY - iconSize,
              x2: xPx + iconSize / 2 + 2,
              y2: iconY,
            };
            if (!isCompactChart || !placedIconBoxes.some((b) => boxesOverlap(iconBox, b, 1))) {
              c.textAlign = 'center';
              c.font = `${iconSize}px serif`;
              c.fillStyle = markerTheme.labelFill;
              c.fillText(m.weatherIcon, xPx, iconY);
              placedIconBoxes.push(iconBox);
              drewOwnIcon = true;
              ownIconBox = iconBox;
            }
          }

          if (m.isWaypoint && m.label) {
            c.font = labelFont;
            const rawLabel = translatePhrase(m.label);
            const labelText = isCompactChart
              ? self._truncateCanvasText(c, rawLabel, labelMaxW)
              : rawLabel;
            let edgeAlign = xPx < left + 28 ? 'left' : xPx > right - 28 ? 'right' : 'center';
            let textX = edgeAlign === 'left'
              ? Math.max(left + 2, xPx)
              : edgeAlign === 'right'
                ? Math.min(right - 2, xPx)
                : xPx;
            const yOffset = drewOwnIcon ? r + (isCompactChart ? 18 : 22) : r + (isCompactChart ? 4 : 5);
            let labelY = yPx - yOffset;
            if (isLandscapeChart && drewOwnIcon && ownIconBox && labelY < 11) {
              labelY = Math.max(11, ownIconBox.y2 - 1);
              if (xPx < right - labelMaxW - iconSize) {
                edgeAlign = 'left';
                textX = ownIconBox.x2 + 2;
              } else {
                edgeAlign = 'right';
                textX = ownIconBox.x1 - 2;
              }
            }
            const textW = c.measureText(labelText).width;
            const labelLeft = edgeAlign === 'left'
              ? textX
              : edgeAlign === 'right'
                ? textX - textW
                : textX - textW / 2;
            const labelBox = {
              x1: labelLeft - 3,
              y1: labelY - 11,
              x2: labelLeft + textW + 3,
              y2: labelY + 1,
            };

            const collidesLabel = isCompactChart && placedLabelBoxes.some((b) => boxesOverlap(labelBox, b, 2));
            const collidesOtherIcon = isCompactChart
              && placedIconBoxes.some((b) => b !== ownIconBox && boxesOverlap(labelBox, b, 1));
            if (!collidesLabel && !collidesOtherIcon) {
              c.textAlign = edgeAlign;
              c.lineJoin = 'round';
              c.strokeStyle = markerTheme.labelHalo;
              c.lineWidth = 3;
              c.strokeText(labelText, textX, labelY);
              c.fillStyle = markerTheme.labelFill;
              c.fillText(labelText, textX, labelY);
              placedLabelBoxes.push(labelBox);
            }
          }

          c.restore();
        });
      },
    };

    // Canvas gradient plugin: horizontal linear gradient teal→sky→amber→red
    // For round-trip: symmetric teal→red→teal
    const lineGradientPlugin = {
      id: 'lineGradient',
      beforeDatasetsDraw(chart) {
        const { chartArea, ctx: c } = chart;
        if (!chartArea) return;
        const g = c.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
        if (self.turnaroundFrac != null) {
          // Outbound spring-green→amber→orange-red→magenta→purple up to turnaround, then purple→deep-sea→sky blue→aqua
          const tf = self.turnaroundFrac;
          g.addColorStop(0, 'rgb(0,255,127)');
          g.addColorStop(tf * 0.25, 'rgb(255,191,0)');
          g.addColorStop(tf * 0.5, 'rgb(255,69,0)');
          g.addColorStop(tf * 0.75, 'rgb(216,27,96)');
          g.addColorStop(tf, 'rgb(111,66,193)');
          g.addColorStop(tf + (1 - tf) * 0.33, 'rgb(0,123,255)');
          g.addColorStop(tf + (1 - tf) * 0.66, 'rgb(0,191,255)');
          g.addColorStop(1, 'rgb(0,255,255)');
        } else if (self.isRoundTrip) {
          // Symmetric fallback
          g.addColorStop(0, 'rgb(0,255,127)');
          g.addColorStop(0.125, 'rgb(255,191,0)');
          g.addColorStop(0.25, 'rgb(255,69,0)');
          g.addColorStop(0.375, 'rgb(216,27,96)');
          g.addColorStop(0.5, 'rgb(111,66,193)');
          g.addColorStop(0.625, 'rgb(0,123,255)');
          g.addColorStop(0.75, 'rgb(0,191,255)');
          g.addColorStop(0.875, 'rgb(0,255,255)');
          g.addColorStop(1, 'rgb(0,255,127)');
        } else {
          g.addColorStop(0, 'rgb(0,255,127)');
          g.addColorStop(0.25, 'rgb(255,191,0)');
          g.addColorStop(0.5, 'rgb(255,69,0)');
          g.addColorStop(0.75, 'rgb(216,27,96)');
          g.addColorStop(1, 'rgb(111,66,193)');
        }
        chart.data.datasets[0].borderColor = g;
      },
    };

    const isCompact = isCompactViewport();
    const isLandscapeCompact = isLandscapeCompactViewport();

    this.chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            data: this.isCollapsed ? this.elevations.map(() => 0) : this.elevations,
            fill: !this.isCollapsed,
            backgroundColor: gradient,
            borderColor: '#6ee7b7',
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 0,
            tension: 0.3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: {
          padding: this.isCollapsed
            ? { top: 0, bottom: 0, left: -5, right: -5 }
            : (isLandscapeCompact
              ? { top: 24, bottom: 2, left: 8, right: 10 }
              : (isCompact
                ? { top: 34, bottom: 2, left: 10, right: 12 }
                : { top: 45, bottom: 4, left: 20, right: 20 }))
        },
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: !this.isCollapsed,
            backgroundColor: theme.tooltipBg,
            titleColor: theme.tooltipText,
            bodyColor: theme.tooltipText,
            borderColor: theme.tooltipBorder,
            borderWidth: 1,
            titleFont: { family: 'Inter', size: 11 },
            bodyFont: { family: 'Inter', size: 12, weight: '600' },
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              title: (items) => {
                const item = items[0];
                const marker = self._markers.find(m => m.dataIdx === item.dataIndex);
                if (marker && marker.label) return `${translatePhrase(marker.label)} (${item.label} km)`;
                return `距離: ${item.label} km`;
              },
              label: (item) => `海拔: ${formatElevation(this.elevations[item.dataIndex])}`,
            },
          },
          wpMarkers: {}, // enable local plugin
        },
        scales: {
          x: {
            display: !this.isCollapsed,
            min: this.zoomMin,
            max: this.zoomMax,
            title: { display: !isCompact, text: 'km', color: theme.tickColor, font: { size: 10 } },
            ticks: { color: theme.tickColor, font: { size: 9 }, maxTicksLimit: isCompact ? 5 : 8 },
            grid: { color: theme.gridColor },
            border: { color: theme.borderColor },
          },
          y: {
            display: !this.isCollapsed,
            min: this.yZoomMin,
            max: this.yZoomMax,
            title: { display: !isCompact, text: 'm', color: theme.tickColor, font: { size: 10 } },
            ticks: { color: theme.tickColor, font: { size: 9 }, maxTicksLimit: 5 },
            grid: { color: theme.gridColor },
            border: { color: theme.borderColor },
          },
        },
        // We move click handling to a native listener to ensure clicks in 
        // padding areas (where weather icons live) are always caught.
        onClick: null,
        onHover: (event, elements, chart) => {
          if (elements.length > 0 && self.onHover) {
            const idx = elements[0].index;
            if (idx < self.points.length) {
              const maxDist = self.distances[self.distances.length - 1] || 1;
              const cumM = self.distances[idx] || 0;
              const xFrac = Math.max(0, Math.min(1, cumM / maxDist));
              let color;
              if (self.turnaroundFrac != null && xFrac > self.turnaroundFrac) {
                const denom = 1 - self.turnaroundFrac;
                const tRet = denom > 0 ? (xFrac - self.turnaroundFrac) / denom : 0;
                color = interpolateReturnColor(Math.max(0, Math.min(1, tRet)));
              } else if (self.turnaroundFrac != null) {
                const tOut = self.turnaroundFrac > 0 ? xFrac / self.turnaroundFrac : 0;
                color = interpolateRouteColor(Math.max(0, Math.min(1, tOut)));
              } else {
                const t = self.isRoundTrip ? (1 - Math.abs(2 * xFrac - 1)) : xFrac;
                color = interpolateRouteColor(t);
              }
              self.onHover(self.points[idx][0], self.points[idx][1], color);
            }
          }
        },
      },
      plugins: [markerPlugin, lineGradientPlugin],
    });

    this._bindZoomInteractions();

    // Native click listener to capture hits on weather icons in the top padding area
    this.canvas.onclick = (e) => {
      if (self._suppressNextClick) {
        self._suppressNextClick = false;
        return;
      }
      const markers = self._markers;
      if (!markers || markers.length === 0 || !self.onMarkerClick || !self.chart) return;
      const rect = this.canvas.getBoundingClientRect();
      const xPx = e.clientX - rect.left;
      const yPx = e.clientY - rect.top;
      const { left: cLeft, right: cRight } = self.chart.chartArea;
      const { scales } = self.chart;
      const totalM = self.distances[self.distances.length - 1] || 1;
      let closest = null, minDist = 12;
      const meta = self.chart.getDatasetMeta(0);

      markers.forEach((m) => {
        let mxPx, myPx;
        const ptMeta = m.dataIdx != null ? meta.data[m.dataIdx] : null;
        if (ptMeta) {
          mxPx = ptMeta.x;
          myPx = ptMeta.y;
        } else {
          const idx = self.distances.findIndex((d) => d >= m.cumDistM);
          mxPx = scales.x.getPixelForValue(idx >= 0 ? idx : self.distances.length - 1);
          const elev = self.isCollapsed ? 0 : self._interpolateElevAtCumM(m.cumDistM);
          myPx = scales.y.getPixelForValue(elev);
        }
        if (mxPx < cLeft - 8 || mxPx > cRight + 8) return;

        const r = m.isWaypoint ? 5 : 3.5;
        const dDot = Math.sqrt((xPx - mxPx) ** 2 + (yPx - myPx) ** 2);
        let dIcon = Infinity;
        if (m.weatherIcon && !self.isCollapsed) {
          const iyPx = myPx - r - 12;
          dIcon = Math.sqrt((xPx - mxPx) ** 2 + (yPx - iyPx) ** 2);
        }
        const d = Math.min(dDot, dIcon);
        if (d < minDist) {
          minDist = d;
          closest = { colIdx: m.colIdx, isIconClick: dIcon < dDot };
        }
      });
      if (closest) self.onMarkerClick(closest.colIdx, closest.isIconClick);
    };

    // Native mousemove for reliable cursor changes in padding areas
    this.canvas.onmousemove = (e) => {
      if (self._isPanning) return;
      const markers = self._markers;
      if (!markers || markers.length === 0 || !self.chart) {
        this.canvas.style.cursor = self._isHorizontallyZoomed() ? 'grab' : 'default';
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      const xPx = e.clientX - rect.left;
      const yPx = e.clientY - rect.top;
      const { left: cLeft, right: cRight } = self.chart.chartArea;
      const { scales } = self.chart;
      const totalM = self.distances[self.distances.length - 1] || 1;
      const meta = self.chart.getDatasetMeta(0);
      const near = markers.some((m) => {
        let mxPx, myPx;
        const ptMeta = m.dataIdx != null ? meta.data[m.dataIdx] : null;
        if (ptMeta) {
          mxPx = ptMeta.x;
          myPx = ptMeta.y;
        } else {
          const idx = self.distances.findIndex((d) => d >= m.cumDistM);
          mxPx = scales.x.getPixelForValue(idx >= 0 ? idx : self.distances.length - 1);
          const elev = self.isCollapsed ? 0 : self._interpolateElevAtCumM(m.cumDistM);
          myPx = scales.y.getPixelForValue(elev);
        }
        if (mxPx < cLeft - 8 || mxPx > cRight + 8) return false;
        const r = m.isWaypoint ? 5 : 3.5;
        const dDot = Math.sqrt((xPx - mxPx) ** 2 + (yPx - myPx) ** 2);
        let dIcon = Infinity;
        if (m.weatherIcon && !self.isCollapsed) {
          const iyPx = myPx - r - 12;
          dIcon = Math.sqrt((xPx - mxPx) ** 2 + (yPx - iyPx) ** 2);
        }
        return Math.min(dDot, dIcon) < 12;
      });
      this.canvas.style.cursor = near ? 'pointer' : (self._isHorizontallyZoomed() ? 'grab' : 'default');
    };

    // Resize on next frame so the chart fills the container correctly
    // (the bottom panel may not have finished layout when _renderChart is called)
    requestAnimationFrame(() => this.chart?.resize());
  }
}
