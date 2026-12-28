/**
 * 3D Terrain Viewer controller — player, playlist, STL/3MF export, landmark/relive cards, and bottom-panel view toggle.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import L from 'leaflet';
import { cumulativeDistances, formatDistance, formatElevation, interpolateReturnColorRgb, interpolateRouteColor, interpolateRouteColorRgb } from '../modules/utils.js';
import { computeCumulativeTimes, computeFatigueSeries, formatDurationHHMM } from '../modules/paceEngine.js';
import { LANGUAGES, getLanguage, setLanguage, t, tWmo, translatePhrase } from '../modules/i18n.js';

export function createTerrainViewerController(ctx) {
  // =========== 3D Terrain Viewer ===========
  const btnFavoriteQuick = document.getElementById('btn-favorite-quick');
  const btnView3d = document.getElementById('btn-view-3d');
  const tvBackBtn = document.getElementById('tv-back-btn');
  const terrainViewerEl = document.getElementById('terrain-viewer');
  const terrainCanvasWrap = document.getElementById('terrain-canvas-wrap');
  const tvRedrawBtn = document.getElementById('tv-redraw-btn');
  const tvExportBtn = document.getElementById('tv-export-btn');
  const tvExportMenu = document.getElementById('tv-export-menu');
  const tvExportStl = document.getElementById('tv-export-stl');
  const tvExport3mf = document.getElementById('tv-export-3mf');
  const tvLanguageSelect = document.getElementById('tv-language-select');
  const tvToggleTheme = document.getElementById('tv-toggle-theme');
  const tpPlay = document.getElementById('tp-play');
  const tpFollow = document.getElementById('tp-follow');
  const tpSlider = document.getElementById('tp-slider');
  const tpProgressLabel = document.getElementById('tp-progress-label');
  const tpTimeLabel = document.getElementById('tp-time-label');
  const tpSpeedToggle = document.getElementById('tp-speed-toggle');
  const tpSpeedValue = document.getElementById('tp-speed-value');
  const tpSpeedMenu = document.getElementById('tp-speed-menu');
  const tpSpeedOpts = document.querySelectorAll('.tp-speed-opt');
  const tpPlaylistBtn = document.getElementById('tp-playlist-btn');
  const tpPlaylistMenu = document.getElementById('tp-playlist-menu');
  const tvInfoPanel = document.getElementById('tv-info-panel');
  const tvInfoCollapse = document.getElementById('tv-info-collapse');
  const tvRouteStats = document.getElementById('tv-route-stats');
  const tvWpCount = document.getElementById('tv-wp-count');
  const tvWpList = document.getElementById('tv-wp-list');
  const tvToggleContour = document.getElementById('tv-toggle-contour');
  const tvContourLabel = document.getElementById('tv-contour-label');
  const tvToggleContourLabels = document.getElementById('tv-toggle-contour-labels');
  const tvToggleWeather = document.getElementById('tv-toggle-weather');
  const tvWeatherLabel = document.getElementById('tv-weather-label');
  const tvToggleEffects = document.getElementById('tv-toggle-effects');
  const tvToggleFeatures = document.getElementById('tv-toggle-features');
  const tvToggleCatchment = document.getElementById('tv-toggle-catchment');
  const tvToggleSatellite = document.getElementById('tv-toggle-satellite');
  const tvToggleLabelSize = document.getElementById('tv-toggle-labelsize');
  const tvLabelSizeLabel = document.getElementById('tv-labelsize-label');
  const tvToggleView = document.getElementById('tv-toggle-view');
  const tvViewLabel = document.getElementById('tv-view-label');
  const tvToggleNormalize = document.getElementById('tv-toggle-normalize');
  const tvLiveHud = document.getElementById('tv-live-hud');
  const tvHudCollapse = document.getElementById('tv-hud-collapse');
  const tvMarkerDetail = document.getElementById('tv-marker-detail');
  const tvMarkerDetailBody = document.getElementById('tv-marker-detail-body');
  const tvMarkerDetailClose = document.getElementById('tv-marker-detail-close');
  const tvHudClock = document.getElementById('tv-hud-clock');
  const tvHudDate = document.getElementById('tv-hud-date');
  const tvHudWxIcon = document.getElementById('tv-hud-wx-icon');
  const tvHudWxTemp = document.getElementById('tv-hud-wx-temp');
  const tvHudDist = document.getElementById('tv-hud-dist');
  const tvHudElev = document.getElementById('tv-hud-elev');
  const tvHudSpeed = document.getElementById('tv-hud-speed');
  const tvHudGrade = document.getElementById('tv-hud-grade');
  const tvHudFatigueRow = document.getElementById('tv-hud-fatigue-row');
  const tvHudFatigueFill = document.getElementById('tv-hud-fatigue-fill');
  const tvHudFatiguePct = document.getElementById('tv-hud-fatigue-pct');
  const tvLoading = document.getElementById('tv-loading');
  const tvLoadingTitle = document.getElementById('tv-loading-title');
  const tvLoadingDetail = document.getElementById('tv-loading-detail');
  const tvLoadingFill = document.getElementById('tv-loading-fill');
  const tvLoadingPercent = document.getElementById('tv-loading-percent');
  const tvLoadingAbort = document.getElementById('tv-loading-abort');
  const tvLoadingToggle = document.getElementById('tv-loading-toggle');
  const tvLoadingCancel = document.getElementById('tv-loading-cancel');
  const tvWpCard = document.getElementById('tv-wp-card');
  const tvWpCardBody = document.getElementById('tv-wp-card-body');
  let tvWpCardLeaveTimer = null;
  let tvWpCardHideTimer = null;

  let terrainViewer = null;
  // The 3D stack (terrainViewer.js plus the ~592 kB Three.js chunk it pulls in) is
  // the largest thing in the bundle and does nothing until the viewer opens, so it
  // is imported on demand instead of at first paint. The promise is memoised so
  // reopening never refetches, and a FAILED import clears the memo — otherwise one
  // bad network moment would cache the rejection and 3D would stay broken for the
  // rest of the session.
  let terrainViewerModulePromise = null;
  function ensureTerrainViewerModule() {
    if (!terrainViewerModulePromise) {
      terrainViewerModulePromise = import('../modules/terrainViewer.js')
        .catch((err) => { terrainViewerModulePromise = null; throw err; });
    }
    return terrainViewerModulePromise;
  }
  // Warm it once the app is idle. Offline 3D (replaying a route whose terrain is
  // already in the Cache API) used to work because the static import had fetched
  // Three.js at page load; without this the user could go offline having never
  // opened 3D and find the chunk unfetched. Deferring to idle keeps it off the
  // first-paint path while costing the same bytes it always did. Failures are
  // swallowed here — the on-demand import retries.
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => { ensureTerrainViewerModule().catch(() => {}); }, { timeout: 8000 });
  } else {
    setTimeout(() => { ensureTerrainViewerModule().catch(() => {}); }, 4000);
  }
  // True while the toolbar "更新" rebuild is running. A redraw must never kick the
  // user out of the viewer: if the rebuild fails or is aborted we keep the model
  // that's already on screen instead of closing back to the planning page.
  let terrainRefreshing = false;
  // Content signature (route + departure + weather) of the model currently resident
  // in the viewer. Re-opening the 3D page with an identical signature re-shows the
  // cached scene instantly instead of re-running the build/progress bar; it only
  // rebuilds when something actually changed or the user hits "更新" (redraw).
  let terrainBuiltSignature = null;
  // Set false by handleTerrainLoadState whenever a build aborts/errors, so a
  // failed redraw doesn't get its (new) signature recorded against the stale scene.
  let terrainLastLoadOk = true;

  // --- 3D player playlist: hop between the current route and a saved favourite
  // without leaving the viewer. Peeking at a favourite must not clobber an
  // unsaved current route, so the live route (waypoints/settings/weather) is
  // snapshotted before switching away and restored when switching back — or
  // when the viewer closes while a favourite is showing. Each source's camera
  // pose/progress/speed is remembered by cache key so hopping back resumes
  // instead of re-flying the default view every time.
  let terrainActiveRouteKey = null;    // 'current' | `fav:<id>` — source shown now
  let terrainActiveCacheKey = null;    // grid-cache key actually built for it
  let terrainCurrentRouteSnapshot = null;
  const terrainViewStates = {};        // cacheKey -> { pos, target, progress, speed }

  // Remember whether the 3D viewer was open (and for which route) so a browser/
  // PWA reload — e.g. the OS discarding a backgrounded webview when the user
  // switches apps and comes back — restores the 3D page instead of silently
  // dropping to the 2D planning home. Only the route identity is stored; the
  // scene itself is rebuilt from the (cached) elevation grid + 圖資 on restore.
  const LS_TERRAIN_OPEN_KEY = 'mappingElf_terrain3dOpen';

  function persistTerrainOpenState() {
    try {
      if (terrainActiveRouteKey && !terrainViewerEl.classList.contains('hidden')) {
        localStorage.setItem(LS_TERRAIN_OPEN_KEY, JSON.stringify({ routeKey: terrainActiveRouteKey }));
      } else {
        localStorage.removeItem(LS_TERRAIN_OPEN_KEY);
      }
    } catch (_) { /* noop */ }
  }

  function clearTerrainOpenState() {
    try { localStorage.removeItem(LS_TERRAIN_OPEN_KEY); } catch (_) { /* noop */ }
  }

  // --- 3D terrain cache -----------------------------------------------------
  // The elevation-grid download is the slow part of building the 3D model, so the
  // result (grid + bbox) is cached and reused. Cache keys are either `fav:<id>`
  // (a saved favourite) or `route:<hash>` (the current / imported route). Reopening
  // the same route then loads instantly. Favourite entries are pruned when their
  // favourite is gone; route entries are capped to the most-recent few.
  const LS_TERRAIN_CACHE_KEY = 'mappingElf_terrain3dCache';
  const TERRAIN_ROUTE_CACHE_MAX = 8;

  // The downloaded vector map features (圖資: roads/rivers/water/land cover/
  // buildings) are cached separately via the Cache API instead of localStorage —
  // a dense urban bbox easily produces a multi-MB payload that would blow past
  // localStorage's ~5 MB quota (and used to be skipped outright past 1.5 MB), so
  // reopening the 3D page would silently re-hit Overpass every time. The Cache
  // API shares the browser's much larger storage-quota budget, so 圖資 now
  // reliably survives a page reload/reopen.
  const TERRAIN_FEATURES_CACHE_NAME = 'mapping-elf-terrain3d-features-v3';
  const TERRAIN_FEATURES_URL_PREFIX = 'https://mapping-elf.local/terrain-features/';

  // --- 3D viewer display settings (persisted across reloads) ----------------
  // The top-right display toggles (等高線/高程/天氣/日夜/特效/圖資/字體) plus the new
  // 海拔歸一化 toggle are remembered so reopening or reloading the 3D page keeps the
  // user's chosen look instead of snapping back to defaults.
  const LS_TERRAIN_DISPLAY_KEY = 'mappingElf_terrain3dDisplay';
  const TERRAIN_WEATHER_STATES = ['on', 'noAnim', 'off'];
  const TERRAIN_DISPLAY_DEFAULTS = Object.freeze({
    contour: 'high',        // high | low | none
    contourLabels: true,
    weather: 'on',          // on (hints+動畫) | noAnim (hints only) | off (all off)
    effects: true,          // 地標裝飾（峰頂／樹木／高塔／觀景點／紀念碑模型）
    features: true,
    catchment3d: false,     // 集水區疊加（開啟時自動計算各主航點集水範圍，貼合地形）
    labelSize: 'none',      // none | large | small
    elevNormalized: false,
    followCam: true,        // Relive 式運鏡：播放時鏡頭跟拍人物
    satellite: false,       // 衛星影像疊加（Esri 空拍圖貼合地形表面）
  });
  // 日夜光照恆為開啟（早期版本有 daynight 開關，已移除）：日夜只影響 3D 物件與天空
  // 背景，地形網格改由固定日照 rig 渲染（見 terrainViewer 的 layers 設定）。

  function loadTerrainDisplaySettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_TERRAIN_DISPLAY_KEY) || '{}');
      if (!saved || typeof saved !== 'object') return { ...TERRAIN_DISPLAY_DEFAULTS };
      const merged = { ...TERRAIN_DISPLAY_DEFAULTS, ...saved };
      // Migrate the pre-3-state boolean 天氣 toggle and the old 特效(weatherfx,
      // which used to also drive weather animation) flag.
      if (typeof saved.weather === 'boolean') merged.weather = saved.weather ? 'on' : 'off';
      if (!TERRAIN_WEATHER_STATES.includes(merged.weather)) merged.weather = 'on';
      if (saved.effects === undefined && typeof saved.weatherfx === 'boolean') merged.effects = saved.weatherfx;
      delete merged.weatherfx;
      return merged;
    } catch { return { ...TERRAIN_DISPLAY_DEFAULTS }; }
  }

  let terrainDisplaySettings = loadTerrainDisplaySettings();

  function saveTerrainDisplaySettings() {
    try { localStorage.setItem(LS_TERRAIN_DISPLAY_KEY, JSON.stringify(terrainDisplaySettings)); } catch (_) { }
  }

  function loadTerrainCache() {
    try {
      const obj = JSON.parse(localStorage.getItem(LS_TERRAIN_CACHE_KEY) || '{}');
      return (obj && typeof obj === 'object') ? obj : {};
    } catch { return {}; }
  }

  function getTerrainCacheEntry(key) {
    if (!key) return null;
    const entry = loadTerrainCache()[key];
    if (entry && Array.isArray(entry.grid) && entry.bbox) return entry;
    return null;
  }

  // Cache-API-backed 圖資 store, keyed the same way as the grid cache above.
  async function loadTerrainFeaturesEntry(key) {
    if (!key || !('caches' in window)) return null;
    try {
      const cache = await caches.open(TERRAIN_FEATURES_CACHE_NAME);
      const resp = await cache.match(TERRAIN_FEATURES_URL_PREFIX + encodeURIComponent(key));
      if (!resp) return null;
      return await resp.json();
    } catch { return null; }
  }

  // Persist the downloaded vector map features so reopening the same route/
  // favourite doesn't re-hit Overpass. Only attached once a grid entry exists for
  // the key (a features-only entry with no terrain to drape onto is useless).
  async function saveTerrainFeaturesEntry(key, features) {
    if (!key || !features || !('caches' in window)) return;
    if (!loadTerrainCache()[key]) return;
    try {
      const cache = await caches.open(TERRAIN_FEATURES_CACHE_NAME);
      const body = JSON.stringify(features);
      await cache.put(TERRAIN_FEATURES_URL_PREFIX + encodeURIComponent(key), new Response(body, {
        headers: { 'Content-Type': 'application/json' },
      }));
    } catch { /* storage full / unsupported — 圖資 just re-downloads next time */ }
  }

  async function clearTerrainFeaturesEntry(key) {
    if (!key || !('caches' in window)) return;
    try {
      const cache = await caches.open(TERRAIN_FEATURES_CACHE_NAME);
      await cache.delete(TERRAIN_FEATURES_URL_PREFIX + encodeURIComponent(key));
    } catch { /* noop */ }
  }

  function pruneTerrainCache(cache) {
    const validFavKeys = new Set(ctx.favorites.map((f) => `fav:${f.id}`));
    Object.keys(cache).forEach((k) => {
      if (k.startsWith('fav:') && !validFavKeys.has(k)) { delete cache[k]; clearTerrainFeaturesEntry(k); }
    });
    const routeKeys = Object.keys(cache)
      .filter((k) => k.startsWith('route:'))
      .sort((a, b) => (cache[b].savedAt || 0) - (cache[a].savedAt || 0));
    routeKeys.slice(TERRAIN_ROUTE_CACHE_MAX).forEach((k) => { delete cache[k]; clearTerrainFeaturesEntry(k); });
  }

  function saveTerrainCacheEntry(key, grid, bbox) {
    if (!key || !Array.isArray(grid) || !bbox) return;
    const cache = loadTerrainCache();
    cache[key] = { grid, bbox, savedAt: Date.now() };
    pruneTerrainCache(cache);
    try { localStorage.setItem(LS_TERRAIN_CACHE_KEY, JSON.stringify(cache)); } catch (_) { }
  }

  function clearTerrainCacheEntry(key) {
    if (!key) return;
    const cache = loadTerrainCache();
    if (cache[key]) {
      delete cache[key];
      try { localStorage.setItem(LS_TERRAIN_CACHE_KEY, JSON.stringify(cache)); } catch (_) { }
    }
    clearTerrainFeaturesEntry(key);
  }

  // Fallback center when there is no routed path (0 or 1 waypoint): prefer the
  // single waypoint, otherwise the last GPS fix, otherwise the current map center.
  function resolveTerrainFallbackCenter() {
    const wps = ctx.mapManager.waypoints;
    if (wps && wps.length === 1 && Number.isFinite(wps[0]?.[0]) && Number.isFinite(wps[0]?.[1])) {
      return { coords: [[wps[0][0], wps[0][1]]], source: 'waypoint' };
    }
    if (Array.isArray(ctx.lastGpsLatLng) && Number.isFinite(ctx.lastGpsLatLng[0]) && Number.isFinite(ctx.lastGpsLatLng[1])) {
      return { coords: [[ctx.lastGpsLatLng[0], ctx.lastGpsLatLng[1]]], source: 'gps' };
    }
    const c = ctx.mapManager.map?.getCenter?.();
    if (c && Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
      return { coords: [[c.lat, c.lng]], source: 'center' };
    }
    return null;
  }

  // Stable cache key for the current/imported route, derived from its waypoints
  // (or a downsample of the drawn track when there are none) plus the routing
  // mode, so geometry changes invalidate the cache but reopening the same route
  // hits it.
  function terrainRouteSignature() {
    const wps = ctx.mapManager.waypoints;
    let basis;
    if (wps && wps.length >= 2) {
      basis = wps.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join('|');
    } else if (ctx.currentRouteCoords && ctx.currentRouteCoords.length >= 2) {
      const c = ctx.currentRouteCoords;
      const step = Math.max(1, Math.floor(c.length / 24));
      const pts = [];
      for (let i = 0; i < c.length; i += step) pts.push(`${c[i][0].toFixed(4)},${c[i][1].toFixed(4)}`);
      basis = pts.join('|');
    } else {
      const fb = resolveTerrainFallbackCenter();
      basis = fb ? `pt:${fb.source}:${fb.coords[0][0].toFixed(4)},${fb.coords[0][1].toFixed(4)}` : 'pt:none';
    }
    basis += `#${ctx.routeEngine.mode}|${ctx.roundTripMode ? 'rt' : ''}${ctx.oLoopMode ? 'ol' : ''}`;
    let h = 5381;
    for (let i = 0; i < basis.length; i++) h = ((h << 5) + h + basis.charCodeAt(i)) | 0;
    return `route:${(h >>> 0).toString(36)}`;
  }

  // A signature of everything that changes what the built 3D model looks like:
  // the cache key (route geometry + mode), the departure timestamp (drives the
  // clock + day/night) and the weather points (markers + sky/FX). Two opens with
  // the same signature can share the already-built scene.
  function terrainContentSignature(cacheKey, routeData) {
    const coords = routeData.coords || [];
    const wx = routeData.weatherPoints || [];
    const first = coords.length ? `${coords[0][0].toFixed(4)},${coords[0][1].toFixed(4)}` : '';
    const last = coords.length ? `${coords[coords.length - 1][0].toFixed(4)},${coords[coords.length - 1][1].toFixed(4)}` : '';
    const wxSig = wx.map((w) => {
      const c = w.coords || [];
      return `${(c[0] ?? '').toString().slice(0, 8)}:${w.weatherCode ?? ''}:${w.temperature ?? ''}`;
    }).join(';');
    return [cacheKey || '', String(routeData.timing?.startMs ?? ''), `n${coords.length}`, first, last, wxSig].join('#');
  }

  // tv-busy locks the panels/toolbar (pointer-events) for the blocking part of a
  // build. The 圖資 phase runs with blocking:false (see handleTerrainLoadState)
  // so it never engages this lock — the model stays interactive throughout.
  function setTerrainBusy(busy) {
    terrainViewerEl?.classList.toggle('tv-busy', busy);
  }

  // Single progress readout for the whole 3D build: elevation download + mesh/
  // contour build (blocking, full-screen) continues seamlessly into the
  // background 圖資 (map features) download (non-blocking, small pill) via the
  // same bar instead of resetting into a second widget — driven by
  // state.blocking from terrainViewer's unified onLoad channel.
  function handleTerrainLoadState(state) {
    if (state.active) {
      const blocking = state.blocking !== false;
      ctx.setTerrainBuildActive?.(blocking);
      setTerrainBusy(blocking);
      tvLoading?.classList.remove('hidden');
      tvLoading?.classList.toggle('tv-loading-bg', !blocking);
      const paused = !!state.paused;
      tvLoading?.classList.toggle('is-paused', paused);
      const pct = Math.max(0, Math.min(100, Math.round(state.percent || 0)));
      if (tvLoadingFill) tvLoadingFill.style.width = `${pct}%`;
      if (tvLoadingPercent) tvLoadingPercent.textContent = `${pct}%`;
      // Same rule as the busy pill: translate on the way to the DOM, so both
      // progress hosts localise regardless of what the producer handed over.
      if (state.title && tvLoadingTitle) tvLoadingTitle.textContent = translatePhrase(state.title);
      if (state.detail && tvLoadingDetail) tvLoadingDetail.textContent = translatePhrase(state.detail);
      const bar = tvLoading?.querySelector('.loading-bar');
      if (bar) bar.setAttribute('aria-valuenow', String(pct));
      // 停止/繼續 only applies to the blocking elevation-download phase (see
      // TerrainViewer.pause) — the X-cancel mirrors the busy-overlay pattern,
      // shown in the spinner centre only while paused.
      if (tvLoadingToggle) {
        tvLoadingToggle.classList.toggle('hidden', !blocking);
        tvLoadingToggle.textContent = translatePhrase(paused ? '繼續' : '停止');
        tvLoadingToggle.setAttribute('aria-pressed', String(paused));
      }
      if (tvLoadingCancel) tvLoadingCancel.classList.toggle('hidden', !paused);
      return;
    }
    // Finished, aborted, or errored.
    ctx.setTerrainBuildActive?.(false);
    setTerrainBusy(false);
    tvLoading?.classList.add('hidden');
    tvLoading?.classList.remove('tv-loading-bg', 'is-paused');
    terrainLastLoadOk = !state.aborted && !state.error;
    if (state.aborted) {
      // A failed/aborted *refresh* keeps the existing model on screen; only the
      // initial open (nothing to fall back to) closes the viewer.
      if (!terrainRefreshing) closeTerrainViewer();
      ctx.showNotification('已終止 3D 地形建立', 'info');
    } else if (state.error) {
      if (!terrainRefreshing) closeTerrainViewer();
      ctx.showNotification('3D 地形載入失敗: ' + (state.error.message || ''), 'error');
    }
  }

  function tvEscapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function renderTerrainInfoPanel(routeData) {
    if (!tvRouteStats) return;
    const s = routeData.routeStats || {};
    const fmtDist = (m) => (m == null ? '—' : (m < 1000 ? `${Math.round(m)}<span class="tv-stat-unit">m</span>` : `${(m / 1000).toFixed(2)}<span class="tv-stat-unit">km</span>`));
    const fmtElev = (m) => (m == null ? '—' : `${Math.round(m)}<span class="tv-stat-unit">m</span>`);

    const stats = [
      { label: '距離', value: fmtDist(s.distance) },
      { label: '總爬升', value: fmtElev(s.ascent) },
      { label: '總下降', value: fmtElev(s.descent) },
      { label: '最高點', value: fmtElev(s.maxElev) },
      { label: '最低點', value: fmtElev(s.minElev) },
    ];
    tvRouteStats.innerHTML = stats.map(st =>
      `<div class="tv-stat-item"><span class="tv-stat-label">${st.label}</span><span class="tv-stat-value">${st.value}</span></div>`
    ).join('');

    // Return-leg entries are playback-only (no marker, no list row); the sidebar
    // list mirrors the physical outbound waypoints.
    const wps = (routeData.waypoints || []).filter((wp) => !wp.isReturn);
    if (tvWpCount) tvWpCount.textContent = wps.length ? `(${wps.length})` : '';
    if (tvWpList) {
      tvWpList.innerHTML = wps.map((wp, i) => {
        const color = wp.color || (i === 0 ? '#00ff88' : (i === wps.length - 1 ? '#ff4466' : '#ffaa44'));
        const name = wp.label || `WP${i + 1}`;
        const elev = wp.elevation != null ? `${Math.round(wp.elevation)} m` : '';
        return `<li class="tv-wp-clickable" data-wp-index="${i}"><span class="tv-wp-dot" style="color:${color};background:${color}"></span><span class="tv-wp-name">${tvEscapeHtml(name)}</span><span class="tv-wp-elev">${elev}</span></li>`;
      }).join('');
      // Clicking a list row opens the same detail popup as the 3D billboard.
      tvWpList.querySelectorAll('.tv-wp-clickable').forEach((li) => {
        li.addEventListener('click', () => {
          const wp = wps[Number(li.dataset.wpIndex)];
          if (!wp) return;
          const [lat, lng] = wp.coords || [];
          renderTerrainMarkerDetail({
            type: 'waypoint',
            index: Number(li.dataset.wpIndex),
            label: wp.label,
            colorCss: wp.color || null,
            elevation: wp.elevation ?? null,
            lat, lng,
            distanceM: wp.distanceM ?? null,
            isStart: Number(li.dataset.wpIndex) === 0,
            isEnd: Number(li.dataset.wpIndex) === wps.length - 1,
          });
        });
      });
    }
  }

  function renderTerrainContourInfo(info) {
    if (!tvRouteStats || !info) return;
    // Show the contour interval as an extra stat; refresh it when the precision
    // (and therefore the interval) changes rather than appending duplicates.
    const valueHtml = `${Math.round(info.contourInterval)}<span class="tv-stat-unit">m</span>`;
    let item = tvRouteStats.querySelector('[data-contour]');
    if (!item) {
      item = document.createElement('div');
      item.className = 'tv-stat-item';
      item.setAttribute('data-contour', '');
      tvRouteStats.appendChild(item);
    }
    item.innerHTML = `<span class="tv-stat-label">等高線間距</span><span class="tv-stat-value">${valueHtml}</span>`;
  }

  // Departure timestamp for the 3D playback: prefer the weather table's first
  // column (date + whole-hour), otherwise default to today at 08:00 local.
  function getTerrainStartMs() {
    const container = document.getElementById('weather-table-container');
    const dateStr = container?.querySelector('.wt-th-date[data-idx="0"] .wt-date-input')?.value || '';
    if (dateStr) {
      const hourStr = container?.querySelector('.wt-th-time[data-idx="0"] .wt-time-select')?.value;
      const hour = parseInt(hourStr ?? '8');
      const ms = new Date(`${dateStr}T00:00:00`).getTime() + (Number.isFinite(hour) ? hour : 8) * 3600000;
      if (Number.isFinite(ms)) return ms;
    }
    const d = new Date();
    d.setHours(8, 0, 0, 0);
    return d.getTime();
  }

  // Build the per-vertex timing track (distance/time/fatigue) the 3D viewer uses
  // to drive the live readout and the day/night animation.
  function buildTerrainTiming(routeCoords, routeElevs) {
    const distances = cumulativeDistances(routeCoords);
    let times = null;
    let fatigue = null;
    if (Array.isArray(routeElevs) && routeElevs.length === routeCoords.length) {
      try {
        times = computeCumulativeTimes(routeElevs, distances, ctx.speedActivity, ctx.paceParams);
        fatigue = computeFatigueSeries(routeElevs, distances, ctx.speedActivity, ctx.paceParams);
      } catch (err) {
        console.warn('terrain timing failed:', err);
      }
    }
    return { distances, times, fatigue, startMs: getTerrainStartMs() };
  }

  // Per-vertex route gradient colours for the 3D track, mirroring the 2D map /
  // elevation chart: outbound spring-green→amber→orange-red→magenta→purple, and
  // (for round-trips / O-loops) a purple→blue→aqua return leg split at the
  // turnaround. Returns an array of [r,g,b] in 0..1 aligned to routeCoords.
  function buildTerrainRouteColors(routeCoords) {
    const n = routeCoords?.length || 0;
    if (n === 0) return [];
    const dists = cumulativeDistances(routeCoords);
    const totalD = dists[n - 1] || 1;
    const tf = ctx.elevationProfile?.turnaroundFrac ?? null;
    const isRT = !!ctx.elevationProfile?.isRoundTrip;
    return routeCoords.map((_, i) => {
      const xFrac = totalD > 0 ? dists[i] / totalD : 0;
      let rgb;
      if (tf != null && xFrac > tf) {
        const denom = 1 - tf;
        const tRet = denom > 0 ? (xFrac - tf) / denom : 0;
        rgb = interpolateReturnColorRgb(Math.max(0, Math.min(1, tRet)));
      } else if (tf != null) {
        const tOut = tf > 0 ? xFrac / tf : 0;
        rgb = interpolateRouteColorRgb(Math.max(0, Math.min(1, tOut)));
      } else {
        const tColor = isRT ? 1 - Math.abs(2 * xFrac - 1) : xFrac;
        rgb = interpolateRouteColorRgb(tColor);
      }
      return [rgb.r / 255, rgb.g / 255, rgb.b / 255];
    });
  }

  function renderTerrainMetrics(m) {
    if (!m) return;
    const lang = getLanguage();

    if (tvHudClock && tvHudDate) {
      if (m.dateMs != null && Number.isFinite(m.dateMs)) {
        const d = new Date(m.dateMs);
        tvHudClock.textContent = d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12: false });
        tvHudDate.textContent = d.toLocaleDateString(lang, { month: 'short', day: 'numeric', weekday: 'short' });
      } else {
        tvHudClock.textContent = '--:--';
        tvHudDate.textContent = '—';
      }
    }

    if (tvHudDist) {
      const km = (m.distM || 0) / 1000;
      const total = (m.totalDistM || 0) / 1000;
      tvHudDist.innerHTML = `${km.toFixed(km < 10 ? 2 : 1)}<span class="tv-hud-unit">/${total.toFixed(total < 10 ? 1 : 0)}km</span>`;
    }
    if (tvHudElev) {
      tvHudElev.innerHTML = m.elevM != null ? `${Math.round(m.elevM)}<span class="tv-hud-unit">m</span>` : '—';
    }
    if (tvHudSpeed) {
      tvHudSpeed.innerHTML = m.speedKmh != null && Number.isFinite(m.speedKmh)
        ? `${m.speedKmh.toFixed(1)}<span class="tv-hud-unit">km/h</span>` : '—';
    }
    if (tvHudGrade) {
      if (m.gradePct != null && Number.isFinite(m.gradePct)) {
        const g = m.gradePct;
        const sign = g > 0.5 ? '↗' : (g < -0.5 ? '↘' : '→');
        tvHudGrade.innerHTML = `${sign}${Math.abs(g).toFixed(1)}<span class="tv-hud-unit">%</span>`;
      } else {
        tvHudGrade.textContent = '—';
      }
    }

    if (tvHudFatigueRow) {
      const hasFatigue = m.fatiguePct != null && Number.isFinite(m.fatiguePct);
      tvHudFatigueRow.style.display = hasFatigue ? '' : 'none';
      if (hasFatigue) {
        const pct = Math.max(0, Math.min(100, m.fatiguePct));
        if (tvHudFatigueFill) tvHudFatigueFill.style.width = `${pct}%`;
        if (tvHudFatiguePct) tvHudFatiguePct.textContent = `${Math.round(pct)}%`;
      }
    }

    if (tvHudWxIcon && tvHudWxTemp) {
      if (m.weather) {
        tvHudWxIcon.textContent = m.weather.icon || '';
        tvHudWxTemp.textContent = m.weather.temperature != null ? `${Math.round(m.weather.temperature)}°C` : '';
      } else {
        tvHudWxIcon.textContent = '';
        tvHudWxTemp.textContent = '';
      }
    }

    // Elapsed time on the player bar.
    if (tpTimeLabel) {
      tpTimeLabel.textContent = m.timeH != null ? formatDurationHHMM(m.timeH) : '--';
    }
  }

  async function openTerrainViewer(cacheKey = null, opts = {}) {
    try {
      const hasRoute = ctx.currentRouteCoords && ctx.currentRouteCoords.length >= 2;
      const fallback = hasRoute ? null : resolveTerrainFallbackCenter();
      if (!hasRoute && !fallback) {
        ctx.showNotification('請先新增航點或移動地圖至目標位置', 'warning');
        return;
      }
      // Build/refresh for the current route when no explicit cache key is given.
      if (!cacheKey) cacheKey = terrainRouteSignature();
      terrainActiveCacheKey = cacheKey;

      // Planned routes come from the routing engine (allAlternatives); imported
      // tracks skip routing, so fall back to the drawn track + elevation profile.
      // With 0 or 1 waypoint, build a centered patch around the fallback point.
      let routeCoords, routeElevs, routeStats;
      if (hasRoute) {
        const route = ctx.allAlternatives[ctx.selectedAltIndex];
        if (route) {
          routeCoords = route.coords;
          routeElevs = route.fullElevations || route.elevations;
          routeStats = {
            distance: route.distance,
            ascent: route.ascent,
            descent: route.descent,
            maxElev: route.maxElev,
            minElev: route.minElev,
          };
        } else {
          routeCoords = ctx.currentRouteCoords;
          routeElevs = ctx.currentElevations;
          const epStats = typeof ctx.elevationProfile?._calcStats === 'function' ? ctx.elevationProfile._calcStats() : {};
          routeStats = {
            distance: ctx.elevationProfile?.distances?.at?.(-1) || 0,
            ascent: epStats.ascent,
            descent: epStats.descent,
            maxElev: epStats.maxElev,
            minElev: epStats.minElev,
          };
        }
        if (!routeCoords || routeCoords.length < 2) {
          ctx.showNotification('路線資料尚未就緒', 'warning');
          return;
        }
      } else {
        routeCoords = fallback.coords;
        routeElevs = [];
        routeStats = { distance: null, ascent: null, descent: null, maxElev: null, minElev: null };
      }

      const waypoints = hasRoute
        ? ctx.mapManager.waypoints.map((wp, i) => {
            const name = ctx.getWaypointLabel(i, wp[0], wp[1]);
            let wpElev = 0;
            if (routeElevs && routeCoords) {
              let closest = 0;
              let minDist = Infinity;
              for (let j = 0; j < routeCoords.length; j++) {
                const d = (routeCoords[j][0] - wp[0]) ** 2 + (routeCoords[j][1] - wp[1]) ** 2;
                if (d < minDist) { minDist = d; closest = j; }
              }
              wpElev = routeElevs[closest] || 0;
            }
            // Reuse the 2D map's per-waypoint gradient colour so the pins match.
            return {
              coords: wp,
              label: name,
              elevation: wpElev,
              color: ctx.waypointGradColors[i] || null,
              distanceM: (Array.isArray(ctx.waypointCumDistM) ? ctx.waypointCumDistM[i] : null) ?? null,
            };
          })
        : (ctx.mapManager.waypoints.length === 1
          ? [{
              coords: ctx.mapManager.waypoints[0],
              label: ctx.getWaypointLabel(0, ctx.mapManager.waypoints[0][0], ctx.mapManager.waypoints[0][1]),
              elevation: null,
              color: ctx.waypointGradColors[0] || null,
              distanceM: 0,
            }]
          : []);

      // Out-and-back / O-loop return-leg waypoints become playback stops too, so the
      // Relive close-up cards deal for every waypoint on the walked path — not just
      // the outbound half. Reuse weatherPoints' already-computed return cumulative
      // distance (_cum, full-route metres) + deduped label, flagged isReturn so the
      // viewer plants no duplicate flag/sign at the shared ground point and the
      // info-panel waypoint list stays outbound-only.
      const returnWaypoints = (ctx.weatherPoints || [])
        .filter((p) => p.isWaypoint && p.isReturn && Number.isFinite(p._cum))
        .map((p) => ({
          coords: [p.lat, p.lng],
          label: p.label,
          elevation: p._ele ?? null,
          color: ctx.waypointGradColors[p.wpIndex] || null,
          distanceM: p._cum,
          isReturn: true,
        }));
      const terrainWaypoints = returnWaypoints.length ? [...waypoints, ...returnWaypoints] : waypoints;

      // Whether a point's weather icon shows in 3D follows the same 主航點/副航點
      // checkboxes as the 2D map; the WMO code + temperature themselves live in the
      // weather cache (weatherPoints entries don't carry them directly), same as
      // what feeds the 2D marker badges.
      const weatherPointsData = (ctx.weatherPoints || [])
        .filter((wp) => (wp.isWaypoint ? ctx.showWpIcon : ctx.showImIcon))
        .map((wp) => {
          const cells = ctx.getSavedWeatherCells(wp);
          const code = cells?._weatherCode;
          const tempNum = cells?.temp != null ? parseFloat(cells.temp) : NaN;
          // Pass the detailed weather rows through as-is (already unit-formatted
          // display strings) for the playback card; null when absent/blank.
          const cellStr = (k) => {
            const v = cells?.[k];
            const s = v != null ? String(v).trim() : '';
            return (s === '' || s === '—') ? null : s;
          };
          return {
            coords: wp.coords || [wp.lat, wp.lng],
            elevation: wp.elevation || 0,
            weatherCode: Number.isFinite(code) ? code : null,
            temperature: Number.isFinite(tempNum) ? tempNum : null,
            precipitation: cellStr('precipitation'),
            precipProb: cellStr('precipProb'),
            humidity: cellStr('humidity'),
            windSpeed: cellStr('windSpeed'),
            label: wp.label || null,
          };
        })
        .filter((pt) => pt.weatherCode != null);

      // Grid/bbox live in localStorage; 圖資 (map features) live in the Cache API
      // (see saveTerrainFeaturesEntry) since they can be much larger — merge them
      // back into one cachedTerrain object for loadRouteData.
      let cachedTerrain = opts.forceRebuild ? null : getTerrainCacheEntry(cacheKey);
      if (cachedTerrain) {
        const cachedFeatures = await loadTerrainFeaturesEntry(cacheKey);
        if (cachedFeatures) cachedTerrain = { ...cachedTerrain, features: cachedFeatures };
      }

      const routeData = {
        coords: routeCoords,
        elevations: routeElevs,
        waypoints: terrainWaypoints,
        weatherPoints: weatherPointsData,
        routeStats,
        routeColors: buildTerrainRouteColors(routeCoords),
        // Echoed back on the onFeaturesComputed/onTerrainComputed callbacks so a
        // background 圖資 download that resolves after the user has since switched
        // to another route still persists under ITS OWN cache key, not whatever
        // route is current by the time it finishes.
        cacheKey,
        // A forced rebuild (the toolbar 更新) ignores the cached elevation grid +
        // 圖資 so the refresh genuinely re-downloads and re-runs the build from the
        // start instead of replaying the cached scene from ~90%.
        cachedTerrain,
        timing: buildTerrainTiming(routeCoords, routeElevs),
        preserveView: !!opts.preserveView,
        // Bake the persisted normalization preference into the first build so the
        // initial paint already uses the right vertical scale.
        elevNormalized: !!terrainDisplaySettings.elevNormalized,
      };

      // Re-entry shortcut: if the same route (with the same departure + weather) is
      // already built and resident in the viewer, just re-show it — no rebuild, no
      // progress bar. A redraw (preserveView) or an explicit forceRebuild always
      // rebuilds so "更新" still re-reads the latest date/weather.
      const sig = terrainContentSignature(cacheKey, routeData);
      if (!opts.preserveView && !opts.forceRebuild
        && terrainViewer && terrainViewer.hasBuiltScene?.()
        && sig === terrainBuiltSignature) {
        hideTerrainMarkerDetail();
        terrainViewerEl.classList.remove('hidden');
        terrainViewer.show();
        updateTerrainToggleAvailability();
        updateTerrainPlayerUI();
        persistTerrainOpenState();
        // Nothing to (re)build for the mesh/route/weather — but a previous visit's
        // background 圖資 (landmarks/roads/buildings) download may never have
        // finished draping (interrupted by switching away or closing before it
        // resolved), which would otherwise leave the scene silently missing map
        // data for the rest of the session. Retry it now (shows the same
        // non-blocking progress pill a normal build uses); only clear the overlay
        // outright when there's genuinely nothing left to do.
        if (!terrainViewer.retryMapFeaturesIfMissing?.(cacheKey)) {
          handleTerrainLoadState({ active: false, percent: 100 });
        }
        return;
      }

      if (!terrainViewer) {
        const { TerrainViewer } = await ensureTerrainViewerModule();
        terrainViewer = new TerrainViewer(terrainCanvasWrap);
      }

      terrainViewer.onClose(() => closeTerrainViewer());
      terrainViewer.onProgressChange((p) => {
        tpSlider.value = p;
        tpProgressLabel.textContent = `${Math.round(p * 100)}%`;
      });
      // Sync the play/pause button when playback auto-stops at the end of the route.
      terrainViewer.onPlayStateChange(() => updateTerrainPlayerUI());
      terrainViewer.onInfo((info) => renderTerrainContourInfo(info));
      terrainViewer.onMetrics((m) => renderTerrainMetrics(m));
      terrainViewer.onLoad((state) => handleTerrainLoadState(state));
      terrainViewer.onMarkerClick((detail) => renderTerrainMarkerDetail(detail));
      // Relive-style: deal the TCG close-up card (personal/terrain/weather) while
      // the camera pauses on the waypoint.
      terrainViewer.onWaypointArrive((detail) => showWaypointCard(detail));
      // Satellite drape couldn't load (offline / no coverage): reset the toggle.
      terrainViewer.onSatelliteError(() => {
        terrainDisplaySettings.satellite = false;
        saveTerrainDisplaySettings();
        syncTerrainSatelliteButton();
        ctx.showNotification('無法載入衛星影像，已切回地形著色', 'warning');
      });
      // Persist a freshly downloaded grid against this route/favourite for reuse.
      terrainViewer.onTerrainComputed(({ grid, bbox }) => {
        if (cacheKey) saveTerrainCacheEntry(cacheKey, grid, bbox);
      });
      // Persist freshly downloaded map features against the same cache entry. Uses
      // the cacheKey echoed back on the payload (not the outer closure's cacheKey)
      // since this callback resolves asynchronously and the outer variable may by
      // then belong to a different route the user has since switched to.
      terrainViewer.onFeaturesComputed(({ features, cacheKey: featKey }) => {
        const key = featKey || cacheKey;
        if (key) saveTerrainFeaturesEntry(key, features);
      });
      // Map features download in the background now, so re-evaluate the layer toggles
      // (and re-apply the persisted 圖資 on/off) once they've draped onto the model.
      terrainViewer.onFeaturesReady(() => {
        applyTerrainDisplayToViewer();
        updateTerrainToggleAvailability();
      });
      terrainViewer.onProceduralReady?.(() => {
        updateTerrainToggleAvailability();
      });

      renderTerrainInfoPanel(routeData);
      // Apply the persisted display settings to the toolbar buttons + the prefs the
      // build reads (contour interval, label size); visibility toggles that need the
      // built groups are applied after loadRouteData below.
      syncTerrainDisplayToggleUI();
      applyTerrainMobileDefaults();
      hideTerrainMarkerDetail();

      terrainViewerEl.classList.remove('hidden');
      terrainViewer.show();
      terrainLastLoadOk = true;
      await terrainViewer.loadRouteData(routeData);
      applyTerrainDisplayToViewer();
      updateTerrainToggleAvailability();
      updateTerrainPlayerUI();
      // A fresh build wipes the viewer's catchment basins; if the 集水區 toggle is
      // on, recompute them for this route (fire-and-forget; manages its own progress).
      if (terrainLastLoadOk && terrainDisplaySettings.catchment3d) loadTerrain3DCatchments();
      // Remember what we just built so an unchanged re-entry can skip the rebuild —
      // but only if the build actually finished (an aborted redraw keeps the old
      // scene, which no longer matches this signature).
      terrainBuiltSignature = (terrainLastLoadOk && terrainViewer.hasBuiltScene?.()) ? sig : null;
      // Only mark the 3D page as "open for restore" once a scene actually built;
      // an aborted/failed build falls through to closeTerrainViewer, which clears it.
      if (terrainLastLoadOk) persistTerrainOpenState();
    } catch (err) {
      console.error('3D viewer error:', err);
      ctx.setTerrainBuildActive?.(false);
      setTerrainBusy(false);
      tvLoading?.classList.add('hidden');
      tvLoading?.classList.remove('tv-loading-bg');
      ctx.showNotification('3D 地形載入失敗: ' + (err.message || ''), 'error');
    }
  }

  function closeTerrainViewer() {
    if (terrainViewer) {
      if (terrainViewer.isLoading()) terrainViewer.abort();
      terrainViewer.pause();
      terrainViewer.hide();
    }
    ctx.setTerrainBuildActive?.(false);
    setTerrainBusy(false);
    hideWaypointCard();
    hideTerrainMarkerDetail();
    tvLoading?.classList.add('hidden');
    tvLoading?.classList.remove('tv-loading-bg');
    terrainViewerEl.classList.add('hidden');
    closeTerrainExportMenu();
    closeTerrainPlaylistMenu();
    closeTerrainSpeedMenu();
    restoreTerrainCurrentRouteIfNeeded();
    clearTerrainOpenState();
    updateTerrainPlayerUI();
  }

  function closeTerrainTopLayerOrExit() {
    if (!terrainViewerEl || terrainViewerEl.classList.contains('hidden')) return false;
    if (tvExportMenu && !tvExportMenu.classList.contains('hidden')) {
      closeTerrainExportMenu();
      return true;
    }
    if (tpPlaylistMenu && !tpPlaylistMenu.classList.contains('hidden')) {
      closeTerrainPlaylistMenu();
      return true;
    }
    if (tpSpeedMenu && !tpSpeedMenu.classList.contains('hidden')) {
      closeTerrainSpeedMenu();
      return true;
    }
    if (tvMarkerDetail && !tvMarkerDetail.classList.contains('hidden')) {
      hideTerrainMarkerDetail();
      return true;
    }
    closeTerrainViewer();
    return true;
  }

  function updateTerrainPlayerUI() {
    const playing = terrainViewer?.isPlaying() ?? false;
    const playIcon = document.getElementById('tp-play-icon');
    const pauseIcon = document.getElementById('tp-pause-icon');
    if (playIcon) playIcon.style.display = playing ? 'none' : '';
    if (pauseIcon) pauseIcon.style.display = playing ? '' : 'none';
    tpPlay?.classList.toggle('active', playing);

    const progress = terrainViewer?.getProgress() ?? 0;
    if (tpSlider) tpSlider.value = progress;
    if (tpProgressLabel) tpProgressLabel.textContent = `${Math.round(progress * 100)}%`;

    syncTerrainSpeedUI(terrainViewer?.getSpeed() ?? 1);
  }

  // The route-planning 3D button builds the current/imported route's terrain.
  // If that route is a saved favourite, reuse the favourite's cache key so its
  // cached grid is shared; otherwise key the cache by the route signature.
  function build3dForCurrentRoute() {
    // Don't build from track/weather data that's still being computed.
    if (ctx.hasRouteWeatherBusyTasks()) {
      ctx.showNotification('路線或天氣資料處理中，請待完成後再建立 3D 地形', 'warning');
      return;
    }
    const hasRoute = ctx.currentRouteCoords && ctx.currentRouteCoords.length >= 2;
    const fav = hasRoute ? ctx.findSavedCurrentRoute() : null;
    terrainActiveRouteKey = 'current';
    terrainCurrentRouteSnapshot = null;
    return openTerrainViewer(fav ? `fav:${fav.id}` : terrainRouteSignature());
  }

  // Poll until the current/imported route has finished planning (or a timeout),
  // so a resume-restore doesn't try to build 3D from a half-computed route.
  function waitForCurrentRouteReady(timeoutMs = 30000) {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const check = () => {
        if (ctx.currentRouteCoords.length >= 2 && !ctx.isProcessing && !ctx.hasRouteWeatherBusyTasks()) {
          resolve(true);
          return;
        }
        if (Date.now() - startedAt >= timeoutMs) { resolve(false); return; }
        setTimeout(check, 250);
      };
      check();
    });
  }

  // Wait until the current route's weather has finished loading, so a 3D build
  // triggered right after a route switch captures the weather points instead of
  // an empty set (the auto-fetch is debounced, so we allow a short grace window
  // for it to start, then wait for it to finish). Resolves true on success and
  // false if the request was superseded.
  function waitForWeatherSettled(requestId, timeoutMs = 30000) {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      let sawWeather = false;
      const check = () => {
        if (requestId != null && requestId !== ctx.favoriteExportRequestSeq) { resolve(false); return; }
        const busy = ctx.isWeatherFetching || ctx.hasRouteWeatherBusyTasks();
        sawWeather ||= busy;
        const elapsed = Date.now() - startedAt;
        // Done once weather ran and finished; or after a grace window with no
        // weather activity at all (nothing to fetch / everything cached); or timeout.
        if (!busy && (sawWeather || elapsed >= 1500)) { resolve(true); return; }
        if (elapsed >= timeoutMs) { resolve(true); return; }
        setTimeout(check, 200);
      };
      check();
    });
  }

  // On app start, if the 3D viewer was open before a reload/app-resume, reopen it
  // for the same route so the user lands back on the 3D page instead of home.
  // Returns true once settled successfully (or if there was nothing to restore),
  // false if the restore was abandoned — the caller uses this to decide whether
  // the initial loading screen can hand off to the 3D view directly or has to
  // fall back to (and explain) landing on the 2D home instead.
  async function restoreTerrain3DIfNeeded() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(LS_TERRAIN_OPEN_KEY) || 'null'); }
    catch { saved = null; }
    if (!saved || !saved.routeKey) return true;
    const routeKey = saved.routeKey;

    // Never let a failure here (e.g. loadFavorite throwing on malformed data)
    // propagate to the caller — the caller uses the return value to decide when
    // to release the boot loading screen, so a rejected promise would strand it
    // on screen forever instead of just falling back to the 2D home.
    try {
      if (routeKey.startsWith('fav:')) {
        const fav = ctx.favorites.find((f) => `fav:${f.id}` === routeKey);
        if (fav) { await ctx.open3dForFavorite(fav); return true; }
        clearTerrainOpenState();
        return false;
      }

      // Current / imported route: wait for the restored route to finish planning,
      // then reopen. If it never becomes ready, drop the marker so we don't retry.
      const ready = await waitForCurrentRouteReady();
      if (ready && ctx.currentRouteCoords.length >= 2) { await build3dForCurrentRoute(); return true; }
      clearTerrainOpenState();
      return false;
    } catch (err) {
      console.error('3D terrain restore failed:', err);
      clearTerrainOpenState();
      return false;
    }
  }

  // Synchronous, side-effect-free peek at whether a 3D-restore is pending, so the
  // caller can decide (before running the actual restore) whether to hold the
  // initial loading screen up rather than flashing the 2D home page first.
  function hasPendingTerrain3DRestore() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_TERRAIN_OPEN_KEY) || 'null');
      return !!(saved && saved.routeKey);
    } catch { return false; }
  }

  // Toolbar "更新" — redraw the open 3D model. A forced rebuild re-downloads a fresh
  // elevation grid + 圖資 and re-runs the whole build (real progress from the start),
  // so an edited track rebuilds from scratch and an unchanged one genuinely refreshes
  // the latest elevation/天氣/圖資 instead of replaying the cached scene from ~90%.
  // The camera pose and playback position are preserved so it still feels in-place.
  async function refreshTerrainViewer() {
    if (!terrainViewer || terrainViewerEl.classList.contains('hidden')) return;
    if (terrainViewer.isLoading()) return;
    if (ctx.hasRouteWeatherBusyTasks()) {
      ctx.showNotification('路線或天氣資料處理中，請待完成後再重繪', 'warning');
      return;
    }
    const fav = ctx.findSavedCurrentRoute();
    const liveKey = fav ? `fav:${fav.id}` : terrainRouteSignature();
    tvRedrawBtn?.classList.add('tv-redraw-spin');
    terrainRefreshing = true;
    try {
      await openTerrainViewer(liveKey, { preserveView: true, forceRebuild: true });
    } finally {
      terrainRefreshing = false;
      tvRedrawBtn?.classList.remove('tv-redraw-spin');
    }
  }

  btnFavoriteQuick?.addEventListener('click', ctx.handleAddFavorite);
  // 3D lives in the 環狀功能選單 alongside the other map features: picking it builds
  // the current route's terrain, and the toolbar back button / Escape / native back
  // leaves the full-screen 3D view.
  btnView3d?.addEventListener('click', () => {
    ctx.closeRadialMenu();
    build3dForCurrentRoute();
  });
  tvBackBtn?.addEventListener('click', closeTerrainViewer);
  tvRedrawBtn?.addEventListener('click', refreshTerrainViewer);

  // ---- 3D player playlist ---------------------------------------------------
  function closeTerrainPlaylistMenu() {
    if (!tpPlaylistMenu) return;
    tpPlaylistMenu.classList.add('hidden');
    tpPlaylistBtn?.setAttribute('aria-expanded', 'false');
  }

  function renderTerrainPlaylistMenu() {
    if (!tpPlaylistMenu) return;
    const parts = [`<div class="tp-playlist-title">切換 3D 路線</div>`];
    parts.push(
      `<button type="button" class="tp-playlist-opt${terrainActiveRouteKey === 'current' ? ' active' : ''}" data-playlist-current role="menuitem">目前路線</button>`
    );
    if (ctx.favorites.length) {
      parts.push('<div class="tp-playlist-sep"></div>');
      ctx.favorites.forEach((f) => {
        const active = terrainActiveRouteKey === `fav:${f.id}`;
        parts.push(
          `<button type="button" class="tp-playlist-opt${active ? ' active' : ''}" data-playlist-fav="${ctx._escapeHtml(f.id)}" role="menuitem">${ctx._escapeHtml(f.name)}</button>`
        );
      });
    } else {
      parts.push('<div class="tp-playlist-empty">尚未加入最愛路線</div>');
    }
    tpPlaylistMenu.innerHTML = parts.join('');
    tpPlaylistMenu.querySelectorAll('[data-playlist-current]').forEach((btn) => {
      btn.addEventListener('click', () => switchTerrainPlaylistSource({ type: 'current' }));
    });
    tpPlaylistMenu.querySelectorAll('[data-playlist-fav]').forEach((btn) => {
      btn.addEventListener('click', () => switchTerrainPlaylistSource({ type: 'fav', id: btn.dataset.playlistFav }));
    });
  }

  function captureTerrainViewState() {
    if (!terrainViewer || !terrainActiveCacheKey) return;
    const vs = terrainViewer.getViewState?.();
    if (vs) terrainViewStates[terrainActiveCacheKey] = vs;
  }

  // Snapshot the live "current route" so a peek at a favourite (via the player
  // playlist) can be undone later. An imported track has no routing to replay
  // it from — captureFavorite()/loadFavorite() only round-trip mapManager's
  // sparse waypoints, which would re-route between them and silently replace
  // the original recorded track with a routed approximation. So imported
  // tracks get their own lossless snapshot (mirrors saveImportedTrackSession)
  // restored via restoreImportedTrack(), which redraws the exact same coords/
  // elevations with no network routing call; a normal routed route still uses
  // the favourite round-trip since re-routing the same waypoints reproduces it.
  function captureCurrentRouteSnapshot() {
    if (ctx.importedTrackMode) {
      return {
        kind: 'track',
        coords: ctx.currentRouteCoords,
        elevations: ctx.currentElevations,
        waypoints: ctx.mapManager.waypoints,
        waypointMeta: ctx.mapManager.waypoints.map((_, i) => ({
          ...(ctx.importedWaypointMeta[i] || {}),
          ...(ctx.mapManager.getWaypointMetadata(i) || {}),
        })),
        intermediates: ctx.importedIntermediatePoints,
      };
    }
    return { kind: 'favorite', fav: ctx.captureFavorite('目前路線') };
  }

  function currentRouteMatchesSnapshot(snap) {
    if (!snap) return true;
    if (snap.kind === 'track') return ctx.importedTrackMode && ctx.waypointsMatch(snap.waypoints, ctx.mapManager.waypoints);
    return !ctx.importedTrackMode && ctx.waypointsMatch(snap.fav.waypoints, ctx.mapManager.waypoints);
  }

  async function restoreCurrentRouteSnapshot(snap, requestId) {
    if (!snap) return true;
    if (snap.kind === 'track') {
      // restoreImportedTrack() is normally only called once at app startup, when
      // allAlternatives is naturally still empty. Mid-session it can still hold
      // the favourite's routed alternative from the peek we're undoing, and
      // openTerrainViewer() prefers allAlternatives[selectedAltIndex] over
      // currentRouteCoords — so without this reset the 3D view would keep
      // showing the favourite's route even after the track is restored.
      ctx.allAlternatives = [];
      ctx.selectedAltIndex = 0;
      ctx.currentRouteSpeedSegments = null;
      const ok = await ctx.restoreImportedTrack(snap);
      if (ok) ctx.autoFetchWeather({ force: false });
      return ok;
    }
    ctx.loadFavorite(snap.fav);
    return ctx.waitForFavoriteRouteReady(snap.fav, requestId);
  }

  // If the viewer closes (or the app navigates away) while a favourite is being
  // previewed, put the live app state back to whatever "current route" looked
  // like before the peek — otherwise leaving the 3D page would silently leave
  // the favourite's waypoints loaded as the current route.
  function restoreTerrainCurrentRouteIfNeeded() {
    if (terrainActiveRouteKey && terrainActiveRouteKey !== 'current' && terrainCurrentRouteSnapshot) {
      const snap = terrainCurrentRouteSnapshot;
      if (!currentRouteMatchesSnapshot(snap)) restoreCurrentRouteSnapshot(snap, ++ctx.favoriteExportRequestSeq);
    }
    terrainActiveRouteKey = null;
    terrainActiveCacheKey = null;
    terrainCurrentRouteSnapshot = null;
  }

  // Switch the open 3D viewer between the current route and a saved favourite.
  // The route being left is snapshotted first (the current route has no other
  // persistence, so a peek at a favourite would otherwise lose it) and each
  // source's camera/progress/speed is restored from terrainViewStates so
  // hopping back resumes instead of re-flying the default view.
  async function switchTerrainPlaylistSource(entry) {
    if (!terrainViewer || terrainViewerEl.classList.contains('hidden')) return;
    const wantKey = entry.type === 'fav' ? `fav:${entry.id}` : 'current';
    if (wantKey === terrainActiveRouteKey) { closeTerrainPlaylistMenu(); return; }
    if (terrainViewer.isLoading() || ctx.hasRouteWeatherBusyTasks()) {
      ctx.showNotification('路線或天氣資料處理中，請待完成後再切換', 'warning');
      return;
    }

    closeTerrainPlaylistMenu();
    captureTerrainViewState();
    if (terrainActiveRouteKey === 'current') {
      terrainCurrentRouteSnapshot = captureCurrentRouteSnapshot();
    }

    const requestId = ++ctx.favoriteExportRequestSeq;

    // Show the same progress overlay a normal 3D build uses for the whole switch —
    // route planning + weather load happen behind the still-visible old scene, so
    // without this the viewer would sit frozen for seconds before the terrain bar
    // finally appears. The terrain build below continues on the same bar. Only used
    // when we actually have to re-plan/re-fetch; an already-loaded route skips it.
    let showedSwitchProgress = false;
    const beginSwitchProgress = (detail) => {
      showedSwitchProgress = true;
      handleTerrainLoadState({ active: true, percent: 2, blocking: true, title: '切換 3D 路線', detail });
    };
    const failSwitch = (msg) => {
      if (showedSwitchProgress) handleTerrainLoadState({ active: false, percent: 0 });
      ctx.showNotification(msg, 'warning');
    };

    try {
      if (entry.type === 'fav') {
        const fav = ctx.favorites.find((f) => f.id === entry.id);
        if (!fav) { failSwitch('最愛路線不存在'); return; }
        // Re-plan + wait for the route AND its weather only when the favourite isn't
        // already the live route — this both keeps switching fast when nothing needs
        // reloading and guarantees the 3D build sees the full weather/圖資 data set.
        if (!ctx.waypointsMatch(fav.waypoints, ctx.mapManager.waypoints) || ctx.currentRouteCoords.length < 2) {
          beginSwitchProgress('規劃路線中…');
          ctx.loadFavorite(fav);
          const ready = await ctx.waitForFavoriteRouteReady(fav, requestId);
          if (requestId !== ctx.favoriteExportRequestSeq) return;
          if (!ready) { failSwitch('找不到合適路徑'); return; }
          handleTerrainLoadState({ active: true, percent: 4, blocking: true, title: '切換 3D 路線', detail: '載入天氣資訊…' });
          await waitForWeatherSettled(requestId);
          if (requestId !== ctx.favoriteExportRequestSeq) return;
        }
        terrainActiveRouteKey = `fav:${fav.id}`;
        await openTerrainViewer(`fav:${fav.id}`);
      } else {
        const snap = terrainCurrentRouteSnapshot;
        if (!currentRouteMatchesSnapshot(snap)) {
          beginSwitchProgress('規劃路線中…');
          const ready = await restoreCurrentRouteSnapshot(snap, requestId);
          if (requestId !== ctx.favoriteExportRequestSeq) return;
          if (!ready) { failSwitch('找不到合適路徑'); return; }
          handleTerrainLoadState({ active: true, percent: 4, blocking: true, title: '切換 3D 路線', detail: '載入天氣資訊…' });
          await waitForWeatherSettled(requestId);
          if (requestId !== ctx.favoriteExportRequestSeq) return;
        }
        terrainActiveRouteKey = 'current';
        const fav = ctx.findSavedCurrentRoute();
        await openTerrainViewer(fav ? `fav:${fav.id}` : terrainRouteSignature());
      }
    } catch (err) {
      if (showedSwitchProgress) handleTerrainLoadState({ active: false, percent: 0 });
      throw err;
    }

    if (terrainActiveCacheKey) {
      const vs = terrainViewStates[terrainActiveCacheKey];
      if (vs) terrainViewer.applyViewState?.(vs);
    }
    updateTerrainPlayerUI();
    renderTerrainPlaylistMenu();
  }

  tpPlaylistBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!tpPlaylistMenu) return;
    if (tpPlaylistMenu.classList.contains('hidden')) renderTerrainPlaylistMenu();
    const open = tpPlaylistMenu.classList.toggle('hidden');
    tpPlaylistBtn.setAttribute('aria-expanded', String(!open));
  });
  document.addEventListener('click', (e) => {
    if (!tpPlaylistMenu || tpPlaylistMenu.classList.contains('hidden')) return;
    if (e.target.closest('#tp-playlist-wrap')) return;
    closeTerrainPlaylistMenu();
  });

  // ---- 3D-print export (STL / 3MF) — Plan §IV ----
  function closeTerrainExportMenu() {
    if (!tvExportMenu) return;
    tvExportMenu.classList.add('hidden');
    tvExportBtn?.setAttribute('aria-expanded', 'false');
  }

  let terrainExportBusy = false;
  async function exportTerrainModel(format) {
    closeTerrainExportMenu();
    if (terrainExportBusy) return;
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    if (!terrainViewer || !terrainViewer.hasExportableModel?.()) {
      ctx.showNotification('尚無可匯出的 3D 模型', 'warning');
      return;
    }
    const source = terrainViewer.getExportSource({ sizeMm: 150 });
    if (!source) { ctx.showNotification('無法建立匯出資料', 'error'); return; }
    const base = (ctx.buildDefaultRouteName?.() || 'mapping-elf-terrain')
      .replace(/[^\w一-龥-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'mapping-elf-terrain';
    terrainExportBusy = true;
    tvExportBtn?.classList.add('tv-redraw-spin');
    // Meshing a print model takes tens of seconds on a large grid; the export
    // source is snapshotted above, so this is display-only ('none').
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: '匯出 3D 列印模型',
      detail: `產生 ${format.toUpperCase()} 網格...`,
      progress: 20,
      lockScope: 'none',
    });
    try {
      const { TerrainExporter } = await import('../modules/terrainExporter.js');
      const payload = await TerrainExporter.export(source, format, base);
      busyTask.set({ detail: '準備下載...', progress: 85 });
      await TerrainExporter.download(payload);
      ctx.showNotification(`已匯出 ${payload.filename}`, 'success');
    } catch (err) {
      console.error('3D export failed:', err);
      ctx.showNotification(`匯出失敗：${err?.message || err}`, 'error');
    } finally {
      busyTask.end();
      terrainExportBusy = false;
      tvExportBtn?.classList.remove('tv-redraw-spin');
    }
  }

  tvExportBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (tvExportBtn.disabled || !tvExportMenu) return;
    const open = tvExportMenu.classList.toggle('hidden');
    tvExportBtn.setAttribute('aria-expanded', String(!open));
  });
  tvExportStl?.addEventListener('click', () => exportTerrainModel('stl'));
  tvExport3mf?.addEventListener('click', () => exportTerrainModel('3mf'));
  // Dismiss the menu on any outside click.
  document.addEventListener('click', (e) => {
    if (!tvExportMenu || tvExportMenu.classList.contains('hidden')) return;
    if (e.target.closest('.tv-export-wrap')) return;
    closeTerrainExportMenu();
  });

  // 3D viewer language switcher — a sibling of the homepage one, kept in sync via
  // refreshLanguageSensitiveUi (the i18n onLanguageChange hook).
  function initTvLanguageSelect() {
    if (!tvLanguageSelect || tvLanguageSelect.dataset.ready) return;
    LANGUAGES.forEach(({ code, label }) => {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = label;
      tvLanguageSelect.appendChild(opt);
    });
    tvLanguageSelect.value = getLanguage();
    tvLanguageSelect.addEventListener('change', () => setLanguage(tvLanguageSelect.value));
    tvLanguageSelect.dataset.ready = '1';
  }
  function syncTvLanguageSelect() {
    if (tvLanguageSelect) tvLanguageSelect.value = getLanguage();
  }
  initTvLanguageSelect();
  // 3D viewer day/night UI style toggle (shares the homepage light-theme state).
  tvToggleTheme?.addEventListener('click', ctx.toggleAppTheme);

  // Enable the 3D button whenever no route/weather processing is in flight —
  // with 0 or 1 waypoint the viewer builds a terrain patch centered on the
  // single waypoint or current location.
  function update3dButtonBadge() {
    const busy = ctx.hasRouteWeatherBusyTasks();
    const disabled = busy;
    if (btnView3d) {
      btnView3d.disabled = disabled;
      btnView3d.title = '建立 3D 地形';
      btnView3d.setAttribute('aria-disabled', String(disabled));
    }
  }

  // Hook into route update flow
  const _origSetCurrentRouteData = ctx.setCurrentRouteData;
  ctx.setCurrentRouteData = function (coords, elevations) {
    _origSetCurrentRouteData(coords, elevations);
    update3dButtonBadge();
  };
  update3dButtonBadge();

  // --- Route summary chips (Hikingbook-style always-visible key numbers) ------
  // Mirrors the side-panel stat values into the floating strip above the bottom
  // panel by observing the existing nodes, so every stats write site (route
  // update, clear, import, pace change) stays untouched.
  (function initRouteSummaryBar() {
    const bar = document.getElementById('route-summary-bar');
    if (!bar) return;
    const pairs = [
      [ctx.statDistance, document.getElementById('rsb-distance'), null],
      [document.getElementById('stat-time'), document.getElementById('rsb-time'), document.getElementById('rsb-time-chip')],
      [ctx.statAscent, document.getElementById('rsb-ascent'), null],
      [document.getElementById('stat-descent'), document.getElementById('rsb-descent'), null],
    ];
    const sync = () => {
      for (const [src, dst, chip] of pairs) {
        if (!src || !dst) continue;
        const v = (src.textContent || '—').trim();
        if (dst.textContent !== v) dst.textContent = v;
        // 預估時間 only exists in speed mode; hide its chip instead of showing "—".
        if (chip) chip.classList.toggle('hidden', v === '—');
      }
    };
    const obs = new MutationObserver(sync);
    for (const [src] of pairs) {
      if (src) obs.observe(src, { childList: true, characterData: true, subtree: true });
    }
    sync();
  })();

  // Player controls
  tpPlay?.addEventListener('click', () => {
    if (!terrainViewer) return;
    if (terrainViewer.isPlaying()) {
      terrainViewer.pause();
    } else {
      terrainViewer.play();
    }
    updateTerrainPlayerUI();
  });

  tpSlider?.addEventListener('input', () => {
    if (!terrainViewer) return;
    const val = parseFloat(tpSlider.value);
    terrainViewer.setProgress(val);
    tpProgressLabel.textContent = `${Math.round(val * 100)}%`;
  });

  // Speed control: a single toggle button that (a) expands a menu of preset
  // rates on click, (b) cycles through those same rates on mouse-wheel while
  // hovered, and (c) cycles them on a vertical touch-drag — three ways to reach
  // the same TERRAIN_SPEED_STEPS list, so a phone with no hover/wheel still has
  // the drag gesture and a mouse user can skip opening the menu entirely.
  const TERRAIN_SPEED_STEPS = [0.25, 0.5, 1, 2, 4];
  let terrainSpeed = 1;
  let tpSpeedTouchStartY = null;
  let tpSpeedTouchStartIdx = 0;
  let tpSpeedDragged = false;

  function syncTerrainSpeedUI(speed) {
    terrainSpeed = speed;
    if (tpSpeedValue) tpSpeedValue.textContent = `${speed}x`;
    tpSpeedOpts.forEach((b) => b.classList.toggle('active', parseFloat(b.dataset.speed) === speed));
  }

  function setTerrainSpeed(speed) {
    syncTerrainSpeedUI(speed);
    if (terrainViewer) terrainViewer.setSpeed(speed);
  }

  function closeTerrainSpeedMenu() {
    if (!tpSpeedMenu) return;
    tpSpeedMenu.classList.add('hidden');
    tpSpeedToggle?.setAttribute('aria-expanded', 'false');
  }

  tpSpeedToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    // A tap that ended a touch-drag fires a synthetic click too; swallow just
    // that one so dragging to a speed doesn't also toggle the menu open.
    if (tpSpeedDragged) { tpSpeedDragged = false; return; }
    if (!tpSpeedMenu) return;
    const open = tpSpeedMenu.classList.toggle('hidden');
    tpSpeedToggle.setAttribute('aria-expanded', String(!open));
  });

  tpSpeedOpts.forEach((btn) => {
    btn.addEventListener('click', () => {
      setTerrainSpeed(parseFloat(btn.dataset.speed));
      closeTerrainSpeedMenu();
    });
  });

  document.addEventListener('click', (e) => {
    if (!tpSpeedMenu || tpSpeedMenu.classList.contains('hidden')) return;
    if (e.target.closest('#tp-speed-wrap')) return;
    closeTerrainSpeedMenu();
  });

  // Mouse-hover + wheel: scrolling up steps to a faster preset, down to slower.
  // The listener only ever fires while the cursor is actually over the button,
  // so no separate hover state needs tracking.
  tpSpeedToggle?.addEventListener('wheel', (e) => {
    e.preventDefault();
    const idx = TERRAIN_SPEED_STEPS.indexOf(terrainSpeed);
    const base = idx === -1 ? TERRAIN_SPEED_STEPS.indexOf(1) : idx;
    const dir = e.deltaY < 0 ? 1 : -1;
    const next = TERRAIN_SPEED_STEPS[Math.max(0, Math.min(TERRAIN_SPEED_STEPS.length - 1, base + dir))];
    setTerrainSpeed(next);
  }, { passive: false });

  // Touch drag up/down: drag up to step faster, down to step slower — one
  // preset per ~28px of vertical travel. Suppresses the trailing synthetic
  // click a tap-through-drag would otherwise fire (which would toggle the menu).
  tpSpeedToggle?.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    tpSpeedTouchStartY = e.touches[0].clientY;
    const idx = TERRAIN_SPEED_STEPS.indexOf(terrainSpeed);
    tpSpeedTouchStartIdx = idx === -1 ? TERRAIN_SPEED_STEPS.indexOf(1) : idx;
    tpSpeedDragged = false;
  }, { passive: true });
  tpSpeedToggle?.addEventListener('touchmove', (e) => {
    if (tpSpeedTouchStartY == null || e.touches.length !== 1) return;
    const dy = tpSpeedTouchStartY - e.touches[0].clientY;
    const stepsMoved = Math.round(dy / 28);
    if (stepsMoved !== 0) tpSpeedDragged = true;
    const nextIdx = Math.max(0, Math.min(TERRAIN_SPEED_STEPS.length - 1, tpSpeedTouchStartIdx + stepsMoved));
    const next = TERRAIN_SPEED_STEPS[nextIdx];
    if (next !== terrainSpeed) setTerrainSpeed(next);
  }, { passive: true });
  tpSpeedToggle?.addEventListener('touchend', () => { tpSpeedTouchStartY = null; });

  // Layer toggles (contours / elevation labels / weather / day-night / weather FX)
  // Contour precision cycles: high → low → none.
  const TERRAIN_CONTOUR_STATES = ['high', 'low', 'none'];
  const TERRAIN_CONTOUR_LABELS = { high: '等高線·高', low: '等高線·低', none: '等高線·無' };
  let terrainContourState = 'high';

  function applyTerrainContourState(state) {
    terrainContourState = TERRAIN_CONTOUR_STATES.includes(state) ? state : 'high';
    if (tvContourLabel) tvContourLabel.textContent = TERRAIN_CONTOUR_LABELS[terrainContourState];
    if (tvToggleContour) {
      tvToggleContour.dataset.contourState = terrainContourState;
      tvToggleContour.classList.toggle('active', terrainContourState !== 'none');
      tvToggleContour.classList.toggle('tv-contour-off', terrainContourState === 'none');
    }
    // Elevation-label button is only meaningful when contours are shown.
    if (tvToggleContourLabels) tvToggleContourLabels.disabled = terrainContourState === 'none';
    terrainViewer?.setContourPrecision(terrainContourState);
    updateTerrainToggleAvailability();
    terrainDisplaySettings.contour = terrainContourState;
    saveTerrainDisplaySettings();
  }

  // 天氣 button cycles 3 states: on (hints + 動畫) → noAnim (hints only) → off (all
  // off) → on. Replaces the old pair of independent 天氣/特效 booleans — 特效 no
  // longer touches weather at all (see applyTerrainEffectsState below).
  const TERRAIN_WEATHER_LABELS = { on: '天氣·開', noAnim: '天氣·靜態', off: '天氣·關' };
  let terrainWeatherState = 'on';

  function applyTerrainWeatherState(state) {
    terrainWeatherState = TERRAIN_WEATHER_STATES.includes(state) ? state : 'on';
    const hintsVisible = terrainWeatherState !== 'off';
    const animEnabled = terrainWeatherState === 'on';
    if (tvWeatherLabel) tvWeatherLabel.textContent = TERRAIN_WEATHER_LABELS[terrainWeatherState];
    if (tvToggleWeather) {
      tvToggleWeather.dataset.weatherState = terrainWeatherState;
      tvToggleWeather.classList.toggle('active', hintsVisible);
      tvToggleWeather.classList.toggle('tv-weather-off', !hintsVisible);
    }
    terrainViewer?.setWeatherVisible(hintsVisible);
    terrainViewer?.setWeatherAnimEnabled(animEnabled);
    terrainDisplaySettings.weather = terrainWeatherState;
    saveTerrainDisplaySettings();
  }

  // Grey out layer toggles that can't do anything for the current route (no
  // weather points, clear-sky only, or no major-contour elevation labels) so a
  // no-op toggle doesn't look broken. Day/night always has an effect, so it stays.
  function updateTerrainToggleAvailability() {
    if (!terrainViewer) return;

    const hasWeather = terrainViewer.hasWeatherData?.() ?? false;
    if (tvToggleWeather) {
      tvToggleWeather.disabled = !hasWeather;
      tvToggleWeather.title = hasWeather ? '天氣（循環：開啟→關閉動畫→關閉提示）' : '此路線沒有天氣標記';
    }

    // Procedural terrain objects (vegetation / geology / man-made) generated from
    // satellite recognition or mapped land-cover polygons.
    const hasLandmarks = terrainViewer.hasLandmarks?.() ?? false;
    if (tvToggleEffects) {
      tvToggleEffects.disabled = !hasLandmarks;
      tvToggleEffects.title = hasLandmarks
        ? '程序化地景（依衛星圖辨識生成植被／地質／人造物 3D 效果）'
        : '此區域尚無可生成的程序化地景';
    }

    const hasLabels = terrainViewer.hasContourLabels?.() ?? false;
    if (tvToggleContourLabels) {
      tvToggleContourLabels.disabled = terrainContourState === 'none' || !hasLabels;
    }

    const hasFeatures = terrainViewer.hasMapFeatures?.() ?? false;
    if (tvToggleFeatures) {
      tvToggleFeatures.disabled = !hasFeatures;
      tvToggleFeatures.title = hasFeatures
        ? '地圖圖資（道路／河流／水體／綠地／荒地／建築）'
        : '此區域沒有可顯示的地圖圖資';
    }

    // 集水區 needs 主航點 to delineate around — and the master switch to be on.
    const hasWaypoints = (terrainViewer.getWaypointCoords?.()?.length ?? 0) > 0;
    if (tvToggleCatchment) {
      tvToggleCatchment.disabled = !hasWaypoints || !ctx.catchmentEnabled;
      tvToggleCatchment.title = !ctx.catchmentEnabled
        ? '集水區功能已關閉（可在左下「集水區」開啟）'
        : hasWaypoints
          ? '集水區（開啟時自動計算各主航點的集水範圍並貼合地形顯示）'
          : '此路線沒有可計算集水區的主航點';
    }

    // 3D-print export is available once a terrain solid exists.
    const canExport = terrainViewer.hasExportableModel?.() ?? false;
    if (tvExportBtn) tvExportBtn.disabled = !canExport;
  }

  // Apply the persisted display settings to the toolbar buttons + the build-time
  // prefs the model reads while building (contour interval, on-terrain label size).
  // Visibility toggles that need the built scene groups are applied separately by
  // applyTerrainDisplayToViewer() after loadRouteData.
  function syncTerrainDisplayToggleUI() {
    const s = terrainDisplaySettings;
    terrainContourState = TERRAIN_CONTOUR_STATES.includes(s.contour) ? s.contour : 'high';
    if (tvContourLabel) tvContourLabel.textContent = TERRAIN_CONTOUR_LABELS[terrainContourState];
    if (tvToggleContour) {
      tvToggleContour.dataset.contourState = terrainContourState;
      tvToggleContour.classList.toggle('active', terrainContourState !== 'none');
      tvToggleContour.classList.toggle('tv-contour-off', terrainContourState === 'none');
    }
    tvToggleContourLabels?.classList.toggle('active', !!s.contourLabels);
    if (tvToggleContourLabels) tvToggleContourLabels.disabled = terrainContourState === 'none';
    terrainWeatherState = TERRAIN_WEATHER_STATES.includes(s.weather) ? s.weather : 'on';
    if (tvWeatherLabel) tvWeatherLabel.textContent = TERRAIN_WEATHER_LABELS[terrainWeatherState];
    if (tvToggleWeather) {
      tvToggleWeather.dataset.weatherState = terrainWeatherState;
      tvToggleWeather.classList.toggle('active', terrainWeatherState !== 'off');
      tvToggleWeather.classList.toggle('tv-weather-off', terrainWeatherState === 'off');
    }
    tvToggleEffects?.classList.toggle('active', !!s.effects);
    tvToggleFeatures?.classList.toggle('active', !!s.features);
    tvToggleCatchment?.classList.toggle('active', !!s.catchment3d);
    tpFollow?.classList.toggle('active', !!s.followCam);

    terrainLabelState = TERRAIN_LABEL_STATES.includes(s.labelSize) ? s.labelSize : 'none';
    if (tvLabelSizeLabel) tvLabelSizeLabel.textContent = TERRAIN_LABEL_LABELS[terrainLabelState];
    tvToggleLabelSize?.classList.toggle('active', terrainLabelState !== 'none');
    // Set the build-time label scale before the model builds so labels come out at
    // the persisted size with no post-build rescale flash.
    terrainViewer?.setLabelScale(terrainLabelState);

    syncTerrainNormalizeButton();
  }

  // Push the persisted visibility settings onto the freshly built model.
  function applyTerrainDisplayToViewer() {
    if (!terrainViewer) return;
    const s = terrainDisplaySettings;
    terrainViewer.setContourPrecision(terrainContourState);
    terrainViewer.setContourLabelsVisible(!!s.contourLabels);
    terrainViewer.setWeatherVisible(terrainWeatherState !== 'off');
    // 日夜光照恆為開啟（開關已移除）。
    terrainViewer.setEnvironmentEnabled(true);
    terrainViewer.setWeatherAnimEnabled(terrainWeatherState === 'on');
    terrainViewer.setEffectsEnabled(!!s.effects);
    terrainViewer.setFeaturesVisible(!!s.features);
    terrainViewer.setLabelScale(terrainLabelState);
    terrainViewer.setFollowCamera(!!s.followCam);
    terrainViewer.setSatelliteEnabled(!!s.satellite);
    syncTerrainSatelliteButton();
    // Vertical normalization is baked into the build via routeData.elevNormalized;
    // here we only keep the button state in sync.
    syncTerrainNormalizeButton();
  }

  function syncTerrainNormalizeButton() {
    if (tvToggleNormalize) {
      tvToggleNormalize.classList.toggle('active', !!terrainDisplaySettings.elevNormalized);
    }
  }

  function syncTerrainSatelliteButton() {
    if (tvToggleSatellite) {
      tvToggleSatellite.classList.toggle('active', !!terrainDisplaySettings.satellite);
    }
  }

  // --- 3D 集水區 (Task 1) --------------------------------------------------------
  // Cache-first delineation of each 主航點's catchment, draped on the 3D terrain.
  // Mirrors the 2D catchment load: progress bar + 停止/繼續 (pausable) + editing lock,
  // and reuses getCatchmentFor (offline DEM aware, persists to the shared cache).
  let terrain3dCatchmentToken = 0;
  let terrain3dCatchmentAbort = null;
  let terrain3dCatchmentRun = null;

  function cancelTerrain3DCatchments() {
    terrain3dCatchmentToken++;
    if (terrain3dCatchmentRun) {
      terrain3dCatchmentRun.cancelled = true;
      ctx.unparkLoadRun(terrain3dCatchmentRun);   // wake a 停止-parked loop so it can unwind
    }
    terrain3dCatchmentAbort?.abort();
    terrain3dCatchmentAbort = null;
  }

  async function loadTerrain3DCatchments() {
    if (!terrainViewer || !ctx.catchmentEnabled) return;
    if (!terrain3dCatchmentRun && ctx.hasActiveLongComputeTask()) {
      ctx.showLongComputeBusyNotice();
      return;
    }
    const wps = terrainViewer.getWaypointCoords?.() || [];
    if (!wps.length) { ctx.showNotification('此路線沒有可計算集水區的主航點', 'warning', 1800); return; }

    cancelTerrain3DCatchments();                 // supersede any earlier run
    const token = ++terrain3dCatchmentToken;
    const abort = new AbortController();
    terrain3dCatchmentAbort = abort;

    terrainViewer.setCatchmentBasins([]);        // clear prior basins, keep group ready
    terrainViewer.setCatchmentVisible(true);

    const total = wps.length;
    let done = 0, okCount = 0;
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: '正在計算集水區', detail: `計算集水區 0/${total}`, progress: 0, lockScope: 'edit',
    });
    const run = { id: `terrain3dcatch_${token}`, cancelled: false, paused: false, lockScope: 'edit', _resume: null, busyTask };
    terrain3dCatchmentRun = run;
    ctx.registerPausableLoad(run);

    try {
      for (let i = 0; i < wps.length; i++) {
        const wp = wps[i];
        if (token !== terrain3dCatchmentToken || run.cancelled) break;
        await ctx.waitIfLoadPaused(run);              // park here while 停止 is active
        if (token !== terrain3dCatchmentToken || run.cancelled) break;
        const [lat, lng] = wp.coords;
        let result = null;
        try {
          result = await ctx.getCatchmentFor(lat, lng, { signal: abort.signal });
        } catch (err) {
          if (ctx.isAbortError(err)) break;
          console.warn('3D catchment failed:', err);
        }
        if (token !== terrain3dCatchmentToken || run.cancelled) break;
        if (result?.status === 'ok' && result.outer?.length) {
          // Match the 2D basin / waypoint pin colour; fall back to the route
          // gradient by position so every basin is still distinctly coloured.
          const basinColor = wp.color || interpolateRouteColor(total > 1 ? i / (total - 1) : 0);
          terrainViewer.addCatchmentBasin({
            outer: result.outer,
            holes: result.holes || [],
            outlet: result.outlet || null,
            color: basinColor,
          });
          okCount++;
        }
        done++;
        busyTask.set({ detail: `計算集水區 ${done}/${total}`, progress: (done / total) * 100 });
      }
    } finally {
      ctx.pausableLoadRuns.delete(run);
      if (terrain3dCatchmentRun === run) terrain3dCatchmentRun = null;
      if (terrain3dCatchmentAbort === abort) terrain3dCatchmentAbort = null;
      busyTask.end();
    }

    if (token === terrain3dCatchmentToken) {
      if (okCount > 0) ctx.showNotification(`已顯示 ${okCount} 個集水區`, 'success', 1500);
      else ctx.showNotification('這些航點沒有可顯示的集水區範圍', 'info', 1800);
    }
  }

  // On phones the route-info (路線資訊) and character-info (人物資訊) overlays cover
  // too much of a small canvas, so they open collapsed; on larger screens they
  // open expanded. Matches the 640px breakpoint the panels restyle at.
  function applyTerrainMobileDefaults() {
    const collapsed = window.matchMedia('(max-width: 640px), (max-height: 500px) and (orientation: landscape)').matches;
    [[tvInfoPanel, tvInfoCollapse], [tvLiveHud, tvHudCollapse]].forEach(([panel, btn]) => {
      if (!panel) return;
      panel.classList.toggle('collapsed', collapsed);
      btn?.setAttribute('aria-expanded', String(!collapsed));
    });
  }

  tvToggleContour?.addEventListener('click', () => {
    const next = TERRAIN_CONTOUR_STATES[(TERRAIN_CONTOUR_STATES.indexOf(terrainContourState) + 1) % TERRAIN_CONTOUR_STATES.length];
    applyTerrainContourState(next);
  });
  tvToggleContourLabels?.addEventListener('click', () => {
    if (tvToggleContourLabels.disabled) return;
    const on = tvToggleContourLabels.classList.toggle('active');
    terrainViewer?.setContourLabelsVisible(on);
    terrainDisplaySettings.contourLabels = on;
    saveTerrainDisplaySettings();
  });
  tvToggleWeather?.addEventListener('click', () => {
    if (tvToggleWeather.disabled) return;
    const next = TERRAIN_WEATHER_STATES[(TERRAIN_WEATHER_STATES.indexOf(terrainWeatherState) + 1) % TERRAIN_WEATHER_STATES.length];
    applyTerrainWeatherState(next);
  });
  // 特效: purely declutters the decorative landmark models (peaks/trees/towers/
  // viewpoints/monuments) — independent of the 天氣 button above.
  tvToggleEffects?.addEventListener('click', () => {
    if (tvToggleEffects.disabled) return;
    const on = tvToggleEffects.classList.toggle('active');
    terrainViewer?.setEffectsEnabled(on);
    terrainDisplaySettings.effects = on;
    saveTerrainDisplaySettings();
  });
  tvToggleFeatures?.addEventListener('click', () => {
    const on = tvToggleFeatures.classList.toggle('active');
    terrainViewer?.setFeaturesVisible(on);
    terrainDisplaySettings.features = on;
    saveTerrainDisplaySettings();
  });
  // 集水區: on → auto-compute each 主航點's catchment (cache-first) and drape it;
  // off → hide the overlay and abort any in-flight compute.
  tvToggleCatchment?.addEventListener('click', () => {
    if (tvToggleCatchment.disabled) return;
    const on = tvToggleCatchment.classList.toggle('active');
    terrainDisplaySettings.catchment3d = on;
    saveTerrainDisplaySettings();
    if (on) {
      loadTerrain3DCatchments();
    } else {
      cancelTerrain3DCatchments();
      terrainViewer?.setCatchmentVisible(false);
    }
  });
  tvToggleSatellite?.addEventListener('click', () => {
    const on = tvToggleSatellite.classList.toggle('active');
    terrainDisplaySettings.satellite = on;
    saveTerrainDisplaySettings();
    if (on) ctx.showNotification('載入衛星影像…', 'info');
    terrainViewer?.setSatelliteEnabled(on);
  });

  // Camera view preset toggle: 45° oblique ⇄ straight-down, both north-up. Snaps
  // the camera but leaves OrbitControls free so the user can still orbit/tilt.
  // The label names the action the next click performs (e.g. "俯視" → click to go
  // top-down), so it never claims a preset that isn't actually active.
  const TERRAIN_VIEW_LABELS = { '45': '45°', top: '俯視' };
  let terrainViewNextMode = 'top'; // what clicking the button will switch to
  function syncTerrainViewButton() {
    if (tvToggleView) tvToggleView.dataset.viewState = terrainViewNextMode;
    if (tvViewLabel) tvViewLabel.textContent = TERRAIN_VIEW_LABELS[terrainViewNextMode] || '俯視';
  }
  tvToggleView?.addEventListener('click', () => {
    const mode = terrainViewNextMode;
    terrainViewer?.applyViewPreset(mode);
    terrainViewNextMode = mode === 'top' ? '45' : 'top';
    syncTerrainViewButton();
  });

  // 海拔高度歸一化 toggle — exaggerates relief so flat terrain reads as 3D. Persisted
  // and re-baked into the model on the next open; rebuilt in place when toggled live.
  tvToggleNormalize?.addEventListener('click', () => {
    const on = !terrainDisplaySettings.elevNormalized;
    terrainDisplaySettings.elevNormalized = on;
    saveTerrainDisplaySettings();
    syncTerrainNormalizeButton();
    terrainViewer?.setElevationNormalized(on);
  });

  // Relive 式運鏡 toggle — while playing, the camera chases the hiker from behind
  // and ends on a slow orbit; off = classic free orbit camera.
  tpFollow?.addEventListener('click', () => {
    const on = tpFollow.classList.toggle('active');
    terrainViewer?.setFollowCamera(on);
    terrainDisplaySettings.followCam = on;
    saveTerrainDisplaySettings();
  });

  // On-terrain text (字體) cycles: 關 (off, default) → 大 → 小.
  const TERRAIN_LABEL_STATES = ['none', 'large', 'small'];
  const TERRAIN_LABEL_LABELS = { large: '字體·大', small: '字體·小', none: '字體·關' };
  let terrainLabelState = 'none';

  function applyTerrainLabelState(state) {
    terrainLabelState = TERRAIN_LABEL_STATES.includes(state) ? state : 'large';
    if (tvLabelSizeLabel) tvLabelSizeLabel.textContent = TERRAIN_LABEL_LABELS[terrainLabelState];
    if (tvToggleLabelSize) tvToggleLabelSize.classList.toggle('active', terrainLabelState !== 'none');
    terrainViewer?.setLabelScale(terrainLabelState);
    terrainDisplaySettings.labelSize = terrainLabelState;
    saveTerrainDisplaySettings();
  }

  function cycleTerrainLabelState() {
    const next = TERRAIN_LABEL_STATES[(TERRAIN_LABEL_STATES.indexOf(terrainLabelState) + 1) % TERRAIN_LABEL_STATES.length];
    applyTerrainLabelState(next);
  }

  tvToggleLabelSize?.addEventListener('click', cycleTerrainLabelState);

  // Keyboard: 'L' cycles the on-terrain label size while the 3D viewer is open.
  window.addEventListener('keydown', (e) => {
    if (terrainViewerEl?.classList.contains('hidden')) return;
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
    if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      cycleTerrainLabelState();
    }
  });

  tvInfoCollapse?.addEventListener('click', () => {
    const collapsed = tvInfoPanel?.classList.toggle('collapsed');
    tvInfoCollapse.setAttribute('aria-expanded', String(!collapsed));
    if (!collapsed && window.matchMedia('(max-height: 500px)').matches && tvLiveHud) {
      tvLiveHud.classList.add('collapsed');
      tvHudCollapse?.setAttribute('aria-expanded', 'false');
    }
  });

  tvHudCollapse?.addEventListener('click', () => {
    const collapsed = tvLiveHud?.classList.toggle('collapsed');
    tvHudCollapse.setAttribute('aria-expanded', String(!collapsed));
    if (!collapsed && window.matchMedia('(max-height: 500px)').matches && tvInfoPanel) {
      tvInfoPanel.classList.add('collapsed');
      tvInfoCollapse?.setAttribute('aria-expanded', 'false');
    }
  });

  // ---- Marker / landmark detail popup ----
  function hideTerrainMarkerDetail() {
    tvMarkerDetail?.classList.add('hidden');
  }

  function renderTerrainMarkerDetail(detail) {
    if (!tvMarkerDetail) return;
    if (!detail) {
      hideTerrainMarkerDetail();
      return;
    }
    if (!tvMarkerDetailBody) return;
    const colorCss = detail.colorCss || '#44aaff';
    const rows = [];
    const addRow = (label, value) => {
      if (value === null || value === undefined || value === '') return;
      rows.push(`<div class="tv-marker-detail-row"><span class="tv-md-label">${tvEscapeHtml(label)}</span><span class="tv-md-value">${tvEscapeHtml(value)}</span></div>`);
    };

    let title;
    if (detail.type === 'weather') {
      title = `${detail.icon || '🌡️'} ${detail.label || '天氣點'}`;
      addRow('溫度', detail.temperature != null ? `${Math.round(detail.temperature)}°C` : null);
      addRow('天氣', detail.weatherCode != null ? tWmo(detail.weatherCode) : null);
    } else if (detail.type === 'landmark') {
      title = `${detail.icon || '📍'} ${detail.label || '地標'}`;
      addRow('類別', detail.category || '地標');
      if (detail.height != null && detail.height > 0) {
        addRow('高度', `${Math.round(detail.height)} m`);
      }
    } else if (detail.type === 'feature') {
      title = `${detail.icon || '🗺️'} ${detail.label || '地圖圖資'}`;
      addRow('類別', detail.category || '圖資');
      if (detail.height != null && detail.height > 0) {
        addRow('高度', `${Math.round(detail.height)} m`);
      }
    } else {
      const tag = detail.isStart ? '（起點）' : (detail.isEnd ? '（終點）' : '');
      title = `${detail.label || '航點'}${tag}`;
      addRow('里程', detail.distanceM != null ? formatDistance(detail.distanceM) : null);
    }
    addRow('海拔', detail.elevation != null ? formatElevation(detail.elevation) : null);
    if (detail.lat != null && detail.lng != null) {
      addRow('座標', `${detail.lat.toFixed(5)}, ${detail.lng.toFixed(5)}`);
    }

    tvMarkerDetailBody.innerHTML = `
      <div class="tv-marker-detail-title"><span class="tv-marker-detail-dot" style="color:${colorCss};background:${colorCss}"></span>${tvEscapeHtml(title)}</div>
      <div class="tv-marker-detail-rows">${rows.join('') || '<div class="tv-marker-detail-row"><span class="tv-md-label">—</span></div>'}</div>`;
    tvMarkerDetail.classList.remove('hidden');
  }

  // ---- Relive close-up waypoint card (TCG-style "draw" reveal) ----
  // When the 3D playback camera pauses for a close-up on a waypoint, deal a card
  // surfacing that moment's personal / terrain / weather info. The numbers come
  // from the same position-driven metrics that feed the live HUD
  // (terrainViewer.metricsAt) merged with the waypoint's own detail.
  function hideWaypointCard() {
    if (tvWpCardLeaveTimer) { clearTimeout(tvWpCardLeaveTimer); tvWpCardLeaveTimer = null; }
    if (tvWpCardHideTimer) { clearTimeout(tvWpCardHideTimer); tvWpCardHideTimer = null; }
    if (!tvWpCard) return;
    tvWpCard.classList.add('hidden');
    tvWpCard.classList.remove('dealing', 'leaving');
  }

  function showWaypointCard(detail) {
    if (!tvWpCard || !tvWpCardBody || !detail) return;
    const m = terrainViewer?.metricsAt?.(terrainViewer.getProgress?.()) || {};
    const colorCss = detail.colorCss || '#44aaff';
    const lang = getLanguage();

    const rowsHtml = (rows) => rows
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([label, v]) => `<div class="tv-wp-row"><span class="tv-wp-row-label">${tvEscapeHtml(label)}</span><span class="tv-wp-row-value">${tvEscapeHtml(v)}</span></div>`)
      .join('') || '<div class="tv-wp-row"><span class="tv-wp-row-label">—</span></div>';

    // 個人資訊
    const arrival = (m.dateMs != null && Number.isFinite(m.dateMs))
      ? new Date(m.dateMs).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12: false }) : null;
    const elapsed = m.timeH != null ? formatDurationHHMM(m.timeH) : null;
    const speed = (m.speedKmh != null && Number.isFinite(m.speedKmh)) ? `${m.speedKmh.toFixed(1)} km/h` : null;
    const fatigue = (m.fatiguePct != null && Number.isFinite(m.fatiguePct))
      ? `${Math.round(Math.max(0, Math.min(100, m.fatiguePct)))}%` : null;
    const personRows = rowsHtml([['抵達時刻', arrival], ['歷時', elapsed], ['移動速度', speed], ['疲勞度', fatigue]]);

    // 軌跡地形資訊
    const mileageM = (m.distM != null) ? m.distM : detail.distanceM;
    const mileage = mileageM != null ? formatDistance(mileageM) : null;
    const elevVal = (m.elevM != null) ? m.elevM : detail.elevation;
    const elev = elevVal != null ? formatElevation(elevVal) : null;
    let grade = null;
    if (m.gradePct != null && Number.isFinite(m.gradePct)) {
      const g = m.gradePct;
      const sign = g > 0.5 ? '↗' : (g < -0.5 ? '↘' : '→');
      grade = `${sign}${Math.abs(g).toFixed(1)}%`;
    }
    const ascent = (m.cumAscentM != null && Number.isFinite(m.cumAscentM)) ? `↑${formatElevation(m.cumAscentM)}` : null;
    const descent = (m.cumDescentM != null && Number.isFinite(m.cumDescentM)) ? `↓${formatElevation(m.cumDescentM)}` : null;
    const terrainRows = rowsHtml([['里程', mileage], ['海拔', elev], ['坡度', grade], ['累積爬升', ascent], ['累積下降', descent]]);

    // 當下天氣資訊
    const wx = m.weather || null;
    const wxEmoji = wx?.icon || '🧭';
    const wxTemp = (wx && wx.temperature != null) ? `${Math.round(wx.temperature)}°C` : null;
    const wxCond = (wx && wx.code != null) ? tWmo(wx.code) : null;
    const weatherRows = rowsHtml([
      ['天氣狀況', wxCond], ['溫度', wxTemp],
      ['雨量', wx?.precipitation ?? null],
      ['降雨機率', wx?.precipProb ?? null],
      ['濕度', wx?.humidity ?? null],
      ['風速', wx?.windSpeed ?? null],
    ]);

    const tag = detail.isStart ? '起點' : (detail.isEnd ? '終點' : '副航點');

    tvWpCard.style.setProperty('--wp-card-color', colorCss);
    tvWpCardBody.innerHTML = `
      <div class="tv-wp-card-top">
        <span class="tv-wp-card-tag" style="background:${colorCss}">${tvEscapeHtml(tag)}</span>
        <span class="tv-wp-card-name">${tvEscapeHtml(detail.label || '航點')}</span>
      </div>
      <div class="tv-wp-card-hero">
        <span class="tv-wp-card-emoji">${tvEscapeHtml(wxEmoji)}</span>
        ${wxTemp ? `<span class="tv-wp-card-hero-temp">${tvEscapeHtml(wxTemp)}</span>` : ''}
      </div>
      <div class="tv-wp-card-cats">
        <section class="tv-wp-cat"><div class="tv-wp-cat-title">👤 個人</div>${personRows}</section>
        <section class="tv-wp-cat"><div class="tv-wp-cat-title">⛰️ 地形</div>${terrainRows}</section>
        <section class="tv-wp-cat"><div class="tv-wp-cat-title">🌦️ 天氣</div>${weatherRows}</section>
      </div>`;

    // Replay the deal animation from scratch on every arrival.
    if (tvWpCardLeaveTimer) { clearTimeout(tvWpCardLeaveTimer); tvWpCardLeaveTimer = null; }
    if (tvWpCardHideTimer) { clearTimeout(tvWpCardHideTimer); tvWpCardHideTimer = null; }
    tvWpCard.classList.remove('hidden', 'leaving', 'dealing');
    void tvWpCard.offsetWidth;           // force reflow so the keyframes restart
    tvWpCard.classList.add('dealing');

    // Auto-dismiss just before the close-up pause ends (~2.6s in the viewer).
    tvWpCardLeaveTimer = setTimeout(() => {
      tvWpCard.classList.add('leaving');
      tvWpCardHideTimer = setTimeout(hideWaypointCard, 420);
    }, 2200);
  }

  tvMarkerDetailClose?.addEventListener('click', hideTerrainMarkerDetail);

  tvLoadingAbort?.addEventListener('click', () => {
    if (terrainViewer?.isLoading()) {
      terrainViewer.abort();
    } else {
      closeTerrainViewer();
    }
  });

  tvLoadingToggle?.addEventListener('click', () => {
    if (!terrainViewer) return;
    if (terrainViewer.isPaused()) terrainViewer.resume(); else terrainViewer.pause();
  });

  tvLoadingCancel?.addEventListener('click', () => {
    if (terrainViewer?.isLoading()) {
      terrainViewer.abort();
    } else {
      closeTerrainViewer();
    }
  });

  ctx.btnPanelNarrow?.addEventListener('click', () => {
    ctx.applySidePanelWidth(ctx.getCurrentPanelWidth() - ctx.PANEL_WIDTH_STEP);
  });

  ctx.btnPanelWiden?.addEventListener('click', () => {
    ctx.applySidePanelWidth(ctx.getCurrentPanelWidth() + ctx.PANEL_WIDTH_STEP);
  });

  // 手機版右滑收起側邊欄
  let panelTouchStartX = 0;
  let panelTouchStartY = 0;
  ctx.sidePanel.addEventListener('touchstart', (e) => {
    panelTouchStartX = e.touches[0].clientX;
    panelTouchStartY = e.touches[0].clientY;
  }, { passive: true });

  ctx.sidePanel.addEventListener('touchend', (e) => {
    if (!ctx.sidePanel.classList.contains('open')) return;
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const dx = touchEndX - panelTouchStartX;
    const dy = touchEndY - panelTouchStartY;
    
    // 判斷為向右滑動 (水平位移大於 80px 且垂直位移小)
    if (dx > 80 && Math.abs(dy) < 60) {
      ctx.sidePanel.classList.remove('open');
    }
  }, { passive: true });

  // F5: bottom-panel content toggle — the lower block switches between the
  // elevation (vertical-track) chart and the detailed weather table instead of
  // stacking both. Mode class on #bottom-panel drives visibility (see main.css).
  const LS_BP_VIEW_KEY = 'mappingElf_bpView';
  const bottomPanelEl = document.getElementById('bottom-panel');
  const BP_VIEWS = ['elev', 'weather', 'catchment'];
  // False until the weather panel has rendered once (weatherPoints initialised).

  function getBottomPanelView() {
    if (bottomPanelEl?.classList.contains('bp-mode-weather')) return 'weather';
    if (bottomPanelEl?.classList.contains('bp-mode-catchment')) return 'catchment';
    return 'elev';
  }

  function setBottomPanelView(view, persist = true) {
    const requested = BP_VIEWS.includes(view) ? view : 'elev';
    // 集水區 view is locked while the master switch is off (incl. a restored 暫存).
    const mode = (requested === 'catchment' && !ctx.catchmentEnabled) ? 'elev' : requested;
    bottomPanelEl?.classList.toggle('bp-mode-weather', mode === 'weather');
    bottomPanelEl?.classList.toggle('bp-mode-catchment', mode === 'catchment');
    bottomPanelEl?.classList.toggle('bp-mode-elev', mode === 'elev');
    document.querySelectorAll('#bp-view-toggle .bp-view-btn').forEach((b) => {
      const on = b.dataset.bpView === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    // Chart.js needs a resize when its container becomes visible again.
    if (mode === 'elev') requestAnimationFrame(() => ctx.elevationProfile?.chart?.resize());
    // Opening the catchment view renders the table, then lazily backfills any
    // waypoint whose 集水區 read-out isn't cached yet (progress-bar managed).
    if (mode === 'catchment' && ctx.bottomPanelReady) { ctx.renderCatchmentPanel(); ctx.autoFetchCatchment({ notify: true }); }
    // Basins follow the active view: draw them for the 集水區 columns on the way in
    // (autoFetchCatchment is a no-op when everything is already cached, so it can't
    // be relied on for this), and clear the panel-driven ones on the way out.
    if (ctx.bottomPanelReady) ctx.syncCatchmentBasins();
    if (persist) { try { localStorage.setItem(LS_BP_VIEW_KEY, mode); } catch (_) { } }
  }

  document.getElementById('bp-view-toggle')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.bp-view-btn');
    if (btn) setBottomPanelView(btn.dataset.bpView);
  });

  setBottomPanelView(BP_VIEWS.includes(localStorage.getItem(LS_BP_VIEW_KEY)) ? localStorage.getItem(LS_BP_VIEW_KEY) : 'elev', false);


  // 手機平板螢幕下，點擊地圖自動收合側拉面板
  document.getElementById('map').addEventListener('click', () => {
    if (window.innerWidth <= 1024 && ctx.sidePanel.classList.contains('open')) {
      ctx.sidePanel.classList.remove('open');
    }
  }, true);



  return {
    cancelTerrain3DCatchments,
    clearTerrainCacheEntry,
    closeTerrainTopLayerOrExit,
    getBottomPanelView,
    getTerrainStartMs,
    hasPendingTerrain3DRestore,
    loadTerrainCache,
    openTerrainViewer,
    restoreTerrain3DIfNeeded,
    saveTerrainDisplaySettings,
    setBottomPanelView,
    syncTvLanguageSelect,
    terrainViewStates,
    tvToggleCatchment,
    update3dButtonBadge,
    updateTerrainToggleAvailability,
    getTerrainDisplaySettings: () => terrainDisplaySettings,
    getTerrainViewer: () => terrainViewer,
    getTerrainActiveRouteKey: () => terrainActiveRouteKey,
    getTerrainActiveCacheKey: () => terrainActiveCacheKey,
    setTerrainActiveRouteKey: (v) => { terrainActiveRouteKey = v; },
    setTerrainActiveCacheKey: (v) => { terrainActiveCacheKey = v; },
    setTerrainCurrentRouteSnapshot: (v) => { terrainCurrentRouteSnapshot = v; },
  };
}
