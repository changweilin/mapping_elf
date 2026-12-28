/**
 * Drawing board controller — sketch a shape → plan a matching running loop.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import L from 'leaflet';
import { formatDistance, haversineDistance, totalDistance } from '../modules/utils.js';
import { t, translatePhrase } from '../modules/i18n.js';
import { platform } from '../platform/index.js';
import {
  countShapeCorners,
  detectRouteSpurs,
  isExcessiveLegDetour,
  needsDistanceCalibration,
  nextCalibratedTarget,
  planRefinementTs,
  planSpurRetraction,
  ringRouteDeviation,
  rotationCandidates,
  routeOverlapRatio,
  selectStartFractionCandidates,
  selectWaypointTs,
  shapeSimilarity,
  strokeToLatLngRing,
  suggestWaypointCount,
  totalSpurLengthM,
  waypointsFromTs,
} from '../modules/shapeRoutePlanner.js';
import { shapeSolverClient } from '../modules/shapeSolverClient.js';
import { getShapePresetPoints } from '../modules/shapePresets.js';

export function createDrawingBoardController(ctx) {
  // =========== Drawing board: sketch a shape → plan a matching running loop ===========
  // The user draws a freehand shape on a small canvas; the stroke is scaled to a
  // target distance, anchored at the current location (GPS, else map centre) and
  // converted into an O繞 waypoint loop by shapeRoutePlanner.js. The normal
  // routing pipeline then snaps it to runnable roads/paths.
  const shapePanel = document.getElementById('shape-panel');
  const shapeCanvas = document.getElementById('shape-canvas');
  const shapeReadoutEl = document.getElementById('shape-readout');
  const shapeDistanceInput = document.getElementById('shape-distance-input');
  const shapeAngleSelect = document.getElementById('shape-angle-select');
  const shapeTrimSpursInput = document.getElementById('shape-trim-spurs');
  const shapeModeSelect = document.getElementById('shape-mode-select');
  const shapeDirectionSelect = document.getElementById('shape-direction-select');
  const shapePresetChips = document.getElementById('shape-preset-chips');
  const btnShapeTool = document.getElementById('btn-shape-tool');
  const btnShapeUndo = document.getElementById('btn-shape-undo');
  const btnShapeRedo = document.getElementById('btn-shape-redo');
  const btnShapeModeToggle = document.getElementById('btn-shape-mode-toggle');
  const btnShapeGenerate = document.getElementById('btn-shape-generate');
  const btnShapeExportGpx = document.getElementById('btn-shape-export-gpx');
  const btnShapeIterate = document.getElementById('btn-shape-iterate');
  const LS_SHAPE_DISTANCE_KEY = 'mappingElf_shapeRouteDistanceKm';
  const LS_SHAPE_ANGLE_KEY = 'mappingElf_shapeRouteAngleTolDeg';
  const LS_SHAPE_TRIM_KEY = 'mappingElf_shapeRouteTrimSpurs';
  const LS_SHAPE_MODE_KEY = 'mappingElf_shapeRouteMode';
  const LS_SHAPE_DIRECTION_KEY = 'mappingElf_shapeRouteDirection';
  const LS_SHAPE_BOARD_KEY = 'mappingElf_shapeBoard';
  const SHAPE_ANGLE_CHOICES = [0, 15, 30, 45, 90, 360];
  // How many shortlisted orientations get a full solve. Measured: 3 cuts mean
  // orientation regret to 0.29 similarity points, 5 buys nothing more.
  const SHAPE_ANGLE_SHORTLIST = 3;
  const SHAPE_MODE_CHOICES = ['foot', 'bike', 'motorcycle', 'car'];
  const SHAPE_DIRECTION_CHOICES = ['any', 'cw', 'ccw'];
  let currentShapePreset = '';
  let shapeStrokes = [];            // drawn strokes (筆畫), each an array of [x, y] CSS px
  let shapeUndoStack = [];          // history snapshots for undo
  let shapeRedoStack = [];          // history snapshots for redo
  let shapeToolMode = 'pen';        // 'pen' | 'eraser'
  let shapeStrokesPending = null;   // restored strokes in 0-1 units, awaiting a laid-out canvas
  let shapeDrawing = false;
  let shapePreviewLayer = null;     // dashed target-shape outline on the map
  let shapeRouteRun = null;         // pending run: ring/anchor/scale context for the
                                    // distance-calibration + similarity pass on completion
  let shapeGenerateRun = null;      // active pausable load run for drawing board route generation
  let shapeGenerating = false;      // guards re-entry across the async generate flow
  let lastShapeOptimizationResult = null; // cached solution for GPX export

  function cancelShapeGenerate() {
    if (shapeGenerateRun) {
      const run = shapeGenerateRun;
      shapeGenerateRun = null;
      shapeGenerating = false;
      run.cancelled = true;
      run.controller?.abort();
      ctx.unparkLoadRun(run);
      ctx.pausableLoadRuns.delete(run);
      run.busyTask?.end();
    }
  }

  function readShapeTravelMode() {
    const val = shapeModeSelect ? shapeModeSelect.value : 'foot';
    return SHAPE_MODE_CHOICES.includes(val) ? val : 'foot';
  }

  function readShapeDirection() {
    const val = shapeDirectionSelect ? shapeDirectionSelect.value : 'any';
    return SHAPE_DIRECTION_CHOICES.includes(val) ? val : 'any';
  }

  function resetShapeGenerateButton() {
    lastShapeOptimizationResult = null;
    btnShapeGenerate?.classList.remove('hidden');
    btnShapeExportGpx?.classList.add('hidden');
    btnShapeIterate?.classList.add('hidden');
  }

  {
    const savedKm = Number(localStorage.getItem(LS_SHAPE_DISTANCE_KEY));
    if (shapeDistanceInput && Number.isFinite(savedKm) && savedKm >= 1 && savedKm <= 50) {
      shapeDistanceInput.value = String(savedKm);
    }
    const savedTol = Number(localStorage.getItem(LS_SHAPE_ANGLE_KEY));
    if (shapeAngleSelect && SHAPE_ANGLE_CHOICES.includes(savedTol)) {
      shapeAngleSelect.value = String(savedTol);
    }
    if (shapeTrimSpursInput && localStorage.getItem(LS_SHAPE_TRIM_KEY) === '0') {
      shapeTrimSpursInput.checked = false;
    }
    const savedMode = localStorage.getItem(LS_SHAPE_MODE_KEY);
    if (shapeModeSelect && SHAPE_MODE_CHOICES.includes(savedMode)) {
      shapeModeSelect.value = savedMode;
    }
    const savedDir = localStorage.getItem(LS_SHAPE_DIRECTION_KEY);
    if (shapeDirectionSelect && SHAPE_DIRECTION_CHOICES.includes(savedDir)) {
      shapeDirectionSelect.value = savedDir;
    }
  }

  // Persist the planner settings as soon as they are changed, not only when
  // 產生路線 is pressed — a tweak the user never generated with still survives.
  function saveShapeSettings() {
    try {
      const km = readShapeDistanceKm();
      if (km >= 1 && km <= 50) localStorage.setItem(LS_SHAPE_DISTANCE_KEY, String(km));
      localStorage.setItem(LS_SHAPE_ANGLE_KEY, String(readShapeAngleTolDeg()));
      localStorage.setItem(LS_SHAPE_TRIM_KEY, (shapeTrimSpursInput ? shapeTrimSpursInput.checked : true) ? '1' : '0');
      localStorage.setItem(LS_SHAPE_MODE_KEY, readShapeTravelMode());
      localStorage.setItem(LS_SHAPE_DIRECTION_KEY, readShapeDirection());
    } catch (_) { }
  }
  [shapeDistanceInput, shapeAngleSelect, shapeTrimSpursInput, shapeModeSelect, shapeDirectionSelect].forEach((el) =>
    el?.addEventListener('change', () => {
      saveShapeSettings();
      if (!shapeGenerating) resetShapeGenerateButton();
    }));

  function shapeAllPoints() {
    return shapeStrokes.flat();
  }

  function shapeStrokeColor() {
    return getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim() || '#f59e0b';
  }

  // Keep the bitmap in sync with the CSS size (panel width × dpr) so lines stay
  // crisp; stroke points are stored in CSS px and mapped via setTransform.
  function syncShapeCanvasSize() {
    if (!shapeCanvas) return;
    const rect = shapeCanvas.getBoundingClientRect();
    if (rect.width < 1) return;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(rect.width * dpr);
    if (shapeCanvas.width !== px) { shapeCanvas.width = px; shapeCanvas.height = px; }
  }

  function shapeCanvasCtx() {
    const rect = shapeCanvas.getBoundingClientRect();
    const scale = rect.width >= 1 ? shapeCanvas.width / rect.width : 1;
    const ctx = shapeCanvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    return ctx;
  }

  function redrawShapeCanvas() {
    if (!shapeCanvas) return;
    const ctx = shapeCanvasCtx();
    const rect = shapeCanvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    const first = shapeStrokes[0]?.[0];
    if (!first) return;
    ctx.strokeStyle = shapeStrokeColor();
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    shapeStrokes.forEach((stroke) => {
      if (stroke.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(stroke[0][0], stroke[0][1]);
      for (let i = 1; i < stroke.length; i++) ctx.lineTo(stroke[i][0], stroke[i][1]);
      ctx.stroke();
    });
    // Dashed connectors show how strokes chain together and close the loop
    // (the generated ring follows draw order, then returns to the start).
    if (!shapeDrawing && shapeAllPoints().length >= 3) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.globalAlpha = 0.55;
      for (let s = 0; s < shapeStrokes.length; s++) {
        const from = shapeStrokes[s][shapeStrokes[s].length - 1];
        const to = s < shapeStrokes.length - 1 ? shapeStrokes[s + 1][0] : first;
        if (!from || !to || from === to) continue;
        ctx.beginPath();
        ctx.moveTo(from[0], from[1]);
        ctx.lineTo(to[0], to[1]);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Start dot = where the run will begin (current location).
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(first[0], first[1], 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function updateShapeToolButtons() {
    if (btnShapeUndo) btnShapeUndo.disabled = shapeUndoStack.length === 0;
    if (btnShapeRedo) btnShapeRedo.disabled = shapeRedoStack.length === 0;
    if (btnShapeModeToggle) {
      const isPen = shapeToolMode === 'pen';
      btnShapeModeToggle.setAttribute('data-shape-mode', shapeToolMode);
      btnShapeModeToggle.title = isPen ? '橡皮擦' : '繪筆';
      btnShapeModeToggle.setAttribute('aria-label', isPen ? '橡皮擦' : '繪筆');
      btnShapeModeToggle.querySelector('.shape-mode-icon-pen')?.classList.toggle('hidden', !isPen);
      btnShapeModeToggle.querySelector('.shape-mode-icon-eraser')?.classList.toggle('hidden', isPen);
      btnShapeModeToggle.classList.toggle('active', !isPen);
    }
    if (shapeCanvas) {
      shapeCanvas.classList.toggle('eraser-mode', shapeToolMode === 'eraser');
    }
  }

  function pushShapeHistory() {
    shapeUndoStack.push(shapeStrokes.map(s => s.map(p => [p[0], p[1]])));
    if (shapeUndoStack.length > 50) shapeUndoStack.shift();
    shapeRedoStack = [];
    updateShapeToolButtons();
  }

  function syncShapePresetUI(presetId) {
    currentShapePreset = presetId || '';
    if (shapePresetChips) {
      shapePresetChips.querySelectorAll('.shape-preset-chip').forEach((btn) => {
        const active = btn.dataset.preset === presetId;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
  }

  function applyShapePreset(presetId) {
    if (!presetId) {
      syncShapePresetUI('');
      return;
    }
    const pts = getShapePresetPoints(presetId, shapeCanvasCssWidth() || 216);
    if (!pts || pts.length < 2) return;
    pushShapeHistory();
    resetShapeGenerateButton();
    shapeStrokes = [ pts ];
    shapeDrawing = false;
    redrawShapeCanvas();
    saveShapeBoardState();
    updateShapeToolButtons();
    syncShapePresetUI(presetId);
  }

  function shapeUndo() {
    if (shapeUndoStack.length === 0) return;
    resetShapeGenerateButton();
    shapeRedoStack.push(shapeStrokes.map(s => s.map(p => [p[0], p[1]])));
    shapeStrokes = shapeUndoStack.pop();
    syncShapePresetUI('');
    redrawShapeCanvas();
    saveShapeBoardState();
    updateShapeToolButtons();
  }

  function shapeRedo() {
    if (shapeRedoStack.length === 0) return;
    resetShapeGenerateButton();
    shapeUndoStack.push(shapeStrokes.map(s => s.map(p => [p[0], p[1]])));
    shapeStrokes = shapeRedoStack.pop();
    syncShapePresetUI('');
    redrawShapeCanvas();
    saveShapeBoardState();
    updateShapeToolButtons();
  }

  function setShapeToolMode(mode) {
    shapeToolMode = mode;
    updateShapeToolButtons();
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function eraseShapeAt(clientX, clientY) {
    const rect = shapeCanvas.getBoundingClientRect();
    const x = Math.min(rect.width, Math.max(0, clientX - rect.left));
    const y = Math.min(rect.height, Math.max(0, clientY - rect.top));
    const eraseRadius = 12;
    const originalCount = shapeStrokes.length;
    shapeStrokes = shapeStrokes.filter((stroke) => {
      if (stroke.length < 2) return false;
      for (let i = 0; i < stroke.length - 1; i++) {
        if (distToSegment(x, y, stroke[i][0], stroke[i][1], stroke[i + 1][0], stroke[i + 1][1]) <= eraseRadius) {
          return false;
        }
      }
      return true;
    });
    if (shapeStrokes.length !== originalCount) {
      redrawShapeCanvas();
      saveShapeBoardState();
    }
  }

  function appendShapePoint(e) {
    const stroke = shapeStrokes[shapeStrokes.length - 1];
    if (!stroke) return;
    const rect = shapeCanvas.getBoundingClientRect();
    const x = Math.min(rect.width, Math.max(0, e.clientX - rect.left));
    const y = Math.min(rect.height, Math.max(0, e.clientY - rect.top));
    const prev = stroke[stroke.length - 1];
    if (prev && Math.hypot(x - prev[0], y - prev[1]) < 2) return;
    stroke.push([x, y]);
    if (stroke.length >= 2) {
      // Incremental segment draw keeps pointermove O(1).
      const ctx = shapeCanvasCtx();
      ctx.strokeStyle = shapeStrokeColor();
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev[0], prev[1]);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }

  shapeCanvas?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    syncShapePresetUI('');
    resetShapeGenerateButton();
    try { shapeCanvas.setPointerCapture(e.pointerId); } catch (_) { }
    if (shapeToolMode === 'eraser') {
      pushShapeHistory();
      shapeDrawing = true;
      eraseShapeAt(e.clientX, e.clientY);
    } else {
      pushShapeHistory();
      shapeDrawing = true;
      shapeStrokes.push([]);       // each pointerdown starts a new 筆畫
      appendShapePoint(e);
    }
  });
  shapeCanvas?.addEventListener('pointermove', (e) => {
    if (!shapeDrawing) return;
    if (shapeToolMode === 'eraser') {
      eraseShapeAt(e.clientX, e.clientY);
    } else {
      appendShapePoint(e);
    }
  });
  ['pointerup', 'pointercancel'].forEach((ev) => shapeCanvas?.addEventListener(ev, () => {
    if (!shapeDrawing) return;
    shapeDrawing = false;
    if (shapeToolMode === 'pen') {
      // Drop accidental taps that never became a line.
      const last = shapeStrokes[shapeStrokes.length - 1];
      if (last && last.length < 2) shapeStrokes.pop();
    }
    redrawShapeCanvas();
    saveShapeBoardState();
    updateShapeToolButtons();
  }));

  // --- 繪圖板 暫存: the sketch itself survives a reload ------------------------
  // Strokes are stored in 0-1 canvas units so the drawing comes back unchanged on a
  // panel of a different width (phone ↔ desktop, rotation).
  function shapeCanvasCssWidth() {
    const w = shapeCanvas?.getBoundingClientRect().width || 0;
    return w >= 1 ? w : 0;
  }

  function normalizedShapeStrokes() {
    const w = shapeCanvasCssWidth();
    if (!w) return shapeStrokesPending || [];   // panel never laid out — keep what we restored
    return shapeStrokes.map((stroke) => stroke.map(([x, y]) => [
      Number((x / w).toFixed(4)),
      Number((y / w).toFixed(4)),
    ]));
  }

  // Restored strokes stay in 0-1 units until the canvas has a real width, i.e.
  // until the panel is actually shown.
  function hydrateShapeStrokes() {
    if (!shapeStrokesPending) return;
    const w = shapeCanvasCssWidth();
    if (!w) return;
    shapeStrokes = shapeStrokesPending.map((stroke) => stroke.map(([x, y]) => [x * w, y * w]));
    shapeStrokesPending = null;
  }

  function saveShapeBoardState() {
    if (!ctx.toolStateRestored) return;
    try {
      const open = !!shapePanel && !shapePanel.classList.contains('hidden');
      const strokes = normalizedShapeStrokes();
      const preset = currentShapePreset || '';
      if (!open && !strokes.length) {
        localStorage.removeItem(LS_SHAPE_BOARD_KEY);
        return;
      }
      localStorage.setItem(LS_SHAPE_BOARD_KEY, JSON.stringify({ open, strokes, preset }));
    } catch (_) { }
  }

  function restoreShapeBoardState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS_SHAPE_BOARD_KEY) || 'null'); }
    catch (_) { saved = null; }
    if (!saved) return;

    const strokes = (Array.isArray(saved.strokes) ? saved.strokes : [])
      .map((stroke) => (Array.isArray(stroke) ? stroke.filter((p) =>
        Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) : []))
      .filter((stroke) => stroke.length >= 2);
    shapeStrokesPending = strokes.length ? strokes : null;
    if (saved.preset) syncShapePresetUI(saved.preset);
    if (saved.open) setShapeActive(true);
  }

  // Boot restore for both map tools, then arm the save path. Measure goes first:
  // opening the 繪圖板 closes the 量測工具 (shared corner), and the normalising
  // saves at the end write that resolution back.
  function restoreMapToolsState() {
    try {
      ctx.restoreMeasureToolState();
      restoreShapeBoardState();
      ctx.restoreStarToolState();
    } catch (err) {
      console.warn('Map tool state restore failed:', err);
    }
    ctx.toolStateRestored = true;
    ctx.saveMeasureToolState();
    saveShapeBoardState();
    ctx.saveStarToolStateNow();
  }

  function ensureShapePreviewLayer() {
    if (!shapePreviewLayer) shapePreviewLayer = L.layerGroup().addTo(ctx.mapManager.map);
    return shapePreviewLayer;
  }

  function clearShapeBoard() {
    if (shapeStrokes.length > 0) {
      pushShapeHistory();
    }
    shapeStrokes = [];
    shapeStrokesPending = null;
    shapeDrawing = false;
    if (!shapeGenerating) {
      shapeRouteRun = null;
      resetShapeGenerateButton();
    }
    shapePreviewLayer?.clearLayers();
    if (shapeReadoutEl) shapeReadoutEl.innerHTML = '';
    syncShapePresetUI('');
    redrawShapeCanvas();
    saveShapeBoardState();
    updateShapeToolButtons();
  }

  function setShapeActive(active) {
    if (!shapePanel) return;
    shapePanel.classList.toggle('hidden', !active);
    btnShapeTool?.setAttribute('aria-pressed', String(active));
    if (active) {
      ctx.updateMapCenterVariables();
      ctx.setMeasureActive(false);   // shares the same corner of the map
      ctx.setStarActive(false);
      ctx.closeFeaturePanels();
      syncShapeCanvasSize();
      hydrateShapeStrokes();
      redrawShapeCanvas();
      updateShapeToolButtons();
      const targetWp = ctx.mapManager.getSelectedWaypoint?.() || ctx.mapManager.getRecentWaypoint?.();
      if (targetWp && shapeStrokes.length > 0) {
        const km = readShapeDistanceKm();
        if (km >= 1 && km <= 50) {
          const ring = strokeToLatLngRing(shapeAllPoints(), targetWp, km * 1000, {
            rotationDeg: readShapeAngleTolDeg(),
            direction: readShapeDirection()
          });
          if (ring && ring.length >= 3) {
            drawShapePreview(ring);
          }
        }
      }
    } else if (!shapeGenerating) {
      shapePreviewLayer?.clearLayers();
    }
    saveShapeBoardState();
    ctx.syncFeaturesMenuState();
  }

  function readShapeDistanceKm() {
    const km = Number(shapeDistanceInput?.value);
    return Number.isFinite(km) ? km : NaN;
  }

  function readShapeAngleTolDeg() {
    const deg = Number(shapeAngleSelect?.value);
    return SHAPE_ANGLE_CHOICES.includes(deg) ? deg : 0;
  }

  function osrmProfileForTravelMode(mode) {
    if (mode === 'bike') return 'bike';
    if (mode === 'motorcycle' || mode === 'car' || mode === 'drive') return 'driving';
    return 'foot';
  }

  // Helper: detects if OSRM routing should be used (e.g., when Overpass is unavailable and OSRM is active/mocked).
  async function checkOsrmActive(anchor, graph, travelMode = 'foot') {
    if (graph && graph.isRealOsm) return false; // Complete real OSM graph already in memory!
    try {
      const profile = osrmProfileForTravelMode(travelMode);
      const resp = await fetch(
        `https://router.project-osrm.org/nearest/v1/${profile}/${anchor[1]},${anchor[0]}?number=1`,
        { signal: AbortSignal.timeout(1200) }
      );
      if (!resp.ok) return false;
      const data = await resp.json();
      const wp = data?.code === 'Ok' && Array.isArray(data?.waypoints) ? data.waypoints[0] : null;
      if (!wp || !Array.isArray(wp.location)) return false;
      // In test hook mode, only use OSRM if it's mocked (mock omits `hint`)
      if (typeof window !== 'undefined' && window.__mappingElfTestHooks) {
        return !('hint' in wp);
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  // Helper: routes a closed waypoint loop on the local OSM graph (or OSRM network).
  async function routeShapeLoopCoords(wps, graph = null, optimizer = null, useOsrm = false, trimSpurs = true, travelMode = 'foot') {
    if (!Array.isArray(wps) || wps.length < 2) return null;
    const loop = [...wps];
    if (loop[0][0] !== loop[loop.length - 1][0] || loop[0][1] !== loop[loop.length - 1][1]) {
      loop.push([loop[0][0], loop[0][1]]);
    }

    if (useOsrm) {
      try {
        const profile = osrmProfileForTravelMode(travelMode);
        const coordStr = loop.map((w) => `${w[1]},${w[0]}`).join(';');
        const resp = await fetch(
          `https://router.project-osrm.org/route/v1/${profile}/${coordStr}?overview=full&geometries=geojson&steps=false`
        );
        if (resp.ok) {
          const data = await resp.json();
          const rawCoords = data?.routes?.[0]?.geometry?.coordinates;
          if (data?.code === 'Ok' && Array.isArray(rawCoords) && rawCoords.length >= 2) {
            const legs = data?.routes?.[0]?.legs;
            let detourDetected = false;
            if (Array.isArray(legs) && legs.length === loop.length - 1) {
              for (let i = 0; i < legs.length; i++) {
                const legDistM = legs[i].distance || 0;
                const straightDistM = haversineDistance(loop[i], loop[i + 1]);
                if (isExcessiveLegDetour(straightDistM, legDistM)) {
                  detourDetected = true;
                  break;
                }
              }
            }
            if (!detourDetected) {
              return rawCoords.map((c) => [c[1], c[0]]);
            } else if (!graph || !optimizer) {
              return null;
            }
            // If detour was detected on OSRM but local graph/optimizer is available, fall through below
          }
        }
      } catch (_err) {
        // Fall back to local graph below
      }
    }

    if (graph && optimizer) {
      const xyPts = loop.map((p) => graph.geoToXy(p[0], p[1]));
      const res = optimizer.matchAndRoute(xyPts, { pruneSpurs: trimSpurs, rejectExcessiveDetours: true, travelMode });
      if (res && Array.isArray(res.routeCoordsXY) && res.routeCoordsXY.length >= 2) {
        return res.routeCoordsXY.map(([x, y]) => graph.xyToGeo(x, y));
      }
      return null;
    }

    return loop;
  }

  // Helper: snaps arc-fraction waypoints onto the road network and deduplicates within 30m.
  async function snapRingWaypoints(ring, ts, graph = null, optimizer = null, useOsrm = false, travelMode = 'foot') {
    const raw = waypointsFromTs(ring, ts);
    if (raw.length === 0) return { ts: [], wps: [] };

    let snappedPts = null;

    if (useOsrm) {
      try {
        const profile = osrmProfileForTravelMode(travelMode);
        const snaps = await ctx.routeEngine.snapToFootNetwork(raw, profile);
        if (Array.isArray(snaps) && snaps.length === raw.length && snaps.some((s) => s.snapped)) {
          snappedPts = snaps.map((s, i) => (s.snapped ? s.point : raw[i]));
        }
      } catch (_err) { }
    }

    if (graph && optimizer) {
      snappedPts = (snappedPts || raw).map((pt) => {
        const xy = graph.geoToXy(pt[0], pt[1]);
        const node = optimizer.snapPointToRoad(xy, true, { travelMode });
        return node ? graph.xyToGeo(node.x, node.y) : pt;
      });
    }

    if (!snappedPts) snappedPts = raw;

    const kept = [];
    for (let i = 0; i < snappedPts.length; i++) {
      const pt = snappedPts[i];
      const prev = kept[kept.length - 1];
      if (prev && haversineDistance(prev.wp, pt) < 30) continue;
      kept.push({ t: ts[i], wp: pt });
    }
    if (kept.length >= 2 && haversineDistance(kept[0].wp, kept[kept.length - 1].wp) < 30) {
      kept.pop();
    }
    if (kept.length < 3) {
      return { ts: [...ts], wps: raw };
    }
    return { ts: kept.map((k) => k.t), wps: kept.map((k) => k.wp) };
  }

  let _gpsArtModPromise = null;
  function ensureGpsArtModule() {
    if (!_gpsArtModPromise) {
      _gpsArtModPromise = import('../modules/gpsArtOptimizer.js');
    }
    return _gpsArtModPromise;
  }

  function shouldUseFallbackOsmGraph() {
    const isOffline = typeof navigator !== 'undefined' && navigator?.onLine === false;
    const isTestHookMode =
      typeof window !== 'undefined' &&
      Boolean(window.__mappingElfTestHooks) &&
      !window.__mappingElfTestHooks?.forceLiveOsm;
    return isOffline || isTestHookMode;
  }

  // Primary pipeline: offload the layered product-graph solve (and its outer
  // secant-method scale loop) to shapeSolverClient's Web Worker so the main
  // thread stays responsive and cancellation terminates heavy solves immediately.
  async function runLayeredShapePipeline({
    strokePts,
    anchor,
    targetM,
    rotationDeg = 0,
    startFraction = null,
    strokes = null,
    trimSpurs = true,
    graphId = null,
    initialScaleM = null,
    travelMode = 'foot',
    direction = 'any',
    bucketTargetM = null,
    startNodeCandidates = null,
    maxBuckets = null,
    run = null,
    onProgress = null,
  }) {
    if (!graphId || !anchor || !(targetM > 0)) return null;
    const checkCancel = () => run && run.cancelled;
    if (checkCancel()) return null;

    const res = await shapeSolverClient.call(
      'solveLayered',
      {
        graphId,
        strokePts,
        anchor,
        targetM,
        rotationDeg,
        startFraction,
        strokes,
        trimSpurs,
        initialScaleM,
        travelMode,
        direction,
        bucketTargetM,
        startNodeCandidates,
        maxBuckets,
      },
      {
        signal: run?.controller?.signal,
        onProgress: (info) => {
          if (checkCancel() || !onProgress) return;
          if (info?.stage === 'solveAttempt') {
            onProgress({
              detail: `${translatePhrase('求解形狀分層路網最佳解')} (${info.attempt}/${info.total})...`,
              progress: info.progress,
            });
          } else if (info?.stage === 'metrics') {
            onProgress({
              detail: translatePhrase('計算幾何相似度與偏差指標...'),
              progress: info.progress,
            });
          }
        },
      }
    );
    if (run) await ctx.waitIfLoadPaused(run);
    if (checkCancel()) return null;
    if (!res?.ok) {
      console.warn('Layered shape solver found no route:', res?.reason);
      return null;
    }
    return res.solution;
  }

  // Entry point for both generate and iterate: the layered solver is the primary
  // path; the waypoint/corridor pipeline below stays as the fallback for networks
  // where no progress-monotone loop exists at all (very sparse rural graphs).
  async function runShapePipeline(args) {
    const layered = await runLayeredShapePipeline(args);
    if (layered) return layered;
    if (args.run && args.run.cancelled) return null;
    let graph = args.graph || null;
    let optimizer = args.optimizer || null;
    if (!graph && args.fallbackOsmParams) {
      const { RoadNetworkGraph, GPSArtOptimizer } = await ensureGpsArtModule();
      graph = await RoadNetworkGraph.fromOsm(
        args.fallbackOsmParams.centerLatLon,
        args.fallbackOsmParams.distM,
        args.travelMode,
        {
          anchorGeo: args.anchor,
          useFallbackGraph: shouldUseFallbackOsmGraph(),
          signal: args.run?.controller?.signal,
        }
      );
      if (args.run && args.run.cancelled) return null;
      optimizer = new GPSArtOptimizer(graph);
    }
    const legacy = await runHighFidelityShapePipeline({ ...args, graph, optimizer });
    if (legacy) {
      legacy.solver = 'legacy';
      legacy.graph = graph;
    }
    return legacy;
  }

  // Fallback pipeline: the 4-stage curvature-aware shape optimization &
  // refinement loop.
  // 1. Initial mileage calibration
  // 2. Deviation-driven waypoint insertion (planRefinementTs)
  // 3. Spur retraction (planSpurRetraction) + damped mileage recalibration
  // 4. Shape similarity, max deviation, and overlap calculation
  async function runHighFidelityShapePipeline({
    strokePts,
    anchor,
    targetM,
    rotationDeg = 0,
    startFraction = null,
    strokes = null,
    trimSpurs = true,
    graph = null,
    optimizer = null,
    initialScaleM = null,
    travelMode = 'foot',
    direction = 'any',
    run = null,
    onProgress = null,
  }) {
    const checkCancel = () => run && run.cancelled;
    const yieldStep = async (detail, progressFrac) => {
      if (checkCancel()) return false;
      if (onProgress) onProgress({ detail, progress: progressFrac });
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (run) await ctx.waitIfLoadPaused(run);
      return !checkCancel();
    };

    const useOsrm = await checkOsrmActive(anchor, graph, travelMode);
    if (checkCancel()) return null;
    const wpCount = suggestWaypointCount(targetM, {
      strokeCount: Math.max(1, shapeStrokes.length),
      corners: countShapeCorners(strokePts),
    });

    let scaled = initialScaleM && initialScaleM > 0 ? initialScaleM : targetM;
    let ring = null;
    let ts = [];
    let wps = [];
    let coords = [];
    let actual = 0;
    let iterations = 1;

    const planCurrent = async () => {
      if (checkCancel()) return false;
      ring = strokeToLatLngRing(strokePts, anchor, scaled, { rotationDeg, direction, startFraction, strokes });
      if (!ring) return false;

      const wpCountsToTry = [wpCount];
      if (wpCount > 8) wpCountsToTry.push(Math.max(6, wpCount - 4));
      if (wpCount < 22) wpCountsToTry.push(Math.min(26, wpCount + 4));

      for (const count of wpCountsToTry) {
        const sel = selectWaypointTs(ring, count);
        const snapped = await snapRingWaypoints(ring, sel, graph, optimizer, useOsrm, travelMode);
        if (checkCancel()) return false;
        const routed = await routeShapeLoopCoords(snapped.wps, graph, optimizer, useOsrm, trimSpurs, travelMode);
        if (routed && routed.length >= 2 && snapped.wps.length >= 3) {
          ts = snapped.ts;
          wps = snapped.wps;
          coords = routed;
          if (checkCancel()) return false;
          actual = totalDistance(coords);
          return true;
        }
      }

      if (direction === 'any') {
        const altRing = strokeToLatLngRing(strokePts, anchor, scaled, { rotationDeg, direction: 'cw', startFraction, strokes });
        if (altRing) {
          for (const count of wpCountsToTry) {
            const sel = selectWaypointTs(altRing, count);
            const snapped = await snapRingWaypoints(altRing, sel, graph, optimizer, useOsrm, travelMode);
            if (checkCancel()) return false;
            const routed = await routeShapeLoopCoords(snapped.wps, graph, optimizer, useOsrm, trimSpurs, travelMode);
            if (routed && routed.length >= 2 && snapped.wps.length >= 3) {
              ring = altRing;
              ts = snapped.ts;
              wps = snapped.wps;
              coords = routed;
              if (checkCancel()) return false;
              actual = totalDistance(coords);
              return true;
            }
          }
        }
      }
      return false;
    };

    if (!(await yieldStep(translatePhrase('計算路網最佳解與校正...'), 0.1))) return null;
    const okInit = await planCurrent();
    if (!okInit || checkCancel()) return null;

    // Stage 1: Initial distance calibration (up to 2 full-step rounds)
    for (let a = 0; a < 2 && needsDistanceCalibration(actual, targetM); a++) {
      if (!(await yieldStep(`${translatePhrase('校正目標距離')} (${a + 1}/2)...`, 0.2 + (a + 1) * 0.15))) return null;
      scaled = nextCalibratedTarget(scaled, actual, targetM);
      const okStep = await planCurrent();
      if (!okStep || checkCancel()) return null;
      iterations++;
    }

    // Stage 2: Deviation-driven sub-arc refinement (up to 3 rounds)
    const minDevM = Math.max(45, Math.min(120, targetM * 0.01));
    for (let r = 0; r < 3; r++) {
      if (!(await yieldStep(`${translatePhrase('優化折角與貼合度')} (${r + 1}/3)...`, 0.5 + (r + 1) * 0.1))) return null;
      const next = planRefinementTs(ring, ts, coords, wps, {
        minDevM,
        maxInsert: 4,
        maxTotal: 30,
      });
      if (!next) break;
      const before = {
        ts: [...ts],
        wps: wps.map((w) => [...w]),
        coords: [...coords],
        actual,
        dev: ringRouteDeviation(ring, coords),
      };
      const snapped = await snapRingWaypoints(ring, next, graph, optimizer, useOsrm, travelMode);
      if (checkCancel()) return null;
      if (snapped.wps.length < 3 || snapped.wps.length <= wps.length) break;
      const routed = await routeShapeLoopCoords(snapped.wps, graph, optimizer, useOsrm, trimSpurs, travelMode);
      if (!routed) {
        ts = before.ts;
        wps = before.wps;
        coords = before.coords;
        actual = before.actual;
        break;
      }
      ts = snapped.ts;
      wps = snapped.wps;
      coords = routed;
      if (checkCancel()) return null;
      actual = totalDistance(coords);
      iterations++;

      const dev = ringRouteDeviation(ring, coords);
      if (!(dev.maxM <= before.dev.maxM * 0.9 || dev.meanM <= before.dev.meanM * 0.85)) {
        ts = before.ts;
        wps = before.wps;
        coords = before.coords;
        actual = before.actual;
        break;
      }
    }

    // Stage 3: Spur retraction (when trimSpurs is enabled) + damped mileage recalibration
    let calibBudget = trimSpurs ? 4 : 2;
    let spurTrimmedM = 0;

    const dampedCalib = async () => {
      while (calibBudget > 0 && needsDistanceCalibration(actual, targetM, 0.08)) {
        if (checkCancel()) return false;
        calibBudget--;
        const before = {
          scaled,
          ring,
          ts: [...ts],
          wps: wps.map((w) => [...w]),
          coords: [...coords],
          actual,
        };
        scaled = Math.max(targetM * 0.4, Math.min(targetM * 2.5, scaled * Math.sqrt(targetM / actual)));
        ring = strokeToLatLngRing(strokePts, anchor, scaled, { rotationDeg, direction, startFraction, strokes });
        if (!ring) {
          ({ scaled, ring, ts, wps, coords, actual } = before);
          return false;
        }
        const snapped = await snapRingWaypoints(ring, before.ts, graph, optimizer, useOsrm, travelMode);
        if (checkCancel()) return false;
        const routed = await routeShapeLoopCoords(snapped.wps, graph, optimizer, useOsrm, trimSpurs, travelMode);
        if (!routed) {
          ({ scaled, ring, ts, wps, coords, actual } = before);
          return false;
        }
        ts = snapped.ts;
        wps = snapped.wps;
        coords = routed;
        if (checkCancel()) return false;
        actual = totalDistance(coords);
        iterations++;

        if (Math.abs(actual - targetM) > Math.abs(before.actual - targetM)) {
          ({ scaled, ring, ts, wps, coords, actual } = before);
          return false;
        }
      }
      return true;
    };

    if (trimSpurs) {
      for (let s = 0; s < 3; s++) {
        if (!(await yieldStep(`${translatePhrase('修剪折返路徑')} (${s + 1}/3)...`, 0.82 + s * 0.04))) return null;
        const spursBefore = detectRouteSpurs(coords);
        const spurLenBefore = totalSpurLengthM(spursBefore);
        if (spurLenBefore > 0) {
          const before = {
            ts: [...ts],
            wps: wps.map((w) => [...w]),
            coords: [...coords],
            actual,
          };
          const plan = planSpurRetraction(coords, wps, ts, ring);
          if (plan) {
            const routed = await routeShapeLoopCoords(plan.wps, graph, optimizer, useOsrm, trimSpurs, travelMode);
            if (!routed) {
              ts = before.ts;
              wps = before.wps;
              coords = before.coords;
              actual = before.actual;
              break;
            }
            ts = plan.ts;
            wps = plan.wps;
            coords = routed;
            if (checkCancel()) return null;
            actual = totalDistance(coords);
            iterations++;
            const remainM = totalSpurLengthM(detectRouteSpurs(coords));
            const preserveShapeOk =
              useOsrm ||
              (wps.length >= Math.max(6, Math.floor(before.wps.length * 0.7)) &&
                shapeSimilarity(coords, ring) >= shapeSimilarity(before.coords, ring) - 0.03);
            if (remainM < spurLenBefore && preserveShapeOk) {
              spurTrimmedM += spurLenBefore - remainM;
            } else {
              ({ ts, wps, coords, actual } = before);
            }
          }
        }
        const cont = await dampedCalib();
        if (!cont || checkCancel()) break;
      }
    } else {
      if (!(await yieldStep(translatePhrase('微調目標里程...'), 0.85))) return null;
      await dampedCalib();
      if (checkCancel()) return null;
    }

    if (!(await yieldStep(translatePhrase('計算幾何相似度與偏差指標...'), 0.95))) return null;

    // Stage 4: Compute final similarity, max deviation, and overlap ratio
    const similarityPct = Math.round(shapeSimilarity(coords, ring) * 100);
    const maxDevM = Math.round(ringRouteDeviation(ring, coords, { bidirectional: true }).maxM);

    const overlapRatio = routeOverlapRatio(coords);

    // Ensure exported keyWaypoints[0] is anchored at user's chosen anchor
    const exportedWps = wps.map((w) => [...w]);
    if (anchor && exportedWps.length > 0) {
      exportedWps[0] = [anchor[0], anchor[1]];
    }

    const lenErr = targetM > 0 ? Math.abs(actual - targetM) / targetM : 0;
    const objectiveScore = (100 - similarityPct) * 3.5 + lenErr * 180 + overlapRatio * 240;

    return {
      routedGeometryGeo: coords,
      targetGeometryGeo: ring,
      actualLengthM: actual,
      overlapRatio,
      optimalScaleM: scaled,
      optimalAngleDeg: rotationDeg,
      optimalStartFraction: startFraction ?? 0,
      objectiveScore,
      similarityPct,
      maxDevM,
      spurTrimmedM,
      keyWaypoints: exportedWps,
      ts,
      ring,
      iteration: iterations,
      travelMode,
      direction,
    };
  }

  async function generateShapeRoute() {
    if (shapeGenerating) return;
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    const strokePts = shapeAllPoints();
    if (strokePts.length < 8) { ctx.showNotification('請先在繪圖板繪製形狀', 'warning'); return; }
    const km = readShapeDistanceKm();
    if (!(km >= 1 && km <= 50)) { ctx.showNotification('目標距離需在 1 到 50 公里之間', 'warning'); return; }
    const angleTol = readShapeAngleTolDeg();
    const trimSpurs = shapeTrimSpursInput ? shapeTrimSpursInput.checked : true;
    const travelMode = readShapeTravelMode();
    const direction = readShapeDirection();
    try {
      localStorage.setItem(LS_SHAPE_DISTANCE_KEY, String(km));
      localStorage.setItem(LS_SHAPE_ANGLE_KEY, String(angleTol));
      localStorage.setItem(LS_SHAPE_TRIM_KEY, trimSpurs ? '1' : '0');
      localStorage.setItem(LS_SHAPE_MODE_KEY, travelMode);
      localStorage.setItem(LS_SHAPE_DIRECTION_KEY, direction);
    } catch (_) { }

    const controller = new AbortController();
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: translatePhrase('繪圖板路線生成中'),
      detail: translatePhrase('取得周邊路網圖資...'),
      progress: 0,
      lockScope: 'none',
    });
    const run = {
      id: `shape_${Date.now()}`,
      cancelled: false,
      paused: false,
      lockScope: 'none',
      _resume: null,
      busyTask,
      controller,
    };
    shapeGenerateRun = run;
    shapeGenerating = true;
    shapeRouteRun = null;          // supersede any pending calibration pass
    ctx.registerPausableLoad(run);

    try {
      const targetM = km * 1000;
      const strokesSnapshot = shapeStrokes.map((s) => s.map((p) => [p[0], p[1]]));
      let anchor = null;
      let optRes = null;
      let bestAngleDeg = 0;
      let angleShortlist = [];
      let graphId = null;
      let graphParams = null;
      const targetWp = ctx.mapManager.getSelectedWaypoint?.() || ctx.mapManager.getRecentWaypoint?.();
      const useFallbackGraph = shouldUseFallbackOsmGraph();
      const initialMapBounds = ctx.mapManager.map.getBounds();
      const initialMapCenter = ctx.mapManager.map.getCenter();
      const initialCursor = ctx.mapManager.getRecentCoordinate?.() || null;

      busyTask.set({ detail: translatePhrase('取得周邊路網圖資...'), progress: 5 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      await ctx.waitIfLoadPaused(run);
      if (run.cancelled) return;

      if (targetWp) {
        anchor = targetWp;
        let osmCenter = anchor;
        let osmRadiusM = Math.max(1200, Math.min(4500, Math.round(targetM * 0.36)));
        const probeAngles = angleTol > 0 ? rotationCandidates(angleTol) : [0];
        const probePhases = selectStartFractionCandidates(strokePts);
        let minLat = anchor[0], maxLat = anchor[0], minLng = anchor[1], maxLng = anchor[1];
        let hasRingBounds = false;
        for (const ang of probeAngles) {
          for (const phase of probePhases) {
            const r = strokeToLatLngRing(strokePts, anchor, targetM / 1.15, { rotationDeg: ang, direction, startFraction: phase, strokes: strokesSnapshot });
            if (!r || r.length < 3) continue;
            hasRingBounds = true;
            for (const [la, ln] of r) {
              if (la < minLat) minLat = la;
              if (la > maxLat) maxLat = la;
              if (ln < minLng) minLng = ln;
              if (ln > maxLng) maxLng = ln;
            }
          }
        }
        if (hasRingBounds) {
          osmCenter = [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
          const halfDiagM = haversineDistance([minLat, minLng], [maxLat, maxLng]) * 0.5;
          osmRadiusM = Math.max(950, Math.min(4500, Math.round(halfDiagM * 1.38 + 300)));
        }
        const loaded = await shapeSolverClient.call(
          'loadGraph',
          { centerLatLon: osmCenter, distM: osmRadiusM, mode: travelMode, anchorGeo: anchor, useFallbackGraph },
          { signal: controller.signal }
        );
        if (run.cancelled) return;
        await ctx.waitIfLoadPaused(run);
        graphId = loaded.graphId;
        graphParams = { centerLatLon: osmCenter, distM: osmRadiusM, anchorGeo: anchor };

        busyTask.set({ detail: translatePhrase('最佳化幾何形狀與方位...'), progress: 25 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await ctx.waitIfLoadPaused(run);
        if (run.cancelled) return;

        // Unified low-resolution layered screening over (rotation, startFraction)
        // runs in the worker so fixed anchors unfold toward the road-dense side.
        const screenRes = await shapeSolverClient.call(
          'screenFixedAnchor',
          {
            graphId,
            strokePts,
            anchor,
            targetM,
            probeAngles,
            probePhases,
            direction,
            strokes: strokesSnapshot,
            travelMode,
            bounds: { minLat, maxLat, minLng, maxLng },
          },
          {
            signal: controller.signal,
            onProgress: ({ completed, total }) => {
              if (run.cancelled) return;
              busyTask.set({
                detail: `${translatePhrase('最佳化旋轉方位')} (${completed}/${total})...`,
                progress: 25 + Math.round((completed / Math.max(1, total)) * 20),
              });
            },
          }
        );
        if (run.cancelled) return;
        await ctx.waitIfLoadPaused(run);
        const scoredAngles = screenRes?.scoredAngles || [];
        angleShortlist = scoredAngles.slice(0, SHAPE_ANGLE_SHORTLIST).map(({ angleDeg, startFraction }) => ({
          cand: anchor,
          angleDeg,
          startFraction,
        }));
        if (angleShortlist.length > 0) bestAngleDeg = angleShortlist[0].angleDeg;
      } else {
        // No waypoints on map: automatically search visible viewport for anchor with highest shape similarity
        const bounds = initialMapBounds;
        const c = initialMapCenter;
        const viewportCenter = [c.lat, c.lng];
        const viewportBounds = {
          south: bounds.getSouth(),
          west: bounds.getWest(),
          north: bounds.getNorth(),
          east: bounds.getEast(),
        };
        const sw = bounds.getSouthWest();
        const ne = bounds.getNorthEast();
        const viewHalfDiagM = haversineDistance([sw.lat, sw.lng], [ne.lat, ne.lng]) * 0.5;
        const shapeRadiusM = (targetM / (2 * Math.PI)) * 1.35;
        const osmRadiusM = Math.max(1200, Math.min(6500, Math.round(Math.max(viewHalfDiagM, shapeRadiusM + 400))));

        busyTask.set({ detail: translatePhrase('取得周邊路網圖資...'), progress: 10 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await ctx.waitIfLoadPaused(run);
        if (run.cancelled) return;

        const loaded = await shapeSolverClient.call(
          'loadGraph',
          { centerLatLon: viewportCenter, distM: osmRadiusM, mode: travelMode, anchorGeo: viewportCenter, useFallbackGraph },
          { signal: controller.signal }
        );
        if (run.cancelled) return;
        await ctx.waitIfLoadPaused(run);
        graphId = loaded.graphId;
        graphParams = { centerLatLon: viewportCenter, distM: osmRadiusM, anchorGeo: viewportCenter };

        busyTask.set({ detail: translatePhrase('搜尋畫面最高相似度起點...'), progress: 35 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await ctx.waitIfLoadPaused(run);
        if (run.cancelled) return;

        const cursor = initialCursor;
        optRes = await shapeSolverClient.call(
          'findViewportAnchor',
          {
            graphId,
            viewportBounds,
            viewportCenter,
            strokePts,
            targetM,
            options: {
              angleTolDeg: angleTol,
              direction,
              strokes: strokesSnapshot,
              hintPoints: cursor ? [cursor] : [],
              travelMode,
            },
          },
          {
            signal: controller.signal,
            onProgress: ({ completed, total }) => {
              if (run.cancelled) return;
              const frac = completed / Math.max(1, total);
              busyTask.set({ progress: 35 + Math.round(frac * 9) });
            },
          }
        );

        anchor = optRes.anchor;
        bestAngleDeg = optRes.angleDeg;
        busyTask.set({ progress: 45 });
      }

      if (run.cancelled) return;
      await ctx.waitIfLoadPaused(run);

      busyTask.set({ detail: translatePhrase('計算路網最佳解與校正...'), progress: 48 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      await ctx.waitIfLoadPaused(run);
      if (run.cancelled) return;

      // Pass 1 runs the Worker layered solver across all candidates first so a
      // single failing candidate never triggers main-thread Overpass/OSRM fallback.
      // Pass 2 only loads the legacy graph once if every layered attempt failed.
      const tryPipelineWithCandidates = async (candidateList, currentGraphId, currentGraphParams, progressBase = 48, progressSpan = 47) => {
        let best = null;
        for (let cIdx = 0; cIdx < candidateList.length; cIdx++) {
          if (run.cancelled) return best;
          const item = candidateList[cIdx];
          const candAnchor = item.cand || item.anchor || item;
          const candAngle = item.angleDeg != null ? item.angleDeg : bestAngleDeg;
          const sol = await runLayeredShapePipeline({
            strokePts,
            anchor: candAnchor,
            targetM,
            rotationDeg: candAngle,
            startFraction: item.startFraction ?? null,
            strokes: strokesSnapshot,
            trimSpurs,
            graphId: currentGraphId,
            travelMode,
            direction,
            run,
            onProgress: ({ detail, progress }) => {
              busyTask.set({
                detail,
                progress: progressBase + Math.round(progress * progressSpan),
              });
            },
          });
          if (sol && sol.keyWaypoints && sol.keyWaypoints.length >= 3) {
            sol.anchor = candAnchor;
            sol.optimalAngleDeg = candAngle;
            sol.optimalStartFraction = item.startFraction ?? sol.optimalStartFraction ?? 0;
            if (!best || sol.objectiveScore < best.objectiveScore) best = sol;
            if (cIdx + 1 >= SHAPE_ANGLE_SHORTLIST) return best;
          }
        }
        if (best || run.cancelled) return best;

        // Pass 2: Legacy fallback (loads road graph once on the main thread).
        let legacyGraph = null;
        let legacyOptimizer = null;
        if (currentGraphParams) {
          const { RoadNetworkGraph, GPSArtOptimizer } = await ensureGpsArtModule();
          legacyGraph = await RoadNetworkGraph.fromOsm(
            currentGraphParams.centerLatLon,
            currentGraphParams.distM,
            travelMode,
            {
              anchorGeo: currentGraphParams.anchorGeo || anchor,
              useFallbackGraph,
              signal: controller.signal,
            }
          );
          if (run.cancelled) return null;
          legacyOptimizer = new GPSArtOptimizer(legacyGraph);
        }

        for (let cIdx = 0; cIdx < candidateList.length; cIdx++) {
          if (run.cancelled) return best;
          const item = candidateList[cIdx];
          const candAnchor = item.cand || item.anchor || item;
          const candAngle = item.angleDeg != null ? item.angleDeg : bestAngleDeg;
          const sol = await runHighFidelityShapePipeline({
            strokePts,
            anchor: candAnchor,
            targetM,
            rotationDeg: candAngle,
            startFraction: item.startFraction ?? null,
            strokes: strokesSnapshot,
            trimSpurs,
            graph: legacyGraph,
            optimizer: legacyOptimizer,
            travelMode,
            direction,
            run,
            onProgress: ({ detail, progress }) => {
              busyTask.set({
                detail,
                progress: progressBase + Math.round(progress * progressSpan),
              });
            },
          });
          if (sol && sol.keyWaypoints && sol.keyWaypoints.length >= 3) {
            sol.solver = 'legacy';
            sol.graph = legacyGraph;
            sol.anchor = candAnchor;
            sol.optimalAngleDeg = candAngle;
            sol.optimalStartFraction = item.startFraction ?? sol.optimalStartFraction ?? 0;
            if (!best || sol.objectiveScore < best.objectiveScore) best = sol;
            if (cIdx + 1 >= SHAPE_ANGLE_SHORTLIST) return best;
          }
        }
        return best;
      };

      const initialCandidates = (!targetWp && optRes?.rankedCandidates?.length)
        ? optRes.rankedCandidates
        : (angleShortlist.length > 0
          ? angleShortlist
          : [{ cand: anchor, angleDeg: bestAngleDeg, startFraction: null }]);

      let activeCandidates = initialCandidates;
      let solution = await tryPipelineWithCandidates(initialCandidates, graphId, graphParams);

      // If initial search range could not produce a valid route, automatically expand search range
      if (!solution) {
        busyTask.set({ detail: translatePhrase('初始範圍無合適路線，擴大搜索範圍中...'), progress: 50 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await ctx.waitIfLoadPaused(run);
        if (run.cancelled) return;

        const bounds = initialMapBounds;
        const c = initialMapCenter;
        const viewportCenter = [c.lat, c.lng];
        const searchCenter = targetWp ? targetWp : viewportCenter;
        const sw = bounds.getSouthWest();
        const ne = bounds.getNorthEast();
        const viewHalfDiagM = haversineDistance([sw.lat, sw.lng], [ne.lat, ne.lng]) * 0.5;
        const shapeRadiusM = (targetM / (2 * Math.PI)) * 1.35;
        const baseRadiusM = Math.max(1400, Math.round(Math.max(viewHalfDiagM, shapeRadiusM + 500)));
        const expandedRadiusM = Math.min(9500, Math.round(baseRadiusM * 1.75 + 600));

        const dLat = bounds.getNorth() - bounds.getSouth();
        const dLng = bounds.getEast() - bounds.getWest();
        const expandedBounds = {
          south: bounds.getSouth() - dLat * 0.45,
          north: bounds.getNorth() + dLat * 0.45,
          west: bounds.getWest() - dLng * 0.45,
          east: bounds.getEast() + dLng * 0.45,
        };

        busyTask.set({ detail: translatePhrase('擴大取得周邊路網圖資...'), progress: 55 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await ctx.waitIfLoadPaused(run);
        if (run.cancelled) return;

        const expandedLoaded = await shapeSolverClient.call(
          'loadGraph',
          { centerLatLon: searchCenter, distM: expandedRadiusM, mode: travelMode, anchorGeo: searchCenter, useFallbackGraph },
          { signal: controller.signal }
        );
        if (run.cancelled) return;
        await ctx.waitIfLoadPaused(run);
        const expandedGraphId = expandedLoaded.graphId;
        const expandedGraphParams = { centerLatLon: searchCenter, distM: expandedRadiusM, anchorGeo: searchCenter };

        busyTask.set({ detail: translatePhrase('於擴大範圍搜尋最佳起點與方位...'), progress: 68 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await ctx.waitIfLoadPaused(run);
        if (run.cancelled) return;

        const expandedOptRes = await shapeSolverClient.call(
          'findViewportAnchor',
          {
            graphId: expandedGraphId,
            viewportBounds: expandedBounds,
            viewportCenter: searchCenter,
            strokePts,
            targetM,
            options: {
              angleTolDeg: Math.max(angleTol, 180),
              direction,
              strokes: strokesSnapshot,
              hintPoints: targetWp ? [targetWp] : (initialCursor ? [initialCursor] : []),
              travelMode,
              expandedSearch: true,
            },
          },
          {
            signal: controller.signal,
            onProgress: ({ completed, total }) => {
              if (run.cancelled) return;
              const frac = completed / Math.max(1, total);
              busyTask.set({ progress: 68 + Math.round(frac * 6) });
            },
          }
        );

        const expandedCandidates = expandedOptRes.rankedCandidates && expandedOptRes.rankedCandidates.length > 0
          ? expandedOptRes.rankedCandidates
          : [{ cand: expandedOptRes.anchor, angleDeg: expandedOptRes.angleDeg }];

        solution = await tryPipelineWithCandidates(expandedCandidates, expandedGraphId, expandedGraphParams, 75, 23);
        if (solution) {
          activeCandidates = expandedCandidates;
          graphId = expandedGraphId;
          graphParams = expandedGraphParams;
          anchor = solution.anchor;
          bestAngleDeg = solution.optimalAngleDeg;
          solution.searchExpanded = true;
        }
      }

      if (run.cancelled) return;
      if (!solution || !solution.keyWaypoints || solution.keyWaypoints.length < 3) {
        ctx.showNotification('在周邊擴大搜索後仍無法形成可行路線，請嘗試調整目標距離或更換地圖位置', 'warning', 3500);
        return;
      }

      const wps = solution.keyWaypoints;
      solution.graphId = graphId;
      solution.graphParams = graphParams;
      solution.targetM = targetM;
      solution.anchor = anchor;
      solution.strokePts = strokePts;
      solution.strokes = strokesSnapshot;
      solution.trimSpurs = trimSpurs;
      solution.travelMode = travelMode;
      solution.direction = direction;
      solution.autoViewportAnchor = !targetWp;
      solution.candidatePool = activeCandidates.slice(0, 8);
      solution.triedCandidateCount = Math.min(activeCandidates.length, SHAPE_ANGLE_SHORTLIST);
      solution.refineLevel = 0;
      solution.angleTol = angleTol;
      lastShapeOptimizationResult = solution;

      if (solution.searchExpanded) {
        ctx.showNotification(`已自動擴大搜索範圍完成最佳路線規劃 (相似度 ${solution.similarityPct}%)`, 'success', 3000);
      } else if (!targetWp) {
        ctx.showNotification(`已自動選取畫面中最高相似度起點 (相似度 ${solution.similarityPct}%)`, 'info', 2500);
      }

      drawShapePreview(solution.targetGeometryGeo, solution.routedGeometryGeo);
      const previewTrack = (solution.routedGeometryGeo && solution.routedGeometryGeo.length > 0)
        ? solution.routedGeometryGeo
        : solution.targetGeometryGeo;
      if (previewTrack && previewTrack.length > 0) {
        ctx.mapManager.map.fitBounds(L.polyline(previewTrack).getBounds(), { padding: [40, 40] });
      }

      // Swap generate button to export GPX and iterate buttons upon completion
      btnShapeGenerate?.classList.add('hidden');
      btnShapeExportGpx?.classList.remove('hidden');
      btnShapeIterate?.classList.remove('hidden');

      if (shapeReadoutEl) {
        const rows = [
          ['航點', String(wps.length)],
          ['目標距離', formatDistance(targetM)],
          ['實際距離', formatDistance(solution.actualLengthM)],
          ['形狀相似度', `${solution.similarityPct}%`],
        ];
        if (solution.direction && solution.direction !== 'any') {
          rows.push(['前進方向', solution.direction === 'cw' ? '順' : '逆']);
        }
        if (Number.isFinite(solution.meanDevM)) {
          rows.push(['平均偏差', formatDistance(solution.meanDevM)]);
        }
        if (Number.isFinite(solution.maxDevM)) {
          rows.push(['最大偏差', formatDistance(solution.maxDevM)]);
        }
        if (solution.spurTrimmedM > 0) {
          rows.push(['來回修剪', formatDistance(solution.spurTrimmedM * 2)]);
        }
        if (solution.optimalAngleDeg !== 0) {
          rows.push(['最佳方位', `${Math.round(solution.optimalAngleDeg)}°`]);
        }
        if (solution.iteration != null) {
          rows.push(['迭代次數', `第 ${solution.iteration} 次迭代最佳解`]);
        }
        rows.push(['重複折返率', `${(solution.overlapRatio * 100).toFixed(1)}%`]);
        rows.push(['損失評分', `${solution.objectiveScore.toFixed(2)}`]);
        shapeReadoutEl.innerHTML = rows.map(([label, value]) =>
          `<div class="mr-row"><span class="mr-label">${translatePhrase(label)}</span><span class="mr-value">${value}</span></div>`
        ).join('');
      }
      busyTask.set({ detail: translatePhrase('完成路線規劃'), progress: 100 });
      ctx.showNotification(`已依路網拓撲持續迭代完成最佳解 (相似度 ${solution.similarityPct}%)`, 'success', 2500);
      ctx.emitTestEvent('shape-route-generated', {
        waypointCount: wps.length,
        targetM,
        rotationDeg: solution.optimalAngleDeg,
        anchor,
        firstWaypoint: wps[0],
        travelMode,
        direction: solution.direction || direction,
      });
      ctx.emitTestEvent('shape-route-finished', {
        actualM: solution.actualLengthM,
        targetM,
        solver: solution.solver || 'legacy',
        meanDevM: solution.meanDevM ?? null,
        similarityPct: solution.similarityPct,
        waypointCount: wps.length,
        overlapRatio: solution.overlapRatio,
        trimSpurs: Boolean(trimSpurs),
        maxDevM: solution.maxDevM ?? 0,
        spurTrimmedM: solution.spurTrimmedM ?? 0,
        travelMode,
        direction: solution.direction || direction,
      });
    } catch (err) {
      if (ctx.isAbortError(err) || run.cancelled) return;
      console.warn('Shape route generate failed:', err);
      ctx.showNotification(err.message || translatePhrase('繪圖板路線生成失敗'), 'error', 3200);
    } finally {
      shapeGenerating = false;
      ctx.pausableLoadRuns.delete(run);
      if (shapeGenerateRun === run) shapeGenerateRun = null;
      busyTask.end();
    }
  }

  async function iterateShapeRoute() {
    if (shapeGenerating) return;
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    if (!lastShapeOptimizationResult || !lastShapeOptimizationResult.strokePts) {
      ctx.showNotification('請先在繪圖板產生路線', 'warning');
      return;
    }
    const controller = new AbortController();
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: translatePhrase('繪圖板路線生成中'),
      detail: translatePhrase('取得周邊路網圖資...'),
      progress: 0,
      lockScope: 'none',
    });
    const run = {
      id: `shape_iter_${Date.now()}`,
      cancelled: false,
      paused: false,
      lockScope: 'none',
      _resume: null,
      busyTask,
      controller,
    };
    shapeGenerateRun = run;
    shapeGenerating = true;
    ctx.registerPausableLoad(run);

    try {
      const prev = lastShapeOptimizationResult;
      const targetM = prev.targetM;
      const anchor = prev.anchor;
      const strokePts = prev.strokePts;
      const trimSpurs = prev.trimSpurs ?? (shapeTrimSpursInput ? shapeTrimSpursInput.checked : true);
      const travelMode = prev.travelMode || readShapeTravelMode();
      const direction = prev.direction || readShapeDirection();
      const osmRadiusM = Math.max(1800, Math.min(12000, Math.round(targetM * 0.65)));

      busyTask.set({ detail: translatePhrase('取得周邊路網圖資...'), progress: 15 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      await ctx.waitIfLoadPaused(run);
      if (run.cancelled) return;

      const graphParams = prev.graphParams || { centerLatLon: anchor, distM: osmRadiusM, anchorGeo: anchor };
      const loaded = await shapeSolverClient.call(
        'loadGraph',
        {
          graphId: prev.graphId,
          centerLatLon: graphParams.centerLatLon,
          distM: graphParams.distM,
          mode: travelMode,
          anchorGeo: graphParams.anchorGeo || anchor,
          useFallbackGraph: shouldUseFallbackOsmGraph(),
        },
        { signal: controller.signal }
      );
      if (run.cancelled) return;
      await ctx.waitIfLoadPaused(run);

      busyTask.set({ detail: translatePhrase('校正目標距離...'), progress: 30 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      await ctx.waitIfLoadPaused(run);
      if (run.cancelled) return;

      const calibratedScale = nextCalibratedTarget(
        prev.optimalScaleM || targetM,
        prev.actualLengthM || targetM,
        targetM
      );

      let nextAnchor = anchor;
      let nextAngleDeg = prev.optimalAngleDeg || 0;
      let nextStartFraction = prev.optimalStartFraction ?? null;
      let nextTriedCount = prev.triedCandidateCount ?? 0;
      let nextRefineLevel = prev.refineLevel ?? 0;
      let bucketTargetM = null;
      let startNodeCandidates = null;
      const candidatePool = Array.isArray(prev.candidatePool) ? prev.candidatePool : [];
      const angleTol = prev.angleTol ?? 0;

      if (prev.solver === 'layered') {
        if (nextTriedCount < candidatePool.length) {
          const nextCand = candidatePool[nextTriedCount];
          nextTriedCount += 1;
          nextAnchor = nextCand.cand || nextCand.anchor || anchor;
          nextAngleDeg = nextCand.angleDeg != null ? nextCand.angleDeg : nextAngleDeg;
          nextStartFraction = nextCand.startFraction ?? nextStartFraction;
        } else {
          if (nextRefineLevel === 0) {
            bucketTargetM = 52;
            startNodeCandidates = 8;
          } else {
            bucketTargetM = 42;
            startNodeCandidates = 10;
            if (angleTol > 0) {
              nextAngleDeg += nextRefineLevel % 2 === 1 ? 6 : -6;
            }
          }
          nextRefineLevel += 1;
        }
      }

      let prevOptimizer = null;
      if (prev.graph) {
        const { GPSArtOptimizer } = await ensureGpsArtModule();
        prevOptimizer = new GPSArtOptimizer(prev.graph);
      }

      const solution = await runShapePipeline({
        strokePts,
        anchor: nextAnchor,
        targetM,
        rotationDeg: nextAngleDeg,
        startFraction: nextStartFraction,
        strokes: prev.strokes || null,
        trimSpurs,
        graphId: loaded.graphId,
        fallbackOsmParams: graphParams,
        graph: prev.graph || null,
        optimizer: prevOptimizer,
        initialScaleM: prev.solver === 'layered' ? null : calibratedScale,
        travelMode,
        direction,
        bucketTargetM,
        startNodeCandidates,
        run,
        onProgress: ({ detail, progress }) => {
          busyTask.set({
            detail,
            progress: 30 + Math.round(progress * 65),
          });
        },
      });

      if (run.cancelled) return;
      if (solution) {
        solution.iteration = (prev.iteration || 1) + 1;
        solution.graphId = loaded.graphId;
        solution.graphParams = graphParams;
        solution.targetM = targetM;
        solution.anchor = nextAnchor;
        solution.strokePts = strokePts;
        solution.strokes = prev.strokes || null;
        solution.trimSpurs = trimSpurs;
        solution.travelMode = travelMode;
        solution.direction = direction;
        solution.candidatePool = candidatePool;
        solution.triedCandidateCount = nextTriedCount;
        solution.refineLevel = nextRefineLevel;
        solution.angleTol = angleTol;

        const simGain = solution.similarityPct - prev.similarityPct;
        const newLenDiff = Math.abs(solution.actualLengthM - targetM);
        const prevLenDiff = Math.abs(prev.actualLengthM - targetM);

        if (simGain > 0 || (simGain === 0 && newLenDiff <= prevLenDiff)) {
          lastShapeOptimizationResult = solution;
          drawShapePreview(solution.targetGeometryGeo, solution.routedGeometryGeo);
          if (solution.routedGeometryGeo && solution.routedGeometryGeo.length > 0) {
            ctx.mapManager.map.fitBounds(L.polyline(solution.routedGeometryGeo).getBounds(), { padding: [40, 40] });
          }
          ctx.showNotification(`已持續迭代更新最佳解 (相似度 ${solution.similarityPct}%)`, 'success', 2500);
        } else {
          prev.iteration = solution.iteration;
          prev.candidatePool = candidatePool;
          prev.triedCandidateCount = nextTriedCount;
          prev.refineLevel = nextRefineLevel;
          prev.angleTol = angleTol;
          ctx.showNotification(`迭代完成，目前已為最高相似度最佳解 (${prev.similarityPct}%)`, 'info', 2500);
        }
      }

      if (shapeReadoutEl) {
        const active = lastShapeOptimizationResult;
        const rows = [
          ['航點', String(active.keyWaypoints.length)],
          ['目標距離', formatDistance(targetM)],
          ['實際距離', formatDistance(active.actualLengthM)],
          ['形狀相似度', `${active.similarityPct}%`],
        ];
        if (active.direction && active.direction !== 'any') {
          rows.push(['前進方向', active.direction === 'cw' ? '順' : '逆']);
        }
        if (Number.isFinite(active.meanDevM)) {
          rows.push(['平均偏差', formatDistance(active.meanDevM)]);
        }
        if (Number.isFinite(active.maxDevM)) {
          rows.push(['最大偏差', formatDistance(active.maxDevM)]);
        }
        if (active.spurTrimmedM > 0) {
          rows.push(['來回修剪', formatDistance(active.spurTrimmedM * 2)]);
        }
        if (active.optimalAngleDeg !== 0) {
          rows.push(['最佳方位', `${Math.round(active.optimalAngleDeg)}°`]);
        }
        if (active.iteration != null) {
          rows.push(['迭代次數', `第 ${active.iteration} 次迭代最佳解`]);
        }
        rows.push(['重複折返率', `${(active.overlapRatio * 100).toFixed(1)}%`]);
        rows.push(['損失評分', `${active.objectiveScore.toFixed(2)}`]);
        shapeReadoutEl.innerHTML = rows.map(([label, value]) =>
          `<div class="mr-row"><span class="mr-label">${translatePhrase(label)}</span><span class="mr-value">${value}</span></div>`
        ).join('');
      }
      busyTask.set({ detail: translatePhrase('完成路線規劃'), progress: 100 });
    } catch (err) {
      if (ctx.isAbortError(err) || run.cancelled) return;
      console.warn('Shape route iterate failed:', err);
      ctx.showNotification(err.message || translatePhrase('繪圖板路線生成失敗'), 'error', 3200);
    } finally {
      shapeGenerating = false;
      ctx.pausableLoadRuns.delete(run);
      if (shapeGenerateRun === run) shapeGenerateRun = null;
      busyTask.end();
    }
  }

  async function exportShapeRouteGpx() {
    if (!lastShapeOptimizationResult || !lastShapeOptimizationResult.routedGeometryGeo || lastShapeOptimizationResult.routedGeometryGeo.length < 2) {
      ctx.showNotification('請先在繪圖板產生路線', 'warning');
      return;
    }
    try {
      const { GpxExporter } = await ctx.ensureRouteExporters();
      const routeCoords = lastShapeOptimizationResult.routedGeometryGeo;
      const waypoints = lastShapeOptimizationResult.keyWaypoints && lastShapeOptimizationResult.keyWaypoints.length >= 2
        ? lastShapeOptimizationResult.keyWaypoints
        : routeCoords;
      const wpData = waypoints.map((pt, i) => ({
        lat: pt[0],
        lng: pt[1],
        label: i === 0 ? '起點' : (i === waypoints.length - 1 ? '終點' : `航點 ${i + 1}`),
        isWaypoint: true,
        isReturn: false,
      }));
      const presetName = currentShapePreset || 'art';
      const filename = `GPS_Art_${presetName}_${Math.round(lastShapeOptimizationResult.actualLengthM)}m`;
      const gpxXml = GpxExporter.generate(wpData, routeCoords, [], filename, { includeWeather: false });
      await platform.shareFile(GpxExporter.createDownloadPayload(gpxXml, `${filename}.gpx`));
      ctx.showNotification('已匯出 GPX 檔案', 'success');
    } catch (err) {
      console.error('Shape GPX export failed:', err);
      ctx.showNotification('匯出 GPX 失敗', 'error');
    }
  }

  // Pull every waypoint onto the walkable network so none sits away from a
  // road and every leg is foot-routable. Snapping can collapse neighbours
  // onto the same spot — dedupe within 30 m (loop closure included), keeping
  // each surviving waypoint paired with its arc fraction so refinement and
  // ring re-scaling stay aligned. Falls back to the raw points when snapping
  // thins the loop below 3 points.
  async function snapShapeWaypoints(ring, ts, anchor = null, travelMode = 'foot') {
    const raw = waypointsFromTs(ring, ts);
    const profile = osrmProfileForTravelMode(travelMode);
    let snaps = null;
    try {
      snaps = await ctx.routeEngine.snapToFootNetwork(raw, profile);
    } catch (_e) { }

    let snappedPts = null;
    if (Array.isArray(snaps) && snaps.length === raw.length && snaps.some((s) => s.snapped)) {
      snappedPts = snaps.map((s, i) => (s.snapped ? s.point : raw[i]));
    }

    const graph = lastShapeOptimizationResult?.graph || null;
    if (graph) {
      const { GPSArtOptimizer } = await ensureGpsArtModule();
      const optimizer = new GPSArtOptimizer(graph);
      snappedPts = (snappedPts || raw).map((pt, i) => {
        const basePt = (i === 0 && anchor) ? [anchor[0], anchor[1]] : pt;
        const xy = graph.geoToXy(basePt[0], basePt[1]);
        const node = optimizer.snapPointToRoad(xy, true, { travelMode });
        return node ? graph.xyToGeo(node.x, node.y) : basePt;
      });
    }

    if (!snappedPts) {
      snappedPts = raw.map((pt, i) => (i === 0 && anchor ? [anchor[0], anchor[1]] : pt));
    }

    const kept = [];
    snappedPts.forEach((pt, i) => {
      const prev = kept[kept.length - 1];
      if (prev && haversineDistance(prev.wp, pt) < 30) return;
      kept.push({ t: ts[i], wp: pt });
    });
    if (kept.length >= 2 && haversineDistance(kept[0].wp, kept[kept.length - 1].wp) < 30) kept.pop();
    if (kept.length < 3) {
      if (anchor && raw.length > 0) raw[0] = [anchor[0], anchor[1]];
      return { ts: [...ts], wps: raw };
    }
    return { ts: kept.map((k) => k.t), wps: kept.map((k) => k.wp) };
  }

  // Dashed outline of the target shape stays on the map for comparison with
  // the road-snapped result (cleared on 清除 / panel close).
  function drawShapePreview(targetRing, routedCoords = null) {
    ensureShapePreviewLayer().clearLayers();
    if (Array.isArray(targetRing) && targetRing.length > 0) {
      const closed = targetRing.length >= 3 ? [...targetRing, targetRing[0]] : targetRing;
      L.polyline(closed, {
        color: '#a855f7', weight: 2, opacity: 0.65, dashArray: '6 6', interactive: false,
      }).addTo(shapePreviewLayer);
    }
    if (Array.isArray(routedCoords) && routedCoords.length > 0) {
      L.polyline(routedCoords, {
        color: '#8b5cf6', weight: 3.5, opacity: 0.85, interactive: false,
      }).addTo(shapePreviewLayer);
    }
  }

  // Bulk-replace waypoints without per-point recalculation (import pattern),
  // then trigger one routing pass over the new loop.
  function applyShapeWaypoints(wps) {
    const cb = ctx.mapManager.onWaypointChange;
    ctx.mapManager.onWaypointChange = () => { };
    try {
      ctx.mapManager.clearWaypoints();
      wps.forEach(([lat, lng]) => ctx.mapManager.addWaypoint(lat, lng));
      if (wps.length > 0) {
        ctx.mapManager._lastPlacedCoordinate = { lat: wps[0][0], lng: wps[0][1], time: Date.now(), source: 'waypoint' };
      }
    } finally {
      ctx.mapManager.onWaypointChange = cb;
    }
    ctx.onWaypointsChanged(ctx.mapManager.waypoints);
    ctx.mapManager.fitToRoute();
  }

  // Called by the route-planning pipeline once a shape-generated route has been
  // computed. Staged, each stage bounded and re-entered via the next route
  // completion: ① mileage calibration (≤2 full-step rounds, waypoints
  // re-selected), ② deviation-driven refinement (≤3 rounds, insertions kept
  // only when the shape measurably improves), ③ damped re-calibration keeping
  // the refined waypoints (≤2 rounds, reverted when it worsens the mileage);
  // then the similarity report.
  function onShapeRoutePlanned() {
    const run = shapeRouteRun;
    if (!run) return;
    // A continuation is still snapping/applying — this completion is a stray
    // (e.g. a deferred setting flushed a same-waypoint re-plan); ignore it.
    if (run.busy) return;
    // Waypoints / route mode / nav flags changed since we applied them (user
    // edit or deferred busy-setting) — the user took over, stand down.
    if (ctx.routeStateSignature(ctx.mapManager.waypoints) !== run.appliedKey) { shapeRouteRun = null; return; }
    const coords = ctx.currentRouteCoords;
    if (!Array.isArray(coords) || coords.length < 2) { shapeRouteRun = null; return; }
    const actualM = totalDistance(coords);

    if (run.finalize) { finishShapeRun(run, actualM); return; }

    // A guarded step (refinement / spur trim / post-calibration) just
    // re-routed: keep it only when it actually helped, else restore the
    // previous waypoint set. Without this, a network coarser than the drawn
    // feature makes refinement buy mileage with no shape gain, and full-step
    // re-scaling oscillates.
    if (run.pendingCheck) {
      const check = run.pendingCheck;
      run.pendingCheck = null;
      let ok;
      if (check.kind === 'refine') {
        const dev = ringRouteDeviation(run.ring, coords);
        ok = dev.maxM <= check.devMaxM * 0.9 || dev.meanM <= check.devMeanM * 0.85;
      } else if (check.kind === 'spur') {
        const remainM = totalSpurLengthM(detectRouteSpurs(coords));
        ok = remainM < check.spurTotalM;
        // Record the MEASURED shrink, not the planned one — a pass that removes
        // one whisker while another persists must not claim both.
        if (ok) run.spurTrimmedM = (check.spurTrimmedPrev || 0) + (check.spurTotalM - remainM);
      } else {
        ok = Math.abs(actualM - run.targetM) <= Math.abs(check.actualM - run.targetM);
      }
      if (!ok) { restoreShapeState(run, check); return; }
    }

    // Initial calibration only before refinement starts — its waypoint
    // re-selection would discard refinement insertions.
    if (run.refineAttempt === 0 && run.attempt < 2 && needsDistanceCalibration(actualM, run.targetM)) {
      ctx.showNotification('正在依實際里程校準距離...', 'info', 2000);
      run.busy = true;
      continueShapeCalibration(run, actualM).then((ok) => {
        run.busy = false;
        // Round couldn't proceed — skip to the later stages on the current route.
        if (!ok && shapeRouteRun === run) { run.attempt = 2; onShapeRoutePlanned(); }
      });
      return;
    }

    if (run.refineAttempt < 3) {
      const minDevM = shapeOffShapeM(run);
      const nextTs = planRefinementTs(run.ring, run.ts, coords, ctx.mapManager.waypoints, { minDevM, maxInsert: 4, maxTotal: 30 });
      if (nextTs) {
        ctx.showNotification('正在優化路線形狀...', 'info', 2000);
        run.busy = true;
        continueShapeRefinement(run, ringRouteDeviation(run.ring, coords), nextTs, actualM).then((ok) => {
          run.busy = false;
          if (!ok && shapeRouteRun === run) { run.refineAttempt = 3; onShapeRoutePlanned(); }
        });
        return;
      }
      run.refineAttempt = 3;   // converged — stop probing
    }

    // Spur trim (opt-in toggle): the drawn figure should ENCLOSE area, so
    // every waypoint sitting on a zero-area out-and-back whisker — even one
    // tracing a sharp tip — is pulled back to the whisker's junction (the tip
    // rounds off). Junction points already lie on the routed track, so this
    // stage needs no snapping (synchronous). Alternates with the mileage
    // stage below across completions; each pass must strictly shrink the
    // whisker total or it is reverted.
    if (run.trimSpurs && run.spurAttempt < 3) {
      const spursNow = detectRouteSpurs(coords);
      const plan = spursNow.length
        ? planSpurRetraction(coords, ctx.mapManager.waypoints, run.ts, run.ring)
        : null;
      // No retractable whisker right now — fall through without consuming a
      // pass; the mileage stage below may re-create one to fix next time.
      if (plan) {
        run.spurAttempt += 1;
        ctx.showNotification('正在修剪來回路段...', 'info', 2000);
        run.pendingCheck = {
          kind: 'spur',
          spurTotalM: totalSpurLengthM(spursNow),
          spurTrimmedPrev: run.spurTrimmedM,
          actualM,
          ring: run.ring,
          ts: run.ts,
          scaledTargetM: run.scaledTargetM,
          wps: ctx.mapManager.waypoints.map((w) => [...w]),
        };
        run.ts = plan.ts;
        run.appliedKey = ctx.routeStateSignature(plan.wps);
        applyShapeWaypoints(plan.wps);
        return;
      }
    }

    if (run.postCalibAttempt < 4 && needsDistanceCalibration(actualM, run.targetM, 0.08)) {
      ctx.showNotification('正在依實際里程校準距離...', 'info', 2000);
      run.busy = true;
      continueShapePostCalibration(run, actualM).then((ok) => {
        run.busy = false;
        if (!ok && shapeRouteRun === run) finishShapeRun(run, actualM);
      });
      return;
    }

    finishShapeRun(run, actualM);
  }

  // Per-run deviation threshold for refinement targeting.
  function shapeOffShapeM(run) {
    return Math.max(45, Math.min(120, run.targetM * 0.01));
  }

  // Undo a guarded step that made things worse: re-apply the stored previous
  // waypoints (one more routing pass). After a refinement or spur-trim revert
  // the later stages may still run; after a calibration revert nothing
  // further helps.
  function restoreShapeState(run, prev) {
    run.ring = prev.ring;
    run.ts = prev.ts;
    run.scaledTargetM = prev.scaledTargetM;
    if (prev.kind === 'refine') run.refineAttempt = 3;
    else if (prev.kind === 'spur') {
      // The same inputs would replay the identical failed plan — end the stage.
      run.spurAttempt = 3;
      run.spurTrimmedM = prev.spurTrimmedPrev || 0;
    } else run.finalize = true;
    run.appliedKey = ctx.routeStateSignature(prev.wps);
    drawShapePreview(run.ring);
    applyShapeWaypoints(prev.wps);
  }

  // A route-planning failure for the shape run's own waypoints leaves no
  // completion to drive the staged machine — kill the run so it cannot resume
  // on an unrelated same-waypoint re-plan minutes later.
  function abandonShapeRunOnPlanFailure(waypoints) {
    if (shapeRouteRun && ctx.routeStateSignature(waypoints) === shapeRouteRun.appliedKey) {
      shapeRouteRun = null;
    }
  }

  // True when the user changed waypoints or route settings while a shape-run
  // continuation was awaiting its road snap — the run must not apply over them.
  function shapeRunSuperseded(run) {
    if (shapeRouteRun !== run) return true;
    if (ctx.routeStateSignature(ctx.mapManager.waypoints) !== run.appliedKey) {
      shapeRouteRun = null;   // user took over — stand down for good
      return true;
    }
    return false;
  }

  // One calibration round: request a ring perimeter scaled by target/actual and
  // replace the waypoints, which re-enters the routing pipeline. Returns false
  // when the round can't proceed (caller falls back to reporting as-is).
  async function continueShapeCalibration(run, actualM) {
    const scaledTargetM = nextCalibratedTarget(run.scaledTargetM, actualM, run.targetM);
    const ring = strokeToLatLngRing(run.strokePts, run.anchor, scaledTargetM, { rotationDeg: run.rotationDeg });
    if (!ring) return false;
    const mode = run.travelMode || currentTravelMode || 'foot';
    const snapped = await snapShapeWaypoints(ring, selectWaypointTs(ring, run.wpCount), run.anchor, mode);
    if (shapeRunSuperseded(run)) return true;   // abandon quietly
    if (snapped.wps.length < 3) return false;
    drawShapePreview(ring);
    run.ring = ring;
    run.ts = snapped.ts;
    run.scaledTargetM = scaledTargetM;
    run.attempt += 1;
    run.appliedKey = ctx.routeStateSignature(snapped.wps);
    applyShapeWaypoints(snapped.wps);
    return true;
  }

  // One refinement round: extra waypoints where the routed line strays from
  // the drawn arc. The result is verified on the next completion (pendingCheck)
  // and reverted if the added waypoints didn't move the route toward the shape.
  async function continueShapeRefinement(run, dev, nextTs, actualM) {
    const mode = run.travelMode || currentTravelMode || 'foot';
    const snapped = await snapShapeWaypoints(run.ring, nextTs, run.anchor, mode);
    if (shapeRunSuperseded(run)) return true;
    // Snap-dedupe ate every insertion — nothing new to route.
    if (snapped.wps.length < 3 || snapped.wps.length <= ctx.mapManager.waypoints.length) return false;
    run.pendingCheck = {
      kind: 'refine',
      devMaxM: dev.maxM,
      devMeanM: dev.meanM,
      actualM,
      ring: run.ring,
      ts: run.ts,
      scaledTargetM: run.scaledTargetM,
      wps: ctx.mapManager.waypoints.map((w) => [...w]),
    };
    run.refineAttempt += 1;
    run.ts = snapped.ts;
    run.appliedKey = ctx.routeStateSignature(snapped.wps);
    applyShapeWaypoints(snapped.wps);
    return true;
  }

  // Post-refinement mileage correction: re-scale the ring but keep the refined
  // arc fractions. Damped step — mileage is not linear in perimeter once
  // snap-dedupe starts dropping waypoints on a shrinking ring, and a full step
  // oscillates. Verified on the next completion like refinement.
  async function continueShapePostCalibration(run, actualM) {
    const scaled = Math.max(run.targetM * 0.4, Math.min(run.targetM * 2.5,
      run.scaledTargetM * Math.sqrt(run.targetM / actualM)));
    const ring = strokeToLatLngRing(run.strokePts, run.anchor, scaled, { rotationDeg: run.rotationDeg });
    if (!ring) return false;
    const mode = run.travelMode || currentTravelMode || 'foot';
    const snapped = await snapShapeWaypoints(ring, run.ts, run.anchor, mode);
    if (shapeRunSuperseded(run)) return true;
    if (snapped.wps.length < 3) return false;
    run.pendingCheck = {
      kind: 'postCalib',
      actualM,
      ring: run.ring,
      ts: run.ts,
      scaledTargetM: run.scaledTargetM,
      wps: ctx.mapManager.waypoints.map((w) => [...w]),
    };
    run.postCalibAttempt += 1;
    run.ring = ring;
    run.ts = snapped.ts;
    run.scaledTargetM = scaled;
    run.appliedKey = ctx.routeStateSignature(snapped.wps);
    drawShapePreview(ring);
    applyShapeWaypoints(snapped.wps);
    return true;
  }

  function finishShapeRun(run, actualM) {
    shapeRouteRun = null;
    const pct = Math.round(shapeSimilarity(ctx.currentRouteCoords, run.ring) * 100);
    // Worst deviation between drawn ring and routed geometry (bidirectional)
    const maxDevM = Math.round(ringRouteDeviation(run.ring, ctx.currentRouteCoords, { bidirectional: true }).maxM);
    if (shapeReadoutEl && !shapePanel?.classList.contains('hidden')) {
      const rows = [
        ['航點', String(ctx.mapManager.waypoints.length)],
        ['目標距離', formatDistance(run.targetM)],
        ['實際距離', formatDistance(actualM)],
      ];
      if (run.rotationDeg) rows.push(['方位調整', `${Math.round(run.rotationDeg)}°`]);
      rows.push(['形狀相似度', `${pct}%`]);
      if (Number.isFinite(maxDevM)) rows.push(['最大偏差', formatDistance(maxDevM)]);
      // Whisker length is one-way; the runner saved the out AND the back.
      if (run.spurTrimmedM > 0) rows.push(['來回修剪', formatDistance(run.spurTrimmedM * 2)]);
      shapeReadoutEl.innerHTML = rows.map(([label, value]) =>
        `<div class="mr-row"><span class="mr-label">${translatePhrase(label)}</span><span class="mr-value">${value}</span></div>`
      ).join('');
    }
    ctx.showNotification(`形狀相似度 ${pct}%`, 'info', 2500);
    ctx.emitTestEvent('shape-route-finished', {
      actualM,
      targetM: run.targetM,
      similarityPct: pct,
      maxDevM,
      waypointCount: ctx.mapManager.waypoints.length,
      trimSpurs: !!run.trimSpurs,
      spurTrimmedM: run.spurTrimmedM || 0,
    });
  }

  btnShapeTool?.addEventListener('click', () => {
    setShapeActive(shapePanel?.classList.contains('hidden'));
    ctx.closeRadialMenu();
  });
  document.getElementById('btn-shape-close')?.addEventListener('click', () => setShapeActive(false));
  document.getElementById('btn-shape-clear')?.addEventListener('click', clearShapeBoard);
  document.getElementById('btn-shape-generate')?.addEventListener('click', generateShapeRoute);
  document.getElementById('btn-shape-export-gpx')?.addEventListener('click', exportShapeRouteGpx);
  btnShapeIterate?.addEventListener('click', iterateShapeRoute);
  btnShapeUndo?.addEventListener('click', shapeUndo);
  btnShapeRedo?.addEventListener('click', shapeRedo);
  btnShapeModeToggle?.addEventListener('click', () => {
    setShapeToolMode(shapeToolMode === 'pen' ? 'eraser' : 'pen');
  });
  shapePresetChips?.addEventListener('click', (e) => {
    const btn = e.target.closest('.shape-preset-chip');
    if (!btn) return;
    applyShapePreset(btn.dataset.preset);
  });

  return {
    abandonShapeRunOnPlanFailure,
    cancelShapeGenerate,
    drawShapePreview,
    getLastShapeOptimizationResult: () => lastShapeOptimizationResult,
    onShapeRoutePlanned,
    readShapeAngleTolDeg,
    readShapeDirection,
    readShapeDistanceKm,
    restoreMapToolsState,
    setShapeActive,
    shapeAllPoints,
    isShapeGenerating: () => shapeGenerating,
    shapePanel,
    getShapeStrokes: () => shapeStrokes,
  };
}
