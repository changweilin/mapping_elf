/**
 * Saved routes / favorites library controller.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import { DEFAULT_PACE_PARAMS } from '../modules/paceEngine.js';
import { getLanguage } from '../modules/i18n.js';
import { formatDistance, haversineDistance } from '../modules/utils.js';
import { appStore } from './appStore.js';

const ROUTE_LIBRARY_ACTION_ICONS = Object.freeze({
  load: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 17l5-5-5-5v4H3v2h12v4l-5 0zM19 3h-8v2h8v14h-8v2h8c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" fill="currentColor"/></svg>',
  terrain: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M21 5v14H3V5h18zm-2 2H5v3h14V7zm0 5H5v5h14v-5z" fill="currentColor" opacity="0.7"/><path d="M7 10l2-3h6l2 3-5 4-5-4z" fill="currentColor" opacity="0.9"/></svg>',
  export: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" fill="currentColor"/></svg>',
  delete: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4h-3.5z" fill="currentColor"/></svg>',
});

const ROUTE_MODE_LABELS = {
  walking: '步行',
  hiking: '山徑',
  cycling: '自行車',
  motorcycle: '機車',
  driving: '駕車',
};

const SPEED_ACTIVITY_LABELS = {
  walking: '步行',
  hiking: '健行',
  'trail-run': '越野跑',
  running: '跑步',
  cycling: '自行車',
  motorcycle: '機車',
  driving: '駕車',
};

export function createFavoritesController(ctx) {
  const favoritesReplaceModal = document.getElementById('favorites-replace-modal');
  let favoriteExportRequestSeq = 0;

  function routeLibraryActionButton({ action, id, label, icon, className = '' }) {
    const safeId = ctx._escapeHtml(id);
    const safeLabel = ctx._escapeHtml(label);
    return `<button type="button" class="btn-secondary route-library-mini-btn route-library-icon-action ${className}" data-favorite-${action}="${safeId}" title="${safeLabel}" aria-label="${safeLabel}">${ROUTE_LIBRARY_ACTION_ICONS[icon]}</button>`;
  }

  function routeDistanceForLibrary() {
    if (ctx.elevationProfile?.distances?.length > 0) {
      return ctx.elevationProfile.distances[ctx.elevationProfile.distances.length - 1] || 0;
    }
    let total = 0;
    const coords = ctx.currentRouteCoords;
    for (let i = 1; i < coords.length; i++) {
      total += haversineDistance(coords[i - 1], coords[i]);
    }
    return total;
  }

  function waypointsMatch(a = [], b = []) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((wp, idx) => (
      Math.abs((wp?.[0] ?? NaN) - (b[idx]?.[0] ?? NaN)) < 1e-6
      && Math.abs((wp?.[1] ?? NaN) - (b[idx]?.[1] ?? NaN)) < 1e-6
    ));
  }

  function findSavedCurrentRoute() {
    if (ctx.mapManager.waypoints.length < 2) return null;
    return ctx.favorites.find((fav) => waypointsMatch(fav.waypoints, ctx.mapManager.waypoints)) || null;
  }

  function syncFavoritesStoreSlice(saved = findSavedCurrentRoute()) {
    appStore.patch('favorites', {
      count: Array.isArray(ctx.favorites) ? ctx.favorites.length : 0,
      max: ctx.FAVORITES_MAX,
      currentSavedId: saved?.id || null,
    });
  }

  function updateRouteLibraryCurrent() {
    const nameEl = document.getElementById('route-library-current-name');
    const metaEl = document.getElementById('route-library-current-meta');
    const stateEl = document.getElementById('route-library-current-state');
    const saveButtons = [
      document.getElementById('btn-favorite-add'),
      document.getElementById('btn-favorite-quick'),
    ].filter(Boolean);
    const exportButton = document.getElementById('btn-export-gpx');
    const hasRoute = ctx.mapManager.waypoints.length >= 2 || ctx.currentRouteCoords.length >= 2;
    const canSaveRoute = ctx.mapManager.waypoints.length >= 2;
    const saved = findSavedCurrentRoute();
    syncFavoritesStoreSlice(saved);

    if (nameEl) nameEl.textContent = hasRoute ? (ctx.buildDefaultRouteName() || '目前路線') : '目前路線';
    if (metaEl) {
      if (!hasRoute) {
        metaEl.textContent = '尚未建立路線';
      } else {
        const wpCount = ctx.mapManager.waypoints.length;
        const distance = routeDistanceForLibrary();
        const routeLabel = ROUTE_MODE_LABELS[ctx.routeEngine.mode] || ctx.routeEngine.mode || '路線';
        const activityLabel = SPEED_ACTIVITY_LABELS[ctx.speedActivity] || ctx.speedActivity || '配速';
        metaEl.textContent = `${wpCount} 航點 · ${formatDistance(distance)} · ${routeLabel}/${activityLabel}`;
      }
    }
    if (stateEl) {
      stateEl.textContent = hasRoute ? (saved ? '已保存' : '未保存') : '空白';
      stateEl.classList.toggle('saved', !!saved);
    }
    saveButtons.forEach((btn) => {
      btn.disabled = !canSaveRoute;
      btn.title = canSaveRoute ? (saved ? '已加入最愛' : '加到最愛') : '至少需 2 個航點才能加到最愛';
    });
    if (exportButton) exportButton.disabled = !hasRoute;
    // 3D terrain is favourite-only; keep the toolbar badge in sync with save state.
    if (typeof ctx.update3dButtonBadge === 'function') ctx.update3dButtonBadge();
  }

  function persistFavorites() {
    try { localStorage.setItem(ctx.LS_FAVORITES_KEY, JSON.stringify(ctx.favorites)); } catch (_) { }
    syncFavoritesStoreSlice();
  }

  function captureFavorite(name) {
    const wps = ctx.mapManager.waypoints.map(([a, b]) => [a, b]);

    const customNames = {};
    wps.forEach(([la, ln]) => {
      const k = ctx._geocodeKey(la, ln);
      const eff = ctx.getEffectiveName(la, ln);
      if (eff) customNames[k] = eff;
    });

    const weather = wps.map(() => ({ date: null, time: null, weather: {} }));
    if (Array.isArray(ctx.weatherPoints)) {
      ctx.weatherPoints.forEach((pt, colIdx) => {
        if (!pt?.isWaypoint || pt.isReturn || pt.wpIndex == null) return;
        const wpIdx = pt.wpIndex;
        if (wpIdx < 0 || wpIdx >= weather.length) return;
        const di = document.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`);
        const ts = document.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`);
        if (di?.value) weather[wpIdx].date = di.value;
        if (ts?.value) weather[wpIdx].time = `${String(ts.value).padStart(2, '0')}:00`;

        const cellMap = ctx.getSavedWeatherCells(pt);
        if (cellMap) {
          const labelled = {};
          ctx.WEATHER_ROWS.forEach(r => {
            const v = ctx.getSavedWeatherCellValue(cellMap, r.key);
            if (v && v !== '—') labelled[r.label] = v;
          });
          if (Object.keys(labelled).length) weather[wpIdx].weather = labelled;
        }
      });
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name || ctx.buildDefaultRouteName() || '未命名路線',
      savedAt: Date.now(),
      waypoints: wps,
      customNames,
      weather,
      settings: {
        routeMode: ctx.routeEngine.mode,
        roundTripMode: ctx.roundTripMode,
        oLoopMode: ctx.oLoopMode,
        speedIntervalMode: ctx.speedIntervalMode,
        speedActivity: ctx.speedActivity,
        paceParams: JSON.parse(JSON.stringify(ctx.paceParams)),
        paceUnit: ctx.paceUnit,
        segmentIntervalKm: ctx.segmentIntervalKm,
        perSegmentMode: ctx.perSegmentMode,
        strictLinearMode: ctx.strictLinearMode,
      },
    };
  }

  // applySettingsFromStorage() covers most UI sync; this handles the rest:
  // nav-mode radios, speed-activity/pace-unit selects, pace-params form inputs,
  // segment-interval input, pace-params panel visibility.
  function _syncExtraSettingsUI() {
    const navVal = ctx.roundTripMode ? 'roundtrip' : (ctx.oLoopMode ? 'oloop' : 'single');
    const navRadio = document.getElementById(`nav-mode-${navVal}`);
    if (navRadio) navRadio.checked = true;

    const speedActivityEl = document.getElementById('speed-activity-select');
    if (speedActivityEl) speedActivityEl.value = ctx.speedActivity;

    const puSel = document.getElementById('pace-unit-select');
    if (puSel) puSel.value = ctx.paceUnit;

    const segEl = document.getElementById('segment-interval-input');
    if (segEl && ctx.segmentIntervalKm > 0) segEl.value = String(ctx.segmentIntervalKm);

    const paceFlat = document.getElementById('pace-flat-input');
    const paceBody = document.getElementById('pace-body-weight');
    const pacePack = document.getElementById('pace-pack-weight');
    const paceFatigue = document.getElementById('pace-fatigue-level');
    const paceRestE = document.getElementById('pace-rest-every');
    const paceRestM = document.getElementById('pace-rest-minutes');
    if (paceFlat) {
      const kmh = ctx.paceParams.flatPaceKmH;
      paceFlat.value = (kmh != null && typeof ctx.kmhToDisplay === 'function')
        ? String(ctx.kmhToDisplay(kmh)) : '';
    }
    if (paceBody) paceBody.value = ctx.paceParams.bodyWeightKg ?? 70;
    if (pacePack) pacePack.value = ctx.paceParams.packWeightKg ?? 0;
    if (paceFatigue) paceFatigue.value = ctx.paceParams.fatigueLevel ?? 'general';
    if (paceRestE) paceRestE.value = ctx.paceParams.restEveryH ?? 1.0;
    if (paceRestM) paceRestM.value = ctx.paceParams.restMinutes ?? 10;

    const paceParamsPanel = document.getElementById('pace-params-panel');
    if (paceParamsPanel) paceParamsPanel.style.display = (ctx.speedIntervalMode || ctx.segmentIntervalKm > 0) ? '' : 'none';

    if (typeof ctx.updateFlatPlaceholder === 'function') ctx.updateFlatPlaceholder();
    if (typeof ctx.syncPaceActivityApplicabilityUi === 'function') ctx.syncPaceActivityApplicabilityUi();
    if (typeof ctx.syncPaceCalibrationUI === 'function') ctx.syncPaceCalibrationUI();
  }

  // True when a favourite is already the live route with all route-/pace-affecting
  // settings unchanged, so (re)loading it would needlessly re-plan the route and
  // re-fetch weather/圖資 for no visible change.
  function favoriteAlreadyLoaded(fav) {
    if (!fav || ctx.importedTrackMode) return false;
    if (!waypointsMatch(fav.waypoints, ctx.mapManager.waypoints)) return false;
    if (ctx.currentRouteCoords.length < 2) return false;
    const s = fav.settings || {};
    const rtMode = !!s.roundTripMode;
    const oLoop = rtMode ? false : !!s.oLoopMode;
    if ((s.routeMode || 'hiking') !== ctx.routeEngine.mode) return false;
    if (rtMode !== ctx.roundTripMode) return false;
    if (oLoop !== ctx.oLoopMode) return false;
    if (!!s.speedIntervalMode !== ctx.speedIntervalMode) return false;
    const favActivity = ctx.normalizeSpeedActivity(s.speedActivity || ctx.defaultActivityForRouteMode(s.routeMode || 'hiking'));
    if (favActivity !== ctx.speedActivity) return false;
    if ((s.paceUnit || 'kmh') !== ctx.paceUnit) return false;
    if ((Number(s.segmentIntervalKm) || 0) !== (Number(ctx.segmentIntervalKm) || 0)) return false;
    if (!!s.perSegmentMode !== ctx.perSegmentMode) return false;
    if ((s.strictLinearMode !== false) !== ctx.strictLinearMode) return false;
    const favPace = JSON.stringify({ ...DEFAULT_PACE_PARAMS, ...(s.paceParams || {}) });
    if (favPace !== JSON.stringify({ ...DEFAULT_PACE_PARAMS, ...ctx.paceParams })) return false;
    return true;
  }

  function loadFavorite(fav) {
    if (!fav || !Array.isArray(fav.waypoints) || fav.waypoints.length < 2) {
      ctx.showNotification('最愛路線資料無效', 'error');
      return;
    }
    if (favoriteAlreadyLoaded(fav)) {
      updateRouteLibraryCurrent();
      ctx.showNotification(`「${fav.name}」已是目前路線`, 'info', 1500);
      return;
    }
    ctx.history.suppressed = true;
    try {
      const s = fav.settings || {};
      const rtMode = !!s.roundTripMode;
      let oLoop = !!s.oLoopMode;
      if (rtMode && oLoop) oLoop = false;
      localStorage.setItem(ctx.LS_ROUTE_MODE_KEY, s.routeMode || 'hiking');
      localStorage.setItem(ctx.LS_ROUNDTRIP_KEY, rtMode ? '1' : '0');
      localStorage.setItem(ctx.LS_OLOOP_KEY, oLoop ? '1' : '0');
      localStorage.setItem(ctx.LS_SPEED_MODE_KEY, s.speedIntervalMode ? '1' : '0');
      localStorage.setItem(ctx.LS_SPEED_ACTIVITY_KEY, ctx.normalizeSpeedActivity(s.speedActivity || ctx.defaultActivityForRouteMode(s.routeMode || 'hiking')));
      const mergedPace = { ...DEFAULT_PACE_PARAMS, ...(s.paceParams || {}) };
      localStorage.setItem(ctx.LS_PACE_PARAMS_KEY, JSON.stringify(mergedPace));
      localStorage.setItem(ctx.LS_PACE_UNIT_KEY, s.paceUnit || 'kmh');
      localStorage.setItem(ctx.LS_SEGMENT_KEY, String(Number(s.segmentIntervalKm) || 0));
      localStorage.setItem(ctx.LS_PER_SEGMENT_KEY, s.perSegmentMode ? '1' : '0');
      localStorage.setItem(ctx.LS_STRICT_LINEAR_KEY, s.strictLinearMode !== false ? '1' : '0');

      ctx.applySettingsFromStorage();
      _syncExtraSettingsUI();

      Object.keys(ctx.waypointCustomNames).forEach(k => delete ctx.waypointCustomNames[k]);
      Object.assign(ctx.waypointCustomNames, fav.customNames || {});
      try { localStorage.setItem(ctx.LS_CUSTOM_NAMES_KEY, JSON.stringify(ctx.waypointCustomNames)); } catch (_) { }

      if (fav.weather && fav.weather.some(w => w && (w.date || w.time || Object.keys(w.weather || {}).length))) {
        window._pendingGpxDates = fav.weather;
      } else {
        delete window._pendingGpxDates;
      }

      ctx.importedTrackMode = false;
      ctx.importedIntermediatePoints = [];
      ctx.importedWaypointMeta = [];
      ctx.clearImportedTrackSession();
      if (typeof ctx.syncTrackModeUI === 'function') ctx.syncTrackModeUI();
      ctx._wcStates.clear();
      ctx._wcTiledMode = false;
      ctx._wcTiledAutoOpenedCols.clear();
      ctx.mapManager.setWeatherCardTiledMode(false);
      ctx.mapManager.closeWeatherPopup();
      ctx.mapManager.clearIntermediateMarkers();

      ctx.weatherPoints = [];
      ctx.waypointCumDistM = [];
      ctx.waypointGradColors = [];
      ctx.setCurrentRouteData([], []);
      ctx.allAlternatives = [];
      ctx.lastWaypoints = [];
      ctx.pendingNewWaypointIndex = null;

      const cb = ctx.mapManager.onWaypointChange;
      ctx.mapManager.onWaypointChange = () => { };
      try {
        ctx.mapManager.clearWaypoints();
        fav.waypoints.forEach(([lat, lng]) => ctx.mapManager.addWaypoint(lat, lng));
      } finally {
        ctx.mapManager.onWaypointChange = cb;
      }
    } finally {
      ctx.history.suppressed = false;
    }
    ctx.history.current = ctx._captureSnapshot();
    ctx.skipAutoGeocode = true;
    try { ctx.onWaypointsChanged(ctx.mapManager.waypoints); }
    finally { ctx.skipAutoGeocode = false; }
    ctx.mapManager.fitToRoute();
    ctx._updateHistoryButtons();
    updateRouteLibraryCurrent();
    ctx.showNotification(`已載入「${fav.name}」`, 'success');
  }

  function deleteFavorite(id) {
    favoriteExportRequestSeq += 1;
    const n = ctx.favorites.length;
    ctx.favorites = ctx.favorites.filter(f => f.id !== id);
    if (ctx.favorites.length !== n) {
      ctx.clearTerrainCacheEntry(`fav:${id}`);
      delete ctx.terrainViewStates[`fav:${id}`];
      const tvc = ctx.terrainViewerController;
      if (tvc.getTerrainActiveRouteKey() === `fav:${id}`) {
        tvc.setTerrainActiveRouteKey(null);
        tvc.setTerrainActiveCacheKey(null);
      }
      persistFavorites();
      renderFavoritesList();
      ctx.showNotification('已從最愛移除', 'info', 1200);
    }
  }

  function waitForFavoriteRouteReady(fav, requestId, timeoutMs = 30000) {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      let sawRoutePlanning = ctx.isProcessing || ctx.isRouteWeatherBusy();

      const check = () => {
        if (requestId !== favoriteExportRequestSeq) {
          resolve(false);
          return;
        }

        const currentMatchesFavorite = waypointsMatch(fav?.waypoints, ctx.mapManager.waypoints);
        sawRoutePlanning ||= ctx.isProcessing || ctx.isRouteWeatherBusy();

        if (currentMatchesFavorite && ctx.currentRouteCoords.length >= 2 && !ctx.isProcessing && !ctx.isRouteWeatherBusy()) {
          resolve(true);
          return;
        }

        if (
          sawRoutePlanning
          && currentMatchesFavorite
          && !ctx.isProcessing
          && !ctx.isRouteWeatherBusy()
          && !ctx.pendingUpdate
          && ctx.currentRouteCoords.length < 2
        ) {
          resolve(false);
          return;
        }

        if (Date.now() - startedAt >= timeoutMs) {
          resolve(false);
          return;
        }

        setTimeout(check, 250);
      };

      check();
    });
  }

  async function exportFavorite(fav) {
    if (!fav || !Array.isArray(fav.waypoints) || fav.waypoints.length < 2) {
      ctx.showNotification('最愛路線資料無效', 'error');
      return;
    }

    const requestId = ++favoriteExportRequestSeq;
    loadFavorite(fav);
    const ready = await waitForFavoriteRouteReady(fav, requestId);
    if (requestId !== favoriteExportRequestSeq) return;

    if (!ready) {
      ctx.showNotification('找不到合適路徑', 'warning');
      return;
    }

    ctx.openExportModal();
    const nameInput = document.getElementById('export-filename-input');
    if (nameInput && fav.name) {
      nameInput.value = fav.name;
      ctx.updateExportPlanSummary();
    }
  }

  async function open3dForFavorite(fav) {
    if (!fav || !Array.isArray(fav.waypoints) || fav.waypoints.length < 2) {
      ctx.showNotification('最愛路線資料無效', 'error');
      return;
    }

    const alreadyCurrent = waypointsMatch(fav.waypoints, ctx.mapManager.waypoints)
      && ctx.currentRouteCoords.length >= 2;

    if (!alreadyCurrent) {
      const requestId = ++favoriteExportRequestSeq;
      loadFavorite(fav);
      const ready = await waitForFavoriteRouteReady(fav, requestId);
      if (requestId !== favoriteExportRequestSeq) return;
      if (!ready) {
        ctx.showNotification('找不到合適路徑', 'warning');
        return;
      }
    }

    ctx.terrainViewerController.setTerrainActiveRouteKey(`fav:${fav.id}`);
    ctx.terrainViewerController.setTerrainCurrentRouteSnapshot(null);
    await ctx.openTerrainViewer(`fav:${fav.id}`);
  }

  function closeReplaceModal() {
    if (!favoritesReplaceModal) return;
    favoritesReplaceModal.classList.add('hidden');
  }

  function _bindFavoriteItemInteractions(container) {
    container.querySelectorAll('[data-favorite-load]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        favoriteExportRequestSeq += 1;
        const fav = ctx.favorites.find(f => f.id === btn.dataset.favoriteLoad);
        if (fav) loadFavorite(fav);
      });
    });
    container.querySelectorAll('[data-favorite-terrain]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const fav = ctx.favorites.find(f => f.id === btn.dataset.favoriteTerrain);
        if (fav) open3dForFavorite(fav);
      });
    });
    container.querySelectorAll('[data-favorite-export]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const fav = ctx.favorites.find(f => f.id === btn.dataset.favoriteExport);
        if (fav) exportFavorite(fav);
      });
    });
    container.querySelectorAll('[data-favorite-delete]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.dataset.favoriteDelete) deleteFavorite(btn.dataset.favoriteDelete);
      });
    });
    container.querySelectorAll('.favorite-item').forEach(item => {
      item.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        favoriteExportRequestSeq += 1;
        const fav = ctx.favorites.find(f => f.id === item.dataset.id);
        if (fav) loadFavorite(fav);
      });
      item.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        favoriteExportRequestSeq += 1;
        const fav = ctx.favorites.find(f => f.id === item.dataset.id);
        if (fav) loadFavorite(fav);
      });
    });
  }

  function renderFavoritesContainer(container) {
    if (!container) return;
    if (ctx.favorites.length === 0) {
      container.innerHTML = '<div class="route-library-empty">尚未加入最愛</div>';
      return;
    }
    container.innerHTML = ctx.favorites.map(f => {
      const count = Array.isArray(f.waypoints) ? f.waypoints.length : 0;
      const dateStr = new Date(f.savedAt || Date.now()).toLocaleString(getLanguage(), {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      });
      return `
        <div class="favorite-item" data-id="${ctx._escapeHtml(f.id)}" role="button" tabindex="0">
          <div class="fav-info">
            <div class="fav-name">${ctx._escapeHtml(f.name || '未命名路線')}</div>
            <div class="fav-meta">${count} 個航點 · ${_escapeHtmlDate(dateStr)}</div>
          </div>
          <div class="route-library-inline-actions">
            ${routeLibraryActionButton({ action: 'load', id: f.id, label: '載入', icon: 'load' })}
            ${routeLibraryActionButton({ action: 'terrain', id: f.id, label: '3D 地形', icon: 'terrain' })}
            ${routeLibraryActionButton({ action: 'export', id: f.id, label: '匯出', icon: 'export' })}
            ${routeLibraryActionButton({ action: 'delete', id: f.id, label: '刪除', icon: 'delete', className: 'danger' })}
          </div>
        </div>`;
    }).join('');
    _bindFavoriteItemInteractions(container);
  }

  function _escapeHtmlDate(s) {
    return ctx._escapeHtml(s);
  }

  function renderFavoritesList() {
    renderFavoritesContainer(document.getElementById('route-library-list'));
    updateRouteLibraryCurrent();
  }

  function handleAddFavorite() {
    if (ctx.mapManager.waypoints.length < 2) {
      ctx.showNotification('至少需 2 個航點才能加入最愛', 'warning');
      return;
    }
    const name = ctx.buildDefaultRouteName() || null;
    if (ctx.favorites.length >= ctx.FAVORITES_MAX) {
      openReplaceFlow(name);
      return;
    }
    ctx.favorites.unshift(captureFavorite(name));
    persistFavorites();
    renderFavoritesList();
    ctx.openRouteLibrary('saved');
    ctx.showNotification('已加到最愛', 'success');
  }

  function openReplaceFlow(pendingName) {
    if (!favoritesReplaceModal) return;
    const pending = captureFavorite(pendingName);
    const list = document.getElementById('favorites-replace-list');
    if (!list) return;
    list.innerHTML = ctx.favorites.map(f => `
      <button class="btn-secondary replace-target" data-id="${ctx._escapeHtml(f.id)}">
        <div class="replace-target-name">取代「${ctx._escapeHtml(f.name || '未命名路線')}」</div>
        <div class="replace-target-meta">${ctx._escapeHtml(new Date(f.savedAt).toLocaleString(getLanguage()))}</div>
      </button>`).join('');
    list.querySelectorAll('.replace-target').forEach(btn => btn.addEventListener('click', (e) => {
      const id = e.currentTarget.dataset.id;
      ctx.clearTerrainCacheEntry(`fav:${id}`);
      ctx.favorites = ctx.favorites.map(f => f.id === id ? pending : f);
      persistFavorites();
      renderFavoritesList();
      closeReplaceModal();
      ctx.showNotification('已取代最愛路線', 'success');
    }));
    favoritesReplaceModal.classList.remove('hidden');
  }

  document.getElementById('btn-favorite-add')?.addEventListener('click', handleAddFavorite);
  document.getElementById('btn-favorites-replace-cancel')?.addEventListener('click', closeReplaceModal);

  return {
    captureFavorite,
    closeReplaceModal,
    deleteFavorite,
    exportFavorite,
    favoriteAlreadyLoaded,
    get favoriteExportRequestSeq() { return favoriteExportRequestSeq; },
    set favoriteExportRequestSeq(v) { favoriteExportRequestSeq = v; },
    findSavedCurrentRoute,
    handleAddFavorite,
    loadFavorite,
    open3dForFavorite,
    openReplaceFlow,
    persistFavorites,
    renderFavoritesContainer,
    renderFavoritesList,
    routeDistanceForLibrary,
    routeLibraryActionButton,
    updateRouteLibraryCurrent,
    waitForFavoriteRouteReady,
    waypointsMatch,
  };
}
