/**
 * Elevation profile markers and cross-view highlight / map-centering controller.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import { interpolateReturnColor, interpolateRouteColor } from '../modules/utils.js';
import { appStore } from './appStore.js';

export function createElevationMarkersController(ctx) {
  /**
   * Gradient color for a weather-table point, matching the map polyline:
   *   - return-leg points → red→purple→blue across return cum range
   *   - outbound points (when a return exists) → teal→red across outbound max
   *   - no-return modes → legacy (round-trip folds; straight line linear)
   */
  function _weatherPointGradColor(pt) {
    if (!pt) return interpolateRouteColor(0);

    const pts = ctx.weatherPoints;
    const fwdPts = pts.filter(p => !p.isReturn && typeof p._cum === 'number');
    const outboundMax = fwdPts.length ? Math.max(...fwdPts.map(p => p._cum)) : 0;
    const allPts = pts.filter(p => typeof p._cum === 'number');
    const totalMax = allPts.length ? Math.max(...allPts.map(p => p._cum)) : 0;

    if (pt.isReturn) {
      const tRet = (totalMax > outboundMax)
        ? Math.max(0, Math.min(1, ((pt._cum ?? outboundMax) - outboundMax) / (totalMax - outboundMax)))
        : 0;
      return interpolateReturnColor(tRet);
    }

    const t = outboundMax > 0
      ? Math.max(0, Math.min(1, (pt._cum ?? 0) / outboundMax))
      : 0;

    if (ctx.roundTripMode && !pt.isReturn && !pts.some(p => p.isReturn)) {
      const xFrac = totalMax > 0 ? (pt._cum ?? 0) / totalMax : 0;
      const tFold = 1 - Math.abs(2 * xFrac - 1);
      return interpolateRouteColor(tFold);
    }

    return interpolateRouteColor(t);
  }

  function highlightWeatherColumn(colIdx) {
    const container = document.getElementById('weather-table-container');
    if (!container) return;

    container.querySelectorAll('.wt-col-highlight')
      .forEach(el => {
        el.classList.remove('wt-col-highlight');
        el.style.removeProperty('background-color');
      });

    const pt = ctx.weatherPoints[colIdx];
    let bgStr = '';
    if (pt) {
      const base = _weatherPointGradColor(pt);
      bgStr = base.replace('rgb', 'rgba').replace(')', ', 0.15)');
    }

    const cols = container.querySelectorAll(`[data-idx="${colIdx}"], [data-col="${colIdx}"]`);
    cols.forEach(el => {
      el.classList.add('wt-col-highlight');
      if (bgStr) el.style.setProperty('background-color', bgStr, 'important');
    });
  }

  function centerWeatherColumn(colIdx, behavior = 'smooth') {
    const container = document.getElementById('weather-table-container');
    if (!container) return;

    const scroller = container.closest('.bp-weather-scroll') || container.parentElement;
    if (!scroller) return;

    const th = container.querySelector(`.wt-header-row-label .wt-col-head[data-idx="${colIdx}"]`)
      || container.querySelector(`.wt-col-head[data-idx="${colIdx}"]`)
      || container.querySelector(`[data-col="${colIdx}"]`);
    if (!th) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const thRect = th.getBoundingClientRect();
    const currentLeft = scroller.scrollLeft || 0;
    const targetLeft = currentLeft
      + (thRect.left - scrollerRect.left)
      - (scroller.clientWidth / 2)
      + (thRect.width / 2);
    const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const left = Math.max(0, Math.min(maxLeft, targetLeft));

    if (typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ left, behavior });
    } else {
      scroller.scrollLeft = left;
    }
  }

  /**
   * Compute the safe viewport area inside the map container, excluding the
   * regions occluded by the side-panel (right) and the bottom-panel (bottom).
   */
  function _getMapSafeArea() {
    const map = ctx.mapManager.map;
    const container = map.getContainer();
    const rect = container.getBoundingClientRect();

    const sidePanel = document.getElementById('side-panel');
    const panelOpen = sidePanel?.classList.contains('open');
    const panelRect = panelOpen ? sidePanel.getBoundingClientRect() : null;
    const panelOverlap = panelRect ? Math.max(0, rect.right - panelRect.left) : 0;

    const bottomPanel = document.getElementById('bottom-panel');
    const bpRect = bottomPanel?.getBoundingClientRect();
    const bottomOverlap = bpRect ? Math.max(0, rect.bottom - bpRect.top) : 0;

    const isMobile = rect.width < 768;
    const padX = isMobile ? 12 : 16;
    const padTop = isMobile ? 20 : 16;
    const padBottom = isMobile ? 8 : 12;

    return {
      rect,
      safeLeft: padX,
      safeRight: rect.width - panelOverlap - padX,
      safeTop: padTop,
      safeBottom: rect.height - bottomOverlap - padBottom,
    };
  }

  /**
   * Pan the map so the weather card popup is centred in the safe viewport area.
   */
  function panMapToCenterFullCard(colIdx) {
    const pt = ctx.weatherPoints[colIdx];
    if (!pt) return;
    const map = ctx.mapManager.map;

    const cardEl = document.getElementById(`wc-root-${colIdx}`);
    if (ctx._wcTiledMode || cardEl?.closest('.weather-card-tiled-layer')) return;
    const { rect, safeLeft, safeRight, safeTop, safeBottom } = _getMapSafeArea();
    const safeCenterX = (safeLeft + safeRight) / 2;
    const safeCenterY = (safeTop + safeBottom) / 2;

    if (cardEl && !cardEl.closest('.mobile-weather-card-layer')) {
      const cardRect = cardEl.getBoundingClientRect();
      const cardCenterX = cardRect.left - rect.left + cardRect.width / 2;
      const cardCenterY = cardRect.top - rect.top + cardRect.height / 2;
      const dx = cardCenterX - safeCenterX;
      const dy = cardCenterY - safeCenterY;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      map.panBy([dx, dy], { animate: true, duration: 0.25 });
      return;
    }

    const cardH = cardEl?.offsetHeight || 260;
    const popupOffsetY = pt.isWaypoint ? 24 : 12;

    const targetX = safeCenterX;
    const desiredCardTop = safeCenterY - cardH / 2;
    const cardTop = Math.max(safeTop, desiredCardTop);
    const targetY = cardTop + cardH + popupOffsetY;

    const currentPointPx = map.latLngToContainerPoint([pt.lat, pt.lng]);
    const dx = currentPointPx.x - targetX;
    const dy = currentPointPx.y - targetY;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    map.panBy([dx, dy], { animate: true, duration: 0.25 });
  }

  function scheduleWeatherCardCenter(colIdx, options = {}) {
    const center = () => panMapToCenterFullCard(colIdx);
    requestAnimationFrame(() => {
      requestAnimationFrame(center);
    });
    if (options.settle) {
      setTimeout(center, 120);
      setTimeout(center, 280);
    }
  }

  function panMapToVisibleCenter(latlng) {
    const map = ctx.mapManager.map;
    const { safeLeft, safeRight, safeTop, safeBottom } = _getMapSafeArea();
    const targetX = (safeLeft + safeRight) / 2;
    const targetY = (safeTop + safeBottom) / 2;
    const currentPointPx = map.latLngToContainerPoint(latlng);
    const dx = currentPointPx.x - targetX;
    const dy = currentPointPx.y - targetY;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    map.panBy([dx, dy], { animate: true, duration: 0.25 });
  }

  /**
   * Unified highlight: sync weather table, elevation chart, map marker,
   * and side-panel waypoint item for the given weather-column index.
   */
  function highlightPoint(colIdx, toggle = false, options = {}) {
    if (toggle && typeof toggle === 'object') {
      options = toggle;
      toggle = !!options.toggle;
    }
    const pts = ctx.weatherPoints;
    if (colIdx < 0 || colIdx >= pts.length) return;
    const pt = pts[colIdx];

    const container = document.getElementById('weather-table-container');
    const isAlreadyHighlighted = container?.querySelector(`.wt-col-highlight[data-idx="${colIdx}"]`) !== null;
    if (toggle && isAlreadyHighlighted) {
      clearAllHighlights();
      return;
    }

    // 1. Weather table
    highlightWeatherColumn(colIdx);
    centerWeatherColumn(colIdx);

    // 2. Elevation chart
    const sampledPts = ctx.elevationProfile.points;
    if (sampledPts && sampledPts.length > 1 && ctx.currentRouteCoords.length > 1) {
      const fullDist = ctx.getRouteMetrics().totalDistM;
      if (fullDist > 0) {
        const frac = Math.max(0, Math.min(1, (pt._cum || 0) / fullDist));
        const idx = Math.round(frac * (sampledPts.length - 1));
        ctx.elevationProfile.centerHorizontallyAtIndex(idx);
        ctx.elevationProfile.showCrosshairAtIndex(idx);
      }
    }

    // 3. Map marker
    if (pt.isWaypoint && pt.wpIndex !== undefined && !pt.isReturn) {
      ctx.mapManager.highlightWaypoint(pt.wpIndex);
      ctx.mapManager.clearHoverMarker();
    } else if (pt.isWaypoint && pt.isReturn && pt.wpIndex !== undefined) {
      ctx.mapManager.highlightReturnWaypoint(pt.wpIndex);
      ctx.mapManager.clearHoverMarker();
    } else {
      ctx.mapManager.clearWaypointHighlight();
      ctx.mapManager.showHoverMarker(pt.lat, pt.lng, _weatherPointGradColor(pt));
    }

    // 4. Side panel
    const items = ctx.waypointList.querySelectorAll('.waypoint-item');
    items.forEach(el => el.classList.remove('wp-highlight'));
    if (pt.isWaypoint && pt.wpIndex !== undefined) {
      const item = items[pt.wpIndex];
      if (item) {
        item.classList.add('wp-highlight');
        item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    // 5. Weather Card
    document.querySelectorAll('.weather-card.is-highlighted').forEach(el => {
      el.classList.remove('is-highlighted');
      const popup = el.closest('.leaflet-popup');
      if (popup) popup.style.zIndex = '';
      el.closest('.leaflet-marker-icon')?.classList.remove('has-highlighted-weather-card');
    });
    const card = document.getElementById(`wc-root-${colIdx}`);
    if (card) {
      card.classList.add('is-highlighted');
      const popup = card.closest('.leaflet-popup');
      if (popup) popup.style.zIndex = '1000';
      card.closest('.leaflet-marker-icon')?.classList.add('has-highlighted-weather-card');
      if (ctx._wcTiledMode && card.closest('#weather-card-tiled-layer')) {
        ctx.mapManager.setTiledWeatherCardActive(colIdx);
        if (options.scrollTiledCard !== false) {
          ctx.mapManager.scrollTiledWeatherCardIntoView(colIdx, 'smooth');
        }
      }
    }

    // 6. Map Centering
    if (ctx._wcTiledMode) {
      if (ctx.waypointCentering && options.centerMap !== false) {
        panMapToVisibleCenter([pt.lat, pt.lng]);
      }
      if (pt.isWaypoint && pt.wpIndex !== undefined) {
        ctx.syncToolsToSelectedWaypoint(pt.wpIndex, !!pt.isReturn);
      }
      return;
    }
    const cardMode = ctx._wcStates.get(colIdx);
    if (ctx.waypointCentering && cardMode === 'full' && options.centerFullCard !== false) {
      scheduleWeatherCardCenter(colIdx, { settle: true });
      return;
    }
    const shouldCenterMap = options.centerMap === true || (options.centerMap !== false && !cardMode);
    if (ctx.waypointCentering && shouldCenterMap) {
      panMapToVisibleCenter([pt.lat, pt.lng]);
    }
    if (pt.isWaypoint && pt.wpIndex !== undefined) {
      ctx.syncToolsToSelectedWaypoint(pt.wpIndex, !!pt.isReturn);
    }
  }

  /** Remove all cross-view highlights. */
  function clearAllHighlights() {
    document.querySelectorAll('.wt-col-highlight').forEach(el => {
      el.classList.remove('wt-col-highlight');
      el.style.removeProperty('background-color');
    });
    document.querySelectorAll('.waypoint-item.wp-highlight').forEach(el => el.classList.remove('wp-highlight'));
    document.querySelectorAll('.weather-card.is-highlighted').forEach(el => {
      el.classList.remove('is-highlighted');
      const popup = el.closest('.leaflet-popup');
      if (popup) popup.style.zIndex = '';
      el.closest('.leaflet-marker-icon')?.classList.remove('has-highlighted-weather-card');
    });
    ctx.mapManager.clearWaypointHighlight();
    ctx.mapManager.clearHoverMarker();
    ctx.elevationProfile.hideCrosshair();
    ctx.updateMapCenterVariables();
  }

  function updateElevationMarkers() {
    const pts = ctx.weatherPoints;
    if (pts.length === 0 || ctx.currentRouteCoords.length < 2) {
      ctx.elevationProfile.setWaypointMarkers([]);
      appStore.patch('elevationMarkers', {
        count: 0,
        showWpIcon: !!ctx.showWpIcon,
        showImIcon: !!ctx.showImIcon,
      });
      return;
    }
    const sampledPts = ctx.elevationProfile.points;
    const sampledDists = ctx.elevationProfile.distances;
    const fullTotalDist = ctx.getRouteMetrics().totalDistM;

    const markers = [];
    pts.forEach((pt, colIdx) => {
      if (pt.isWaypoint || ctx.segmentIntervalKm > 0 || ctx.speedIntervalMode) {
        let cumDistM = pt._cum || 0;
        let dataIdx = null;
        if (sampledPts && sampledPts.length > 1 && fullTotalDist > 0) {
          const fraction = Math.max(0, Math.min(1, cumDistM / fullTotalDist));
          dataIdx = Math.round(fraction * (sampledPts.length - 1));
          cumDistM = sampledDists[dataIdx] || 0;
        }

        const schedule = ctx.getWeatherPointSchedule(pt, colIdx);
        const cached = schedule ? ctx.getWeatherCacheData(pt, schedule.date, schedule.hour) : null;
        let weatherIcon = cached?.weatherIcon || ctx.getSavedWeatherCells(pt)?.weather?.split(' ')[0] || null;

        if (pt.isWaypoint && !ctx.showWpIcon) weatherIcon = null;
        if (!pt.isWaypoint && !ctx.showImIcon) weatherIcon = null;

        markers.push({ cumDistM, dataIdx, label: pt.label, colIdx, isWaypoint: pt.isWaypoint, weatherIcon });
      }
    });
    ctx.elevationProfile.setWaypointMarkers(markers);
    appStore.patch('elevationMarkers', {
      count: markers.length,
      showWpIcon: !!ctx.showWpIcon,
      showImIcon: !!ctx.showImIcon,
    });
  }

  return {
    _getMapSafeArea,
    _weatherPointGradColor,
    centerWeatherColumn,
    clearAllHighlights,
    highlightPoint,
    highlightWeatherColumn,
    panMapToCenterFullCard,
    panMapToVisibleCenter,
    scheduleWeatherCardCenter,
    updateElevationMarkers,
  };
}
