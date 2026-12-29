/**
 * Mapping Elf — Main Entry
 */
import 'leaflet/dist/leaflet.css';
import './styles/tokens.css';
import './styles/main.css';

import { MapManager } from './modules/mapManager.js';
import { RouteEngine } from './modules/routeEngine.js';
import { WeatherService } from './modules/weatherService.js';
import { OfflineManager } from './modules/offlineManager.js';
import { formatDistance, formatElevation, formatCoords, copyToClipboard, showNotification as rawShowNotification, debounce, haversineDistance, cumulativeDistances, totalDistance, interpolateRouteColor, interpolateReturnColor, interpolateRouteColorRgb, interpolateReturnColorRgb, tspOptimize, projectMileage } from './modules/utils.js';
import { ACTIVITY_PROFILES, DEFAULT_PACE_PARAMS, computeCumulativeTimes, computeTripStats, computeFatigueSeries, formatDuration, formatDurationHHMM, defaultSpeed, computeCalibrationFromTracks, summarizeImportedTrackForCalibration } from './modules/paceEngine.js';
import { applyTranslations, getLanguage, initI18n, LANGUAGES, setLanguage, t, translatePhrase, translateWeatherText, tWmo } from './modules/i18n.js';
import { RESET_STATE_KEYS } from './modules/stateKeys.js';
import { estimateMapPackTiles } from './modules/tileEstimator.js';
import { buildWeatherPointsFromState } from './modules/weatherPointBuilder.js';
import { platform } from './platform/index.js';
import { computeCatchment } from './modules/catchmentEngine.js';
import { fetchHydroData, computeHydroIndicators, computeGeometryRows } from './modules/catchmentHydro.js';
import { countShapeCorners, detectRouteSpurs, needsDistanceCalibration, nextCalibratedTarget, planRefinementTs, planSpurRetraction, ringRouteDeviation, rotationCandidates, routeOverlapRatio, selectStartFractionCandidates, selectWaypointTs, shapeSimilarity, strokeToLatLngRing, suggestWaypointCount, totalSpurLengthM, waypointsFromTs, isExcessiveLegDetour } from './modules/shapeRoutePlanner.js';
import { shapeSolverClient } from './modules/shapeSolverClient.js';
import { getShapePresetPoints } from './modules/shapePresets.js';
import { createDrawingBoardController } from './app/drawingBoardController.js';
import { createWeatherCardController } from './app/weatherCardController.js';
import { createTerrainViewerController } from './app/terrainViewerController.js';
import { createStarToolController } from './app/starToolController.js';
import { createMapPackController } from './app/mapPackController.js';
import { createCatchmentTableController } from './app/catchmentTableController.js';
import { createKeywordSearchController } from './app/keywordSearchController.js';
// 魔法陣 (star tool) — logic ported 1:1 from the mapping_star project.
import { categoryById } from './modules/star/categories.js';
import { fetchPoisDetailed } from './modules/star/overpass.js';
import { searchPlaces } from './modules/star/placeSearch.js';
import { solveStarFromPoisSteps } from './modules/star/solver.js';
import { maxAngleToleranceForMode, starLineSequencesForMode, starModeLabel } from './modules/star/starPatterns.js';
import { MAGIC_DRAW_SHAPE_OPTIONS, getMagicDrawVariantOption, MAGIC_DRAW_VARIANT_OPTIONS } from './modules/star/magicDraw.js';
import { MAGIC_SPEED_OPTIONS, ZODIAC_CONSTELLATIONS, getMagicAnimationOptions } from './modules/star/magicCircle.js';
import { getCategoryGroups, loadStarSettings, loadStarToolState, normalizeStarSettings, saveStarSettings, saveStarToolState } from './modules/star/starSettings.js';
import { makeRadiusBounds, makeStarBounds, renderMagicCircle, renderSearchContext } from './modules/star/starLayers.js';

function showNotification(message, type = 'info', duration = 3500) {
  rawShowNotification(translatePhrase(message), type, duration);
}

function installNativeExternalLinkHandler() {
  if (!platform.isNative || typeof document === 'undefined') return;

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const anchor = target?.closest?.('a[href]');
    if (!anchor) return;

    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;

    let url;
    try {
      url = new URL(anchor.href, window.location.href);
    } catch {
      return;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    event.preventDefault();
    platform.openExternalUrl(url.href);
  }, true);
}

installNativeExternalLinkHandler();

function getLocationPermissionHelpMessage() {
  const capacitor = window.Capacitor;
  const platformName = capacitor?.getPlatform?.() || 'web';
  const isNativeApp = !!capacitor?.isNativePlatform?.();

  if (isNativeApp && platformName === 'android') {
    return [
      '無法取得 GPS 位置，請開啟定位權限：',
      '',
      '1. 長按 Mapping Elf 圖示，點選「應用程式資訊」。',
      '2. 進入「權限」或「應用程式權限」。',
      '3. 點選「位置」，選擇「允許」。',
      '4. 回到 Mapping Elf 後再按一次定位按鈕。',
      '',
      '若仍無法定位，請確認手機的系統「定位」總開關已開啟。',
    ].join('\n');
  }

  if (isNativeApp && platformName === 'ios') {
    return [
      '無法取得 GPS 位置，請開啟定位權限：',
      '',
      '1. 開啟 iPhone/iPad「設定」。',
      '2. 往下找到「Mapping Elf」。',
      '3. 點選「位置」。',
      '4. 選擇「使用 App 期間」。',
      '5. 回到 Mapping Elf 後再按一次定位按鈕。',
      '',
      '若仍無法定位，請確認「設定 > 隱私權與安全性 > 定位服務」已開啟。',
    ].join('\n');
  }

  if (/Android/i.test(platform.getUserAgent())) {
    return [
      '無法取得 GPS 位置，請開啟瀏覽器定位權限：',
      '',
      '1. 點選網址列旁的鎖頭或網站設定圖示。',
      '2. 進入「權限」或「網站設定」。',
      '3. 將「位置」改成「允許」。',
      '4. 重新整理頁面後再按一次定位按鈕。',
      '',
      '若仍無法定位，請確認手機的系統「定位」總開關已開啟。',
    ].join('\n');
  }

  if (/iPhone|iPad|iPod/i.test(platform.getUserAgent())) {
    return [
      '無法取得 GPS 位置，請開啟瀏覽器定位權限：',
      '',
      '1. 開啟 iPhone/iPad「設定」。',
      '2. 找到目前使用的瀏覽器，例如 Safari 或 Chrome。',
      '3. 確認「位置」允許使用。',
      '4. 回到瀏覽器，重新整理頁面後再按一次定位按鈕。',
      '',
      '若仍無法定位，請確認「設定 > 隱私權與安全性 > 定位服務」已開啟。',
    ].join('\n');
  }

  return [
    '無法取得 GPS 位置，請開啟瀏覽器定位權限：',
    '',
    '1. 點選網址列旁的網站設定或鎖頭圖示。',
    '2. 將「位置」改成「允許」。',
    '3. 重新整理頁面後再按一次定位按鈕。',
  ].join('\n');
}

function showLocationPermissionHelp() {
  window.alert(getLocationPermissionHelpMessage());
}

const IMPORTED_TRACK_EDIT_NOTICE = '匯入的軌跡無法編輯，需要規劃路線請點擊「重新規劃」。';
let importedTrackEditNoticeAt = 0;
const NATIVE_IMPORT_URL_SCHEMES = new Set(['content:', 'file:']);
const handledNativeImportUrls = new Set();
let nativeFileOpenHandlersInstalled = false;

function showImportedTrackEditNotice(duration = 3200) {
  const now = Date.now();
  if (now - importedTrackEditNoticeAt < 1200) return;
  importedTrackEditNoticeAt = now;
  showNotification(IMPORTED_TRACK_EDIT_NOTICE, 'warning', duration);
}

// Undo/redo are intentionally absent: their enabled/blocked state is owned solely
// by _updateHistoryButtons so a data load ('edit' scope) can keep them live while a
// full route lock keeps them disabled. #waypoint-list button is scoped with
// :not(.wp-remove-live) so the delete-last button stays clickable during a load.
const ROUTE_WEATHER_BUSY_BLOCK_SELECTOR = [
  '#btn-clear-route',
  '#btn-replan-route',
  '#btn-reverse-replan-route',
  '.search-result-add',
].join(',');

// #btn-fit-route and #btn-my-location are deliberately NOT here: they only move
// the map view and depend on nothing a route plan or data load is writing, so
// they stay live while a progress readout is up. Only the controls that would
// race the running task for the same data are locked.
const ROUTE_WEATHER_BUSY_DISABLE_SELECTOR = [
  '#btn-clear-route',
  '#btn-replan-route',
  '#btn-reverse-replan-route',
  '#btn-import-gpx',
  '#waypoint-list button:not(.wp-remove-live)',
  '#weather-table-container button',
  '#weather-table-container input',
  '#weather-table-container select',
  '.search-result-add',
].join(',');

const WEATHER_CARD_BUSY_DISABLE_SELECTOR = [
  '.weather-card button',
  '.weather-card input',
  '.weather-card select',
].join(',');

// During a data load ('edit' scope) cards stay fully interactive (open/close/
// resize/navigate) EXCEPT their date/time editors — changing the time is an edit,
// only allowed once the load is stopped.
const WEATHER_CARD_EDIT_DISABLE_SELECTOR = [
  '.weather-card .wc-date-input',
  '.weather-card .wc-time-select',
  '.weather-card .wc-time-adj-btn',
  '.weather-card .wc-now-btn',
].join(',');

// Trigger buttons for long-running computations that display a progress bar.
// Disabled whenever ANY exclusive long-running computation is active so two
// progress-bar computations cannot run simultaneously.
const LONG_COMPUTE_BUSY_DISABLE_SELECTOR = [
  '#btn-weather-quick-fetch',
  '[data-action="fetch"]',
  '#btn-catchment-quick-fetch',
  '[data-action="fetch-catchment"]',
  '#btn-shape-generate',
  '#btn-shape-iterate',
  '#btn-star-solve',
  '#btn-export-confirm',
  '#btn-mappack-import-confirm',
  '#btn-import-gpx',
  '#tv-export-stl',
  '#tv-export-3mf',
].join(',');

let routeWeatherBusyTasks = new Map();
// Active, pausable data loads (weather + catchment). The progress bar's 停止/繼續
// toggle acts on all of them; each run exposes { paused, _resume, busyTask }.
const pausableLoadRuns = new Set();
let deferredBusySettings = new Map();
let busyInteractionNoticeAt = 0;
let deferredSettingsNoticeAt = 0;
let weatherCardBusyNoticeAt = 0;
let weatherNotLoadedNoticeAt = 0;
let busyTaskSeq = 0;
let terrainBuildActive = false;
let longComputeBusyNoticeAt = 0;
let catchmentBusyTask = null;
let catchmentBusyRun = null;

function setTerrainBuildActive(active) {
  const next = !!active;
  if (terrainBuildActive === next) return;
  terrainBuildActive = next;
  updateRouteWeatherBusyOverlay();
}

function hasActiveLongComputeTask() {
  return terrainBuildActive
    || Array.from(routeWeatherBusyTasks.values()).some((task) => task.exclusive !== false);
}

function showLongComputeBusyNotice(duration = 2200) {
  const now = Date.now();
  if (now - longComputeBusyNoticeAt < 900) return;
  longComputeBusyNoticeAt = now;
  showNotification('已有其他計算進行中，請等待完成或取消後再試', 'warning', duration);
}

function hasRouteWeatherBusyTasks() {
  return routeWeatherBusyTasks.size > 0;
}

// lockScope: 'route' locks route editing + weather cards; 'edit' locks route
// editing + card date/time (but leaves cards open/close/resize free) — used by the
// weather/catchment data loads; 'weather-card' locks only weather cards; 'none' is
// display-only (progress readout, no locking — e.g. a paused load).
function isRouteWeatherBusy() {
  return Array.from(routeWeatherBusyTasks.values()).some(task => task.lockScope !== 'weather-card' && task.lockScope !== 'none');
}

function isWeatherCardInteractionLocked() {
  // 'edit' scope deliberately does NOT lock card open/close/resize.
  return Array.from(routeWeatherBusyTasks.values()).some(task => task.lockScope !== 'none' && task.lockScope !== 'edit');
}

// True while the ONLY thing holding the lock is a running data load (weather/
// catchment, lockScope 'edit') — the route geometry is settled, so a limited set of
// edits is allowed mid-load: append a waypoint (map-click), delete the LAST one,
// undo, redo. Each cancels the load and re-plans, which is the intended flow. A
// 'route'-scope task (route (re)planning) or an imported track keeps EVERYTHING
// locked (returns false). Paused loads flip to 'none' and unlock fully on their own.
function isDataLoadEditMode() {
  if (importedTrackMode) return false;
  const tasks = Array.from(routeWeatherBusyTasks.values());
  if (tasks.some(task => task.lockScope !== 'edit' && task.lockScope !== 'none' && task.lockScope !== 'weather-card')) return false;
  return tasks.some(task => task.lockScope === 'edit');
}

// True while everything holding the lock is work the NEXT waypoint supersedes
// anyway: a running route plan (which flags itself allowAppend) or a data load.
// Appending by map-click stays live then — the moment the waypoint lands the
// plan's snapshot goes stale and its requests are aborted, so refusing the click
// only makes the user wait out a result already being discarded. That is what
// made continuous placement feel blocked: every plan froze the map for its whole
// duration. Drag, insert and reorder stay refused (they rewrite geometry that is
// mid-computation), and so does anything else holding a 'route' lock — a GPX
// import or map-pack restore is applying waypoints of its own.
function isAppendableRouteLock() {
  if (importedTrackMode) return false;
  const locking = Array.from(routeWeatherBusyTasks.values())
    .filter(task => task.lockScope !== 'none' && task.lockScope !== 'weather-card');
  return locking.length > 0
    && locking.every(task => task.allowAppend === true || task.lockScope === 'edit');
}

function showRouteWeatherBusyNotice(duration = 2200) {
  const now = Date.now();
  if (now - busyInteractionNoticeAt < 900) return;
  busyInteractionNoticeAt = now;
  showNotification('路線或天氣資料處理中，暫時鎖定編輯操作', 'warning', duration);
}

function showDeferredSettingNotice() {
  const now = Date.now();
  if (now - deferredSettingsNoticeAt < 1400) return;
  deferredSettingsNoticeAt = now;
  showNotification('目前正在處理路線/天氣，參數會在完成後套用', 'info', 2200);
}

function showWeatherCardBusyNotice(duration = 2200) {
  const now = Date.now();
  if (now - weatherCardBusyNoticeAt < 900) return;
  weatherCardBusyNoticeAt = now;
  showNotification('天氣資訊載入中，天氣卡暫時不可操作。', 'warning', duration);
}

function showWeatherNotLoadedNotice(duration = 2400) {
  const now = Date.now();
  if (now - weatherNotLoadedNoticeAt < 900) return;
  weatherNotLoadedNoticeAt = now;
  showNotification('尚未載入天氣資訊，取得完成後才能展開天氣卡。', 'warning', duration);
}

function syncBusyDisabledControls(selector, disabled, className) {
  document.querySelectorAll(selector).forEach((el) => {
    if (disabled) {
      if (!el.dataset.busyWasDisabled) el.dataset.busyWasDisabled = el.disabled ? '1' : '0';
      el.disabled = true;
      el.classList.add(className);
    } else if (el.dataset.busyWasDisabled !== undefined) {
      el.disabled = el.dataset.busyWasDisabled === '1';
      delete el.dataset.busyWasDisabled;
      el.classList.remove(className);
    }
  });
}

function updateRouteWeatherBusyOverlay() {
  const busy = hasRouteWeatherBusyTasks();
  const routeLocked = isRouteWeatherBusy();
  const weatherCardLocked = isWeatherCardInteractionLocked();
  const dataLoadEdit = isDataLoadEditMode();
  const wasRouteLocked = document.body.classList.contains('route-weather-busy');
  const wasDataLoadEdit = document.body.classList.contains('data-load-edit');
  document.body.classList.toggle('route-weather-busy', routeLocked);
  document.body.classList.toggle('weather-card-busy', weatherCardLocked);
  document.body.classList.toggle('route-weather-progress-busy', busy);
  document.body.classList.toggle('data-load-edit', dataLoadEdit);

  const overlay = document.getElementById('route-weather-busy-overlay');
  const titleEl = document.getElementById('route-weather-busy-title');
  const detailEl = document.getElementById('route-weather-busy-detail');
  const progressEl = document.getElementById('route-weather-busy-progress');
  const fillEl = document.getElementById('route-weather-busy-fill');
  const countEl = document.getElementById('route-weather-busy-count');
  // Scope to the card: the hidden brand-reserve block also contains a .loading-bar.
  const barEl = overlay?.querySelector('.loading-content .loading-bar');
  const brandEl = document.getElementById('route-weather-busy-brand');
  const brandTextEl = brandEl?.querySelector('.route-busy-brand-text');
  if (brandTextEl && !brandTextEl.dataset.defaultText) {
    brandTextEl.dataset.defaultText = brandTextEl.textContent || '';
  }

  if (overlay) overlay.classList.toggle('hidden', !busy);
  if (busy) {
    const task = Array.from(routeWeatherBusyTasks.values()).at(-1);
    const showCenterBrand = !!task?.centerBrand;
    const progress = Number.isFinite(task?.progress) ? Math.max(0, Math.min(100, task.progress)) : null;
    if (overlay) overlay.classList.toggle('has-center-brand', showCenterBrand);
    if (brandEl) {
      brandEl.classList.toggle('hidden', !showCenterBrand);
      brandEl.setAttribute('aria-hidden', showCenterBrand ? 'false' : 'true');
    }
    if (brandTextEl) {
      brandTextEl.textContent = translatePhrase(showCenterBrand
        ? (task?.title || brandTextEl.dataset.defaultText || brandTextEl.textContent)
        : (brandTextEl.dataset.defaultText || brandTextEl.textContent));
    }
    // Translate HERE, not at the call sites: some pass raw zh-TW, some pass
    // translatePhrase(...) output already. translatePhrase passes an unknown
    // string through untouched, so a pre-translated title survives and a raw one
    // finally gets localised — one rule for every progress readout.
    if (titleEl) titleEl.textContent = translatePhrase(task?.title || '處理中');
    if (detailEl) detailEl.textContent = translatePhrase(task?.detail || '請稍候...');
    if (countEl) {
      // The pill shows the newest task; surface how many more run behind it.
      // Independent tasks ('none' scope) routinely overlap, so the badge names
      // them on hover/long-press instead of leaving the user guessing at "+2".
      const all = Array.from(routeWeatherBusyTasks.values());
      const extra = all.length - 1;
      countEl.classList.toggle('hidden', extra < 1);
      if (extra >= 1) {
        countEl.textContent = `+${extra}`;
        countEl.title = all.map((t) => translatePhrase(t.title || '處理中')).join('\n');
      }
    }
    if (progressEl) progressEl.textContent = progress == null ? translatePhrase('處理中') : `${Math.round(progress)}%`;
    if (fillEl) {
      fillEl.classList.toggle('is-determinate', progress != null);
      fillEl.style.setProperty('--busy-progress', `${progress ?? 0}%`);
    }
    if (barEl) {
      barEl.setAttribute('aria-busy', 'true');
      barEl.setAttribute('aria-valuenow', String(Math.round(progress ?? 0)));
    }
  } else if (fillEl) {
    if (overlay) overlay.classList.remove('has-center-brand');
    if (brandEl) {
      brandEl.classList.add('hidden');
      brandEl.setAttribute('aria-hidden', 'true');
    }
    fillEl.classList.remove('is-determinate');
    fillEl.style.removeProperty('--busy-progress');
  }

  // 停止/繼續 toggle — only while a pausable data load (weather/catchment) runs.
  // Label + spinner flip with the paused state.
  const toggleBtn = document.getElementById('route-weather-busy-toggle');
  const pausedBadge = document.getElementById('route-weather-busy-paused');
  const cancelBtn = document.getElementById('route-weather-busy-cancel');
  const pausable = busy && hasPausableLoad();
  const paused = pausable && anyLoadPaused();
  if (overlay) overlay.classList.toggle('is-paused', paused);
  if (toggleBtn) {
    toggleBtn.classList.toggle('hidden', !pausable);
    if (pausable) {
      toggleBtn.textContent = translatePhrase(paused ? '繼續' : '停止');
      toggleBtn.setAttribute('aria-pressed', String(paused));
    }
  }
  if (pausedBadge) pausedBadge.classList.toggle('hidden', !paused);
  // X-cancel appears in the spinner's centre only while paused — cancelling
  // outright is otherwise one accidental click away from a long weather/集水區 load.
  if (cancelBtn) cancelBtn.classList.toggle('hidden', !paused);

  syncBusyDisabledControls(ROUTE_WEATHER_BUSY_DISABLE_SELECTOR, routeLocked, 'route-edit-control');
  syncBusyDisabledControls(WEATHER_CARD_BUSY_DISABLE_SELECTOR, weatherCardLocked, 'weather-edit-control');
  // Card date/time editors: locked while a load holds the 'edit' lock (routeLocked),
  // even though the card itself stays open/close/resize-able.
  syncBusyDisabledControls(WEATHER_CARD_EDIT_DISABLE_SELECTOR, routeLocked, 'wc-time-edit-control');
  const longComputeLocked = hasActiveLongComputeTask();
  document.body.classList.toggle('long-compute-busy', longComputeLocked);
  syncBusyDisabledControls(LONG_COMPUTE_BUSY_DISABLE_SELECTOR, longComputeLocked, 'long-compute-control');
  // Re-evaluate the 3D button: it must stay locked while any route/weather task
  // runs and re-enable as soon as they all finish.
  if (typeof update3dButtonBadge === 'function') update3dButtonBadge();

  if (typeof mapManager !== 'undefined' && mapManager) {
    mapManager.setFrozen(!!importedTrackMode || routeLocked);
    // Map-click append stays live while a data load holds the (relaxed) lock, and
    // while a route plan runs — the new waypoint just supersedes it.
    mapManager.allowAppendWhileFrozen = dataLoadEdit || isAppendableRouteLock();
  }
  // Undo/redo live/disabled state is owned here (they were removed from the blunt
  // disable selector): recompute on every busy transition, not just when going idle.
  if (typeof _updateHistoryButtons === 'function') _updateHistoryButtons();
  // Entering/leaving data-load-edit re-renders the waypoint list so the delete-last
  // affordance appears (or disappears) without waiting for the next waypoint change.
  if (wasDataLoadEdit !== dataLoadEdit && typeof updateWaypointList === 'function' && typeof mapManager !== 'undefined' && mapManager) {
    updateWaypointList(mapManager.waypoints);
  }
  if (!busy && typeof syncTrackModeUI === 'function') {
    syncTrackModeUI();
    if (wasRouteLocked && !routeLocked && typeof updateWaypointList === 'function' && typeof mapManager !== 'undefined' && mapManager) {
      updateWaypointList(mapManager.waypoints);
    }
  }
}

function beginRouteWeatherBusyTask({ title = '處理中', detail = '請稍候...', progress = null, lockScope = 'route', centerBrand = false, allowAppend = false, exclusive = true } = {}) {
  const id = `busy_${++busyTaskSeq}`;
  routeWeatherBusyTasks.set(id, { title, detail, progress, lockScope, centerBrand, allowAppend, exclusive });
  updateRouteWeatherBusyOverlay();
  let ended = false;
  return {
    set(update = {}) {
      if (ended || !routeWeatherBusyTasks.has(id)) return;
      routeWeatherBusyTasks.set(id, { ...routeWeatherBusyTasks.get(id), ...update });
      updateRouteWeatherBusyOverlay();
    },
    end() {
      if (ended) return;
      ended = true;
      routeWeatherBusyTasks.delete(id);
      updateRouteWeatherBusyOverlay();
      if (!isRouteWeatherBusy()) flushDeferredBusySettings();
    },
  };
}

function runOrDeferBusySetting(key, applyFn) {
  if (!isRouteWeatherBusy()) {
    applyFn();
    return;
  }
  deferredBusySettings.set(key, applyFn);
  showDeferredSettingNotice();
}

function flushDeferredBusySettings() {
  if (deferredBusySettings.size === 0) return;
  const pending = Array.from(deferredBusySettings.values());
  deferredBusySettings.clear();
  showNotification('正在套用等待中的參數設定...', 'info', 1400);
  pending.forEach((applyFn) => applyFn());
}

// --- Load pause/resume (progress-bar 停止/繼續 toggle) -------------------------
// A pausable load (weather/catchment) registers its run; its loop parks on
// waitIfLoadPaused() while paused. Pausing flips the load's busy task to
// display-only ('none') so date/time, track-load and waypoint edits unlock;
// resuming restores its 'edit' lock and wakes the parked loop.
function anyLoadPaused() {
  return Array.from(pausableLoadRuns).some((r) => r.paused);
}
function hasPausableLoad() {
  return pausableLoadRuns.size > 0;
}
// Register a run AND repaint. Every caller creates its busy task first, and
// beginRouteWeatherBusyTask paints the overlay on the spot — before the run
// exists — so the 停止/繼續 toggle would come up hidden. Batch loads hid the bug by
// repainting on their first per-item busyTask.set(); a load whose first item
// hangs (or that has no progress ticks at all, like the per-card 集水區 compute)
// left the user with a progress bar they could neither pause nor cancel.
function registerPausableLoad(run) {
  pausableLoadRuns.add(run);
  updateRouteWeatherBusyOverlay();
}
function waitIfLoadPaused(run) {
  if (!run || !run.paused) return Promise.resolve();
  return new Promise((resolve) => { run._resume = resolve; });
}
function pauseAllLoads() {
  let changed = false;
  pausableLoadRuns.forEach((run) => {
    if (!run.paused && !run.cancelled) {
      run.paused = true;
      run.busyTask?.set({ lockScope: 'none' });   // unlock editing while stopped
      changed = true;
    }
  });
  if (changed) updateRouteWeatherBusyOverlay();
}
function resumeAllLoads() {
  pausableLoadRuns.forEach((run) => {
    if (run.paused) {
      run.paused = false;
      run.busyTask?.set({ lockScope: run.lockScope || 'edit' });   // re-lock editing
      const cb = run._resume; run._resume = null; cb?.();
    }
  });
  updateRouteWeatherBusyOverlay();
}
function toggleLoadPause() {
  if (anyLoadPaused()) resumeAllLoads(); else pauseAllLoads();
}
// Wake a parked loop so a cancel (route replan) can unwind it cleanly.
function unparkLoadRun(run) {
  if (!run) return;
  // Clearing `paused` matters: a woken-but-still-paused run keeps the overlay in
  // its 已暫停 state and re-parks at the loop's next waitIfLoadPaused().
  run.paused = false;
  if (run._resume) { const cb = run._resume; run._resume = null; cb?.(); }
}
// X-cancel button (spinner centre, paused-only): stop whichever pausable load is
// running for good, instead of just resuming it later. Each cancel*ForRouteReplan
// helper already no-ops when its own load isn't the active one.
// Each run is torn down HERE (cancel flag → abort → unpark → drop → end its busy
// task) rather than trusting its loop to notice. A load whose owner has no cancel
// hook — the per-card 集水區 compute — would otherwise stay parked on 停止 forever:
// its busy task never leaves routeWeatherBusyTasks, so the progress bar stays
// pinned open and every later 更新天氣 / 取得集水區 runs underneath a bar that never
// closes. end() and the pausableLoadRuns delete are both idempotent, so a loop
// that does unwind on its own still runs its finally harmlessly.
function cancelActivePausableLoads() {
  const runs = Array.from(pausableLoadRuns);
  if (!runs.length) return;
  cancelWeatherFetchForRouteReplan();
  cancelCatchmentFetchForRouteReplan();
  cancelTerrain3DCatchments();
  cancelCardCatchmentComputes();
  if (catchmentBusyRun) cancelCatchment();
  cancelShapeGenerate();
  cancelStarSolve();
  runs.forEach((run) => {
    run.cancelled = true;
    run.controller?.abort();
    unparkLoadRun(run);
    pausableLoadRuns.delete(run);
    run.busyTask?.end();
  });
  updateRouteWeatherBusyOverlay();
  showNotification('已取消載入', 'info', 1500);
}

function installRouteWeatherBusyGuard() {
  const toggleBtn = document.getElementById('route-weather-busy-toggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleLoadPause();
    });
  }
  const cancelBtn = document.getElementById('route-weather-busy-cancel');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelActivePausableLoads();
    });
  }
  const blockPointerEvent = (e) => {
    const target = e.target;
    const isWeatherBadgeClick = e.type === 'click' && target?.closest?.('.wp-weather-badge');
    if (isWeatherCardInteractionLocked() && (target?.closest?.('.weather-card') || isWeatherBadgeClick)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      showWeatherCardBusyNotice();
      return;
    }
    if (isRouteWeatherBusy() && target?.closest?.(ROUTE_WEATHER_BUSY_BLOCK_SELECTOR)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      showRouteWeatherBusyNotice();
    }
  };
  ['click', 'dblclick', 'mousedown', 'touchstart', 'contextmenu', 'dragstart'].forEach((type) => {
    document.addEventListener(type, blockPointerEvent, true);
  });
  document.addEventListener('keydown', (e) => {
    const target = e.target;
    if (isWeatherCardInteractionLocked() && target?.closest?.('.weather-card')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      showWeatherCardBusyNotice();
      return;
    }
    if (!isRouteWeatherBusy()) return;
    const tag = target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
    const isUndoRedoKey = (e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase());
    // Undo/redo stay live while a data load holds the relaxed lock.
    if (isUndoRedoKey && isDataLoadEditMode()) return;
    const editKey = e.key === 'Delete' || e.key === 'Backspace' || isUndoRedoKey;
    if (!editKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    showRouteWeatherBusyNotice();
  }, true);
}

installRouteWeatherBusyGuard();

// Hover explanation for info-card / catchment-table items. A single translucent
// bubble follows whichever `[data-tip]` element the pointer is over; the tip text
// is the Chinese label's description (WC_INFO_TIPS), translated at show-time. Pure
// progressive enhancement — no-op on touch/no-hover devices.
let _wcTipBubble = null;
function getInfoTipBubble() {
  if (_wcTipBubble) return _wcTipBubble;
  const el = document.createElement('div');
  el.className = 'wc-tip-bubble';
  el.setAttribute('role', 'tooltip');
  el.setAttribute('data-i18n-skip', '');   // text is pre-translated; keep the observer off it
  document.body.appendChild(el);
  _wcTipBubble = el;
  return el;
}
function hideInfoTip() {
  if (_wcTipBubble) _wcTipBubble.classList.remove('visible');
  _infoTipCurrent = null;
}
function showInfoTipFor(el) {
  const label = el?.dataset?.tip;
  const desc = label && WC_INFO_TIPS[label];
  if (!desc) { hideInfoTip(); return; }
  const bubble = getInfoTipBubble();
  bubble.textContent = translatePhrase(desc);
  bubble.classList.add('visible');
  const r = el.getBoundingClientRect();
  const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
  const margin = 8;
  let left = r.left + r.width / 2 - bw / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - bw - margin));
  let top = r.top - bh - margin;                  // prefer above the item
  bubble.classList.toggle('below', top < margin);
  if (top < margin) top = r.bottom + margin;      // …flip below when clipped at the top
  bubble.style.left = `${Math.round(left)}px`;
  bubble.style.top = `${Math.round(top)}px`;
}
let _infoTipCurrent = null;
function installInfoTipController() {
  if (!window.matchMedia?.('(hover: hover)').matches) return;  // skip touch-only devices
  document.addEventListener('mouseover', (e) => {
    const el = e.target?.closest?.('[data-tip]');
    if (el === _infoTipCurrent) return;
    _infoTipCurrent = el;
    if (el) showInfoTipFor(el); else hideInfoTip();
  });
  document.addEventListener('mouseout', (e) => {
    // Hide only when the pointer truly leaves the current tip target.
    if (_infoTipCurrent && !e.relatedTarget?.closest?.('[data-tip]')) hideInfoTip();
  });
  // A moved/closed card must not leave a stale bubble hanging over the map.
  window.addEventListener('scroll', hideInfoTip, true);
  document.addEventListener('mousedown', hideInfoTip, true);
}
installInfoTipController();

let routeExportersPromise = null;
async function ensureRouteExporters() {
  routeExportersPromise ||= Promise.all([
    import('./modules/gpxExporter.js'),
    import('./modules/kmlExporter.js'),
  ]).then(([gpxModule, kmlModule]) => ({
    GpxExporter: gpxModule.GpxExporter,
    KmlExporter: kmlModule.KmlExporter,
  }));
  return routeExportersPromise;
}

let mapPackModulesPromise = null;
async function ensureMapPackModules() {
  mapPackModulesPromise ||= Promise.all([
    import('./modules/mapPackExporter.js'),
    import('./modules/mapPackImporter.js'),
  ]).then(([exporterModule, importerModule]) => ({
    MapPackExporter: exporterModule.MapPackExporter,
    MapPackImporter: importerModule.MapPackImporter,
  }));
  return mapPackModulesPromise;
}

let offlineTileIndexModulePromise = null;
async function ensureOfflineTileIndexModule() {
  offlineTileIndexModulePromise ||= import('./modules/offlineTileIndex.js');
  return offlineTileIndexModulePromise;
}

class LazyElevationProfile {
  constructor(canvasId, emptyStateId, onHover, onMarkerClick) {
    this.args = [canvasId, emptyStateId, onHover, onMarkerClick];
    this.instance = null;
    this.loadPromise = null;
    this.isCollapsed = false;
  }

  async load() {
    if (!this.loadPromise) {
      this.loadPromise = import('./modules/elevationProfile.js').then(({ ElevationProfile }) => {
        this.instance = new ElevationProfile(...this.args);
        this.instance.isCollapsed = this.isCollapsed;
        return this.instance;
      });
    }
    return this.loadPromise;
  }

  get chart() { return this.instance?.chart || null; }
  get elevations() { return this.instance?.elevations || []; }
  get distances() { return this.instance?.distances || []; }
  get points() { return this.instance?.points || []; }
  get turnaroundFrac() { return this.instance?.turnaroundFrac ?? null; }

  async update(...args) {
    const result = await (await this.load()).update(...args);
    bumpElevationVersion();
    return result;
  }

  async updateWithData(...args) {
    const result = await (await this.load()).updateWithData(...args);
    bumpElevationVersion();
    return result;
  }

  clear() {
    if (this.instance) this.instance.clear();
    bumpElevationVersion();
  }

  toggleCollapse() {
    this.isCollapsed = !this.isCollapsed;
    if (this.instance) this.instance.toggleCollapse();
  }

  showCrosshairAtIndex(idx) {
    this.instance?.showCrosshairAtIndex(idx);
  }

  centerHorizontallyAtIndex(idx) {
    this.instance?.centerHorizontallyAtIndex(idx);
  }

  hideCrosshair() {
    this.instance?.hideCrosshair();
  }

  setWaypointMarkers(markers) {
    this.instance?.setWaypointMarkers(markers);
  }

  refreshTheme() {
    this.instance?.refreshTheme?.();
  }

  _calcStats() {
    return this.instance?._calcStats() || {
      ascent: 0,
      descent: 0,
      maxElev: 0,
      minElev: 0,
      startElev: 0,
      endElev: 0,
      turnaroundElev: null,
    };
  }

  _interpolateElevAtCumM(cumM) {
    return this.instance?._interpolateElevAtCumM(cumM) || 0;
  }
}

// Fix Leaflet default icon paths
import L from 'leaflet';
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// =========== App State ===========
let currentRouteCoords = [];
let currentElevations = [];
let currentRouteSpeedSegments = null;
let allAlternatives = []; // All route alternatives
let selectedAltIndex = 0;
let isProcessing = false;
let pendingUpdate = false;
// When a file with a recorded track is imported, this flag suppresses routing so
// the track is displayed as-is until the user clears the route or imports again.
let importedTrackMode = false;
// Intermediate points (non-waypoint, tagged with `*_` prefix on export) restored
// from an imported file. Used only while importedTrackMode is active; cleared on
// re-plan / clear-route so the auto-computed markers take over.
let importedIntermediatePoints = [];
// Per-waypoint metadata (fileOrder, ele, cumDistM) carried from the imported
// file for use by buildWeatherPoints across every render in importedTrackMode.
// Distinct from window._pendingGpxDates, which is consumed once and cleared
// after the first renderWeatherPanel applies date/time/weather to cells.
let importedWaypointMeta = [];
let lastWaypoints = [];
let pendingNewWaypointIndex = null;
let isInitialLoad = false;
let refreshKeywordSearchResults = null;
let lastGpsLatLng = null;

const LS_SEGMENT_KEY = 'mappingElf_segmentKm';
const LS_ROUNDTRIP_KEY = 'mappingElf_roundTrip';
const LS_OLOOP_KEY = 'mappingElf_oLoop';
const LS_WAYPOINTS_KEY = 'mappingElf_waypoints';
const LS_WAYPOINT_IDS_KEY = 'mappingElf_waypointIds';
const LS_ROUTE_MODE_KEY = 'mappingElf_routeMode';
const LS_MAP_LAYER_KEY = 'mappingElf_mapLayer';
const LS_MAP_VIEW_KEY = 'mappingElf_mapView';
const LS_WEATHER_CACHE_KEY = 'mappingElf_weatherCache';
const LS_WEATHER_CACHE_ENABLED_KEY = 'mappingElf_weatherCacheEnabled';
const LS_WEATHER_CACHE_DISTANCE_M_KEY = 'mappingElf_weatherCacheDistanceM';
const LS_WEATHER_CACHE_ELEVATION_M_KEY = 'mappingElf_weatherCacheElevationM';
const LS_WEATHER_CACHE_MAX_AGE_DAYS_KEY = 'mappingElf_weatherCacheMaxAgeDays';
const LS_SPEED_MODE_KEY = 'mappingElf_speedMode';
const LS_SPEED_ACTIVITY_KEY = 'mappingElf_speedActivity';
const LS_PACE_PARAMS_KEY = 'mappingElf_paceParams';
const LS_PACE_CALIBRATION_KEY = 'mappingElf_paceCalibration';
const LS_PER_SEGMENT_KEY = 'mappingElf_perSegment';
const LS_STRICT_LINEAR_KEY = 'mappingElf_strictLinear';
const LS_IMPORT_AUTO_SORT_KEY = 'mappingElf_importAutoSort';
const LS_IMPORT_AUTO_NAME_KEY = 'mappingElf_importAutoName';
const LS_IMPORTED_TRACK_KEY = 'mappingElf_importedTrack';
const LS_COLLECTIVE_MARKED_KEY = 'mappingElf_collectiveMarked';
const LS_COLLECTIVE_INTERMEDIATE_KEY = 'mappingElf_collectiveIntermediate';
const LS_COLLECTIVE_ALL_KEY = 'mappingElf_collectiveAll';
const LS_WAYPOINT_CENTERING_KEY = 'mappingElf_waypointCentering';
const LS_PACE_UNIT_KEY = 'mappingElf_paceUnit';
const LS_WINDY_LAYER_KEY = 'mappingElf_windyLayer';
const LS_WINDY_MODEL_KEY = 'mappingElf_windyModel';
const LS_WEATHER_TABLE_COLLAPSED_KEY = 'mappingElf_weatherTableCollapsed';
const LS_PANEL_WIDTH_KEY = 'mappingElf_panelWidth';
const LS_THEME_KEY = 'mappingElf_theme';
const LS_HANDEDNESS_KEY = 'mappingElf_handedness';
const LS_PENDING_GPX_KEY = 'mappingElf_pendingGpx';
const LS_BROWSE_LOCK_KEY = 'mappingElf_browseLock';

const ROUTE_MODE_DEFAULT_ACTIVITY = Object.freeze({
  walking: 'walking',
  hiking: 'hiking',
  cycling: 'cycling',
  motorcycle: 'motorcycle',
  driving: 'driving',
});

function defaultActivityForRouteMode(mode) {
  return ROUTE_MODE_DEFAULT_ACTIVITY[mode] || 'hiking';
}

function normalizeSpeedActivity(activity) {
  return ACTIVITY_PROFILES[activity] ? activity : 'hiking';
}

const WEATHER_CACHE_SCHEMA_VERSION = 2;
const WEATHER_CACHE_DISTANCE_DEFAULT_M = 500;
const WEATHER_CACHE_ELEVATION_DEFAULT_M = 100;
const WEATHER_CACHE_MAX_AGE_DEFAULT_DAYS = 1;
const WEATHER_CACHE_MAX_DISTANCE_M = 50000;
const WEATHER_CACHE_MAX_ELEVATION_M = 5000;
const WEATHER_CACHE_MAX_AGE_DAYS = 365;

function readStoredNumberSetting(key, fallback, min = -Infinity, max = Infinity) {
  const raw = localStorage.getItem(key);
  if (raw == null || String(raw).trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

const COUNTRY_SEARCH_LANGUAGES = {
  tw: ['zh-TW'],
  cn: ['zh'],
  hk: ['zh-TW', 'en'],
  mo: ['zh-TW'],
  sg: ['en', 'zh'],
  jp: ['ja'],
  kr: ['ko'],
  fr: ['fr'],
  be: ['fr', 'de'],
  ch: ['de', 'fr', 'it'],
  de: ['de'],
  at: ['de'],
  es: ['es'],
  mx: ['es'],
  ar: ['es'],
  cl: ['es'],
  co: ['es'],
  pe: ['es'],
  it: ['it'],
  sm: ['it'],
  va: ['it'],
  us: ['en'],
  gb: ['en'],
  ie: ['en'],
  ca: ['en', 'fr'],
  au: ['en'],
  nz: ['en'],
};

/**
 * 上河速度 base: S=1.0 corresponds to 3.0 km/h on flat terrain.
 * Based on Taiwan mountain hiking convention (five-person heavy-pack group).
 * Conversion: V_km_h = SHANHE_BASE / S  ↔  S = SHANHE_BASE / V_km_h
 */
const SHANHE_BASE = 3.0;

function createWaypointId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `wp_${Date.now().toString(36)}_${rand}`;
}

function getPersistedWaypointIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(LS_WAYPOINT_IDS_KEY) || 'null');
    return Array.isArray(ids) ? ids : [];
  } catch (_) {
    return [];
  }
}

function persistWaypointIds() {
  const ids = mapManager.waypoints.map((_, i) => mapManager.getWaypointMetadata(i)?.waypointId || null);
  try { localStorage.setItem(LS_WAYPOINT_IDS_KEY, JSON.stringify(ids)); } catch (_) { }
}

function ensureWaypointIds(seedIds = null) {
  const used = new Set();
  mapManager.waypoints.forEach((_, i) => {
    const meta = { ...(mapManager.getWaypointMetadata(i) || {}) };
    if (!meta.waypointId && seedIds?.[i]) meta.waypointId = seedIds[i];
    while (!meta.waypointId || used.has(meta.waypointId)) meta.waypointId = createWaypointId();
    used.add(meta.waypointId);
    mapManager.setWaypointMetadata(i, meta);
  });
  persistWaypointIds();
}

let segmentIntervalKm = parseInt(localStorage.getItem(LS_SEGMENT_KEY) || '0') || 0;
let roundTripMode = localStorage.getItem(LS_ROUNDTRIP_KEY) === '1';
let oLoopMode = localStorage.getItem(LS_OLOOP_KEY) === '1';
if (roundTripMode && oLoopMode) { oLoopMode = false; localStorage.setItem(LS_OLOOP_KEY, '0'); }
// 副航點 (interval) master mode. 手機版預設關閉：小螢幕塞不下整排副航點圖示與天氣
// 卡，而且每個副航點都各自要拉一次天氣。桌機維持配速模式開啟。
const readSpeedIntervalMode = () => {
  const raw = localStorage.getItem(LS_SPEED_MODE_KEY);
  return raw !== null ? raw !== '0' : window.innerWidth > 768;
};
let speedIntervalMode = readSpeedIntervalMode();
let speedActivity = normalizeSpeedActivity(
  localStorage.getItem(LS_SPEED_ACTIVITY_KEY)
  || defaultActivityForRouteMode(localStorage.getItem(LS_ROUTE_MODE_KEY) || 'hiking')
);
let perSegmentMode = localStorage.getItem(LS_PER_SEGMENT_KEY) === '1'; // default OFF
let strictLinearMode = localStorage.getItem(LS_STRICT_LINEAR_KEY) !== '0'; // default ON
let importAutoSortMode = localStorage.getItem(LS_IMPORT_AUTO_SORT_KEY) === '1'; // default OFF
let importAutoNameMode = localStorage.getItem(LS_IMPORT_AUTO_NAME_KEY) === '1'; // default OFF
let skipAutoGeocode = false;
let paceUnit = localStorage.getItem(LS_PACE_UNIT_KEY) || 'kmh'; // 'kmh' | 'minkm' | 'shanhe'
let windyLayer = (() => {
  const saved = localStorage.getItem(LS_WINDY_LAYER_KEY);
  return (saved && ['radar', 'satellite', 'thunder', 'rainAccu', 'waves', 'meteogram', 'airgram', 'airq'].includes(saved)) ? saved : 'meteogram';
})();
let windyModel = localStorage.getItem(LS_WINDY_MODEL_KEY) || 'ecmwf';
let collectiveMarked = localStorage.getItem(LS_COLLECTIVE_MARKED_KEY) !== '0'; // default true
let collectiveIntermediate = localStorage.getItem(LS_COLLECTIVE_INTERMEDIATE_KEY) !== '0'; // default true
let collectiveAll = localStorage.getItem(LS_COLLECTIVE_ALL_KEY) === '1'; // default false
let waypointCentering = localStorage.getItem(LS_WAYPOINT_CENTERING_KEY) !== '0'; // default true
let weatherTableCollapsed = localStorage.getItem(LS_WEATHER_TABLE_COLLAPSED_KEY) === '1';
let weatherCacheEnabled = localStorage.getItem(LS_WEATHER_CACHE_ENABLED_KEY) !== '0';
let weatherCacheDistanceM = readStoredNumberSetting(
  LS_WEATHER_CACHE_DISTANCE_M_KEY,
  WEATHER_CACHE_DISTANCE_DEFAULT_M,
  1,
  WEATHER_CACHE_MAX_DISTANCE_M
);
let weatherCacheElevationM = readStoredNumberSetting(
  LS_WEATHER_CACHE_ELEVATION_M_KEY,
  WEATHER_CACHE_ELEVATION_DEFAULT_M,
  1,
  WEATHER_CACHE_MAX_ELEVATION_M
);
let weatherCacheMaxAgeDays = readStoredNumberSetting(
  LS_WEATHER_CACHE_MAX_AGE_DAYS_KEY,
  WEATHER_CACHE_MAX_AGE_DEFAULT_DAYS,
  0.1,
  WEATHER_CACHE_MAX_AGE_DAYS
);

const LS_SHOW_WP_ICON_KEY = 'mappingElf_showWpIcon';
const LS_SHOW_IM_ICON_KEY = 'mappingElf_showImIcon';
let showWpIcon = localStorage.getItem(LS_SHOW_WP_ICON_KEY) !== '0'; // default true
let showImIcon = localStorage.getItem(LS_SHOW_IM_ICON_KEY) !== null ? localStorage.getItem(LS_SHOW_IM_ICON_KEY) !== '0' : window.innerWidth > 768;

// Info-card detail toggles, split by 主航點 (waypoint) / 副航點 (intermediate).
// When a detail flag is off, that point class's card shows only the info above
// the 天氣/集水區 toggle plus 雨量/降雨機率/濕度/風速 — and the hidden data is not
// loaded (catchment: no DEM/hydro compute, no basin overlay). 主航點 defaults on,
// 副航點 defaults off.
const LS_WP_DETAIL_WEATHER_KEY = 'mappingElf_wpDetailWeather';
const LS_WP_DETAIL_CATCHMENT_KEY = 'mappingElf_wpDetailCatchment';
const LS_IM_DETAIL_WEATHER_KEY = 'mappingElf_imDetailWeather';
const LS_IM_DETAIL_CATCHMENT_KEY = 'mappingElf_imDetailCatchment';
let wpDetailWeather = localStorage.getItem(LS_WP_DETAIL_WEATHER_KEY) !== '0';   // default true
let wpDetailCatchment = localStorage.getItem(LS_WP_DETAIL_CATCHMENT_KEY) !== '0'; // default true
let imDetailWeather = localStorage.getItem(LS_IM_DETAIL_WEATHER_KEY) === '1';    // default false
let imDetailCatchment = localStorage.getItem(LS_IM_DETAIL_CATCHMENT_KEY) === '1'; // default false
// 集水區 splits into its two halves of work, in the order the loader runs them:
//   集水區域 — the DEM delineation: the range drawn on the map/3D plus the 地形
//     rows (面積/出水口海拔/海拔範圍/坡度/主流長度). Time-INdependent, so it is
//     computed once and never re-read for a date/hour change.
//   水文資訊 — the hydrology read for the column's schedule (土壤含水量/前期降雨/
//     逕流/河川流量/暴漲與土石流風險). Time-DEpendent, and derived FROM the 區域
//     geometry, so it can only run once that column's basin is settled.
// 區域 is therefore the feature master: it reaches four separate surfaces (量測工具
// mode, 底部面板 view, 3D layer, info-card 天氣/集水區 toggle) plus the per-point
// 詳細集水區 flags, and turning it off leaves no live entry point and schedules no
// DEM work. `catchmentEnabled` keeps its name as that master (and its storage key,
// so existing installs carry over untouched).
const LS_CATCHMENT_ENABLED_KEY = 'mappingElf_catchmentEnabled';
const LS_CATCHMENT_INFO_KEY = 'mappingElf_catchmentInfoEnabled';
let catchmentEnabled = localStorage.getItem(LS_CATCHMENT_ENABLED_KEY) !== '0';   // 集水區域, default true
let catchmentInfoEnabled = localStorage.getItem(LS_CATCHMENT_INFO_KEY) !== '0';  // 水文資訊, default true
// Effective hydrology gate: 水文 needs a basin to describe, so 區域 off vetoes it.
const catchmentHydroEnabled = () => catchmentEnabled && catchmentInfoEnabled;
const weatherDetailEnabledFor = (pt) => (pt?.isWaypoint ? wpDetailWeather : imDetailWeather);
const catchmentDetailEnabledFor = (pt) =>
  catchmentEnabled && (pt?.isWaypoint ? wpDetailCatchment : imDetailCatchment);

// 天氣資訊 feature master (its panel's 啟用 switch). Together with the data being
// loaded it gates the info card's detail: without it the card stays on its
// collapsed basic weather and cannot expand / switch to that feature's detail.
const LS_WEATHER_ENABLED_KEY = 'mappingElf_weatherEnabled';
let weatherEnabled = localStorage.getItem(LS_WEATHER_ENABLED_KEY) !== '0';   // default true
const weatherDetailUnlocked = (colIdx) => {
  const pt = weatherPoints[colIdx];
  return !!pt && weatherEnabled && weatherDetailEnabledFor(pt) && hasLoadedWeatherFullDetailInfo(colIdx);
};
const catchmentDetailUnlocked = (colIdx) => {
  const pt = weatherPoints[colIdx];
  return !!pt && catchmentEnabled && catchmentDetailEnabledFor(pt);
};
const cardDetailUnlocked = (colIdx) =>
  (weatherEnabled && hasLoadedWeatherCardInfo(colIdx)) || catchmentDetailUnlocked(colIdx);

// Lock (never hide) every 集水區 entry point, so the feature stays discoverable
// and the switch's effect is visible right where the user is already looking.
function syncCatchmentEnabledUI() {
  const on = catchmentEnabled;
  const enableEl = document.getElementById('catchment-enable-block');
  if (enableEl) enableEl.checked = on;
  const infoEl = document.getElementById('catchment-enable-info');
  if (infoEl) infoEl.checked = catchmentInfoEnabled;
  [
    infoEl,                                    // 水文指標算不出來，沒有區域可描述
    document.getElementById('wp-detail-catchment'),
    document.getElementById('btn-catchment-quick-fetch'),
    document.getElementById('btn-catchment-quick-view'),
    document.querySelector('#measure-mode-toggle .measure-mode-btn[data-measure-mode="catchment"]'),
    document.querySelector('#bp-view-toggle .bp-view-btn[data-bp-view="catchment"]'),
    document.getElementById('btn-catchment-clear'),
  ].forEach((el) => { if (el) el.disabled = !on; });
  document.querySelectorAll('.catchment-gated').forEach((el) => el.classList.toggle('is-locked', !on));
  document.getElementById('catchment-settings-group')?.classList.toggle('feature-off', !on);
  // 副航點的詳細集水區 sits under both masters, so it has a single owner below.
  syncIntermediateEnabledUI();
  // The 3D 集水區 button also depends on the route having 主航點, so its disabled
  // state is owned by the terrain availability pass (which reads this flag too).
  updateTerrainToggleAvailability();
}

// 副航點設置 master: the interval mode itself. 關 means no 副航點 is ever generated,
// so every 副航點-only control is locked (not hidden) — same treatment as the 集水區
// master, so the switch's effect is visible right where the user is looking.
const intermediateEnabled = () => speedIntervalMode || segmentIntervalKm > 0;

function syncIntermediateEnabledUI() {
  const on = intermediateEnabled();
  [
    document.getElementById('show-intermediate-weather-icon'),
    document.getElementById('im-detail-weather'),
  ].forEach((el) => { if (el) el.disabled = !on; });
  // Controls with a second owner: whichever gate is off wins, and this function is
  // the single writer for both so the two gates cannot clobber each other.
  const imCatchmentEl = document.getElementById('im-detail-catchment');
  if (imCatchmentEl) imCatchmentEl.disabled = !on || !catchmentEnabled;
  const collectiveImEl = document.getElementById('collective-intermediate-pts');
  if (collectiveImEl) {
    collectiveImEl.disabled = !on || !!document.getElementById('collective-all-waypoints')?.checked;
  }
  document.querySelectorAll('.intermediate-gated').forEach((el) => el.classList.toggle('is-im-locked', !on));
}

// Flip the master switch. Turning it off must not leave live catchment state
// behind: step off whichever catchment surface is showing, drop the 3D overlay,
// and let the readers below (which all consult catchmentEnabled) clear the rest.
function applyCatchmentEnabled(on, { persist = true } = {}) {
  catchmentEnabled = !!on;
  if (persist) {
    try { localStorage.setItem(LS_CATCHMENT_ENABLED_KEY, catchmentEnabled ? '1' : '0'); } catch (_) { }
  }
  syncCatchmentEnabledUI();
  if (!catchmentEnabled) {
    if (measureMode === 'catchment') {
      setMeasureMode('segment');
      if (mapManager.measureMode) mapManager.measureMode = measureMode;
    }
    if (getBottomPanelView() === 'catchment') setBottomPanelView('elev');
    const terrainDisplaySettings = terrainViewerController.getTerrainDisplaySettings();
    if (terrainDisplaySettings?.catchment3d) {
      terrainDisplaySettings.catchment3d = false;
      saveTerrainDisplaySettings();
      tvToggleCatchment?.classList.remove('active');
      cancelTerrain3DCatchments();
      terrainViewerController.getTerrainViewer()?.setCatchmentVisible(false);
    }
    cursorCatchmentView = false;
    clearCardCatchment('cursor');
  }
  if (bottomPanelReady) {
    renderCatchmentPanel();     // 資訊 off drops the 水文 rows from the table
    refreshOpenWeatherCards();
    syncCatchmentBasins();
  }
}

// 水文資訊 (hydrology) switch. Purely additive to the 區域 half — no live state to
// tear down, so this only re-renders the surfaces that show 水文 rows. Saved
// hydrology readouts are kept: turning it back on shows them again immediately.
function applyCatchmentInfoEnabled(on, { persist = true } = {}) {
  catchmentInfoEnabled = !!on;
  if (persist) {
    try { localStorage.setItem(LS_CATCHMENT_INFO_KEY, catchmentInfoEnabled ? '1' : '0'); } catch (_) { }
  }
  syncCatchmentEnabledUI();
  if (bottomPanelReady) renderCatchmentPanel();
  refreshOpenWeatherCards();
}

let paceParams = (() => {
  try { return { ...DEFAULT_PACE_PARAMS, ...JSON.parse(localStorage.getItem(LS_PACE_PARAMS_KEY) || 'null') }; }
  catch { return { ...DEFAULT_PACE_PARAMS }; }
})();

let paceCalibration = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(LS_PACE_CALIBRATION_KEY) || 'null');
    return {
      enabled: !!saved?.enabled,
      factor: Number(saved?.factor) || 1,
      tracks: Array.isArray(saved?.tracks) ? saved.tracks.slice(0, 5) : [],
    };
  } catch {
    return { enabled: false, factor: 1, tracks: [] };
  }
})();
paceParams = {
  ...paceParams,
  calibrationEnabled: paceCalibration.enabled,
  calibrationFactor: paceCalibration.factor,
};

const LS_FAVORITES_KEY = 'mappingElf_favorites';
const FAVORITES_MAX = 10;
let favorites = (() => {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_FAVORITES_KEY) || '[]');
    return Array.isArray(arr) ? arr.slice(0, FAVORITES_MAX) : [];
  } catch { return []; }
})();

// Gradient colors per waypoint index (teal→sky→amber→red), updated after each route build.
// Used by the sidebar list and map waypoint icons to match the elevation chart.
let waypointGradColors = [];

// Cumulative distance (metres) from start to each waypoint, populated by buildWeatherPoints().
// Empty until the first route is calculated.
let waypointCumDistM = [];

let routeMetricsCache = null;
let paceComputationCache = null;

let routeVersion = 0;
let waypointVersion = 0;
let paceVersion = 0;
let elevationVersion = 0;
let routePlanRunSeq = 0;
let activeRoutePlanAbort = null;   // AbortController for the in-flight route plan
let geocodeRunSeq = 0;

function bumpRouteVersion() {
  routeVersion += 1;
  routeMetricsCache = null;
}

function bumpWaypointVersion() {
  waypointVersion += 1;
  routeMetricsCache = null;
}

function bumpPaceVersion() {
  paceVersion += 1;
  paceComputationCache = null;
}

function bumpElevationVersion() {
  elevationVersion += 1;
  paceComputationCache = null;
}

function setCurrentRouteData(coords = [], elevations = []) {
  currentRouteCoords = coords;
  currentElevations = elevations;
  bumpRouteVersion();
  syncRouteSpeedLimitOffsetUI();
  // A restored 軌跡量測 needs the track. Every caller fills the elevation profile
  // synchronously right after this call, so defer one macrotask to replay against
  // the aligned profile (asc/desc included) instead of the raw coords.
  if (pendingMeasureReplay && coords.length >= 2) setTimeout(replayPendingMeasure, 0);
}

function getWaypointSnapshotKey(waypoints = []) {
  return JSON.stringify((waypoints || []).map((wp) => {
    const lat = Number(wp?.[0]);
    const lng = Number(wp?.[1]);
    return [
      Number.isFinite(lat) ? lat.toFixed(6) : '',
      Number.isFinite(lng) ? lng.toFixed(6) : '',
    ];
  }));
}

function computeRouteMetrics(coords, wps) {
  let totalDistM = 0;
  const routeDists = coords.length ? [0] : [];
  if (coords.length > 1) {
    for (let j = 1; j < coords.length; j++) {
      totalDistM += haversineDistance(coords[j - 1], coords[j]);
      routeDists.push(totalDistM);
    }
  }

  const wpCumDist = [];
  const wpRouteIndices = [];
  if (coords.length > 1) {
    let searchStart = 0;
    for (let i = 0; i < wps.length; i++) {
      let minDist = Infinity;
      let minIdx = searchStart;
      for (let j = searchStart; j < coords.length; j++) {
        const d = haversineDistance(wps[i], coords[j]);
        if (d < minDist) { minDist = d; minIdx = j; }
        if (minDist === 0) break;
      }
      wpRouteIndices.push(minIdx);
      wpCumDist.push(routeDists[minIdx] || 0);
      searchStart = minIdx;
    }
  } else {
    wps.forEach(() => {
      wpRouteIndices.push(0);
      wpCumDist.push(0);
    });
  }

  return { routeDists, totalDistM, wpCumDist, wpRouteIndices };
}

function getRouteMetrics(coords = currentRouteCoords, wps = mapManager.waypoints) {
  const isCurrentState = coords === currentRouteCoords && wps === mapManager.waypoints;
  if (isCurrentState
    && routeMetricsCache?.routeVersion === routeVersion
    && routeMetricsCache?.waypointVersion === waypointVersion) {
    emitTestEvent('route-metrics-cache', { status: 'hit', routeVersion, waypointVersion });
    return routeMetricsCache;
  }

  const metrics = computeRouteMetrics(coords, wps);
  if (!isCurrentState) return metrics;
  emitTestEvent('route-metrics-cache', { status: 'miss', routeVersion, waypointVersion });
  routeMetricsCache = { ...metrics, routeVersion, waypointVersion };
  return routeMetricsCache;
}

function getPaceComputation(elevs, dists, activity = speedActivity, params = paceParams) {
  const isCurrentState = elevs === elevationProfile.elevations
    && dists === elevationProfile.distances
    && activity === speedActivity
    && params === paceParams;
  if (isCurrentState
    && paceComputationCache?.paceVersion === paceVersion
    && paceComputationCache?.elevationVersion === elevationVersion) {
    emitTestEvent('pace-computation-cache', { status: 'hit', paceVersion, elevationVersion });
    return paceComputationCache;
  }

  const mergedParams = {
    ...params,
    speedSegments: currentRouteSpeedSegments,
  };
  const times = computeCumulativeTimes(elevs, dists, activity, mergedParams);
  const trip = computeTripStats(elevs, dists, activity, mergedParams);
  if (!isCurrentState) return { times, trip };
  emitTestEvent('pace-computation-cache', { status: 'miss', paceVersion, elevationVersion });
  paceComputationCache = { paceVersion, elevationVersion, times, trip };
  return paceComputationCache;
}


// =========== Initialize Modules ===========
const routeEngine = new RouteEngine();
const weatherService = new WeatherService();
const offlineManager = new OfflineManager();
// Offline cache work (clear-all, pack delete, base-map import) reports into the
// same progress readout as everything else. Wired here because main.js owns all
// UI state; the manager falls back to a no-op task if this never runs.
offlineManager.setProgressTaskFactory((options) => beginRouteWeatherBusyTask(options));
offlineManager.setLongComputeGuard(() => {
  if (hasActiveLongComputeTask()) {
    showLongComputeBusyNotice();
    return false;
  }
  return true;
});
const mapManager = new MapManager('map', onWaypointsChanged);
if (typeof window !== 'undefined' && window.__mappingElfTestHooks) {
  window.__mappingElfTestHooks.mapManager = mapManager;
  window.__mappingElfTestHooks.isRouteWeatherBusy = isRouteWeatherBusy;
  window.__mappingElfTestHooks.hasActiveLongComputeTask = hasActiveLongComputeTask;
  // Lets a spec raise a progress readout on its own, so the shared card's
  // per-device layout can be asserted without faking a whole data load.
  window.__mappingElfTestHooks.beginBusyTask = beginRouteWeatherBusyTask;
  Object.defineProperty(window.__mappingElfTestHooks, 'lastShapeOptimizationResult', {
    get: () => drawingBoardController.getLastShapeOptimizationResult(),
    configurable: true,
  });
}
mapManager.onFrozenInteraction = () => {
  if (isRouteWeatherBusy()) showRouteWeatherBusyNotice();
  else showImportedTrackEditNotice();
};
mapManager.onBrowseLockedInteraction = () => {
  showBrowseLockedNotice();
};
mapManager.onUserMapDrag = () => {
  detachGpsFollowIfActive();
};
mapManager.onGpsFix = (lat, lng) => {
  lastGpsLatLng = [lat, lng];
};
let pendingWeatherMarkerRefreshAfterDrag = false;
function refreshWeatherMarkersAfterWeatherUpdate() {
  if (mapManager.isWaypointInteracting?.() || mapManager.isWaypointDragging?.()) {
    pendingWeatherMarkerRefreshAfterDrag = true;
    return;
  }
  updateElevationMarkers();
  updateIntermediateMarkers();
}
mapManager.onWaypointDragEnd = () => {
  if (!pendingWeatherMarkerRefreshAfterDrag) return;
  pendingWeatherMarkerRefreshAfterDrag = false;
  updateElevationMarkers();
  updateIntermediateMarkers();
};

function invalidateRoutePlanRun() {
  routePlanRunSeq += 1;
  // Drop the superseded plan's requests on the spot. Marking the snapshot stale
  // alone still let BRouter + elevation run to completion, and because plans are
  // serialised through isProcessing the FRESH plan could not start until that
  // dead one returned — the user sat watching a progress bar for a route already
  // being thrown away. Whichever plan is running re-queues itself via
  // pendingUpdate, so aborting loses nothing but the wait.
  if (activeRoutePlanAbort) {
    activeRoutePlanAbort.abort();
    activeRoutePlanAbort = null;
  }
}

function createRoutePlanSnapshot(waypoints) {
  return {
    runSeq: ++routePlanRunSeq,
    waypointVersion,
    waypointKey: getWaypointSnapshotKey(waypoints),
    routeMode: routeEngine.mode,
    roundTripMode,
    oLoopMode,
  };
}

function isRoutePlanSnapshotStale(snapshot) {
  return !snapshot
    || snapshot.runSeq !== routePlanRunSeq
    || pendingUpdate
    || snapshot.waypointVersion !== waypointVersion
    || snapshot.waypointKey !== getWaypointSnapshotKey(mapManager.waypoints)
    || snapshot.routeMode !== routeEngine.mode
    || snapshot.roundTripMode !== roundTripMode
    || snapshot.oLoopMode !== oLoopMode;
}

function getRoutePlanningErrorMessage(err) {
  if (isAbortError(err)) return null;
  if (platform.getNetworkStatus().connected === false) {
    return '目前離線，暫時無法重新規劃路線';
  }
  return '路徑計算失敗，請稍後再試';
}

function emitTestEvent(type, detail = {}) {
  const hooks = typeof window !== 'undefined' ? window.__mappingElfTestHooks : null;
  if (!hooks) return;
  try {
    const event = { type, detail };
    if (Array.isArray(hooks.events)) hooks.events.push(event);
    if (typeof hooks.onEvent === 'function') hooks.onEvent(event);
  } catch (_) { /* test hooks must never affect app behavior */ }
}

// =========== Undo/Redo History ===========
// Snapshot-based history for all route-planning actions:
// waypoint add/remove/drag/reorder/clear, custom-name edits, nav-mode toggle, import.
const history = {
  undo: [],
  redo: [],
  current: null,
  suppressed: false,
  MAX: 50,
};

function _captureSnapshot() {
  return {
    waypoints: mapManager.waypoints.map(([a, b]) => [a, b]),
    waypointIds: mapManager.waypoints.map((_, i) => mapManager.getWaypointMetadata(i)?.waypointId || null),
    customNames: JSON.parse(JSON.stringify(waypointCustomNames || {})),
    roundTripMode,
    oLoopMode,
    importedTrackMode,
  };
}

function _snapsEqual(a, b) {
  if (!a || !b) return false;
  if (a.roundTripMode !== b.roundTripMode) return false;
  if (a.oLoopMode !== b.oLoopMode) return false;
  if (a.importedTrackMode !== b.importedTrackMode) return false;
  if (a.waypoints.length !== b.waypoints.length) return false;
  for (let i = 0; i < a.waypoints.length; i++) {
    if (a.waypoints[i][0] !== b.waypoints[i][0] || a.waypoints[i][1] !== b.waypoints[i][1]) return false;
    if ((a.waypointIds?.[i] || null) !== (b.waypointIds?.[i] || null)) return false;
  }
  const ak = Object.keys(a.customNames), bk = Object.keys(b.customNames);
  if (ak.length !== bk.length) return false;
  for (const k of ak) if (a.customNames[k] !== b.customNames[k]) return false;
  return true;
}

function historyRecord() {
  if (history.suppressed) return;
  const next = _captureSnapshot();
  if (history.current && _snapsEqual(history.current, next)) return;
  if (history.current) {
    history.undo.push(history.current);
    if (history.undo.length > history.MAX) history.undo.shift();
  }
  history.current = next;
  history.redo = [];
  _updateHistoryButtons();
}

function _restoreSnapshot(snap) {
  history.suppressed = true;
  try {
    // Nav mode
    roundTripMode = snap.roundTripMode;
    oLoopMode = snap.oLoopMode;
    bumpRouteVersion();
    localStorage.setItem(LS_ROUNDTRIP_KEY, roundTripMode ? '1' : '0');
    localStorage.setItem(LS_OLOOP_KEY, oLoopMode ? '1' : '0');
    const modeVal = roundTripMode ? 'roundtrip' : oLoopMode ? 'oloop' : 'single';
    const modeRadio = document.getElementById(`nav-mode-${modeVal}`);
    if (modeRadio) modeRadio.checked = true;

    // Track mode flag (polyline isn't snapshotted — best-effort)
    importedTrackMode = snap.importedTrackMode;
    if (!importedTrackMode) { importedIntermediatePoints = []; importedWaypointMeta = []; }
    if (typeof syncTrackModeUI === 'function') syncTrackModeUI();

    // Custom names
    Object.keys(waypointCustomNames).forEach(k => delete waypointCustomNames[k]);
    Object.assign(waypointCustomNames, snap.customNames);
    try { localStorage.setItem(LS_CUSTOM_NAMES_KEY, JSON.stringify(waypointCustomNames)); } catch (_) { }

    // Waypoints — bulk rebuild without intermediate callbacks
    const cb = mapManager.onWaypointChange;
    mapManager.onWaypointChange = () => { };
    try {
      mapManager.clearWaypoints();
      snap.waypoints.forEach(([lat, lng]) => mapManager.addWaypoint(lat, lng));
      ensureWaypointIds(snap.waypointIds || []);
    } finally {
      mapManager.onWaypointChange = cb;
    }

    // Close all weather cards — indices will change
    _wcStates.clear();
    _wcTiledMode = false;
    _wcTiledAutoOpenedCols.clear();
    mapManager.setWeatherCardTiledMode(false);
    mapManager.closeWeatherPopup();
  } finally {
    history.suppressed = false;
  }
  history.current = _captureSnapshot();
  // Trigger a single routing pass with the restored waypoints.
  // Skip auto-geocode since names are already restored.
  skipAutoGeocode = true;
  try { onWaypointsChanged(mapManager.waypoints); }
  finally { skipAutoGeocode = false; }
  _updateHistoryButtons();
}

function historyUndo() {
  if (history.undo.length === 0) return;
  const target = history.undo.pop();
  history.redo.push(history.current);
  _restoreSnapshot(target);
  showNotification('已復原', 'info', 1200);
}

function historyRedo() {
  if (history.redo.length === 0) return;
  const target = history.redo.pop();
  history.undo.push(history.current);
  _restoreSnapshot(target);
  showNotification('已取消復原', 'info', 1200);
}

function _updateHistoryButtons() {
  // A data load ('edit' scope) keeps undo/redo live; a full route lock / imported
  // track disables them. (These buttons are no longer in the blunt disable selector,
  // so this is their single source of truth.)
  const frozen = !!importedTrackMode || (isRouteWeatherBusy() && !isDataLoadEditMode());
  const undoDisabled = frozen || history.undo.length === 0;
  if (btnUndo) btnUndo.disabled = undoDisabled;
  if (btnMapUndo) {
    btnMapUndo.disabled = undoDisabled;
    btnMapUndo.classList.toggle('hidden', undoDisabled);
  }
  if (btnRedo) btnRedo.disabled = frozen || history.redo.length === 0;
}

function historyInit() {
  history.current = _captureSnapshot();
  history.undo = [];
  history.redo = [];
  _updateHistoryButtons();
}

/**
 * Re-read preferences from localStorage into memory variables without a page reload.
 * Used after a mappack state restoration to apply settings immediately.
 */
function applySettingsFromStorage() {
  segmentIntervalKm = parseInt(localStorage.getItem(LS_SEGMENT_KEY) || '0') || 0;
  roundTripMode = localStorage.getItem(LS_ROUNDTRIP_KEY) === '1';
  oLoopMode = localStorage.getItem(LS_OLOOP_KEY) === '1';
  if (roundTripMode && oLoopMode) { oLoopMode = false; localStorage.setItem(LS_OLOOP_KEY, '0'); }
  speedIntervalMode = readSpeedIntervalMode();
  speedActivity = normalizeSpeedActivity(
    localStorage.getItem(LS_SPEED_ACTIVITY_KEY)
    || defaultActivityForRouteMode(localStorage.getItem(LS_ROUTE_MODE_KEY) || 'hiking')
  );
  perSegmentMode = localStorage.getItem(LS_PER_SEGMENT_KEY) === '1';
  strictLinearMode = localStorage.getItem(LS_STRICT_LINEAR_KEY) !== '0';
  importAutoSortMode = localStorage.getItem(LS_IMPORT_AUTO_SORT_KEY) === '1';
  importAutoNameMode = localStorage.getItem(LS_IMPORT_AUTO_NAME_KEY) === '1';
  paceUnit = localStorage.getItem(LS_PACE_UNIT_KEY) || 'kmh';
  {
    const saved = localStorage.getItem(LS_WINDY_LAYER_KEY);
    windyLayer = (saved && REMAINING_WINDY_LAYERS.has(saved)) ? saved : 'meteogram';
  }
  windyModel = localStorage.getItem(LS_WINDY_MODEL_KEY) || 'ecmwf';
  weatherCacheEnabled = localStorage.getItem(LS_WEATHER_CACHE_ENABLED_KEY) !== '0';
  weatherCacheDistanceM = readStoredNumberSetting(LS_WEATHER_CACHE_DISTANCE_M_KEY, WEATHER_CACHE_DISTANCE_DEFAULT_M, 1, WEATHER_CACHE_MAX_DISTANCE_M);
  weatherCacheElevationM = readStoredNumberSetting(LS_WEATHER_CACHE_ELEVATION_M_KEY, WEATHER_CACHE_ELEVATION_DEFAULT_M, 1, WEATHER_CACHE_MAX_ELEVATION_M);
  weatherCacheMaxAgeDays = readStoredNumberSetting(LS_WEATHER_CACHE_MAX_AGE_DAYS_KEY, WEATHER_CACHE_MAX_AGE_DEFAULT_DAYS, 0.1, WEATHER_CACHE_MAX_AGE_DAYS);
  try {
    cachedWeatherData = normalizeWeatherCacheStore(JSON.parse(localStorage.getItem(LS_WEATHER_CACHE_KEY) || '{}'));
    pruneWeatherCache({ persist: true });
  } catch {
    cachedWeatherData = {};
  }
  try {
    cachedCatchmentData = normalizeCatchmentCacheStore(JSON.parse(localStorage.getItem(LS_CATCHMENT_CACHE_KEY) || '{}'));
    pruneCatchmentCache({ persist: true });
  } catch {
    cachedCatchmentData = {};
  }
  try {
    savedCatchmentCells = JSON.parse(localStorage.getItem(LS_CATCHMENT_CELLS_KEY) || '{}');
  } catch {
    savedCatchmentCells = {};
  }
  loadCardCatchmentViewMemory();   // restore per-card 天氣/集水區 view choice from the imported state
  collectiveMarked = localStorage.getItem(LS_COLLECTIVE_MARKED_KEY) !== '0';
  collectiveIntermediate = localStorage.getItem(LS_COLLECTIVE_INTERMEDIATE_KEY) !== '0';
  collectiveAll = localStorage.getItem(LS_COLLECTIVE_ALL_KEY) === '1';
  waypointCentering = localStorage.getItem(LS_WAYPOINT_CENTERING_KEY) !== '0';
  showWpIcon = localStorage.getItem(LS_SHOW_WP_ICON_KEY) !== '0';
  showImIcon = localStorage.getItem(LS_SHOW_IM_ICON_KEY) !== null ? localStorage.getItem(LS_SHOW_IM_ICON_KEY) !== '0' : window.innerWidth > 768;
  wpDetailWeather = localStorage.getItem(LS_WP_DETAIL_WEATHER_KEY) !== '0';
  wpDetailCatchment = localStorage.getItem(LS_WP_DETAIL_CATCHMENT_KEY) !== '0';
  imDetailWeather = localStorage.getItem(LS_IM_DETAIL_WEATHER_KEY) === '1';
  imDetailCatchment = localStorage.getItem(LS_IM_DETAIL_CATCHMENT_KEY) === '1';
  catchmentEnabled = localStorage.getItem(LS_CATCHMENT_ENABLED_KEY) !== '0';
  catchmentInfoEnabled = localStorage.getItem(LS_CATCHMENT_INFO_KEY) !== '0';
  weatherEnabled = localStorage.getItem(LS_WEATHER_ENABLED_KEY) !== '0';
  try {
    paceParams = { ...DEFAULT_PACE_PARAMS, ...JSON.parse(localStorage.getItem(LS_PACE_PARAMS_KEY) || 'null') };
  } catch {
    paceParams = { ...DEFAULT_PACE_PARAMS };
  }
  try {
    const savedCalibration = JSON.parse(localStorage.getItem(LS_PACE_CALIBRATION_KEY) || 'null');
    paceCalibration = {
      enabled: !!savedCalibration?.enabled,
      factor: Number(savedCalibration?.factor) || 1,
      tracks: Array.isArray(savedCalibration?.tracks) ? savedCalibration.tracks.slice(0, 5) : [],
    };
  } catch {
    paceCalibration = { enabled: false, factor: 1, tracks: [] };
  }
  paceParams = {
    ...paceParams,
    calibrationEnabled: paceCalibration.enabled,
    calibrationFactor: paceCalibration.factor,
  };
  bumpRouteVersion();
  bumpPaceVersion();

  // Update UI components that depend on these globals
  routeEngine.setMode(localStorage.getItem(LS_ROUTE_MODE_KEY) || 'hiking');
  const modeRadio = document.querySelector(`input[name="route-mode"][value="${routeEngine.mode}"]`);
  if (modeRadio) modeRadio.checked = true;

  const savedLayer = getPersistedMapLayer();
  if (mapManager.currentLayerName !== savedLayer) {
    mapManager.switchLayer(savedLayer);
  }
  layerBtns.forEach((b) => b.classList.toggle('active', b.dataset.layer === mapManager.currentLayerName));

  // Sync checkboxes in settings panel
  const perSegmentEl = document.getElementById('pace-per-segment-enable');
  if (perSegmentEl) perSegmentEl.checked = perSegmentMode;
  const strictLinearEl = document.getElementById('strict-linear-enable');
  if (strictLinearEl) strictLinearEl.checked = strictLinearMode;
  const importAutoSortEl = document.getElementById('import-auto-sort-enable');
  if (importAutoSortEl) importAutoSortEl.checked = importAutoSortMode;
  const importAutoNameEl = document.getElementById('import-auto-name-enable');
  if (importAutoNameEl) importAutoNameEl.checked = importAutoNameMode;
  syncPaceCalibrationUI();

  // Waypoint Settings
  const collectiveMarkedEl = document.getElementById('collective-marked-pts');
  if (collectiveMarkedEl) collectiveMarkedEl.checked = collectiveMarked;
  const collectiveIntermediateEl = document.getElementById('collective-intermediate-pts');
  if (collectiveIntermediateEl) collectiveIntermediateEl.checked = collectiveIntermediate;
  const collectiveAllEl = document.getElementById('collective-all-waypoints');
  if (collectiveAllEl) {
    collectiveAllEl.checked = collectiveAll;
    if (collectiveAll) {
       if (collectiveMarkedEl) collectiveMarkedEl.disabled = true;
       if (collectiveIntermediateEl) collectiveIntermediateEl.disabled = true;
    }
  }
  const waypointCenteringEl = document.getElementById('waypoint-centering-enable');
  if (waypointCenteringEl) waypointCenteringEl.checked = waypointCentering;

  const showWpIconEl = document.getElementById('show-waypoint-weather-icon');
  if (showWpIconEl) showWpIconEl.checked = showWpIcon;
  const showImIconEl = document.getElementById('show-intermediate-weather-icon');
  if (showImIconEl) showImIconEl.checked = showImIcon;
  const wpDetailWeatherEl = document.getElementById('wp-detail-weather');
  if (wpDetailWeatherEl) wpDetailWeatherEl.checked = wpDetailWeather;
  const wpDetailCatchmentEl = document.getElementById('wp-detail-catchment');
  if (wpDetailCatchmentEl) wpDetailCatchmentEl.checked = wpDetailCatchment;
  const imDetailWeatherEl = document.getElementById('im-detail-weather');
  if (imDetailWeatherEl) imDetailWeatherEl.checked = imDetailWeather;
  const imDetailCatchmentEl = document.getElementById('im-detail-catchment');
  if (imDetailCatchmentEl) imDetailCatchmentEl.checked = imDetailCatchment;
  applyCatchmentEnabled(catchmentEnabled, { persist: false });
  applyCatchmentInfoEnabled(catchmentInfoEnabled, { persist: false });
  const weatherEnableReloadEl = document.getElementById('weather-enable');
  if (weatherEnableReloadEl) weatherEnableReloadEl.checked = weatherEnabled;
  syncWeatherCacheSettingsUI();

  // Refresh UI
  syncTrackModeUI();
  updateFlatPlaceholder();
  updateMapWeatherIconVisibility();
  renderWeatherPanel();
}

const elevationProfile = new LazyElevationProfile(
  'elevation-chart',
  'chart-empty',
  (lat, lng, color) => mapManager.showHoverMarker(lat, lng, color),
  (colIdx, isIconClick) => {
    if (isIconClick) {
      // Open the specific weather card for this marker using collective rules.
      handleWeatherIconInteraction(colIdx);
    } else {
      // Dot click: only highlight the point on the map/sidebar
      highlightPoint(colIdx, true); // Requirement 2: Toggle on single click
    }
  }
);

// When user clicks an alternative route on the map
mapManager.onRouteSelect = (idx) => selectAlternative(idx);

function syncToolsToSelectedWaypoint(wpIndex, isReturn = false) {
  if (wpIndex == null || wpIndex < 0 || !mapManager?.waypoints?.[wpIndex]) return;
  const [lat, lng] = mapManager.waypoints[wpIndex];
  const label = (typeof getWaypointLabel === 'function' ? getWaypointLabel(wpIndex, lat, lng, isReturn) : '')
    || (typeof getEffectiveName === 'function' ? getEffectiveName(lat, lng) : '')
    || `航點 ${wpIndex + 1}`;

  updateMapCenterVariables();

  // 1. Star Tool (魔法陣): if open, update center
  if (typeof starPanel !== 'undefined' && starPanel && !starPanel.classList.contains('hidden')) {
    setStarCenter({ lat, lng }, label);
  }

  // 2. Measure Tool (量測工具): if open, set or complete measurement
  if (typeof measurePanel !== 'undefined' && measurePanel && !measurePanel.classList.contains('hidden')) {
    if (measureMode === 'segment') {
      const track = measureTrack();
      if (track) {
        if (measurePoints.length === 0) {
          measurePoints = [[lat, lng]];
          const dd = (elevationProfile?.distances?.length === track.length)
            ? elevationProfile.distances : cumulativeDistances(track);
          const snapped = latLngAtMileage(track, dd, projectMileage(track, [lat, lng], 0).mileage);
          const layer = ensureMeasureLayer();
          layer.clearLayers();
          measureDot(snapped, 'A').addTo(layer);
          renderMeasureReadout([['提示', '已選取航點為起點，再點一下地圖或點擊另一航點']]);
        } else if (measurePoints.length === 1) {
          measurePoints.push([lat, lng]);
          computeSegmentMeasure();
          saveMeasureToolState();
        } else {
          measurePoints = [[lat, lng]];
          const dd = (elevationProfile?.distances?.length === track.length)
            ? elevationProfile.distances : cumulativeDistances(track);
          const snapped = latLngAtMileage(track, dd, projectMileage(track, [lat, lng], 0).mileage);
          const layer = ensureMeasureLayer();
          layer.clearLayers();
          measureDot(snapped, 'A').addTo(layer);
          renderMeasureReadout([['提示', '已重設起點，再點一下地圖或點擊另一航點']]);
          saveMeasureToolState();
        }
      }
    } else if (measureMode === 'catchment') {
      runCatchment(lat, lng);
    }
  }

  // 3. Shape Tool (繪圖板): if open with drawn shape, update preview at this waypoint
  if (typeof shapePanel !== 'undefined' && shapePanel && !shapePanel.classList.contains('hidden')) {
    if (drawingBoardController.getShapeStrokes().length > 0 && !drawingBoardController.isShapeGenerating()) {
      const km = readShapeDistanceKm();
      if (km >= 1 && km <= 50) {
        const ring = strokeToLatLngRing(shapeAllPoints(), [lat, lng], km * 1000, {
          rotationDeg: readShapeAngleTolDeg(),
          direction: readShapeDirection()
        });
        if (ring && ring.length >= 3) {
          drawShapePreview(ring);
        }
      }
    }
  }

  // 4. Catchment Panel (集水區): if open, run catchment for this waypoint
  if (typeof catchmentPanel !== 'undefined' && catchmentPanel && !catchmentPanel.classList.contains('hidden')) {
    if (catchmentEnabled) {
      runCatchment(lat, lng);
    }
  }

  // 5. Weather Panel (天氣資訊): if open, highlight weather column
  if (typeof weatherPanel !== 'undefined' && weatherPanel && !weatherPanel.classList.contains('hidden')) {
    const colIdx = weatherPoints.findIndex(p => p.isWaypoint && p.wpIndex === wpIndex && !!p.isReturn === isReturn);
    if (colIdx >= 0) {
      highlightWeatherColumn(colIdx);
      centerWeatherColumn(colIdx);
    }
  }
}

// When user clicks a waypoint marker on the map → cross-view highlight
mapManager.onWaypointSelect = (wpIndex, isReturn = false, shouldToggle = false) => {
  const colIdx = weatherPoints.findIndex(p => p.isWaypoint && p.isReturn === isReturn && p.wpIndex === wpIndex);
  if (colIdx >= 0) {
    highlightPoint(colIdx, shouldToggle);
  } else {
    if (isReturn) mapManager.highlightReturnWaypoint(wpIndex);
    else mapManager.highlightWaypoint(wpIndex);
    
    waypointList.querySelectorAll('.waypoint-item').forEach(el => el.classList.remove('wp-highlight'));
    const item = waypointList.querySelectorAll('.waypoint-item')[wpIndex];
    if (item) {
      item.classList.add('wp-highlight');
      item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    syncToolsToSelectedWaypoint(wpIndex, isReturn);
  }
};

// Bidirectional: hovering the map route highlights the elevation chart
mapManager.onRouteHover = (lat, lng) => {
  if (lat == null) {
    elevationProfile.hideCrosshair();
    mapManager.clearHoverMarker();
    return;
  }
  const pts = elevationProfile.points;
  if (!pts || pts.length === 0) return;
  let minD = Infinity, closestIdx = 0;
  for (let i = 0; i < pts.length; i++) {
    const d = haversineDistance([lat, lng], pts[i]);
    if (d < minD) { minD = d; closestIdx = i; }
  }
  elevationProfile.showCrosshairAtIndex(closestIdx);

  const maxM = elevationProfile.distances[elevationProfile.distances.length - 1] || 1;
  const cumM = elevationProfile.distances[closestIdx] || 0;
  const xFrac = Math.max(0, Math.min(1, cumM / maxM));
  const tf = elevationProfile.turnaroundFrac;
  let color;
  if (tf != null && xFrac > tf) {
    const denom = 1 - tf;
    const tRet = denom > 0 ? (xFrac - tf) / denom : 0;
    color = interpolateReturnColor(Math.max(0, Math.min(1, tRet)));
  } else if (tf != null) {
    const tOut = tf > 0 ? xFrac / tf : 0;
    color = interpolateRouteColor(Math.max(0, Math.min(1, tOut)));
  } else {
    const t = roundTripMode ? (1 - Math.abs(2 * xFrac - 1)) : xFrac;
    color = interpolateRouteColor(t);
  }
  mapManager.showHoverMarker(lat, lng, color);
};

// Map-cursor action menu (placed by GPS button — set as waypoint / copy / weather)
mapManager.onMapCursorAction = (action, lat, lng) => {
  if (isRouteWeatherBusy() && ['waypoint', 'weather', 'clear'].includes(action)) {
    showRouteWeatherBusyNotice();
    return;
  }
  if (action === 'waypoint') {
    if (browseLocked) {
      showBrowseLockedNotice();
      return;
    }
    mapManager.addWaypoint(lat, lng);
    showNotification('已設為航點', 'success', 1200);
    return;
  }
  if (action === 'copy') {
    const text = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    copyToClipboard(text, (ok) => showNotification(ok ? `已複製座標 ${text}` : '複製失敗', ok ? 'success' : 'error', 1500));
    return;
  }
  if (action === 'weather') {
    openCursorWeatherCard(lat, lng);
    return;
  }
  if (action === 'windy') {
    const url = buildWindyUrl(lat, lng);
    platform.openExternalUrl(url);
    return;
  }
  if (action === 'clear') {
    stopGpsFollow({ silent: true });
    mapManager.clearMapCursor();
    _resetCursorCatchment();
    showNotification('已清除 GPS 游標', 'info', 1200);
    return;
  }
};

// Handle clicks on intermediate markers on the map
mapManager.onIntermediateSelect = (lat, lng) => {
  if (!weatherPoints || weatherPoints.length === 0) return;
  let minD = Infinity, closestIdx = 0;
  for (let i = 0; i < weatherPoints.length; i++) {
    const d = haversineDistance([lat, lng], [weatherPoints[i].lat, weatherPoints[i].lng]);
    if (d < minD) { minD = d; closestIdx = i; }
  }
  highlightPoint(closestIdx);
};

// =========== DOM Elements ===========
const loadingScreen = document.getElementById('loading-screen');
const INITIAL_LOADING_FADE_MS = 520;
document.body.classList.add('app-initial-loading');
const sidePanel = document.getElementById('side-panel');
const waypointList = document.getElementById('waypoint-list');
const alternativesList = document.getElementById('alternatives-list');
const altCount = document.getElementById('alt-count');

const btnTogglePanel = document.getElementById('btn-toggle-panel');
const btnToggleTheme = document.getElementById('btn-toggle-theme');
const btnToggleHandedness = document.getElementById('btn-toggle-handedness');
const btnMyLocation = document.getElementById('btn-my-location');
const btnBrowseLock = document.getElementById('btn-browse-lock');
const mapOfflineBadge = document.getElementById('map-offline-badge');
const btnExportGpx = document.getElementById('btn-export-gpx');
const btnImportGpx = document.getElementById('btn-import-gpx');
const btnPanelNarrow = document.getElementById('btn-panel-narrow');
const btnPanelWiden = document.getElementById('btn-panel-widen');
const btnClearRoute = document.getElementById('btn-clear-route');
const btnReplanRoute = document.getElementById('btn-replan-route');
const btnReverseReplanRoute = document.getElementById('btn-reverse-replan-route');
const btnUndo = document.getElementById('btn-undo');
const btnMapUndo = document.getElementById('btn-map-undo');
const btnRedo = document.getElementById('btn-redo');
const btnResetDefaults = document.getElementById('btn-reset-defaults');
const gpxFileInput = document.getElementById('gpx-file-input');

const mappackImportModal = document.getElementById('mappack-import-modal');
// const btnFetchWeather = document.getElementById('btn-fetch-weather'); (Moved to weather table)

const statDistance = document.getElementById('stat-distance');
const statAscent = document.getElementById('stat-ascent');
const statDescent = document.getElementById('stat-descent');
const statMaxElev = document.getElementById('stat-max-elev');
const statMinElev = document.getElementById('stat-min-elev');
const statStartElev = document.getElementById('stat-start-elev');
const statEndElev = document.getElementById('stat-end-elev');
const labelStartElev = document.getElementById('label-start-elev');
const labelEndElev = document.getElementById('label-end-elev');
const statTime = document.getElementById('stat-time');
const statTimeCard = document.getElementById('stat-time-card');
const statKcal = document.getElementById('stat-kcal');
const statKcalCard = document.getElementById('stat-kcal-card');
const statIntake = document.getElementById('stat-intake');
const statIntakeCard = document.getElementById('stat-intake-card');

const layerBtns = document.querySelectorAll('.layer-btn');
const routeModeRadios = document.querySelectorAll('input[name="route-mode"]');

// Pace / Interval UI elements
const paceParamsPanel = document.getElementById('pace-params-panel');
const paceFlatInput = document.getElementById('pace-flat-input');
const paceBodyWeight = document.getElementById('pace-body-weight');
const pacePackWeight = document.getElementById('pace-pack-weight');
const paceFatigueLevelEl = document.getElementById('pace-fatigue-level');
const paceRestRow = document.getElementById('pace-rest-row');
const paceRestEvery = document.getElementById('pace-rest-every');
const paceRestMinutes = document.getElementById('pace-rest-minutes');
const paceUnitSelect = document.getElementById('pace-unit-select');
const paceCalibrationEnable = document.getElementById('pace-calibration-enable');
const paceCalibrationFileInput = document.getElementById('pace-calibration-file-input');
const paceCalibrationPick = document.getElementById('btn-pace-calibration-pick');
const paceCalibrationCompute = document.getElementById('btn-pace-calibration-compute');
const paceCalibrationClear = document.getElementById('btn-pace-calibration-clear');
const paceCalibrationList = document.getElementById('pace-calibration-list');
const paceCalibrationFactor = document.getElementById('pace-calibration-factor');

/** Convert km/h → displayed value in current unit */
function kmhToDisplayForUnit(v, unit = paceUnit) {
  return unit === 'shanhe' ? +(SHANHE_BASE / v).toFixed(2)
    : unit === 'minkm' ? +(60 / v).toFixed(1)
      : +v.toFixed(2);
}

/** Convert displayed value → km/h */
function displayToKmhForUnit(v, unit = paceUnit) {
  return unit === 'shanhe' ? SHANHE_BASE / v
    : unit === 'minkm' ? 60 / v
      : v;
}

function formatKmhForUnit(v, unit = paceUnit) {
  return unit === 'shanhe' ? (SHANHE_BASE / v).toFixed(2)
    : unit === 'minkm' ? (60 / v).toFixed(1)
      : v.toFixed(2);
}

const kmhToDisplay = (v) => kmhToDisplayForUnit(v);
const displayToKmh = (v) => displayToKmhForUnit(v);

const PACE_UNIT_INPUT_SETTINGS = {
  kmh: {
    min: '0.5',
    max: '80',
    step: '0.5',
    formatPlaceholder: (speedKmh) => speedKmh.toFixed(1),
  },
  minkm: {
    min: '1',
    max: '120',
    step: '0.5',
    formatPlaceholder: (speedKmh) => (60 / speedKmh).toFixed(1),
  },
  shanhe: {
    min: '0.1',
    max: '10',
    step: '0.05',
    formatPlaceholder: (speedKmh) => (SHANHE_BASE / speedKmh).toFixed(2),
  },
};

function getPaceUnitInputSettings(unit = paceUnit) {
  return PACE_UNIT_INPUT_SETTINGS[unit] || PACE_UNIT_INPUT_SETTINGS.kmh;
}

function formatFlatPacePlaceholder(speedKmh, unit = paceUnit) {
  const speed = Number(speedKmh);
  if (!Number.isFinite(speed) || speed <= 0) return '—';
  return getPaceUnitInputSettings(unit).formatPlaceholder(speed);
}

function applyFlatPaceInputConstraints(input = paceFlatInput, unit = paceUnit) {
  if (!input) return;
  const settings = getPaceUnitInputSettings(unit);
  input.min = settings.min;
  input.max = settings.max;
  input.step = settings.step;
}

function setDynamicPlaceholder(input, placeholder) {
  if (!input) return;
  input.setAttribute('data-i18n-originalplaceholder', placeholder);
  input.placeholder = placeholder;
}

function syncCalibrationIntoPaceParams() {
  paceParams = {
    ...DEFAULT_PACE_PARAMS,
    ...paceParams,
    calibrationEnabled: !!paceCalibration.enabled,
    calibrationFactor: Number(paceCalibration.factor) || 1,
  };
}

function savePaceCalibration() {
  paceCalibration = {
    enabled: !!paceCalibration.enabled,
    factor: Number(paceCalibration.factor) || 1,
    tracks: (paceCalibration.tracks || []).slice(0, 5),
  };
  localStorage.setItem(LS_PACE_CALIBRATION_KEY, JSON.stringify(paceCalibration));
  syncCalibrationIntoPaceParams();
  localStorage.setItem(LS_PACE_PARAMS_KEY, JSON.stringify(paceParams));
  bumpPaceVersion();
}

function formatCalibrationTrackSummary(track) {
  const distKm = ((track.distanceM || 0) / 1000).toFixed(1);
  const est = formatDuration(track.estimatedH || 0, getLanguage());
  return `${distKm} km · +${Math.round(track.ascentM || 0)} m / -${Math.round(track.descentM || 0)} m · ${translatePhrase('預估')} ${est}`;
}

function syncPaceCalibrationUI() {
  if (paceCalibrationEnable) paceCalibrationEnable.checked = !!paceCalibration.enabled;
  if (paceCalibrationFactor) {
    paceCalibrationFactor.textContent = `個人校正 ×${(Number(paceCalibration.factor) || 1).toFixed(2)}`;
    paceCalibrationFactor.classList.toggle('disabled', !paceCalibration.enabled);
  }
  if (!paceCalibrationList) return;
  const tracks = paceCalibration.tracks || [];
  if (tracks.length === 0) {
    paceCalibrationList.innerHTML = '<div class="pace-calibration-empty">尚未載入校正軌跡</div>';
    return;
  }
  paceCalibrationList.innerHTML = tracks.map((track, idx) => `
    <div class="pace-calibration-item" data-idx="${idx}">
      <div class="pace-calibration-main">
        <div class="pace-calibration-name">${_escapeHtml(track.name || `Track ${idx + 1}`)}</div>
        <div class="pace-calibration-meta">${_escapeHtml(formatCalibrationTrackSummary(track))}</div>
      </div>
      <label class="pace-calibration-hours">
        <span>實際</span>
        <input type="number" min="0.1" step="0.1" value="${track.actualHours ?? ''}" data-calibration-hours="${idx}" placeholder="小時">
      </label>
      <button type="button" class="btn-secondary pace-calibration-remove" data-calibration-remove="${idx}">移除</button>
    </div>
  `).join('');

  paceCalibrationList.querySelectorAll('[data-calibration-hours]').forEach(input => {
    input.addEventListener('change', () => {
      const idx = parseInt(input.dataset.calibrationHours);
      const val = parseFloat(input.value);
      if (paceCalibration.tracks[idx]) {
        paceCalibration.tracks[idx].actualHours = Number.isFinite(val) && val > 0 ? val : null;
        savePaceCalibration();
      }
    });
  });
  paceCalibrationList.querySelectorAll('[data-calibration-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.calibrationRemove);
      paceCalibration.tracks.splice(idx, 1);
      savePaceCalibration();
      syncPaceCalibrationUI();
      updateTimeStat();
      updateIntermediateMarkers();
      renderWeatherPanel();
    });
  });
}

async function parseCalibrationFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const text = await platform.readFileAsText(file);
  const { GpxExporter, KmlExporter } = await ensureRouteExporters();
  let result;
  if (ext === 'gpx') result = GpxExporter.parse(text);
  else if (ext === 'kml') result = KmlExporter.parse(text);
  else throw new Error('Unsupported calibration file');
  const summary = summarizeImportedTrackForCalibration(
    result,
    null,
    speedActivity || 'hiking',
    { ...paceParams, calibrationEnabled: false, calibrationFactor: 1 }
  );
  return {
    id: `cal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name: file.name,
    ...summary,
  };
}

async function loadPaceCalibrationFiles(files) {
  if (hasActiveLongComputeTask()) { showLongComputeBusyNotice(); return; }
  const incoming = Array.from(files || []).filter(file => /\.(gpx|kml)$/i.test(file.name));
  if (incoming.length === 0) {
    showNotification('請選擇 GPX 或 KML 軌跡', 'warning');
    return;
  }
  const remainingSlots = Math.max(0, 5 - (paceCalibration.tracks?.length || 0));
  if (remainingSlots <= 0) {
    showNotification('最多只能保留 5 條校正軌跡', 'warning');
    return;
  }
  const selected = incoming.slice(0, remainingSlots);
  if (incoming.length > selected.length) showNotification('已達 5 條上限，只載入前幾條軌跡', 'warning');

  // Each file is read, parsed and summarised (distance/ascent/pace) — seconds
  // apiece on a long track. Display-only ('none'): calibration tracks are
  // separate data from the current route, so editing stays free.
  const busyTask = beginRouteWeatherBusyTask({
    title: '載入校正軌跡',
    detail: `讀取軌跡 0/${selected.length}`,
    progress: 0,
    lockScope: 'none',
  });
  const loaded = [];
  try {
    // Counts files attempted, not files kept — a rejected track must still
    // advance the bar instead of stalling it.
    let processed = 0;
    for (const file of selected) {
      try {
        loaded.push(await parseCalibrationFile(file));
      } catch (err) {
        console.error('Calibration track parse failed:', file.name, err);
        showNotification(`校正軌跡讀取失敗：${file.name}`, 'error');
      }
      processed++;
      busyTask.set({
        detail: `讀取軌跡 ${processed}/${selected.length}`,
        progress: (processed / selected.length) * 100,
      });
    }
  } finally {
    busyTask.end();
  }
  if (loaded.length > 0) {
    paceCalibration.tracks = [...(paceCalibration.tracks || []), ...loaded].slice(0, 5);
    savePaceCalibration();
    syncPaceCalibrationUI();
    showNotification(`已載入 ${loaded.length} 條校正軌跡`, 'success');
  }
}

function computeAndApplyPaceCalibration() {
  const result = computeCalibrationFromTracks(paceCalibration.tracks || []);
  if (result.count === 0) {
    showNotification('請先為至少一條校正軌跡輸入實際耗時', 'warning');
    return;
  }
  paceCalibration.factor = result.factor;
  paceCalibration.enabled = true;
  savePaceCalibration();
  syncPaceCalibrationUI();
  updateTimeStat();
  updateIntermediateMarkers();
  renderWeatherPanel();
  const clipNote = result.clipped ? '，倍率已限制在 0.6–1.8' : '';
  showNotification(`個人校正已更新：×${result.factor.toFixed(2)}${clipNote}`, result.clipped ? 'warning' : 'success');
}

/** Sync placeholder and input constraints to current unit */
function updateFlatPlaceholder() {
  if (!paceFlatInput) return;
  const body = parseFloat(paceBodyWeight?.value) || 70;
  const pack = parseFloat(pacePackWeight?.value) || 0;
  const spdKmh = defaultSpeed(speedActivity, body, pack);
  applyFlatPaceInputConstraints(paceFlatInput, paceUnit);
  setDynamicPlaceholder(paceFlatInput, formatFlatPacePlaceholder(spdKmh, paceUnit));
}


function shouldShowTimeStat() {
  return speedIntervalMode || segmentIntervalKm > 0 || ['driving', 'motorcycle'].includes(speedActivity);
}

function syncRouteSpeedLimitOffsetUI() {
  const isMotor = ['motorcycle', 'driving'].includes(routeEngine.mode);
  const routeSpeedRow = document.getElementById('route-speed-limit-row');
  if (routeSpeedRow) {
    routeSpeedRow.style.display = isMotor ? 'flex' : 'none';
  }
  const paceSpeedOffsetField = document.getElementById('pace-speed-limit-offset-field');
  if (paceSpeedOffsetField) {
    paceSpeedOffsetField.style.display = isMotor ? '' : 'none';
  }
  const offset = paceParams.speedLimitOffsetKmH ?? 0;
  const routeInput = document.getElementById('route-speed-limit-offset-input');
  if (routeInput && document.activeElement !== routeInput) {
    routeInput.value = offset;
  }
  const paceInput = document.getElementById('pace-speed-limit-offset-input');
  if (paceInput && document.activeElement !== paceInput) {
    paceInput.value = offset;
  }
}

function onSpeedLimitOffsetChange(val) {
  const num = parseInt(val, 10);
  const offset = Number.isFinite(num) ? Math.max(-60, Math.min(60, num)) : 0;
  paceParams = {
    ...paceParams,
    speedLimitOffsetKmH: offset,
  };
  localStorage.setItem(LS_PACE_PARAMS_KEY, JSON.stringify(paceParams));
  bumpPaceVersion();
  syncRouteSpeedLimitOffsetUI();
  updateTimeStat();
  updateIntermediateMarkers();
  renderWeatherPanel();
}

function shouldShowEnergyStats() {
  return !['driving', 'motorcycle'].includes(speedActivity);
}

function syncPaceActivityApplicabilityUi() {
  const showEnergy = shouldShowEnergyStats();
  const showTime = shouldShowTimeStat();
  const active = speedIntervalMode || segmentIntervalKm > 0;
  const paceLoadRow = document.getElementById('pace-load-row');
  const paceFatigueField = document.getElementById('pace-fatigue-field');
  if (paceLoadRow) paceLoadRow.style.display = showEnergy ? '' : 'none';
  if (paceFatigueField) paceFatigueField.style.display = showEnergy ? '' : 'none';
  syncRouteSpeedLimitOffsetUI();
  if (statTimeCard) statTimeCard.style.display = showTime ? '' : 'none';
  if (paceRestRow) {
    paceRestRow.style.display = showEnergy && paceFatigueLevelEl?.value !== 'none' ? '' : 'none';
  }
  if (statKcalCard) statKcalCard.style.display = active && showEnergy ? '' : 'none';
  if (statIntakeCard) statIntakeCard.style.display = active && showEnergy ? '' : 'none';
  if (!showEnergy) {
    if (statKcal) statKcal.textContent = '—';
    if (statIntake) statIntake.textContent = '—';
  }
}

function applySpeedActivity(nextActivity, options = {}) {
  const {
    convertFlatPace = true,
    persist = true,
    syncSelect = true,
  } = options;
  const normalized = normalizeSpeedActivity(nextActivity);
  const previousActivity = normalizeSpeedActivity(speedActivity);
  const changed = normalized !== previousActivity;

  if (changed && convertFlatPace) {
    const rawDisplay = parseFloat(paceFlatInput?.value);
    if (paceFlatInput && !isNaN(rawDisplay) && paceFlatInput.value !== '') {
      const currentKmh = displayToKmhForUnit(rawDisplay);
      const body = parseFloat(paceBodyWeight?.value) || 70;
      const pack = parseFloat(pacePackWeight?.value) || 0;
      const prevDefault = defaultSpeed(previousActivity, body, pack);
      const newDefault = defaultSpeed(normalized, body, pack);
      if (prevDefault > 0) {
        const newKmh = +(currentKmh / prevDefault * newDefault).toFixed(2);
        paceFlatInput.value = formatKmhForUnit(newKmh);
        paceParams = { ...paceParams, flatPaceKmH: newKmh };
        localStorage.setItem(LS_PACE_PARAMS_KEY, JSON.stringify(paceParams));
      }
    }
  }

  speedActivity = normalized;
  if (syncSelect) {
    const speedActivityEl = document.getElementById('speed-activity-select');
    if (speedActivityEl) speedActivityEl.value = speedActivity;
  }
  if (persist) localStorage.setItem(LS_SPEED_ACTIVITY_KEY, speedActivity);
  if (changed) bumpPaceVersion();
  updateFlatPlaceholder();
  syncPaceActivityApplicabilityUi();
  return changed;
}

// Pulse the pace-activity select when a route-mode change auto-syncs it, so
// the route-mode ↔ pace-activity link stays visible to the user.
function flashPaceActivitySync() {
  const el = document.getElementById('speed-activity-select');
  if (!el) return;
  el.classList.remove('activity-sync-flash');
  void el.offsetWidth; // restart the animation on back-to-back mode switches
  el.classList.add('activity-sync-flash');
}

function applyRouteMode(mode, options = {}) {
  const { syncPaceActivity = true } = options;
  const routeMode = ['walking', 'hiking', 'cycling', 'motorcycle', 'driving'].includes(mode) ? mode : 'hiking';
  routeEngine.setMode(routeMode);
  localStorage.setItem(LS_ROUTE_MODE_KEY, routeMode);
  bumpRouteVersion();
  if (syncPaceActivity) {
    const activityChanged = applySpeedActivity(defaultActivityForRouteMode(routeMode));
    if (activityChanged) flashPaceActivitySync();
  }
}

// =========== Waypoint Settings ===========

function initWaypointSettings() {
  const collectiveMarkedEl = document.getElementById('collective-marked-pts');
  const collectiveIntermediateEl = document.getElementById('collective-intermediate-pts');
  const collectiveAllEl = document.getElementById('collective-all-waypoints');
  const waypointCenteringEl = document.getElementById('waypoint-centering-enable');

  const btnMinimize = document.getElementById('btn-collective-minimize');
  const btnToggleGrid = document.getElementById('btn-collective-toggle-grid');

  const syncCollectiveLock = () => {
    const isAll = collectiveAllEl?.checked;
    if (collectiveMarkedEl) collectiveMarkedEl.disabled = !!isAll;
    syncIntermediateEnabledUI();   // 全副航點 also locks when the 副航點 master is 關
  };

  collectiveMarkedEl?.addEventListener('change', () => {
    if (isRouteWeatherBusy()) {
      runOrDeferBusySetting('collective-marked', () => collectiveMarkedEl.dispatchEvent(new Event('change')));
      return;
    }
    collectiveMarked = collectiveMarkedEl.checked;
    localStorage.setItem(LS_COLLECTIVE_MARKED_KEY, collectiveMarked ? '1' : '0');
  });

  collectiveIntermediateEl?.addEventListener('change', () => {
    if (isRouteWeatherBusy()) {
      runOrDeferBusySetting('collective-intermediate', () => collectiveIntermediateEl.dispatchEvent(new Event('change')));
      return;
    }
    collectiveIntermediate = collectiveIntermediateEl.checked;
    localStorage.setItem(LS_COLLECTIVE_INTERMEDIATE_KEY, collectiveIntermediate ? '1' : '0');
  });

  collectiveAllEl?.addEventListener('change', () => {
    if (isRouteWeatherBusy()) {
      runOrDeferBusySetting('collective-all', () => collectiveAllEl.dispatchEvent(new Event('change')));
      return;
    }
    collectiveAll = collectiveAllEl.checked;
    localStorage.setItem(LS_COLLECTIVE_ALL_KEY, collectiveAll ? '1' : '0');
    syncCollectiveLock();
  });

  waypointCenteringEl?.addEventListener('change', () => {
    if (isRouteWeatherBusy()) {
      runOrDeferBusySetting('waypoint-centering', () => waypointCenteringEl.dispatchEvent(new Event('change')));
      return;
    }
    waypointCentering = waypointCenteringEl.checked;
    localStorage.setItem(LS_WAYPOINT_CENTERING_KEY, waypointCentering ? '1' : '0');
  });

  const showWpIconEl = document.getElementById('show-waypoint-weather-icon');
  if (showWpIconEl) {
    showWpIconEl.checked = showWpIcon;
    showWpIconEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('show-wp-icon', () => showWpIconEl.dispatchEvent(new Event('change')));
        return;
      }
      showWpIcon = showWpIconEl.checked;
      localStorage.setItem(LS_SHOW_WP_ICON_KEY, showWpIcon ? '1' : '0');
      updateMapWeatherIconVisibility();
    });
  }

  const showImIconEl = document.getElementById('show-intermediate-weather-icon');
  if (showImIconEl) {
    showImIconEl.checked = showImIcon;
    showImIconEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('show-im-icon', () => showImIconEl.dispatchEvent(new Event('change')));
        return;
      }
      showImIcon = showImIconEl.checked;
      localStorage.setItem(LS_SHOW_IM_ICON_KEY, showImIcon ? '1' : '0');
      updateMapWeatherIconVisibility();
    });
  }

  // Info-card detail toggles (主/副航點 × 天氣/集水區). On change, re-render open
  // cards to the new detail level and reconcile basin overlays (catchment detail
  // off means no basin for that point). Deferred while a route/weather load runs.
  const bindDetailToggle = (id, storageKey, initial, apply) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.checked = initial;
    el.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting(id, () => el.dispatchEvent(new Event('change')));
        return;
      }
      apply(el.checked);
      localStorage.setItem(storageKey, el.checked ? '1' : '0');
      renderWeatherPanel();
      renderCatchmentPanel();
      refreshOpenWeatherCards();
      syncCatchmentBasins();
      if (el.checked) {
        if (id.includes('catchment')) autoFetchCatchment();
        else autoFetchWeather();
      }
    });
  };
  bindDetailToggle('wp-detail-weather', LS_WP_DETAIL_WEATHER_KEY, wpDetailWeather, (v) => { wpDetailWeather = v; });
  bindDetailToggle('wp-detail-catchment', LS_WP_DETAIL_CATCHMENT_KEY, wpDetailCatchment, (v) => { wpDetailCatchment = v; });
  bindDetailToggle('im-detail-weather', LS_IM_DETAIL_WEATHER_KEY, imDetailWeather, (v) => { imDetailWeather = v; });
  bindDetailToggle('im-detail-catchment', LS_IM_DETAIL_CATCHMENT_KEY, imDetailCatchment, (v) => { imDetailCatchment = v; });

  // 集水區域 / 水文資訊 switches. Same busy-defer contract as the detail toggles
  // above. 區域 is the master (水文 is derived from it), so it applies last-write-wins
  // and syncCatchmentEnabledUI locks the 水文 box whenever 區域 is off.
  const catchmentBlockEl = document.getElementById('catchment-enable-block');
  if (catchmentBlockEl) {
    catchmentBlockEl.checked = catchmentEnabled;
    catchmentBlockEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('catchment-enable-block', () => catchmentBlockEl.dispatchEvent(new Event('change')));
        return;
      }
      applyCatchmentEnabled(catchmentBlockEl.checked);
    });
  }
  const catchmentInfoEl = document.getElementById('catchment-enable-info');
  if (catchmentInfoEl) {
    catchmentInfoEl.checked = catchmentInfoEnabled;
    catchmentInfoEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('catchment-enable-info', () => catchmentInfoEl.dispatchEvent(new Event('change')));
        return;
      }
      applyCatchmentInfoEnabled(catchmentInfoEl.checked);
    });
  }
  applyCatchmentEnabled(catchmentEnabled, { persist: false });
  applyCatchmentInfoEnabled(catchmentInfoEnabled, { persist: false });

  const weatherEnableEl = document.getElementById('weather-enable');
  if (weatherEnableEl) {
    weatherEnableEl.checked = weatherEnabled;
    weatherEnableEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('weather-enable', () => weatherEnableEl.dispatchEvent(new Event('change')));
        return;
      }
      weatherEnabled = weatherEnableEl.checked;
      localStorage.setItem(LS_WEATHER_ENABLED_KEY, weatherEnabled ? '1' : '0');
      refreshOpenWeatherCards();
    });
  }

  const importAutoSortEl = document.getElementById('import-auto-sort-enable');
  if (importAutoSortEl) {
    importAutoSortEl.checked = importAutoSortMode;
    importAutoSortEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('import-auto-sort', () => importAutoSortEl.dispatchEvent(new Event('change')));
        return;
      }
      importAutoSortMode = importAutoSortEl.checked;
      localStorage.setItem(LS_IMPORT_AUTO_SORT_KEY, importAutoSortMode ? '1' : '0');
    });
  }

  const importAutoNameEl = document.getElementById('import-auto-name-enable');
  if (importAutoNameEl) {
    importAutoNameEl.checked = importAutoNameMode;
    importAutoNameEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('import-auto-name', () => importAutoNameEl.dispatchEvent(new Event('change')));
        return;
      }
      importAutoNameMode = importAutoNameEl.checked;
      localStorage.setItem(LS_IMPORT_AUTO_NAME_KEY, importAutoNameMode ? '1' : '0');
    });
  }

  btnMinimize?.addEventListener('click', () => {
    const targetCols = getCollectiveIndices();
    if (targetCols.length === 0) {
      showNotification('未選取任何操作目標 (主航點 / 副航點)', 'warning');
      return;
    }
    targetCols.forEach(idx => closeWeatherCard(idx));
    showNotification(`已關閉 ${targetCols.length} 個天氣卡`, 'success', 1500);
  });

  btnToggleGrid?.addEventListener('click', () => {
    const targetCols = getCollectiveIndices();
    if (targetCols.length === 0) {
      showNotification('未選取任何操作目標', 'warning');
      return;
    }
    let firstOpenIdx = -1;
    let firstOpenMode = null;
    for (const idx of targetCols) {
      if (_wcStates.has(idx)) {
        firstOpenIdx = idx;
        firstOpenMode = _wcStates.get(idx);
        break;
      }
    }
    if (_wcTiledMode && firstOpenMode === 'full') {
      collapseFromTiledMode(firstOpenIdx >= 0 ? firstOpenIdx : (targetCols[0] ?? -1), { explicitTargets: targetCols });
    } else if (firstOpenMode === 'full') {
      const entered = enterWeatherCardTiledMode(firstOpenIdx >= 0 ? firstOpenIdx : (targetCols[0] ?? -1), { explicitTargets: targetCols });
      if (!entered) setWeatherCardModeForTargets(targetCols, 'compact', targetCols[0] ?? -1);
    } else {
      setWeatherCardModeForTargets(targetCols, 'full', targetCols[0] ?? -1);
    }
    showNotification(`已切換 ${targetCols.length} 個天氣卡模式`, 'success', 1500);
  });

  syncCollectiveLock();
  updateMapWeatherIconVisibility();
}

/**
 * Get weather-column indices for collective operations.
 * If pivotIdx is provided, it handles "各自集體操作" logic when collectiveAll is false.
 */
function getCollectiveIndices(pivotIdx = -1) {
  if (pivotIdx === -1) {
    // Global call (e.g. from side panel buttons)
    const indices = [];
    weatherPoints.forEach((pt, i) => {
      // Skip points whose icon type is hidden
      if (!isPointIconVisible(i)) return;
      if (collectiveAll) {
        indices.push(i);
      } else {
        // Include both outbound and return-leg waypoints in "Marked Points" collective operation
        if (pt.isWaypoint && collectiveMarked) indices.push(i);
        if (!pt.isWaypoint && collectiveIntermediate) indices.push(i);
      }
    });
    return indices;
  }

  // Pivot-based call (from card/badge interaction)
  if (collectiveAll) {
    return weatherPoints.map((_, i) => i).filter(i => isPointIconVisible(i));
  }

  const pt = weatherPoints[pivotIdx];
  if (!pt) return [pivotIdx];

  const isMarked = pt.isWaypoint;
  const isIntermediate = !pt.isWaypoint;

  if (isMarked && collectiveMarked) {
    return weatherPoints.map((p, i) => (p.isWaypoint) ? i : -1).filter(idx => idx !== -1).filter(i => isPointIconVisible(i));
  }
  if (isIntermediate && collectiveIntermediate) {
    return weatherPoints.map((p, i) => (!p.isWaypoint) ? i : -1).filter(idx => idx !== -1).filter(i => isPointIconVisible(i));
  }

  return [pivotIdx];
}

// =========== Event Listeners ===========

// 在手機與平板預設收合側邊欄
if (window.innerWidth <= 1024) {
  sidePanel.classList.remove('open');
}

// Theme Toggle
const iconMoon = document.getElementById('icon-moon');
const iconSun = document.getElementById('icon-sun');

function updateMapWeatherIconVisibility() {
  const mapContainer = document.getElementById('map');
  if (!mapContainer) return;
  mapContainer.classList.toggle('hide-wp-weather', !showWpIcon);
  mapContainer.classList.toggle('hide-im-weather', !showImIcon);
  // Close weather cards for points whose icon type is now hidden
  if (weatherPoints && weatherPoints.length > 0) {
    weatherPoints.forEach((pt, i) => {
      if (!isPointIconVisible(i) && _wcStates.has(i)) {
        closeWeatherCard(i);
      }
    });
  }
  mapManager._scheduleMobileMarkerDeclutter?.();
  updateElevationMarkers();
}

/**
 * Check if a weather point's icon is currently visible based on the
 * "Show Waypoint Weather Icons" / "Show Intermediate Weather Icons" toggles.
 */
function isPointIconVisible(colIdx) {
  const pt = weatherPoints[colIdx];
  if (!pt) return false;
  if (pt.isWaypoint) return showWpIcon;
  return showImIcon;
}

const PANEL_WIDTH_DEFAULT = 380;
const PANEL_WIDTH_MIN = 300;
const PANEL_WIDTH_MAX = 560;
const PANEL_WIDTH_STEP = 40;

function clampPanelWidth(width) {
  return Math.max(PANEL_WIDTH_MIN, Math.min(PANEL_WIDTH_MAX, width));
}

function getCurrentPanelWidth() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--panel-width');
  return parseInt(raw, 10) || PANEL_WIDTH_DEFAULT;
}

function applySidePanelWidth(width, persist = true) {
  const nextWidth = clampPanelWidth(width);
  document.documentElement.style.setProperty('--panel-width', `${nextWidth}px`);
  if (persist) {
    localStorage.setItem(LS_PANEL_WIDTH_KEY, String(nextWidth));
  }
  requestAnimationFrame(() => {
    mapManager?.map?.invalidateSize?.({ animate: false, pan: false });
    elevationProfile?.chart?.resize?.();
  });
}

function loadSidePanelWidth() {
  const savedWidth = parseInt(localStorage.getItem(LS_PANEL_WIDTH_KEY) || '', 10);
  if (Number.isFinite(savedWidth)) {
    applySidePanelWidth(savedWidth, false);
  }
}

loadSidePanelWidth();

function returnToRouteAfterPanelUpdate({ closePanel = false } = {}) {
  if (closePanel) {
    sidePanel?.classList.remove('open');
  }

  requestAnimationFrame(() => {
    mapManager?.map?.invalidateSize?.({ animate: false, pan: false });
    requestAnimationFrame(() => mapManager?.fitToRoute?.());
  });
}

const tvIconMoon = document.getElementById('tv-icon-moon');
const tvIconSun = document.getElementById('tv-icon-sun');

function updateThemeIcons() {
  const isLight = document.documentElement.classList.contains('light-theme');
  mapManager?.setTileTheme?.(isLight ? 'light' : 'dark');
  elevationProfile?.refreshTheme?.();
  // Toolbar (homepage) + 3D viewer theme buttons share the same moon/sun pair.
  [[iconMoon, iconSun], [tvIconMoon, tvIconSun]].forEach(([moon, sun]) => {
    if (moon) moon.style.display = isLight ? 'none' : 'block';
    if (sun) sun.style.display = isLight ? 'block' : 'none';
  });

  // Update Logos
  const suffix = isLight ? '' : '_dark';
  document.querySelectorAll('.owl-logo-simple').forEach(img => {
    img.src = `./simple_owl_cursor${suffix}.svg`;
  });
  document.querySelectorAll('.owl-logo-mapping').forEach(img => {
    img.src = `./mapping_owl_cursor${suffix}.svg`;
  });
  document.querySelectorAll('.loading-icon img').forEach(img => {
    img.src = `./mapping_owl_cursor${suffix}.svg`;
  });

  // Update Favicon (Optional but nice)
  const favicon = document.querySelector('link[rel="icon"]');
  if (favicon) {
    favicon.href = `./favicon${suffix}.svg`;
  }
}
// Day/night UI style toggle, shared by the homepage toolbar and the 3D viewer
// toolbar so both stay in sync with the same `light-theme` class + persistence.
function toggleAppTheme() {
  const isLight = document.documentElement.classList.toggle('light-theme');
  localStorage.setItem(LS_THEME_KEY, isLight ? 'light' : 'dark');
  updateThemeIcons();
}
// 初始設定 Icon
updateThemeIcons();
btnToggleTheme?.addEventListener('click', toggleAppTheme);

function updateHandednessUI(recalcCenter = true) {
  const isLeft = document.documentElement.classList.contains('left-handed');
  mapManager?.setHandedness?.(isLeft ? 'left' : 'right');
  if (btnToggleHandedness) {
    const modeLabel = t(isLeft ? '左手版' : '右手版');
    const titleText = `${t('切換左右手介面')}（${modeLabel}）`;
    btnToggleHandedness.setAttribute('aria-pressed', isLeft ? 'true' : 'false');
    btnToggleHandedness.setAttribute('title', titleText);
    btnToggleHandedness.setAttribute('aria-label', titleText);
  }
  if (recalcCenter) {
    updateMapCenterVariables?.();
  }
}

function toggleAppHandedness() {
  const isLeft = document.documentElement.classList.toggle('left-handed');
  try {
    localStorage.setItem(LS_HANDEDNESS_KEY, isLeft ? 'left' : 'right');
  } catch (_) { }
  updateHandednessUI(true);
}

updateHandednessUI(false);
btnToggleHandedness?.addEventListener('click', toggleAppHandedness);
// The 3D viewer's day/night toggle is wired further down, after its element refs.

btnTogglePanel.addEventListener('click', () => sidePanel.classList.toggle('open'));

let bottomPanelReady = false;
// =========== 3D Terrain Viewer controller (extracted to src/app/terrainViewerController.js) ===========
const terrainViewerController = createTerrainViewerController({
  PANEL_WIDTH_STEP,
  _escapeHtml,
  get allAlternatives() { return allAlternatives; },
  set allAlternatives(v) { allAlternatives = v; },
  applySidePanelWidth,
  get autoFetchCatchment() { return autoFetchCatchment; },
  autoFetchWeather,
  beginRouteWeatherBusyTask,
  hasActiveLongComputeTask,
  setTerrainBuildActive,
  showLongComputeBusyNotice,
  get bottomPanelReady() { return bottomPanelReady; },
  set bottomPanelReady(v) { bottomPanelReady = v; },
  btnPanelNarrow,
  btnPanelWiden,
  buildDefaultRouteName,
  captureFavorite,
  get catchmentEnabled() { return catchmentEnabled; },
  closeRadialMenu,
  get currentElevations() { return currentElevations; },
  get currentRouteCoords() { return currentRouteCoords; },
  get currentRouteSpeedSegments() { return currentRouteSpeedSegments; },
  set currentRouteSpeedSegments(v) { currentRouteSpeedSegments = v; },
  elevationProfile,
  get favoriteExportRequestSeq() { return favoriteExportRequestSeq; },
  set favoriteExportRequestSeq(v) { favoriteExportRequestSeq = v; },
  get favorites() { return favorites; },
  set favorites(v) { favorites = v; },
  findSavedCurrentRoute,
  getCatchmentFor,
  getCurrentPanelWidth,
  getSavedWeatherCells,
  getWaypointLabel,
  handleAddFavorite,
  hasRouteWeatherBusyTasks,
  get importedIntermediatePoints() { return importedIntermediatePoints; },
  get importedTrackMode() { return importedTrackMode; },
  get importedWaypointMeta() { return importedWaypointMeta; },
  isAbortError,
  get isProcessing() { return isProcessing; },
  get isWeatherFetching() { return isWeatherFetching; },
  get lastGpsLatLng() { return lastGpsLatLng; },
  loadFavorite,
  mapManager,
  get oLoopMode() { return oLoopMode; },
  open3dForFavorite,
  get paceParams() { return paceParams; },
  pausableLoadRuns,
  registerPausableLoad,
  get renderCatchmentPanel() { return renderCatchmentPanel; },
  restoreImportedTrack,
  get roundTripMode() { return roundTripMode; },
  routeEngine,
  get selectedAltIndex() { return selectedAltIndex; },
  set selectedAltIndex(v) { selectedAltIndex = v; },
  setCurrentRouteData,
  get showImIcon() { return showImIcon; },
  showNotification,
  get showWpIcon() { return showWpIcon; },
  sidePanel,
  get speedActivity() { return speedActivity; },
  statAscent,
  statDistance,
  get syncCatchmentBasins() { return syncCatchmentBasins; },
  toggleAppTheme,
  unparkLoadRun,
  waitForFavoriteRouteReady,
  waitIfLoadPaused,
  get waypointCumDistM() { return waypointCumDistM; },
  get waypointGradColors() { return waypointGradColors; },
  waypointsMatch,
  get weatherPoints() { return weatherPoints; },
});
const {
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
} = terrainViewerController;

// =========== 瀏覽防誤觸鎖定 (Browse Lock) ===========
let browseLocked = (() => {
  try { return localStorage.getItem(LS_BROWSE_LOCK_KEY) === '1'; }
  catch { return false; }
})();
let browseLockNoticeAt = 0;
let browseLockAttentionTimer = null;

function syncBrowseLockUi() {
  if (typeof mapManager !== 'undefined' && mapManager) {
    mapManager.setBrowseLocked(browseLocked);
  }
  document.body.classList.toggle('browse-locked', browseLocked);
  if (btnBrowseLock) {
    btnBrowseLock.setAttribute('aria-pressed', browseLocked ? 'true' : 'false');
    const label = translatePhrase(browseLocked ? '解除防誤觸鎖定' : '瀏覽防誤觸鎖定');
    btnBrowseLock.title = label;
    btnBrowseLock.setAttribute('aria-label', label);
  }
}

function setBrowseLocked(locked, { persist = true, notify = false } = {}) {
  browseLocked = !!locked;
  if (persist) {
    try { localStorage.setItem(LS_BROWSE_LOCK_KEY, browseLocked ? '1' : '0'); }
    catch (_) { }
  }
  syncBrowseLockUi();
  platform.vibrate(browseLocked ? 25 : 15);
  if (notify) {
    showNotification(
      browseLocked ? '已開啟防誤觸鎖定（僅供瀏覽地圖）' : '已解除防誤觸鎖定',
      browseLocked ? 'info' : 'success',
      1800,
    );
  }
}

function showBrowseLockedNotice() {
  const now = Date.now();
  if (btnBrowseLock) {
    btnBrowseLock.classList.remove('is-attention');
    // Force reflow so rapid taps replay the shake animation.
    void btnBrowseLock.offsetWidth;
    btnBrowseLock.classList.add('is-attention');
    if (browseLockAttentionTimer) clearTimeout(browseLockAttentionTimer);
    browseLockAttentionTimer = setTimeout(() => {
      btnBrowseLock.classList.remove('is-attention');
      browseLockAttentionTimer = null;
    }, 500);
  }
  if (now - browseLockNoticeAt < 1500) return;
  browseLockNoticeAt = now;
  showNotification('防誤觸鎖定中，請先點左側鎖定鈕解除', 'warning', 2000);
}

btnBrowseLock?.addEventListener('click', () => {
  setBrowseLocked(!browseLocked, { notify: true });
});

// =========== GPS 持續跟隨模式 (GPS Follow) ===========
// 'off' | 'follow' | 'locate'
let gpsFollowMode = 'off';
let stopGpsWatch = null;
let gpsFirstFixPending = false;
let gpsInitialBusyTask = null;
let gpsWatchSeq = 0;

function syncGpsFollowUi() {
  if (!btnMyLocation) return;
  btnMyLocation.dataset.gpsMode = gpsFollowMode;
  btnMyLocation.setAttribute('aria-pressed', gpsFollowMode !== 'off' ? 'true' : 'false');
  const labelKey = gpsFollowMode === 'follow'
    ? 'GPS 持續跟隨中（點擊停止）'
    : gpsFollowMode === 'locate'
      ? 'GPS 定位中（點擊恢復跟隨）'
      : 'GPS 定位／持續跟隨';
  const label = translatePhrase(labelKey);
  btnMyLocation.title = label;
  btnMyLocation.setAttribute('aria-label', label);
}

function endGpsInitialBusyTask() {
  if (gpsInitialBusyTask) {
    gpsInitialBusyTask.end();
    gpsInitialBusyTask = null;
  }
}

function stopGpsFollow({ silent = false } = {}) {
  const wasActive = gpsFollowMode !== 'off' || stopGpsWatch !== null;
  gpsWatchSeq += 1;
  if (stopGpsWatch) {
    try { stopGpsWatch(); } catch (_) { }
    stopGpsWatch = null;
  }
  endGpsInitialBusyTask();
  gpsFollowMode = 'off';
  gpsFirstFixPending = false;
  mapManager.setGpsTrackingVisual(false);
  mapManager.clearGpsAccuracyCircle();
  syncGpsFollowUi();
  if (wasActive && !silent) {
    showNotification('已停止 GPS 持續跟隨', 'info', 1500);
  }
}

function detachGpsFollowIfActive() {
  if (gpsFollowMode !== 'follow') return;
  gpsFollowMode = 'locate';
  syncGpsFollowUi();
}

function startGpsFollow() {
  if (stopGpsWatch) {
    try { stopGpsWatch(); } catch (_) { }
    stopGpsWatch = null;
  }
  endGpsInitialBusyTask();
  const seq = ++gpsWatchSeq;
  gpsFollowMode = 'follow';
  gpsFirstFixPending = true;
  mapManager.setGpsTrackingVisual(true);
  syncGpsFollowUi();

  // A cold GPS fix takes tens of seconds; display-only ('none') because panning
  // the map to the user touches nothing the route or weather tasks own.
  gpsInitialBusyTask = beginRouteWeatherBusyTask({
    title: '正在定位', detail: '等待 GPS 訊號...', lockScope: 'none', exclusive: false,
  });

  stopGpsWatch = platform.watchPosition(
    (pos) => {
      if (seq !== gpsWatchSeq || gpsFollowMode === 'off') return;
      const lat = pos?.coords?.latitude;
      const lng = pos?.coords?.longitude;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const rawAcc = pos?.coords?.accuracy;
      const accuracy = Number.isFinite(rawAcc) ? rawAcc : null;
      const isFirst = gpsFirstFixPending;
      gpsFirstFixPending = false;
      endGpsInitialBusyTask();
      mapManager.updateGpsPosition(lat, lng, accuracy, {
        pan: gpsFollowMode === 'follow',
        preservePopups: !isFirst,
        isFirstFix: isFirst,
      });
      if (isFirst) {
        showNotification('已開啟 GPS 持續跟隨', 'success', 1800);
      }
    },
    (err) => {
      if (seq !== gpsWatchSeq) return;
      console.warn('Failed to watch current location:', err);
      endGpsInitialBusyTask();
      const shouldStop = err?.code === 1 || gpsFirstFixPending || !navigator.geolocation;
      if (shouldStop) {
        stopGpsFollow({ silent: true });
        showLocationPermissionHelp();
        showNotification('無法取得目前位置，請確認定位權限已開啟', 'error');
      }
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 3000,
    },
  );
}

btnMyLocation?.addEventListener('click', () => {
  if (gpsFollowMode === 'off') {
    startGpsFollow();
    return;
  }
  if (gpsFollowMode === 'locate') {
    gpsFollowMode = 'follow';
    syncGpsFollowUi();
    if (lastGpsLatLng) {
      mapManager.map.panTo(lastGpsLatLng, { animate: true, duration: 0.45 });
    }
    showNotification('已恢復 GPS 持續跟隨', 'info', 1500);
    return;
  }
  stopGpsFollow();
});

window.addEventListener('beforeunload', () => stopGpsFollow({ silent: true }));

// =========== 地圖離線狀態徽章 (Map Offline Badge) ===========
function updateMapOfflineBadge() {
  if (!mapOfflineBadge) return;
  const textEl = mapOfflineBadge.querySelector('.map-offline-badge-text');
  const isOnline = offlineManager.isOnline !== false;
  const cachedTiles = Number(offlineManager.cachedTileCount || 0);
  const layerInfo = mapManager.getCurrentLayerInfo?.();
  const isOfflineLayer = Boolean(layerInfo?.name?.startsWith('offline:'));
  const offlineName = layerInfo?.offlineMapSource?.name || '';

  const manageLabel = translatePhrase('開啟離線地圖管理');
  mapOfflineBadge.setAttribute('aria-label', manageLabel);

  if (isOnline && !isOfflineLayer) {
    mapOfflineBadge.classList.add('hidden');
    mapOfflineBadge.dataset.offlineState = 'online';
    mapOfflineBadge.title = manageLabel;
    return;
  }

  let state = 'offline-no-cache';
  let label = translatePhrase('離線 · 無快取');
  let title = manageLabel;

  if (isOnline && isOfflineLayer) {
    state = 'offline-map';
    const base = translatePhrase('離線底圖');
    label = offlineName ? `${base} · ${offlineName}` : base;
    title = `${label} — ${manageLabel}`;
  } else if (!isOnline && isOfflineLayer) {
    state = 'offline-ready';
    const offlinePrefix = translatePhrase('離線');
    label = `${offlinePrefix} · ${offlineName || translatePhrase('離線底圖')}`;
    title = `${label} — ${manageLabel}`;
  } else if (!isOnline && cachedTiles > 0) {
    state = 'offline-cached';
    label = translatePhrase('離線 · 已快取圖磚');
    title = `${translatePhrase(`快取瓦片：${cachedTiles} 個`)} — ${manageLabel}`;
  } else {
    title = `${label} — ${manageLabel}`;
  }

  mapOfflineBadge.dataset.offlineState = state;
  if (textEl) textEl.textContent = label;
  mapOfflineBadge.title = title;
  mapOfflineBadge.classList.remove('hidden');
}

document.addEventListener('mapping-elf:offline-status-changed', updateMapOfflineBadge);
mapOfflineBadge?.addEventListener('click', () => openRouteLibrary('offline'));

// =========== 環狀功能選單 (Radial Features Menu) ===========
const radialOverlay = document.getElementById('radial-menu-overlay');
const radialContainer = document.getElementById('radial-menu-container');
const btnFeaturesMenu = document.getElementById('btn-features-menu');
const btnRadialCenter = document.getElementById('btn-radial-center');
const radialBackdrop = document.getElementById('radial-menu-backdrop');

function isRadialMenuOpen() {
  return radialOverlay?.classList.contains('open') || false;
}

function hasActiveFeaturePanel() {
  const mp = document.getElementById('measure-panel');
  const sp = document.getElementById('shape-panel');
  const stp = document.getElementById('star-panel');
  const wp = document.getElementById('weather-panel');
  const cp = document.getElementById('catchment-panel');
  return (!mp?.classList.contains('hidden')) ||
    (!sp?.classList.contains('hidden')) ||
    (!stp?.classList.contains('hidden')) ||
    (!wp?.classList.contains('hidden')) ||
    (!cp?.classList.contains('hidden'));
}

function closeAllFeaturePanels() {
  if (typeof setMeasureActive === 'function' && !document.getElementById('measure-panel')?.classList.contains('hidden')) {
    setMeasureActive(false);
  }
  if (typeof setShapeActive === 'function' && !document.getElementById('shape-panel')?.classList.contains('hidden')) {
    setShapeActive(false);
  }
  if (typeof setStarActive === 'function' && !document.getElementById('star-panel')?.classList.contains('hidden')) {
    setStarActive(false);
  }
  if (typeof setWeatherPanelActive === 'function' && !document.getElementById('weather-panel')?.classList.contains('hidden')) {
    setWeatherPanelActive(false);
  }
  if (typeof setCatchmentPanelActive === 'function' && !document.getElementById('catchment-panel')?.classList.contains('hidden')) {
    setCatchmentPanelActive(false);
  }
}

// Floating UI (map action buttons, centred 功能面板, 環狀選單) yields to the bottom
// panel through --bottom-panel-offset instead of its real height: a fully
// expanded panel would otherwise shove them off the top of the screen. The panel
// paints below them (z:200), so overlapping it is the safe failure mode.
const BOTTOM_PANEL_CLEARANCE = 300;
function bottomPanelLayoutOffset(panelH) {
  const toolbarH = document.querySelector('.toolbar')?.offsetHeight || 0;
  const clearance = window.innerHeight >= 600 ? 360 : BOTTOM_PANEL_CLEARANCE;
  return Math.max(0, Math.min(panelH, window.innerHeight - toolbarH - clearance));
}

function updateMapCenterVariables() {
  const mapEl = document.getElementById('map');
  if (!mapEl) return;
  const rect = mapEl.getBoundingClientRect();
  let cx = Math.round(rect.left + rect.width / 2);
  let cy = Math.round(rect.top + rect.height / 2);

  const selectedWp = mapManager?.getSelectedWaypoint?.();
  if (selectedWp && mapManager.map) {
    try {
      const pt = mapManager.map.latLngToContainerPoint(selectedWp);
      if (pt && pt.x >= 0 && pt.x <= rect.width && pt.y >= 0 && pt.y <= rect.height) {
        cx = Math.round(rect.left + pt.x);
        cy = Math.round(rect.top + pt.y);
      }
    } catch (_) { }
  }

  // Keep the centre inside the band the floating panels may centre in. With the
  // 分割線 dragged near the toolbar the map rect is a sliver, and a panel centred
  // on it hangs off the top of the screen, close X included.
  const toolbarH = document.querySelector('.toolbar')?.offsetHeight || 0;
  const panelH = document.getElementById('bottom-panel')?.offsetHeight || 0;
  const bandBottom = Math.max(toolbarH + 2, window.innerHeight - bottomPanelLayoutOffset(panelH));
  // Half of the tallest panel that has to fit, or half the band when it is
  // shorter than that — in a cramped band the centre is the only safe spot.
  const half = Math.min(200, (bandBottom - toolbarH) / 2);
  cy = Math.round(Math.min(Math.max(cy, toolbarH + half), bandBottom - half));

  document.documentElement.style.setProperty('--map-center-x', `${cx}px`);
  document.documentElement.style.setProperty('--map-center-y', `${cy}px`);
  if (radialContainer) {
    radialContainer.style.setProperty('--radial-center-x', `${cx}px`);
    radialContainer.style.setProperty('--radial-center-y', `${cy}px`);
  }
}

function updateRadialMenuPosition() {
  updateMapCenterVariables();
}

function openRadialMenu() {
  if (!radialOverlay) return;
  updateRadialMenuPosition();
  radialOverlay.classList.remove('hidden');
  void radialOverlay.offsetWidth;
  radialOverlay.classList.add('open');
  document.body.classList.add('radial-menu-active');
  radialOverlay.setAttribute('aria-hidden', 'false');
  btnFeaturesMenu?.setAttribute('aria-expanded', 'true');
}

function closeRadialMenu() {
  if (!radialOverlay) return;
  radialOverlay.classList.remove('open');
  document.body.classList.remove('radial-menu-active');
  radialOverlay.setAttribute('aria-hidden', 'true');
  btnFeaturesMenu?.setAttribute('aria-expanded', 'false');
}

function toggleRadialMenu() {
  if (isRadialMenuOpen()) {
    closeRadialMenu();
    return;
  }
  if (hasActiveFeaturePanel()) {
    closeAllFeaturePanels();
    return;
  }
  openRadialMenu();
}

function syncFeaturesMenuState() {
  const isAnyActive = hasActiveFeaturePanel();
  btnFeaturesMenu?.setAttribute('aria-pressed', String(isAnyActive));
  btnFeaturesMenu?.classList.toggle('has-active-feature', isAnyActive);
  document.body.classList.toggle('feature-panel-active', isAnyActive);
}

btnFeaturesMenu?.addEventListener('click', toggleRadialMenu);
btnRadialCenter?.addEventListener('click', closeRadialMenu);
radialBackdrop?.addEventListener('click', closeRadialMenu);

window.addEventListener('resize', () => {
  updateMapCenterVariables();
  if (_wcTiledMode) {
    const highlighted = document.querySelector('#weather-card-tiled-layer .weather-card.is-highlighted');
    const activeCol = highlighted ? Number(highlighted.dataset.colIdx) : mapManager.getTiledWeatherCardIndices()[0];
    if (Number.isInteger(activeCol)) {
      requestAnimationFrame(() => mapManager.scrollTiledWeatherCardIntoView(activeCol, 'auto'));
    }
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!e.defaultPrevented && closeTerrainTopLayerOrExit()) {
      return;
    }
    if (isRadialMenuOpen()) {
      closeRadialMenu();
    } else if (hasActiveFeaturePanel()) {
      closeAllFeaturePanels();
    } else if (isMapSearchBarOpen()) {
      closeMapSearchBar();
    }
  }
});

// =========== 天氣資訊 / 集水區 feature panels ===========
// Map-corner tools next to 量測工具 / 繪圖板 / 魔法陣 (they share the corner, so
// opening any one closes the rest). The panels own the weather / catchment
// settings; the waypoint info card's detail stays locked until the matching
// feature is enabled AND loaded (see cardDetailUnlocked).
const weatherPanel = document.getElementById('weather-panel');
const catchmentPanel = document.getElementById('catchment-panel');
const btnWeatherTool = document.getElementById('btn-weather-tool');
const btnCatchmentTool = document.getElementById('btn-catchment-tool');

function setWeatherPanelActive(active) {
  if (!weatherPanel) return;
  if (active) {
    updateMapCenterVariables();
    setMeasureActive(false);
    setShapeActive(false);
    setStarActive(false);
    setCatchmentPanelActive(false);
  }
  weatherPanel.classList.toggle('hidden', !active);
  btnWeatherTool?.setAttribute('aria-pressed', String(active));
  syncFeaturesMenuState();
}

function setCatchmentPanelActive(active) {
  if (!catchmentPanel) return;
  if (active) {
    updateMapCenterVariables();
    setMeasureActive(false);
    setShapeActive(false);
    setStarActive(false);
    setWeatherPanelActive(false);
  }
  catchmentPanel.classList.toggle('hidden', !active);
  btnCatchmentTool?.setAttribute('aria-pressed', String(active));
  syncFeaturesMenuState();
}

// Called by the other corner tools when they open.
function closeFeaturePanels() {
  setWeatherPanelActive(false);
  setCatchmentPanelActive(false);
}

btnWeatherTool?.addEventListener('click', () => {
  const opening = weatherPanel?.classList.contains('hidden');
  setWeatherPanelActive(opening);
  if (opening) {
    const selectedWp = mapManager.getSelectedWaypoint?.();
    if (selectedWp && mapManager.highlightedWpIndex >= 0) {
      const isReturn = !!mapManager.highlightedIsReturn;
      const colIdx = weatherPoints.findIndex(p => p.isWaypoint && p.wpIndex === mapManager.highlightedWpIndex && !!p.isReturn === isReturn);
      if (colIdx >= 0) {
        setBottomPanelView('weather');
        highlightPoint(colIdx, false, { centerMap: false });
      }
    }
  }
  closeRadialMenu();
});
btnCatchmentTool?.addEventListener('click', () => {
  const opening = catchmentPanel?.classList.contains('hidden');
  setCatchmentPanelActive(opening);
  if (opening && catchmentEnabled) {
    const selectedWp = mapManager.getSelectedWaypoint?.();
    if (selectedWp && mapManager.highlightedWpIndex >= 0) {
      runCatchment(selectedWp[0], selectedWp[1]);
      const isReturn = !!mapManager.highlightedIsReturn;
      const colIdx = weatherPoints.findIndex(p => p.isWaypoint && p.wpIndex === mapManager.highlightedWpIndex && !!p.isReturn === isReturn);
      if (colIdx >= 0) {
        setBottomPanelView('catchment');
        highlightWeatherColumn(colIdx);
        centerWeatherColumn(colIdx);
      }
    }
  }
  closeRadialMenu();
});
document.getElementById('btn-weather-close')?.addEventListener('click', () => setWeatherPanelActive(false));
document.getElementById('btn-catchment-close')?.addEventListener('click', () => setCatchmentPanelActive(false));

// =========== F2: 2D map measurement tools ===========
// Two modes share one panel + Leaflet overlay layer:
//   segment — click two points; snap each to the planned track and report the
//             along-track distance plus asc/ descent between them.
//   area    — click any number of free points; report the cumulative straight-
//             line length and, from 3 points on, the enclosed polygon area.
const measurePanel = document.getElementById('measure-panel');
const measureHintEl = document.getElementById('measure-hint');
const measureReadoutEl = document.getElementById('measure-readout');
const btnMeasureTool = document.getElementById('btn-measure-tool');
let measureMode = 'segment';
let measurePoints = [];            // clicked [lat, lng] points (raw)
let measureLayer = null;           // L.layerGroup on the map
let catchmentAbort = null;         // AbortController for the in-flight DEM fetch
let catchmentToken = 0;            // guards against a stale async result landing
let catchmentEnvAbort = null;      // AbortController for the weather+hydrology fetch
let catchmentEnvToken = 0;         // guards a stale env result (geometry or time changed)
let catchmentLast = null;          // { lat, lng, result } — geometry kept for re-eval on time change
let catchmentDate = '';            // chosen date YYYY-MM-DD, seeded from the weather anchor
let catchmentHour = null;          // chosen hour 0-23, kept for the session
const LS_MEASURE_TOOL_KEY = 'mappingElf_measureTool';
// Saves are inert until the boot restore has read localStorage — the module-level
// setMeasureMode('segment') below would otherwise wipe the saved state first.
let toolStateRestored = false;
let pendingMeasureReplay = null;   // saved segment points waiting for a route to land

function measureTrack() {
  const pts = (elevationProfile?.points && elevationProfile.points.length >= 2)
    ? elevationProfile.points
    : currentRouteCoords;
  return Array.isArray(pts) && pts.length >= 2 ? pts : null;
}

function ensureMeasureLayer() {
  if (!measureLayer) measureLayer = L.layerGroup().addTo(mapManager.map);
  return measureLayer;
}

function clearMeasureOverlay() {
  cancelCatchment();
  measurePoints = [];
  measureLayer?.clearLayers();
  if (measureReadoutEl) measureReadoutEl.innerHTML = '';
  saveMeasureToolState();
}

function measureDot(latlng, label) {
  return L.marker(latlng, {
    icon: L.divIcon({
      className: 'measure-dot-icon',
      html: `<span class="measure-dot">${label ?? ''}</span>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    }),
    interactive: false,
    keyboard: false,
  });
}

// Latitude-corrected planar area (shoelace) in m² — good to <0.5% for the
// city-scale polygons this tool measures.
function polygonAreaM2(pts) {
  if (!Array.isArray(pts) || pts.length < 3) return 0;
  const R = 6371000.785, toRad = Math.PI / 180;
  const lat0 = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cosLat0 = Math.cos(lat0 * toRad);
  const xy = pts.map(([la, ln]) => [ln * toRad * R * cosLat0, la * toRad * R]);
  let a = 0;
  for (let i = 0; i < xy.length; i++) {
    const j = (i + 1) % xy.length;
    a += xy[i][0] * xy[j][1] - xy[j][0] * xy[i][1];
  }
  return Math.abs(a) / 2;
}

function formatArea(m2) {
  if (m2 >= 1e6) return `${(m2 / 1e6).toFixed(2)} km²`;
  if (m2 >= 1e4) return `${(m2 / 1e4).toFixed(2)} ha`;
  return `${Math.round(m2)} m²`;
}

function latLngAtMileage(track, dists, m) {
  if (m <= 0) return track[0];
  const last = dists[dists.length - 1];
  if (m >= last) return track[track.length - 1];
  for (let i = 1; i < track.length; i++) {
    if (dists[i] >= m) {
      const segLen = dists[i] - dists[i - 1] || 1;
      const t = (m - dists[i - 1]) / segLen;
      const a = track[i - 1], b = track[i];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
  }
  return track[track.length - 1];
}

function renderMeasureReadout(rows) {
  if (!measureReadoutEl) return;
  measureReadoutEl.innerHTML = rows.map(([label, value]) =>
    `<div class="mr-row"><span class="mr-label">${label}</span><span class="mr-value">${value}</span></div>`
  ).join('');
}

function computeSegmentMeasure() {
  const track = measureTrack();
  if (!track) { showNotification('先規劃路線再量測軌跡', 'warning'); return; }
  const D = elevationProfile?.distances || [];
  const E = elevationProfile?.elevations || [];
  const aligned = D.length === track.length;
  const m1r = projectMileage(track, measurePoints[0], 0);
  const m2r = projectMileage(track, measurePoints[1], 0);
  const lo = Math.min(m1r.mileage, m2r.mileage);
  const hi = Math.max(m1r.mileage, m2r.mileage);
  const pLo = latLngAtMileage(track, aligned ? D : cumulativeDistances(track), lo);
  const pHi = latLngAtMileage(track, aligned ? D : cumulativeDistances(track), hi);

  // Ascent / descent between the two mileages, sampled at the enclosed vertices.
  let asc = 0, desc = 0;
  if (aligned && E.length === track.length && elevationProfile._interpolateElevAtCumM) {
    const samples = [elevationProfile._interpolateElevAtCumM(lo)];
    for (let i = 0; i < D.length; i++) if (D[i] > lo && D[i] < hi) samples.push(E[i]);
    samples.push(elevationProfile._interpolateElevAtCumM(hi));
    for (let i = 1; i < samples.length; i++) {
      const d = samples[i] - samples[i - 1];
      if (d > 0) asc += d; else desc += d;
    }
  }

  // Highlight the track slice between the two snapped points.
  const dd = aligned ? D : cumulativeDistances(track);
  const slice = [pLo];
  for (let i = 0; i < track.length; i++) if (dd[i] > lo && dd[i] < hi) slice.push(track[i]);
  slice.push(pHi);
  const layer = ensureMeasureLayer();
  layer.clearLayers();
  L.polyline(slice, { color: '#f59e0b', weight: 5, opacity: 0.9 }).addTo(layer);
  measureDot(pLo, 'A').addTo(layer);
  measureDot(pHi, 'B').addTo(layer);

  renderMeasureReadout([
    ['沿軌跡距離', formatDistance(hi - lo)],
    ['直線距離', formatDistance(haversineDistance(pLo, pHi))],
    ['爬升', asc ? '+' + formatElevation(asc) : '—'],
    ['下降', desc ? '−' + formatElevation(Math.abs(desc)) : '—'],
  ]);
}

function computeAreaMeasure() {
  const layer = ensureMeasureLayer();
  layer.clearLayers();
  measurePoints.forEach((p, i) => measureDot(p, String(i + 1)).addTo(layer));
  let straight = 0;
  for (let i = 1; i < measurePoints.length; i++) straight += haversineDistance(measurePoints[i - 1], measurePoints[i]);
  if (measurePoints.length >= 3) {
    L.polygon(measurePoints, { color: '#38bdf8', weight: 3, opacity: 0.9, fillOpacity: 0.12 }).addTo(layer);
  } else if (measurePoints.length === 2) {
    L.polyline(measurePoints, { color: '#38bdf8', weight: 3, opacity: 0.9 }).addTo(layer);
  }
  const rows = [
    ['點數', String(measurePoints.length)],
    ['直線總長', formatDistance(straight)],
  ];
  if (measurePoints.length >= 3) rows.push(['包圍面積', formatArea(polygonAreaM2(measurePoints))]);
  renderMeasureReadout(rows);
}

function cancelCatchment() {
  catchmentToken++;
  if (catchmentBusyRun) {
    catchmentBusyRun.cancelled = true;
    unparkLoadRun(catchmentBusyRun);
    pausableLoadRuns.delete(catchmentBusyRun);
    catchmentBusyRun = null;
  }
  catchmentAbort?.abort();
  catchmentAbort = null;
  if (catchmentBusyTask) {
    catchmentBusyTask.end();
    catchmentBusyTask = null;
  }
  catchmentEnvToken++;
  catchmentEnvAbort?.abort();
  catchmentEnvAbort = null;
  catchmentLast = null;
}

// Smallest-bbox cached 3D-terrain grid whose extent covers the click, so the
// catchment can be computed offline (or when the elevation API is failing).
function findCachedDemAt(lat, lng) {
  const cache = loadTerrainCache();
  let best = null, bestSpan = Infinity;
  for (const key of Object.keys(cache)) {
    const e = cache[key];
    const b = e?.bbox;
    if (!b || !Array.isArray(e.grid)) continue;
    if (lat < b.minLat || lat > b.maxLat || lng < b.minLng || lng > b.maxLng) continue;
    const span = (b.maxLat - b.minLat) + (b.maxLng - b.minLng);
    if (span < bestSpan) { bestSpan = span; best = { grid: e.grid, bbox: b }; }
  }
  return best;
}

// Delineate a catchment, cache-first. The persistent cache (localStorage +
// .melmap) is checked before the expensive DEM fetch + flow analysis, and every
// fresh 'ok' delineation is stored — so both this measure tool and the weather
// cards populate and reuse the same 集水區 暫存.
async function getCatchmentFor(lat, lng, { signal } = {}) {
  const cached = getCatchmentCacheHit(lat, lng);
  if (cached) return cached;
  const result = await computeCatchment(lat, lng, {
    signal,
    offlineDem: findCachedDemAt(lat, lng),
  });
  setCatchmentCacheData(lat, lng, result);   // 'ok' geometry, or a settled 平地
  return result;
}

async function runCatchment(lat, lng) {
  if (!catchmentBusyTask && hasActiveLongComputeTask()) {
    showLongComputeBusyNotice();
    return;
  }
  cancelCatchment();                       // supersede any earlier in-flight run
  const token = catchmentToken;
  const abort = new AbortController();
  catchmentAbort = abort;

  const layer = ensureMeasureLayer();
  layer.clearLayers();
  measurePoints = [[lat, lng]];            // the clicked outlet, for the saved state
  measureDot([lat, lng], '▼').addTo(layer);
  renderMeasureReadout([['提示', '計算集水區中…']]);

  const needsCompute = !getCatchmentCacheHit(lat, lng);
  let busyTask = null;
  let run = null;
  if (needsCompute) {
    busyTask = beginRouteWeatherBusyTask({
      title: '正在計算集水區',
      detail: '計算集水區範圍中…',
      progress: null,
      lockScope: 'none',
    });
    run = {
      id: `mapcatch_${token}`,
      cancelled: false,
      paused: false,
      lockScope: 'none',
      _resume: null,
      busyTask,
      controller: abort,
    };
    catchmentBusyTask = busyTask;
    catchmentBusyRun = run;
    registerPausableLoad(run);
  }

  let result;
  try {
    if (run) await waitIfLoadPaused(run);
    if (token !== catchmentToken || run?.cancelled) return;
    result = await getCatchmentFor(lat, lng, { signal: abort.signal });
  } catch (err) {
    if (token !== catchmentToken || run?.cancelled) return;  // a newer click or cancel took over
    console.warn('Catchment failed:', err);
    result = { status: 'error' };
  } finally {
    if (run) {
      pausableLoadRuns.delete(run);
      if (catchmentBusyRun === run) catchmentBusyRun = null;
    }
    if (busyTask) {
      busyTask.end();
      if (catchmentBusyTask === busyTask) catchmentBusyTask = null;
    }
  }
  if (token !== catchmentToken || run?.cancelled) return;     // stale result — discard silently
  if (catchmentAbort === abort) catchmentAbort = null;

  if (result.status === 'aborted') return;
  // 平地: label the clicked point rather than clearing the tool. Nothing is
  // drawn — there is no divide to draw — but the readout says why.
  if (result.status === 'flat') {
    layer.clearLayers();
    measureDot([lat, lng], '平').addTo(layer);
    renderMeasureReadout([
      ['地形', CATCHMENT_FLAT_LABEL],
      ['說明', CATCHMENT_FLAT_NOTE],
    ]);
    showNotification(CATCHMENT_FLAT_NOTE, 'info');
    saveMeasureToolState();
    return;
  }
  if (result.status === 'error') {
    layer.clearLayers();
    if (measureReadoutEl) measureReadoutEl.innerHTML = '';
    showNotification('海拔資料取得失敗，請稍後再試', 'warning');
    return;
  }
  if (result.status === 'empty' || !result.outer?.length) {
    layer.clearLayers();
    if (measureReadoutEl) measureReadoutEl.innerHTML = '';
    showNotification('此處集水範圍過小', 'info');
    return;
  }

  layer.clearLayers();
  L.polygon([result.outer, ...result.holes], {
    color: '#2563eb', weight: 2, opacity: 0.9,
    fillColor: '#3b82f6', fillOpacity: 0.25,
  }).addTo(layer);
  measureDot(result.outlet, '▼').addTo(layer);

  catchmentLast = { lat, lng, result };
  seedCatchmentDateTime();
  renderCatchmentBase(result);
  loadCatchmentEnv();
  saveMeasureToolState();
  if (result.source === 'cached') showNotification('集水區為近似值（來自已快取地形）', 'info');
  else if (result.touchesBorder) showNotification('集水區可能延伸至分析範圍外', 'info');
}

// Seed the catchment date/hour from the weather anchor (col-0 date+hour, else
// today 08:00) on first use, then keep the user's choice for the session so
// clicking a new point doesn't reset the time. See getTerrainStartMs().
function seedCatchmentDateTime() {
  if (catchmentDate && catchmentHour != null) return;
  const d = new Date(getTerrainStartMs());
  const p2 = (n) => String(n).padStart(2, '0');
  catchmentDate = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  catchmentHour = d.getHours();
}

const CATCHMENT_WEATHER_KEYS = [
  ['weather', '天氣'], ['temp', '溫度'], ['feelsLike', '體感溫度'],
  ['humidity', '濕度'], ['windSpeed', '風速'], ['precipitation', '雨量'], ['precipProb', '降雨機率'],
];

// Weather rows shown inside a weather-CARD's catchment view. Drops weather/溫度/體感
// 溫度 (already in the card header line) and is ordered 雨量/降雨機率/濕度/風速 so it
// reads the same as the minimal weather view; rendered at the TOP of the catchment
// card (above 地形/水文).
const CATCHMENT_CARD_WEATHER_KEYS = [
  ['precipitation', '雨量'], ['precipProb', '降雨機率'], ['humidity', '濕度'], ['windSpeed', '風速'],
];

// Hydrology row count for the "no data" fill fallback; order/labels mirror
// computeHydroIndicators (catchmentHydro.js) — see buildCatchmentSkeletonHtml.
const CATCHMENT_HYDRO_LABELS = ['土壤含水量', '前期降雨', '預估逕流量', '河川流量', '溪水暴漲風險', '土石流風險'];

// Terrain-row labels (order MUST match the terrain[] array saved by saveCatchmentCells:
// area, outlet, then computeGeometryRows → 海拔範圍/平均坡度/主流長度).
const CATCHMENT_TERRAIN_LABELS = ['集水區面積', '出水口海拔', '海拔範圍', '平均坡度', '主流長度'];

// 平地 is an ANSWER, not a failure: the terrain is too level for water to pick a
// direction, so there is no basin to measure. It is marked in the 集水區面積 row
// (the headline number) and saved like any other readout, so the column reads
// 平地 instead of a row of "—" and is never re-fetched hoping for something else.
const CATCHMENT_FLAT_LABEL = '平地';
const CATCHMENT_FLAT_NOTE = '此處為大面積平地，無法判定集水方向';
function buildFlatCatchmentReadout() {
  return {
    status: 'flat',
    terrain: CATCHMENT_TERRAIN_LABELS.map((_, i) => (i === 0 ? CATCHMENT_FLAT_LABEL : '—')),
    hydro: CATCHMENT_HYDRO_LABELS.map(() => '—'),
  };
}
// A saved readout that says all it is ever going to say (basin measured, or 平地).
const isSettledCatchmentReadout = (saved) => saved?.status === 'ok' || saved?.status === 'flat';

// Info-card item explanations (Chinese label → Chinese description). The description
// sentences are registered in i18n PHRASES, so the hover tooltip translates them at
// show-time via translatePhrase(). Labels shared across weather/catchment views map to
// one description. Missing keys simply show no tooltip.
const WC_INFO_TIPS = {
  '天氣': '該時段的天氣狀況與代表圖示',
  '溫度': '該時段的預估氣溫（攝氏）',
  '雨量': '該時段每小時累積降雨量（毫米）',
  '降雨機率': '該時段出現降雨的機率百分比',
  '最高溫': '當日預報的最高氣溫',
  '最低溫': '當日預報的最低氣溫',
  '體感溫度': '綜合氣溫、濕度與風速後的人體實際感受溫度',
  '濕度': '空氣相對濕度百分比',
  '露點': '空氣達到飽和凝結的溫度，愈接近氣溫代表愈潮濕',
  '雲量': '天空被雲層覆蓋的比例',
  '風速': '該時段的平均風速',
  '陣風': '該時段的最大瞬間風速',
  'UV': '紫外線指數，數值愈高愈需加強防曬',
  '能見度': '水平方向可看清物體的最大距離',
  '日照': '當日可照射到陽光的總時數',
  '輻射': '太陽短波輻射強度',
  '日出': '當日太陽升起的時刻',
  '日落': '當日太陽落下的時刻',
  '距離': '沿路線從起點累積到此點的里程',
  '海拔': '此點地面的高程',
  '坐標': '此點的經緯度座標（點擊可複製）',
  '集水區面積': '雨水最終匯流至此出水口的地表範圍面積',
  '出水口海拔': '集水區最低匯流點（出水口）的高程',
  '海拔範圍': '集水區內最低到最高的高程差',
  '平均坡度': '集水區地表的平均傾斜角度',
  '主流長度': '集水區內最長匯流路徑（主河道）的長度',
  '土壤含水量': '根區土壤的水分飽和百分比，愈高愈易形成逕流',
  '前期降雨': '事件前 24／72 小時的累積雨量，反映地表既有濕度',
  '預估逕流量': '依 SCS-CN 法估算此次降雨形成的地表逕流體積',
  '河川流量': '區域河道的模擬流量，以及相對於常態的距平',
  '溪水暴漲風險': '綜合降雨強度、土壤濕度與地形研判的溪水暴漲參考等級（非官方警報）',
  '土石流風險': '依降雨強度—延時門檻與坡度、濕度研判的土石流參考等級（非官方警報）',
};

// ` data-tip="<label>"` when the label has an explanation; '' otherwise. The
// hover controller (installInfoTipController) resolves + translates the text.
function wcTipAttr(label) {
  return WC_INFO_TIPS[label] ? ` data-tip="${label}"` : '';
}

// severity (0-3 | -1 | null) → risk-chip CSS suffix.
function catchmentSevClass(sev) {
  return sev == null ? '' : ['low', 'mid', 'high', 'ext'][sev] || 'na';
}

function catchmentRowsHtml(rows) {
  return rows.map((r) => {
    const chip = r.level
      ? ` <span class="risk-chip risk-${catchmentSevClass(r.severity)}">${r.level}</span>`
      : '';
    return `<div class="mr-row"><span class="mr-label">${r.label}</span>`
      + `<span class="mr-value">${r.value || ''}${chip}</span></div>`;
  }).join('');
}

function catchmentWeatherHtml(data) {
  if (!data) return '<div class="ct-nodata">—</div>';
  return CATCHMENT_WEATHER_KEYS.map(([key, label]) =>
    `<div class="mr-row"><span class="mr-label">${label}</span>`
    + `<span class="mr-value">${getCellValue(data, key)}</span></div>`
  ).join('');
}

// Full readout skeleton for a catchment result: area/outlet + terrain + an
// adjustable date/hour picker + async weather & hydrology sections.
function renderCatchmentBase(result) {
  if (!measureReadoutEl) return;
  const geoRows = computeGeometryRows(result);
  const outletRow = Number.isFinite(result.outletEle)
    ? `<div class="mr-row"><span class="mr-label">出水口海拔</span><span class="mr-value">${formatElevation(result.outletEle)}</span></div>`
    : '';
  const hourOpts = Array.from({ length: 24 }, (_, h) =>
    `<option value="${h}"${h === catchmentHour ? ' selected' : ''}>${String(h).padStart(2, '0')}:00</option>`
  ).join('');

  measureReadoutEl.innerHTML = `
    <div class="ct-sec">
      <div class="mr-row"><span class="mr-label">集水區面積</span><span class="mr-value">${formatArea(result.areaM2)}</span></div>
      ${outletRow}
      ${catchmentRowsHtml(geoRows)}
    </div>
    <div class="ct-time-row">
      <span class="mr-label">時間</span>
      <input type="date" id="ct-date" class="ct-date-input" value="${catchmentDate}">
      <select id="ct-hour" class="ct-hour-select">${hourOpts}</select>
    </div>
    <div class="mr-section">天氣</div>
    <div class="ct-sec" id="ct-weather"><div class="ct-loading progress-inline">載入天氣與水文中…</div></div>
    <div class="mr-section">水文</div>
    <div class="ct-sec" id="ct-hydro"><div class="ct-loading progress-inline">載入天氣與水文中…</div></div>
    <div class="ct-disclaimer">水文指標為粗略估算，僅供參考</div>`;

  const onChange = () => {
    const dv = document.getElementById('ct-date')?.value;
    const hv = parseInt(document.getElementById('ct-hour')?.value ?? '', 10);
    if (dv) catchmentDate = dv;
    if (Number.isFinite(hv)) catchmentHour = hv;
    loadCatchmentEnv();
    saveMeasureToolState();
  };
  document.getElementById('ct-date')?.addEventListener('change', onChange);
  document.getElementById('ct-hour')?.addEventListener('change', onChange);
}

function setCatchmentSectionsLoading() {
  for (const id of ['ct-weather', 'ct-hydro']) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '<div class="ct-loading progress-inline">載入天氣與水文中…</div>';
  }
}

// Fetch weather (existing service) + hydrology (new module) for the catchment at
// the chosen time and render both sections. Token-guarded so a superseded fetch
// (new point clicked, or time changed again) never lands stale (INC race rule).
async function loadCatchmentEnv() {
  if (!catchmentLast) return;
  catchmentEnvToken++;
  const token = catchmentEnvToken;
  catchmentEnvAbort?.abort();
  catchmentEnvAbort = new AbortController();
  const { lat, lng } = catchmentLast;
  const dateStr = catchmentDate, hour = catchmentHour;
  setCatchmentSectionsLoading();

  const swallow = (err) => {
    if (err?.name === 'AbortError') throw err;
    console.warn('Catchment env fetch failed:', err?.message);
    return null;
  };

  let weatherData = null, hydroEnv = null;
  try {
    [weatherData, hydroEnv] = await Promise.all([
      weatherService.getWeatherAtPoint(lat, lng, dateStr, hour, { signal: catchmentEnvAbort.signal }).catch(swallow),
      fetchHydroData(lat, lng, dateStr, hour, { signal: catchmentEnvAbort.signal }).catch(swallow),
    ]);
  } catch (err) {
    if (token !== catchmentEnvToken) return;   // superseded — discard silently
  }
  if (token !== catchmentEnvToken) return;
  catchmentEnvAbort = null;

  const wEl = document.getElementById('ct-weather');
  const hEl = document.getElementById('ct-hydro');
  if (wEl) wEl.innerHTML = catchmentWeatherHtml(weatherData);
  if (hEl) {
    hEl.innerHTML = (hydroEnv && hydroEnv.available)
      ? catchmentRowsHtml(computeHydroIndicators(catchmentLast.result, hydroEnv))
      : '<div class="ct-nodata">此日期無水文資料</div>';
  }
}

function handleMeasureClick(lat, lng) {
  if (measureMode === 'catchment') {
    runCatchment(lat, lng);
    return;
  }
  if (measureMode === 'segment') {
    if (!measureTrack()) { showNotification('先規劃路線再量測軌跡', 'warning'); return; }
    if (measurePoints.length >= 2) measurePoints = [];   // start a fresh pair
    measurePoints.push([lat, lng]);
    if (measurePoints.length === 2) {
      computeSegmentMeasure();
    } else {
      const track = measureTrack();
      const dd = (elevationProfile?.distances?.length === track.length)
        ? elevationProfile.distances : cumulativeDistances(track);
      const snapped = latLngAtMileage(track, dd, projectMileage(track, measurePoints[0], 0).mileage);
      const layer = ensureMeasureLayer();
      layer.clearLayers();
      measureDot(snapped, 'A').addTo(layer);
      renderMeasureReadout([['提示', '再點一下第二點']]);
    }
  } else {
    measurePoints.push([lat, lng]);
    computeAreaMeasure();
  }
  saveMeasureToolState();
}

const MEASURE_HINTS = {
  segment: '點擊軌跡上兩點以量測區間距離與爬升下降',
  area: '依序點擊地圖任意點，計算直線距離與包圍面積',
  catchment: '點擊地圖任意點，繪製該處集水區範圍',
};

function setMeasureMode(mode) {
  const requested = MEASURE_HINTS[mode] ? mode : 'segment';
  // 集水區 mode is locked while the master switch is off (incl. a restored 暫存).
  measureMode = (requested === 'catchment' && !catchmentEnabled) ? 'segment' : requested;
  document.querySelectorAll('#measure-mode-toggle .measure-mode-btn').forEach((b) =>
    b.classList.toggle('active', b.dataset.measureMode === measureMode));
  if (measureHintEl) measureHintEl.textContent = MEASURE_HINTS[measureMode];
  clearMeasureOverlay();
  saveMeasureToolState();
}

function setMeasureActive(active) {
  if (!measurePanel) return;
  if (active) {
    updateMapCenterVariables();
    setShapeActive(false);
    setStarActive(false);
    closeFeaturePanels();
    const targetWp = mapManager.getSelectedWaypoint?.();
    if (targetWp && measurePoints.length === 0) {
      if (measureMode === 'segment') {
        const track = measureTrack();
        if (track) {
          measurePoints = [targetWp];
          const dd = (elevationProfile?.distances?.length === track.length)
            ? elevationProfile.distances : cumulativeDistances(track);
          const snapped = latLngAtMileage(track, dd, projectMileage(track, targetWp, 0).mileage);
          const layer = ensureMeasureLayer();
          layer.clearLayers();
          measureDot(snapped, 'A').addTo(layer);
          renderMeasureReadout([['提示', '已以選取航點為起點，再點一下地圖或點擊另一航點']]);
        }
      } else if (measureMode === 'catchment') {
        runCatchment(targetWp[0], targetWp[1]);
      }
    }
  }
  mapManager.measureMode = active ? measureMode : null;
  measurePanel.classList.toggle('hidden', !active);
  btnMeasureTool?.setAttribute('aria-pressed', String(active));
  if (!active) clearMeasureOverlay();
  saveMeasureToolState();
  syncFeaturesMenuState();
}

// --- 量測工具 暫存: panel state + clicked points survive a reload -------------
// Only what the user put in is stored (mode, clicks, chosen catchment time); the
// readout is recomputed on restore from the route / the 集水區 暫存.
function saveMeasureToolState() {
  if (!toolStateRestored) return;
  try {
    const open = !!measurePanel && !measurePanel.classList.contains('hidden');
    const points = measurePoints
      .filter((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]))
      .map((p) => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]);
    if (!open && !points.length) {
      localStorage.removeItem(LS_MEASURE_TOOL_KEY);
      return;
    }
    localStorage.setItem(LS_MEASURE_TOOL_KEY, JSON.stringify({
      open,
      mode: measureMode,
      points,
      ctDate: catchmentDate || '',
      ctHour: catchmentHour,
    }));
  } catch (_) { }
}

function restoreMeasureToolState() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LS_MEASURE_TOOL_KEY) || 'null'); }
  catch (_) { saved = null; }
  if (!saved) return;

  if (MEASURE_HINTS[saved.mode]) setMeasureMode(saved.mode);
  if (typeof saved.ctDate === 'string' && saved.ctDate) catchmentDate = saved.ctDate;
  if (Number.isFinite(saved.ctHour)) catchmentHour = saved.ctHour;
  // A closed panel has no overlay (setMeasureActive(false) clears it), so the
  // points are only worth replaying when the tool was left open.
  if (!saved.open) return;
  setMeasureActive(true);

  const points = (Array.isArray(saved.points) ? saved.points : [])
    .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map((p) => [p[0], p[1]]);
  if (!points.length) return;

  if (measureMode === 'catchment') {
    // Cache-first only: replaying a click that would re-fetch DEM tiles on every
    // page load is not worth it — the user can click again to compute it.
    const [lat, lng] = points[points.length - 1];
    if (getCatchmentCacheHit(lat, lng)) runCatchment(lat, lng);
    return;
  }
  if (measureMode === 'area') {
    measurePoints = points;
    computeAreaMeasure();
    return;
  }
  if (points.length < 2) return;             // half-finished pair — not worth restoring
  if (measureTrack()) {
    measurePoints = points;
    computeSegmentMeasure();
  } else {
    pendingMeasureReplay = points;           // the restored route is still loading
  }
}

// Called from setCurrentRouteData once a restored route finally lands.
function replayPendingMeasure() {
  const points = pendingMeasureReplay;
  pendingMeasureReplay = null;
  if (!points || measureMode !== 'segment' || !measureTrack()) return;
  measurePoints = points;
  computeSegmentMeasure();
}

mapManager.onMeasureClick = handleMeasureClick;
btnMeasureTool?.addEventListener('click', () => {
  const opening = measurePanel?.classList.contains('hidden');
  if (opening) { setShapeActive(false); setStarActive(false); } // shared map corner
  setMeasureActive(opening);
  closeRadialMenu();
});
document.getElementById('measure-mode-toggle')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.measure-mode-btn');
  if (!btn) return;
  setMeasureMode(btn.dataset.measureMode);
  mapManager.measureMode = measureMode;
});
document.getElementById('btn-measure-clear')?.addEventListener('click', clearMeasureOverlay);
document.getElementById('btn-measure-close')?.addEventListener('click', () => setMeasureActive(false));
setMeasureMode('segment');

// =========== Drawing board controller (extracted to src/app/drawingBoardController.js) ===========
const drawingBoardController = createDrawingBoardController({
  get currentRouteCoords() { return currentRouteCoords; },
  get toolStateRestored() { return toolStateRestored; },
  set toolStateRestored(v) { toolStateRestored = v; },
  mapManager,
  pausableLoadRuns,
  routeEngine,
  beginRouteWeatherBusyTask,
  closeFeaturePanels,
  closeRadialMenu,
  emitTestEvent,
  ensureRouteExporters,
  isAbortError,
  hasActiveLongComputeTask,
  isRouteWeatherBusy,
  onWaypointsChanged,
  registerPausableLoad,
  restoreMeasureToolState,
  get restoreStarToolState() { return restoreStarToolState; },
  routeStateSignature,
  saveMeasureToolState,
  get saveStarToolStateNow() { return saveStarToolStateNow; },
  setMeasureActive,
  get setStarActive() { return setStarActive; },
  showLongComputeBusyNotice,
  showNotification,
  showRouteWeatherBusyNotice,
  syncFeaturesMenuState,
  unparkLoadRun,
  updateMapCenterVariables,
  waitIfLoadPaused,
});
const {
  abandonShapeRunOnPlanFailure,
  cancelShapeGenerate,
  drawShapePreview,
  onShapeRoutePlanned,
  readShapeAngleTolDeg,
  readShapeDirection,
  readShapeDistanceKm,
  restoreMapToolsState,
  setShapeActive,
  shapeAllPoints,
  shapePanel,
} = drawingBoardController;

// =========== 魔法陣 (star tool) controller (extracted to src/app/starToolController.js) ===========
const starToolController = createStarToolController({
  get LS_CUSTOM_NAMES_KEY() { return LS_CUSTOM_NAMES_KEY; },
  get LS_GEOCODE_KEY() { return LS_GEOCODE_KEY; },
  LS_WAYPOINTS_KEY,
  LS_WAYPOINT_IDS_KEY,
  _escapeHtml,
  _geocodeKey,
  _updateHistoryButtons,
  get _wcStates() { return _wcStates; },
  get _wcTiledAutoOpenedCols() { return _wcTiledAutoOpenedCols; },
  get _wcTiledMode() { return _wcTiledMode; },
  set _wcTiledMode(v) { _wcTiledMode = v; },
  beginRouteWeatherBusyTask,
  hasActiveLongComputeTask,
  showLongComputeBusyNotice,
  btnClearRoute,
  btnExportGpx,
  btnImportGpx,
  btnMapUndo,
  btnRedo,
  btnReplanRoute,
  btnResetDefaults,
  btnReverseReplanRoute,
  btnUndo,
  clearImportedTrackSession,
  closeFeaturePanels,
  closeRadialMenu,
  get closeWeatherCard() { return closeWeatherCard; },
  get cycleWeatherCardMode() { return cycleWeatherCardMode; },
  elevationProfile,
  emitTestEvent,
  ensureRouteExporters,
  get exitWeatherCardTiledMode() { return exitWeatherCardTiledMode; },
  getEffectiveName,
  getWaypointLabel,
  get getWeatherCardInteractionIndices() { return getWeatherCardInteractionIndices; },
  gpxFileInput,
  hideAlternatives,
  historyRedo,
  historyUndo,
  importFile,
  get importedIntermediatePoints() { return importedIntermediatePoints; },
  set importedIntermediatePoints(v) { importedIntermediatePoints = v; },
  get importedTrackMode() { return importedTrackMode; },
  set importedTrackMode(v) { importedTrackMode = v; },
  get importedWaypointMeta() { return importedWaypointMeta; },
  set importedWaypointMeta(v) { importedWaypointMeta = v; },
  isAbortError,
  isRouteWeatherBusy,
  get lastWaypoints() { return lastWaypoints; },
  set lastWaypoints(v) { lastWaypoints = v; },
  mapManager,
  get navigateWeatherCard() { return navigateWeatherCard; },
  onWaypointsChanged,
  openExportModal,
  pausableLoadRuns,
  get pendingNewWaypointIndex() { return pendingNewWaypointIndex; },
  set pendingNewWaypointIndex(v) { pendingNewWaypointIndex = v; },
  registerPausableLoad,
  renderFavoritesList,
  resetStats,
  get resetToDefaults() { return resetToDefaults; },
  routeEngine,
  setCurrentRouteData,
  setMeasureActive,
  showNotification,
  showRouteWeatherBusyNotice,
  sidePanel,
  syncFeaturesMenuState,
  get toolStateRestored() { return toolStateRestored; },
  unparkLoadRun,
  updateMapCenterVariables,
  updateRouteLibraryCurrent,
  waitIfLoadPaused,
  get waypointCumDistM() { return waypointCumDistM; },
  set waypointCumDistM(v) { waypointCumDistM = v; },
  get waypointCustomNames() { return waypointCustomNames; },
  get waypointPlaceNames() { return waypointPlaceNames; },
  get weatherPoints() { return weatherPoints; },
  set weatherPoints(v) { weatherPoints = v; },
});
const {
  cancelStarSolve,
  openRouteLibrary,
  refreshStarToolLanguage,
  restoreStarToolState,
  saveStarToolStateNow,
  setRouteLibraryTab,
  setStarActive,
  setStarCenter,
  starPanel,
  syncRouteHeaderButtons,
  syncTrackModeUI,
} = starToolController;

// =========== Map Pack (.melmap) controller (extracted to src/app/mapPackController.js) ===========
const mapPackController = createMapPackController({
  get EXPORT_PRESET_CONFIG() { return EXPORT_PRESET_CONFIG; },
  LS_MAP_LAYER_KEY,
  applyImportedResult,
  applyRouteMode,
  applySettingsFromStorage,
  beginRouteWeatherBusyTask,
  hasActiveLongComputeTask,
  showLongComputeBusyNotice,
  buildExportRouteMeta,
  collectExportData,
  get currentRouteCoords() { return currentRouteCoords; },
  ensureMapPackModules,
  ensureOfflineTileIndexModule,
  ensureRouteExporters,
  getExportRouteData,
  layerBtns,
  mapManager,
  mappackImportModal,
  offlineManager,
  onWaypointsChanged,
  readExportPlan,
  renderWeatherPanel,
  routeEngine,
  routeModeRadios,
  runOrDeferBusySetting,
  setRouteLibraryTab,
  showNotification,
  updateIntermediateMarkers,
  updateMapOfflineBadge,
  updateTimeStat,
});
const {
  OFFLINE_TILE_EXPORT_UNAVAILABLE_MESSAGE,
  _closeMappackImportModal,
  doExportMapPack,
  getOfflineTileExportPolicy,
  getPersistedMapLayer,
  openMappackImportModal,
  updateMapPackTileOptionState,
} = mapPackController;

// =========== Core Logic ===========

// --- Computed-route session cache -----------------------------------------
// Re-planning on every page return (especially after a mobile background-kill
// reload) is slow and needs the network. When the route geometry hasn't changed
// we instead restore the previously computed alternatives from localStorage and
// redraw them directly — no routing/elevation round-trips. Weather is rebuilt
// from its own cache by renderWeatherPanel(), so it isn't duplicated here.
const LS_ROUTE_RESULT_KEY = 'mappingElf_routeResult';
const ROUTE_RESULT_MAX_BYTES = 3_000_000; // localStorage safety guard
// Set during init when a cached result matches the restored waypoints; consumed
// once by the next onWaypointsChanged so it restores instead of re-planning.
let pendingRouteRestore = null;

// In-memory (session-only) route-result cache keyed by routeStateSignature, so
// hopping between favourites/current route (e.g. via loadFavorite or the 3D
// player) reuses an already-computed route instead of re-hitting OSRM whenever
// the waypoints/mode/loop-settings genuinely haven't changed since we last saw
// them this session — the persisted LS_ROUTE_RESULT_KEY single slot only ever
// helps the very first route after a reload, not subsequent in-session switches.
const routeResultSessionCache = new Map();
const ROUTE_RESULT_SESSION_CACHE_MAX = 20;

function cacheRouteResultForSession(signature, alternatives, selectedAltIndex) {
  routeResultSessionCache.set(signature, { signature, savedAt: Date.now(), alternatives, selectedAltIndex });
  if (routeResultSessionCache.size > ROUTE_RESULT_SESSION_CACHE_MAX) {
    const oldestKey = routeResultSessionCache.keys().next().value;
    routeResultSessionCache.delete(oldestKey);
  }
}

// Stable signature of everything that determines the routed geometry: the
// waypoints plus the routing mode and round-trip / O-loop flags.
function routeStateSignature(waypoints) {
  const wps = (waypoints || []).map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join('|');
  return `${wps}#${routeEngine.mode}|${roundTripMode ? 'rt' : ''}${oLoopMode ? 'ol' : ''}`;
}

// Keep only the fields the redraw/selection path actually reads, so the cached
// payload stays as small as possible.
function trimAlternativeForCache(r) {
  return {
    coords: r.coords,
    sampledCoords: r.sampledCoords,
    elevations: r.elevations,
    fullElevations: r.fullElevations,
    distance: r.distance,
    ascent: r.ascent,
    descent: r.descent,
    maxElev: r.maxElev,
    minElev: r.minElev,
    startElev: r.startElev,
    endElev: r.endElev,
    turnaroundElev: r.turnaroundElev,
    score: r.score,
    label: r.label,
    index: r.index,
  };
}

function persistRouteResult() {
  try {
    // Imported tracks restore via their own session (LS_IMPORTED_TRACK_KEY).
    if (importedTrackMode) return;
    const wps = mapManager.waypoints;
    if (!wps || wps.length < 2 || !allAlternatives.length) {
      localStorage.removeItem(LS_ROUTE_RESULT_KEY);
      return;
    }
    const signature = routeStateSignature(wps);
    const full = allAlternatives.map(trimAlternativeForCache);
    const selected = full[selectedAltIndex] ? [full[selectedAltIndex]] : full.slice(0, 1);
    // No size constraint in memory (unlike the localStorage payload below), so
    // the session cache always keeps the full alternative set.
    cacheRouteResultForSession(signature, full, selectedAltIndex);
    // Prefer caching all alternatives; fall back to just the selected route if the
    // full set is too large for localStorage; give up if even that's too big.
    const variants = [
      { alternatives: full, selectedAltIndex },
      { alternatives: selected, selectedAltIndex: 0 },
    ];
    for (const v of variants) {
      const payload = JSON.stringify({ signature, savedAt: Date.now(), ...v });
      if (payload.length <= ROUTE_RESULT_MAX_BYTES) {
        localStorage.setItem(LS_ROUTE_RESULT_KEY, payload);
        return;
      }
    }
    localStorage.removeItem(LS_ROUTE_RESULT_KEY);
  } catch (_) {
    try { localStorage.removeItem(LS_ROUTE_RESULT_KEY); } catch (__) { /* noop */ }
  }
}

function clearRouteResultCache() {
  try { localStorage.removeItem(LS_ROUTE_RESULT_KEY); } catch (_) { /* noop */ }
}

// Return the cached computed route iff it matches these waypoints, else null.
function loadMatchingRouteResult(waypoints) {
  try {
    const raw = localStorage.getItem(LS_ROUTE_RESULT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.alternatives) || !data.alternatives.length) return null;
    if (data.signature !== routeStateSignature(waypoints)) return null;
    return data;
  } catch { return null; }
}

// Compute the round-trip / O-loop turnaround the same way the planning path does.
function computeTurnaroundLatLng(wps) {
  const isLoop = wps.length >= 3 && haversineDistance(wps[0], wps[wps.length - 1]) < 0.1;
  const actualOLoop = oLoopMode || (isLoop && !roundTripMode);
  if (roundTripMode && wps.length >= 2) return wps[wps.length - 1];
  if (actualOLoop && wps.length >= 2) {
    if (isLoop) {
      let maxD = 0;
      let turn = null;
      for (let i = 1; i < wps.length - 1; i++) {
        const d = haversineDistance(wps[0], wps[i]);
        if (d > maxD) { maxD = d; turn = wps[i]; }
      }
      return turn || wps[Math.floor(wps.length / 2)];
    }
    return wps[wps.length - 1];
  }
  return null;
}

// Redraw a cached computed route without re-planning. Falls back to a normal
// re-plan if anything is missing or throws, so the worst case is current behaviour.
async function applyRestoredRouteResult(restore) {
  try {
    allAlternatives = Array.isArray(restore.alternatives) ? restore.alternatives : [];
    if (!allAlternatives.length) { debouncedCalculateRoute(mapManager.waypoints); return; }
    selectedAltIndex = Math.min(Math.max(0, restore.selectedAltIndex || 0), allAlternatives.length - 1);

    const turnaround = computeTurnaroundLatLng(mapManager.waypoints);
    mapManager.drawMultipleRoutes(allAlternatives, selectedAltIndex, roundTripMode, turnaround);
    renderAlternatives(allAlternatives, selectedAltIndex);
    const ok = await selectAlternative(selectedAltIndex);
    if (!ok) debouncedCalculateRoute(mapManager.waypoints);
    else {
      showNotification('已沿用先前規劃的路線', 'info', 1500);
      // A shape-generated loop can resolve through this cache path too.
      onShapeRoutePlanned();
    }
  } catch (err) {
    console.warn('route restore failed, re-planning:', err);
    debouncedCalculateRoute(mapManager.waypoints);
  }
}

async function onWaypointsChanged(waypoints) {
  cancelWeatherFetchForRouteReplan();
  cancelCatchmentFetchForRouteReplan();
  ensureWaypointIds();
  bumpWaypointVersion();
  invalidateRoutePlanRun();
  geocodeRunSeq += 1;
  // Record this state change for undo/redo (no-op if suppressed or unchanged).
  historyRecord();
  syncRouteHeaderButtons();

  // Detect if exactly one waypoint was added (not moved or removed)
  if (waypoints.length === lastWaypoints.length + 1) {
    let diffIdx = -1;
    for (let i = 0; i < lastWaypoints.length; i++) {
        if (waypoints[i][0] !== lastWaypoints[i][0] || waypoints[i][1] !== lastWaypoints[i][1]) {
            diffIdx = i;
            break;
        }
    }
    if (diffIdx === -1) diffIdx = lastWaypoints.length; // Added at end
    pendingNewWaypointIndex = diffIdx;
  } else {
    pendingNewWaypointIndex = null;
  }
  lastWaypoints = waypoints.map(w => [...w]);

  if (importedTrackMode) {
    // Re-render labels locally and sync to map markers
    const labels = waypoints.map((wp, i) => getWaypointLabel(i, wp[0], wp[1]));
    mapManager.setWaypointLabels(labels);

    updateWaypointList(waypoints);
    if (!skipAutoGeocode) geocodeWaypoints(waypoints);
    // Re-render weather table and elevation chart markers when waypoints change
    // (e.g. user adds a new point by clicking the map while in track mode).
    renderWeatherPanel();
    return;
  }

  localStorage.setItem(LS_WAYPOINTS_KEY, JSON.stringify(waypoints));
  clearAllHighlights();
  // Clear stale cumulative distances so the sidebar shows no labels until
  // the new route is computed and buildWeatherPoints() populates fresh values.
  waypointCumDistM = [];

  // Sync labels to map markers immediately (before route calculation)
  const labels = waypoints.map((wp, i) => getWaypointLabel(i, wp[0], wp[1]));
  mapManager.setWaypointLabels(labels);

  // Update UI list immediately for responsive feel
  updateWaypointList(waypoints);
  // Geocode any waypoints not yet named (fire-and-forget)
  if (!skipAutoGeocode) geocodeWaypoints(waypoints);

  if (waypoints.length < 2) {
    // No routable geometry anymore — drop any cached computed route.
    pendingRouteRestore = null;
    clearRouteResultCache();
    if (waypoints.length === 1) {
      // Just 1 point, no route, but we still want to show weather
      mapManager.clearRoute();
      elevationProfile.clear();
      resetStats();
      hideAlternatives();
      setCurrentRouteData([], []);
      allAlternatives = [];
      renderWeatherPanel();
      autoFetchWeather({ force: false });
    } else {
      // 0 waypoints -> Definitely not in imported track mode anymore
      importedTrackMode = false;
      importedIntermediatePoints = [];
      importedWaypointMeta = [];
      clearImportedTrackSession();
      syncTrackModeUI();

      mapManager.clearRoute();
      elevationProfile.clear();
      resetStats();
      hideAlternatives();
      setCurrentRouteData([], []);
      allAlternatives = [];
      const _wc = document.getElementById('weather-table-container');
      if (_wc) _wc.innerHTML = '<div class="weather-empty-state"><p>完成規劃路線後點擊「更新天氣」</p></div>';
    }
    return;
  }

  // Page-return shortcut: if a cached computed route matches these exact
  // waypoints (set up by the init restore), redraw it instead of re-planning.
  if (pendingRouteRestore) {
    const restore = pendingRouteRestore;
    pendingRouteRestore = null;
    if (restore.signature === routeStateSignature(waypoints)) {
      applyRestoredRouteResult(restore);
      return;
    }
  }

  // Switching back to a route already computed earlier this session (e.g.
  // hopping between favourites, or back to the current route) with unchanged
  // waypoints/mode/loop-settings — reuse it instead of re-hitting OSRM.
  const routeSig = routeStateSignature(waypoints);
  const sessionCached = routeResultSessionCache.get(routeSig);
  if (sessionCached) {
    applyRestoredRouteResult(sessionCached);
    return;
  }

  // Use debounced version for the heavy OSRM calculation
  debouncedCalculateRoute(waypoints);
}

const debouncedCalculateRoute = debounce(async (waypoints) => {
  if (isProcessing) {
    pendingUpdate = true;
    return;
  }

  cancelWeatherFetchForRouteReplan();
  cancelCatchmentFetchForRouteReplan();
  isProcessing = true;
  pendingUpdate = false;
  const routePlanSnapshot = createRoutePlanSnapshot(waypoints);
  const planAbort = new AbortController();
  activeRoutePlanAbort = planAbort;
  const busyTask = beginRouteWeatherBusyTask({
    title: '正在規劃路線',
    detail: '準備路線與高度資料...',
    progress: 8,
    // Full-screen brand splash only for the cold first plan. A re-plan while the
    // user keeps placing waypoints gets the compact readout: a 256px logo over
    // the map on every single click is what "stuck on the loading bar" looks
    // like, even though the map underneath stayed clickable.
    centerBrand: allAlternatives.length === 0,
    allowAppend: true,
  });

  try {
    // Only on the cold first plan: the readout above already says 正在規劃路線 in
    // the user's language, so a re-plan per click would stack duplicate toasts
    // over the map while they are still placing points.
    if (allAlternatives.length === 0) showNotification('規劃最佳路徑中...', 'info', 1500);

    busyTask.set({ detail: '清除舊的天氣圖示...', progress: 15 });

    // Clear stale weather icons while recalculating
    mapManager.clearWaypointWeather();

    // Get all alternative routes (with elevation already fetched)
    busyTask.set({ detail: '取得路線與高度資料...', progress: 35 });
    const isLoop = waypoints.length >= 3 && haversineDistance(waypoints[0], waypoints[waypoints.length - 1]) < 0.1;
    const routeWaypoints = roundTripMode && waypoints.length >= 2
      ? [...waypoints, ...waypoints.slice(0, -1).reverse()]
      : (oLoopMode && !isLoop && waypoints.length >= 2)
        ? [...waypoints, waypoints[0]]
        : waypoints;
    const routeAlternatives = await routeEngine.getAlternativeRoutes(routeWaypoints, { signal: planAbort.signal });
    if (isRoutePlanSnapshotStale(routePlanSnapshot)) {
      emitTestEvent('route-plan-stale-discard', {
        waypointCount: mapManager.waypoints.length,
        importedTrackMode,
      });
      pendingUpdate = true;
    } else {
      allAlternatives = routeAlternatives;
    }
    busyTask.set({ detail: '繪製路線與高度圖...', progress: 72 });

    if (!isRoutePlanSnapshotStale(routePlanSnapshot) && allAlternatives.length > 0) {
      // Draw all routes on map with continuous gradient coloring.
      // For round-trip / O-loop, the calculated turnaround point marks the return-leg split.
      let turnaroundLatLng = null;
      const actualOLoop = oLoopMode || (isLoop && !roundTripMode);
      if (roundTripMode && waypoints.length >= 2) {
        turnaroundLatLng = waypoints[waypoints.length - 1];
      } else if (actualOLoop && waypoints.length >= 2) {
        if (isLoop) {
          let maxD = 0;
          for (let i = 1; i < waypoints.length - 1; i++) {
            const d = haversineDistance(waypoints[0], waypoints[i]);
            if (d > maxD) { maxD = d; turnaroundLatLng = waypoints[i]; }
          }
          if (!turnaroundLatLng) turnaroundLatLng = waypoints[Math.floor(waypoints.length / 2)];
        } else {
          turnaroundLatLng = waypoints[waypoints.length - 1];
        }
      }
      mapManager.drawMultipleRoutes(allAlternatives, 0, roundTripMode, turnaroundLatLng);

      // Show alternatives panel
      renderAlternatives(allAlternatives, 0);

      // Select the best route by default
      const selected = await selectAlternative(0, {
        isStale: () => isRoutePlanSnapshotStale(routePlanSnapshot),
      });
      if (!selected || isRoutePlanSnapshotStale(routePlanSnapshot)) {
        pendingUpdate = true;
      } else {
        busyTask.set({ detail: '更新路線統計與天氣欄位...', progress: 94 });

        const altMsg = allAlternatives.length > 1
          ? `找到 ${allAlternatives.length} 組建議路徑`
          : '已規劃最佳路徑';
        showNotification(altMsg, 'success', 2000);
        // Cache the computed result so a later page return can skip re-planning.
        persistRouteResult();
        // Drawing-board flow: distance calibration + shape-similarity report.
        onShapeRoutePlanned();
      }
    } else if (!isRoutePlanSnapshotStale(routePlanSnapshot)) {
      showNotification('找不到合適路徑', 'warning');
      abandonShapeRunOnPlanFailure(waypoints);
    }
  } catch (err) {
    const message = getRoutePlanningErrorMessage(err);
    if (!isRoutePlanSnapshotStale(routePlanSnapshot) && message) {
      console.error('Route processing error:', err);
      showNotification(message, 'error');
      abandonShapeRunOnPlanFailure(waypoints);
    } else {
      // An aborted plan unwinds through here instead of the stale check after
      // getAlternativeRoutes, so emit the same discard event either way.
      if (isRoutePlanSnapshotStale(routePlanSnapshot)) {
        emitTestEvent('route-plan-stale-discard', {
          waypointCount: mapManager.waypoints.length,
          importedTrackMode,
        });
      }
      pendingUpdate = true;
    }
  }

  if (activeRoutePlanAbort === planAbort) activeRoutePlanAbort = null;
  isProcessing = false;
  busyTask.set({ detail: '完成', progress: 100 });

  const shouldRunPendingRoute = pendingUpdate
    && !importedTrackMode
    && mapManager.waypoints.length >= 2;
  if (shouldRunPendingRoute) {
    busyTask.end();
    debouncedCalculateRoute(mapManager.waypoints);
  } else {
    pendingUpdate = false;
    busyTask.end();
  }
}, 500);

/**
 * Select a specific alternative route
 */
async function selectAlternative(index, options = {}) {
  const isStale = typeof options.isStale === 'function' ? options.isStale : () => false;
  if (index >= allAlternatives.length || isStale()) return false;

  selectedAltIndex = index;
  const route = allAlternatives[index];
  currentRouteSpeedSegments = route.speedSegments || null;
  if (isStale()) return false;

  if (options.isStale) {
    await elevationProfile.load();
    if (isStale()) return false;
  }

  setCurrentRouteData(route.coords, route.fullElevations || route.elevations);

  // Update map selection - set triggeredByUI to true to prevent recursion
  mapManager.selectRoute(allAlternatives, index, true);

  // Update elevation chart with pre-fetched data
  const wps = mapManager.waypoints;
  const isLoop = wps.length >= 3 && haversineDistance(wps[0], wps[wps.length - 1]) < 0.1;
  const actualOLoop = oLoopMode || (isLoop && !roundTripMode);
  let turnaroundLL = null;
  if (roundTripMode && wps.length >= 2) {
    turnaroundLL = wps[wps.length - 1];
  } else if (actualOLoop && wps.length >= 2) {
    if (isLoop) {
      let maxD = 0;
      for (let i = 1; i < wps.length - 1; i++) {
        const d = haversineDistance(wps[0], wps[i]);
        if (d > maxD) { maxD = d; turnaroundLL = wps[i]; }
      }
      if (!turnaroundLL) turnaroundLL = wps[Math.floor(wps.length / 2)];
    } else {
      turnaroundLL = wps[wps.length - 1];
    }
  }
  await elevationProfile.updateWithData(route.sampledCoords, route.elevations, roundTripMode, turnaroundLL);
  if (isStale()) return false;

  // Update stats from pre-calculated route data
  const epStats = elevationProfile._calcStats();
  statDistance.textContent = formatDistance(route.distance);
  updateElevationStats(epStats);

  // Update card selection highlight
  renderAlternatives(allAlternatives, index);

  // Update pace time stat (needs elevation data from profile, available after updateWithData)
  updateTimeStat();

  // Render weather panel and intermediate markers
  renderWeatherPanel();

  // Automatically fetch weather data whenever the route is finalized.
  // We trigger a general auto-fetch (force:false) so that all points (new waypoints,
  // return waypoints, and intermediate points) get weather info if missing.
  autoFetchWeather({ force: false });
  // Mirror the same auto-load for 集水區: if the catchment view is open, backfill
  // the newly-planned points (deferred internally until this plan/weather settles).
  autoFetchCatchment();
  pendingNewWaypointIndex = null;
  return true;
}

/**
 * Render alternative route cards in the side panel
 */
function renderAlternatives(routes, selectedIdx) {
  if (!routes || routes.length === 0) {
    hideAlternatives();
    return;
  }

  alternativesList.style.display = routes.length > 1 ? 'flex' : 'none';
  altCount.style.display = routes.length > 1 ? 'inline-block' : 'none';
  altCount.textContent = `${routes.length} 條方案`;

  alternativesList.innerHTML = routes.map((r, i) => `
    <div class="alt-card ${i === selectedIdx ? 'selected' : ''}" data-color="${i}" data-index="${i}">
      <div class="alt-card-header" style="margin-bottom: 0;">
        <span class="alt-color-dot"></span>
        <span class="alt-card-label">${_escapeHtml(r.label)}</span>
        ${i === 0 ? '<span class="alt-badge">推薦</span>' : ''}
      </div>
    </div>
  `).join('');

  // Bind click events
  alternativesList.querySelectorAll('.alt-card').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = parseInt(card.dataset.index);
      selectAlternative(idx);
      // selectedAltIndex is updated synchronously at the top of selectAlternative,
      // so persist the new selection for the page-return shortcut.
      persistRouteResult();
    });
  });
}

function hideAlternatives() {
  alternativesList.style.display = 'none';
  altCount.style.display = 'none';
  alternativesList.innerHTML = '';
  allAlternatives = [];
  selectedAltIndex = 0;
}

function updateWaypointList(waypoints) {
  updateRouteLibraryCurrent();
  const frozen = !!importedTrackMode || isRouteWeatherBusy();
  // While a data load holds the relaxed lock, the only in-list edit allowed is
  // deleting the LAST waypoint — surface just that one button (marked
  // .wp-remove-live so the busy disable-selector skips it).
  const dataLoadEdit = isDataLoadEditMode();
  if (waypoints.length === 0) {
    waypointList.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" width="40" height="40" opacity="0.4"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z" fill="currentColor"/></svg>
        <p>在地圖上點擊以新增航點</p>
        <span class="hint">點擊地圖任意位置開始規劃路線</span>
      </div>`;
    return;
  }

  waypointList.innerHTML = waypoints
    .map((wp, i) => {
      let cls = '';
      if (i === 0 && waypoints.length > 1) cls = 'start';
      else if (i === waypoints.length - 1 && waypoints.length > 1) cls = 'end';
      const placeName = getPlaceName(wp[0], wp[1]);
      const coords = formatCoords(wp[0], wp[1]);
      const n = waypoints.length;
      const gradColor = waypointGradColors[i]
        || interpolateRouteColor(n > 1 ? i / (n - 1) : 0);

      // Consistently resolve label
      const pt = weatherPoints.find(p => p.isWaypoint && !p.isReturn && p.wpIndex === i);
      const displayName = pt ? pt.label : getWaypointLabel(i, wp[0], wp[1]);
      const safeDisplayName = _escapeHtml(displayName);
      const cumM = waypointCumDistM[i];
      const distLabel = (cumM != null && cumM > 0) ? formatDistance(cumM) : '';
      const isLast = i === waypoints.length - 1;
      // Data-load-edit: last row shows a single delete-last button; all other rows
      // show no actions. Normal/full-frozen keep the existing up/down/remove set.
      const actionsHtml = dataLoadEdit
        ? (isLast
            ? `<div class="wp-actions">
            <button class="wp-action wp-remove wp-remove-live" data-index="${i}" title="刪除最後航點">×</button>
          </div>`
            : '')
        : `<div class="wp-actions" style="${frozen ? 'display:none' : ''}">
            <button class="wp-action wp-up" data-index="${i}" title="向上移" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="wp-action wp-down" data-index="${i}" title="向下移" ${isLast ? 'disabled' : ''}>↓</button>
            <button class="wp-action wp-remove" data-index="${i}" title="移除">×</button>
          </div>`;
      return `
        <div class="waypoint-item ${frozen && !dataLoadEdit ? 'is-frozen' : ''}">
          <span class="wp-index ${cls}" style="background:${gradColor}">${i + 1}</span>
          <span class="wp-coords" title="單擊高亮" style="color:${gradColor}">
            <span class="wp-place-name">${safeDisplayName}</span>
            ${distLabel ? `<span class="wp-cum-dist">${distLabel}</span>` : ''}
          </span>
          ${actionsHtml}
        </div>`;
    })
    .join('');

  // Click on waypoint row (not on action buttons) → cross-view highlight
  waypointList.querySelectorAll('.waypoint-item').forEach((item, wpIndex) => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.wp-actions')) return;
      if (item._justHighlighted) {
        item._justHighlighted = false;
        return;
      }
      const colIdx = weatherPoints.findIndex(p => p.isWaypoint && !p.isReturn && p.wpIndex === wpIndex);
      if (colIdx >= 0) {
        // Requirement 4: Toggle highlight on single click
        highlightPoint(colIdx, true);
      } else {
        // Route not yet calculated — still highlight map + panel
        mapManager.highlightWaypoint(wpIndex);
        waypointList.querySelectorAll('.waypoint-item').forEach(el => el.classList.remove('wp-highlight'));
        item.classList.add('wp-highlight');
        syncToolsToSelectedWaypoint(wpIndex, false);
      }
    });
  });

  waypointList.querySelectorAll('.wp-remove').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      mapManager.removeWaypoint(parseInt(e.target.dataset.index));
    });
  });

  waypointList.querySelectorAll('.wp-up').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.dataset.index);
      if (idx > 0) mapManager.moveWaypoint(idx, -1);
    });
  });

  waypointList.querySelectorAll('.wp-down').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.dataset.index);
      if (idx < waypoints.length - 1) mapManager.moveWaypoint(idx, 1);
    });
  });

  // Double-click on place name in sidebar → inline edit
  waypointList.querySelectorAll('.wp-place-name').forEach((nameEl) => {
    const item = nameEl.closest('.waypoint-item');
    const wpIndex = Array.from(waypointList.querySelectorAll('.waypoint-item')).indexOf(item);
    const wp = waypoints[wpIndex];
    if (!wp) return;
    nameEl.title = '雙擊編輯名稱';
    nameEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (frozen) {
        if (isRouteWeatherBusy()) showRouteWeatherBusyNotice();
        else showImportedTrackEditNotice();
        return;
      }
      if (nameEl.querySelector('input')) return;
      const input = document.createElement('input');
      input.type = 'text';
      input.value = getEffectiveName(wp[0], wp[1]) || nameEl.textContent.trim();
      input.className = 'wp-name-edit-input';
      nameEl.innerHTML = '';
      nameEl.appendChild(input);
      input.focus();
      input.select();
      let saved = false;
      const commit = () => {
        if (saved) return;
        saved = true;
        saveCustomName(wp[0], wp[1], input.value.trim());
      };
      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e2) => {
        if (e2.key === 'Enter') { e2.preventDefault(); input.blur(); }
        if (e2.key === 'Escape') { saved = true; input.removeEventListener('blur', commit); _applyPlaceNameToDOM(); }
      });
    });
  });

  // --- Drag-and-drop sorting & Removal support ---
  let dragItem = null;
  let dragIndex = -1;
  let lpTimer = null;
  let ghost = null;
  let placeholder = null;
  let lastDragClientX = null;
  let lastDragClientY = null;
  let dragCancelledByMultiTouch = false;

  const startDrag = (item, idx, clientX, clientY) => {
    dragItem = item;
    dragIndex = idx;
    dragCancelledByMultiTouch = false;
    lastDragClientX = clientX;
    lastDragClientY = clientY;
    item.classList.add('is-dragging');
    document.body.classList.add('route-list-dragging');
    platform.vibrate(40);

    // Create placeholder
    placeholder = document.createElement('div');
    placeholder.className = 'waypoint-placeholder';
    placeholder.style.height = `${item.offsetHeight}px`;
    placeholder.style.marginBottom = '6px';
    item.parentNode.insertBefore(placeholder, item.nextSibling);

    // Create ghost for visual feedback
    ghost = item.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.style.width = `${item.offsetWidth}px`;
    ghost.style.position = 'fixed';
    ghost.style.zIndex = '10010';
    ghost.style.pointerEvents = 'none';
    ghost.style.opacity = '0.8';
    document.body.appendChild(ghost);
    updateGhostPos(clientX, clientY);

    item.style.display = 'none';

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);

    // Show trash zone when sidebar drag starts
    mapManager.showTrashZone('list');
  };

  const updateGhostPos = (x, y) => {
    if (!ghost) return;
    ghost.style.left = `${x - 20}px`;
    ghost.style.top = `${y - 20}px`;
  };

  const onMove = (e) => {
    if (e.touches && e.touches.length !== 1) {
      dragCancelledByMultiTouch = true;
      if (e.cancelable) e.preventDefault();
      onEnd(e);
      return;
    }
    if (e.cancelable) e.preventDefault();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    lastDragClientX = cx;
    lastDragClientY = cy;
    updateGhostPos(cx, cy);

    // Drop-zone detection: mirrors map waypoint dragging (cancel / remove).
    const dropAction = mapManager.getTrashZoneDropAction(cx, cy);
    const overTrash = dropAction === 'delete';
    const overCancel = dropAction === 'cancel';
    mapManager.updateTrashZoneHover(cx, cy);
    if (ghost) {
      ghost.classList.toggle('drag-to-remove', overTrash);
      ghost.classList.toggle('drag-to-cancel', overCancel);
    }

    if (dropAction) return;

    // Sorting logic (only if not over trash)
    const rect = sidePanel.getBoundingClientRect();
    const inSidePanel = cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom;
    
    if (inSidePanel) {
      const items = Array.from(waypointList.querySelectorAll('.waypoint-item:not(.is-dragging)'));
      let bestAfter = null;
      let minDist = Infinity;
      items.forEach(it => {
        const r = it.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        const d = Math.abs(cy - mid);
        if (d < minDist) {
          minDist = d;
          bestAfter = (cy < mid) ? it : it.nextSibling;
        }
      });
      
      if (bestAfter !== placeholder) {
        waypointList.insertBefore(placeholder, bestAfter);
      }
    }
  };

  const onEnd = (e) => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onEnd);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onEnd);
    document.removeEventListener('touchcancel', onEnd);
    document.body.classList.remove('route-list-dragging');
    const cancelledByMultiTouch = dragCancelledByMultiTouch || e.type === 'touchcancel';
    dragCancelledByMultiTouch = false;

    const changedTouch = e.changedTouches?.[0];
    const cx = changedTouch?.clientX ?? e.clientX ?? lastDragClientX;
    const cy = changedTouch?.clientY ?? e.clientY ?? lastDragClientY;
    
    const dropAction = mapManager.getTrashZoneDropAction(cx, cy);
    const isCancelDrop = dropAction === 'cancel';
    const isOverTrash = dropAction === 'delete';
    mapManager.hideTrashZone();

    if (cancelledByMultiTouch || isCancelDrop) {
      updateWaypointList(mapManager.waypoints);
    } else if (isOverTrash) {
      platform.vibrate([20, 40, 20]);
      mapManager.removeWaypoint(dragIndex);
    } else {
      const items = Array.from(waypointList.children);
      const placeholderIdx = items.indexOf(placeholder);
      let targetIdx = 0;
      for (let i = 0; i < placeholderIdx; i++) {
        if (items[i].classList.contains('waypoint-item') && items[i] !== dragItem) {
          targetIdx++;
        }
      }

      const offset = targetIdx - dragIndex;
      if (offset !== 0) {
        mapManager.moveWaypointTo(dragIndex, targetIdx);
      } else {
        updateWaypointList(mapManager.waypoints);
      }
      
      // Highlight the moved/dropped waypoint at its new position
      const itemsAfter = Array.from(waypointList.querySelectorAll('.waypoint-item'));
      const finalIdx = itemsAfter.indexOf(dragItem);
      if (finalIdx >= 0) {
        const colIdx = weatherPoints.findIndex(p => p.isWaypoint && !p.isReturn && p.wpIndex === finalIdx);
        if (colIdx >= 0) highlightPoint(colIdx);
        else mapManager.highlightWaypoint(finalIdx);
      }
    }

    if (ghost) ghost.remove();
    if (placeholder) placeholder.remove();
    dragItem = null;
    ghost = null;
    placeholder = null;
    lastDragClientX = null;
    lastDragClientY = null;
  };

  waypointList.querySelectorAll('.waypoint-item').forEach((item, idx) => {
    let startX = 0, startY = 0;
    
    const triggerLP = (clientX, clientY) => {
      startX = clientX;
      startY = clientY;
      lpTimer = setTimeout(() => {
        lpTimer = null;
        startDrag(item, idx, clientX, clientY);
      }, 500);
    };
    
    const cancelLP = () => {
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    };

    const checkMove = (clientX, clientY) => {
      if (!lpTimer) return;
      const dx = clientX - startX;
      const dy = clientY - startY;
      if (dx * dx + dy * dy > 64) cancelLP();
    };

    item.addEventListener('mousedown', (e) => {
      if (frozen) {
        if (e.button === 0 && !e.target.closest('.wp-actions')) {
          lpTimer = setTimeout(() => {
            lpTimer = null;
            if (isRouteWeatherBusy()) showRouteWeatherBusyNotice();
            else showImportedTrackEditNotice();
          }, 500);
          const clearFrozenTimer = () => {
            if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
            document.removeEventListener('mouseup', clearFrozenTimer);
            document.removeEventListener('mousemove', clearFrozenTimer);
          };
          document.addEventListener('mouseup', clearFrozenTimer);
          document.addEventListener('mousemove', clearFrozenTimer);
        }
        return;
      }
      if (e.button !== 0 || e.target.closest('.wp-actions')) return;
      triggerLP(e.clientX, e.clientY);
      
      const onMoveGuard = (ev) => checkMove(ev.clientX, ev.clientY);
      const onUp = () => { 
        cancelLP(); 
        document.removeEventListener('mousemove', onMoveGuard);
        document.removeEventListener('mouseup', onUp); 

        // If not already highlighted, highlight on release
        if (!item.classList.contains('wp-highlight')) {
          const colIdx = weatherPoints.findIndex(p => p.isWaypoint && !p.isReturn && p.wpIndex === idx);
          if (colIdx >= 0) {
            highlightPoint(colIdx);
          } else {
            mapManager.highlightWaypoint(idx);
            waypointList.querySelectorAll('.waypoint-item').forEach(el => el.classList.remove('wp-highlight'));
            item.classList.add('wp-highlight');
          }
          item._justHighlighted = true;
        }
      };
      document.addEventListener('mousemove', onMoveGuard);
      document.addEventListener('mouseup', onUp);
    });

    item.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) {
        cancelLP();
        return;
      }
      if (frozen) {
        if (!e.target.closest('.wp-actions')) {
          lpTimer = setTimeout(() => {
            lpTimer = null;
            if (isRouteWeatherBusy()) showRouteWeatherBusyNotice();
            else showImportedTrackEditNotice();
          }, 500);
        }
        return;
      }
      if (e.target.closest('.wp-actions')) return;
      const t = e.touches[0];
      triggerLP(t.clientX, t.clientY);
    }, { passive: true });
    
    item.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) {
        cancelLP();
        return;
      }
      const t = e.touches[0];
      checkMove(t.clientX, t.clientY);
    }, { passive: true });

    item.addEventListener('touchend', cancelLP, { passive: true });
    item.addEventListener('touchcancel', cancelLP, { passive: true });
  });
}

function resetStats() {
  statDistance.textContent = '—';
  statAscent.textContent = '—';
  statDescent.textContent = '—';
  statMaxElev.textContent = '—';
  statMinElev.textContent = '—';
  if (statStartElev) statStartElev.textContent = '—';
  if (statEndElev) statEndElev.textContent = '—';
  if (statTime) statTime.textContent = '—';
  if (statKcal) statKcal.textContent = '—';
  if (statIntake) statIntake.textContent = '—';
  updateRouteLibraryCurrent();
}

/** Update the elevation stats in the side panel grid */
function updateElevationStats(stats) {
  if (!stats) return;
  
  if (statAscent) statAscent.textContent = formatElevation(stats.ascent);
  if (statDescent) statDescent.textContent = formatElevation(stats.descent);
  if (statMaxElev) statMaxElev.textContent = formatElevation(stats.maxElev);
  if (statMinElev) statMinElev.textContent = formatElevation(stats.minElev);

  if (statStartElev && statEndElev) {
    if (stats.turnaroundElev !== null) {
      // Loop or Round-trip
      if (labelStartElev) labelStartElev.textContent = '起終點海拔';
      if (labelEndElev) labelEndElev.textContent = '折返點海拔';
      statStartElev.textContent = formatElevation(stats.startElev);
      statEndElev.textContent = formatElevation(stats.turnaroundElev);
    } else {
      // One-way
      if (labelStartElev) labelStartElev.textContent = '起點海拔';
      if (labelEndElev) labelEndElev.textContent = '終點海拔';
      statStartElev.textContent = formatElevation(stats.startElev);
      statEndElev.textContent = formatElevation(stats.endElev);
    }
  }
}

// =========== Pace / Speed Interval ===========

/** Compute total travel time and calorie stats for the current route. */
function updateTimeStat() {
  const showTime = shouldShowTimeStat();
  if (statTimeCard) statTimeCard.style.display = showTime ? '' : 'none';
  if (!showTime || !statTime) return;
  const pts = elevationProfile.points;
  const elevs = elevationProfile.elevations;
  const dists = elevationProfile.distances;
  if (!pts || pts.length < 2 || !elevs.length) {
    statTime.textContent = '—';
    if (statKcal) statKcal.textContent = '—';
    if (statIntake) statIntake.textContent = '—';
    updateRouteLibraryCurrent();
    return;
  }
  const pace = getPaceComputation(elevs, dists);
  const times = pace.times;
  const totalH = times[times.length - 1] || 0;
  statTime.textContent = formatDuration(totalH, getLanguage());

  if (!shouldShowEnergyStats()) {
    if (statKcal) statKcal.textContent = '—';
    if (statIntake) statIntake.textContent = '—';
    syncPaceActivityApplicabilityUi();
    updateRouteLibraryCurrent();
    return;
  }

  const trip = pace.trip;
  if (statKcal) statKcal.textContent = `${trip.kcalExpended.toLocaleString()} kcal`;
  if (statIntake) statIntake.textContent = `${trip.kcalSuggested.toLocaleString()} kcal`;
  syncPaceActivityApplicabilityUi();
  updateRouteLibraryCurrent();
}

/** Convert a column header's current date+hour to milliseconds (local time). */
function colToMs(th) {
  const idx = th.dataset.idx;
  if (idx === undefined) return 0;
  const container = th.closest('#weather-table-container');
  const d = container.querySelector(`.wt-th-date[data-idx="${idx}"] .wt-date-input`)?.value || '';
  const h = parseInt(container.querySelector(`.wt-th-time[data-idx="${idx}"] .wt-time-select`)?.value ?? '0');
  if (!d) return 0;
  return new Date(d + 'T00:00:00').getTime() + h * 3600000;
}

/** Set a column header's date/time from a millisecond value (local time). */
function setColToMs(th, ms) {
  const idx = th.dataset.idx;
  if (idx === undefined) return;
  const d = new Date(Math.max(0, ms));
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  const container = th.closest('#weather-table-container');
  const di = container.querySelector(`.wt-th-date[data-idx="${idx}"] .wt-date-input`);
  const hs = container.querySelector(`.wt-th-time[data-idx="${idx}"] .wt-time-select`);
  if (di) di.value = `${y}-${mo}-${dy}`;
  if (hs) hs.value = String(d.getHours());
}

function getWeatherDateHead(container, idx) {
  return container?.querySelector?.(`.wt-th-date[data-idx="${idx}"]`) || null;
}

function findAdjacentWaypointIndex(idx, direction) {
  for (let i = idx + direction; i >= 0 && i < weatherPoints.length; i += direction) {
    if (weatherPoints[i]?.isWaypoint) return i;
  }
  return -1;
}

/** Add elapsedH hours to a date/hour, returning the new { date, hour }. */
function addHoursToDateTime(dateStr, startHour, elapsedH) {
  const totalMins = startHour * 60 + Math.round(elapsedH * 60);
  const addDays = Math.floor(totalMins / (24 * 60));
  const finalHour = ((Math.floor(totalMins / 60) % 24) + 24) % 24;
  // Use noon to avoid DST-boundary issues
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + addDays);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return { date: `${y}-${mo}-${dy}`, hour: finalHour };
}

/**
 * Reset all waypoint dates/times based on a reference anchor (highlighted col
 * or col 0) using the pace-derived elapsed times. Overrides all manual edits
 * to bring the trip back to its "calculated" timing.
 */
function resetPaceToAnchor() {
  const container = document.getElementById('weather-table-container');
  if (!container || weatherPoints.length === 0) return;

  // 1. Identify anchor: Highlighted col OR col 0
  const highlightedTh = container.querySelector('.wt-col-head.wt-col-highlight');
  let anchorIdx = 0;
  if (highlightedTh) {
    anchorIdx = parseInt(highlightedTh.dataset.idx);
  }

  const anchorPt = weatherPoints[anchorIdx];
  const anchorDate = container.querySelector(`.wt-th-date[data-idx="${anchorIdx}"] .wt-date-input`)?.value;
  const hsSelect = container.querySelector(`.wt-th-time[data-idx="${anchorIdx}"] .wt-time-select`);
  const anchorHour = parseInt(hsSelect?.value ?? '8');
  const anchorElapsedH = anchorPt._elapsedH || 0;

  if (!anchorDate) {
    showNotification('請先設定基準航點的日期', 'warning');
    return;
  }

  // 2. Cascade to all points
  weatherPoints.forEach((pt, i) => {
    // We update every point (waypoint or interval) to match the global pace timeline
    const deltaH = (pt._elapsedH || 0) - anchorElapsedH;
    const { date, hour } = addHoursToDateTime(anchorDate, anchorHour, deltaH);

    const di = container.querySelector(`.wt-th-date[data-idx="${i}"] .wt-date-input`);
    const hs = container.querySelector(`.wt-th-time[data-idx="${i}"] .wt-time-select`);

    if (di) di.value = date;
    if (hs) hs.value = String(hour);
  });

  // 3. Sync and Save
  saveWeatherSettings();
  refreshWindyLinks();
  fetchAllWeatherData({ force: false });

  // Refresh weather cards if any are open
  if (typeof _wcStates !== 'undefined') {
    _wcStates.forEach((mode, colIdx) => _renderWeatherCard(colIdx));
  }

  const label = anchorPt.label || (anchorPt.isWaypoint ? `航點 ${anchorPt.wpIndex + 1}` : '副航點');
  showNotification(`已依據「${label}」重置配速時間`, 'success');
  historyRecord();
}

/**
 * When speed mode is ON, cascade column 0's date/time to all other columns
 * using each point's _elapsedH.
 */
function cascadeWeatherTimes() {
  if (!speedIntervalMode || weatherPoints.length === 0) return;
  const container = document.getElementById('weather-table-container');
  if (!container) return;

  const saved = loadWeatherSettings();
  const col0 = getSavedCol(weatherPoints[0], 0, saved);
  
  let anchorDate = col0?.date || container.querySelector('.wt-th-date[data-idx="0"] .wt-date-input')?.value || '';
  let anchorHour = parseInt(col0?.hour ?? container.querySelector('.wt-th-time[data-idx="0"] .wt-time-select')?.value ?? '8');
  let anchorElapsedH = 0;
  if (!anchorDate) return;

  weatherPoints.forEach((pt, i) => {
    if (i === 0) return;

    const sv = getSavedCol(pt, i, saved);
    if (pt.isWaypoint && sv && sv.date) {
      anchorDate = sv.date;
      anchorHour = parseInt(sv.hour);
      anchorElapsedH = pt._elapsedH || 0;
      // Already populated in DOM by renderWeatherPanel, but we update anchor to stop at this waypoint
      return;
    }

    const deltaH = (pt._elapsedH || 0) - anchorElapsedH;
    const { date, hour } = addHoursToDateTime(anchorDate, anchorHour, deltaH);
    const di = container.querySelector(`.wt-th-date[data-idx="${i}"] .wt-date-input`);
    const hs = container.querySelector(`.wt-th-time[data-idx="${i}"] .wt-time-select`);
    if (di) di.value = date;
    if (hs) hs.value = String(hour);
  });
}

/**
 * Cascade interval (non-waypoint) column times from col-0's date/hour + each
 * point's _elapsedH.  Interval inputs are disabled so this is the only way
 * their displayed time can change.
 */
/**
 * @param {boolean} [fromWP] - true = anchor each interval from its closest
 *   preceding waypoint (perSegmentMode ON, or any manual-edit cascade).
 *   false (default when perSegmentMode OFF) = anchor from col-0 so all
 *   times are continuous from trip start.
 */
function cascadeIntervalTimes(fromWP = perSegmentMode) {
  const container = document.getElementById('weather-table-container');
  if (!container) return;
  const startDate = container.querySelector('.wt-th-date[data-idx="0"] .wt-date-input')?.value || '';
  const startHour = parseInt(container.querySelector('.wt-th-time[data-idx="0"] .wt-time-select')?.value ?? '8');
  if (!startDate) return;

  weatherPoints.forEach((pt, i) => {
    if (pt.isWaypoint) return;

    let anchorDate = startDate;
    let anchorHour = startHour;
    let anchorElapsedH = 0;
    if (fromWP) {
      for (let j = i - 1; j >= 0; j--) {
        if (weatherPoints[j]?.isWaypoint) {
          anchorDate = container.querySelector(`.wt-th-date[data-idx="${j}"] .wt-date-input`)?.value || startDate;
          anchorHour = parseInt(container.querySelector(`.wt-th-time[data-idx="${j}"] .wt-time-select`)?.value ?? String(startHour));
          anchorElapsedH = weatherPoints[j]._elapsedH || 0;
          break;
        }
      }
    }

    const deltaH = (pt._elapsedH || 0) - anchorElapsedH;
    const { date, hour } = addHoursToDateTime(anchorDate, anchorHour, deltaH);
    const di = container.querySelector(`.wt-th-date[data-idx="${i}"] .wt-date-input`);
    const hs = container.querySelector(`.wt-th-time[data-idx="${i}"] .wt-time-select`);
    if (di) di.value = date;
    if (hs) hs.value = String(hour);
  });
}

/**
 * Enforce non-decreasing time order across waypoint columns only.
 * Interval points are managed by cascadeIntervalTimes() and skipped here.
 * When a waypoint column is earlier than its predecessor, reset it to the
 * predecessor's date+time (the minimum valid state) so the date never
 * jumps unexpectedly.
 */
function enforceTimeOrdering() {
  if (!strictLinearMode) return;
  const container = document.getElementById('weather-table-container');
  if (!container) return;
  const N = weatherPoints.length;
  if (N < 2) return;

  const toMs = (idx) => {
    const d = container.querySelector(`.wt-th-date[data-idx="${idx}"] .wt-date-input`)?.value || '';
    const h = parseInt(container.querySelector(`.wt-th-time[data-idx="${idx}"] .wt-time-select`)?.value ?? '0');
    if (!d) return -Infinity;
    return new Date(d + 'T00:00:00').getTime() + h * 3600000;
  };

  const col0Date = container.querySelector('.wt-th-date[data-idx="0"] .wt-date-input')?.value || '';
  const col0Hour = parseInt(container.querySelector('.wt-th-time[data-idx="0"] .wt-time-select')?.value ?? '0');

  for (let i = 1; i < N; i++) {
    const pt = weatherPoints[i];
    if (!pt?.isWaypoint) continue;

    const prevIdx = findAdjacentWaypointIndex(i, -1);
    if (prevIdx < 0) continue;
    const prevMs = toMs(prevIdx);
    const curMs = toMs(i);
    if (curMs >= prevMs) continue;

    const thDate = container.querySelector(`.wt-th-date[data-idx="${i}"]`);
    const thTime = container.querySelector(`.wt-th-time[data-idx="${i}"]`);
    const di = thDate?.querySelector('.wt-date-input');
    const hs = thTime?.querySelector('.wt-time-select');

    // Violation: try the pace-derived time first (col-0 + _elapsedH).
    // This keeps the waypoint aligned with the actual route timing.
    if (col0Date && pt._elapsedH) {
      const { date: paceDate, hour: paceHour } = addHoursToDateTime(col0Date, col0Hour, pt._elapsedH);
      const paceMs = new Date(paceDate + 'T00:00:00').getTime() + paceHour * 3600000;
      if (paceMs >= prevMs) {
        if (di) di.value = paceDate;
        if (hs) hs.value = String(paceHour);
        continue;
      }
    }

    // Fallback: pace time itself is too early (waypoints out of order) —
    // reset to predecessor's date+time as the minimum valid state.
    const prevDi = container.querySelector(`.wt-th-date[data-idx="${prevIdx}"] .wt-date-input`);
    const prevHs = container.querySelector(`.wt-th-time[data-idx="${prevIdx}"] .wt-time-select`);
    if (di && prevDi?.value) di.value = prevDi.value;
    if (hs && prevHs?.value != null) hs.value = prevHs.value;
  }
}

/**
 * Set the `min` attribute on each waypoint date input so the browser's
 * date picker grays out dates that would violate strict linear ordering.
 * No-op when strictLinearMode is off.
 */
function updateDateConstraints() {
  if (!strictLinearMode) return;
  const container = document.getElementById('weather-table-container');
  if (!container) return;
  const heads = Array.from(container.querySelectorAll('.wt-th-date'));
  for (const th of heads) {
    const i = parseInt(th.dataset.idx, 10);
    if (!Number.isFinite(i) || i <= 0) continue;
    const pt = weatherPoints[i];
    if (!pt?.isWaypoint) continue;
    const prevIdx = findAdjacentWaypointIndex(i, -1);
    const prevDi = prevIdx >= 0
      ? container.querySelector(`.wt-th-date[data-idx="${prevIdx}"] .wt-date-input`)
      : null;
    const di = th.querySelector('.wt-date-input');
    if (di && prevDi?.value) {
      di.min = prevDi.value;
      // Sync to open weather card
      const cardDi = document.querySelector(`.weather-card[data-col-idx="${i}"] .wc-date-input`);
      if (cardDi) cardDi.min = prevDi.value;
    }
  }
}

/**
 * One-stop sync: cascade interval times → enforce waypoint ordering →
 * cascade again.  The second cascade is needed because enforceTimeOrdering
 * may bump a waypoint to the next day, leaving the interval points that come
 * after it showing stale (pre-bump) times.
 */
function updateWeatherTimeAdjustButtons() {
  const container = document.getElementById('weather-table-container');
  if (!container) return;

  weatherPoints.forEach((pt, i) => {
    const locked = !pt?.isWaypoint;
    const thDate = container.querySelector(`.wt-th-date[data-idx="${i}"]`);
    const thTime = container.querySelector(`.wt-th-time[data-idx="${i}"]`);
    if (!thDate || !thTime) return;

    let canMinusDay = !locked;
    const canPlus = !locked;

    if (strictLinearMode && !locked && i > 0) {
      const prevIdx = findAdjacentWaypointIndex(i, -1);
      const prevTh = prevIdx >= 0 ? getWeatherDateHead(container, prevIdx) : null;
      const curMs = colToMs(thDate);
      const prevMs = prevTh ? colToMs(prevTh) : -Infinity;
      canMinusDay = curMs - 86400000 >= prevMs;
    }

    const dayMinus = thDate.querySelector('.wt-adj-day-minus');
    const dayPlus = thDate.querySelector('.wt-adj-day-plus');
    const hourMinus = thTime.querySelector('.wt-adj-hour-minus');
    const hourPlus = thTime.querySelector('.wt-adj-hour-plus');

    if (dayMinus) dayMinus.disabled = !canMinusDay;
    if (dayPlus) dayPlus.disabled = !canPlus;
    if (hourMinus) hourMinus.disabled = locked;
    if (hourPlus) hourPlus.disabled = !canPlus;
  });
  refreshWeatherDateDisplays(container);
}

function syncIntervalTimes() {
  cascadeIntervalTimes();
  enforceTimeOrdering();
  cascadeIntervalTimes();
  enforceTimeOrdering(); // re-check: cascade may have exposed new violations
}

/**
 * Like syncIntervalTimes but always anchors intervals from the preceding
 * waypoint, regardless of perSegmentMode.  Used when the user manually
 * edits a waypoint's date/time so that downstream interval points always
 * follow the edited waypoint.
 */
function syncIntervalTimesFromWP() {
  cascadeIntervalTimes(true);
  enforceTimeOrdering();
  cascadeIntervalTimes(true);
  enforceTimeOrdering(); // re-check: cascade may have exposed new violations
}

function syncPaceWeatherTimes(anchorIdx = null) {
  const container = document.getElementById('weather-table-container');
  let anchorEntry = null;
  if (container && anchorIdx != null && weatherPoints[anchorIdx]?.isWaypoint) {
    anchorEntry = {
      date: container.querySelector(`.wt-th-date[data-idx="${anchorIdx}"] .wt-date-input`)?.value || '',
      hour: container.querySelector(`.wt-th-time[data-idx="${anchorIdx}"] .wt-time-select`)?.value ?? '8',
    };
  }

  cascadeWeatherTimes();
  if (anchorEntry?.date) {
    const di = container.querySelector(`.wt-th-date[data-idx="${anchorIdx}"] .wt-date-input`);
    const hs = container.querySelector(`.wt-th-time[data-idx="${anchorIdx}"] .wt-time-select`);
    if (di) di.value = anchorEntry.date;
    if (hs) hs.value = String(anchorEntry.hour);
  }
  enforceTimeOrdering();
  saveWeatherSettings();
  cascadeWeatherTimes();
  if (anchorEntry?.date) {
    const di = container.querySelector(`.wt-th-date[data-idx="${anchorIdx}"] .wt-date-input`);
    const hs = container.querySelector(`.wt-th-time[data-idx="${anchorIdx}"] .wt-time-select`);
    if (di) di.value = anchorEntry.date;
    if (hs) hs.value = String(anchorEntry.hour);
  }
  enforceTimeOrdering();
}

// =========== Export / Import (GPX / KML) ===========

const exportModal = document.getElementById('export-modal');
const btnExportConfirm = document.getElementById('btn-export-confirm');
const btnExportCancel = document.getElementById('btn-export-cancel');

const EXPORT_PRESET_CONFIG = Object.freeze({
  'route-only': {
    label: '只分享路線',
    includeRoute: true,
    includeWeather: false,
    includeState: false,
    includeTiles: false,
    requiresMelmap: false,
  },
  'with-weather': {
    label: '含天氣',
    includeRoute: true,
    includeWeather: true,
    includeState: false,
    includeTiles: false,
    requiresMelmap: false,
  },
  'with-settings': {
    label: '含設定',
    includeRoute: true,
    includeWeather: true,
    includeState: true,
    includeTiles: false,
    requiresMelmap: true,
  },
  'with-offline': {
    label: '含離線包',
    includeRoute: true,
    includeWeather: true,
    includeState: true,
    includeTiles: true,
    requiresMelmap: true,
  },
});

const EXPORT_FORMAT_LABELS = Object.freeze({
  gpx: 'GPX · 戶外 / GPS App',
  kml: 'KML · 地圖工具',
  all: 'GPX + KML · 通用格式',
  melmap: '.melmap · Mapping Elf 完整還原',
});

function getCheckedExportValue(name, fallback) {
  return exportModal?.querySelector(`input[name="${name}"]:checked`)?.value || fallback;
}

function setCheckedExportValue(name, value) {
  const input = exportModal?.querySelector(`input[name="${name}"][value="${value}"]`);
  if (input) input.checked = true;
}

function getSelectedExportPreset() {
  return getCheckedExportValue('export-preset', 'with-weather');
}

function getSelectedExportFormat() {
  return getCheckedExportValue('export-fmt', 'gpx');
}

function applyExportPresetToDetailControls(preset = getSelectedExportPreset()) {
  const config = EXPORT_PRESET_CONFIG[preset] || EXPORT_PRESET_CONFIG['with-weather'];
  const route = document.getElementById('mappack-inc-route');
  const weather = document.getElementById('mappack-inc-weather');
  const state = document.getElementById('mappack-inc-state');
  const tiles = document.getElementById('mappack-inc-tiles');
  if (route) route.checked = config.includeRoute;
  if (weather) weather.checked = config.includeWeather;
  if (state) state.checked = config.includeState;
  if (tiles) tiles.checked = config.includeTiles;
  syncMelmapWeatherOption();
}

function syncMelmapWeatherOption() {
  const route = document.getElementById('mappack-inc-route');
  const weather = document.getElementById('mappack-inc-weather');
  const option = weather?.closest('.export-option');
  if (!weather) return;
  const hasRoute = route?.checked !== false;
  weather.disabled = !hasRoute;
  if (!hasRoute) weather.checked = false;
  option?.classList.toggle('is-disabled', !hasRoute);
}

function syncExportModalState() {
  let fmt = getSelectedExportFormat();
  let preset = getSelectedExportPreset();
  const presetConfig = EXPORT_PRESET_CONFIG[preset] || EXPORT_PRESET_CONFIG['with-weather'];

  if (presetConfig.requiresMelmap && fmt !== 'melmap') {
    fmt = 'melmap';
    setCheckedExportValue('export-fmt', 'melmap');
  }

  if (fmt !== 'melmap' && presetConfig.requiresMelmap) {
    preset = 'with-weather';
    setCheckedExportValue('export-preset', preset);
    applyExportPresetToDetailControls(preset);
  }

  const sub = document.getElementById('melmap-sub-options');
  if (sub) sub.style.display = fmt === 'melmap' ? '' : 'none';

  syncMelmapWeatherOption();
  if (fmt === 'melmap') updateMapPackTileOptionState();
  updateExportPlanSummary();
}

function readExportPlan() {
  const fmt = getSelectedExportFormat();
  const preset = getSelectedExportPreset();
  const config = EXPORT_PRESET_CONFIG[preset] || EXPORT_PRESET_CONFIG['with-weather'];

  if (fmt !== 'melmap') {
    return {
      format: fmt,
      preset,
      includeRoute: true,
      includeWeather: config.includeWeather !== false,
      includeState: false,
      includeTiles: false,
    };
  }

  const includeRoute = document.getElementById('mappack-inc-route')?.checked === true;
  return {
    format: fmt,
    preset,
    includeRoute,
    includeWeather: includeRoute && document.getElementById('mappack-inc-weather')?.checked === true,
    includeState: document.getElementById('mappack-inc-state')?.checked === true,
    includeTiles: document.getElementById('mappack-inc-tiles')?.checked === true,
  };
}

function updateExportPlanSummary() {
  const summary = document.getElementById('export-plan-summary');
  if (!summary) return;
  const plan = readExportPlan();
  const content = [];
  if (plan.includeRoute) content.push('路線');
  if (plan.includeRoute && plan.includeWeather) content.push('天氣');
  if (plan.includeState) content.push('設定');
  if (plan.includeTiles) content.push('離線包');
  if (content.length === 0) content.push('尚未選擇內容');
  summary.textContent = `${EXPORT_FORMAT_LABELS[plan.format] || '匯出'} · ${content.join('、')}`;
}

function openExportModal() {
  const fmt = exportModal.querySelector('input[name="export-fmt"]:checked')?.value || 'gpx';
  // For non-melmap formats, a route is required. For melmap, we gate per-option
  // inside doExportMapPack so user can export state-only.
  if (fmt !== 'melmap' && currentRouteCoords.length === 0) {
    showNotification('請先建立路線', 'warning');
    return;
  }
  updateMapPackTileOptionState();

  // Pre-fill route name input
  const nameInput = document.getElementById('export-filename-input');
  if (nameInput) {
    nameInput.value = buildDefaultRouteName();
  }

  applyExportPresetToDetailControls(getSelectedExportPreset());
  syncExportModalState();
  document.body.classList.add('modal-open');
  exportModal.classList.remove('hidden');
}

// Toggle .melmap detail visibility and preset-driven content.
exportModal?.querySelectorAll('input[name="export-fmt"]').forEach((r) => {
  r.addEventListener('change', () => {
    if (r.checked && r.value !== 'melmap') {
      const preset = getSelectedExportPreset();
      if (EXPORT_PRESET_CONFIG[preset]?.requiresMelmap) {
        setCheckedExportValue('export-preset', 'with-weather');
        applyExportPresetToDetailControls('with-weather');
      }
    }
    syncExportModalState();
  });
});

exportModal?.querySelectorAll('input[name="export-preset"]').forEach((r) => {
  r.addEventListener('change', () => {
    if (!r.checked) return;
    applyExportPresetToDetailControls(r.value);
    syncExportModalState();
  });
});

['mappack-inc-route', 'mappack-inc-weather', 'mappack-inc-state', 'mappack-inc-tiles'].forEach((id) => {
  document.getElementById(id)?.addEventListener('change', () => {
    syncMelmapWeatherOption();
    if (id === 'mappack-inc-tiles') updateMapPackTileOptionState();
    updateExportPlanSummary();
  });
});

/**
 * Generate a default route name: [Highest Point Name]-[Type]
 * highest point: point with the maximum elevation in the current route.
 * type: 單程 (single), 來回 (roundtrip), or O繞 (oloop)
 */
function buildDefaultRouteName() {
  if (currentRouteCoords.length === 0) return '';

  // 1. Find point with highest elevation
  let maxElev = -Infinity;
  let maxIdx = 0;
  for (let i = 0; i < currentElevations.length; i++) {
    const e = currentElevations[i];
    if (e != null && e > maxElev) {
      maxElev = e;
      maxIdx = i;
    }
  }
  const maxCoord = currentRouteCoords[maxIdx];
  if (!maxCoord) return '未命名路線';

  // 2. Try to find name of the highest point
  let name = '';
  let minD = 50; // allow 50m tolerance for "peak" markers
  mapManager.waypoints.forEach(([lat, lng]) => {
    const d = haversineDistance(maxCoord, [lat, lng]);
    if (d < minD) {
      const wpName = getEffectiveName(lat, lng);
      // Skip generic waypoint names
      if (wpName && wpName !== '起點' && wpName !== '終點' && !wpName.startsWith('航點')) {
        name = wpName;
        minD = d;
      }
    }
  });

  // Secondary: Use geocoded name of the highest point itself
  if (!name) {
    const geoName = getPlaceName(maxCoord[0], maxCoord[1]);
    if (geoName && geoName !== '起點' && geoName !== '終點' && !geoName.startsWith('航點')) {
      name = geoName;
    }
  }

  // Tertiary: Start point name
  if (!name) {
    const startWp = mapManager.waypoints[0];
    if (startWp) {
      const startName = getEffectiveName(startWp[0], startWp[1]);
      if (startName && startName !== '起點') name = startName;
    }
  }

  if (!name) name = '路線';

  const suffix = oLoopMode ? '-O繞' : (roundTripMode ? '-來回' : '-單程');
  return `${name}${suffix}`;
}

function buildExportFilenameBase() {
  const nameInput = document.getElementById('export-filename-input');
  let namePart = nameInput ? nameInput.value.trim() : '';

  if (!namePart) {
    namePart = buildDefaultRouteName() || 'MappingElf';
  }

  // Clean filename
  namePart = namePart.replace(/[\\/:*?"<>|]/g, '_');

  const now = new Date();
  const ts = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;

  return `${namePart}_${ts}`;
}

function distanceForCoords(coords = []) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineDistance(coords[i - 1], coords[i]);
  }
  return total;
}

function boundsForCoordsObject(coords = []) {
  if (!coords.length) return null;
  const lats = coords.map(([lat]) => lat).filter(Number.isFinite);
  const lngs = coords.map(([, lng]) => lng).filter(Number.isFinite);
  if (!lats.length || !lngs.length) return null;
  return {
    north: Math.max(...lats),
    south: Math.min(...lats),
    east: Math.max(...lngs),
    west: Math.min(...lngs),
  };
}

function routeFingerprintForCoords(coords = []) {
  let hash = 2166136261;
  const text = coords
    .map(([lat, lng]) => `${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`)
    .join('|');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `route-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function buildExportRouteMeta(routeName, coords = currentRouteCoords) {
  if (!coords?.length) return null;
  const fingerprint = routeFingerprintForCoords(coords);
  return {
    id: fingerprint,
    fingerprint,
    name: routeName || buildDefaultRouteName() || 'Mapping Elf Track',
    distanceM: distanceForCoords(coords),
    pointCount: coords.length,
    waypointCount: mapManager.waypoints.length,
    bounds: boundsForCoordsObject(coords),
  };
}

function closeExportModal() {
  document.body.classList.remove('modal-open');
  exportModal.classList.add('hidden');
}

// Accidental backdrop click-to-close removed per user request to "lock" interaction.
// Modal must be closed via explicit Confirm / Cancel buttons.
// exportModal?.addEventListener('click', (e) => {
//   if (e.target === exportModal) closeExportModal();
// });
btnExportCancel?.addEventListener('click', closeExportModal);
btnExportConfirm?.addEventListener('click', async () => {
  const plan = readExportPlan();
  if (plan.format === 'melmap') {
    if (plan.includeTiles) {
      const tilePolicy = getOfflineTileExportPolicy();
      if (!tilePolicy.allowed) {
        showNotification(tilePolicy.reason || OFFLINE_TILE_EXPORT_UNAVAILABLE_MESSAGE, 'warning');
        updateMapPackTileOptionState();
        return;
      }
    }
    if (!plan.includeRoute && !plan.includeTiles && !plan.includeState) {
      showNotification('請至少勾選一項離線地圖包內容', 'warning');
      return;
    }
    if ((plan.includeRoute || plan.includeTiles) && currentRouteCoords.length === 0) {
      showNotification('匯出路線/圖磚前請先建立路線', 'warning');
      return;
    }

    const nameInput = document.getElementById('export-filename-input');
    const routeName = nameInput ? nameInput.value.trim() : buildDefaultRouteName();

    closeExportModal();
    await doExportMapPack(buildExportFilenameBase(), routeName, plan);
    return;
  }
  closeExportModal();
  try {
    await doExport(plan.format, plan);
  } catch (err) {
    console.error(err);
    showNotification('匯出失敗', 'error');
  }
});

// =========== Favorites ===========

const favoritesReplaceModal = document.getElementById('favorites-replace-modal');
let favoriteExportRequestSeq = 0;

function _escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const ROUTE_LIBRARY_ACTION_ICONS = Object.freeze({
  load: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 17l5-5-5-5v4H3v2h12v4l-5 0zM19 3h-8v2h8v14h-8v2h8c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" fill="currentColor"/></svg>',
  terrain: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M21 5v14H3V5h18zm-2 2H5v3h14V7zm0 5H5v5h14v-5z" fill="currentColor" opacity="0.7"/><path d="M7 10l2-3h6l2 3-5 4-5-4z" fill="currentColor" opacity="0.9"/></svg>',
  export: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" fill="currentColor"/></svg>',
  delete: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4h-3.5z" fill="currentColor"/></svg>',
});

function routeLibraryActionButton({ action, id, label, icon, className = '' }) {
  const safeId = _escapeHtml(id);
  const safeLabel = _escapeHtml(label);
  return `<button type="button" class="btn-secondary route-library-mini-btn route-library-icon-action ${className}" data-favorite-${action}="${safeId}" title="${safeLabel}" aria-label="${safeLabel}">${ROUTE_LIBRARY_ACTION_ICONS[icon]}</button>`;
}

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

function routeDistanceForLibrary() {
  if (elevationProfile?.distances?.length > 0) {
    return elevationProfile.distances[elevationProfile.distances.length - 1] || 0;
  }
  let total = 0;
  for (let i = 1; i < currentRouteCoords.length; i++) {
    total += haversineDistance(currentRouteCoords[i - 1], currentRouteCoords[i]);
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
  if (mapManager.waypoints.length < 2) return null;
  return favorites.find((fav) => waypointsMatch(fav.waypoints, mapManager.waypoints)) || null;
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
  const hasRoute = mapManager.waypoints.length >= 2 || currentRouteCoords.length >= 2;
  const canSaveRoute = mapManager.waypoints.length >= 2;
  const saved = findSavedCurrentRoute();

  if (nameEl) nameEl.textContent = hasRoute ? (buildDefaultRouteName() || '目前路線') : '目前路線';
  if (metaEl) {
    if (!hasRoute) {
      metaEl.textContent = '尚未建立路線';
    } else {
      const wpCount = mapManager.waypoints.length;
      const distance = routeDistanceForLibrary();
      const routeLabel = ROUTE_MODE_LABELS[routeEngine.mode] || routeEngine.mode || '路線';
      const activityLabel = SPEED_ACTIVITY_LABELS[speedActivity] || speedActivity || '配速';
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
  if (typeof update3dButtonBadge === 'function') update3dButtonBadge();
}

function persistFavorites() {
  try { localStorage.setItem(LS_FAVORITES_KEY, JSON.stringify(favorites)); } catch (_) { }
}

function captureFavorite(name) {
  const wps = mapManager.waypoints.map(([a, b]) => [a, b]);

  const customNames = {};
  wps.forEach(([la, ln]) => {
    const k = _geocodeKey(la, ln);
    const eff = getEffectiveName(la, ln);
    if (eff) customNames[k] = eff;
  });

  const weather = wps.map(() => ({ date: null, time: null, weather: {} }));
  if (Array.isArray(weatherPoints)) {
    weatherPoints.forEach((pt, colIdx) => {
      if (!pt?.isWaypoint || pt.isReturn || pt.wpIndex == null) return;
      const wpIdx = pt.wpIndex;
      if (wpIdx < 0 || wpIdx >= weather.length) return;
      const di = document.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`);
      const ts = document.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`);
      if (di?.value) weather[wpIdx].date = di.value;
      if (ts?.value) weather[wpIdx].time = `${String(ts.value).padStart(2, '0')}:00`;

      const cellMap = getSavedWeatherCells(pt);
      if (cellMap) {
        const labelled = {};
        WEATHER_ROWS.forEach(r => {
          const v = getSavedWeatherCellValue(cellMap, r.key);
          if (v && v !== '—') labelled[r.label] = v;
        });
        if (Object.keys(labelled).length) weather[wpIdx].weather = labelled;
      }
    });
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name || buildDefaultRouteName() || '未命名路線',
    savedAt: Date.now(),
    waypoints: wps,
    customNames,
    weather,
    settings: {
      routeMode: routeEngine.mode,
      roundTripMode,
      oLoopMode,
      speedIntervalMode,
      speedActivity,
      paceParams: JSON.parse(JSON.stringify(paceParams)),
      paceUnit,
      segmentIntervalKm,
      perSegmentMode,
      strictLinearMode,
    },
  };
}

// applySettingsFromStorage() covers most UI sync; this handles the rest:
// nav-mode radios, speed-activity/pace-unit selects, pace-params form inputs,
// segment-interval input, pace-params panel visibility.
function _syncExtraSettingsUI() {
  const navVal = roundTripMode ? 'roundtrip' : (oLoopMode ? 'oloop' : 'single');
  const navRadio = document.getElementById(`nav-mode-${navVal}`);
  if (navRadio) navRadio.checked = true;

  const speedActivityEl = document.getElementById('speed-activity-select');
  if (speedActivityEl) speedActivityEl.value = speedActivity;

  const puSel = document.getElementById('pace-unit-select');
  if (puSel) puSel.value = paceUnit;

  const segEl = document.getElementById('segment-interval-input');
  if (segEl && segmentIntervalKm > 0) segEl.value = String(segmentIntervalKm);

  const paceFlat = document.getElementById('pace-flat-input');
  const paceBody = document.getElementById('pace-body-weight');
  const pacePack = document.getElementById('pace-pack-weight');
  const paceFatigue = document.getElementById('pace-fatigue-level');
  const paceRestE = document.getElementById('pace-rest-every');
  const paceRestM = document.getElementById('pace-rest-minutes');
  if (paceFlat) {
    const kmh = paceParams.flatPaceKmH;
    paceFlat.value = (kmh != null && typeof kmhToDisplay === 'function')
      ? String(kmhToDisplay(kmh)) : '';
  }
  if (paceBody) paceBody.value = paceParams.bodyWeightKg ?? 70;
  if (pacePack) pacePack.value = paceParams.packWeightKg ?? 0;
  if (paceFatigue) paceFatigue.value = paceParams.fatigueLevel ?? 'general';
  if (paceRestE) paceRestE.value = paceParams.restEveryH ?? 1.0;
  if (paceRestM) paceRestM.value = paceParams.restMinutes ?? 10;

  const paceParamsPanel = document.getElementById('pace-params-panel');
  if (paceParamsPanel) paceParamsPanel.style.display = (speedIntervalMode || segmentIntervalKm > 0) ? '' : 'none';

  if (typeof updateFlatPlaceholder === 'function') updateFlatPlaceholder();
  if (typeof syncPaceActivityApplicabilityUi === 'function') syncPaceActivityApplicabilityUi();
  if (typeof syncPaceCalibrationUI === 'function') syncPaceCalibrationUI();
}

// True when a favourite is already the live route with all route-/pace-affecting
// settings unchanged, so (re)loading it would needlessly re-plan the route and
// re-fetch weather/圖資 for no visible change. Custom names alone don't count —
// they don't trigger a network refetch. Used to skip redundant reloads when the
// user re-selects the route that's already showing without editing any params.
function favoriteAlreadyLoaded(fav) {
  if (!fav || importedTrackMode) return false;
  if (!waypointsMatch(fav.waypoints, mapManager.waypoints)) return false;
  if (currentRouteCoords.length < 2) return false;
  const s = fav.settings || {};
  const rtMode = !!s.roundTripMode;
  const oLoop = rtMode ? false : !!s.oLoopMode;
  if ((s.routeMode || 'hiking') !== routeEngine.mode) return false;
  if (rtMode !== roundTripMode) return false;
  if (oLoop !== oLoopMode) return false;
  if (!!s.speedIntervalMode !== speedIntervalMode) return false;
  const favActivity = normalizeSpeedActivity(s.speedActivity || defaultActivityForRouteMode(s.routeMode || 'hiking'));
  if (favActivity !== speedActivity) return false;
  if ((s.paceUnit || 'kmh') !== paceUnit) return false;
  if ((Number(s.segmentIntervalKm) || 0) !== (Number(segmentIntervalKm) || 0)) return false;
  if (!!s.perSegmentMode !== perSegmentMode) return false;
  if ((s.strictLinearMode !== false) !== strictLinearMode) return false;
  const favPace = JSON.stringify({ ...DEFAULT_PACE_PARAMS, ...(s.paceParams || {}) });
  if (favPace !== JSON.stringify({ ...DEFAULT_PACE_PARAMS, ...paceParams })) return false;
  return true;
}

function loadFavorite(fav) {
  if (!fav || !Array.isArray(fav.waypoints) || fav.waypoints.length < 2) {
    showNotification('最愛路線資料無效', 'error');
    return;
  }
  // Nothing to reload: the route is already on screen with identical settings, so
  // keep the existing route/weather/圖資 instead of re-planning and re-fetching.
  if (favoriteAlreadyLoaded(fav)) {
    updateRouteLibraryCurrent();
    showNotification(`「${fav.name}」已是目前路線`, 'info', 1500);
    return;
  }
  history.suppressed = true;
  try {
    const s = fav.settings || {};
    const rtMode = !!s.roundTripMode;
    let oLoop = !!s.oLoopMode;
    if (rtMode && oLoop) oLoop = false;
    localStorage.setItem(LS_ROUTE_MODE_KEY, s.routeMode || 'hiking');
    localStorage.setItem(LS_ROUNDTRIP_KEY, rtMode ? '1' : '0');
    localStorage.setItem(LS_OLOOP_KEY, oLoop ? '1' : '0');
    localStorage.setItem(LS_SPEED_MODE_KEY, s.speedIntervalMode ? '1' : '0');
    localStorage.setItem(LS_SPEED_ACTIVITY_KEY, normalizeSpeedActivity(s.speedActivity || defaultActivityForRouteMode(s.routeMode || 'hiking')));
    const mergedPace = { ...DEFAULT_PACE_PARAMS, ...(s.paceParams || {}) };
    localStorage.setItem(LS_PACE_PARAMS_KEY, JSON.stringify(mergedPace));
    localStorage.setItem(LS_PACE_UNIT_KEY, s.paceUnit || 'kmh');
    localStorage.setItem(LS_SEGMENT_KEY, String(Number(s.segmentIntervalKm) || 0));
    localStorage.setItem(LS_PER_SEGMENT_KEY, s.perSegmentMode ? '1' : '0');
    localStorage.setItem(LS_STRICT_LINEAR_KEY, s.strictLinearMode !== false ? '1' : '0');

    applySettingsFromStorage();
    _syncExtraSettingsUI();

    Object.keys(waypointCustomNames).forEach(k => delete waypointCustomNames[k]);
    Object.assign(waypointCustomNames, fav.customNames || {});
    try { localStorage.setItem(LS_CUSTOM_NAMES_KEY, JSON.stringify(waypointCustomNames)); } catch (_) { }

    if (fav.weather && fav.weather.some(w => w && (w.date || w.time || Object.keys(w.weather || {}).length))) {
      window._pendingGpxDates = fav.weather;
    } else {
      delete window._pendingGpxDates;
    }

    importedTrackMode = false;
    importedIntermediatePoints = [];
    importedWaypointMeta = [];
    clearImportedTrackSession();
    if (typeof syncTrackModeUI === 'function') syncTrackModeUI();
    _wcStates.clear();
    _wcTiledMode = false;
    _wcTiledAutoOpenedCols.clear();
    mapManager.setWeatherCardTiledMode(false);
    mapManager.closeWeatherPopup();
    mapManager.clearIntermediateMarkers();

    // Reset stale derived state so updateWaypointList / renderWeatherPanel
    // don't pick up the previous route's labels, distances, or colors
    // before debouncedCalculateRoute repopulates them.
    weatherPoints = [];
    waypointCumDistM = [];
    waypointGradColors = [];
    setCurrentRouteData([], []);
    allAlternatives = [];
    lastWaypoints = [];
    pendingNewWaypointIndex = null;

    const cb = mapManager.onWaypointChange;
    mapManager.onWaypointChange = () => { };
    try {
      mapManager.clearWaypoints();
      fav.waypoints.forEach(([lat, lng]) => mapManager.addWaypoint(lat, lng));
    } finally {
      mapManager.onWaypointChange = cb;
    }
  } finally {
    history.suppressed = false;
  }
  history.current = _captureSnapshot();
  skipAutoGeocode = true;
  try { onWaypointsChanged(mapManager.waypoints); }
  finally { skipAutoGeocode = false; }
  mapManager.fitToRoute();
  _updateHistoryButtons();
  updateRouteLibraryCurrent();
  showNotification(`已載入「${fav.name}」`, 'success');
}

function deleteFavorite(id) {
  favoriteExportRequestSeq += 1;
  const n = favorites.length;
  favorites = favorites.filter(f => f.id !== id);
  if (favorites.length !== n) {
    clearTerrainCacheEntry(`fav:${id}`);
    delete terrainViewStates[`fav:${id}`];
    if (terrainViewerController.getTerrainActiveRouteKey() === `fav:${id}`) {
      terrainViewerController.setTerrainActiveRouteKey(null);
      terrainViewerController.setTerrainActiveCacheKey(null);
    }
    persistFavorites();
    renderFavoritesList();
    showNotification('已從最愛移除', 'info', 1200);
  }
}

function waitForFavoriteRouteReady(fav, requestId, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let sawRoutePlanning = isProcessing || isRouteWeatherBusy();

    const check = () => {
      if (requestId !== favoriteExportRequestSeq) {
        resolve(false);
        return;
      }

      const currentMatchesFavorite = waypointsMatch(fav?.waypoints, mapManager.waypoints);
      sawRoutePlanning ||= isProcessing || isRouteWeatherBusy();

      if (currentMatchesFavorite && currentRouteCoords.length >= 2 && !isProcessing && !isRouteWeatherBusy()) {
        resolve(true);
        return;
      }

      if (
        sawRoutePlanning
        && currentMatchesFavorite
        && !isProcessing
        && !isRouteWeatherBusy()
        && !pendingUpdate
        && currentRouteCoords.length < 2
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
    showNotification('最愛路線資料無效', 'error');
    return;
  }

  const requestId = ++favoriteExportRequestSeq;
  loadFavorite(fav);
  const ready = await waitForFavoriteRouteReady(fav, requestId);
  if (requestId !== favoriteExportRequestSeq) return;

  if (!ready) {
    showNotification('找不到合適路徑', 'warning');
    return;
  }

  openExportModal();
  const nameInput = document.getElementById('export-filename-input');
  if (nameInput && fav.name) {
    nameInput.value = fav.name;
    updateExportPlanSummary();
  }
}

// Build (or reuse the cached) 3D terrain for a favourite. Loads the favourite's
// route first if it isn't already the current one, then opens the viewer keyed
// to the favourite id so its elevation grid is cached for next time.
async function open3dForFavorite(fav) {
  if (!fav || !Array.isArray(fav.waypoints) || fav.waypoints.length < 2) {
    showNotification('最愛路線資料無效', 'error');
    return;
  }

  const alreadyCurrent = waypointsMatch(fav.waypoints, mapManager.waypoints)
    && currentRouteCoords.length >= 2;

  if (!alreadyCurrent) {
    const requestId = ++favoriteExportRequestSeq;
    loadFavorite(fav);
    const ready = await waitForFavoriteRouteReady(fav, requestId);
    if (requestId !== favoriteExportRequestSeq) return;
    if (!ready) {
      showNotification('找不到合適路徑', 'warning');
      return;
    }
  }

  terrainViewerController.setTerrainActiveRouteKey(`fav:${fav.id}`);
  terrainViewerController.setTerrainCurrentRouteSnapshot(null);
  await openTerrainViewer(`fav:${fav.id}`);
}

function closeReplaceModal() {
  if (!favoritesReplaceModal) return;
  favoritesReplaceModal.classList.add('hidden');
}

function renderFavoritesContainer(container) {
  if (!container) return;
  if (favorites.length === 0) {
    container.innerHTML = '<div class="route-library-empty">尚未加入最愛</div>';
    return;
  }
  container.innerHTML = favorites.map(f => {
    const count = Array.isArray(f.waypoints) ? f.waypoints.length : 0;
    const dateStr = new Date(f.savedAt || Date.now()).toLocaleString(getLanguage(), {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    return `
      <div class="favorite-item" data-id="${_escapeHtml(f.id)}" role="button" tabindex="0">
        <div class="fav-info">
          <div class="fav-name">${_escapeHtml(f.name || '未命名路線')}</div>
          <div class="fav-meta">${count} 個航點 · ${_escapeHtml(dateStr)}</div>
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

function renderFavoritesList() {
  renderFavoritesContainer(document.getElementById('route-library-list'));
  updateRouteLibraryCurrent();
}

function _bindFavoriteItemInteractions(container) {
  container.querySelectorAll('[data-favorite-load]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      favoriteExportRequestSeq += 1;
      const fav = favorites.find(f => f.id === btn.dataset.favoriteLoad);
      if (fav) loadFavorite(fav);
    });
  });
  container.querySelectorAll('[data-favorite-terrain]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const fav = favorites.find(f => f.id === btn.dataset.favoriteTerrain);
      if (fav) open3dForFavorite(fav);
    });
  });
  container.querySelectorAll('[data-favorite-export]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const fav = favorites.find(f => f.id === btn.dataset.favoriteExport);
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
      const fav = favorites.find(f => f.id === item.dataset.id);
      if (fav) loadFavorite(fav);
    });
    item.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      favoriteExportRequestSeq += 1;
      const fav = favorites.find(f => f.id === item.dataset.id);
      if (fav) loadFavorite(fav);
    });
  });
}

function handleAddFavorite() {
  if (mapManager.waypoints.length < 2) {
    showNotification('至少需 2 個航點才能加入最愛', 'warning');
    return;
  }
  const name = buildDefaultRouteName() || null;
  if (favorites.length >= FAVORITES_MAX) {
    openReplaceFlow(name);
    return;
  }
  favorites.unshift(captureFavorite(name));
  persistFavorites();
  renderFavoritesList();
  openRouteLibrary('saved');
  showNotification('已加到最愛', 'success');
}

function openReplaceFlow(pendingName) {
  if (!favoritesReplaceModal) return;
  const pending = captureFavorite(pendingName);
  const list = document.getElementById('favorites-replace-list');
  if (!list) return;
  list.innerHTML = favorites.map(f => `
    <button class="btn-secondary replace-target" data-id="${_escapeHtml(f.id)}">
      <div class="replace-target-name">取代「${_escapeHtml(f.name || '未命名路線')}」</div>
      <div class="replace-target-meta">${_escapeHtml(new Date(f.savedAt).toLocaleString(getLanguage()))}</div>
    </button>`).join('');
  list.querySelectorAll('.replace-target').forEach(btn => btn.addEventListener('click', (e) => {
    const id = e.currentTarget.dataset.id;
    clearTerrainCacheEntry(`fav:${id}`);
    favorites = favorites.map(f => f.id === id ? pending : f);
    persistFavorites();
    renderFavoritesList();
    closeReplaceModal();
    showNotification('已取代最愛路線', 'success');
  }));
  favoritesReplaceModal.classList.remove('hidden');
}

document.getElementById('btn-favorite-add')?.addEventListener('click', handleAddFavorite);
document.getElementById('btn-favorites-replace-cancel')?.addEventListener('click', closeReplaceModal);
document.getElementById('btn-pace-reset')?.addEventListener('click', resetPaceToAnchor);

/**
 * Collect all weather-column data for export (date, time, weather rows).
 * Returns array parallel to weatherPoints.
 */
function collectExportData() {
  const container = document.getElementById('weather-table-container');
  return weatherPoints.map((pt, colIdx) => {
    const date = container?.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`)?.value || '';
    const h = container?.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`)?.value;
    const hour = h != null ? parseInt(h) : 0;
    const time = h != null ? `${String(hour).padStart(2, '0')}:00` : '';
    const cached = date ? getWeatherCacheData(pt, date, hour) : null;
    const weather = {};
    if (cached) {
      WEATHER_ROWS.forEach(row => {
        const val = getCellValue(cached, row.key, pt);
        if (val && val !== '—') weather[row.key] = { label: row.label, value: val };
      });
    } else {
      // Fallback: use saved display-cell values (survives date/coord changes and page reload)
      const savedCells = getSavedWeatherCells(pt);
      if (savedCells) {
        WEATHER_ROWS.forEach(row => {
          const val = getSavedWeatherCellValue(savedCells, row.key);
          if (val && val !== '—') weather[row.key] = { label: row.label, value: val };
        });
      }
    }
    const windyUrl = date ? buildWindyUrl(pt.lat, pt.lng, date, hour) : '';
    return {
      lat: pt.lat,
      lng: pt.lng,
      label: pt.label,
      isWaypoint: pt.isWaypoint || false,
      isReturn: pt.isReturn || false,
      wpIndex: pt.wpIndex,
      cum: pt._cum || 0,
      ele: pt._ele ?? null,
      date,
      time,
      hour,
      weather,
      windyUrl,
    };
  });
}

/**
 * Prepare route coords and elevations for export. If the route is an un-imported
 * round-trip track, mirror the outbound coords so the exported track actually goes back.
 */
function getExportRouteData() {
  let exportCoords = currentRouteCoords;
  let exportElevations = currentElevations;

  if (!importedTrackMode && currentRouteCoords.length > 1) {
    const startC = currentRouteCoords[0];
    const endC = currentRouteCoords[currentRouteCoords.length - 1];
    const isClosed = haversineDistance(startC, endC) < 20;

    if (roundTripMode && !isClosed) {
      const revC = [];
      const revE = [];
      for (let i = currentRouteCoords.length - 2; i >= 0; i--) {
        revC.push(currentRouteCoords[i]);
        if (currentElevations && currentElevations.length === currentRouteCoords.length) {
          revE.push(currentElevations[i]);
        }
      }
      exportCoords = currentRouteCoords.concat(revC);
      if (revE.length > 0) {
        exportElevations = currentElevations.concat(revE);
      }
    } else if (oLoopMode && !isClosed) {
      // For O-loop, if not closed, add a straight segment back to start
      exportCoords = currentRouteCoords.concat([startC]);
      if (currentElevations && currentElevations.length === currentRouteCoords.length) {
        exportElevations = currentElevations.concat([currentElevations[0]]);
      }
    }
  }
  return { exportCoords, exportElevations };
}

/**
 * Collect per-waypoint date/time/weather for GPX (indexed by wpIndex).
 */
function collectSegmentDates() {
  const exportData = collectExportData();
  const result = mapManager.waypoints.map(() => null);
  exportData.forEach(d => {
    if (!d.isWaypoint || d.isReturn || d.wpIndex === undefined) return;
    result[d.wpIndex] = { date: d.date, time: d.time, weather: d.weather };
  });
  return result;
}

async function doExport(fmt, plan = readExportPlan()) {
  if (hasActiveLongComputeTask()) { showLongComputeBusyNotice(); return; }
  const nameInput = document.getElementById('export-filename-input');
  const routeName = (nameInput ? nameInput.value.trim() : null) || buildDefaultRouteName() || 'Mapping Elf Track';
  const filename = buildExportFilenameBase();
  const includeWeather = plan.includeWeather !== false;

  // Serialising a multi-thousand-point track (plus the native share sheet) runs
  // long enough to look stuck. The route data is snapshotted below before any
  // await, so this is display-only ('none') — route editing stays free.
  const busyTask = beginRouteWeatherBusyTask({
    title: '匯出路線檔案', detail: '準備資料...', progress: 0, lockScope: 'none',
  });

  try {
    const wpData = collectExportData();
    const { exportCoords, exportElevations } = getExportRouteData();
    const { GpxExporter, KmlExporter } = await ensureRouteExporters();

    if (fmt === 'gpx' || fmt === 'all') {
      busyTask.set({ detail: '產生 GPX...', progress: fmt === 'all' ? 20 : 40 });
      const gpx = GpxExporter.generate(wpData, exportCoords, exportElevations, routeName, { includeWeather });
      busyTask.set({ detail: '準備分享...', progress: fmt === 'all' ? 45 : 80 });
      await platform.shareFile(GpxExporter.createDownloadPayload(gpx, `${filename}.gpx`));
    }

    if (fmt === 'kml' || fmt === 'all') {
      busyTask.set({ detail: '產生 KML...', progress: fmt === 'all' ? 60 : 40 });
      const kml = KmlExporter.generate(wpData, exportCoords, exportElevations, routeName, { includeWeather });
      busyTask.set({ detail: '準備分享...', progress: 85 });
      await platform.shareFile(KmlExporter.createDownloadPayload(kml, `${filename}.kml`));
    }

    const label = fmt === 'all' ? 'GPX + KML' : fmt.toUpperCase();
    showNotification(`${label} 檔案已準備分享${includeWeather ? '（含天氣）' : '（只含路線）'}`, 'success');
  } finally {
    busyTask.end();
  }
}

/**
 * Persist the current imported-track session so a page refresh can restore the
 * track polyline, waypoints, and intermediate markers without re-routing.
 * Only called while importedTrackMode is true.
 */
function saveImportedTrackSession() {
  try {
    const payload = {
      coords: currentRouteCoords,
      elevations: currentElevations,
      waypoints: mapManager.waypoints,
      waypointMeta: mapManager.waypoints.map((_, i) => ({
        ...(importedWaypointMeta[i] || {}),
        ...(mapManager.getWaypointMetadata(i) || {}),
      })),
      intermediates: importedIntermediatePoints,
    };
    localStorage.setItem(LS_IMPORTED_TRACK_KEY, JSON.stringify(payload));
  } catch (_) { }
}

function clearImportedTrackSession() {
  try { localStorage.removeItem(LS_IMPORTED_TRACK_KEY); } catch (_) { }
}

/**
 * Restore a previously saved imported-track session. Mirrors the track branch
 * of importFile() without touching custom-name storage (already persisted).
 */
async function restoreImportedTrack(session) {
  const coords = Array.isArray(session.coords) ? session.coords : [];
  const elevations = Array.isArray(session.elevations) ? session.elevations : [];
  const waypoints = Array.isArray(session.waypoints) ? session.waypoints : [];
  const intermediates = Array.isArray(session.intermediates) ? session.intermediates : [];
  const waypointMeta = Array.isArray(session.waypointMeta) ? session.waypointMeta : [];
  if (coords.length < 2) return false;

  importedTrackMode = true;
  importedIntermediatePoints = intermediates;
  importedWaypointMeta = waypointMeta;
  syncTrackModeUI();

  mapManager.drawRoute(coords);
  setCurrentRouteData(coords, elevations);

  if (waypoints.length > 0) {
    skipAutoGeocode = true;
    mapManager.setWaypointsFromImport(waypoints, waypointMeta);
    ensureWaypointIds(waypointMeta.map(meta => meta?.waypointId || null));
    skipAutoGeocode = false;
  }

  await elevationProfile.updateWithData(coords, elevations);
  const totalDist = elevationProfile.distances.at(-1) || 0;
  const epStats = elevationProfile._calcStats();
  statDistance.textContent = formatDistance(totalDist);
  updateElevationStats(epStats);

  mapManager.fitToRoute();
  updateTimeStat();
  renderWeatherPanel();
  return true;
}

/**
 * Apply a parsed import result (from GpxExporter / KmlExporter)
 * to the map — same semantics as the original inline importFile logic.
 * Extracted so that .melmap imports can reuse it.
 */
async function applyImportedResult(result) {
  // Bulk import: suppress per-waypoint history entries and record one entry
  // for the whole import at the end.
  const _wasSuppressed = history.suppressed;
  history.suppressed = true;
  try {
    await _applyImportedResultCore(result);
  } finally {
    history.suppressed = _wasSuppressed;
  }
  historyRecord();
}

async function _applyImportedResultCore(result) {
  if (result.trackPoints.length > 0) {
    const coords = result.trackPoints.map((p) => [p.lat, p.lon]);

    let elevations = result.trackPoints.map((p) => p.ele);
    for (let i = 0; i < elevations.length; i++) {
      if (elevations[i] === null) {
        let nextI = i + 1;
        while (nextI < elevations.length && elevations[nextI] === null) nextI++;
        if (nextI < elevations.length) {
          const prev = i > 0 ? elevations[i - 1] : elevations[nextI];
          const next = elevations[nextI];
          const frac = 1 / (nextI - (i - 1));
          elevations[i] = prev + frac * (next - prev);
        } else {
          elevations[i] = i > 0 ? elevations[i - 1] : 0;
        }
      }
    }

    // 1. Clear old state normally (importedTrackMode still false so
    //    onWaypointsChanged([]) runs its usual clear path)
    importedTrackMode = false;
    importedIntermediatePoints = [];
    importedWaypointMeta = [];
    mapManager.clearWaypoints();
    mapManager.clearIntermediateMarkers();

    // 2. Enter track mode — from here, onWaypointsChanged skips routing
    importedTrackMode = true;
    importedIntermediatePoints = result.intermediatePoints || [];
    importedWaypointMeta = (result.segmentDates || []).map(sd => ({
      fileOrder: sd?.fileOrder,
      ele: sd?.ele ?? null,
      cumDistM: sd?.cumDistM ?? null,
      label: sd?.label ?? null,
    }));
    syncTrackModeUI();

    // 3. Draw the track polyline directly
    mapManager.drawRoute(coords);
    setCurrentRouteData(coords, elevations);

    // 4. Load waypoints as decorative markers (no routing triggered)
    if (result.waypoints.length > 0) {
      // 5. Store metadata BEFORE adding waypoints so that onWaypointsChanged callbacks
      // (triggered at the end of the batch) find the correct segmentDates for labels.
      if (result.segmentDates) {
        window._pendingGpxDates = result.segmentDates;
      }

      skipAutoGeocode = !importAutoNameMode;
      // Use batch setter for efficiency and consistent state
      mapManager.setWaypointsFromImport(result.waypoints, result.segmentDates);
      skipAutoGeocode = false;
      if (importAutoNameMode) geocodeWaypoints(result.waypoints);
    }

    // 6. Load elevation profile from track data (no elevation API call)
    await elevationProfile.updateWithData(coords, elevations);

    // 7. Update stats from track data
    const totalDist = elevationProfile.distances.at(-1) || 0;
    const epStats = elevationProfile._calcStats();
    statDistance.textContent = formatDistance(totalDist);
    updateElevationStats(epStats);

    updateTimeStat();
    renderWeatherPanel();

    saveImportedTrackSession();
    returnToRouteAfterPanelUpdate({ closePanel: true });

    const wpCount = result.waypoints.length;
    showNotification(
      `已匯入軌跡（${coords.length} 個點${wpCount > 0 ? `，${wpCount} 個航點` : ''}）`,
      'success'
    );
    showImportedTrackEditNotice(4500);
    // Explicitly call autoFetchWeather here before returning from track mode
    autoFetchWeather({ force: false });
    return;
  }

  // Not a track import — any prior track session is now stale.
  clearImportedTrackSession();

  // No track — fall back to waypoint-based routing.
  // Apply per-waypoint dates/weather to table columns after panel renders
  if (result.segmentDates?.some(d => d?.date || d?.time || (d?.weather && Object.keys(d.weather).length > 0))) {
    window._pendingGpxDates = result.segmentDates;
  }

  if (result.waypoints.length > 0) {
    // Preserve imported names as custom names if present
    if (result.segmentDates) {
      result.waypoints.forEach((wp, i) => {
        const sd = result.segmentDates[i];
        if (sd?.label) {
          // Do NOT strip symbols here; let them show up in the list so Replan can find them
          waypointCustomNames[_geocodeKey(wp[0], wp[1])] = sd.label;
        }
      });
      try { localStorage.setItem(LS_CUSTOM_NAMES_KEY, JSON.stringify(waypointCustomNames)); } catch (_) { }
    }

    // Optional TSP reorder (greedy nearest-neighbor + 2-opt, start fixed).
    const orderedWaypoints = (importAutoSortMode && result.waypoints.length >= 3)
      ? tspOptimize(result.waypoints)
      : result.waypoints;

    skipAutoGeocode = !importAutoNameMode;
    mapManager.setWaypointsFromImport(orderedWaypoints);
    skipAutoGeocode = false;
    if (importAutoNameMode) geocodeWaypoints(orderedWaypoints);
    const reorderedNote = orderedWaypoints !== result.waypoints ? '(自動排序)' : '';
    showNotification(`已匯入 ${result.waypoints.length} 個航點 ${reorderedNote}`.trim(), 'success');
  }

  // Automatically fetch weather data after import is applied (covering "新載入")
  autoFetchWeather({ force: false }); // Cache will still be checked, which is fine
}

async function importFile(e) {
  const file = e.target.files[0];
  if (!file) return;

  await handleImportFile(file);
  gpxFileInput.value = '';
}

function extensionFromFilename(filename) {
  const match = String(filename || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return match?.[1] || '';
}

async function detectImportFileKind(file) {
  const ext = extensionFromFilename(file?.name);
  if (ext === 'gpx' || ext === 'kml' || ext === 'melmap' || ext === 'zip') return ext;

  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (head[0] === 0x50 && head[1] === 0x4b) return 'melmap';

  try {
    const text = await file.slice(0, 4096).text();
    if (/<gpx[\s>]/i.test(text)) return 'gpx';
    if (/<kml[\s>]/i.test(text)) return 'kml';
  } catch (_) {}
  return '';
}

async function handleImportFile(file) {
  const kind = await detectImportFileKind(file);
  if (kind === 'melmap' || kind === 'zip') {
    // Opening the map-pack modal only previews the archive — nothing is applied
    // until the user confirms, and THAT handler carries the dependency guard. So
    // this path stays available even while a load runs.
    openMappackImportModal(file);
    return;
  }
  // A GPX/KML import REPLACES the route, so it is highly dependent and takes the
  // route lock ('route') while it applies — no interleaved edits against a
  // half-applied track. It deliberately does NOT refuse while another task runs:
  // an import SUPERSEDES an in-flight plan (onWaypointsChanged cancels and
  // invalidates it), which is the intended flow — see test/request-race.spec.js
  // "stale route result is discarded when a track is imported during planning".
  // Entry-point locking is the disabled #btn-import-gpx, not a refusal here.
  //
  // Parsing a multi-thousand-point GPX plus applying it (polyline, markers,
  // elevation profile) blocks for seconds with no sign of life otherwise.
  const busyTask = beginRouteWeatherBusyTask({
    title: '匯入路線檔案', detail: '讀取檔案...', progress: 10, lockScope: 'route',
  });
  try {
    const text = await platform.readFileAsText(file);
    busyTask.set({ detail: '解析軌跡資料...', progress: 35 });
    const { GpxExporter, KmlExporter } = await ensureRouteExporters();
    let result;
    if (kind === 'gpx') {
      result = GpxExporter.parse(text);
    } else if (kind === 'kml') {
      result = KmlExporter.parse(text);
    } else {
      showNotification('不支援的檔案格式', 'error');
      return;
    }
    busyTask.set({ detail: '套用到地圖...', progress: 70 });
    await applyImportedResult(result);
  } catch (err) {
    showNotification('檔案解析失敗', 'error');
    console.error(err);
  } finally {
    busyTask.end();
  }
}

function isNativeImportUrl(url) {
  try {
    return NATIVE_IMPORT_URL_SCHEMES.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

function nativeImportFilenameHint(url) {
  try {
    const decoded = decodeURIComponent(new URL(url).pathname || '');
    return decoded.split(/[\\/]/).filter(Boolean).pop() || 'mapping-elf-import';
  } catch {
    return 'mapping-elf-import';
  }
}

async function handleNativeImportUrl(url) {
  if (!platform.isNative || !url || !isNativeImportUrl(url) || handledNativeImportUrls.has(url)) return;
  handledNativeImportUrls.add(url);
  try {
    showNotification('正在載入外部檔案...', 'info', 1600);
    const file = await platform.readUrlAsFile(url, { filename: nativeImportFilenameHint(url) });
    await handleImportFile(file);
  } catch (err) {
    console.error('Native file import failed:', err);
    showNotification('檔案解析失敗', 'error');
  }
}

async function installNativeFileOpenHandlers() {
  if (!platform.isNative || nativeFileOpenHandlersInstalled) return;
  nativeFileOpenHandlersInstalled = true;

  platform.subscribeOpenUrl?.((event) => {
    handleNativeImportUrl(event?.url).catch((err) => console.error('Native file open event failed:', err));
  });

  const launchUrl = await platform.getLaunchUrl?.();
  if (launchUrl) await handleNativeImportUrl(launchUrl);
}

// =========== Windy URL Builder ===========

function buildWindyUrl(lat, lng, date, hour, layerOverride) {
  const zoom = Math.round(mapManager.map.getZoom());
  const latF = lat.toFixed(3);
  const lngF = lng.toFixed(3);
  const layer = layerOverride || windyLayer;
  const model = windyModel;
  let ts = '';
  if (date && hour != null) {
    const localDt = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`);
    const utcDate = localDt.getUTCFullYear() + '-' +
      String(localDt.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(localDt.getUTCDate()).padStart(2, '0');
    const utcHour = String(localDt.getUTCHours()).padStart(2, '0');
    ts = `,${utcDate}-${utcHour}`;
  }

  // multimodel: special URL regardless of layer
  if (model === 'multimodel') {
    return `https://www.windy.com/multimodel/${latF}/${lngF}?satellite${ts},${latF},${lngF},${zoom}`;
  }

  // Layers with fixed paths — model does not change the path, only the view layer
  // meteogram / airgram: always their own path, use model as query if non-ECMWF
  if (layer === 'meteogram') {
    const q = model === 'ecmwf' ? 'satellite' : model;
    return `https://www.windy.com/${latF}/${lngF}/meteogram?${q}${ts},${latF},${lngF},${zoom}`;
  }
  if (layer === 'airgram') {
    const q = model === 'ecmwf' ? 'satellite' : model;
    return `https://www.windy.com/${latF}/${lngF}/airgram?${q}${ts},${latF},${lngF},${zoom}`;
  }
  // airq (CAMS): always its own path, model not applicable
  if (layer === 'airq') {
    return `https://www.windy.com/${latF}/${lngF}/cams/airq?satellite${ts},${latF},${lngF},${zoom}`;
  }

  // For non-ECMWF models: model path + layer as query parameter
  if (model !== 'ecmwf') {
    return `https://www.windy.com/${latF}/${lngF}/${model}?${layer}${ts},${latF},${lngF},${zoom}`;
  }

  // ECMWF model: wind and clouds use path segments; rest use query-only
  if (layer === 'wind') {
    return `https://www.windy.com/${latF}/${lngF}/wind?satellite${ts},${latF},${lngF},${zoom}`;
  }
  if (layer === 'clouds') {
    return `https://www.windy.com/${latF}/${lngF}/meteogram?clouds${ts},${latF},${lngF},${zoom}`;
  }
  return `https://www.windy.com/${latF}/${lngF}?${layer}${ts},${latF},${lngF},${zoom}`;
}

function refreshWindyLinks() {
  const container = document.getElementById('weather-table-container');
  if (!container) return;
  container.querySelectorAll('.wt-windy-link').forEach(a => {
    const col = parseInt(a.closest('td')?.dataset.col);
    if (isNaN(col) || !weatherPoints[col]) return;
    const thDate = container.querySelector(`.wt-th-date[data-idx="${col}"]`);
    const thTime = container.querySelector(`.wt-th-time[data-idx="${col}"]`);
    const date = thDate?.querySelector('.wt-date-input')?.value || '';
    const hour = parseInt(thTime?.querySelector('.wt-time-select')?.value ?? '0');
    a.href = buildWindyUrl(weatherPoints[col].lat, weatherPoints[col].lng, date, hour);
  });
  // Per-cell row icons: link uses each cell's own column coords + date/hour
  container.querySelectorAll('.wt-data-cell .row-windy-link').forEach(a => {
    const td = a.closest('td');
    const col = parseInt(td?.dataset.col);
    const layer = a.dataset.layer;
    if (!layer || isNaN(col) || !weatherPoints[col]) return;
    const thDate = container.querySelector(`.wt-th-date[data-idx="${col}"]`);
    const thTime = container.querySelector(`.wt-th-time[data-idx="${col}"]`);
    const date = thDate?.querySelector('.wt-date-input')?.value || '';
    const hour = parseInt(thTime?.querySelector('.wt-time-select')?.value ?? '0');
    a.href = buildWindyUrl(weatherPoints[col].lat, weatherPoints[col].lng, date, hour, layer);
  });
}

// =========== Weather Panel ===========

/** Weather-row key → Windy layer (only those that have a direct Windy counterpart). */
const ROW_KEY_TO_WINDY_LAYER = {
  temp: 'temp',
  precipitation: 'rain',
  windSpeed: 'wind',
  cloudCover: 'clouds',
};

const WINDY_LAYER_LABELS = {
  temp: '溫度',
  rain: '降雨',
  wind: '風速',
  clouds: '雲',
};

/** Layers still shown in the dropdown (ones without a direct row counterpart). */
const REMAINING_WINDY_LAYERS = new Set([
  'radar', 'satellite', 'thunder', 'rainAccu', 'waves',
  'meteogram', 'airgram', 'airq',
]);

function buildRowWindyIconHtml(layer, url, size = 12) {
  const title = `在 Windy 開啟「${WINDY_LAYER_LABELS[layer] || layer}」圖層`;
  return ` <a class="row-windy-link" href="${url}" target="_blank" rel="noopener" title="${title}" data-layer="${layer}" onclick="event.stopPropagation()">` +
    `<img src="https://www.windy.com/favicon.ico" width="${size}" height="${size}" alt="Windy" class="windy-favicon"></a>`;
}

const WEATHER_TOP_ROWS = [
  { key: 'weather', label: '天氣' },
  { key: 'temp', label: '溫度' },
  { key: 'precipitation', label: '雨量' },
  { key: 'precipProb', label: '降雨機率' },
];

const WEATHER_MIDDLE_ROWS = [
  { key: 'tempMax', label: '最高溫' },
  { key: 'tempMin', label: '最低溫' },
  { key: 'feelsLike', label: '體感溫度' },
  { key: 'humidity', label: '濕度' },
  { key: 'dewPoint', label: '露點' },
  { key: 'cloudCover', label: '雲量' },
  { key: 'windSpeed', label: '風速' },
  { key: 'windGust', label: '陣風' },
  { key: 'uvIndex', label: 'UV' },
  { key: 'visibility', label: '能見度' },
  { key: 'sunshineHours', label: '日照' },
  { key: 'radiation', label: '輻射' },
  { key: 'sunrise', label: '日出' },
  { key: 'sunset', label: '日落' },
];

const WEATHER_BOTTOM_ROWS = [
  { key: 'distance', label: '距離' },
  { key: 'elevation', label: '海拔' },
  { key: 'coords', label: '坐標' },
];

const WEATHER_ROWS = [
  ...WEATHER_TOP_ROWS,
  ...WEATHER_MIDDLE_ROWS,
  ...WEATHER_BOTTOM_ROWS,
];

const WEATHER_CARD_TOP_STAT_ROWS = WEATHER_TOP_ROWS.filter(row => row.key === 'precipitation' || row.key === 'precipProb');
const WEATHER_CARD_MIDDLE_ROWS = WEATHER_MIDDLE_ROWS;
const WEATHER_CARD_CORE_MIDDLE_KEYS = new Set(['tempMax', 'tempMin', 'feelsLike', 'humidity', 'windSpeed', 'windGust']);
const WEATHER_CARD_CORE_MIDDLE_ROWS = WEATHER_CARD_MIDDLE_ROWS.filter(row => WEATHER_CARD_CORE_MIDDLE_KEYS.has(row.key));
const WEATHER_CARD_EXTRA_MIDDLE_ROWS = WEATHER_CARD_MIDDLE_ROWS.filter(row => !WEATHER_CARD_CORE_MIDDLE_KEYS.has(row.key));
const WEATHER_CARD_BOTTOM_ROWS = WEATHER_BOTTOM_ROWS;

// Reduced weather-card body shown when 詳細天氣資訊 is off for a point's class:
// only 雨量/降雨機率/濕度/風速 below the shared header (temp/desc/time controls).
const WEATHER_CARD_MINIMAL_ROWS = [
  { key: 'precipitation', label: '雨量' },
  { key: 'precipProb', label: '降雨機率' },
  { key: 'humidity', label: '濕度' },
  { key: 'windSpeed', label: '風速' },
];

let weatherPoints = [];
const LS_WEATHER_KEY = 'mappingElf_weather';
const LS_WEATHER_CELLS_KEY = 'mappingElf_weatherCells';

/** Persisted display-cell values keyed by semantic column key */
let savedWeatherCells = (() => {
  try { return JSON.parse(localStorage.getItem(LS_WEATHER_CELLS_KEY) || '{}'); }
  catch { return {}; }
})();

// Persisted catchment readout (terrain + hydrology fill-ready HTML) keyed by the
// SAME semantic point key as savedWeatherCells, so a waypoint's 集水區 info is
// remembered across refresh / .melmap and shows instantly — the catchment data
// flows through the same save/prune/restore pipeline as the weather cells.
const LS_CATCHMENT_CELLS_KEY = 'mappingElf_catchmentCells';
let savedCatchmentCells = (() => {
  try { return JSON.parse(localStorage.getItem(LS_CATCHMENT_CELLS_KEY) || '{}'); }
  catch { return {}; }
})();
function saveCatchmentCells(semKey, cells) {
  if (!semKey) return;
  savedCatchmentCells[semKey] = cells;
  try { localStorage.setItem(LS_CATCHMENT_CELLS_KEY, JSON.stringify(savedCatchmentCells)); } catch (_) { }
}
function getSavedCatchmentCells(semKey) {
  return (semKey && savedCatchmentCells[semKey]) || null;
}

/**
 * Stable semantic key for a weather column point, based on coordinates.
 * Rounds lat/lng to 2 decimal places (~550 m threshold at equator):
 *   - same location after minor adjustment → same key → cache preserved
 *   - significantly moved → different key → cache miss (stale data not shown)
 */
function getWaypointIdForPoint(pt) {
  if (!pt?.isWaypoint) return null;
  return pt.waypointId || mapManager.getWaypointMetadata(pt.wpIndex)?.waypointId || null;
}

function getLegacySemanticKey(pt) {
  const latK = pt.lat.toFixed(2);
  const lngK = pt.lng.toFixed(2);
  if (pt.isWaypoint) {
    return pt.isReturn ? `ret:${latK},${lngK}` : `wp:${latK},${lngK}`;
  }
  return `int:${latK},${lngK}`;
}

function getSemanticKey(pt) {
  if (pt?.isWaypoint) {
    const waypointId = getWaypointIdForPoint(pt);
    if (waypointId) return `${pt.isReturn ? 'ret' : 'wp'}:${waypointId}`;
  }
  if (Number.isFinite(pt?._cum)) return `int:${Math.round(pt._cum / 10) * 10}`;
  return getLegacySemanticKey(pt);
}

function getSavedWeatherCells(pt) {
  const key = getSemanticKey(pt);
  const legacyKey = getLegacySemanticKey(pt);
  const cells = savedWeatherCells[key] || savedWeatherCells[legacyKey] || null;
  if (cells && key !== legacyKey && !savedWeatherCells[key]) saveWeatherCells(key, cells);
  return cells;
}

function getSavedWeatherCellValue(cells, key) {
  if (!cells) return '—';
  if (key === 'weather') {
    const icon = cells._icon || String(cells.weather || '').split(' ')[0] || '';
    if (cells._weatherCode != null) return `${icon} ${tWmo(cells._weatherCode)}`.trim();
    return translateWeatherText(cells.weather || '—');
  }
  if (!Object.prototype.hasOwnProperty.call(cells, key)) return '—';
  const value = cells[key];
  return value != null && String(value).trim() !== '' ? value : '—';
}

const WEATHER_CONTENT_KEYS = [...WEATHER_TOP_ROWS, ...WEATHER_MIDDLE_ROWS].map(row => row.key);
const WEATHER_DETAIL_KEYS = WEATHER_CONTENT_KEYS.filter(key => key !== 'weather');
const WEATHER_BASIC_KEYS = ['precipitation', 'precipProb', 'humidity', 'windSpeed', 'temperature'];
const WEATHER_FULL_DETAIL_KEYS = WEATHER_DETAIL_KEYS.filter(key => !WEATHER_BASIC_KEYS.includes(key));

function isMeaningfulWeatherValue(value) {
  const text = String(value ?? '').trim();
  return !!text && !['—', '-', '--', '...', '??', '?'].includes(text);
}

function hasSavedWeatherCellField(cells, key) {
  if (!cells) return false;
  return Object.prototype.hasOwnProperty.call(cells, key)
    || (key === 'weather' && (cells._weatherCode != null || isMeaningfulWeatherValue(cells._icon)));
}

function hasSavedWeatherBasicInfo(cells) {
  if (!cells) return false;
  return WEATHER_BASIC_KEYS.some(key =>
    hasSavedWeatherCellField(cells, key) && isMeaningfulWeatherValue(getSavedWeatherCellValue(cells, key))
  );
}

function hasSavedWeatherFullDetailInfo(cells) {
  if (!cells) return false;
  return WEATHER_FULL_DETAIL_KEYS.some(key =>
    hasSavedWeatherCellField(cells, key) && isMeaningfulWeatherValue(getSavedWeatherCellValue(cells, key))
  );
}

function hasWeatherDataBasicInfo(data, pt = null) {
  if (!data) return false;
  return WEATHER_BASIC_KEYS.some(key => isMeaningfulWeatherValue(getCellValue(data, key, pt)));
}

function hasWeatherDataFullDetailInfo(data, pt = null) {
  if (!data) return false;
  return WEATHER_FULL_DETAIL_KEYS.some(key => isMeaningfulWeatherValue(getCellValue(data, key, pt)));
}

function hasSavedWeatherDetailInfo(cells, pt = null) {
  if (!cells) return false;
  if (pt && !weatherDetailEnabledFor(pt)) {
    return hasSavedWeatherBasicInfo(cells);
  }
  return hasSavedWeatherFullDetailInfo(cells);
}

function hasWeatherDataDetailInfo(data, pt = null) {
  if (!data) return false;
  if (pt && !weatherDetailEnabledFor(pt)) {
    return hasWeatherDataBasicInfo(data, pt);
  }
  return hasWeatherDataFullDetailInfo(data, pt);
}

function getWeatherTableCellDisplayValue(colIdx, key) {
  const container = document.getElementById('weather-table-container');
  const valueEl = container?.querySelector(`[data-col="${colIdx}"][data-key="${key}"] .wt-cell-value`);
  const text = valueEl?.textContent?.trim() || '';
  return isMeaningfulWeatherValue(text) ? text : null;
}

function hasWeatherTableDetailInfo(colIdx) {
  const pt = weatherPoints[colIdx];
  const keys = (pt && !weatherDetailEnabledFor(pt)) ? WEATHER_BASIC_KEYS : WEATHER_DETAIL_KEYS;
  return keys.some(key => getWeatherTableCellDisplayValue(colIdx, key) !== null);
}

function hasWeatherTableFullDetailInfo(colIdx) {
  return WEATHER_FULL_DETAIL_KEYS.some(key => getWeatherTableCellDisplayValue(colIdx, key) !== null);
}

function hasLoadedWeatherFullDetailInfo(colIdx) {
  const pt = weatherPoints[colIdx];
  if (!pt) return false;
  const schedule = getWeatherPointSchedule(pt, colIdx);
  const dateStr = schedule?.date || null;
  const hour = schedule?.hour ?? 8;
  if (!dateStr) return false;

  const cacheHit = getWeatherCacheHit(pt, dateStr, hour);
  if (cacheHit?.data && hasWeatherDataFullDetailInfo(cacheHit.data, pt)) return true;

  const saved = getSavedWeatherCells(pt);
  if (saved && weatherCellsMatchSchedule(saved, dateStr, hour) && hasSavedWeatherFullDetailInfo(saved)) return true;

  return hasWeatherTableFullDetailInfo(colIdx);
}

function weatherCellsMatchSchedule(cells, dateStr, hour) {
  if (!cells) return false;
  const storedDate = cells._weatherDate || cells._date || null;
  const storedHour = cells._weatherHour ?? cells._hour ?? null;
  if (!storedDate && storedHour == null) return true;
  if (storedDate && dateStr && storedDate !== dateStr) return false;
  if (storedHour != null && hour != null && Number(storedHour) !== Number(hour)) return false;
  return true;
}

function hasCompletedWeatherLoad(cells, dateStr, hour, pt = null) {
  if (!cells || !weatherCellsMatchSchedule(cells, dateStr, hour)) return false;
  return hasSavedWeatherDetailInfo(cells, pt);
}

function markWeatherCellsLoaded(cells, dateStr, hour) {
  return {
    ...cells,
    _weatherLoaded: true,
    _weatherLoadState: 'loaded',
    _weatherDate: dateStr || null,
    _weatherHour: Number.isFinite(Number(hour)) ? Number(hour) : null,
  };
}

function applySavedWeatherCellsToColumn(pt, colIdx, cells) {
  if (!pt || !cells) return;
  const container = document.getElementById('weather-table-container');
  WEATHER_ROWS.forEach(row => {
    const hasStoredValue = hasSavedWeatherCellField(cells, row.key);
    if (!hasStoredValue) return;
    const cell = container?.querySelector(`[data-col="${colIdx}"][data-key="${row.key}"]`);
    const val = getSavedWeatherCellValue(cells, row.key);
    if (cell && val) {
      updateWeatherTableCell(cell, row.key, val);
      cell.classList.remove('loading', 'error');
    }
  });
  const icon = cells._icon || String(cells.weather || '').split(' ')[0] || '';
  if (pt.isWaypoint && !pt.isReturn && pt.wpIndex !== undefined && isMeaningfulWeatherValue(icon)) {
    mapManager.setWaypointWeather(pt.wpIndex, icon);
  }
  updateElevationMarkers();
  updateIntermediateMarkers();
  if (typeof _wcStates !== 'undefined' && _wcStates.has(colIdx)) _renderWeatherCard(colIdx);
}

function getWeatherPointShortLabel(pt, fallbackIdx = 0) {
  if (pt?.isWaypoint && Number.isInteger(pt.wpIndex)) return String(pt.wpIndex + 1);
  return String(fallbackIdx + 1);
}

function getMainWaypointNameList() {
  return weatherPoints
    .filter(pt => pt.isWaypoint && !pt.isReturn)
    .map(pt => `${getWeatherPointShortLabel(pt)}. ${pt.label || ''}`.trim())
    .filter(Boolean);
}

function showMainWaypointNamePeek(anchor = null) {
  const names = getMainWaypointNameList();
  if (names.length === 0) return;
  document.querySelector('.wt-name-peek')?.remove();
  const peek = document.createElement('div');
  peek.className = 'wt-name-peek';
  peek.textContent = names.join('  /  ');
  document.body.appendChild(peek);

  const rect = anchor?.getBoundingClientRect?.();
  const left = rect ? Math.min(window.innerWidth - 16, Math.max(8, rect.left + rect.width / 2)) : window.innerWidth / 2;
  const top = rect ? Math.max(12, rect.top - 10) : Math.max(12, window.innerHeight * 0.36);
  peek.style.left = `${left}px`;
  peek.style.top = `${top}px`;
  requestAnimationFrame(() => peek.classList.add('show'));
  clearTimeout(showMainWaypointNamePeek._timer);
  showMainWaypointNamePeek._timer = setTimeout(() => {
    peek.classList.remove('show');
    setTimeout(() => peek.remove(), 180);
  }, 2600);
}

function showAllWaypointNamePeeks(container, fallbackAnchor = null) {
  const heads = Array.from(container.querySelectorAll('.wt-header-row-label .wt-col-head'))
    .map(th => {
      const colIdx = parseInt(th.dataset.idx);
      const pt = weatherPoints[colIdx];
      if (!pt?.isWaypoint || pt.isReturn) return null;
      const label = pt.label || getWeatherPointShortLabel(pt, colIdx);
      return { th, colIdx, label, rect: th.getBoundingClientRect() };
    })
    .filter(Boolean)
    .sort((a, b) => a.rect.left - b.rect.left);

  if (heads.length === 0) return;
  document.querySelectorAll('.wt-name-peek').forEach(el => el.remove());

  const anchorRect = fallbackAnchor?.getBoundingClientRect?.() || heads[0].rect;
  const showBelow = anchorRect.top <= 86;
  const laneRight = [];
  const lanes = 3;

  heads.forEach(item => {
    const peek = document.createElement('div');
    peek.className = 'wt-name-peek wt-name-peek-single';
    peek.textContent = item.label;
    document.body.appendChild(peek);

    const width = Math.min(Math.max(item.label.length * 12 + 26, 76), Math.min(window.innerWidth - 16, 180));
    const center = item.rect.left + item.rect.width / 2;
    const left = Math.min(window.innerWidth - width / 2 - 8, Math.max(width / 2 + 8, center));
    const boxLeft = left - width / 2;

    let lane = laneRight.findIndex(right => boxLeft > right + 6);
    if (lane < 0) lane = laneRight.length < lanes ? laneRight.length : laneRight.indexOf(Math.min(...laneRight));
    laneRight[lane] = boxLeft + width;

    const top = showBelow
      ? Math.min(window.innerHeight - 12, anchorRect.bottom + 38 + lane * 32)
      : Math.max(12, anchorRect.top - 6 - lane * 32);

    peek.style.width = `${width}px`;
    peek.classList.toggle('below', showBelow);
    peek.style.left = `${left}px`;
    peek.style.top = `${top}px`;
    requestAnimationFrame(() => peek.classList.add('show'));
  });

  clearTimeout(showAllWaypointNamePeeks._timer);
  showAllWaypointNamePeeks._timer = setTimeout(() => {
    document.querySelectorAll('.wt-name-peek').forEach(peek => {
      peek.classList.remove('show');
      setTimeout(() => peek.remove(), 180);
    });
  }, 2300);
}

function showWaypointNamePeek(anchor, pt, fallbackIdx = 0) {
  const label = pt?.label || getWeatherPointShortLabel(pt, fallbackIdx);
  if (!label) return;
  document.querySelector('.wt-name-peek')?.remove();
  const peek = document.createElement('div');
  peek.className = 'wt-name-peek wt-name-peek-single';
  peek.textContent = label;
  document.body.appendChild(peek);

  const rect = anchor?.getBoundingClientRect?.();
  const peekWidth = Math.min(Math.max(label.length * 13 + 28, 90), Math.min(window.innerWidth - 24, 260));
  const left = rect
    ? Math.min(window.innerWidth - peekWidth / 2 - 8, Math.max(peekWidth / 2 + 8, rect.left + rect.width / 2))
    : window.innerWidth / 2;
  const top = rect
    ? (rect.top > 68 ? Math.max(12, rect.top - 6) : Math.min(window.innerHeight - 12, rect.bottom + 42))
    : Math.max(12, window.innerHeight * 0.36);
  peek.style.width = `${peekWidth}px`;
  peek.classList.toggle('below', !!rect && rect.top <= 68);
  peek.style.left = `${left}px`;
  peek.style.top = `${top}px`;
  requestAnimationFrame(() => peek.classList.add('show'));
  clearTimeout(showWaypointNamePeek._timer);
  showWaypointNamePeek._timer = setTimeout(() => {
    peek.classList.remove('show');
    setTimeout(() => peek.remove(), 180);
  }, 1800);
}

function getWeatherTableVisibleIndices() {
  if (!weatherTableCollapsed) return weatherPoints.map((_, i) => i);
  const main = weatherPoints
    .map((pt, i) => (pt.isWaypoint && !pt.isReturn ? i : -1))
    .filter(i => i >= 0);
  return main.length > 0 ? main : weatherPoints.map((_, i) => i);
}

function setWeatherTableCollapsed(collapsed) {
  weatherTableCollapsed = !!collapsed;
  localStorage.setItem(LS_WEATHER_TABLE_COLLAPSED_KEY, weatherTableCollapsed ? '1' : '0');
  renderWeatherPanel();
}

function toggleWeatherTableCollapsed() {
  setWeatherTableCollapsed(!weatherTableCollapsed);
}

/** Persist display-cell values for one column */
function saveWeatherCells(semKey, cells) {
  savedWeatherCells[semKey] = cells;
  try { localStorage.setItem(LS_WEATHER_CELLS_KEY, JSON.stringify(savedWeatherCells)); } catch (_) { }
}

// =========== Reverse Geocoding (place name labels) ===========
const LS_GEOCODE_KEY = 'mappingElf_geocode';
const LS_CUSTOM_NAMES_KEY = 'mappingElf_customNames';
/** "lat4,lng4" → geocoded place name | null */
const waypointPlaceNames = (() => {
  try { return JSON.parse(localStorage.getItem(LS_GEOCODE_KEY) || '{}'); }
  catch { return {}; }
})();
/** "lat4,lng4" → user-set name (overrides geocoded) */
const waypointCustomNames = (() => {
  try { return JSON.parse(localStorage.getItem(LS_CUSTOM_NAMES_KEY) || '{}'); }
  catch { return {}; }
})();

function _geocodeKey(lat, lng) {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}
/** Returns user custom name > geocoded name > null */
function getEffectiveName(lat, lng) {
  const k = _geocodeKey(lat, lng);
  return waypointCustomNames[k] ?? waypointPlaceNames[k] ?? null;
}
/** Backward-compat alias */
function getPlaceName(lat, lng) { return getEffectiveName(lat, lng); }

/**
 * Centered naming logic for all UI components.
 * Priority: Custom Name > Geocoded Name > Fallback (Start/End/Waypoint N)
 */
function getWaypointLabel(index, lat, lng, isReturn = false) {
  const custom = getEffectiveName(lat, lng);
  if (custom) return custom;

  if (isReturn) return '回程';
  const total = mapManager.waypoints.length;
  if (index === 0) return '起點';
  if (index === total - 1 && total > 1) return '終點';
  return `航點 ${index + 1}`;
}

/**
 * Deduplicate labels in-place: if two items share a label the second becomes
 * "Name (2)", the third "Name (3)", etc.
 */
function deduplicateLabels(pts) {
  // Mapping to track final labels of outbound waypoints by their index
  const wpIndexToFinalLabel = {};

  // First pass: Count outbound labels to identify which ones need numbering
  const outboundCount = {};
  pts.forEach(p => {
    if (!p.isReturn) {
      outboundCount[p.label] = (outboundCount[p.label] || 0) + 1;
    }
  });

  // Second pass: Deduplicate outbound points and record waypoint labels
  const used = {};
  pts.forEach(p => {
    if (!p.isReturn) {
      if (outboundCount[p.label] > 1) {
        used[p.label] = (used[p.label] || 0) + 1;
        if (used[p.label] > 1) {
          p.label = `${p.label} (${used[p.label]})`;
        }
      }
      // Record final label for waypoints to map to return leg later
      if (p.isWaypoint && p.wpIndex !== undefined) {
        wpIndexToFinalLabel[p.wpIndex] = p.label;
      }
    }
  });

  // Third pass: Map return leg waypoints to their outbound counterpart's final label
  pts.forEach(p => {
    if (p.isReturn && p.isWaypoint && p.wpIndex !== undefined) {
      const mappedLabel = wpIndexToFinalLabel[p.wpIndex];
      if (mappedLabel) {
        p.label = mappedLabel;
      }
    }
  });
}
/**
 * Continuous rank for a candidate: type score + distance penalty.
 * K ≈ 150 m per score-unit, matching the old tier width (100/250/500).
 * Smooth — neighbouring waypoints can't flip labels over a few metres of boundary.
 */
const _POI_DIST_K = 150;
function _poiRank(score, dist) {
  return score + (dist || 0) / _POI_DIST_K;
}

/** Apply layer-aware offset: topo favors nature, streets favors facilities. */
function _layerBias(layer, isNatural, isFacility) {
  if (layer === 'topo') {
    if (isNatural) return -2;
    if (isFacility) return 1;
  } else if (layer === 'streets') {
    if (isFacility) return -3;
    if (isNatural) return 1;
  }
  return 0;
}

/** Priority score for an Overpass POI element (lower = higher priority). */
function _poiScore(tags, layer) {
  const n = tags.natural, w = tags.waterway;
  let base;
  if (n === 'peak' || n === 'volcano') base = 0;
  else if (w === 'waterfall') base = 1;
  else if (n === 'spring' || n === 'cave_entrance') base = 2;
  else if (n) base = 3;
  else if (tags.tourism) base = 4;
  else if (tags.historic) base = 5;
  else if (tags.leisure) base = 6;
  else if (tags.amenity) base = 7;
  else if (tags.shop) base = 8;
  else base = 9;
  const isNatural = !!n || w === 'waterfall';
  const isFacility = !!(tags.amenity || tags.shop || tags.tourism || tags.historic || tags.leisure);
  return base + _layerBias(layer, isNatural, isFacility);
}

/** Priority score for the Nominatim result's own data.name (roads/boundaries get 99). */
function _nominatimScore(data, layer) {
  const cat = data.category || '', typ = data.type || '';
  let base;
  if (cat === 'natural') base = (typ === 'peak' || typ === 'volcano') ? 0 : typ === 'waterfall' ? 1 : 2;
  else if (cat === 'waterway') base = 1;
  else if (cat === 'tourism') base = 4;
  else if (cat === 'historic') base = 5;
  else if (cat === 'leisure') base = 6;
  else if (cat === 'amenity') base = 7;
  else if (cat === 'building') base = 7;
  else if (cat === 'shop') base = 8;
  else return 99; // highway, boundary, place, etc. — don't use data.name
  const isNatural = cat === 'natural' || cat === 'waterway';
  const isFacility = cat === 'tourism' || cat === 'historic' || cat === 'leisure' || cat === 'amenity' || cat === 'building' || cat === 'shop';
  return base + _layerBias(layer, isNatural, isFacility);
}

const OVERPASS_API = 'https://overpass-api.de/api/interpreter';

// Signal set by fetchPlaceName when Nominatim returns 429; the queue reads this
// to trigger exponential backoff.
let _geocodeRateLimitHit = false;

async function fetchPlaceName(lat, lng) {
  const k = _geocodeKey(lat, lng);
  if (k in waypointPlaceNames) return waypointPlaceNames[k];
  const layer = (typeof mapManager !== 'undefined' && mapManager?.currentLayerName) || 'topo';

  const latS = lat.toFixed(5), lngS = lng.toFixed(5);

  // Overpass query: search for named POIs with widened radii by feature type
  const ovpQuery = `[out:json][timeout:3];
(
  node["natural"~"peak|volcano"]["name"](around:3000,${latS},${lngS});
  node["waterway"="waterfall"]["name"](around:1000,${latS},${lngS});
  node["natural"~"spring|cave_entrance"]["name"](around:500,${latS},${lngS});
  node["tourism"]["name"](around:500,${latS},${lngS});
  way["tourism"]["name"](around:500,${latS},${lngS});
  node["historic"]["name"](around:500,${latS},${lngS});
  way["historic"]["name"](around:500,${latS},${lngS});
  node["leisure"~"park|nature_reserve|garden"]["name"](around:300,${latS},${lngS});
  way["leisure"~"park|nature_reserve|garden"]["name"](around:300,${latS},${lngS});
  node["amenity"]["name"](around:200,${latS},${lngS});
  way["amenity"]["name"](around:200,${latS},${lngS});
  node["shop"]["name"](around:100,${latS},${lngS});
);
out center 20;`;

  // Provide a short timeout so geocoding doesn't block forever
  const fetchOptions = { signal: AbortSignal.timeout(4000) };

  // Run Nominatim (address / road / admin) and Overpass (nearby POIs) in parallel
  const [nomRes, ovpRes] = await Promise.allSettled([
    fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
      { headers: { 'Accept-Language': 'zh-TW,zh,en', 'User-Agent': 'MappingElf/1.0' }, ...fetchOptions }
    ).then(r => {
      if (r.status === 429) { _geocodeRateLimitHit = true; return null; }
      return r.ok ? r.json() : null;
    }),

    fetch(OVERPASS_API, {
      method: 'POST',
      body: 'data=' + encodeURIComponent(ovpQuery),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      ...fetchOptions
    }).then(r => r.ok ? r.json() : null),
  ]);

  // Both sources unreachable — offline, DNS failure, or the 4s timeout firing on
  // each. Do NOT fall through to the null-cache below: this function consults
  // waypointPlaceNames before doing any work, so persisting "no name" here makes
  // one outage permanent for this point. Throwing leaves it unnamed and
  // retryable, and lets the caller tell a dead network from a nameless spot.
  if (nomRes.status === 'rejected' && ovpRes.status === 'rejected') {
    throw new Error('geocode sources unreachable');
  }

  const nomData = nomRes.status === 'fulfilled' ? nomRes.value : null;
  const ovpData = ovpRes.status === 'fulfilled' ? ovpRes.value : null;

  // --- Best Overpass candidate (sorted by continuous rank = score + dist/K) ---
  let ovpName = null, ovpRank = Infinity;
  if (ovpData?.elements) {
    const ranked = ovpData.elements
      .filter(e => e.tags?.name)
      .map(e => {
        const dist = haversineDistance([lat, lng], [e.lat ?? e.center?.lat ?? lat, e.lon ?? e.center?.lon ?? lng]);
        return { name: e.tags.name, rank: _poiRank(_poiScore(e.tags, layer), dist) };
      })
      .sort((a, b) => a.rank - b.rank);
    if (ranked.length) { ovpName = ranked[0].name; ovpRank = ranked[0].rank; }
  }

  // --- Best Nominatim POI name (only if data.name is a landmark, not a road/boundary) ---
  let nomPOI = null, nomPOIRank = Infinity;
  if (nomData?.name) {
    const nomScore = _nominatimScore(nomData, layer);
    if (nomScore < 99) {
      nomPOI = nomData.name;
      const nLat = parseFloat(nomData.lat), nLon = parseFloat(nomData.lon);
      const nDist = (Number.isFinite(nLat) && Number.isFinite(nLon))
        ? haversineDistance([lat, lng], [nLat, nLon]) : 0;
      nomPOIRank = _poiRank(nomScore, nDist);
    }
  }

  // --- Select final name by rank (whichever landmark is better) ---
  let name = null;
  if (ovpName && ovpRank <= nomPOIRank) name = ovpName;
  else if (nomPOI) name = nomPOI;

  // 2. Fallback: road name, then administrative area
  if (!name && nomData) {
    const addr = nomData.address || {};
    name = addr.road ||
      addr.neighbourhood || addr.quarter || addr.suburb ||
      addr.village || addr.hamlet || addr.town ||
      addr.municipality || addr.city_district || addr.district ||
      addr.city || addr.county || null;
  }

  waypointPlaceNames[k] = name ?? null;
  try { localStorage.setItem(LS_GEOCODE_KEY, JSON.stringify(waypointPlaceNames)); } catch (_) { }
  return waypointPlaceNames[k];
}
// Global geocode throttle: ensures Nominatim requests are >= 1s apart across
// all call sites (batch import + rapid manual clicks share the same queue).
const GEOCODE_MIN_INTERVAL_MS = 1000;
let _geocodeQueue = Promise.resolve();
let _lastGeocodeRequestTime = 0;
let _geocode429BackoffMs = 0;

/** Enqueue one point for geocoding. Returns a promise that resolves after the
 *  fetch (or cache hit) completes. Cache hits skip the rate-limit wait. */
function enqueueGeocode(lat, lng) {
  const k = _geocodeKey(lat, lng);
  if (k in waypointPlaceNames || k in waypointCustomNames) {
    return Promise.resolve(waypointPlaceNames[k] ?? null);
  }
  const task = _geocodeQueue.then(async () => {
    // Re-check cache: a prior queued task may have resolved this same point.
    if (k in waypointPlaceNames || k in waypointCustomNames) {
      return waypointPlaceNames[k] ?? null;
    }
    const now = Date.now();
    const wait = Math.max(
      0,
      _lastGeocodeRequestTime + GEOCODE_MIN_INTERVAL_MS + _geocode429BackoffMs - now
    );
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    _lastGeocodeRequestTime = Date.now();
    _geocodeRateLimitHit = false;
    const name = await fetchPlaceName(lat, lng);
    if (_geocodeRateLimitHit) {
      _geocode429BackoffMs = _geocode429BackoffMs
        ? Math.min(_geocode429BackoffMs * 2, 30000)
        : 2000;
    } else {
      _geocode429BackoffMs = 0;
    }
    return name;
  });
  _geocodeQueue = task.catch(() => {}); // don't break the chain on error
  return task;
}

/** Geocode waypoints in background; update column labels as results arrive. */
async function geocodeWaypoints(waypoints) {
  const runSeq = ++geocodeRunSeq;
  const runWaypointVersion = waypointVersion;
  const waypointKey = getWaypointSnapshotKey(waypoints);
  const isStale = () => runSeq !== geocodeRunSeq
    || runWaypointVersion !== waypointVersion
    || waypointKey !== getWaypointSnapshotKey(mapManager.waypoints);

  // Nominatim is rate-limited to one request per GEOCODE_MIN_INTERVAL_MS, so a
  // freshly imported 20-waypoint track spends well over half a minute filling in
  // names with nothing on screen to say so. Display-only ('none'): naming is
  // independent of the route geometry, so editing stays free throughout. Only
  // the uncached points count, and a handful resolves too fast to be worth a bar.
  const pendingKeys = new Set(
    waypoints
      .map(([lat, lng]) => _geocodeKey(lat, lng))
      .filter((k) => !(k in waypointPlaceNames) && !(k in waypointCustomNames))
  );
  const pending = pendingKeys.size;
  const busyTask = pending >= 3
    ? beginRouteWeatherBusyTask({
      title: '正在取得地名',
      detail: `取得地名 0/${pending}`,
      progress: 0,
      lockScope: 'none',
      exclusive: false,
    })
    : null;
  let done = 0;
  // With nothing reachable every remaining point burns its full lookup timeout
  // for a name it will not get, and the readout sits there for all of them. Two
  // unreachable lookups in a row is enough to call it; the points stay uncached,
  // so the next waypoint change retries them.
  let unreachable = 0;

  try {
    for (let i = 0; i < waypoints.length; i++) {
      if (isStale()) {
        emitTestEvent('geocode-stale-discard', { index: i });
        return;
      }
      const [lat, lng] = waypoints[i];
      try {
        await enqueueGeocode(lat, lng);
        unreachable = 0;
      } catch (_) {
        if (++unreachable >= 2) {
          emitTestEvent('geocode-unreachable-abort', { index: i, done });
          return;
        }
      }
      if (isStale()) {
        emitTestEvent('geocode-stale-discard', { index: i });
        return;
      }
      _applyPlaceNameToDOM();
      // Already-cached points resolve instantly and are not part of the count —
      // ticking on them would run the bar to 100% before the real work is done.
      const key = _geocodeKey(lat, lng);
      if (pendingKeys.delete(key)) {
        done++;
        busyTask?.set({ detail: `取得地名 ${done}/${pending}`, progress: (done / pending) * 100 });
      }
    }
  } finally {
    busyTask?.end();
  }
}
/** Re-render labels locally after a geocode result or custom name save to avoid UI flashing */
function _applyPlaceNameToDOM() {
  if (weatherPoints.length > 0) {
    const wps = mapManager.waypoints;
    weatherPoints.forEach((pt) => {
      if (pt.isWaypoint) {
        pt.label = getWaypointLabel(pt.wpIndex, pt.lat, pt.lng, pt.isReturn);
      }
    });
    deduplicateLabels(weatherPoints);
  }

  // Update Waypoint List Labels iteratively
  const items = waypointList.querySelectorAll('.waypoint-item');
  if (items.length === mapManager.waypoints.length) {
    mapManager.waypoints.forEach((wp, i) => {
      const pt = weatherPoints.find(p => p.isWaypoint && !p.isReturn && p.wpIndex === i);
      const displayName = pt ? pt.label : getWaypointLabel(i, wp[0], wp[1]);
      const nameEl = items[i].querySelector('.wp-place-name');
      if (nameEl && nameEl.textContent !== displayName) {
        nameEl.textContent = displayName;
      }
    });
  } else {
    updateWaypointList(mapManager.waypoints);
  }

  // Update Weather Table Column Labels iteratively
  const container = document.getElementById('weather-table-container');
  if (container && weatherPoints.length > 0) {
    weatherPoints.forEach((pt, col) => {
      if (pt.isWaypoint) {
        const th = container.querySelector(`.wt-col-head[data-idx="${col}"]`);
        if (th) {
          const labelEl = th.querySelector('.wt-col-label');
          if (labelEl && !labelEl.querySelector('input')) { // skip if user is editing
            const badge = labelEl.querySelector('.wt-elapsed-badge');
            const currentText = (labelEl.childNodes[0]?.nodeType === Node.TEXT_NODE
              ? labelEl.childNodes[0].textContent
              : labelEl.textContent).trim();
            if (currentText !== pt.label) {
              labelEl.innerHTML = '';
              labelEl.appendChild(document.createTextNode(pt.label + (badge ? ' ' : '')));
              if (badge) labelEl.appendChild(badge);
            }
          }
        }
      }
    });
  }

  // Sync labels back to map markers to ensure map, sidebar, and chart match
  const finalLabels = mapManager.waypoints.map((wp, i) => {
    const pt = weatherPoints.find(p => p.isWaypoint && !p.isReturn && p.wpIndex === i);
    return pt ? pt.label : getWaypointLabel(i, wp[0], wp[1]);
  });
  mapManager.setWaypointLabels(finalLabels);
  updateElevationMarkers();
  updateIntermediateMarkers();
}

/**
 * Save a user-edited name for a waypoint, then refresh all labels.
 * @param {number} lat
 * @param {number} lng
 * @param {string} name  Empty string = clear custom name (fall back to geocoded / default)
 */
function saveCustomName(lat, lng, name, { recordHistory = true } = {}) {
  const k = _geocodeKey(lat, lng);
  if (name) {
    waypointCustomNames[k] = name;
  } else {
    delete waypointCustomNames[k];
  }
  try { localStorage.setItem(LS_CUSTOM_NAMES_KEY, JSON.stringify(waypointCustomNames)); } catch (_) { }
  _applyPlaceNameToDOM();
  if (recordHistory) historyRecord();
}

/**
 * Start inline label editing inside a weather-table column header.
 * Double-click on .wt-col-label triggers this.
 */
function startLabelEdit(labelEl, pt) {
  if (labelEl.querySelector('input')) return; // already editing
  const badge = labelEl.querySelector('.wt-elapsed-badge');
  // Current display text (strip badge text)
  const currentText = (labelEl.childNodes[0]?.nodeType === Node.TEXT_NODE
    ? labelEl.childNodes[0].textContent
    : labelEl.textContent).trim();

  const labelColor = labelEl.style.color || 'var(--accent-primary)';
  const input = document.createElement('input');
  input.type = 'text';
  input.value = getEffectiveName(pt.lat, pt.lng) || currentText;
  input.className = 'wt-label-edit-input';
  input.style.color = labelColor;
  input.style.borderColor = labelColor;
  // Stop clicks inside the input from bubbling to labelEl's highlight handler
  input.addEventListener('click', (e) => e.stopPropagation());
  labelEl.innerHTML = '';
  labelEl.appendChild(input);
  if (badge) labelEl.appendChild(badge);
  input.focus();
  input.select();

  let saved = false;
  const commit = () => {
    if (saved) return;
    saved = true;
    saveCustomName(pt.lat, pt.lng, input.value.trim());
  };
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    if (e.key === 'Escape') {
      saved = true;
      input.removeEventListener('blur', commit);
      _applyPlaceNameToDOM(); // restore original label
    }
  });
}

/** Cache key includes date+hour so going/return at the same location can differ. */
const weatherCoordKey = (lat, lng, date, hour) =>
  `${lat.toFixed(4)},${lng.toFixed(4)},${date},${hour}`;

// Temporary weather database. Entries survive route edits/deleted waypoints and
// are removed by manual weather refresh or the update-time cleanup rule.
let cachedWeatherData = (() => {
  try { return normalizeWeatherCacheStore(JSON.parse(localStorage.getItem(LS_WEATHER_CACHE_KEY) || '{}')); }
  catch { return {}; }
})();
pruneWeatherCache({ persist: true });

function normalizeWeatherCacheStore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const now = Date.now();
  const normalized = {};
  Object.entries(raw).forEach(([key, value]) => {
    const parsedKey = parseWeatherCacheKey(key);
    const isEntry = value
      && typeof value === 'object'
      && !Array.isArray(value)
      && value.data
      && typeof value.data === 'object';
    const data = isEntry ? value.data : value;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;

    const lat = finiteOrNull(isEntry ? value.lat : parsedKey?.lat);
    const lng = finiteOrNull(isEntry ? value.lng : parsedKey?.lng);
    const date = String((isEntry ? value.date : parsedKey?.date) || '');
    const hour = finiteOrNull(isEntry ? value.hour : parsedKey?.hour);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !date || !Number.isFinite(hour)) return;

    normalized[key] = {
      schema: WEATHER_CACHE_SCHEMA_VERSION,
      lat,
      lng,
      ele: finiteOrNull(isEntry ? value.ele : pointElevationForWeatherCache(null, data)),
      date,
      hour,
      updatedAt: finiteOrNull(isEntry ? value.updatedAt : null) || now,
      data,
    };
  });
  return normalized;
}

function parseWeatherCacheKey(key) {
  const parts = String(key || '').split(',');
  if (parts.length < 4) return null;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  const date = parts[2];
  const hour = Number(parts[3]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !date || !Number.isFinite(hour)) return null;
  return { lat, lng, date, hour };
}

function finiteOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function pointElevationForWeatherCache(pt, data = null) {
  const direct = finiteOrNull(pt?._ele ?? pt?.ele);
  if (Number.isFinite(direct)) return direct;
  const dataElevation = data?.elevation;
  if (typeof dataElevation === 'number') return finiteOrNull(dataElevation);
  if (typeof dataElevation === 'string') {
    const parsed = Number(dataElevation.replace(/[^\d.-]/g, ''));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function makeWeatherCacheEntry(pt, dateStr, hour, data, updatedAt = Date.now()) {
  return {
    schema: WEATHER_CACHE_SCHEMA_VERSION,
    lat: Number(pt.lat),
    lng: Number(pt.lng),
    ele: pointElevationForWeatherCache(pt, data),
    date: dateStr,
    hour: Number(hour),
    updatedAt,
    data,
  };
}

function persistWeatherCache() {
  try { localStorage.setItem(LS_WEATHER_CACHE_KEY, JSON.stringify(cachedWeatherData)); } catch (_) { }
}

function clearWeatherTempCache() {
  cachedWeatherData = {};
  try { localStorage.removeItem(LS_WEATHER_CACHE_KEY); } catch (_) { }
}

function pruneWeatherCache({ persist = false } = {}) {
  const maxAgeMs = Math.max(0.1, Number(weatherCacheMaxAgeDays) || WEATHER_CACHE_MAX_AGE_DEFAULT_DAYS) * 86400000;
  const cutoff = Date.now() - maxAgeMs;
  let changed = false;
  Object.entries(cachedWeatherData || {}).forEach(([key, entry]) => {
    const updatedAt = finiteOrNull(entry?.updatedAt);
    if (!updatedAt || updatedAt < cutoff || !entry?.data) {
      delete cachedWeatherData[key];
      changed = true;
    }
  });
  if (changed && persist) persistWeatherCache();
  return changed;
}

function setWeatherCacheData(pt, dateStr, hour, data, options = {}) {
  if (!weatherCacheEnabled || !pt || !dateStr || !data) return null;
  const cacheKey = options.cacheKey || weatherCoordKey(pt.lat, pt.lng, dateStr, hour);
  const updatedAt = finiteOrNull(options.updatedAt) || Date.now();
  cachedWeatherData[cacheKey] = makeWeatherCacheEntry(pt, dateStr, hour, data, updatedAt);
  persistWeatherCache();
  return cachedWeatherData[cacheKey];
}

function rememberWeatherCacheHitForPoint(hit, pt, dateStr, hour) {
  if (!hit?.entry || !pt || !dateStr) return;
  const currentKey = weatherCoordKey(pt.lat, pt.lng, dateStr, hour);
  if (hit.key === currentKey) return;
  setWeatherCacheData(pt, dateStr, hour, hit.entry.data, {
    cacheKey: currentKey,
    updatedAt: hit.entry.updatedAt,
  });
}

function getWeatherCacheHit(pt, dateStr, hour) {
  if (!weatherCacheEnabled || !pt || !dateStr) return null;
  pruneWeatherCache({ persist: true });

  const exactKey = weatherCoordKey(pt.lat, pt.lng, dateStr, hour);
  const exactEntry = cachedWeatherData[exactKey];
  if (isWeatherCacheEntryUsable(exactEntry, pt, dateStr, hour)) {
    return { key: exactKey, entry: exactEntry, data: exactEntry.data, distanceM: 0 };
  }

  const targetEle = pointElevationForWeatherCache(pt);
  let best = null;
  Object.entries(cachedWeatherData).forEach(([key, entry]) => {
    if (!isWeatherCacheEntryUsable(entry, pt, dateStr, hour, { skipSpatial: true })) return;
    const distanceM = haversineDistance([pt.lat, pt.lng], [entry.lat, entry.lng]);
    if (!Number.isFinite(distanceM) || distanceM > weatherCacheDistanceM) return;

    const entryEle = finiteOrNull(entry.ele);
    const elevationDeltaM = Number.isFinite(targetEle) && Number.isFinite(entryEle)
      ? Math.abs(targetEle - entryEle)
      : 0;
    if (Number.isFinite(targetEle) && Number.isFinite(entryEle) && elevationDeltaM > weatherCacheElevationM) return;

    const score = (distanceM / Math.max(1, weatherCacheDistanceM))
      + (elevationDeltaM / Math.max(1, weatherCacheElevationM));
    if (!best || score < best.score) {
      best = { key, entry, data: entry.data, distanceM, elevationDeltaM, score };
    }
  });
  return best;
}

function getWeatherCacheData(pt, dateStr, hour) {
  return getWeatherCacheHit(pt, dateStr, hour)?.data || null;
}

// --- Catchment (集水區) result cache ----------------------------------------
// Delineation geometry is terrain-derived and time-independent, so it is keyed
// by coordinate only. Mirrors the weather cache: localStorage-backed, pruned by
// the shared max-age setting, gated on weatherCacheEnabled, and exported inside
// .melmap via mappingElf_catchmentCache (see stateKeys.js). The hydrology/weather
// overlay stays time-dependent and is fetched fresh, not stored here.
const LS_CATCHMENT_CACHE_KEY = 'mappingElf_catchmentCache';
// 2: rings are the D∞ 50 %-contribution iso-contour, not the traced raster
// staircase. Bump whenever the geometry changes, or a route redrawn from cache
// mixes basins from two different delineations.
const CATCHMENT_CACHE_SCHEMA_VERSION = 2;

let cachedCatchmentData = (() => {
  try { return normalizeCatchmentCacheStore(JSON.parse(localStorage.getItem(LS_CATCHMENT_CACHE_KEY) || '{}')); }
  catch { return {}; }
})();

// A delineation worth remembering: a drawable basin, or a settled 平地 verdict.
// Caching 'flat' matters as much as caching 'ok' — without it every re-render of
// a plains route pays the DEM probe again to be told 平地 a second time. It has
// no geometry, so it is stored (and restored) as the bare verdict.
function isCacheableCatchment(result) {
  if (!result) return false;
  if (result.status === 'flat') return true;
  return result.status === 'ok' && Array.isArray(result.outer) && result.outer.length > 0;
}

function normalizeCatchmentCacheStore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const now = Date.now();
  const out = {};
  Object.entries(raw).forEach(([key, value]) => {
    const result = value?.result;
    const lat = finiteOrNull(value?.lat);
    const lng = finiteOrNull(value?.lng);
    if (lat == null || lng == null) return;
    if (Number(value?.schema) !== CATCHMENT_CACHE_SCHEMA_VERSION) return;   // stale geometry
    if (!isCacheableCatchment(result)) return;
    out[key] = {
      schema: CATCHMENT_CACHE_SCHEMA_VERSION,
      lat, lng,
      updatedAt: finiteOrNull(value?.updatedAt) || now,
      result,
    };
  });
  return out;
}

function catchmentCoordKey(lat, lng) {
  return `${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;
}

function persistCatchmentCache() {
  try { localStorage.setItem(LS_CATCHMENT_CACHE_KEY, JSON.stringify(cachedCatchmentData)); } catch (_) { }
}

// A catchment delineation is DEM-derived: time-independent, and identical every
// time it is recomputed for the same point. So — unlike the weather cache — it has
// NO age cutoff and is NOT tied to 啟用天氣快取: once computed it is kept until the
// user clears it (clearCatchmentStoredData / 回到預設). This pass only drops entries
// that are malformed or carry a superseded geometry schema.
function pruneCatchmentCache({ persist = false } = {}) {
  let changed = false;
  Object.entries(cachedCatchmentData || {}).forEach(([key, entry]) => {
    if (!isCacheableCatchment(entry?.result) || Number(entry?.schema) !== CATCHMENT_CACHE_SCHEMA_VERSION) {
      delete cachedCatchmentData[key];
      changed = true;
    }
  });
  if (changed && persist) persistCatchmentCache();
  return changed;
}

function getCatchmentCacheHit(lat, lng) {
  pruneCatchmentCache({ persist: true });
  const entry = cachedCatchmentData[catchmentCoordKey(lat, lng)];
  return entry?.result || null;
}

// The one place the retained catchment data goes away: both the DEM geometry cache
// and the per-point read-outs, plus whatever is drawn from them.
function clearCatchmentStoredData() {
  cachedCatchmentData = {};
  savedCatchmentCells = {};
  try { localStorage.removeItem(LS_CATCHMENT_CACHE_KEY); } catch (_) { }
  try { localStorage.removeItem(LS_CATCHMENT_CELLS_KEY); } catch (_) { }
  clearAllCardCatchments();
  renderCatchmentPanel();
  refreshOpenWeatherCards();
}

function setCatchmentCacheData(lat, lng, result) {
  if (!isCacheableCatchment(result)) return;
  cachedCatchmentData[catchmentCoordKey(lat, lng)] = {
    schema: CATCHMENT_CACHE_SCHEMA_VERSION,
    lat: Number(lat),
    lng: Number(lng),
    updatedAt: Date.now(),
    result,
  };
  persistCatchmentCache();
}
pruneCatchmentCache({ persist: true });

function isWeatherCacheEntryUsable(entry, pt, dateStr, hour, options = {}) {
  if (!entry?.data) return false;
  if (entry.date !== dateStr || Number(entry.hour) !== Number(hour)) return false;
  if (!Number.isFinite(Number(entry.lat)) || !Number.isFinite(Number(entry.lng))) return false;
  if (!options.skipSpatial) {
    const distanceM = haversineDistance([pt.lat, pt.lng], [entry.lat, entry.lng]);
    if (!Number.isFinite(distanceM) || distanceM > weatherCacheDistanceM) return false;
    const targetEle = pointElevationForWeatherCache(pt);
    const entryEle = finiteOrNull(entry.ele);
    if (Number.isFinite(targetEle) && Number.isFinite(entryEle)
      && Math.abs(targetEle - entryEle) > weatherCacheElevationM) return false;
  }
  return hasWeatherDataDetailInfo(entry.data, pt);
}

function syncWeatherCacheSettingsUI() {
  const enabledEl = document.getElementById('weather-cache-enable');
  const distanceEl = document.getElementById('weather-cache-distance');
  const elevationEl = document.getElementById('weather-cache-elevation');
  const maxAgeEl = document.getElementById('weather-cache-max-age-days');
  if (enabledEl) enabledEl.checked = weatherCacheEnabled;
  if (distanceEl) distanceEl.value = String(weatherCacheDistanceM);
  if (elevationEl) elevationEl.value = String(weatherCacheElevationM);
  if (maxAgeEl) maxAgeEl.value = formatWeatherCacheMaxAgeDays(weatherCacheMaxAgeDays);
  [distanceEl, elevationEl, maxAgeEl].forEach(el => {
    if (el) el.disabled = !weatherCacheEnabled;
  });
}

function formatWeatherCacheMaxAgeDays(value) {
  const n = Number(value);
  return (Number.isFinite(n) ? n : WEATHER_CACHE_MAX_AGE_DEFAULT_DAYS).toFixed(1);
}

function initWeatherCacheSettingsControls() {
  const enabledEl = document.getElementById('weather-cache-enable');
  const distanceEl = document.getElementById('weather-cache-distance');
  const elevationEl = document.getElementById('weather-cache-elevation');
  const maxAgeEl = document.getElementById('weather-cache-max-age-days');
  syncWeatherCacheSettingsUI();

  enabledEl?.addEventListener('change', () => {
    weatherCacheEnabled = enabledEl.checked;
    localStorage.setItem(LS_WEATHER_CACHE_ENABLED_KEY, weatherCacheEnabled ? '1' : '0');
    syncWeatherCacheSettingsUI();
  });

  const bindNumber = (el, key, fallback, min, max, onChange) => {
    el?.addEventListener('change', () => {
      const value = Math.min(max, Math.max(min, Number(el.value) || fallback));
      onChange(value);
      el.value = key === LS_WEATHER_CACHE_MAX_AGE_DAYS_KEY
        ? formatWeatherCacheMaxAgeDays(value)
        : String(value);
      localStorage.setItem(key, el.value);
      pruneWeatherCache({ persist: true });
    });
  };
  bindNumber(distanceEl, LS_WEATHER_CACHE_DISTANCE_M_KEY, WEATHER_CACHE_DISTANCE_DEFAULT_M, 1, WEATHER_CACHE_MAX_DISTANCE_M, value => { weatherCacheDistanceM = value; });
  bindNumber(elevationEl, LS_WEATHER_CACHE_ELEVATION_M_KEY, WEATHER_CACHE_ELEVATION_DEFAULT_M, 1, WEATHER_CACHE_MAX_ELEVATION_M, value => { weatherCacheElevationM = value; });
  bindNumber(maxAgeEl, LS_WEATHER_CACHE_MAX_AGE_DAYS_KEY, WEATHER_CACHE_MAX_AGE_DEFAULT_DAYS, 0.1, WEATHER_CACHE_MAX_AGE_DAYS, value => { weatherCacheMaxAgeDays = value; });
}

function getWeatherIconMeta(icon) {
  const normalized = String(icon || '').replace(/\ufe0f/g, '');
  const map = {
    '☀': 'sun',
    '🌤': 'partly',
    '⛅': 'partly',
    '☁': 'cloud',
    '🌫': 'fog',
    '🌦': 'shower',
    '🌧': 'rain',
    '🌨': 'snow',
    '❄': 'snow',
    '⛈': 'storm',
    '❓': 'unknown',
  };
  return { cls: map[normalized] || 'unknown', symbol: icon || '?' };
}

function buildWeatherRoundIconHtml(icon, extraClass = '') {
  const meta = getWeatherIconMeta(icon);
  return `<span class="weather-round-icon weather-round-icon--${meta.cls}${extraClass ? ` ${extraClass}` : ''}" data-raw-icon="${_escapeHtml(icon || '')}" aria-hidden="true">${_escapeHtml(meta.symbol)}</span>`;
}

function getCellValue(data, key, pt) {
  const v = (a, b) => a != null ? a : (b != null ? b : '—');
  if (key === 'distance' && pt && Number.isFinite(pt._cum)) return formatDistance(pt._cum);
  if (key === 'elevation' && pt && pt._ele != null) return formatElevation(pt._ele);
  if (key === 'coords' && pt) return formatCoords(pt.lat, pt.lng);
  if (!data) return '—';
  switch (key) {
    case 'weather': return `${data.weatherIcon || ''} ${data.weatherCode != null ? tWmo(data.weatherCode) : translateWeatherText(data.weatherDesc || '—')}`.trim();
    case 'temp': return v(data.temp, data.tempMax);
    case 'tempRange': return (data.tempMax || data.tempMin) ? `${v(data.tempMax, '—')} / ${v(data.tempMin, '—')}` : '—';
    case 'tempMax': return v(data.tempMax, '—');
    case 'tempMin': return v(data.tempMin, '—');
    case 'feelsLike': return v(data.feelsLike, '—');
    case 'humidity': return v(data.humidity, '—');
    case 'dewPoint': return v(data.dewPoint, '—');
    case 'precipitation': return v(data.precipitation, v(data.precipitationSum, '—'));
    case 'precipProb': return v(data.precipProb, v(data.precipProbMax, '—'));
    case 'cloudCover': return v(data.cloudCover, '—');
    case 'windSpeed': return v(data.windSpeed, v(data.windSpeedMax, '—'));
    case 'windGust': return v(data.windGust, v(data.windGustMax, '—'));
    case 'uvIndex': return v(data.uvIndex, v(data.uvIndexMax, '—'));
    case 'visibility': return v(data.visibility, '—');
    case 'sunshineHours': return v(data.sunshineHours, '—');
    case 'radiation': return v(data.radiation, '—');
    case 'sunrise': return v(data.sunrise, '—');
    case 'sunset': return v(data.sunset, '—');
    case 'elevation': return v(data.elevation, '—');
    default: return '—';
  }
}

/**
 * Update a specific cell in the weather table with content and trigger logic.
 * Specifically wraps the weather icon in a trigger span for popup expansion.
 */
function updateWeatherTableCell(cell, key, val) {
  if (!cell) return;
  let valueEl = cell.querySelector('.wt-cell-value');
  const layerForRow = ROW_KEY_TO_WINDY_LAYER[key];

  if (key === 'coords') {
    const col = parseInt(cell.dataset.col);
    const pt = weatherPoints[col];
    const coords = pt ? formatCoords(pt.lat, pt.lng) : val;
    const html = `<span class="wt-cell-value clickable-coords" data-coords="${coords}" title="點擊複製座標">${coords}</span>`;
    if (valueEl) valueEl.outerHTML = html;
    else cell.innerHTML = html;
    return;
  }

  // If the cell should have an icon but it's missing (e.g. cleared by textContent), restore it
  if (layerForRow && !cell.querySelector('.row-windy-link')) {
    const col = parseInt(cell.dataset.col);
    const pt = weatherPoints[col];
    if (pt) {
      const container = document.getElementById('weather-table-container');
      const thDate = container?.querySelector(`.wt-th-date[data-idx="${col}"]`);
      const thTime = container?.querySelector(`.wt-th-time[data-idx="${col}"]`);
      const dateStr = thDate?.querySelector('.wt-date-input')?.value || '';
      const hour = parseInt(thTime?.querySelector('.wt-time-select')?.value ?? '8');
      const iconHtml = buildRowWindyIconHtml(
        layerForRow,
        buildWindyUrl(pt.lat, pt.lng, dateStr, hour, layerForRow),
        12
      );
      cell.innerHTML = `${iconHtml}<span class="wt-cell-value">${formatWeatherTableValueHtml(key, val)}</span>`;
      return;
    }
  }

  if (key === 'weather') {
    val = translateWeatherText(val);
    const parts = val.split(' ');
    const icon = parts[0];
    const desc = parts.slice(1).join(' ');
    const html = `<span class="wt-weather-icon-trigger" title="點擊展開天氣卡">${buildWeatherRoundIconHtml(icon)}</span> ${desc}`;
    if (valueEl) valueEl.innerHTML = html;
    else cell.innerHTML = html;
  } else if (valueEl) {
    valueEl.innerHTML = formatWeatherTableValueHtml(key, val);
  } else {
    cell.innerHTML = `<span class="wt-cell-value">${formatWeatherTableValueHtml(key, val)}</span>`;
  }
}

function formatWeatherTableValueHtml(key, val) {
  const text = String(val ?? '—');
  if (key === 'weather' || key === 'coords') return text;
  const match = text.match(/^([+-]?\d+(?:\.\d+)?)(.*)$/);
  if (!match) return text;
  return `<span class="wt-cell-number">${match[1]}</span><span class="wt-cell-unit">${match[2]}</span>`;
}

/**
 * Persist weather column dates/hours keyed by column identity (not DOM index).
 * Keys:
 *   wp:<wpIndex>       — outgoing waypoint
 *   ret:<wpIndex>      — return waypoint
 *   int:<cumDistM_m>   — interval point (cumulative distance, rounded to nearest 10 m)
 * Fallback cols[] (old index-based) kept for migration compatibility.
 */
function saveWeatherSettings() {
  const container = document.getElementById('weather-table-container');
  if (!container) return;
  const previous = loadWeatherSettings();
  const byKey = {};
  const cols = [];
  weatherPoints.forEach((pt, i) => {
    if (!pt.isWaypoint) {
      cols[i] = null; // keep legacy index alignment without persisting computed interval times
      return;
    }
    const thDate = container.querySelector(`.wt-th-date[data-idx="${i}"]`);
    const thTime = container.querySelector(`.wt-th-time[data-idx="${i}"]`);
    const previousEntry = getSavedCol(pt, i, previous) || previous?.cols?.[i] || defaultWeatherSchedule();
    const entry = {
      date: thDate?.querySelector('.wt-date-input')?.value || previousEntry.date || '',
      hour: thTime?.querySelector('.wt-time-select')?.value ?? previousEntry.hour ?? '8',
    };
    cols[i] = entry; // keep legacy array for backwards compat
    byKey[getSemanticKey(pt)] = entry;
  });
  localStorage.setItem(LS_WEATHER_KEY, JSON.stringify({ byKey, cols }));
}

function loadWeatherSettings() {
  try { return JSON.parse(localStorage.getItem(LS_WEATHER_KEY) || 'null'); }
  catch { return null; }
}

/** Look up a weatherPoint's saved date/hour from persisted settings. */
function getSavedCol(pt, i, saved) {
  if (!saved) return null;
  if (!pt.isWaypoint) return null; // Interval points are always recalculated from col-0
  if (saved.byKey) {
    const key = getSemanticKey(pt);
    if (saved.byKey[key]) return saved.byKey[key];
    const legacyIndexKey = pt.isReturn ? `ret:${pt.wpIndex}` : `wp:${pt.wpIndex}`;
    if (saved.byKey[legacyIndexKey]) return saved.byKey[legacyIndexKey];
  }
  // Legacy fallback: index-based
  return saved.cols?.[i] ?? null;
}

function defaultWeatherSchedule() {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { date, hour: now.getHours() };
}

function readWeatherPointScheduleFromDom(colIdx) {
  const container = document.getElementById('weather-table-container');
  if (!container || colIdx == null || colIdx < 0) return null;
  const date = container.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`)?.value;
  const hourRaw = container.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`)?.value;
  const hour = hourRaw != null ? parseInt(hourRaw) : NaN;
  if (!date || Number.isNaN(hour)) return null;
  return { date, hour };
}

function getWeatherPointSchedule(pt, colIdx, saved = loadWeatherSettings(), options = {}) {
  const { preferDom = true, withDefault = true } = options;
  if (preferDom) {
    const domSchedule = readWeatherPointScheduleFromDom(colIdx);
    if (domSchedule) return domSchedule;
  }
  const savedCol = getSavedCol(pt, colIdx, saved);
  if (savedCol?.date) return { date: savedCol.date, hour: parseInt(savedCol.hour ?? '8') };
  return withDefault ? defaultWeatherSchedule() : null;
}

function shiftAllDates(deltaDays, deltaHours) {
  const container = document.getElementById('weather-table-container');
  if (!container) return;

  const deltaMs = deltaDays * 86400000 + deltaHours * 3600000;
  const N = weatherPoints.length;
  for (let i = 0; i < N; i++) {
    if (!weatherPoints[i]?.isWaypoint) continue;
    const th = container.querySelector(`.wt-col-head[data-idx="${i}"]`);
    if (th) {
      const currentMs = colToMs(th);
      const newMs = currentMs + deltaMs;
      setColToMs(th, newMs);
    }
  }

  syncIntervalTimes();
  saveWeatherSettings();
  updateDateConstraints();
  updateWeatherTimeAdjustButtons();
  refreshOpenWeatherCards();
}

/**
 * Shift a single waypoint's time by deltaMs.
 * Respects strictLinearMode by checking neighbors.
 */
function shiftWaypointTime(idx, deltaMs) {
  const container = document.getElementById('weather-table-container');
  if (!container) return;

  const thDate = container.querySelector(`.wt-th-date[data-idx="${idx}"]`);
  const di = thDate?.querySelector('.wt-date-input');
  if (!di || di.disabled) return;

  const curMs = colToMs(thDate);
  const newMs = curMs + deltaMs;

  if (strictLinearMode && deltaMs < 0) {
    // For manual shifts, we block going earlier than previous if it's a DATE shift.
    // For HOUR shifts, we let handleWeatherTimeChange handle the bumping.
    if (Math.abs(deltaMs) >= 86400000 && idx > 0) {
       const prevIdx = findAdjacentWaypointIndex(idx, -1);
       const prevTh = prevIdx >= 0 ? getWeatherDateHead(container, prevIdx) : null;
       if (prevTh && newMs < colToMs(prevTh)) return;
    }
  }

  // Snapshot before change for delta-shift logic in handleWeatherTimeChange
  thDate.dataset.prevMs = String(curMs);
  setColToMs(thDate, newMs);
  handleWeatherTimeChange(idx, thDate);
  refreshOpenWeatherCards();
}

/**
 * Align the highlighted weather column to "now" and shift every other waypoint
 * column by the same delta so their relative spacing stays intact.
 * Falls back to column 0 when nothing is highlighted.
 */
function shiftToNow(mode /* 'day' | 'hour' */) {
  const container = document.getElementById('weather-table-container');
  if (!container) return;

  const anchor =
    container.querySelector('.wt-col-head.wt-col-highlight') ||
    container.querySelector('.wt-col-head[data-idx="0"]');
  if (!anchor) return;

  const now = new Date();
  const idx = anchor.dataset.idx;

  if (mode === 'day') {
    const di = container.querySelector(`.wt-th-date[data-idx="${idx}"] .wt-date-input`);
    const curDate = di?.value;
    if (!curDate) {
      console.warn(`shiftToNow: Could not find date input for col ${idx}`);
      return;
    }
    const cur = new Date(curDate + 'T00:00:00');
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const deltaDays = Math.round((today - cur) / 86400000);
    if (deltaDays !== 0) shiftAllDates(deltaDays, 0);
  } else {
    const hs = container.querySelector(`.wt-th-time[data-idx="${idx}"] .wt-time-select`);
    const curHour = parseInt(hs?.value ?? '');
    if (Number.isNaN(curHour)) return;
    const deltaHours = now.getHours() - curHour;
    if (deltaHours !== 0) shiftAllDates(0, deltaHours);
  }
}

const LS_PANEL_HEIGHT_KEY = 'mappingElf_panelHeight';
const LS_PANEL_HEIGHT_RATIO_KEY = 'mappingElf_panelHeightRatio';

function initWeatherControls() {
  // Event delegation: fetch + date/time adj buttons live inside the dynamic weather table
  document.getElementById('weather-table-container')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    switch (btn.dataset.action) {
      case 'toggle-weather-table': toggleWeatherTableCollapsed(); break;
      case 'fetch': fetchAllWeatherData({ force: true }); break;
      case 'day-minus': shiftAllDates(-1, 0); break;
      case 'day-plus': shiftAllDates(+1, 0); break;
      case 'day-now': shiftToNow('day'); break;
      case 'hour-minus': shiftAllDates(0, -1); break;
      case 'hour-plus': shiftAllDates(0, +1); break;
      case 'hour-now': shiftToNow('hour'); break;
    }
  });

  // Detailed-catchment table: manual "取得集水區" (force re-fetch of all columns);
  // clicking a failed/stale data column retries just that one (parity with a weather
  // "?" badge click); clicking an OK column highlights its point like the weather table.
  document.getElementById('catchment-table-container')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="fetch-catchment"]');
    if (btn) { fetchAllCatchmentData({ force: true }); return; }
    if (e.target.closest('[data-action="toggle-weather-table"]')) { toggleWeatherTableCollapsed(); return; }
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const cell = e.target.closest('[data-cat-col]');
    if (!cell) return;
    const colIdx = parseInt(cell.dataset.catCol);
    if (isNaN(colIdx)) return;
    const pt = weatherPoints[colIdx];
    if (pt && catchmentColumnNeedsFetch(pt, colIdx)) fetchCatchmentForUnloadedColumn(colIdx);
    else highlightPoint(colIdx, true);
  });

  const panel = document.getElementById('bottom-panel');
  const handle = document.getElementById('bp-resize-handle');
  if (!panel) return;

  // Helpers: save/restore panel height as a viewport ratio so portrait↔landscape
  // transitions maintain the same proportional split.
  const MIN_H = 56;
  // Fully collapsed = the grab bar alone. It has to stay on screen: it is the
  // only thing that brings the panel back.
  const getCollapseH = () => handle?.offsetHeight || 18;
  // Hard upper bound: divider must never hide behind the fixed toolbar.
  const getMaxPanelH = () => {
    const toolbar = document.querySelector('.toolbar');
    const toolbarH = toolbar ? toolbar.offsetHeight : 0;
    // Leave a small gap on mobile to ensure the handle remains reachable
    const gap = window.innerWidth <= 768 ? 12 : 0;
    return Math.max(MIN_H, window.innerHeight - toolbarH - gap);
  };
  const setPanelHeightVars = (h) => {
    const root = document.documentElement.style;
    root.setProperty('--bottom-panel-height', `${h}px`);
    root.setProperty('--bottom-panel-offset', `${bottomPanelLayoutOffset(h)}px`);
  };
  // Hides the panel body so a collapsed panel is a bare grab bar instead of a
  // stub of clipped chrome.
  const syncCollapsedState = (h) => {
    panel.classList.toggle('bp-collapsed', h <= getCollapseH() + 2);
  };
  // Designed default = grab bar + summary chips + the chart's CSS height. The
  // chart height is read from flex-basis/height, not offsetHeight: in elevation
  // mode the chart flexes to fill the panel, so measuring an expanded panel
  // would report the expanded size instead of the default.
  const getDefaultPanelH = () => {
    const summaryBar = panel.querySelector('#route-summary-bar');
    const chart = panel.querySelector('#elevation-chart-container');
    let chartH = 0;
    if (chart) {
      const cs = getComputedStyle(chart);
      chartH = parseFloat(cs.flexBasis) || parseFloat(cs.height) || 0;
    }
    const h = getCollapseH() + (summaryBar?.offsetHeight || 0) + (chartH || 148) + 16;
    return Math.max(MIN_H, Math.min(getMaxPanelH(), h));
  };
  const savePanelRatio = () => {
    const ratio = panel.offsetHeight / window.innerHeight;
    localStorage.setItem(LS_PANEL_HEIGHT_RATIO_KEY, ratio);
  };
  const applyPanelRatio = () => {
    const savedRatio = parseFloat(localStorage.getItem(LS_PANEL_HEIGHT_RATIO_KEY));
    // Fall back to legacy absolute-pixel key for existing installs
    const legacyH = parseInt(localStorage.getItem(LS_PANEL_HEIGHT_KEY));
    let h;
    if (savedRatio > 0) {
      h = Math.round(savedRatio * window.innerHeight);
    } else if (legacyH > 0) {
      h = legacyH;
    } else {
      h = getDefaultPanelH();
    }

    if (h > 0) {
      // Allow the full range so the dbl-click cycle's collapsed / expanded states
      // persist across reloads and orientation changes. Anything under the drag
      // floor is a collapsed panel: snap it shut rather than restore a stub whose
      // content spills out of it.
      const clamped = h < MIN_H ? getCollapseH() : Math.min(getMaxPanelH(), h);
      panel.style.height = `${clamped}px`;
      setPanelHeightVars(clamped);
      syncCollapsedState(clamped);
    }
  };

  // Restore saved height or apply smart default (handle + chart)
  requestAnimationFrame(applyPanelRatio);

  // Sync CSS var whenever panel naturally resizes (content changes)
  new ResizeObserver(entries => {
    const h = Math.round(entries[0]?.contentRect.height || 0);
    if (h > 0 && !panel._resizing) {
      setPanelHeightVars(h);
      updateMapCenterVariables();
    }
    // Redraw chart so it fills the container correctly after layout changes.
    // Skip during active drag — chart.resize() is expensive and would be called
    // on every pixel of movement, causing stutter. The drag-end path handles it.
    if (!panel._resizing)
      requestAnimationFrame(() => elevationProfile?.chart?.resize());
  }).observe(panel);

  if (!handle) return;

  const invalidateMapSize = () => {
    mapManager.map.invalidateSize({ animate: false, pan: false });
  };
  const invalidateMapSizeAfterLayout = () => {
    requestAnimationFrame(() => {
      invalidateMapSize();
      requestAnimationFrame(invalidateMapSize);
    });
  };

  // --- Drag-to-resize ---
  // rAF-coalesce pointer moves: multiple move events within a single frame are
  // collapsed into one DOM write, which keeps the drag smooth under high-rate
  // input (trackpads, high-Hz touch screens).
  let pendingClientY = null;
  let rafId = 0;
  const flushHeight = () => {
    rafId = 0;
    if (pendingClientY == null) return;
    const clientY = pendingClientY;
    pendingClientY = null;
    // Dragged past the floor the panel shuts completely instead of parking at a
    // content stub that shows nothing useful.
    const raw = window.innerHeight - clientY;
    const h = raw < MIN_H ? getCollapseH() : Math.min(getMaxPanelH(), raw);
    panel.style.height = `${h}px`;
    setPanelHeightVars(h);
    syncCollapsedState(h);
    invalidateMapSize();
  };
  const scheduleHeight = (clientY) => {
    pendingClientY = clientY;
    if (!rafId) rafId = requestAnimationFrame(flushHeight);
  };
  const cancelPending = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    pendingClientY = null;
  };
  const DRAG_START_THRESHOLD = 6;
  let lastHandleTouchWasDrag = false;
  const beginPanelResize = () => {
    panel.style.transition = '';
    panel._resizing = true;
    document.body.classList.add('is-resizing');
    handle.classList.add('dragging');
  };
  const endPanelResize = () => {
    cancelPending();
    panel._resizing = false;
    document.body.classList.remove('is-resizing');
    handle.classList.remove('dragging');
    savePanelRatio();
    invalidateMapSizeAfterLayout();
    requestAnimationFrame(() => elevationProfile?.chart?.resize());
  };

  // Mouse
  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const startY = e.clientY;
    let didDrag = false;
    const onMove = (ev) => {
      if (!didDrag) {
        if (Math.abs(ev.clientY - startY) < DRAG_START_THRESHOLD) return;
        didDrag = true;
        beginPanelResize();
      }
      scheduleHeight(ev.clientY);
    };
    const onUp = () => {
      if (didDrag) endPanelResize();
      else cancelPending();
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  // Touch
  handle.addEventListener('touchstart', (e) => {
    e.preventDefault();
    lastHandleTouchWasDrag = false;
    const startY = e.touches[0].clientY;
    let didDrag = false;
    const onMove = (ev) => {
      const touch = ev.touches[0];
      if (!touch) return;
      if (!didDrag) {
        if (Math.abs(touch.clientY - startY) < DRAG_START_THRESHOLD) return;
        didDrag = true;
        lastHandleTouchWasDrag = true;
        beginPanelResize();
      }
      ev.preventDefault();
      scheduleHeight(touch.clientY);
    };
    const onEnd = () => {
      lastHandleTouchWasDrag = didDrag;
      if (didDrag) endPanelResize();
      else cancelPending();
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
  }, { passive: false });

  // --- Divider dbl-click cycle: 預設 → 全展開 → 全收起 → 預設 ---
  const PANEL_CYCLE = ['default', 'expanded', 'collapsed'];
  const panelStateH = (state) => state === 'expanded' ? getMaxPanelH()
    : state === 'collapsed' ? getCollapseH()
      : getDefaultPanelH();
  // Which stop are we parked on? A hand-dragged height matches none of them, and
  // the cycle then restarts at 預設 — the least surprising place to land.
  const currentPanelState = () => PANEL_CYCLE.find(
    (s) => Math.abs(panel.offsetHeight - panelStateH(s)) <= 4
  );
  const togglePanel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const currentH = panel.offsetHeight;
    const from = currentPanelState();
    const next = from ? PANEL_CYCLE[(PANEL_CYCLE.indexOf(from) + 1) % PANEL_CYCLE.length] : 'default';
    // Un-collapse first: the default height is measured from the summary bar,
    // which is display:none while the panel is collapsed.
    if (next !== 'collapsed') panel.classList.remove('bp-collapsed');
    const targetH = panelStateH(next);
    const onEnd = () => {
      panel.style.transition = '';
      panel.removeEventListener('transitionend', onEnd);
      savePanelRatio();
      invalidateMapSizeAfterLayout();
      requestAnimationFrame(() => elevationProfile?.chart?.resize());
    };
    panel.style.transition = 'height 0.25s ease';
    panel.style.height = `${targetH}px`;
    setPanelHeightVars(targetH);
    syncCollapsedState(targetH);
    // No height change means no transitionend, which would leave the inline
    // transition (and this listener) hanging around.
    if (Math.abs(currentH - targetH) < 1) onEnd();
    else panel.addEventListener('transitionend', onEnd);
  };
  handle.addEventListener('dblclick', togglePanel);
  // Touch: detect double-tap within 300ms on the handle
  let lastTap = 0;
  handle.addEventListener('touchend', (e) => {
    if (lastHandleTouchWasDrag) {
      lastTap = 0;
      return;
    }
    const now = Date.now();
    if (now - lastTap < 300) {
      togglePanel(e);
      lastTap = 0;
    } else {
      lastTap = now;
    }
  });

  // Re-apply saved ratio when viewport changes (orientation change, keyboard, etc.)
  // so portrait↔landscape preserves the proportional split.
  window.addEventListener('resize', () => {
    if (panel._resizing) return;
    applyPanelRatio();
    invalidateMapSizeAfterLayout();
  });
}

function updateIntermediateMarkers() {
  if (!weatherPoints || weatherPoints.length === 0) {
    mapManager.clearIntermediateMarkers();
    return;
  }

  const pts = weatherPoints
    .map((p, i) => ({ pt: p, i }))
    .filter(x => !x.pt.isWaypoint)
    .map(x => {
      // Look up weather icon for intermediate point
      const schedule = getWeatherPointSchedule(x.pt, x.i);
      const cached = schedule ? getWeatherCacheData(x.pt, schedule.date, schedule.hour) : null;
      const weatherIcon = cached?.weatherIcon || getSavedWeatherCells(x.pt)?.weather?.split(' ')[0] || null;

      return {
        lat: x.pt.lat,
        lng: x.pt.lng,
        cumDistM: x.pt._cum,
        label: x.pt.label,
        colIdx: x.i,
        weatherIcon
      };
    });

  let totalDistM = 0;
  if (currentRouteCoords.length > 1) {
    totalDistM = elevationProfile.distances.at(-1) || 0;
  }

  // Turnaround distance: largest _cum among forward (non-return) waypoints.
  let turnaroundDistM = null;
  if ((roundTripMode || oLoopMode) && !importedTrackMode) {
    const fwdCums = weatherPoints
      .filter(p => p.isWaypoint && !p.isReturn && typeof p._cum === 'number')
      .map(p => p._cum);
    if (fwdCums.length) turnaroundDistM = Math.max(...fwdCums);
  }

  mapManager.setIntermediateMarkers(pts, totalDistM, turnaroundDistM);
  updateReturnWaypointMarkers();
}

function updateReturnWaypointMarkers() {
  if (!weatherPoints || weatherPoints.length === 0) {
    mapManager.clearReturnWaypoints();
    return;
  }
  const pts = weatherPoints
    .map((p, i) => ({ pt: p, i }))
    .filter((x) => x.pt.isWaypoint && x.pt.isReturn)
    .map((x) => {
      const schedule = getWeatherPointSchedule(x.pt, x.i);
      const cached = schedule ? getWeatherCacheData(x.pt, schedule.date, schedule.hour) : null;
      const weatherIcon = cached?.weatherIcon || getSavedWeatherCells(x.pt)?.weather?.split(' ')[0] || null;
      return {
        lat: x.pt.lat,
        lng: x.pt.lng,
        wpIndex: x.pt.wpIndex,
        label: x.pt.label,
        colIdx: x.i,
        cumDistM: x.pt._cum,
        color: _weatherPointGradColor(x.pt),
        weather: weatherIcon,
      };
    });
  mapManager.setReturnWaypoints(pts);
}

function buildWeatherPoints() {
  const wps = mapManager.waypoints;
  const coords = currentRouteCoords;
  if (wps.length === 0) {
    return [];
  }

  const result = buildWeatherPointsFromState({
    waypoints: wps,
    coords,
    routeMetrics: getRouteMetrics(coords, wps),
    importedTrackMode,
    importedIntermediatePoints,
    roundTripMode,
    oLoopMode,
    speedIntervalMode,
    segmentIntervalKm,
    perSegmentMode,
    elevationPoints: elevationProfile.points,
    elevationElevations: elevationProfile.elevations,
    elevationDistances: elevationProfile.distances,
    speedActivity,
    paceParams,
    getPaceComputation,
    getWaypointMetadata: (index) => mapManager.getWaypointMetadata(index),
    getWaypointLabel,
    getCustomName: (lat, lng) => waypointCustomNames[_geocodeKey(lat, lng)],
    getPlaceName: (lat, lng) => waypointPlaceNames[_geocodeKey(lat, lng)],
    getGeocodeKey: _geocodeKey,
    interpolateElevAtCumM: (cumM) => elevationProfile._interpolateElevAtCumM(cumM),
  });
  waypointCumDistM = result.waypointCumDistM;
  return result.points;
}

function computeWeatherPointPositions() {
  const N = weatherPoints.length;
  if (N === 0) return [];

  const totalDist = currentRouteCoords.length > 1
    ? getRouteMetrics().totalDistM
    : (weatherPoints.at(-1)?._cum || 1);

  if (totalDist === 0) return weatherPoints.map((_, i) => N <= 1 ? 0.5 : i / (N - 1));

  // Use pre-calculated _cum distance instead of re-projecting coords (which fails on out-and-back)
  return weatherPoints.map(pt => (pt._cum || 0) / totalDist);
}

function handleWeatherTimeChange(idx, th) {
  const container = document.getElementById('weather-table-container');
  if (!container) return;
  if (!th) th = getWeatherDateHead(container, idx);
  if (!th) return;

  // 1. Enforce strict linear ordering: if this waypoint is earlier than its predecessor
  // on the same day, bump it to the next day.
  if (strictLinearMode && idx > 0) {
    const prevIdx = findAdjacentWaypointIndex(idx, -1);
    const prevDate = prevIdx >= 0
      ? container.querySelector(`.wt-th-date[data-idx="${prevIdx}"] .wt-date-input`)?.value
      : '';
    const curDate = container.querySelector(`.wt-th-date[data-idx="${idx}"] .wt-date-input`)?.value;
    const prevH = prevIdx >= 0
      ? parseInt(container.querySelector(`.wt-th-time[data-idx="${prevIdx}"] .wt-time-select`)?.value ?? '0')
      : 0;
    const curH = parseInt(container.querySelector(`.wt-th-time[data-idx="${idx}"] .wt-time-select`)?.value ?? '0');

    if (prevDate && curDate && prevDate === curDate && curH < prevH) {
      const d = new Date(curDate + 'T12:00:00');
      d.setDate(d.getDate() + 1);
      const y = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const dy = String(d.getDate()).padStart(2, '0');
      const di = container.querySelector(`.wt-th-date[data-idx="${idx}"] .wt-date-input`);
      if (di) di.value = `${y}-${mo}-${dy}`;
    }
  }

  // 2. Calculate shift delta. Use dataset.prevMs (snapshot on focus) to determine how much 
  // the user shifted this point, so we can apply the same delta to all subsequent waypoints.
  let prevMs = parseInt(th.dataset.prevMs);
  if (isNaN(prevMs)) {
    const saved = loadWeatherSettings();
    const pt = weatherPoints[idx];
    const sv = getSavedCol(pt, idx, saved);
    if (sv && sv.date) {
      prevMs = new Date(sv.date + 'T00:00:00').getTime() + parseInt(sv.hour) * 3600000;
    } else {
      prevMs = colToMs(th);
    }
  }
  const deltaMs = colToMs(th) - prevMs;

  if (deltaMs !== 0) {
    // Shifting subsequent waypoints linearly provides a natural "move entire trip" UX.
    // Interval points are skipped here and handled by the cascade logic below.
    for (let j = idx + 1; j < weatherPoints.length; j++) {
      if (weatherPoints[j]?.isWaypoint) {
        const nextTh = getWeatherDateHead(container, j);
        if (nextTh) setColToMs(nextTh, colToMs(nextTh) + deltaMs);
      }
    }
  }

  // 3. Sync interval points and enforce ordering.
  // We save settings after the linear shift so the cascade/enforce logic sees the new waypoint times.
  saveWeatherSettings();
  if (speedIntervalMode) {
    syncPaceWeatherTimes(idx);
  } else {
    syncIntervalTimesFromWP();
  }
  // Save again to persist any adjustments made by sync/enforce (e.g. min-time enforcement)
  saveWeatherSettings();

  updateDateConstraints();
  updateWeatherTimeAdjustButtons();
  th.dataset.prevMs = String(colToMs(th));
  refreshWindyLinks();
  
  // Refresh weather for the edited column. 
  // Subsequent columns that shifted will retain their old weather data until a global 
  // "Update Weather" fetch is triggered, to avoid massive parallel API calls on every slider change.
  fetchAllWeatherData({ onlyColIndex: idx });

  refreshOpenWeatherCards();
  
  // Ensure the edited point is highlighted and map is panned
  highlightPoint(idx);
}

/** Re-render all currently open weather cards (Map Popups). */
function refreshOpenWeatherCards() {
  if (typeof _wcStates !== 'undefined' && _wcStates.size > 0) {
    _wcStates.forEach((state, cIdx) => {
      _renderWeatherCard(cIdx);
    });
  }
  syncCatchmentBasins();   // keep basins in step with the catchment-view memory
}

const timeOpts = (sel) => Array.from({ length: 24 }, (_, h) =>
  `<option value="${h}"${h === sel ? ' selected' : ''}>${String(h).padStart(2, '0')}:00</option>`
).join('');

function buildDayFirstDateHtml(dateStr) {
  const [year, month, day] = String(dateStr || '').split('-');
  if (!year || !month || !day) return '<span class="wt-date-display"><span class="wt-date-day">--</span></span>';
  return `<span class="wt-date-display" aria-hidden="true"><span class="wt-date-day">${day}</span><span class="wt-date-meta">${month}/${year}</span></span>`;
}

function refreshWeatherDateDisplays(root = document) {
  root.querySelectorAll('.wt-date-picker').forEach((wrap) => {
    const input = wrap.querySelector('.wt-date-input');
    const display = wrap.querySelector('.wt-date-display');
    if (!input || !display) return;
    display.outerHTML = buildDayFirstDateHtml(input.value);
  });
}

function buildWeatherCollapseButton() {
  const label = weatherTableCollapsed ? '展開天氣資訊' : '收縮天氣資訊';
  const path = weatherTableCollapsed
    ? 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z'
    : 'M7.41 15.41 12 10.83l4.59 4.58L18 14l-6-6-6 6z';
  return `<button class="wt-ctrl-collapse" data-action="toggle-weather-table" title="${label}" aria-label="${label}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>
  </button>`;
}

function buildWeatherColumnClassNames(pt, colIdx, firstReturnIdx, baseClass) {
  let classNames = baseClass;
  if (pt.isReturn) classNames += ' wt-return-col';
  if (!pt.isWaypoint) classNames += ' wt-interval-col';
  if (colIdx === firstReturnIdx) classNames += ' wt-return-start';
  return classNames;
}

function buildWeatherDataColumnClassNames(pt, colIdx, firstReturnIdx, baseClass) {
  let classNames = baseClass;
  if (pt.isReturn) classNames += ' wt-return-col';
  if (colIdx === firstReturnIdx) classNames += ' wt-return-start';
  return classNames;
}

function buildWeatherColgroupHtml(labelW, colWidths) {
  let html = `<colgroup><col style="width:${labelW}px">`;
  colWidths.forEach(w => { html += `<col style="width:${Math.round(w)}px">`; });
  return `${html}</colgroup>`;
}

function buildWeatherTableControlHeaderHtml() {
  return `<th class="wt-label-cell wt-th">
      ${buildWeatherCollapseButton()}
      <button class="wt-ctrl-fetch" data-action="fetch" title="更新天氣">
        <svg class="wt-ctrl-fetch-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z" fill="currentColor"/></svg>
        <span>更新天氣</span>
      </button>
    </th>`;
}

function buildWeatherDateBulkControlHtml() {
  return `<th class="wt-label-cell wt-th">
      <div class="wt-ctrl-adj-row" title="所有日期 ±1 天">
        <button class="wt-ctrl-adj" data-action="day-minus">−</button>
        <button class="wt-ctrl-now" data-action="day-now" title="將目前選取欄位設為今日,其他欄位同步對齊">
          <svg viewBox="0 0 24 24" width="14" height="14"><path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z" fill="currentColor"/></svg>
        </button>
        <button class="wt-ctrl-adj" data-action="day-plus">+</button>
      </div>
    </th>`;
}

function buildWeatherTimeBulkControlHtml() {
  return `<th class="wt-label-cell wt-th">
      <div class="wt-ctrl-adj-row" title="所有時間 ±1 小時">
        <button class="wt-ctrl-adj" data-action="hour-minus">−</button>
        <button class="wt-ctrl-now" data-action="hour-now" title="將目前選取欄位設為現在時刻,其他欄位同步對齊">
          <svg viewBox="0 0 24 24" width="14" height="14"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" fill="currentColor"/><path d="M12.5 7H11v6l5.25 3.15.75-1.23-4.5-2.67z" fill="currentColor"/></svg>
        </button>
        <button class="wt-ctrl-adj" data-action="hour-plus">+</button>
      </div>
    </th>`;
}

function buildWeatherElapsedBadgeHtml(pt, colIdx) {
  let displayElapsedH = pt._elapsedH || 0;
  if (perSegmentMode && displayElapsedH > 0) {
    let prevWpElapsed = 0;
    for (let j = colIdx - 1; j >= 0; j--) {
      if (weatherPoints[j]?.isWaypoint) {
        prevWpElapsed = weatherPoints[j]._elapsedH || 0;
        break;
      }
    }
    displayElapsedH -= prevWpElapsed;
  }
  return (speedIntervalMode || segmentIntervalKm > 0) && displayElapsedH > 0
    ? `<span class="wt-elapsed-badge">${formatDurationHHMM(displayElapsedH)}</span>`
    : '';
}

function buildWeatherLabelHeaderCellHtml(pt, colIdx, visiblePos, firstReturnIdx) {
  const gradColor = _weatherPointGradColor(pt);
  const rgba = (alpha) => gradColor.replace('rgb', 'rgba').replace(')', `, ${alpha})`);
  const thClass = buildWeatherColumnClassNames(pt, colIdx, firstReturnIdx, 'wt-col-head wt-th');
  const labelStyle = pt.isWaypoint
    ? `style="color:${gradColor}; font-weight: bold;"`
    : `style="color:${rgba(0.7)};"`;
  const thStyle = pt.isWaypoint
    ? `style="border-top: 3px solid ${rgba(0.8)}; background-color: var(--bg-tertiary); background-image: linear-gradient(to bottom, ${rgba(0.1)}, transparent);"`
    : `style="border-top: 2px solid ${rgba(0.2)};"`;
  const displayLabel = weatherTableCollapsed ? getWeatherPointShortLabel(pt, visiblePos) : pt.label;
  const safeDisplayLabel = _escapeHtml(displayLabel);
  const safeTitle = _escapeHtml(pt.label || displayLabel || '');
  const titleAttr = weatherTableCollapsed ? ` title="${safeTitle}"` : '';
  const elapsedBadge = buildWeatherElapsedBadgeHtml(pt, colIdx);

  return `<th class="${thClass}" data-idx="${colIdx}" ${thStyle}${titleAttr}>
      <div class="wt-col-label" ${labelStyle}${titleAttr}>${safeDisplayLabel}${weatherTableCollapsed ? '' : elapsedBadge}</div>
    </th>`;
}

function buildWeatherLabelHeaderRowHtml(visibleIndices, firstReturnIdx) {
  let html = `<tr class="wt-header-row wt-header-row-label">
    ${buildWeatherTableControlHeaderHtml()}`;
  visibleIndices.forEach((colIdx, visiblePos) => {
    html += buildWeatherLabelHeaderCellHtml(weatherPoints[colIdx], colIdx, visiblePos, firstReturnIdx);
  });
  return `${html}</tr>`;
}

function getWeatherDateHeaderState(pt, colIdx, saved, todayStr) {
  const sv = getSavedCol(pt, colIdx, saved);
  const date = sv?.date || todayStr;
  const locked = !pt.isWaypoint;
  let minAttr = '';
  let canMinus = !locked;
  let canPlus = !locked;

  if (strictLinearMode && colIdx > 0) {
    const prevIdx = findAdjacentWaypointIndex(colIdx, -1);
    const prevVal = prevIdx >= 0 ? (getSavedCol(weatherPoints[prevIdx], prevIdx, saved)?.date || todayStr) : '';
    if (prevVal) minAttr = ` min="${prevVal}"`;
  }

  if (strictLinearMode && !locked && colIdx > 0) {
    const prevIdx = findAdjacentWaypointIndex(colIdx, -1);
    const prevSv = prevIdx >= 0 ? getSavedCol(weatherPoints[prevIdx], prevIdx, saved) : null;
    const curDateMs = new Date(date + 'T00:00:00').getTime();
    const prevDateMs = new Date((prevSv?.date || todayStr) + 'T00:00:00').getTime();
    if (curDateMs - 86400000 < prevDateMs) canMinus = false;
  }

  return { date, locked, minAttr, canMinus, canPlus };
}

function buildWeatherDateHeaderCellHtml(pt, colIdx, firstReturnIdx, saved, todayStr) {
  const { date, locked, minAttr, canMinus, canPlus } = getWeatherDateHeaderState(pt, colIdx, saved, todayStr);
  const thClass = buildWeatherColumnClassNames(pt, colIdx, firstReturnIdx, 'wt-col-head wt-th wt-th-date');

  return {
    date,
    html: `<th class="${thClass}" data-idx="${colIdx}" title="${_escapeHtml(pt.label || '')}">
      <div class="wt-adj-wrap">
        <button class="wt-adj-btn wt-adj-day-minus" title="前一天"${canMinus ? '' : ' disabled'}>−</button>
        <span class="wt-picker-icon wt-date-picker has-day-first" title="選擇日期">
          ${buildDayFirstDateHtml(date)}
          <input type="date" class="wt-date-input" value="${date}"${locked ? ' disabled' : ''}${minAttr}>
        </span>
        <button class="wt-adj-btn wt-adj-day-plus" title="後一天"${canPlus ? '' : ' disabled'}>+</button>
      </div>
    </th>`,
  };
}

function buildWeatherDateHeaderRowHtml(visibleIndices, firstReturnIdx, saved, todayStr, colTimes) {
  let html = `<tr class="wt-header-row wt-header-row-date">
    ${buildWeatherDateBulkControlHtml()}`;
  visibleIndices.forEach((colIdx) => {
    const cell = buildWeatherDateHeaderCellHtml(weatherPoints[colIdx], colIdx, firstReturnIdx, saved, todayStr);
    colTimes[colIdx] = { date: cell.date };
    html += cell.html;
  });
  return `${html}</tr>`;
}

function buildWeatherTimeHeaderCellHtml(pt, colIdx, firstReturnIdx, saved, nowHour) {
  const sv = getSavedCol(pt, colIdx, saved);
  const hour = sv?.hour != null ? parseInt(sv.hour) : nowHour;
  const locked = !pt.isWaypoint;
  const thClass = buildWeatherColumnClassNames(pt, colIdx, firstReturnIdx, 'wt-col-head wt-th wt-th-time');

  return {
    hour,
    html: `<th class="${thClass}" data-idx="${colIdx}" title="${_escapeHtml(pt.label || '')}">
      <div class="wt-time-row">
        <button class="wt-adj-btn wt-adj-hour-minus" title="前一小時"${locked ? ' disabled' : ''}>−</button>
        <span class="wt-picker-icon wt-time-picker" title="選擇時間">
          <select class="wt-time-select"${locked ? ' disabled' : ''}>${timeOpts(hour)}</select>
        </span>
        <button class="wt-adj-btn wt-adj-hour-plus" title="後一小時"${locked ? ' disabled' : ''}>+</button>
      </div>
    </th>`,
  };
}

function buildWeatherTimeHeaderRowHtml(visibleIndices, firstReturnIdx, saved, nowHour, colTimes) {
  let html = `<tr class="wt-header-row wt-header-row-time">
    ${buildWeatherTimeBulkControlHtml()}`;
  visibleIndices.forEach((colIdx) => {
    const cell = buildWeatherTimeHeaderCellHtml(weatherPoints[colIdx], colIdx, firstReturnIdx, saved, nowHour);
    if (!colTimes[colIdx]) colTimes[colIdx] = {};
    colTimes[colIdx].hour = cell.hour;
    html += cell.html;
  });
  return `${html}</tr>`;
}

function buildWeatherDataCellHtml(row, pt, colIdx, firstReturnIdx, colTimes) {
  const layerForRow = ROW_KEY_TO_WINDY_LAYER[row.key];
  const tdClass = buildWeatherDataColumnClassNames(
    pt,
    colIdx,
    firstReturnIdx,
    `wt-data-cell wt-td${layerForRow ? ' wt-cell-with-icon' : ''}`,
  );
  const cellStyle = !pt.isWaypoint ? ' style="opacity: 0.8;"' : '';
  const colTime = colTimes[colIdx] || {};
  const iconHtml = layerForRow
    ? buildRowWindyIconHtml(
        layerForRow,
        buildWindyUrl(pt.lat, pt.lng, colTime.date, colTime.hour, layerForRow),
        12,
      )
    : '';
  const coordText = row.key === 'coords' ? formatCoords(pt.lat, pt.lng) : '';
  const initialVal = getCellValue(null, row.key, pt);
  const cellInner = row.key === 'coords'
    ? `<span class="wt-cell-value clickable-coords" data-coords="${coordText}" title="點擊複製座標">${coordText}</span>`
    : layerForRow
      ? `${iconHtml}<span class="wt-cell-value">—</span>`
      : `<span class="wt-cell-value">${formatWeatherTableValueHtml(row.key, initialVal)}</span>`;

  return `<td class="${tdClass}" data-col="${colIdx}" data-key="${row.key}"${cellStyle}>${cellInner}</td>`;
}

function buildWeatherDataRowHtml(row, visibleIndices, firstReturnIdx, colTimes) {
  let html = `<tr><td class="wt-label-cell wt-td">${row.label}</td>`;
  visibleIndices.forEach((colIdx) => {
    html += buildWeatherDataCellHtml(row, weatherPoints[colIdx], colIdx, firstReturnIdx, colTimes);
  });
  return `${html}</tr>`;
}

function buildWeatherWindyRowHtml(visibleIndices, firstReturnIdx, colTimes) {
  let html = '<tr class="wt-windy-row"><td class="wt-label-cell wt-td">Windy</td>';
  visibleIndices.forEach((colIdx) => {
    const pt = weatherPoints[colIdx];
    const tdClass = buildWeatherDataColumnClassNames(pt, colIdx, firstReturnIdx, 'wt-data-cell wt-td wt-windy-cell');
    const colTime = colTimes[colIdx] || {};
    html += `<td class="${tdClass}" data-col="${colIdx}">` +
      `<a class="wt-windy-link" href="${buildWindyUrl(pt.lat, pt.lng, colTime.date, colTime.hour)}" target="_blank" rel="noopener" title="在 Windy 開啟">` +
      `<img src="https://www.windy.com/favicon.ico" width="13" height="13" alt="Windy" class="windy-favicon">` +
      `</a></td>`;
  });
  return `${html}</tr>`;
}

function buildWeatherTableHtml({ labelW, colWidths, visibleIndices, firstReturnIdx, saved, todayStr, nowHour }) {
  const colTimes = [];
  let html = buildWeatherCollapseButton();
  html += `<table class="weather-table${weatherTableCollapsed ? ' is-collapsed' : ''}">`;
  html += buildWeatherColgroupHtml(labelW, colWidths);
  html += '<thead>';
  html += buildWeatherLabelHeaderRowHtml(visibleIndices, firstReturnIdx);
  html += buildWeatherDateHeaderRowHtml(visibleIndices, firstReturnIdx, saved, todayStr, colTimes);
  html += buildWeatherTimeHeaderRowHtml(visibleIndices, firstReturnIdx, saved, nowHour, colTimes);
  html += '</thead><tbody>';
  WEATHER_ROWS.forEach(row => { html += buildWeatherDataRowHtml(row, visibleIndices, firstReturnIdx, colTimes); });
  html += buildWeatherWindyRowHtml(visibleIndices, firstReturnIdx, colTimes);
  return `${html}</tbody></table>`;
}

function renderWeatherPanel() {
  const previousWeatherPoints = weatherPoints;
  const previousCardStates = new Map();
  if (typeof _wcStates !== 'undefined') {
    _wcStates.forEach((state, colIdx) => {
      const prevPt = previousWeatherPoints[colIdx];
      if (prevPt) previousCardStates.set(getSemanticKey(prevPt), state);
    });
  }
  weatherPoints = buildWeatherPoints();
  premarkFlatCatchmentPoints();
  // Basin overlays are keyed by colIdx; a rebuild re-maps colIdx→point. Clear them
  // all, then (below) redraw for every catchment-view point at its new position —
  // independent of whether its card is open, so 副航點/compact/closed basins survive.
  clearAllCardCatchments();
  if (previousCardStates.size > 0 && typeof _wcStates !== 'undefined') {
    _wcStates.clear();
    weatherPoints.forEach((pt, colIdx) => {
      const state = previousCardStates.get(getSemanticKey(pt));
      if (state) _wcStates.set(colIdx, state);
    });
    mapManager.closeWeatherPopup();
    syncWeatherCardTiledModeState();
  }
  syncCatchmentBasins();
  const container = document.getElementById('weather-table-container');
  if (!container) return;

  if (weatherPoints.length === 0) {
    container.innerHTML = '<div class="weather-empty-state"><p>完成規劃路線後點擊「更新天氣」</p></div>';
    return;
  }

  // Prune savedWeatherCells + savedCatchmentCells: remove entries whose key no
  // longer matches any point in the current panel. Prevents stale data from
  // accumulating in localStorage when waypoints are moved far or deleted. Both
  // stores share the semantic-key namespace, so they prune in one pass.
  {
    const validKeys = new Set(weatherPoints.flatMap(p => [getSemanticKey(p), getLegacySemanticKey(p)]));
    let pruned = false;
    Object.keys(savedWeatherCells).forEach(k => {
      if (!validKeys.has(k)) { delete savedWeatherCells[k]; pruned = true; }
    });
    if (pruned) {
      try { localStorage.setItem(LS_WEATHER_CELLS_KEY, JSON.stringify(savedWeatherCells)); } catch (_) { }
    }
    let prunedCatch = false;
    Object.keys(savedCatchmentCells).forEach(k => {
      if (!validKeys.has(k)) { delete savedCatchmentCells[k]; prunedCatch = true; }
    });
    if (prunedCatch) {
      try { localStorage.setItem(LS_CATCHMENT_CELLS_KEY, JSON.stringify(savedCatchmentCells)); } catch (_) { }
    }
  }

  // Compute per-waypoint gradient colors (matching polyline + elevation chart).
  // Configured (forward) waypoints span the outbound segment teal→red (0→1);
  // return waypoints (not rendered as map markers) use the red→purple→blue return gradient.
  {
    const fwdCums = weatherPoints
      .filter(p => p.isWaypoint && !p.isReturn && typeof p._cum === 'number')
      .map(p => p._cum);
    const outboundMax = fwdCums.length ? Math.max(...fwdCums) : 0;
    const colorById = {};
    const labelById = {};
    weatherPoints.forEach(p => {
      if (!p.isWaypoint || p.isReturn) return;
      const t = outboundMax > 0
        ? Math.max(0, Math.min(1, (p._cum ?? 0) / outboundMax))
        : 0;
      colorById[p.wpIndex] = interpolateRouteColor(t);
      labelById[p.wpIndex] = p.label;
    });
    const newColors = mapManager.waypoints.map((_, i) => colorById[i] || null);
    if (newColors.every(c => c !== null) && newColors.length > 0) {
      waypointGradColors = newColors;
      mapManager.setWaypointColors(waypointGradColors);
    }
    const newLabels = mapManager.waypoints.map((_, i) => labelById[i] || null);
    mapManager.setWaypointLabels(newLabels);
    // Always re-render sidebar so cumulative distances are up-to-date
    updateWaypointList(mapManager.waypoints);
  }

  // Update intermediate markers on the map
  updateIntermediateMarkers();
  mapManager.setWaypointDistances(waypointCumDistM);

  const saved = loadWeatherSettings();
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const nowHour = now.getHours();

  // Proportional column widths aligned with elevation chart X axis
  const positions = computeWeatherPointPositions();
  const visibleIndices = getWeatherTableVisibleIndices();
  const visiblePositions = visibleIndices.map(i => positions[i]);
  const visibleN = visibleIndices.length;
  const voronoi = visiblePositions.map((p, i) => {
    const left = i === 0 ? p : (p - visiblePositions[i - 1]) / 2;
    const right = i === visibleN - 1 ? (1 - p) : (visiblePositions[i + 1] - p) / 2;
    return left + right;
  });
  const panelW = document.getElementById('bottom-panel')?.offsetWidth || window.innerWidth;
  const labelW = weatherTableCollapsed ? 36 : 68;
  const minColW = weatherTableCollapsed ? 30 : 110;
  const dataW = weatherTableCollapsed
    ? visibleN * minColW
    : Math.max(panelW - labelW, visibleN * minColW);
  const colWidths = voronoi.map(v => Math.max(v * dataW, minColW));

  const firstReturnIdx = weatherPoints.findIndex(pt => pt.isReturn);
  const html = buildWeatherTableHtml({
    labelW,
    colWidths,
    visibleIndices,
    firstReturnIdx,
    saved,
    todayStr,
    nowHour,
  });
  container.innerHTML = html;

  // Re-bind controls directly to ensure responsiveness regardless of delegation status
  container.querySelectorAll('[data-action]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); // prevent header/column highlight click from triggering
      const action = btn.dataset.action;
      switch (action) {
        case 'toggle-weather-table': toggleWeatherTableCollapsed(); break;
        case 'fetch': fetchAllWeatherData({ force: true }); break;
        case 'day-minus': shiftAllDates(-1, 0); break;
        case 'day-plus': shiftAllDates(+1, 0); break;
        case 'day-now': shiftToNow('day'); break;
        case 'hour-minus': shiftAllDates(0, -1); break;
        case 'hour-plus': shiftAllDates(0, +1); break;
        case 'hour-now': shiftToNow('hour'); break;
      }
    });
  });

  // Snapshot each column's time before the user changes it (for delta-shift in speed mode)
  // Use Row 2 (date headers) as the authoritative reference for "heads" indexing
  const heads = Array.from(container.querySelectorAll('.wt-th-date'));
  const snapshot = (th) => () => { th.dataset.prevMs = String(colToMs(th)); };
  heads.forEach(th => {
    const di = th.querySelector('.wt-date-input');
    const hs = container.querySelector(`.wt-th-time[data-idx="${th.dataset.idx}"] .wt-time-select`);
    di?.addEventListener('focus', snapshot(th));
    hs?.addEventListener('mousedown', snapshot(th));
    hs?.addEventListener('focus', snapshot(th));
  });

  // On change: speed mode → delta-shift subsequent columns; otherwise → cascade interval
  // times from col-0; all modes → enforce waypoint ordering → save
  container.querySelectorAll('.wt-date-input, .wt-time-select').forEach(el =>
    el.addEventListener('change', (e) => {
      const th = e.target.closest('th');
      if (th) handleWeatherTimeChange(parseInt(th.dataset.idx), th);
      refreshWeatherDateDisplays(container);
    })
  );

  container.querySelectorAll('.wt-adj-day-minus').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const th = e.target.closest('th');
      if (th) shiftWaypointTime(parseInt(th.dataset.idx), -86400000);
    });
  });

  container.querySelectorAll('.wt-adj-day-plus').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const th = e.target.closest('th');
      if (th) shiftWaypointTime(parseInt(th.dataset.idx), 86400000);
    });
  });

  container.querySelectorAll('.wt-adj-hour-minus').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const th = e.target.closest('th');
      if (th) shiftWaypointTime(parseInt(th.dataset.idx), -3600000);
    });
  });

  container.querySelectorAll('.wt-adj-hour-plus').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const th = e.target.closest('th');
      if (th) shiftWaypointTime(parseInt(th.dataset.idx), 3600000);
    });
  });

  // Initial cascade + enforce on first render
  if (speedIntervalMode) syncPaceWeatherTimes();
  else syncIntervalTimes();
  updateDateConstraints();
  updateWeatherTimeAdjustButtons();
  refreshWindyLinks();

  // Restore previously fetched weather data — read actual date/hour from DOM
  // (after cascade/enforce so keys match what was stored during the original fetch)
  weatherPoints.forEach((pt, colIdx) => {
    const dateStr = container.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`)?.value;
    const hour = parseInt(container.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`)?.value ?? '0');
    if (!dateStr) return;
    const cacheHit = getWeatherCacheHit(pt, dateStr, hour);
    const cached = cacheHit?.data || null;
    if (cached && hasWeatherDataDetailInfo(cached, pt)) {
      rememberWeatherCacheHitForPoint(cacheHit, pt, dateStr, hour);
      const cells = markWeatherCellsLoaded({ _icon: cached.weatherIcon, _weatherCode: cached.weatherCode }, dateStr, hour);
      WEATHER_ROWS.forEach(row => {
        const val = getCellValue(cached, row.key, pt);
        cells[row.key] = val;
        const cell = container.querySelector(`[data-col="${colIdx}"][data-key="${row.key}"]`);
        updateWeatherTableCell(cell, row.key, val);
      });
      saveWeatherCells(getSemanticKey(pt), cells);
      if (pt.isWaypoint && !pt.isReturn && pt.wpIndex !== undefined && cached.weatherIcon) {
        mapManager.setWaypointWeather(pt.wpIndex, cached.weatherIcon);
      }
    } else {
      // Fallback: restore display values saved from a previous fetch
      const saved = getSavedWeatherCells(pt);
      if (saved) {
        applySavedWeatherCellsToColumn(pt, colIdx, saved);
      }
    }
  });

  // Click on column header (but not date/time inputs/label) or any data cell → highlight
  // Double-click on column label → edit name
  container.querySelectorAll('.wt-col-head').forEach(th => {
    th.style.cursor = 'pointer';
    const colIdx = parseInt(th.dataset.idx);
    const pt = weatherPoints[colIdx];
    th.addEventListener('click', (e) => {
      // Requirement: Don't highlight when clicking inputs/selects (opening dropdowns)
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.target.closest('.clickable-coords')) return;
      // Requirement 3: Toggle on single click
      highlightPoint(colIdx, true);
    });
    const labelEl = th.querySelector('.wt-col-label');
    if (labelEl) {
      labelEl.style.cursor = 'pointer';
      if (pt.isWaypoint) {
        labelEl.title = '單擊高亮 · 雙擊編輯名稱';
        labelEl.addEventListener('dblclick', (e) => { e.stopPropagation(); startLabelEdit(labelEl, pt); });
        if (weatherTableCollapsed) labelEl.title = pt.label || getWeatherPointShortLabel(pt, colIdx);
      } else {
        labelEl.title = '單擊高亮';
      }
    }
  });
  container.querySelectorAll('.wt-data-cell').forEach(td => {
    td.style.cursor = 'pointer';
    td.addEventListener('click', (e) => {
      // Requirement: Don't highlight when clicking inputs (though cells usually don't have them, for safety)
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.target.closest('.clickable-coords')) return;
      // Requirement 3: Toggle on single click
      highlightPoint(parseInt(td.dataset.col), true);
    });
  });

  // --- Long-press drag on primary-waypoint label cells: reorder or remove ---
  // Mirror the side-panel waypoint-list flow (main.js line ~1665) but on the
  // weather-table label row. The trash zone uses the 'table' variant so it
  // appears at the elevation-chart area, anchored to the bottom-panel divider.
  bindWeatherTableColumnDrag(container);
  bindWeatherTableNamePeek(container);

  // Weather table icon click -> Expand card
  container.querySelectorAll('.wt-weather-icon-trigger').forEach(span => {
    span.style.cursor = 'pointer';
    span.addEventListener('click', (e) => {
      e.stopPropagation();
      const td = span.closest('td');
      if (td) {
        const colIdx = parseInt(td.dataset.col);
        if (!isNaN(colIdx)) handleWeatherIconInteraction(colIdx);
      }
    });
  });

  // Sync elevation chart markers with weather columns
  updateElevationMarkers();

  if (window._pendingGpxDates) {
    const labelToKey = {};
    WEATHER_ROWS.forEach(r => labelToKey[r.label] = r.key);

    window._pendingGpxDates.forEach((importedData, wpIdx) => {
      // Find the corresponding point in weatherPoints. 
      // For waypoints, we match by wpIndex. 
      // For non-waypoints (if somehow present in pending), we skip or handle as needed.
      const colIdx = weatherPoints.findIndex(p => p.isWaypoint && !p.isReturn && p.wpIndex === wpIdx);
      if (colIdx < 0) return;

      const pt = weatherPoints[colIdx];

      if (importedData.date) {
        const di = container.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`);
        if (di) di.value = importedData.date;
      }
      if (importedData.time) {
        const h = parseInt(importedData.time.split(':')[0]);
        if (!isNaN(h)) {
          const hs = container.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`);
          if (hs) hs.value = String(h);
        }
      }

      if (importedData.weather) {
        const cells = {};
        for (const [k, v] of Object.entries(importedData.weather)) {
          const val = (typeof v === 'object') ? v.value : v;
          const key = labelToKey[k] || k;
          cells[key] = key === 'weather' ? translateWeatherText(val) : val;
          const cell = container.querySelector(`[data-col="${colIdx}"][data-key="${key}"]`);
          if (cell) updateWeatherTableCell(cell, key, cells[key]);
        }
        // The weather cell is formatted "<emoji> <desc>" — extract the emoji so
        // downstream consumers (map marker, elevation chart) can render the icon
        // without needing a live weather fetch.
        if (cells.weather && cells.weather !== '—') {
          cells._icon = cells.weather.split(' ')[0];
          if (pt.isWaypoint && !pt.isReturn && pt.wpIndex !== undefined && cells._icon) {
            mapManager.setWaypointWeather(pt.wpIndex, cells._icon);
          }
        }
        if (Object.keys(cells).length > 0) {
          const scheduleDate = importedData.date || container.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`)?.value || null;
          const scheduleHour = importedData.time
            ? parseInt(importedData.time.split(':')[0])
            : parseInt(container.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`)?.value ?? '0');
          const cellsToSave = hasSavedWeatherDetailInfo(cells)
            ? markWeatherCellsLoaded(cells, scheduleDate, scheduleHour)
            : cells;
          saveWeatherCells(getSemanticKey(pt), cellsToSave);
        }
      }
    });

    window._pendingGpxDates = null;
    refreshWindyLinks();
  }

  // Always persist the rendered state so page reload restores it correctly
  // (covers the case where user never manually changes any date/time input)
  saveWeatherSettings();
  refreshOpenWeatherCards();
  if (isRouteWeatherBusy()) updateRouteWeatherBusyOverlay();

  // weatherPoints is now initialised; the bottom-panel side-effects are safe.
  // Keep the detailed-catchment table in step with the rebuilt columns (cache-only
  // repaint — new columns show cached values or '…', backfilled by 取得集水區).
  const wasBottomPanelReady = bottomPanelReady;
  bottomPanelReady = true;
  if (getBottomPanelView() === 'catchment') {
    renderCatchmentPanel();
    // On the FIRST render the syncCatchmentBasins() above ran while
    // bottomPanelReady was still false, so the panel's columns were skipped;
    // redo it now that they count. Later renders already reconciled correctly,
    // and repeating it there would restart every in-flight delineation.
    if (!wasBottomPanelReady) syncCatchmentBasins();
  }
}

/**
 * Long-press drag on the weather-table label-row column heads of primary
 * waypoints. Drop on another primary column → reorder; drop on the trash
 * zone (rendered above the elevation chart, clamped to the bottom-panel
 * divider) → remove that waypoint. Mirrors the side-panel waypoint-list
 * flow in updateWaypointList().
 */
function bindWeatherTableColumnDrag(container) {
  const LP_MS = 500;
  const MOVE_TOL_SQ = 64;

  let lpTimer = null;
  let dragOriginTh = null;   // <th> the drag started on (for click suppression)
  let dragWpIdx = -1;        // mapManager.waypoints index being dragged
  let ghost = null;
  let targetTh = null;
  let targetAfter = false;
  let dragCancelledByMultiTouch = false;

  const updateGhost = (x, y) => {
    if (!ghost) return;
    ghost.style.left = `${x - 20}px`;
    ghost.style.top = `${y - 20}px`;
  };

  const clearTargetHighlight = () => {
    if (targetTh) {
      targetTh.classList.remove('wt-drop-target', 'wt-drop-target-after');
    }
    targetTh = null;
    targetAfter = false;
  };

  const findDropTarget = (cx) => {
    let bestTh = null;
    let after = false;
    container.querySelectorAll('.wt-header-row-label .wt-col-head').forEach(th => {
      const idx = parseInt(th.dataset.idx);
      const pt = weatherPoints[idx];
      if (!pt) return;
      if (th === dragOriginTh) return;
      const r = th.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right) {
        bestTh = th;
        after = cx > r.left + r.width / 2;
      }
    });
    return { th: bestTh, after };
  };

  const onMove = (e) => {
    if (e.touches && e.touches.length !== 1) {
      dragCancelledByMultiTouch = true;
      if (e.cancelable) e.preventDefault();
      clearTargetHighlight();
      onEnd(e);
      return;
    }
    if (e.cancelable) e.preventDefault();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    updateGhost(cx, cy);

    const dropAction = mapManager.getTrashZoneDropAction(cx, cy);
    const overTrash = dropAction === 'delete';
    const overCancel = dropAction === 'cancel';
    mapManager.updateTrashZoneHover(cx, cy);
    if (ghost) {
      ghost.classList.toggle('drag-to-remove', overTrash);
      ghost.classList.toggle('drag-to-cancel', overCancel);
    }
    if (dropAction) { clearTargetHighlight(); return; }

    const found = findDropTarget(cx);
    if (found.th !== targetTh) {
      clearTargetHighlight();
      if (found.th) found.th.classList.add('wt-drop-target');
    }
    targetTh = found.th;
    targetAfter = found.after;
    if (targetTh) targetTh.classList.toggle('wt-drop-target-after', targetAfter);
  };

  const suppressNextClick = (el) => {
    if (!el) return;
    const handler = (ev) => {
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      ev.preventDefault();
      el.removeEventListener('click', handler, true);
    };
    el.addEventListener('click', handler, true);
    setTimeout(() => el.removeEventListener('click', handler, true), 350);
  };

  const onEnd = (e) => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onEnd);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onEnd);
    document.removeEventListener('touchcancel', onEnd);

    const changedTouch = e.changedTouches?.[0];
    const cx = changedTouch?.clientX ?? e.clientX;
    const cy = changedTouch?.clientY ?? e.clientY;

    const dropAction = mapManager.getTrashZoneDropAction(cx, cy);
    const isCancelDrop = dropAction === 'cancel';
    const overTrash = dropAction === 'delete';
    mapManager.hideTrashZone();

    const _draggedWpIdx = dragWpIdx;
    const _targetTh = targetTh;
    const _targetAfter = targetAfter;
    const _originEl = dragOriginTh;
    const cancelledByMultiTouch = dragCancelledByMultiTouch || e.type === 'touchcancel';
    dragCancelledByMultiTouch = false;

    clearTargetHighlight();
    if (dragOriginTh) dragOriginTh.classList.remove('wt-col-dragging');
    dragOriginTh = null;
    dragWpIdx = -1;
    if (ghost) { ghost.remove(); ghost = null; }

    // Suppress the click that would otherwise toggle the highlight
    suppressNextClick(_originEl);

    if (cancelledByMultiTouch || isCancelDrop) {
      return;
    }

    if (overTrash) {
      platform.vibrate([20, 40, 20]);
      mapManager.removeWaypoint(_draggedWpIdx); // triggers full re-render
      return;
    }

    if (!_targetTh) return; // dropped on nothing → no-op

    const targetColIdx = parseInt(_targetTh.dataset.idx);
    let targetWpIdx = -1;
    let _targetAfterFinal = _targetAfter;

    // Find the nearest outbound waypoint index for the drop position
    for (let i = targetColIdx; i < weatherPoints.length; i++) {
      if (weatherPoints[i].isWaypoint && !weatherPoints[i].isReturn) {
        targetWpIdx = weatherPoints[i].wpIndex;
        if (i > targetColIdx) _targetAfterFinal = false; // Dropped on intermediate before this WP
        break;
      }
    }

    if (targetWpIdx === -1) {
      // Dropped after the last outbound waypoint
      const lastOutbound = weatherPoints.slice().reverse().find(p => p.isWaypoint && !p.isReturn);
      if (lastOutbound) {
        targetWpIdx = lastOutbound.wpIndex;
        _targetAfterFinal = true;
      } else {
        return;
      }
    }

    let insertAt = targetWpIdx;
    if (_draggedWpIdx < targetWpIdx) insertAt -= 1;
    if (_targetAfterFinal) insertAt += 1;
    insertAt = Math.max(0, Math.min(mapManager.waypoints.length - 1, insertAt));

    if (insertAt === _draggedWpIdx) return; // no positional change
    mapManager.moveWaypointTo(_draggedWpIdx, insertAt);
  };

  const startDrag = (el, clientX, clientY) => {
    dragOriginTh = el;
    dragCancelledByMultiTouch = false;
    const colIdx = parseInt(el.dataset.idx || el.dataset.col);
    const pt = weatherPoints[colIdx];
    if (!pt?.isWaypoint || pt.isReturn || pt.wpIndex == null) {
      dragOriginTh = null;
      return;
    }
    dragWpIdx = pt.wpIndex;

    el.classList.add('wt-col-dragging');
    if (weatherTableCollapsed) {
      showAllWaypointNamePeeks(container, el);
    }
    platform.vibrate(40);

    // If it's a data cell, we use the corresponding header label as ghost
    const headerTh = container.querySelector(`.wt-header-row-label .wt-col-head[data-idx="${colIdx}"]`);
    const ghostBase = headerTh || el;
    ghost = ghostBase.cloneNode(true);
    ghost.classList.remove('wt-col-dragging');
    ghost.style.position = 'fixed';
    ghost.style.zIndex = '10010';
    ghost.style.pointerEvents = 'none';
    ghost.style.opacity = '0.85';
    ghost.style.width = `${ghostBase.offsetWidth}px`;
    ghost.style.background = 'var(--bg-tertiary)';
    ghost.style.boxShadow = '0 4px 16px rgba(0,0,0,0.35)';
    ghost.style.borderRadius = '4px';
    document.body.appendChild(ghost);
    updateGhost(clientX, clientY);

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);

    mapManager.showTrashZone('table');
  };

  // Bind long-press detection to each cell in primary-waypoint columns
  container.querySelectorAll('.wt-col-head, .wt-data-cell').forEach(el => {
    const colIdx = parseInt(el.dataset.idx || el.dataset.col);
    const pt = weatherPoints[colIdx];
    if (!pt?.isWaypoint || pt.isReturn) return;

    let startX = 0, startY = 0;
    const triggerLP = (cx, cy) => {
      startX = cx; startY = cy;
      lpTimer = setTimeout(() => {
        lpTimer = null;
        startDrag(el, cx, cy);
      }, LP_MS);
    };
    const cancelLP = () => {
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    };
    const checkMove = (cx, cy) => {
      if (!lpTimer) return;
      const dx = cx - startX, dy = cy - startY;
      if (dx * dx + dy * dy > MOVE_TOL_SQ) cancelLP();
    };

    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'BUTTON') return;
      triggerLP(e.clientX, e.clientY);
      const canDragByMove = el.matches('.wt-header-row-label .wt-col-head');
      const guardMove = (ev) => {
        if (!lpTimer) return;
        const dx = ev.clientX - startX, dy = ev.clientY - startY;
        if (dx * dx + dy * dy <= MOVE_TOL_SQ) return;
        if (canDragByMove) {
          cancelLP();
          startDrag(el, startX, startY);
          onMove(ev);
        } else {
          cancelLP();
        }
      };
      const guardUp = () => {
        cancelLP();
        document.removeEventListener('mousemove', guardMove);
        document.removeEventListener('mouseup', guardUp);
      };
      document.addEventListener('mousemove', guardMove);
      document.addEventListener('mouseup', guardUp);
    });

    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) {
        cancelLP();
        return;
      }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'BUTTON') return;
      const t = e.touches[0];
      triggerLP(t.clientX, t.clientY);
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) {
        cancelLP();
        return;
      }
      const t = e.touches[0];
      checkMove(t.clientX, t.clientY);
    }, { passive: true });
    el.addEventListener('touchend', cancelLP, { passive: true });
    el.addEventListener('touchcancel', cancelLP, { passive: true });
  });
}

function bindWeatherTableNamePeek(container) {
  if (!weatherTableCollapsed) return;
  const targets = container.querySelectorAll('.wt-col-head, .wt-col-label, .wt-data-cell');
  targets.forEach(el => {
    const colIdx = parseInt(el.dataset.idx || el.dataset.col || el.closest('.wt-col-head')?.dataset.idx);
    const pt = weatherPoints[colIdx];
    if (!pt?.isWaypoint || pt.isReturn) return;
    let timer = 0;
    const start = () => {
      clearTimeout(timer);
      timer = setTimeout(() => showAllWaypointNamePeeks(container, el), 650);
    };
    const cancel = () => {
      clearTimeout(timer);
      timer = 0;
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', cancel, { passive: true });
    el.addEventListener('touchend', cancel, { passive: true });
    el.addEventListener('touchcancel', cancel, { passive: true });
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
  });
}

/**
 * Automatically fetch weather for all points.
 * Debounced and checks for existing UI states to avoid conflicting fetches.
 */
let autoFetchTimeout = 0;
let isWeatherFetching = false;
let initialWeatherLoadPending = false;
let activeWeatherFetchRun = null;
let weatherFetchRunSeq = 0;

function waitForWeatherProgressPaint() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function isAbortError(err) {
  return err?.name === 'AbortError'
    || (typeof DOMException !== 'undefined' && err?.code === DOMException.ABORT_ERR);
}

function waitForWeatherFetchDelay(ms, signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve(true);
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve(false);
    }
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

function isWeatherFetchRunCancelled(run) {
  return !run || run.cancelled || run.signal?.aborted || activeWeatherFetchRun !== run;
}

function cancelWeatherFetchForRouteReplan() {
  if (autoFetchTimeout) {
    clearTimeout(autoFetchTimeout);
    autoFetchTimeout = 0;
  }
  if (!activeWeatherFetchRun || activeWeatherFetchRun.cancelled) return;
  activeWeatherFetchRun.cancelled = true;
  activeWeatherFetchRun.controller?.abort();
  unparkLoadRun(activeWeatherFetchRun);   // wake a paused loop so it can unwind
}

// Stable partition putting 主航點 (isWaypoint — user-placed points, incl. return
// legs) before 副航點 (intermediate points), so a long weather/集水區 load fills the
// important named points first and the many intermediates afterwards. Geographic
// order is preserved within each group.
// Load priority for the progress-bar batch loads (weather + 集水區):
//   沒有數據 → 數據不完整 → 已有數據, and 主航點 before 副航點 inside each tier.
// Data need is the PRIMARY key: a column the user is staring at a blank for gets
// filled before one that already reads correctly, and the complete ones cost
// nothing to reach anyway (disk/cache hit, no request). The sort is stable, so
// geographic order survives inside a (tier, kind) bucket.
// `tierOf` is optional — omit it (the retry sweeps, where every item is a known
// failure and therefore equally empty) and the order collapses to 主航點-first.
const DATA_TIER_NONE = 0;       // 沒有數據
const DATA_TIER_PARTIAL = 1;    // 數據不完整
const DATA_TIER_COMPLETE = 2;   // 已有數據
function orderByLoadPriority(items, ptOf, tierOf = null) {
  return items
    .map((it, idx) => ({
      it,
      idx,
      tier: tierOf ? tierOf(it) : DATA_TIER_NONE,
      kind: ptOf(it)?.isWaypoint ? 0 : 1,
    }))
    .sort((a, b) => (a.tier - b.tier) || (a.kind - b.kind) || (a.idx - b.idx))
    .map((entry) => entry.it);
}

// Read from what is actually stored, deliberately independent of `force`: even a
// forced refresh should fill the empty columns before redoing the complete ones.
function weatherDataTier(pt, colIdx, dateStr, hour) {
  const stored = getSavedWeatherCells(pt);
  const wantsDetail = weatherDetailEnabledFor(pt);
  const hasComplete = wantsDetail
    ? (hasCompletedWeatherLoad(stored, dateStr, hour, pt) || hasWeatherTableDetailInfo(colIdx))
    : hasCompletedWeatherLoad(stored, dateStr, hour, pt);
  if (hasComplete) return DATA_TIER_COMPLETE;
  const partial = !!stored && WEATHER_ROWS.some((row) => hasSavedWeatherCellField(stored, row.key));
  return partial ? DATA_TIER_PARTIAL : DATA_TIER_NONE;
}

function autoFetchWeather(options = {}) {
  if (autoFetchTimeout) clearTimeout(autoFetchTimeout);
  const queuedOptions = {
    ...options,
    initialLoad: !!options.initialLoad || initialWeatherLoadPending,
  };
  autoFetchTimeout = setTimeout(() => {
    // Only auto-fetch if we are not already processing a route
    // and if the "Fetch" button is not currently disabled (meaning a fetch is in progress)
    const fetchBtn = document.querySelector('[data-action="fetch"]');
    if (!isProcessing && !isWeatherFetching && !hasActiveLongComputeTask() && fetchBtn && !fetchBtn.disabled) {
      fetchAllWeatherData({
        ...queuedOptions,
        initialLoad: queuedOptions.initialLoad || initialWeatherLoadPending,
      });
    } else if (queuedOptions.initialLoad || initialWeatherLoadPending || hasActiveLongComputeTask()) {
      autoFetchWeather(queuedOptions);
    }
  }, queuedOptions.initialLoad ? 250 : 1000); // Let rendering settle before the API/cache pass.
}

async function fetchAllWeatherData(options = {}) {
  const { force = false, onlyWaypointIndex = null, onlyColIndex = null } = options;
  const isInitialWeatherLoad = !!options.initialLoad || initialWeatherLoadPending;
  if (isWeatherFetching) return;
  if (hasActiveLongComputeTask()) {
    if (isInitialWeatherLoad) autoFetchWeather(options);
    else showLongComputeBusyNotice();
    return;
  }
  if (weatherPoints.length === 0) {
    if (isInitialWeatherLoad) initialWeatherLoadPending = false;
    showNotification('請先建立路線', 'warning');
    return;
  }

  const container = document.getElementById('weather-table-container');
  if (!container) return;

  if (force && onlyWaypointIndex === null && onlyColIndex === null) {
    clearWeatherTempCache();
  } else {
    pruneWeatherCache({ persist: true });
  }

  const targetStates = weatherPoints
    .map((pt, i) => ({ pt, i }))
    .filter(({ pt, i }) => {
      if (onlyWaypointIndex !== null && (!pt.isWaypoint || pt.wpIndex !== onlyWaypointIndex)) return false;
      if (onlyColIndex !== null && i !== onlyColIndex) return false;
      return true;
    })
    .map(({ pt, i }) => {
      const schedule = getWeatherPointSchedule(pt, i);
      const dateStr = schedule?.date || null;
      const hour = schedule?.hour ?? 8;
      const cacheKey = dateStr ? weatherCoordKey(pt.lat, pt.lng, dateStr, hour) : null;
      const cacheHit = dateStr ? getWeatherCacheHit(pt, dateStr, hour) : null;
      const cached = hasWeatherDataDetailInfo(cacheHit?.data, pt) ? cacheHit.data : null;
      const saved = !force ? getSavedWeatherCells(pt) : null;
      const tableLoaded = !force && hasWeatherTableDetailInfo(i);
      const savedLoaded = !force && (hasCompletedWeatherLoad(saved, dateStr, hour, pt) || tableLoaded);
      return {
        pt,
        i,
        dateStr,
        hour,
        cacheKey,
        cacheHit,
        cached,
        saved,
        savedLoaded,
        needsFetch: !!dateStr && (force || (!cached && !savedLoaded)),
      };
    });
  if (targetStates.length === 0) {
    if (isInitialWeatherLoad) initialWeatherLoadPending = false;
    return;
  }
  const needsNetworkFetch = targetStates.some(state => state.needsFetch);
  minimizeWeatherCardsForLoading(targetStates);
  if (!needsNetworkFetch) {
    targetStates.forEach(({ pt, i, cached, cacheHit, saved, savedLoaded, dateStr, hour }) => {
      if (cached) {
        const wantsDetail = weatherDetailEnabledFor(pt);
        rememberWeatherCacheHitForPoint(cacheHit, pt, dateStr, hour);
        const cells = markWeatherCellsLoaded({ _icon: cached.weatherIcon, _weatherCode: cached.weatherCode }, dateStr, hour);
        WEATHER_ROWS.forEach(row => {
          if (!wantsDetail && !WEATHER_BASIC_KEYS.includes(row.key) && row.key !== 'weather') {
            cells[row.key] = '—';
          } else {
            const val = getCellValue(cached, row.key, pt);
            cells[row.key] = val;
          }
        });
        saveWeatherCells(getSemanticKey(pt), cells);
        applySavedWeatherCellsToColumn(pt, i, cells);
      } else if (savedLoaded) {
        applySavedWeatherCellsToColumn(pt, i, saved);
      }
    });
    if (isInitialWeatherLoad) initialWeatherLoadPending = false;
    return;
  }

  const totalTargets = Math.max(1, targetStates.length);
  let processedTargets = 0;
  const progressPaintEvery = Math.max(1, Math.ceil(totalTargets / 12));
  const fetchStartedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const minInitialProgressMs = isInitialWeatherLoad ? 700 : 0;
  const controller = new AbortController();
  const fetchRun = {
    id: ++weatherFetchRunSeq,
    controller,
    signal: controller.signal,
    cancelled: false,
    paused: false,
    lockScope: 'edit',
    _resume: null,
  };
  activeWeatherFetchRun = fetchRun;
  isWeatherFetching = true;
  const busyTask = beginRouteWeatherBusyTask({
    title: '正在載入天氣資訊',
    detail: isInitialWeatherLoad
      ? `網頁開啟時載入天氣資訊 0/${totalTargets}`
      : `準備天氣欄位 0/${totalTargets}`,
    progress: 0,
    lockScope: 'edit',
  });
  fetchRun.busyTask = busyTask;
  registerPausableLoad(fetchRun);
  const markWeatherProgress = () => {
    busyTask.set({
      detail: isInitialWeatherLoad
        ? `網頁開啟時載入天氣資訊 ${processedTargets}/${totalTargets}`
        : `載入天氣資訊 ${processedTargets}/${totalTargets}`,
      progress: (processedTargets / totalTargets) * 100,
    });
  };
  const maybePaintWeatherProgress = async () => {
    if (!isInitialWeatherLoad) return;
    if (processedTargets < totalTargets && processedTargets % progressPaintEvery !== 0) return;
    await waitForWeatherProgressPaint();
  };

  saveWeatherSettings();
  const fetchBtn = document.querySelector('[data-action="fetch"]');
  if (fetchBtn) fetchBtn.disabled = true;

  // Network-fetch + apply ONE target's weather. Returns 'ok' | 'fail' | 'cancel'.
  // 'cancel' = the run was aborted (caller breaks). 'fail' = a genuine data failure,
  // left as a retry candidate. weatherService already retries transient 429/timeout/
  // empty responses internally; this outcome drives the post-pass retry sweep so a
  // failed point is never left stuck as an unopenable "?" badge.
  const fetchAndApplyWeatherForState = async (state) => {
    const { pt, i, dateStr, hour, cacheKey } = state;
    WEATHER_ROWS.forEach(row => {
      const cell = container.querySelector(`[data-col="${i}"][data-key="${row.key}"]`);
      if (cell) {
        const valueEl = cell.querySelector('.wt-cell-value');
        if (valueEl) valueEl.textContent = '...';
        else cell.textContent = '...';
        cell.classList.remove('error');
        cell.classList.add('loading');
      }
    });
    try {
      const wantsDetail = weatherDetailEnabledFor(pt);
      const data = await weatherService.getWeatherAtPoint(pt.lat, pt.lng, dateStr, hour, {
        basicOnly: !wantsDetail,
        signal: fetchRun.signal,
      });
      if (isWeatherFetchRunCancelled(fetchRun)) return 'cancel';
      setWeatherCacheData(pt, dateStr, hour, data, { cacheKey });
      const cells = markWeatherCellsLoaded({ _icon: data.weatherIcon, _weatherCode: data.weatherCode }, dateStr, hour);
      WEATHER_ROWS.forEach(row => {
        if (!wantsDetail && !WEATHER_BASIC_KEYS.includes(row.key) && row.key !== 'weather') {
          cells[row.key] = '—';
        } else {
          const val = getCellValue(data, row.key, pt);
          cells[row.key] = val;
        }
        const cell = container.querySelector(`[data-col="${i}"][data-key="${row.key}"]`);
        if (cell) {
          updateWeatherTableCell(cell, row.key, cells[row.key]);
          cell.classList.remove('loading', 'error');
        }
      });
      saveWeatherCells(getSemanticKey(pt), cells);
      // Update only the outbound map badge; return markers carry their own icon.
      if (pt.isWaypoint && !pt.isReturn && pt.wpIndex !== undefined && data.weatherIcon)
        mapManager.setWaypointWeather(pt.wpIndex, data.weatherIcon);
      // Refresh chart/map weather markers when it will not interrupt an active waypoint drag.
      refreshWeatherMarkersAfterWeatherUpdate();
      if (typeof _wcStates !== 'undefined' && _wcStates.has(i)) _renderWeatherCard(i);
      return 'ok';
    } catch (err) {
      if (isWeatherFetchRunCancelled(fetchRun) || isAbortError(err)) return 'cancel';
      console.warn(`Weather fetch failed for ${pt.label}:`, err.message);
      WEATHER_ROWS.forEach(row => {
        const cell = container.querySelector(`[data-col="${i}"][data-key="${row.key}"]`);
        if (cell) {
          const valueEl = cell.querySelector('.wt-cell-value');
          if (valueEl) valueEl.textContent = '—';
          else cell.textContent = '—';
          cell.classList.remove('loading');
          cell.classList.add('error');
        }
      });
      if (typeof _wcStates !== 'undefined' && _wcStates.has(i)) _renderWeatherCard(i);
      return 'fail';
    }
  };

  // 主航點 first, 副航點 after (requirement: load the important named points before
  // the many intermediates). Failures are collected for a single retry sweep.
  const orderedTargets = orderByLoadPriority(targetStates, (s) => s.pt,
    (s) => weatherDataTier(s.pt, s.i, s.dateStr, s.hour));
  const failedStates = [];
  let remainingFailures = 0;

  try {
    for (const state of orderedTargets) {
      if (isWeatherFetchRunCancelled(fetchRun)) break;
      await waitIfLoadPaused(fetchRun);            // park here while 停止 is active
      if (isWeatherFetchRunCancelled(fetchRun)) break;   // cancelled while paused
      let { pt, i, dateStr, hour, cacheKey, cacheHit, saved, savedLoaded } = state;
      if (fetchBtn) {
        const labelSpan = fetchBtn.querySelector('span');
        const label = `${Math.min(processedTargets + 1, totalTargets)}/${totalTargets}`;
        if (labelSpan) labelSpan.textContent = label;
        else fetchBtn.textContent = label;
      }

      if (!dateStr) {
        processedTargets++;
        markWeatherProgress();
        await maybePaintWeatherProgress();
        continue;
      }

      let data = state.cached;

      // If not forced and we have cache, just apply it and skip fetching
      if (!force) {
        if (!data) {
          cacheHit = getWeatherCacheHit(pt, dateStr, hour);
          data = hasWeatherDataDetailInfo(cacheHit?.data, pt) ? cacheHit.data : null;
        }
        if (data) {
          const wantsDetail = weatherDetailEnabledFor(pt);
          rememberWeatherCacheHitForPoint(cacheHit, pt, dateStr, hour);
          const cells = markWeatherCellsLoaded({ _icon: data.weatherIcon, _weatherCode: data.weatherCode }, dateStr, hour);
          WEATHER_ROWS.forEach(row => {
            if (!wantsDetail && !WEATHER_BASIC_KEYS.includes(row.key) && row.key !== 'weather') {
              cells[row.key] = '—';
            } else {
              const val = getCellValue(data, row.key, pt);
              cells[row.key] = val;
            }
            const cell = container.querySelector(`[data-col="${i}"][data-key="${row.key}"]`);
            if (cell) {
              updateWeatherTableCell(cell, row.key, cells[row.key]);
              cell.classList.remove('loading', 'error');
            }
          });
          saveWeatherCells(getSemanticKey(pt), cells);
          if (pt.isWaypoint && !pt.isReturn && pt.wpIndex !== undefined && data.weatherIcon)
            mapManager.setWaypointWeather(pt.wpIndex, data.weatherIcon);

          // Update chart/map weather markers when it will not interrupt an active waypoint drag.
          refreshWeatherMarkersAfterWeatherUpdate();
          if (typeof _wcStates !== 'undefined' && _wcStates.has(i)) _renderWeatherCard(i);
          processedTargets++;
          markWeatherProgress();
          await maybePaintWeatherProgress();
          continue;
        }

        // Also check if UI already restored this point's weather from map pack (savedWeatherCells)
        if (savedLoaded) {
          applySavedWeatherCellsToColumn(pt, i, saved);
          processedTargets++;
          markWeatherProgress();
          await maybePaintWeatherProgress();
          continue;
        }
      }

      const outcome = await fetchAndApplyWeatherForState(state);
      if (outcome === 'cancel') break;
      if (outcome === 'fail') failedStates.push(state);
      processedTargets++;
      markWeatherProgress();
      await maybePaintWeatherProgress();

      if (processedTargets < totalTargets) {
        const shouldContinue = await waitForWeatherFetchDelay(400, fetchRun.signal);
        if (!shouldContinue || isWeatherFetchRunCancelled(fetchRun)) break;
      }
    }

    // Retry sweep: a burst load's TAIL is the most 429/timeout-prone, and the
    // progress bar reaching 100% while those points sit at "?" is exactly the
    // reported bug. By now the rate-limit window has had time to recover — re-attempt
    // the failures once (主航點 first). Whatever still fails is surfaced honestly.
    let stillFailed = failedStates;
    if (!isWeatherFetchRunCancelled(fetchRun) && stillFailed.length) {
      const retryList = orderByLoadPriority(stillFailed, (s) => s.pt);
      stillFailed = [];
      const retryTotal = retryList.length;
      let retryDone = 0;
      for (const state of retryList) {
        if (isWeatherFetchRunCancelled(fetchRun)) { stillFailed.push(state); continue; }
        await waitIfLoadPaused(fetchRun);
        if (isWeatherFetchRunCancelled(fetchRun)) { stillFailed.push(state); continue; }
        busyTask.set({ detail: `重試載入天氣資訊 ${retryDone + 1}/${retryTotal}`, progress: 100 });
        const outcome = await fetchAndApplyWeatherForState(state);
        if (outcome === 'cancel') { stillFailed.push(state); break; }
        if (outcome === 'fail') stillFailed.push(state);
        retryDone++;
        if (retryDone < retryTotal) {
          const shouldContinue = await waitForWeatherFetchDelay(500, fetchRun.signal);
          if (!shouldContinue || isWeatherFetchRunCancelled(fetchRun)) break;
        }
      }
    }
    remainingFailures = stillFailed.length;
  } finally {
    const wasCancelled = isWeatherFetchRunCancelled(fetchRun);
    pausableLoadRuns.delete(fetchRun);
    if (isInitialWeatherLoad && !wasCancelled) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - fetchStartedAt;
      if (elapsed < minInitialProgressMs) {
        await new Promise(r => setTimeout(r, minInitialProgressMs - elapsed));
      }
      initialWeatherLoadPending = false;
    }
    if (activeWeatherFetchRun === fetchRun) {
      activeWeatherFetchRun = null;
      isWeatherFetching = false;
    }
    if (!wasCancelled) {
      busyTask.set({ detail: '完成', progress: 100 });
      if (isInitialWeatherLoad) await waitForWeatherProgressPaint();
    }
    busyTask.end();
    if (fetchBtn) {
      fetchBtn.disabled = false;
      fetchBtn.innerHTML = `<svg class="wt-ctrl-fetch-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z" fill="currentColor"/></svg><span>更新天氣</span>`;
    }
    if (wasCancelled) return;
    // Honest completion: don't claim success while some points are still "?".
    // Those badges stay clickable to retry that single point on demand.
    if (remainingFailures > 0) {
      showNotification(`部分航點天氣載入失敗（${remainingFailures}），點擊該航點可重試`, 'warning', 3200);
    } else {
      showNotification('天氣資訊已更新', 'success', 2000);
    }
  }
}

// =========== Detailed Catchment Table controller (extracted to src/app/catchmentTableController.js) ===========
const catchmentTableController = createCatchmentTableController({
  CATCHMENT_HYDRO_LABELS,
  CATCHMENT_TERRAIN_LABELS,
  get _wcStates() { return _wcStates; },
  DATA_TIER_COMPLETE,
  DATA_TIER_NONE,
  DATA_TIER_PARTIAL,
  get _cardCatchmentLayers() { return _cardCatchmentLayers; },
  get _renderWeatherCard() { return _renderWeatherCard; },
  beginRouteWeatherBusyTask,
  hasActiveLongComputeTask,
  showLongComputeBusyNotice,
  get bottomPanelReady() { return bottomPanelReady; },
  buildFlatCatchmentReadout,
  buildWeatherColgroupHtml,
  buildWeatherCollapseButton,
  buildWeatherColumnClassNames,
  buildWeatherDataColumnClassNames,
  buildWeatherLabelHeaderCellHtml,
  get catchmentBasinWanted() { return catchmentBasinWanted; },
  catchmentDetailEnabledFor,
  get catchmentEnabled() { return catchmentEnabled; },
  catchmentHydroEnabled,
  get catchmentValueHtml() { return catchmentValueHtml; },
  computeWeatherPointPositions,
  get drawCatchmentPolygonForCard() { return drawCatchmentPolygonForCard; },
  fetchAllWeatherData,
  elevationProfile,
  formatArea,
  getBottomPanelView,
  getCatchmentFor,
  getSavedCatchmentCells,
  getSemanticKey,
  getWeatherPointSchedule,
  isAbortError,
  get isCatchmentView() { return isCatchmentView; },
  get isProcessing() { return isProcessing; },
  isSettledCatchmentReadout,
  loadWeatherSettings,
  orderByLoadPriority,
  pausableLoadRuns,
  refreshOpenWeatherCards,
  registerPausableLoad,
  saveCatchmentCells,
  setCatchmentCacheData,
  showNotification,
  get syncCatchmentBasins() { return syncCatchmentBasins; },
  unparkLoadRun,
  waitForWeatherFetchDelay,
  waitIfLoadPaused,
  wcTipAttr,
  get weatherPoints() { return weatherPoints; },
  get weatherTableCollapsed() { return weatherTableCollapsed; },
});
const {
  autoFetchCatchment,
  cancelCatchmentFetchForRouteReplan,
  catchmentColumnNeedsFetch,
  fetchAllCatchmentData,
  fetchCatchmentForUnloadedColumn,
  getCatchmentColumnIndices,
  isPointFlat,
  premarkFlatCatchmentPoints,
  renderCatchmentPanel,
} = catchmentTableController;

let _wcStates = new Map();
let _wcTiledMode = false;
const _wcTiledAutoOpenedCols = new Set();
let cursorCatchmentView = false;            // GPS-cursor card catchment toggle
const _cardCatchmentLayers = new Map();     // key → L.layerGroup drawn on the map
// =========== Weather Card controller (extracted to src/app/weatherCardController.js) ===========
const weatherCardController = createWeatherCardController({
  CATCHMENT_CARD_WEATHER_KEYS,
  CATCHMENT_FLAT_NOTE,
  CATCHMENT_HYDRO_LABELS,
  ROW_KEY_TO_WINDY_LAYER,
  WEATHER_CARD_BOTTOM_ROWS,
  WEATHER_CARD_CORE_MIDDLE_ROWS,
  WEATHER_CARD_EXTRA_MIDDLE_ROWS,
  WEATHER_CARD_MINIMAL_ROWS,
  WEATHER_CARD_TOP_STAT_ROWS,
  _cardCatchmentLayers,
  _closeMappackImportModal,
  _escapeHtml,
  get _wcStates() { return _wcStates; },
  _wcTiledAutoOpenedCols,
  get _wcTiledMode() { return _wcTiledMode; },
  set _wcTiledMode(v) { _wcTiledMode = v; },
  _weatherPointGradColor,
  beginRouteWeatherBusyTask,
  hasActiveLongComputeTask,
  showLongComputeBusyNotice,
  get bottomPanelReady() { return bottomPanelReady; },
  buildFlatCatchmentReadout,
  buildRowWindyIconHtml,
  buildWeatherRoundIconHtml,
  buildWindyUrl,
  cardDetailUnlocked,
  catchmentDetailEnabledFor,
  catchmentDetailUnlocked,
  get catchmentEnabled() { return catchmentEnabled; },
  catchmentHydroEnabled,
  catchmentSevClass,
  closeExportModal,
  get closeMapSearchBar() { return closeMapSearchBar; },
  closeReplaceModal,
  closeTerrainTopLayerOrExit,
  colToMs,
  get cursorCatchmentView() { return cursorCatchmentView; },
  set cursorCatchmentView(v) { cursorCatchmentView = v; },
  exportModal,
  favoritesReplaceModal,
  formatArea,
  getBottomPanelView,
  getCatchmentCacheHit,
  getCatchmentColumnIndices,
  getCatchmentFor,
  getCellValue,
  getCollectiveIndices,
  getSavedCatchmentCells,
  getSavedWeatherCellValue,
  getSavedWeatherCells,
  getSemanticKey,
  getWeatherCacheHit,
  getWeatherPointSchedule,
  getWeatherPointShortLabel,
  getWeatherTableCellDisplayValue,
  handleWeatherTimeChange,
  hasCompletedWeatherLoad,
  hasSavedWeatherCellField,
  hasWeatherDataDetailInfo,
  hasWeatherTableDetailInfo,
  highlightPoint,
  get isMapSearchBarOpen() { return isMapSearchBarOpen; },
  isPointFlat,
  isPointIconVisible,
  isRouteWeatherBusy,
  isSettledCatchmentReadout,
  isWeatherCardInteractionLocked,
  get isWeatherFetching() { return isWeatherFetching; },
  mapManager,
  mappackImportModal,
  measureDot,
  pausableLoadRuns,
  refreshOpenWeatherCards,
  registerPausableLoad,
  rememberWeatherCacheHitForPoint,
  saveCatchmentCells,
  scheduleWeatherCardCenter,
  setCatchmentCacheData,
  setWeatherCacheData,
  shiftWaypointTime,
  showMainWaypointNamePeek,
  showNotification,
  showRouteWeatherBusyNotice,
  showWeatherCardBusyNotice,
  showWeatherNotLoadedNotice,
  sidePanel,
  timeOpts,
  waitIfLoadPaused,
  wcTipAttr,
  weatherCoordKey,
  weatherDetailEnabledFor,
  weatherDetailUnlocked,
  get weatherPoints() { return weatherPoints; },
  weatherService,
});
const {
  _renderWeatherCard,
  _resetCursorCatchment,
  buildCatchmentSkeletonHtml,
  cancelCardCatchmentComputes,
  catchmentBasinWanted,
  catchmentValueHtml,
  clearAllCardCatchments,
  clearCardCatchment,
  closeWeatherCard,
  collapseFromTiledMode,
  cycleWeatherCardMode,
  drawCatchmentPolygonForCard,
  enterWeatherCardTiledMode,
  exitWeatherCardTiledMode,
  fetchWeatherForUnloadedCard,
  getWeatherCardInteractionIndices,
  handleWeatherIconInteraction,
  hasLoadedWeatherCardInfo,
  isCatchmentView,
  loadCardCatchmentViewMemory,
  minimizeWeatherCardsForLoading,
  navigateWeatherCard,
  openCursorWeatherCard,
  setWeatherCardModeForTargets,
  syncCatchmentBasins,
  syncWeatherCardTiledModeState,
} = weatherCardController;

// =========== Elevation Markers ===========

/**
 * Gradient color for a weather-table point, matching the map polyline:
 *   - return-leg points → red→purple→blue across return cum range
 *   - outbound points (when a return exists) → teal→red across outbound max
 *   - no-return modes → legacy (round-trip folds; straight line linear)
 */
function _weatherPointGradColor(pt) {
  if (!pt) return interpolateRouteColor(0);

  const fwdPts = weatherPoints.filter(p => !p.isReturn && typeof p._cum === 'number');
  const outboundMax = fwdPts.length ? Math.max(...fwdPts.map(p => p._cum)) : 0;
  const allPts = weatherPoints.filter(p => typeof p._cum === 'number');
  const totalMax = allPts.length ? Math.max(...allPts.map(p => p._cum)) : 0;

  if (pt.isReturn) {
    const tRet = (totalMax > outboundMax)
      ? Math.max(0, Math.min(1, ((pt._cum ?? outboundMax) - outboundMax) / (totalMax - outboundMax)))
      : 0;
    return interpolateReturnColor(tRet);
  }

  // Outbound or non-split route
  const t = outboundMax > 0
    ? Math.max(0, Math.min(1, (pt._cum ?? 0) / outboundMax))
    : 0;

  if (roundTripMode && !pt.isReturn && !weatherPoints.some(p => p.isReturn)) {
    // Basic round-trip fold fallback (when no explicit return points exist yet)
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

  const pt = weatherPoints[colIdx];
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
 * The vertical safe area is therefore bounded above by the toolbar/container
 * top and below by the bottom-panel divider line.
 */
function _getMapSafeArea() {
  const map = mapManager.map;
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
  // Extra top padding on mobile so the card-header buttons stay clear of
  // the toolbar edge and remain easy to tap.
  const padTop = isMobile ? 20 : 16;
  const padBottom = isMobile ? 8 : 12;

  return {
    rect,
    safeLeft:   padX,
    safeRight:  rect.width - panelOverlap - padX,
    safeTop:    padTop,
    safeBottom: rect.height - bottomOverlap - padBottom,
  };
}

/**
 * Pan the map so the weather card popup is centred in the safe viewport
 * area — vertically the centre is determined by the bottom-panel divider
 * line (i.e. the visible map area), so the card sits midway between the
 * toolbar and the divider, with its top buttons clear of the toolbar edge.
 */
function panMapToCenterFullCard(colIdx) {
  const pt = weatherPoints[colIdx];
  if (!pt) return;
  const map = mapManager.map;

  const cardEl = document.getElementById(`wc-root-${colIdx}`);
  if (_wcTiledMode || cardEl?.closest('.weather-card-tiled-layer')) return;
  const { rect, safeLeft, safeRight, safeTop, safeBottom } = _getMapSafeArea();
  const safeCenterX = (safeLeft + safeRight) / 2;
  const safeCenterY = (safeTop + safeBottom) / 2;

  // Inline map cards inherit different marker anchors for waypoints versus
  // interval points. Measure the rendered card itself so switching between
  // those marker types lands on the same visual centre.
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

  const cardW = cardEl?.offsetWidth || 280;
  const cardH = cardEl?.offsetHeight || 260;
  const popupOffsetY = pt.isWaypoint ? 24 : 12;

  // The popup wrapper sits with its bottom at marker_y - popupOffsetY (the
  // tip is hidden via CSS, so no extra gap is needed). Prefer centering the
  // card between the toolbar and bottom-panel divider, but clamp its top edge
  // into the safe area so the header buttons remain reachable on small phones.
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

/**
 * Pan so the marker lands at the visible centre of the safe area
 * (used when no full card needs vertical room). On mobile this keeps
 * the marker above the bottom-panel divider rather than hidden behind it.
 */
function panMapToVisibleCenter(latlng) {
  const map = mapManager.map;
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
 * All columns that share the same coordinate are highlighted together.
 */
function highlightPoint(colIdx, toggle = false, options = {}) {
  if (toggle && typeof toggle === 'object') {
    options = toggle;
    toggle = !!options.toggle;
  }
  if (colIdx < 0 || colIdx >= weatherPoints.length) return;
  const pt = weatherPoints[colIdx];

  // If toggle is true and this column is already highlighted, clear everything
  const container = document.getElementById('weather-table-container');
  const isAlreadyHighlighted = container?.querySelector(`.wt-col-highlight[data-idx="${colIdx}"]`) !== null;
  if (toggle && isAlreadyHighlighted) {
    clearAllHighlights();
    return;
  }

  // 1. Weather table — highlight exactly the clicked column
  highlightWeatherColumn(colIdx);
  centerWeatherColumn(colIdx);

  // 2. Elevation chart — crosshair at this column's route position
  const sampledPts = elevationProfile.points;
  const sampledDists = elevationProfile.distances;
  if (sampledPts && sampledPts.length > 1 && currentRouteCoords.length > 1) {
    const fullDist = getRouteMetrics().totalDistM;
    if (fullDist > 0) {
      const frac = Math.max(0, Math.min(1, (pt._cum || 0) / fullDist));
      const idx = Math.round(frac * (sampledPts.length - 1));
      elevationProfile.centerHorizontallyAtIndex(idx);
      elevationProfile.showCrosshairAtIndex(idx);
    }
  }

  // 3. Map — highlight the physical waypoint marker (one per wpIndex per leg)
  if (pt.isWaypoint && pt.wpIndex !== undefined && !pt.isReturn) {
    mapManager.highlightWaypoint(pt.wpIndex);
    mapManager.clearHoverMarker();
  } else if (pt.isWaypoint && pt.isReturn && pt.wpIndex !== undefined) {
    mapManager.highlightReturnWaypoint(pt.wpIndex);
    mapManager.clearHoverMarker();
  } else {
    mapManager.clearWaypointHighlight();
    mapManager.showHoverMarker(pt.lat, pt.lng, _weatherPointGradColor(pt));
  }

  // 4. Side panel — highlight the outgoing waypoint item row
  const items = waypointList.querySelectorAll('.waypoint-item');
  items.forEach(el => el.classList.remove('wp-highlight'));
  if (pt.isWaypoint && pt.wpIndex !== undefined) {
    const item = items[pt.wpIndex];
    if (item) {
      item.classList.add('wp-highlight');
      item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // 5. Weather Card — Highlight the card and bring to front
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
    if (_wcTiledMode && card.closest('#weather-card-tiled-layer')) {
      mapManager.setTiledWeatherCardActive(colIdx);
      if (options.scrollTiledCard !== false) {
        mapManager.scrollTiledWeatherCardIntoView(colIdx, 'smooth');
      }
    }
  }

  // 6. Map Centering: default highlight taps only pan when there is no open
  // card. Card navigation/collapse can opt in so the newly highlighted marker
  // remains visible after the popup size or target changes.
  if (_wcTiledMode) {
    if (waypointCentering && options.centerMap !== false) {
      panMapToVisibleCenter([pt.lat, pt.lng]);
    }
    if (pt.isWaypoint && pt.wpIndex !== undefined) {
      syncToolsToSelectedWaypoint(pt.wpIndex, !!pt.isReturn);
    }
    return;
  }
  const cardMode = _wcStates.get(colIdx);
  if (waypointCentering && cardMode === 'full' && options.centerFullCard !== false) {
    scheduleWeatherCardCenter(colIdx, { settle: true });
    return;
  }
  const shouldCenterMap = options.centerMap === true || (options.centerMap !== false && !cardMode);
  if (waypointCentering && shouldCenterMap) {
    panMapToVisibleCenter([pt.lat, pt.lng]);
  }
  if (pt.isWaypoint && pt.wpIndex !== undefined) {
    syncToolsToSelectedWaypoint(pt.wpIndex, !!pt.isReturn);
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
  mapManager.clearWaypointHighlight();
  mapManager.clearHoverMarker();
  elevationProfile.hideCrosshair();
  updateMapCenterVariables();
}

function updateElevationMarkers() {
  if (weatherPoints.length === 0 || currentRouteCoords.length < 2) {
    elevationProfile.setWaypointMarkers([]);
    return;
  }
  // Only show actual waypoints and km-interval markers; exclude auto-midpoints
  const sampledPts = elevationProfile.points;
  const sampledDists = elevationProfile.distances;

  const fullTotalDist = getRouteMetrics().totalDistM;

  const markers = [];
  weatherPoints.forEach((pt, colIdx) => {
    if (pt.isWaypoint || segmentIntervalKm > 0 || speedIntervalMode) {
      let cumDistM = pt._cum || 0;
      let dataIdx = null;
      if (sampledPts && sampledPts.length > 1 && fullTotalDist > 0) {
        // Map pt._cum fraction → sampled index (handles round-trip correctly since
        // fraction is monotonic and sampled indices match route order)
        const fraction = Math.max(0, Math.min(1, cumDistM / fullTotalDist));
        dataIdx = Math.round(fraction * (sampledPts.length - 1));
        cumDistM = sampledDists[dataIdx] || 0;
      }

      // Try to find weather icon for this point
      const schedule = getWeatherPointSchedule(pt, colIdx);
      const cached = schedule ? getWeatherCacheData(pt, schedule.date, schedule.hour) : null;
      let weatherIcon = cached?.weatherIcon || getSavedWeatherCells(pt)?.weather?.split(' ')[0] || null;

      // Filter weather icons based on visibility settings
      if (pt.isWaypoint && !showWpIcon) weatherIcon = null;
      if (!pt.isWaypoint && !showImIcon) weatherIcon = null;

      markers.push({ cumDistM, dataIdx, label: pt.label, colIdx, isWaypoint: pt.isWaypoint, weatherIcon });
    }
  });
  elevationProfile.setWaypointMarkers(markers);
}

function refreshLanguageSensitiveUi() {
  renderWeatherPanel();
  if (allAlternatives.length > 0) {
    renderAlternatives(allAlternatives, selectedAltIndex);
  }
  updateWaypointList(mapManager.waypoints);
  updateTimeStat();
  syncPaceCalibrationUI();
  updateFlatPlaceholder();
  updateThemeIcons();
  updateHandednessUI(false);
  renderFavoritesList();
  refreshOpenWeatherCards();
  refreshKeywordSearchResults?.();
  refreshStarToolLanguage();
  syncTvLanguageSelect();
  syncBrowseLockUi();
  syncGpsFollowUi();
  updateMapOfflineBadge();
  applyTranslations();
}

// =========== Init ===========

async function init() {
  initI18n({
    onLanguageChange: refreshLanguageSensitiveUi,
  });

  // Global listener for clickable coordinates
  document.addEventListener('click', (e) => {
    const el = e.target.closest('.clickable-coords');
    if (!el) return;
    const text = el.dataset.coords || el.innerText;
    if (!text) return;
    e.stopPropagation();
    copyToClipboard(text, (ok) => showNotification(ok ? `已複製座標 ${text}` : '複製失敗', ok ? 'success' : 'error', 1500));
  });

  isInitialLoad = true;
  await offlineManager.register();
  initWeatherControls();
  initWaypointSettings();

  // Restore route mode
  const savedMode = localStorage.getItem(LS_ROUTE_MODE_KEY) || 'hiking';
  if (savedMode) {
    routeEngine.setMode(savedMode);
    const modeRadio = document.querySelector(`input[name="route-mode"][value="${savedMode}"]`);
    if (modeRadio) modeRadio.checked = true;
  }

  // Restore map tile layer
  const savedLayer = getPersistedMapLayer();
  if (savedLayer) {
    mapManager.switchLayer(savedLayer);
    layerBtns.forEach((b) => b.classList.toggle('active', b.dataset.layer === savedLayer));
  }
  syncBrowseLockUi();
  syncGpsFollowUi();
  updateMapOfflineBadge();

  // Restore map view (center + zoom) — will be overridden by fitToRoute if waypoints exist
  const savedView = (() => {
    try { return JSON.parse(localStorage.getItem(LS_MAP_VIEW_KEY) || 'null'); }
    catch { return null; }
  })();
  if (savedView) mapManager.map.setView([savedView.lat, savedView.lng], savedView.zoom);

  // Persist map view on every move
  mapManager.map.on('moveend', () => {
    const c = mapManager.map.getCenter();
    localStorage.setItem(LS_MAP_VIEW_KEY, JSON.stringify({ lat: c.lat, lng: c.lng, zoom: mapManager.map.getZoom() }));
  });

  // Restore + wire nav-mode radio group (單程 / 來回 / O繞)
  {
    const navModeEls = document.querySelectorAll('input[name="nav-mode"]');
    const initNavMode = roundTripMode ? 'roundtrip' : oLoopMode ? 'oloop' : 'single';
    const initRadioEl = document.getElementById(`nav-mode-${initNavMode}`);
    if (initRadioEl) initRadioEl.checked = true;
    navModeEls.forEach(radio => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        runOrDeferBusySetting('nav-mode', () => {
          roundTripMode = radio.value === 'roundtrip';
          oLoopMode = radio.value === 'oloop';
          bumpRouteVersion();
          localStorage.setItem(LS_ROUNDTRIP_KEY, roundTripMode ? '1' : '0');
          localStorage.setItem(LS_OLOOP_KEY, oLoopMode ? '1' : '0');
          if (mapManager.waypoints.length >= 2) onWaypointsChanged(mapManager.waypoints);
          else historyRecord();
        });
      });
    });
  }

  // --- Unified interval mode (off / distance / pace) + activity wiring ---
  {
    const intervalModeEls = document.querySelectorAll('input[name="interval-mode"]');
    const segmentInputEl = document.getElementById('segment-interval-input');
    const speedActivityEl = document.getElementById('speed-activity-select');
    const activityRow = document.getElementById('pace-header-actions');
    const pacePanel = document.getElementById('pace-params-panel');

    // Derive initial mode from saved state
    const initMode = speedIntervalMode ? 'pace' : (segmentIntervalKm > 0 ? 'distance' : 'off');
    const initRadio = document.getElementById(`interval-mode-${initMode}`);
    if (initRadio) initRadio.checked = true;
    if (segmentInputEl) {
      segmentInputEl.value = String(segmentIntervalKm || 5);
      segmentInputEl.disabled = initMode !== 'distance';
    }
    if (speedActivityEl) speedActivityEl.value = speedActivity;

    const anyActive = initMode !== 'off';
    if (activityRow) activityRow.style.display = anyActive ? '' : 'none';
    if (pacePanel) pacePanel.style.display = anyActive ? '' : 'none';
    if (statTimeCard) statTimeCard.style.display = shouldShowTimeStat() ? '' : 'none';
    syncPaceActivityApplicabilityUi();
    syncIntermediateEnabledUI();

    const applyIntervalMode = () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('interval-mode', applyIntervalMode);
        return;
      }
      const mode = Array.from(intervalModeEls).find(r => r.checked)?.value || 'off';
      const newActivity = speedActivityEl?.value || 'hiking';

      // Update mode state
      speedIntervalMode = mode === 'pace';
      const activityChanged = applySpeedActivity(newActivity);

      if (mode === 'distance') {
        const v = Math.min(100, Math.max(1, parseInt(segmentInputEl?.value) || 5));
        if (segmentInputEl) segmentInputEl.value = String(v);
        segmentIntervalKm = v;
      } else {
        segmentIntervalKm = 0;
      }
      if (!activityChanged) bumpPaceVersion();

      if (segmentInputEl) segmentInputEl.disabled = mode !== 'distance';

      const active = mode !== 'off';
      if (activityRow) activityRow.style.display = active ? '' : 'none';
      if (pacePanel) pacePanel.style.display = active ? '' : 'none';
      if (statTimeCard) statTimeCard.style.display = active ? '' : 'none';
      syncPaceActivityApplicabilityUi();
      syncIntermediateEnabledUI();

      updateFlatPlaceholder();

      localStorage.setItem(LS_SEGMENT_KEY, String(segmentIntervalKm));
      localStorage.setItem(LS_SPEED_MODE_KEY, speedIntervalMode ? '1' : '0');
      localStorage.setItem(LS_SPEED_ACTIVITY_KEY, speedActivity);

      updateTimeStat();
      updateIntermediateMarkers();
      renderWeatherPanel();
    };

    intervalModeEls.forEach(r => r.addEventListener('change', applyIntervalMode));
    if (speedActivityEl) speedActivityEl.addEventListener('change', applyIntervalMode);
    if (segmentInputEl) segmentInputEl.addEventListener('change', applyIntervalMode);
  }

  // Use the top-level updateFlatPlaceholder
  updateFlatPlaceholder();

  // Restore saved paceParams to UI inputs
  const paceUnitSelectRestored = paceUnitSelect;
  if (paceUnitSelectRestored) paceUnitSelectRestored.value = paceUnit;
    const routeSpeedOffsetInput = document.getElementById('route-speed-limit-offset-input');
    const paceSpeedOffsetInput = document.getElementById('pace-speed-limit-offset-input');
    [routeSpeedOffsetInput, paceSpeedOffsetInput].forEach((el) => {
      if (el) {
        el.addEventListener('change', (e) => onSpeedLimitOffsetChange(e.target.value));
        el.addEventListener('input', (e) => {
          // Sync other input simultaneously
          const other = el === routeSpeedOffsetInput ? paceSpeedOffsetInput : routeSpeedOffsetInput;
          if (other) other.value = el.value;
        });
      }
    });
    syncRouteSpeedLimitOffsetUI();


  // Restore flat pace in the current unit
  if (paceFlatInput) {
    const storedKmh = paceParams.flatPaceKmH;
    paceFlatInput.value = storedKmh != null ? String(kmhToDisplay(storedKmh)) : '';
  }
  if (paceBodyWeight) paceBodyWeight.value = paceParams.bodyWeightKg ?? 70;
  if (pacePackWeight) pacePackWeight.value = paceParams.packWeightKg ?? 0;
  if (paceFatigueLevelEl) paceFatigueLevelEl.value = paceParams.fatigueLevel ?? 'general';
  if (paceRestEvery) paceRestEvery.value = paceParams.restEveryH ?? 1.0;
  if (paceRestMinutes) paceRestMinutes.value = paceParams.restMinutes ?? 10;

  // Show/hide pace-rest-row: hide only when fatigue is fully disabled
  const applyFatigueToggle = () => {
    syncPaceActivityApplicabilityUi();
  };
  applyFatigueToggle();

  // Show/hide panel based on current speed mode state
  if (paceParamsPanel) paceParamsPanel.style.display = (speedIntervalMode || segmentIntervalKm > 0) ? '' : 'none';
  syncPaceActivityApplicabilityUi();

  // Read all pace inputs → paceParams (always in km/h internally) → save → recalc
  const onPaceParamChange = () => {
    if (isRouteWeatherBusy()) {
      runOrDeferBusySetting('pace-params', onPaceParamChange);
      return;
    }
    const rawDisplay = parseFloat(paceFlatInput?.value);
    const flatKmh = (!isNaN(rawDisplay) && paceFlatInput?.value !== '')
      ? displayToKmh(rawDisplay)
      : null;
    paceParams = {
      ...paceParams,
      flatPaceKmH: flatKmh,
      bodyWeightKg: parseFloat(paceBodyWeight?.value) || 70,
      packWeightKg: parseFloat(pacePackWeight?.value) || 0,
      fatigueLevel: paceFatigueLevelEl?.value || 'general',
      restEveryH: parseFloat(paceRestEvery?.value) || 1.0,
      restMinutes: parseFloat(paceRestMinutes?.value) || 10,
    };
    syncCalibrationIntoPaceParams();
    localStorage.setItem(LS_PACE_PARAMS_KEY, JSON.stringify(paceParams));
    bumpPaceVersion();
    updateFlatPlaceholder();
    applyFatigueToggle();
    updateTimeStat();
    updateIntermediateMarkers();
    renderWeatherPanel();
  };

  [paceFlatInput, paceBodyWeight, pacePackWeight, paceRestEvery, paceRestMinutes, paceFatigueLevelEl].forEach(el => {
    if (el) el.addEventListener('change', onPaceParamChange);
  });

  // --- Pace unit toggle (km/h ↔ 上河速度) ---
  if (paceUnitSelect) {
    paceUnitSelect.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('pace-unit', () => paceUnitSelect.dispatchEvent(new Event('change')));
        return;
      }
      const prevUnit = paceUnit;
      paceUnit = paceUnitSelect.value;
      localStorage.setItem(LS_PACE_UNIT_KEY, paceUnit);

      // Convert the currently displayed value to the new unit
      const rawDisplay = parseFloat(paceFlatInput?.value);
      if (!isNaN(rawDisplay) && paceFlatInput?.value !== '') {
        const kmh = displayToKmhForUnit(rawDisplay, prevUnit);
        const newDisplay = formatKmhForUnit(kmh);
        if (paceFlatInput) paceFlatInput.value = newDisplay;
      }

      updateFlatPlaceholder();
    });
  }

  // --- Per-segment mode checkbox ---
  const perSegmentEl = document.getElementById('pace-per-segment-enable');
  if (perSegmentEl) {
    perSegmentEl.checked = perSegmentMode;
    perSegmentEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('per-segment', () => perSegmentEl.dispatchEvent(new Event('change')));
        return;
      }
      perSegmentMode = perSegmentEl.checked;
      localStorage.setItem(LS_PER_SEGMENT_KEY, perSegmentMode ? '1' : '0');
      bumpPaceVersion();
      renderWeatherPanel();
    });
  }

  // --- Strict linear time checkbox ---
  const strictLinearEl = document.getElementById('strict-linear-enable');
  if (strictLinearEl) {
    strictLinearEl.checked = strictLinearMode;
    strictLinearEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('strict-linear', () => strictLinearEl.dispatchEvent(new Event('change')));
        return;
      }
      strictLinearMode = strictLinearEl.checked;
      localStorage.setItem(LS_STRICT_LINEAR_KEY, strictLinearMode ? '1' : '0');
      if (strictLinearMode) {
        if (speedIntervalMode) syncPaceWeatherTimes();
        else syncIntervalTimes();
      }
      renderWeatherPanel();
    });
  }

  // --- Import auto-sort (TSP) checkbox ---
  const importAutoSortEl = document.getElementById('import-auto-sort-enable');
  if (importAutoSortEl) {
    importAutoSortEl.checked = importAutoSortMode;
    importAutoSortEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('import-auto-sort-init', () => importAutoSortEl.dispatchEvent(new Event('change')));
        return;
      }
      importAutoSortMode = importAutoSortEl.checked;
      localStorage.setItem(LS_IMPORT_AUTO_SORT_KEY, importAutoSortMode ? '1' : '0');
    });
  }

  // --- Import auto-name checkbox ---
  const importAutoNameEl = document.getElementById('import-auto-name-enable');
  if (importAutoNameEl) {
    importAutoNameEl.checked = importAutoNameMode;
    importAutoNameEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('import-auto-name-init', () => importAutoNameEl.dispatchEvent(new Event('change')));
        return;
      }
      importAutoNameMode = importAutoNameEl.checked;
      localStorage.setItem(LS_IMPORT_AUTO_NAME_KEY, importAutoNameMode ? '1' : '0');
    });
  }

  // --- Personal pace calibration ---
  syncPaceCalibrationUI();
  if (paceCalibrationEnable) {
    paceCalibrationEnable.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('pace-calibration-enable', () => paceCalibrationEnable.dispatchEvent(new Event('change')));
        return;
      }
      paceCalibration.enabled = paceCalibrationEnable.checked;
      savePaceCalibration();
      syncPaceCalibrationUI();
      updateTimeStat();
      updateIntermediateMarkers();
      renderWeatherPanel();
    });
  }
  if (paceCalibrationPick && paceCalibrationFileInput) {
    paceCalibrationPick.addEventListener('click', () => paceCalibrationFileInput.click());
    paceCalibrationFileInput.addEventListener('change', async () => {
      await loadPaceCalibrationFiles(paceCalibrationFileInput.files);
      paceCalibrationFileInput.value = '';
    });
  }
  if (paceCalibrationCompute) {
    paceCalibrationCompute.addEventListener('click', computeAndApplyPaceCalibration);
  }
  if (paceCalibrationClear) {
    paceCalibrationClear.addEventListener('click', () => {
      if (isRouteWeatherBusy()) {
        showRouteWeatherBusyNotice();
        return;
      }
      paceCalibration = { enabled: false, factor: 1, tracks: [] };
      savePaceCalibration();
      syncPaceCalibrationUI();
      updateTimeStat();
      updateIntermediateMarkers();
      renderWeatherPanel();
      showNotification('已清除個人配速校正', 'success');
    });
  }


  // --- Collapsible sections toggle ---
  document.querySelectorAll('.collapsible-header').forEach(header => {
    header.addEventListener('click', () => {
      const section = header.closest('.collapsible');
      const body = section?.querySelector('.collapsible-body');
      if (body) {
        const collapsed = body.classList.toggle('collapsed');
        header.classList.toggle('collapsed', collapsed);
      }
    });
  });

  // --- Lightweight floating map search bar ---
  document.getElementById('btn-map-search')?.addEventListener('click', () => {
    if (isMapSearchBarOpen()) {
      closeMapSearchBar();
    } else {
      openMapSearchBar();
    }
  });

  // --- Weather center quick entries: 取得 (update weather) and 下方面板檢視 ---
  {
    const openWeatherView = () => setBottomPanelView('weather');
    document.getElementById('btn-weather-quick-view')?.addEventListener('click', openWeatherView);
    document.getElementById('btn-weather-quick-fetch')?.addEventListener('click', () => {
      openWeatherView();
      if (mapManager.highlightedWpIndex >= 0) {
        const isReturn = !!mapManager.highlightedIsReturn;
        const colIdx = weatherPoints.findIndex(p => p.isWaypoint && p.wpIndex === mapManager.highlightedWpIndex && !!p.isReturn === isReturn);
        if (colIdx >= 0) {
          fetchAllWeatherData({ onlyColIndex: colIdx, force: true });
          return;
        }
      }
      fetchAllWeatherData({ force: true });
    });
  }

  // --- 集水區 quick entries: same pair as weather, gated by the master switch ---
  {
    const openCatchmentView = () => setBottomPanelView('catchment');
    document.getElementById('btn-catchment-quick-view')?.addEventListener('click', () => {
      if (!catchmentEnabled) return;
      openCatchmentView();
    });
    document.getElementById('btn-catchment-quick-fetch')?.addEventListener('click', () => {
      if (!catchmentEnabled) return;
      openCatchmentView();
      if (mapManager.highlightedWpIndex >= 0) {
        const isReturn = !!mapManager.highlightedIsReturn;
        const colIdx = weatherPoints.findIndex(p => p.isWaypoint && p.wpIndex === mapManager.highlightedWpIndex && !!p.isReturn === isReturn);
        if (colIdx >= 0) {
          fetchAllCatchmentData({ onlyColIndex: colIdx, force: true });
          return;
        }
      }
      fetchAllCatchmentData({ force: true });
    });
    document.getElementById('btn-catchment-clear')?.addEventListener('click', () => {
      if (!catchmentEnabled) return;
      clearCatchmentStoredData();
      showNotification('已清除集水區資料', 'success', 1600);
    });
  }

  // --- Instructions modal (help content lives outside the side panel) ---
  {
    const instructionsModal = document.getElementById('instructions-modal');
    document.getElementById('btn-open-instructions')?.addEventListener('click', () => {
      document.body.classList.add('modal-open');
      instructionsModal?.classList.remove('hidden');
    });
    document.getElementById('btn-instructions-close')?.addEventListener('click', () => {
      document.body.classList.remove('modal-open');
      instructionsModal?.classList.add('hidden');
    });
  }

  // --- Windy settings ---
  const windyLayerEl = document.getElementById('windy-layer-select');
  if (windyLayerEl) {
    windyLayerEl.value = windyLayer;
    windyLayerEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('windy-layer', () => windyLayerEl.dispatchEvent(new Event('change')));
        return;
      }
      windyLayer = windyLayerEl.value;
      localStorage.setItem(LS_WINDY_LAYER_KEY, windyLayer);
      refreshWindyLinks();
    });
  }
  const windyModelEl = document.getElementById('windy-model-select');
  if (windyModelEl) {
    windyModelEl.value = windyModel;
    windyModelEl.addEventListener('change', () => {
      if (isRouteWeatherBusy()) {
        runOrDeferBusySetting('windy-model', () => windyModelEl.dispatchEvent(new Event('change')));
        return;
      }
      windyModel = windyModelEl.value;
      localStorage.setItem(LS_WINDY_MODEL_KEY, windyModel);
      refreshWindyLinks();
    });
  }
  initWeatherCacheSettingsControls();

  updateFlatPlaceholder();

  // Map tools (量測工具 / 繪圖板) — restore before the route so a saved 軌跡量測
  // can replay as soon as the restored route lands (see setCurrentRouteData).
  restoreMapToolsState();

  // Replay a pending .melmap GPX that was stashed just before a state-restore
  // reload. Parse + applyImportedResult will also call saveImportedTrackSession,
  // so subsequent reloads take the normal restore path below.
  const pendingGpx = (() => {
    try { return localStorage.getItem(LS_PENDING_GPX_KEY); } catch { return null; }
  })();
  if (pendingGpx) {
    initialWeatherLoadPending = true;
    try { localStorage.removeItem(LS_PENDING_GPX_KEY); } catch (_) { }
    try {
      const { GpxExporter } = await ensureRouteExporters();
      const result = GpxExporter.parse(pendingGpx);
      await applyImportedResult(result);
    } catch (err) {
      console.error('Pending GPX replay failed:', err);
      initialWeatherLoadPending = false;
    }
  }

  // Restore imported-track session first — if present, it fully reconstructs
  // the track polyline + waypoints + intermediates without triggering routing.
  const savedTrackSession = (() => {
    try { return JSON.parse(localStorage.getItem(LS_IMPORTED_TRACK_KEY) || 'null'); }
    catch { return null; }
  })();
  const trackRestored = pendingGpx ? true : (savedTrackSession ? await restoreImportedTrack(savedTrackSession) : false);
  if (!pendingGpx && trackRestored) {
    initialWeatherLoadPending = true;
    autoFetchWeather({ force: false, initialLoad: true });
  }

  // Otherwise, fall back to normal waypoint-only restore (triggers route recalc).
  const savedWaypoints = trackRestored ? null : (() => {
    try { return JSON.parse(localStorage.getItem(LS_WAYPOINTS_KEY) || 'null'); }
    catch { return null; }
  })();
  if (savedWaypoints && savedWaypoints.length > 0) {
    initialWeatherLoadPending = true;
    skipAutoGeocode = true;
    // If a previously computed route still matches these waypoints, arm the
    // page-return shortcut so onWaypointsChanged redraws it instead of re-planning
    // (no routing/elevation network round-trips on return).
    pendingRouteRestore = loadMatchingRouteResult(savedWaypoints);
    const savedWaypointIds = getPersistedWaypointIds();
    mapManager.setWaypointsFromImport(savedWaypoints, savedWaypointIds.map(waypointId => ({ waypointId })));
    ensureWaypointIds(savedWaypointIds);
    skipAutoGeocode = false;
  } else if (!trackRestored && !savedView) {
    // No saved state at all — pan to user's location
    platform.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0,
    })
      .then((pos) => {
        lastGpsLatLng = [pos.coords.latitude, pos.coords.longitude];
        mapManager.map.setView(lastGpsLatLng, 13);
      })
      .catch(() => { });
  }

  await installNativeFileOpenHandlers();

  // Keyword search (Nominatim forward-geocoding + direct lat,lng parser)
  initKeywordSearch();

  // Map action buttons
  document.getElementById('btn-fit-route')?.addEventListener('click', () => {
    detachGpsFollowIfActive();
    mapManager.fitToRoute();
  });
  renderFavoritesList();
  updateRouteLibraryCurrent();

  // Seed undo/redo history with the restored state as the baseline.
  historyInit();
  isInitialLoad = false;

  // Re-open the 3D viewer if it was showing before a reload/app-resume — e.g.
  // the OS discarding a backgrounded webview when the user switches apps and
  // comes back — so the user lands back on the 3D page instead of home. When a
  // restore is pending, hold the initial loading screen up (instead of the
  // usual fixed 800ms) until it settles; otherwise the 2D home would flash on
  // screen — possibly for the whole route/weather wait timeout — before the 3D
  // view finally reopens, which is what actually reads as "coming back to the
  // tab dumped me on the home page".
  if (hasPendingTerrain3DRestore()) {
    const loadingCaption = loadingScreen?.querySelector('p[data-i18n]');
    if (loadingCaption) loadingCaption.textContent = '正在恢復 3D 地形…';
    // try/finally so the boot screen always gets released even if something
    // unexpected throws — restoreTerrain3DIfNeeded already catches its own
    // errors, but a stuck full-screen overlay is bad enough to defend twice.
    try {
      const restored = await restoreTerrain3DIfNeeded();
      if (!restored) showNotification('3D 地形恢復逾時，已返回主畫面', 'warning');
    } catch (err) {
      console.error('3D terrain restore failed:', err);
    } finally {
      loadingScreen.classList.add('hidden');
      setTimeout(() => {
        document.body.classList.remove('app-initial-loading');
        document.body.classList.add('app-loading-ready');
      }, INITIAL_LOADING_FADE_MS);
    }
  } else {
    setTimeout(() => {
      loadingScreen.classList.add('hidden');
      setTimeout(() => {
        document.body.classList.remove('app-initial-loading');
        document.body.classList.add('app-loading-ready');
      }, INITIAL_LOADING_FADE_MS);
    }, 800);
    restoreTerrain3DIfNeeded();
  }
}

// =========== Keyword Search controller (extracted to src/app/keywordSearchController.js) ===========
const keywordSearchController = createKeywordSearchController({
  COUNTRY_SEARCH_LANGUAGES,
  _escapeHtml,
  detachGpsFollowIfActive,
  get importedTrackMode() { return importedTrackMode; },
  set importedTrackMode(v) { importedTrackMode = v; },
  init,
  get lastGpsLatLng() { return lastGpsLatLng; },
  mapManager,
  get refreshKeywordSearchResults() { return refreshKeywordSearchResults; },
  set refreshKeywordSearchResults(v) { refreshKeywordSearchResults = v; },
  saveCustomName,
  showImportedTrackEditNotice,
  showNotification,
});
const {
  closeMapSearchBar,
  initKeywordSearch,
  isMapSearchBarOpen,
  openMapSearchBar,
  resetToDefaults,
} = keywordSearchController;

