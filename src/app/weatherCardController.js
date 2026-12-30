/**
 * Weather card (map popup) and tiled-mode controller.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import L from 'leaflet';
import { computeGeometryRows, computeHydroIndicators, fetchHydroData } from '../modules/catchmentHydro.js';
import { copyToClipboard, formatCoords, formatDistance, formatElevation } from '../modules/utils.js';
import { t } from '../modules/i18n.js';
import { platform } from '../platform/index.js';

export function createWeatherCardController(ctx) {
  // =========== Weather Card (Map Popup) ===========

  // Map of colIdx -> state ('compact' | 'full') for currently open weather cards
  // Whether full weather cards are displayed in the tiled overlay layer.
  // Last-seen card mode fallback; individual route cards also remember their own
  // last closed size by semantic weather-point key.
  let _wcLastMode = 'full';
  let _wcLastModes = new Map();

  function hasOpenFullWeatherCards() {
    for (const mode of ctx._wcStates.values()) {
      if (mode === 'full') return true;
    }
    return false;
  }

  function syncWeatherCardTiledModeState() {
    if (ctx._wcTiledMode && !hasOpenFullWeatherCards()) {
      ctx._wcTiledMode = false;
      ctx._wcTiledAutoOpenedCols.clear();
      ctx.mapManager.setWeatherCardTiledMode(false);
    }
  }

  function getTiledTargetIndices(pivotColIdx) {
    const openFull = Array.from(ctx._wcStates.entries())
      .filter(([, m]) => m === 'full')
      .map(([i]) => i);
    let targets;
    if (openFull.length >= 2) {
      targets = openFull;
    } else {
      const collective = ctx.getCollectiveIndices(pivotColIdx)
        .filter(i => hasLoadedWeatherCardInfo(i) && ctx.cardDetailUnlocked(i));
      if (collective.length >= 2) {
        targets = collective;
      } else {
        targets = ctx.weatherPoints
          .map((_, i) => i)
          .filter(i => ctx.isPointIconVisible(i) && hasLoadedWeatherCardInfo(i) && ctx.cardDetailUnlocked(i));
      }
    }
    const unique = new Set(targets.filter(i => i >= 0 && i < ctx.weatherPoints.length && hasLoadedWeatherCardInfo(i) && ctx.cardDetailUnlocked(i)));
    if (pivotColIdx >= 0 && pivotColIdx < ctx.weatherPoints.length && hasLoadedWeatherCardInfo(pivotColIdx) && ctx.cardDetailUnlocked(pivotColIdx)) {
      unique.add(pivotColIdx);
    }
    return Array.from(unique).sort((a, b) => a - b);
  }

  function resolveTiledFocusIdx(pivotColIdx = -1) {
    if (pivotColIdx >= 0 && ctx._wcStates.get(pivotColIdx) === 'full') {
      return pivotColIdx;
    }
    const highlighted = document.querySelector('#weather-card-tiled-layer .weather-card.is-highlighted');
    const hiIdx = highlighted ? Number(highlighted.dataset.colIdx) : -1;
    if (hiIdx >= 0 && ctx._wcStates.get(hiIdx) === 'full') {
      return hiIdx;
    }
    for (const [idx, mode] of ctx._wcStates.entries()) {
      if (mode === 'full') return idx;
    }
    return -1;
  }

  function enterWeatherCardTiledMode(pivotColIdx, options = {}) {
    let targets;
    if (Array.isArray(options.explicitTargets) && options.explicitTargets.length > 0) {
      const unique = new Set(
        options.explicitTargets.filter(
          i => i >= 0 && i < ctx.weatherPoints.length && hasLoadedWeatherCardInfo(i) && ctx.cardDetailUnlocked(i)
        )
      );
      targets = Array.from(unique).sort((a, b) => a - b);
    } else {
      targets = getTiledTargetIndices(pivotColIdx);
    }
    if (!targets.length) return false;
    ctx._wcTiledAutoOpenedCols.clear();
    targets.forEach((idx) => {
      if (ctx._wcStates.get(idx) !== 'full') ctx._wcTiledAutoOpenedCols.add(idx);
    });
    ctx._wcTiledMode = true;
    ctx.mapManager.setWeatherCardTiledMode(true);
    targets.forEach(idx => ctx._wcStates.set(idx, 'full'));
    targets.forEach(idx => _renderWeatherCard(idx));
    syncTiledToolbar();
    syncCatchmentBasins();
    const focusIdx = targets.includes(pivotColIdx) ? pivotColIdx : targets[0];
    ctx.highlightPoint(focusIdx, false, { centerFullCard: false, centerMap: true, scrollTiledCard: false });
    requestAnimationFrame(() => ctx.mapManager.scrollTiledWeatherCardIntoView(focusIdx, 'auto'));
    return true;
  }

  function exitWeatherCardTiledMode(pivotColIdx = -1) {
    if (!ctx._wcTiledMode) return;
    const focusIdx = resolveTiledFocusIdx(pivotColIdx);
    const autoOpened = new Set(ctx._wcTiledAutoOpenedCols);
    ctx._wcTiledAutoOpenedCols.clear();
    ctx._wcTiledMode = false;
    ctx.mapManager.setWeatherCardTiledMode(false);
    if (isMobileWeatherCardCenterMode() && focusIdx >= 0) {
      Array.from(ctx._wcStates.keys()).forEach((idx) => {
        if (idx !== focusIdx && ctx._wcStates.get(idx) === 'full') {
          closeWeatherCard(idx, { rememberMode: false });
        }
      });
    } else {
      autoOpened.forEach((idx) => {
        if (idx !== focusIdx && ctx._wcStates.get(idx) === 'full') {
          closeWeatherCard(idx, { rememberMode: false });
        }
      });
    }
    ctx._wcStates.forEach((_, idx) => _renderWeatherCard(idx));
    syncCatchmentBasins();
    if (focusIdx >= 0 && ctx._wcStates.has(focusIdx)) {
      ctx.highlightPoint(focusIdx, false, { centerFullCard: true });
    }
  }

  function collapseFromTiledMode(pivotColIdx = -1, options = {}) {
    if (!ctx._wcTiledMode) return;
    const focusIdx = resolveTiledFocusIdx(pivotColIdx);
    const openFull = Array.from(ctx._wcStates.entries())
      .filter(([, m]) => m === 'full')
      .map(([i]) => i);
    const autoOpened = new Set(ctx._wcTiledAutoOpenedCols);
    let compactTargets;
    if (Array.isArray(options.explicitTargets) && options.explicitTargets.length > 0) {
      compactTargets = options.explicitTargets.filter(
        i => i >= 0 && i < ctx.weatherPoints.length && hasLoadedWeatherCardInfo(i)
      );
    } else if (isMobileWeatherCardCenterMode()) {
      compactTargets = focusIdx >= 0 ? [focusIdx] : [];
    } else {
      const nonAuto = openFull.filter(i => !autoOpened.has(i));
      compactTargets = nonAuto.length > 0 ? nonAuto : (focusIdx >= 0 ? [focusIdx] : []);
    }
    ctx._wcTiledMode = false;
    ctx._wcTiledAutoOpenedCols.clear();
    ctx.mapManager.setWeatherCardTiledMode(false);
    const compactSet = new Set(compactTargets);
    openFull.forEach((idx) => {
      if (!compactSet.has(idx)) closeWeatherCard(idx, { rememberMode: false });
    });
    compactTargets.forEach((idx) => {
      setWeatherCardMode(idx, 'compact');
      rememberWeatherCardMode(idx, 'compact');
    });
    if (focusIdx >= 0 && compactSet.has(focusIdx)) {
      ctx.highlightPoint(focusIdx, false, { centerMap: true });
    }
  }

  function toggleWeatherCardTiledMode(colIdx) {
    if (ctx._wcTiledMode) exitWeatherCardTiledMode(colIdx);
    else enterWeatherCardTiledMode(colIdx);
  }

  function getCurrentWeatherCardCycleState(colIdx) {
    const mode = ctx._wcStates.get(colIdx) || 'compact';
    return (mode === 'full' && ctx._wcTiledMode) ? 'tiled' : mode;
  }

  function cycleWeatherCardMode(colIdx) {
    const curState = getCurrentWeatherCardCycleState(colIdx);
    if (curState === 'compact') {
      if (blockLockedCardExpand(colIdx, 'compact')) return;
      const targets = getWeatherCardInteractionIndices(colIdx, 'compact');
      setWeatherCardModeForTargets(targets, 'full', colIdx);
      ctx.highlightPoint(colIdx, false, { centerMap: false });
    } else if (curState === 'full') {
      if (!enterWeatherCardTiledMode(colIdx)) {
        const targets = getWeatherCardInteractionIndices(colIdx, 'full');
        setWeatherCardModeForTargets(targets, 'compact', colIdx);
        ctx.highlightPoint(colIdx, false, { centerMap: true });
      }
    } else {
      collapseFromTiledMode(colIdx);
    }
  }

  function isMobileWeatherCardCenterMode() {
    return window.matchMedia('(max-width: 768px), (max-height: 500px) and (orientation: landscape)').matches;
  }

  function getWeatherCardModeMemoryKey(colIdx) {
    const pt = ctx.weatherPoints[colIdx];
    return pt ? ctx.getSemanticKey(pt) : `idx:${colIdx}`;
  }

  function rememberWeatherCardMode(colIdx, mode) {
    if (mode !== 'compact' && mode !== 'full' && mode !== 'tiled') return;
    _wcLastMode = mode;
    _wcLastModes.set(getWeatherCardModeMemoryKey(colIdx), mode);
  }

  function getWeatherCardPreferredMode(colIdx) {
    return _wcLastModes.get(getWeatherCardModeMemoryKey(colIdx)) || _wcLastMode;
  }

  function getWeatherCardInteractionIndices(colIdx, mode = ctx._wcStates.get(colIdx) || getWeatherCardPreferredMode(colIdx)) {
    if (isMobileWeatherCardCenterMode() && mode === 'full') return [colIdx];
    return ctx.getCollectiveIndices(colIdx);
  }

  function closeOtherOpenWeatherCardsOnMobile(colIdx, mode = 'full') {
    if (ctx._wcTiledMode || !isMobileWeatherCardCenterMode() || mode !== 'full') return;
    Array.from(ctx._wcStates.keys()).forEach((openIdx) => {
      if (openIdx !== colIdx && ctx._wcStates.get(openIdx) === 'full') closeWeatherCard(openIdx);
    });
  }

  function setWeatherCardModeForTargets(targets, mode, pivotIdx, options = {}) {
    if (!targets.length) return;
    const pivot = targets.includes(pivotIdx) ? pivotIdx : targets[0];
    if (
      !ctx._wcTiledMode &&
      isMobileWeatherCardCenterMode() &&
      mode === 'full' &&
      targets.length > 1
    ) {
      targets
        .filter(idx => idx !== pivot)
        .forEach(idx => setWeatherCardMode(idx, 'compact', options));
      setWeatherCardMode(pivot, 'full', { ...options, centerOnMobileExpand: true });
      return;
    }

    targets.forEach(idx => {
      setWeatherCardMode(idx, mode, { ...options, centerOnMobileExpand: idx === pivot });
    });
  }

  function getLoadedWeatherCardInfo(colIdx) {
    const pt = ctx.weatherPoints[colIdx];
    if (!pt) return null;

    const schedule = ctx.getWeatherPointSchedule(pt, colIdx);
    const dateStr = schedule?.date || null;
    const hour = schedule?.hour ?? 8;
    if (!dateStr) return null;

    const cacheHit = ctx.getWeatherCacheHit(pt, dateStr, hour);
    const cached = cacheHit?.data || null;
    ctx.rememberWeatherCacheHitForPoint(cacheHit, pt, dateStr, hour);
    if (cached && ctx.hasWeatherDataDetailInfo(cached, pt)) return { data: cached, pt, dateStr, hour, colIdx };

    const saved = ctx.getSavedWeatherCells(pt);
    if (ctx.hasCompletedWeatherLoad(saved, dateStr, hour, pt)) {
      return { cells: saved, pt, dateStr, hour, colIdx };
    }
    if (ctx.hasWeatherTableDetailInfo(colIdx)) {
      return { cells: saved || {}, pt, dateStr, hour, colIdx };
    }

    return null;
  }

  function hasLoadedWeatherCardInfo(colIdx) {
    return !!getLoadedWeatherCardInfo(colIdx);
  }

  function minimizeWeatherCardsForLoading(targetStates = []) {
    const loadingCols = new Set(
      targetStates
        .filter(state => state.needsFetch || !state.cached && !state.savedLoaded)
        .map(state => state.i)
    );
    Array.from(ctx._wcStates.keys()).forEach((colIdx) => {
      if (loadingCols.has(colIdx) || !hasLoadedWeatherCardInfo(colIdx)) {
        closeWeatherCard(colIdx);
      }
    });
  }

  function fetchWeatherForUnloadedCard(colIdx) {
    if (ctx.isWeatherCardInteractionLocked()) {
      ctx.showWeatherCardBusyNotice();
      return false;
    }
    if (hasLoadedWeatherCardInfo(colIdx)) return false;
    // A batch load is already running — fetchAllWeatherData would no-op on its
    // isWeatherFetching guard, silently swallowing the click. That load's retry sweep
    // re-attempts failed points, so tell the user rather than pretending to fetch.
    if (ctx.isWeatherFetching) {
      ctx.showNotification('天氣載入中，該航點會自動重試', 'info', 1800);
      return false;
    }
    if (ctx.hasActiveLongComputeTask()) {
      ctx.showLongComputeBusyNotice();
      return false;
    }
    closeWeatherCard(colIdx);
    ctx.showNotification('開始載入此點天氣資訊...', 'info', 1600);
    // force:true guarantees a real re-fetch of this one column (bypasses any stale
    // partial state); it does NOT clear the whole temp cache (onlyColIndex is set).
    ctx.fetchAllWeatherData({ onlyColIndex: colIdx, force: true }).then(() => {
      if (hasLoadedWeatherCardInfo(colIdx) && !ctx._wcStates.has(colIdx)) {
        openWeatherCard(colIdx);
      }
    });
    return true;
  }

  /**
   * Open (or toggle) the weather card popup for a point.
   * Reopens at the size the user last had open (tracked in _wcLastMode).
   */
  function openWeatherCard(colIdx, options = {}) {
    // If already open, close it (toggle behavior)
    if (ctx._wcStates.has(colIdx)) {
      closeWeatherCard(colIdx, { centerAfterClose: true });
      return false;
    }
    if (ctx.isWeatherCardInteractionLocked()) {
      if (hasLoadedWeatherCardInfo(colIdx)) ctx.showWeatherCardBusyNotice();
      else ctx.showWeatherNotLoadedNotice();
      return false;
    }
    if (!hasLoadedWeatherCardInfo(colIdx)) {
      closeWeatherCard(colIdx);
      if (options.notify !== false) ctx.showWeatherNotLoadedNotice();
      return false;
    }
    let mode = getWeatherCardPreferredMode(colIdx);
    if (mode === 'tiled') {
      if (ctx.cardDetailUnlocked(colIdx)) {
        return enterWeatherCardTiledMode(colIdx);
      }
      mode = 'compact';
    }
    closeOtherOpenWeatherCardsOnMobile(colIdx, mode);
    ctx._wcStates.set(colIdx, mode);
    _renderWeatherCard(colIdx);
    if (
      options.centerOnMobileExpand === true &&
      mode === 'full'
    ) {
      ctx.scheduleWeatherCardCenter(colIdx, { settle: true });
    }
    return true;
  }

  /**
   * Handle user click on a weather icon (map badge or chart marker).
   * Applies collective operation rules.
   */
  function handleWeatherIconInteraction(colIdx) {
    if (colIdx < 0 || colIdx >= ctx.weatherPoints.length) return;
    if (ctx.isWeatherCardInteractionLocked()) {
      if (hasLoadedWeatherCardInfo(colIdx)) ctx.showWeatherCardBusyNotice();
      else ctx.showWeatherNotLoadedNotice();
      return;
    }
    if (!hasLoadedWeatherCardInfo(colIdx)) {
      fetchWeatherForUnloadedCard(colIdx);
      return;
    }

    const preferredMode = ctx._wcStates.get(colIdx) || getWeatherCardPreferredMode(colIdx);
    if (!ctx._wcStates.has(colIdx) && preferredMode === 'tiled') {
      if (ctx.cardDetailUnlocked(colIdx)) {
        enterWeatherCardTiledMode(colIdx);
        return;
      }
    }
    const effectivePreferredMode = preferredMode === 'tiled' ? 'compact' : preferredMode;
    const collectiveCols = getWeatherCardInteractionIndices(colIdx, effectivePreferredMode);
    if (collectiveCols.length > 1) {
      // Collective toggle based on the state of the target point
      const isAlreadyOpen = ctx._wcStates.has(colIdx);
      if (isAlreadyOpen) {
        collectiveCols.forEach(ci => closeWeatherCard(ci, { centerAfterClose: ci === colIdx }));
      } else {
        setWeatherCardModeForTargets(collectiveCols, effectivePreferredMode, colIdx, { notify: false });
        // Sync highlight so keyboard/centering targets this group
        ctx.highlightPoint(colIdx);
      }
    } else {
      // Single toggle
      openWeatherCard(colIdx, { centerOnMobileExpand: true });
      ctx.highlightPoint(colIdx);
    }
  }

  /** Close a specific weather card. */
  function closeWeatherCard(colIdx, options = {}) {
    const prev = ctx._wcStates.get(colIdx);
    const rememberedMode = (ctx._wcTiledMode && prev === 'full') ? 'tiled' : prev;
    if (options.rememberMode !== false) rememberWeatherCardMode(colIdx, rememberedMode);
    ctx._wcStates.delete(colIdx);
    // Keep the catchment/weather choice AND (for catchment cards) the basin overlay
    // so closing/minimizing the card still shows the range on the map; the overlay
    // only clears on toggle-to-weather or a route rebuild (clearAllCardCatchments).
    if (!isCatchmentView(colIdx)) clearCardCatchment(colIdx);
    ctx.mapManager.closeWeatherPopup(colIdx, { animate: true });
    syncWeatherCardTiledModeState();
    if (options.centerAfterClose === true && prev === 'full') {
      ctx.highlightPoint(colIdx, false, { centerMap: true, centerFullCard: false });
    }
    return prev;
  }

  function isVisibleOverlay(el) {
    return !!el && !el.classList.contains('hidden');
  }

  function closeOpenWeatherCardsForBackButton() {
    if (ctx._wcStates.size === 0) return false;
    const openIndices = Array.from(ctx._wcStates.keys());
    openIndices.forEach((idx) => closeWeatherCard(idx));
    return true;
  }

  function handleNativeBackButton() {
    if (ctx.closeTerrainTopLayerOrExit()) return;
    if (isVisibleOverlay(ctx.exportModal)) {
      ctx.closeExportModal();
      return;
    }
    if (isVisibleOverlay(ctx.mappackImportModal)) {
      ctx._closeMappackImportModal();
      return;
    }
    if (isVisibleOverlay(ctx.catchmentLoadModal)) {
      ctx.closeCatchmentLoadModal();
      return;
    }
    if (isVisibleOverlay(ctx.favoritesReplaceModal)) {
      ctx.closeReplaceModal();
      return;
    }
    if (closeOpenWeatherCardsForBackButton()) return;

    if (ctx.isMapSearchBarOpen()) {
      ctx.closeMapSearchBar();
      return;
    }

    if (ctx.sidePanel?.classList.contains('open')) {
      ctx.sidePanel.classList.remove('open');
      return;
    }

    if (ctx.isRouteWeatherBusy()) {
      ctx.showRouteWeatherBusyNotice();
      return;
    }

    platform.exitApp?.();
  }

  if (platform.isNative && typeof platform.subscribeBackButton === 'function') {
    platform.subscribeBackButton(handleNativeBackButton);
  }

  /** Set the card mode and re-render. */
  function setWeatherCardMode(colIdx, mode, options = {}) {
    if (mode === 'minimized') {
      closeWeatherCard(colIdx);
      return;
    }
    if (ctx.isWeatherCardInteractionLocked()) {
      ctx.showWeatherCardBusyNotice();
      return;
    }
    if (!hasLoadedWeatherCardInfo(colIdx)) {
      closeWeatherCard(colIdx);
      if (options.notify) ctx.showWeatherNotLoadedNotice();
      return;
    }
    if (mode === 'full' && !ctx.cardDetailUnlocked(colIdx)) mode = 'compact';
    closeOtherOpenWeatherCardsOnMobile(colIdx, mode);
    const prevMode = ctx._wcStates.get(colIdx);
    ctx._wcStates.set(colIdx, mode);
    _renderWeatherCard(colIdx);
    if (mode !== 'full') syncWeatherCardTiledModeState();
    syncCatchmentBasins();   // ensure this point's basin matches its catchment-view choice
    if (
      options.centerOnMobileExpand === true &&
      prevMode !== 'full' &&
      mode === 'full'
    ) {
      ctx.scheduleWeatherCardCenter(colIdx, { settle: true });
    }
  }

  /** Navigate a specific card holder to the next/prev point that has weather data. */
  function navigateWeatherCard(colIdx, delta) {
    if (ctx._wcTiledMode) {
      const tiledCols = ctx.mapManager.getTiledWeatherCardIndices();
      const cols = tiledCols.length > 0
        ? tiledCols
        : Array.from(ctx._wcStates.entries()).filter(([, m]) => m === 'full').map(([i]) => i).sort((a, b) => a - b);
      if (cols.length > 1) {
        const curPos = cols.indexOf(colIdx);
        const nextPos = curPos < 0
          ? (delta > 0 ? 0 : cols.length - 1)
          : (curPos + delta + cols.length) % cols.length;
        const nextColIdx = cols[nextPos];
        if (nextColIdx !== colIdx) {
          ctx.highlightPoint(nextColIdx, false, { centerFullCard: false, centerMap: true, scrollTiledCard: true });
        }
        return;
      }
    }

    // Find all column indices that have weather icons AND whose icon type is visible
    const colsWithWeather = [];

    ctx.weatherPoints.forEach((pt, i) => {
      // Skip points whose icon type is hidden by the toggle
      if (!ctx.isPointIconVisible(i)) return;
      if (hasLoadedWeatherCardInfo(i)) colsWithWeather.push(i);
    });

    if (colsWithWeather.length === 0) return;

    const curPos = colsWithWeather.indexOf(colIdx);
    let nextPos;
    if (curPos < 0) {
      nextPos = delta > 0 ? 0 : colsWithWeather.length - 1;
    } else {
      nextPos = (curPos + delta + colsWithWeather.length) % colsWithWeather.length;
    }

    const nextColIdx = colsWithWeather[nextPos];
    if (nextColIdx === colIdx) return;

    // Cyclic switch: close the current card so prev/next feels like the
    // viewport is moving along the route (start ↔ end wraps around) rather
    // than stacking new popups on top of the old one.
    const mode = ctx._wcStates.get(colIdx) || 'compact';
    closeWeatherCard(colIdx);
    setWeatherCardMode(nextColIdx, mode, { centerOnMobileExpand: mode === 'full' });
    // Full-card centering is scheduled by setWeatherCardMode; compact cards
    // need the marker itself centred because the card no longer reserves room.
    ctx.highlightPoint(nextColIdx, false, { centerMap: mode !== 'full' });
  }

  /**
   * Get weather data for a specific column.
   * Attempts: 1) cachedWeatherData  2) savedWeatherCells  3) fallback '—'
   */
  function _getWeatherCardData(colIdx) {
    const pt = ctx.weatherPoints[colIdx];
    if (!pt) return null;

    const schedule = ctx.getWeatherPointSchedule(pt, colIdx);
    const dateStr = schedule?.date || null;
    const hour = schedule?.hour ?? 8;
    return getLoadedWeatherCardInfo(colIdx) || { data: null, pt, dateStr, hour, colIdx, isLoaded: false };
  }

  function buildWeatherCardSectionHtml(rows, val, windyUrlForLayer, extraClass = '') {
    const className = `wc-info-grid${extraClass ? ` ${extraClass}` : ''}`;
    let html = `<div class="${className}">`;
    rows.forEach(row => {
      const isWide = row.key === 'coords';
      const fullWidthAttr = isWide ? ' style="grid-column: span 2;"' : '';
      const isCoords = row.key === 'coords';
      const valueClass = isCoords ? 'wc-info-value clickable-coords' : 'wc-info-value';
      const displayVal = val(row.key);
      const layerForRow = ctx.ROW_KEY_TO_WINDY_LAYER[row.key];
      const valuePrefix = layerForRow
        ? ctx.buildRowWindyIconHtml(layerForRow, windyUrlForLayer(layerForRow))
        : '';
      html += `<div class="wc-info-item${isWide ? ' is-wide' : ''}"${fullWidthAttr}${ctx.wcTipAttr(row.label)}>`;
      html += `<span class="wc-info-label">${row.label}</span>`;
      html += `<span class="${valueClass}" ${isCoords ? `data-coords="${displayVal}" title="點擊複製"` : ''}>${valuePrefix}${displayVal}</span>`;
      html += `</div>`;
    });
    html += `</div>`;
    return html;
  }

  function buildWeatherCardMiddleHtml(val, windyUrlForLayer) {
    const isMobile = !!window.matchMedia?.('(max-width: 768px), (max-height: 500px) and (orientation: landscape)')?.matches;
    const coreHtml = buildWeatherCardSectionHtml(ctx.WEATHER_CARD_CORE_MIDDLE_ROWS, val, windyUrlForLayer);
    const extraHtml = buildWeatherCardSectionHtml(ctx.WEATHER_CARD_EXTRA_MIDDLE_ROWS, val, windyUrlForLayer, 'wc-extra-grid');
    return `${coreHtml}<details class="wc-extra-details"${isMobile ? '' : ' open'}><summary class="wc-extra-summary">${t('更多指標')}</summary>${extraHtml}</details>`;
  }

  // ---- Weather-card catchment view (shared by waypoint + cursor cards) --------
  // A full card can toggle its body between weather info and 集水區 info: the
  // delineation is fetched cache-first (getCatchmentFor), drawn on the map in the
  // point's own colour, and paired with a time-dependent hydrology read-out.
  // The chosen view is remembered by semantic key (like card size in _wcLastModes)
  // so a card reopens in the same view — and its basin redraws at the same,
  // cache-deterministic position.
  // semanticKey → boolean (catchment view). Persisted so a card reopens in the same
  // view after a page refresh (keys are coordinate/id-derived, stable across reload).
  const LS_CARD_CATCHMENT_VIEW_KEY = 'mappingElf_cardCatchmentView';
  const _wcCatchmentViewMemory = new Map();
  function loadCardCatchmentViewMemory() {
    _wcCatchmentViewMemory.clear();
    try {
      const arr = JSON.parse(localStorage.getItem(LS_CARD_CATCHMENT_VIEW_KEY) || '[]');
      if (Array.isArray(arr)) arr.forEach((k) => { if (typeof k === 'string') _wcCatchmentViewMemory.set(k, true); });
    } catch (_) { }
  }
  loadCardCatchmentViewMemory();
  function persistCardCatchmentViewMemory() {
    try {
      const keys = [];
      _wcCatchmentViewMemory.forEach((on, k) => { if (on) keys.push(k); });
      localStorage.setItem(LS_CARD_CATCHMENT_VIEW_KEY, JSON.stringify(keys));
    } catch (_) { }
  }
  const _cardCatchmentToken = new Map();      // key → generation guard for the basin-polygon draw
  const _cardCatchmentAbort = new Map();      // key → AbortController for the polygon delineation
  const _cardPanelToken = new Map();          // key → generation guard for the catchment PANEL fill
  const _cardPanelAbort = new Map();          // key → AbortController for the panel weather/hydrology fetch

  function catchmentViewKeyFor(colIdx) {
    const pt = ctx.weatherPoints[colIdx];
    return pt ? ctx.getSemanticKey(pt) : `idx:${colIdx}`;
  }
  function isCatchmentView(colIdx) {
    // Feature off / this point's basin not loaded yet → every card reads as weather
    // view, but the remembered choice is kept so re-enabling / loading restores the
    // cards the user had flipped.
    if (!ctx.catchmentDetailUnlocked(colIdx)) return false;
    return _wcCatchmentViewMemory.get(catchmentViewKeyFor(colIdx)) === true;
  }
  // What a FULL card actually shows: the catchment side when chosen and unlocked.
  function cardShowsCatchment(colIdx) {
    return isCatchmentView(colIdx);
  }
  // True (and tells the user why) when a compact card is asked to expand but neither
  // the weather nor the catchment detail is unlocked.
  function blockLockedCardExpand(colIdx, curMode) {
    if (curMode !== 'compact' || ctx.cardDetailUnlocked(colIdx)) return false;
    ctx.showNotification('詳細資訊已鎖定：請先在左下「天氣資訊」/「集水區」功能啟用並載入', 'info', 2200);
    return true;
  }
  function setCatchmentViewMemory(colIdx, on) {
    _wcCatchmentViewMemory.set(catchmentViewKeyFor(colIdx), !!on);
    persistCardCatchmentViewMemory();
  }

  function clearCardCatchmentPolygon(key) {
    const layer = ctx._cardCatchmentLayers.get(key);
    if (layer) { layer.remove(); ctx._cardCatchmentLayers.delete(key); }
  }

  function drawCardCatchmentPolygon(key, result, accentColor) {
    clearCardCatchmentPolygon(key);
    if (!result?.outer?.length) return;
    const grp = L.layerGroup();
    L.polygon([result.outer, ...(result.holes || [])], {
      color: accentColor, weight: 2, opacity: 0.9,
      fillColor: accentColor, fillOpacity: 0.25,
      className: 'wc-catchment-poly',
    }).addTo(grp);
    if (Array.isArray(result.outlet)) ctx.measureDot(result.outlet, '▼').addTo(grp);
    grp.addTo(ctx.mapManager.map);
    ctx._cardCatchmentLayers.set(key, grp);
  }

  // Abort any in-flight fill and remove the drawn polygon for a card key.
  function clearCardCatchment(key) {
    _cardCatchmentToken.set(key, (_cardCatchmentToken.get(key) || 0) + 1);
    _cardCatchmentAbort.get(key)?.abort();
    _cardCatchmentAbort.delete(key);
    clearCardCatchmentPolygon(key);
  }

  // Remove every waypoint-card basin overlay (e.g. on a route rebuild, where colIdx
  // keys are re-mapped). Leaves the GPS-cursor overlay alone.
  function clearAllCardCatchments() {
    Array.from(ctx._cardCatchmentLayers.keys()).forEach((key) => {
      if (key !== 'cursor') clearCardCatchment(key);
    });
  }

  // The columns the 集水區 bottom panel is showing, or null when that panel isn't
  // the active view. Built once per reconcile so the wanted-set stays O(n).
  function catchmentPanelColumnSet() {
    if (!ctx.bottomPanelReady || ctx.getBottomPanelView() !== 'catchment') return null;
    return new Set(ctx.getCatchmentColumnIndices());
  }

  // Does this column want a basin drawn on the map? TWO independent reasons:
  //   1. its card is in 集水區 view — a per-point choice, kept even when the card is
  //      compact/minimized/closed, and independent of the bottom panel;
  //   2. the 集水區 table is the active bottom-panel view and this is one of its
  //      columns — opening that panel and pressing 取得集水區 IS a request to see the
  //      catchments, and the region on the map is the main thing the reading is
  //      about. Gating on (1) alone filled the table, reported 集水區資訊已更新, and
  //      left the map blank.
  // 詳細集水區資訊 off for the point's kind vetoes both (range neither drawn nor read).
  function catchmentBasinWanted(colIdx, panelCols = catchmentPanelColumnSet()) {
    const pt = ctx.weatherPoints[colIdx];
    if (!pt || !ctx.catchmentDetailEnabledFor(pt)) return false;
    return isCatchmentView(colIdx) || !!panelCols?.has(colIdx);
  }

  // Single source of truth for waypoint/intermediate basin overlays: draw one for
  // every point that wants one (see catchmentBasinWanted) and clear overlays that
  // are no longer wanted (toggled back to weather, panel switched away from 集水區,
  // point removed, or a stale colIdx after a rebuild). Cache-first + token-guarded,
  // so a no-op reconcile is cheap and never flickers an already-correct basin.
  //
  // A CARD's 集水區 view may start a DEM read (the user toggled that one point). A
  // PANEL column may not: it is one of possibly dozens, and fetchAllCatchmentData is
  // already walking the same columns one at a time, drawing each basin from the
  // geometry its readout just cached. Reading here too would fire every column's DEM
  // at once alongside that loop — duplicate requests, a busy pill per column, and a
  // burst the elevation endpoint rate-limits. So an uncached panel column is skipped
  // and picked up moments later by its own compute.
  function syncCatchmentBasins() {
    const panelCols = catchmentPanelColumnSet();
    const wanted = new Set();
    ctx.weatherPoints.forEach((_pt, colIdx) => { if (catchmentBasinWanted(colIdx, panelCols)) wanted.add(colIdx); });
    Array.from(ctx._cardCatchmentLayers.keys()).forEach((key) => {
      if (key !== 'cursor' && !wanted.has(key)) clearCardCatchment(key);
    });
    wanted.forEach((colIdx) => {
      if (ctx._cardCatchmentLayers.has(colIdx)) return;
      const pt = ctx.weatherPoints[colIdx];
      if ((!ctx.catchmentPreloadEnabled || !isCatchmentView(colIdx)) && !ctx.getCatchmentCacheHit(pt.lat, pt.lng)) return;
      drawCatchmentPolygonForCard(colIdx);
    });
  }

  // Display-only progress pill (lockScope 'none' — no editing lock) shown while a
  // card's 集水區 basin/data is being delineated. The per-card DEM compute is
  // otherwise silent, so the user faced an empty card + undrawn region with no sign
  // anything was running. Ref-counted so concurrent card computes share one pill,
  // and only raised on a cache MISS (a cache hit returns instantly).
  let _cardCatchmentBusyCount = 0;
  let _cardCatchmentBusyTask = null;
  let _cardCatchmentBusyRun = null;
  let _cardCatchmentBusyRunSeq = 0;
  // Parity with weather's single-point load (fetchWeatherForUnloadedCard →
  // lockScope 'edit' + pausable): the per-card basin compute locks editing to the
  // relaxed data-load set AND registers a pausable run so 停止/繼續 shows and actually
  // parks the compute (callers park on `_cardCatchmentBusyRun` before the DEM read).
  function beginCardCatchmentBusy() {
    _cardCatchmentBusyCount++;
    if (!_cardCatchmentBusyTask) {
      _cardCatchmentBusyTask = ctx.beginRouteWeatherBusyTask({
        title: '正在計算集水區', detail: '計算集水區範圍中…', progress: null, lockScope: 'edit',
      });
      _cardCatchmentBusyRun = {
        id: `cardcatch_${++_cardCatchmentBusyRunSeq}`, cancelled: false, paused: false,
        lockScope: 'edit', _resume: null, busyTask: _cardCatchmentBusyTask,
      };
      ctx.registerPausableLoad(_cardCatchmentBusyRun);
    }
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      _cardCatchmentBusyCount = Math.max(0, _cardCatchmentBusyCount - 1);
      if (_cardCatchmentBusyCount === 0 && _cardCatchmentBusyTask) {
        if (_cardCatchmentBusyRun) { ctx.pausableLoadRuns.delete(_cardCatchmentBusyRun); _cardCatchmentBusyRun = null; }
        _cardCatchmentBusyTask.end();
        _cardCatchmentBusyTask = null;
      }
    };
  }

  // Cancel hook for the per-card 集水區 computes (basin draw + panel fill), used by
  // the X-cancel. Bumping each key's token makes a compute parked on 停止 bail at its
  // post-park staleness check instead of waking straight into the DEM read the user
  // just cancelled; aborting the controllers stops the ones already in flight.
  // Drawn basins are left alone — only pending work is dropped.
  function cancelCardCatchmentComputes() {
    [[_cardCatchmentToken, _cardCatchmentAbort], [_cardPanelToken, _cardPanelAbort]].forEach(([tokens, aborts]) => {
      Array.from(tokens.keys()).forEach((key) => tokens.set(key, (tokens.get(key) || 0) + 1));
      aborts.forEach((controller) => controller?.abort());
    });
    if (_cardCatchmentBusyRun) { ctx.pausableLoadRuns.delete(_cardCatchmentBusyRun); _cardCatchmentBusyRun = null; }
    _cardCatchmentBusyCount = 0;
    _cardCatchmentBusyTask?.end();
    _cardCatchmentBusyTask = null;
  }

  // Delineate (cache-first) and draw ONLY the basin overlay for a card key — no
  // panel — so the range shows on the map independently of the card body (compact,
  // minimized, closed, or the GPS cursor). Token-guarded per key against a newer
  // draw for the same key.
  async function drawBasinOverlay(key, lat, lng, accentColor) {
    const token = (_cardCatchmentToken.get(key) || 0) + 1;
    _cardCatchmentToken.set(key, token);
    _cardCatchmentAbort.get(key)?.abort();
    const abort = new AbortController();
    _cardCatchmentAbort.set(key, abort);
    const needsCompute = !ctx.getCatchmentCacheHit(lat, lng);
    if (needsCompute && !_cardCatchmentBusyTask && ctx.hasActiveLongComputeTask()) {
      ctx.showLongComputeBusyNotice();
      return;
    }
    const endBusy = needsCompute ? beginCardCatchmentBusy() : null;
    let result = null;
    try {
      if (endBusy && _cardCatchmentBusyRun) await ctx.waitIfLoadPaused(_cardCatchmentBusyRun);  // honor 停止
      if (token !== _cardCatchmentToken.get(key)) return;    // superseded while parked
      result = await ctx.getCatchmentFor(lat, lng, { signal: abort.signal });
    } catch (_) {
      if (token !== _cardCatchmentToken.get(key)) return;
    } finally {
      endBusy?.();
    }
    if (token !== _cardCatchmentToken.get(key)) return;
    if (_cardCatchmentAbort.get(key) === abort) _cardCatchmentAbort.delete(key);
    if (result?.status === 'ok' && result.outer?.length) drawCardCatchmentPolygon(key, result, accentColor);
    else clearCardCatchmentPolygon(key);
  }

  function drawCatchmentPolygonForCard(colIdx) {
    const pt = ctx.weatherPoints[colIdx];
    if (!pt) return;
    drawBasinOverlay(colIdx, pt.lat, pt.lng, ctx._weatherPointGradColor(pt));
  }

  function buildWeatherCardViewToggleHtml(showCatchment, { weatherLocked = false, catchmentLocked = !ctx.catchmentEnabled } = {}) {
    // Locked rather than removed: the card keeps its familiar shape and the user can
    // see why a side is unavailable (feature off, or its data not loaded yet).
    const wLock = weatherLocked ? ' disabled title="天氣資訊未啟用、無詳細資訊或尚未載入"' : '';
    const cLock = catchmentLocked ? ` disabled title="${ctx.catchmentEnabled ? '集水區無詳細資訊或尚未載入' : '集水區功能已關閉'}"` : '';
    return `<div class="wc-view-toggle" role="tablist">
      <button class="wc-view-btn${showCatchment ? '' : ' active'}" type="button" data-wc-view="weather" role="tab" aria-selected="${!showCatchment}"${wLock}>天氣</button>
      <button class="wc-view-btn${showCatchment ? ' active' : ''}" type="button" data-wc-view="catchment" role="tab" aria-selected="${showCatchment}"${cLock}>集水區</button>
    </div>`;
  }

  // A catchment row's value cell: value text + optional risk chip. Matches the
  // weather card's right-aligned .wc-info-value slot.
  function catchmentValueHtml(row) {
    const chip = row.level
      ? ` <span class="risk-chip risk-${ctx.catchmentSevClass(row.severity)}">${row.level}</span>`
      : '';
    return `${row.value ?? ''}${chip}`;
  }

  // Full-size skeleton in the weather-card 2-column grid format (terrain / weather
  // / hydrology), rendered up front so the card never resizes when async data
  // lands. Values fill in place by index — row order MUST match the fill order in
  // renderCardCatchment (area, outlet, computeGeometryRows / computeHydroIndicators).
  // `1` = full-width row (like the weather card's is-wide coords row) for the long
  // values that don't fit a half-column.
  function buildCatchmentSkeletonHtml(weatherOnly = false, hydroOn = true) {
    const TERRAIN = [['集水區面積', 0], ['出水口海拔', 0], ['海拔範圍', 1], ['平均坡度', 1], ['主流長度', 0]];
    const WEATHER = ctx.CATCHMENT_CARD_WEATHER_KEYS.map(([, label]) => [label, 0]);
    const HYDRO = [['土壤含水量', 0], ['前期降雨', 1], ['預估逕流量', 0], ['河川流量', 1], ['溪水暴漲風險', 0], ['土石流風險', 0]];
    // `paired` = the grid is one of the two side-by-side columns, so it is ONE
    // column wide and the full-width span would spill into a phantom second one.
    const grid = (section, rows, paired = false) =>
      `<div class="wc-info-grid wc-catch-grid" data-catch="${section}">` +
      rows.map(([label, wide]) =>
        `<div class="wc-info-item${wide ? ' is-wide' : ''}"${wide && !paired ? ' style="grid-column: span 2;"' : ''}${ctx.wcTipAttr(label)}>`
        + `<span class="wc-info-label">${label}</span>`
        + `<span class="wc-info-value wc-catch-val">…</span></div>`).join('') +
      `</div>`;
    const column = (title, section, rows) =>
      `<div class="wc-catch-col"><div class="wc-catch-col-title">${title}</div>${grid(section, rows, true)}</div>`;
    // Weather sits at the TOP. When 詳細集水區資訊 is off, only the weather group shows
    // (地形/水文 are neither rendered nor computed); with 水文資訊 off it is 天氣＋地形,
    // and the 水文 group is likewise never rendered nor read.
    if (weatherOnly) return grid('weather', WEATHER);
    // 水文資訊 off → 集水區域 is the only block, so it keeps the normal full-width
    // 2-column grid (nothing to sit beside) and the 水文 disclaimer has nothing to
    // disclaim.
    if (!hydroOn) return grid('weather', WEATHER) + grid('terrain', TERRAIN);
    // Both on: 集水區域 and 水文 are the two halves of one reading, so they sit side
    // by side (titled, since adjacency alone no longer says which rows belong to
    // which).
    return grid('weather', WEATHER)
      + `<div class="wc-catch-pair">${column('集水區域', 'terrain', TERRAIN)}${column('水文', 'hydro', HYDRO)}</div>`
      + `<div class="ct-disclaimer">水文指標為粗略估算，僅供參考</div>`;
  }

  // Resolve a waypoint card's weather value for a key, matching the weather view's
  // fallback chain (live data → saved cells → weather-table cell → '—') so the
  // catchment view's weather rows never diverge from the weather view.
  function resolveCardWeatherValue(colIdx, info, key) {
    if (info.data) return ctx.getCellValue(info.data, key, info.pt);
    if (info.cells && ctx.hasSavedWeatherCellField(info.cells, key)) return ctx.getSavedWeatherCellValue(info.cells, key);
    const tableValue = ctx.getWeatherTableCellDisplayValue(colIdx, key);
    return (tableValue !== null && tableValue !== undefined) ? tableValue : '—';
  }

  // Fill a full card's `.wc-catchment` PANEL: render the fixed skeleton, delineate
  // (cache-first) for the terrain rows, fill the card's weather, then async
  // hydrology — all in place. The basin OVERLAY on the map is owned separately by
  // syncCatchmentBasins(); this only touches the card body. Guarded by its own
  // per-key panel token/abort so it never fights the polygon draw, and so a
  // superseded fill (time change or a newer card) never lands stale (INC race
  // rule). weatherVal(key) resolves the card's already-shown weather value (same
  // fallback chain as the weather view), so no extra weather fetch is issued here.
  async function renderCardCatchment({ key, semKey, lat, lng, dateStr, hour, weatherVal, container, detailed = true, pt = null, allowFetch = false }) {
    if (!container) return;
    const token = (_cardPanelToken.get(key) || 0) + 1;
    _cardPanelToken.set(key, token);
    _cardPanelAbort.get(key)?.abort();
    const abort = new AbortController();
    _cardPanelAbort.set(key, abort);
    const stale = () => token !== _cardPanelToken.get(key);

    const hydroOn = ctx.catchmentHydroEnabled();
    container.innerHTML = buildCatchmentSkeletonHtml(!detailed, hydroOn);
    const fill = (section, values) => {
      const cells = container.querySelectorAll(`[data-catch="${section}"] .wc-catch-val`);
      values.forEach((v, i) => { if (cells[i]) cells[i].innerHTML = v; });
    };
    // Weather mirrors the weather view (already loaded) — fill it immediately while the DEM computes.
    fill('weather', ctx.CATCHMENT_CARD_WEATHER_KEYS.map(([k]) => (weatherVal ? weatherVal(k) : '—')));

    // 詳細集水區資訊 off: weather-only card. No DEM delineation, no hydrology read —
    // the hidden 地形/水文 are not computed at all ("其他不顯示的也不用讀取").
    if (!detailed) { _cardPanelAbort.delete(key); return; }

    // Prefill terrain + hydrology from the remembered readout so nothing shows "…"
    // while the live compute runs — and the info survives if a fetch fails / offline.
    const saved = ctx.getSavedCatchmentCells(semKey);
    const hasSaved = ctx.isSettledCatchmentReadout(saved);
    if (saved?.status === 'flat' || ctx.isPointFlat(pt)) {
      const flat = ctx.buildFlatCatchmentReadout();
      fill('terrain', flat.terrain);
      fill('hydro', flat.hydro);
      const note = container.querySelector('.ct-disclaimer');
      if (note) note.textContent = ctx.CATCHMENT_FLAT_NOTE;
      ctx.saveCatchmentCells(semKey, { ...flat, dateStr: dateStr || null, hour: Number.isFinite(Number(hour)) ? Number(hour) : null });
      ctx.setCatchmentCacheData(lat, lng, { status: 'flat', source: 'profile' });
      if (_cardPanelAbort.get(key) === abort) _cardPanelAbort.delete(key);
      return;
    }
    if (hasSaved) {
      if (Array.isArray(saved.terrain)) fill('terrain', saved.terrain);
      if (Array.isArray(saved.hydro)) fill('hydro', saved.hydro);
    }

    // Catchment preload OFF (default): lock automatic DEM/hydrology loading on weather cards.
    // Missing/stale terrain or hydrology renders as clickable blank cells that prompt
    // the user to load single point or all points.
    const hasHydroForSchedule = hasSaved && Array.isArray(saved.hydro)
      && (typeof ctx.catchmentCellsMatchSchedule !== 'function' || ctx.catchmentCellsMatchSchedule(saved, dateStr, hour));
    const missingTerrain = !hasSaved;
    const missingHydro = hydroOn && !hasHydroForSchedule;
    if (!ctx.catchmentPreloadEnabled && !allowFetch && (missingTerrain || missingHydro)) {
      if (missingTerrain) {
        fill('terrain', ctx.CATCHMENT_TERRAIN_LABELS.map(() => '—'));
        const terrainEl = container.querySelector('[data-catch="terrain"]');
        if (terrainEl) {
          terrainEl.classList.add('wc-catch-unloaded');
          terrainEl.dataset.catchLoadTrigger = '1';
          terrainEl.title = t('點擊載入水文資訊');
        }
      }
      if (missingHydro) {
        fill('hydro', ctx.CATCHMENT_HYDRO_LABELS.map(() => '—'));
        const hydroEl = container.querySelector('[data-catch="hydro"]');
        if (hydroEl) {
          hydroEl.classList.add('wc-catch-unloaded');
          hydroEl.dataset.catchLoadTrigger = '1';
          hydroEl.title = t('點擊載入水文資訊');
        }
      }
      const promptLabel = hydroOn ? t('點擊載入水文資訊') : t('點擊載入集水區資訊');
      const promptBtn = document.createElement('button');
      promptBtn.type = 'button';
      promptBtn.className = 'wc-catch-load-prompt';
      promptBtn.dataset.catchLoadTrigger = '1';
      promptBtn.textContent = promptLabel;
      const disclaimer = container.querySelector('.ct-disclaimer');
      if (disclaimer) container.insertBefore(promptBtn, disclaimer);
      else container.appendChild(promptBtn);

      container.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-catch-load-trigger="1"]');
        if (!trigger) return;
        e.stopPropagation();
        if (typeof ctx.openCatchmentLoadModal !== 'function') return;
        const isCursor = key === 'cursor';
        const label = isCursor
          ? 'GPS 游標'
          : (pt?.label || ctx.getWeatherPointShortLabel?.(pt, key) || `#${Number(key) + 1}`);
        ctx.openCatchmentLoadModal({
          colIdx: isCursor ? null : key,
          label,
          isCursor,
          onLoadSingle: () => {
            if (isCursor) {
              drawBasinOverlay('cursor', lat, lng, '#6366f1');
              renderCardCatchment({ key, semKey, lat, lng, dateStr, hour, weatherVal, container, detailed, pt, allowFetch: true });
            } else {
              ctx.fetchAllCatchmentData({ onlyColIndex: key, force: false });
            }
          },
          onLoadAll: () => {
            ctx.fetchAllCatchmentData({ force: false });
          },
        });
      });

      if (_cardPanelAbort.get(key) === abort) _cardPanelAbort.delete(key);
      return;
    }

    // Reuse saved terrain/hydrology when preload is on and the schedule still matches,
    // so re-opening cards or toggling 水文資訊 back on does not fire duplicate API calls.
    if (!allowFetch && !missingTerrain && !missingHydro) {
      if (_cardPanelAbort.get(key) === abort) _cardPanelAbort.delete(key);
      return;
    }

    const needsCompute = !ctx.getCatchmentCacheHit(lat, lng);
    if (needsCompute && !_cardCatchmentBusyTask && ctx.hasActiveLongComputeTask()) {
      ctx.showLongComputeBusyNotice();
      return;
    }
    const endBusy = needsCompute ? beginCardCatchmentBusy() : null;
    let result;
    try {
      if (endBusy && _cardCatchmentBusyRun) await ctx.waitIfLoadPaused(_cardCatchmentBusyRun);  // honor 停止
      if (stale()) return;                                   // superseded while parked
      result = await ctx.getCatchmentFor(lat, lng, { signal: abort.signal });
    } catch (err) {
      if (stale()) return;                                   // superseded — discard silently
      result = { status: 'error' };
    } finally {
      endBusy?.();
    }
    if (stale()) return;

    // 平地: mark it in place and keep the weather rows the card already shows —
    // it's an answer about the terrain, not a failed read, so the card stays whole
    // and the readout is remembered like any other.
    if (result?.status === 'flat') {
      const flat = ctx.buildFlatCatchmentReadout();
      fill('terrain', flat.terrain);
      fill('hydro', flat.hydro);
      const note = container.querySelector('.ct-disclaimer');
      if (note) note.textContent = ctx.CATCHMENT_FLAT_NOTE;
      ctx.saveCatchmentCells(semKey, { ...flat, dateStr: dateStr || null, hour: Number.isFinite(Number(hour)) ? Number(hour) : null });
      if (_cardPanelAbort.get(key) === abort) _cardPanelAbort.delete(key);
      return;
    }

    if (!result || result.status !== 'ok' || !result.outer?.length) {
      // Live delineation failed — keep the remembered readout on screen if we have
      // one; only show the reason when there is nothing to fall back to.
      if (hasSaved) return;
      const msg = result?.status === 'empty' ? '此處集水範圍過小'
        : '海拔資料取得失敗，請稍後再試';
      container.innerHTML = `<div class="ct-nodata wc-catch-msg">${msg}</div>`;
      return;
    }

    const geoRows = computeGeometryRows(result);
    const outlet = Number.isFinite(result.outletEle) ? formatElevation(result.outletEle) : '—';
    const terrainVals = [ctx.formatArea(result.areaM2), outlet, ...geoRows.map(catchmentValueHtml)];
    fill('terrain', terrainVals);

    // 水文資訊 off: 區域-only card. Save the terrain and stop — no hydrology request,
    // and the remembered 水文 (plus its schedule stamp) is left untouched so turning
    // 資訊 back on shows it again without a refetch.
    if (!hydroOn || !ctx.catchmentHydroEnabled()) {
      if (_cardPanelAbort.get(key) === abort) _cardPanelAbort.delete(key);
      ctx.saveCatchmentCells(semKey, {
        status: 'ok',
        terrain: terrainVals,
        hydro: Array.isArray(saved?.hydro) ? saved.hydro : null,
        dateStr: saved?.dateStr ?? null,
        hour: saved?.hour ?? null,
      });
      return;
    }

    let hydroEnv = null;
    try {
      hydroEnv = await fetchHydroData(lat, lng, dateStr, hour, { signal: abort.signal });
    } catch (err) {
      if (stale()) return;
      hydroEnv = null;
    }
    if (stale()) return;
    if (_cardPanelAbort.get(key) === abort) _cardPanelAbort.delete(key);
    const hydroVals = (hydroEnv && hydroEnv.available)
      ? computeHydroIndicators(result, hydroEnv).map(catchmentValueHtml)
      : null;
    if (hydroVals) fill('hydro', hydroVals);
    else if (!(hasSaved && Array.isArray(saved.hydro))) fill('hydro', ctx.CATCHMENT_HYDRO_LABELS.map(() => '—'));

    // Remember the freshest complete readout (keyed like the weather cells) so it
    // shows instantly next time and after a page refresh / .melmap import.
    ctx.saveCatchmentCells(semKey, {
      status: 'ok',
      terrain: terrainVals,
      hydro: hydroVals || (hasSaved ? saved.hydro : null) || ctx.CATCHMENT_HYDRO_LABELS.map(() => '—'),
      dateStr: dateStr || null,
      hour: Number.isFinite(Number(hour)) ? Number(hour) : null,
    });
  }

  // Per-point "set to now" for a waypoint card. Mirrors the card's ± buttons
  // (shiftWaypointTime shifts only this column, respecting strict-linear order).
  function setWeatherCardTimeToNow(colIdx, mode /* 'day' | 'hour' */) {
    const container = document.getElementById('weather-table-container');
    if (!container) return;
    const thDate = container.querySelector(`.wt-th-date[data-idx="${colIdx}"]`);
    const di = thDate?.querySelector('.wt-date-input');
    if (!di || di.disabled) return;
    const curMs = ctx.colToMs(thDate);
    if (!Number.isFinite(curMs) || curMs <= 0) return;
    const cur = new Date(curMs);
    const now = new Date();
    let deltaMs = 0;
    if (mode === 'day') {
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const curDay = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()).getTime();
      deltaMs = today - curDay;
    } else {
      deltaMs = (now.getHours() - cur.getHours()) * 3600000;
    }
    if (deltaMs !== 0) ctx.shiftWaypointTime(colIdx, deltaMs);
  }

  function buildWeatherCardTimeControlsHtml(pt, colIdx, dateStr, hour) {
    const tableDateInput = document.querySelector(`#weather-table-container .wt-th-date[data-idx="${colIdx}"] .wt-date-input`);
    const tableTimeSelect = document.querySelector(`#weather-table-container .wt-th-time[data-idx="${colIdx}"] .wt-time-select`);
    const tableDateHead = tableDateInput?.closest('th');
    const tableTimeHead = tableTimeSelect?.closest('th');
    const locked = (tableDateInput?.disabled || tableTimeSelect?.disabled) ?? !pt?.isWaypoint;
    const disabledAttr = locked ? ' disabled' : '';
    const minValue = tableDateInput?.min || '';
    const minAttr = minValue ? ` min="${minValue}"` : '';
    const dayMinusDisabled = locked || !!tableDateHead?.querySelector('.wt-adj-day-minus')?.disabled;
    const dayPlusDisabled = locked || !!tableDateHead?.querySelector('.wt-adj-day-plus')?.disabled;
    const hourMinusDisabled = locked || !!tableTimeHead?.querySelector('.wt-adj-hour-minus')?.disabled;
    const hourPlusDisabled = locked || !!tableTimeHead?.querySelector('.wt-adj-hour-plus')?.disabled;

    return `<div class="wc-info-grid wc-time-grid">
      <div class="wc-info-item wc-time-item">
        <span class="wc-time-edit-wrap">
          <button class="wc-time-adj-btn wc-adj-date-minus" title="減少 1 天" aria-label="減少 1 天"${dayMinusDisabled ? ' disabled' : ''}>-</button>
          <input type="date" class="wc-date-input" value="${dateStr}"${disabledAttr}${minAttr}>
          <button class="wc-time-adj-btn wc-adj-date-plus" title="增加 1 天" aria-label="增加 1 天"${dayPlusDisabled ? ' disabled' : ''}>+</button>
        </span>
      </div>
      <div class="wc-info-item wc-time-item">
        <span class="wc-time-edit-wrap">
          <button class="wc-time-adj-btn wc-adj-hour-minus" title="減少 1 小時" aria-label="減少 1 小時"${hourMinusDisabled ? ' disabled' : ''}>-</button>
          <select class="wc-time-select"${disabledAttr}>${ctx.timeOpts(hour)}</select>
          <button class="wc-time-adj-btn wc-adj-hour-plus" title="增加 1 小時" aria-label="增加 1 小時"${hourPlusDisabled ? ' disabled' : ''}>+</button>
        </span>
      </div>
    </div>
    <div class="wc-now-row">
      <button class="wc-now-btn wc-adj-date-now" type="button" title="設為今日" aria-label="設為今日"${locked ? ' disabled' : ''}>
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z" fill="currentColor"/></svg>
        <span>今日</span>
      </button>
      <button class="wc-now-btn wc-adj-hour-now" type="button" title="設為現在" aria-label="設為現在"${locked ? ' disabled' : ''}>
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" fill="currentColor"/><path d="M12.5 7H11v6l5.25 3.15.75-1.23-4.5-2.67z" fill="currentColor"/></svg>
        <span>現在</span>
      </button>
    </div>`;
  }

  function colorWithAlpha(color, alpha) {
    const text = String(color || '').trim();
    const rgb = text.match(/^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i);
    if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})`;
    const rgba = text.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*[\d.]+\s*\)$/i);
    if (rgba) return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${alpha})`;
    const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const raw = hex[1].length === 3
        ? hex[1].split('').map(ch => ch + ch).join('')
        : hex[1];
      const int = parseInt(raw, 16);
      return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
    }
    return text;
  }

  function buildCompactWeatherValuesHtml(values) {
    const safeValues = values
      .map((entry) => {
        if (entry && typeof entry === 'object') {
          return {
            metric: String(entry.metric || '').trim(),
            value: String(entry.value ?? '').trim(),
          };
        }
        return { metric: '', value: String(entry ?? '').trim() };
      })
      .filter(item => item.value && item.value !== '??');
    const itemHtml = (safeValues.length ? safeValues : [{ metric: '', value: '??' }])
      .map(({ metric, value }) => {
        const metricAttr = metric ? ` data-metric="${ctx._escapeHtml(metric)}"` : '';
        return `<span class="wc-compact-value"${metricAttr}>${ctx._escapeHtml(value)}</span>`;
      })
      .join('');
    return `<span class="wc-compact-data-viewport">
      <span class="wc-compact-marquee">
        <span class="wc-compact-value-set">${itemHtml}</span>
        <span class="wc-compact-value-set" aria-hidden="true">${itemHtml}</span>
      </span>
    </span>`;
  }

  function updateCompactWeatherMarquee(root) {
    if (!root?.classList?.contains('compact')) return;
    const viewport = root.querySelector('.wc-compact-data-viewport');
    const firstSet = root.querySelector('.wc-compact-value-set:not([aria-hidden="true"])');
    if (!viewport || !firstSet) return;

    requestAnimationFrame(() => {
      const overflow = firstSet.scrollWidth > viewport.clientWidth + 1;
      root.classList.toggle('has-compact-marquee', overflow);
      if (!overflow) {
        root.style.removeProperty('--wc-marquee-distance');
        root.style.removeProperty('--wc-marquee-duration');
        return;
      }
      const distance = Math.ceil(firstSet.scrollWidth + 18);
      const duration = Math.min(18, Math.max(7, distance / 18));
      root.style.setProperty('--wc-marquee-distance', `${distance}px`);
      root.style.setProperty('--wc-marquee-duration', `${duration.toFixed(1)}s`);
    });
  }

  /** Render a specific weather card. */
  function _renderWeatherCard(colIdx) {
    const state = ctx._wcStates.get(colIdx);
    if (!state || state === 'minimized') {
      // Hidden (closed/minimized): keep the basin overlay so 縮小/最小 doesn't
      // remove the catchment range from the map. It clears on toggle-to-weather.
      ctx.mapManager.closeWeatherPopup(colIdx);
      return;
    }

    const info = _getWeatherCardData(colIdx);
    if (!info || info.isLoaded === false) {
      ctx.mapManager.closeWeatherPopup(colIdx);
      ctx._wcStates.delete(colIdx);
      syncWeatherCardTiledModeState();
      return;
    }

    const { data, cells, pt, dateStr, hour } = info;
    // Detail locked (feature not enabled / not loaded): collapsed basic weather only.
    const detailUnlocked = ctx.cardDetailUnlocked(colIdx);
    const effectiveState = (state === 'full' && !detailUnlocked) ? 'compact' : state;
    if (effectiveState !== state) ctx._wcStates.set(colIdx, effectiveState);
    const isCompact = effectiveState === 'compact';
    const isFull = effectiveState === 'full';
    // Basin overlays are reconciled centrally by syncCatchmentBasins() (called from
    // the view toggle, refreshOpenWeatherCards, and route rebuilds), so the overlay
    // follows the catchment-view choice regardless of card size/open-state — full,
    // compact, minimized, or closed. This render just draws the card body.

    // Check if this card should be highlighted
    const curTh = document.querySelector('#weather-table-container .wt-col-head.wt-col-highlight');
    const isHighlighted = curTh && parseInt(curTh.dataset.idx) === colIdx;

    // Resolve display values
    const val = (key) => {
      if (key === 'distance') return Number.isFinite(pt._cum) ? formatDistance(pt._cum) : '—';
      if (key === 'elevation') return formatElevation(pt._ele);
      if (key === 'coords') return formatCoords(pt.lat, pt.lng);
      if (data) return ctx.getCellValue(data, key, pt);
      if (ctx.hasSavedWeatherCellField(cells, key)) return ctx.getSavedWeatherCellValue(cells, key);
      const tableValue = ctx.getWeatherTableCellDisplayValue(colIdx, key);
      if (tableValue !== null) return tableValue;
      return '—';
    };

    // Weather info
    const weatherStr = val('weather');
    const weatherParts = weatherStr.split(' ');
    const hasWeatherPayload = !!(
      data
      || ctx.hasSavedWeatherCellField(cells, 'weather')
      || ctx.getWeatherTableCellDisplayValue(colIdx, 'weather') !== null
    );
    const displayWeatherIcon = hasWeatherPayload ? (weatherParts[0] || '?') : '?';
    const wDesc = weatherParts.slice(1).join(' ') || '—';
    const temp = val('temp');
    const precipitation = val('precipitation');
    const precipProb = val('precipProb');
    const windSpeed = val('windSpeed');
    const cardLabel = isCompact ? ctx.getWeatherPointShortLabel(pt, colIdx) : (pt.label || ctx.getWeatherPointShortLabel(pt, colIdx));

    // Build HTML with unique ID per column card. Use gradient color for card accent.
    const gradColor = ctx._weatherPointGradColor(pt);
    const cardStyle = `--wc-accent: ${gradColor}; --wc-accent-soft: ${colorWithAlpha(gradColor, 0.18)}; --wc-accent-wash: ${colorWithAlpha(gradColor, 0.08)};`;
    let html = `<div class="weather-card${isCompact ? ' compact' : ''}${isFull ? ' full' : ''}${isHighlighted ? ' is-highlighted' : ''}" id="wc-root-${colIdx}" data-col-idx="${colIdx}" style="${cardStyle}">`;

    // Header
    if (isFull) {
      const headerStyle = `background: ${colorWithAlpha(gradColor, 0.1)};`;
      html += `<div class="wc-header" style="${headerStyle}">`;
      html += `<span class="wc-title" title="${ctx._escapeHtml(pt.label || cardLabel)}">${ctx._escapeHtml(cardLabel)}</span>`;
      html += `<button class="wc-btn q-prev" title="上一個點">`;
      html += `<svg viewBox="0 0 24 24"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" fill="currentColor"/></svg></button>`;
      html += `<button class="wc-btn q-next" title="下一個點">`;
      html += `<svg viewBox="0 0 24 24"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" fill="currentColor"/></svg></button>`;
      const tileTitle = ctx._wcTiledMode ? '取消並排' : '並排卡片';
      html += `<button class="wc-btn q-tile${ctx._wcTiledMode ? ' is-active' : ''}" type="button" title="${tileTitle}" aria-label="${tileTitle}" aria-pressed="${ctx._wcTiledMode ? 'true' : 'false'}">`;
      html += `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z" fill="currentColor"/></svg></button>`;
      html += `<button class="wc-btn q-toggle" title="收縮">`;
      html += `<svg viewBox="0 0 24 24"><path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z" fill="currentColor"/></svg></button>`;
      html += `<button class="wc-btn q-close" title="關閉">`;
      html += `<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill="currentColor"/></svg></button>`;
      html += `</div>`;
    }

    // Body
    html += `<div class="wc-body">`;

    if (isCompact) {
      html += `<div class="wc-compact">`;
      html += `<button class="wc-compact-icon q-close" type="button" title="Close weather card" aria-label="Close weather card">${ctx.buildWeatherRoundIconHtml(displayWeatherIcon, 'wc-compact-weather-icon')}</button>`;
      const expandLabel = detailUnlocked ? 'Expand weather details' : 'Details locked: enable and load weather / catchment first';
      html += `<button class="wc-compact-data q-toggle${detailUnlocked ? '' : ' is-locked'}" type="button" title="${expandLabel}" aria-label="${expandLabel}"${detailUnlocked ? '' : ' aria-disabled="true"'}>`;
      html += buildCompactWeatherValuesHtml([
        { metric: 'temp', value: temp },
        { metric: 'precipitation', value: precipitation },
        { metric: 'precipProb', value: precipProb },
        { metric: 'windSpeed', value: windSpeed },
      ]);
      html += `</button>`;
      html += `</div>`;
    } else {
      const tempIcon = ctx.buildRowWindyIconHtml('temp', ctx.buildWindyUrl(pt.lat, pt.lng, dateStr, hour, 'temp'), 14);
      html += `<div class="wc-weather-main"><button class="wc-weather-icon q-weather-icon-close" type="button" title="關閉天氣卡" aria-label="關閉天氣卡">${ctx.buildWeatherRoundIconHtml(displayWeatherIcon, 'wc-main-weather-icon')}</button><span class="wc-weather-desc">${wDesc}</span><span class="wc-weather-temp">${tempIcon}${temp}</span></div>`;
    }
    if (isFull) {
      const showCatch = cardShowsCatchment(colIdx);
      // Time controls sit in the shared block above the weather/集水區 toggle so they
      // apply to whichever view is active.
      html += buildWeatherCardTimeControlsHtml(pt, colIdx, dateStr, hour);
      html += buildWeatherCardViewToggleHtml(showCatch, {
        weatherLocked: !ctx.weatherDetailUnlocked(colIdx),
        catchmentLocked: !ctx.catchmentDetailUnlocked(colIdx),
      });
      if (showCatch) {
        html += `<div class="wc-catchment"></div>`;
      } else if (!ctx.weatherDetailEnabledFor(pt)) {
        // 詳細天氣資訊 off: only 雨量/降雨機率/濕度/風速, no full detail / Windy link.
        html += buildWeatherCardSectionHtml(ctx.WEATHER_CARD_MINIMAL_ROWS, val, (layer) => ctx.buildWindyUrl(pt.lat, pt.lng, dateStr, hour, layer), 'wc-top-stats');
      } else {
        html += buildWeatherCardSectionHtml(ctx.WEATHER_CARD_TOP_STAT_ROWS, val, (layer) => ctx.buildWindyUrl(pt.lat, pt.lng, dateStr, hour, layer), 'wc-top-stats');
        html += buildWeatherCardMiddleHtml(val, (layer) => ctx.buildWindyUrl(pt.lat, pt.lng, dateStr, hour, layer));
        html += buildWeatherCardSectionHtml(ctx.WEATHER_CARD_BOTTOM_ROWS, val, (layer) => ctx.buildWindyUrl(pt.lat, pt.lng, dateStr, hour, layer), 'wc-bottom-facts');

        const windyUrl = ctx.buildWindyUrl(pt.lat, pt.lng, dateStr, hour);
        html += `<a class="wc-windy-btn" href="${windyUrl}" target="_blank" rel="noopener" title="在 Windy 開啟">`;
        html += `<img src="https://www.windy.com/favicon.ico" alt="Windy"><span>在 Windy 開啟</span>`;
        html += `</a>`;
      }
    }

    html += `</div></div>`;

    ctx.mapManager.openWeatherPopup(colIdx, html, (wrapper) => {
      _bindWeatherCardEvents(colIdx, wrapper);
    }, !pt.isWaypoint, pt.wpIndex, !!pt.isReturn);
  }

  /**
   * Open a weather card for the GPS cursor's exact coordinates (independent of
   * the route's weatherPoints). Fetches today's data at the current hour.
   * Toggles closed if already open.
   */
  // Last-rendered GPS-cursor card context, so the weather ⇄ catchment toggle can
  // rebuild the card without re-fetching.
  let _cursorCardCtx = null;

  function _rerenderCursorWeatherCard() {
    const cardCtx = _cursorCardCtx;
    if (!cardCtx || !ctx.mapManager.isCursorWeatherPopupOpen?.()) return;
    const html = _buildCursorWeatherCardHtml(cardCtx.lat, cardCtx.lng, cardCtx.dateStr, cardCtx.hour, cardCtx.data, cardCtx.status);
    ctx.mapManager.openCursorWeatherPopup(html, (wrapper) => {
      _bindCursorWeatherCardEvents(wrapper, cardCtx.lat, cardCtx.lng);
    });
  }

  function _resetCursorCatchment() {
    ctx.cursorCatchmentView = false;
    clearCardCatchment('cursor');
  }

  async function openCursorWeatherCard(lat, lng) {
    if (ctx.isWeatherCardInteractionLocked()) {
      ctx.showWeatherCardBusyNotice();
      return;
    }
    if (ctx.mapManager.isCursorWeatherPopupOpen?.()) {
      ctx.mapManager.closeCursorWeatherPopup();
      _resetCursorCatchment();
      return;
    }
    _resetCursorCatchment();   // a fresh cursor card always starts in weather view

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const hour = now.getHours();
    const cacheKey = ctx.weatherCoordKey(lat, lng, dateStr, hour);

    const renderCard = (data, status) => {
      _cursorCardCtx = { lat, lng, dateStr, hour, data, status };
      const html = _buildCursorWeatherCardHtml(lat, lng, dateStr, hour, data, status);
      ctx.mapManager.openCursorWeatherPopup(html, (wrapper) => {
        _bindCursorWeatherCardEvents(wrapper, lat, lng);
      });
    };

    const cacheHit = ctx.getWeatherCacheHit({ lat, lng }, dateStr, hour);
    let data = cacheHit?.data || null;
    if (data) {
      ctx.rememberWeatherCacheHitForPoint(cacheHit, { lat, lng }, dateStr, hour);
      renderCard(data, 'ok');
      return;
    }

    // Show loading state, then fetch
    renderCard(null, 'loading');
    try {
      data = await ctx.weatherService.getWeatherAtPoint(lat, lng, dateStr, hour);
      ctx.setWeatherCacheData({ lat, lng }, dateStr, hour, data, { cacheKey });
      if (ctx.mapManager.isCursorWeatherPopupOpen?.()) renderCard(data, 'ok');
    } catch (err) {
      console.warn('Cursor weather fetch failed:', err.message);
      if (ctx.mapManager.isCursorWeatherPopupOpen?.()) renderCard(null, 'error');
    }
  }

  function _buildCursorWeatherCardHtml(lat, lng, dateStr, hour, data, status) {
    const val = (key) => {
      if (key === 'distance') return '—';
      if (key === 'coords') return formatCoords(lat, lng);
      if (data) return ctx.getCellValue(data, key, { lat, lng }); // GPS cursor has no elevation, so pt._ele will be undefined
      return '—';
    };
    const weatherStr = val('weather');
    const weatherParts = weatherStr.split(' ');
    const wIcon = (data && weatherParts[0]) || (status === 'loading' ? '⏳' : status === 'error' ? '⚠️' : '❓');
    const wDesc = (data && weatherParts.slice(1).join(' ')) || (status === 'loading' ? '取得天氣中…' : status === 'error' ? '取得失敗' : '—');
    const temp = val('temp');
    const title = 'GPS 游標';

    const accentColor = '#6366f1';
    const cardStyle = `--wc-accent: ${accentColor};`;
    const headerBg = 'rgba(99, 102, 241, 0.1)';
    const headerStyle = `background: ${headerBg};`;

    let html = `<div class="weather-card full cursor-weather-card" data-cursor-card="1" style="${cardStyle}">`;
    html += `<div class="wc-header" style="${headerStyle}">`;
    html += `<span class="wc-title">${title}</span>`;
    html += `<button class="wc-btn q-close" title="關閉">`;
    html += `<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill="currentColor"/></svg></button>`;
    html += `</div>`;

    html += `<div class="wc-body">`;
    const tempIcon = ctx.buildRowWindyIconHtml('temp', ctx.buildWindyUrl(lat, lng, dateStr, hour, 'temp'), 14);
    html += `<div class="wc-weather-main"><button class="wc-weather-icon q-weather-icon-close" type="button" title="關閉天氣卡" aria-label="關閉天氣卡">${ctx.buildWeatherRoundIconHtml(wIcon, 'wc-main-weather-icon')}</button><span class="wc-weather-desc">${wDesc}</span><span class="wc-weather-temp">${tempIcon}${temp}</span></div>`;

    html += buildWeatherCardViewToggleHtml(ctx.cursorCatchmentView);

    if (ctx.cursorCatchmentView) {
      html += `<div class="wc-catchment"></div>`;
    } else if (status === 'ok') {
      html += buildWeatherCardSectionHtml(ctx.WEATHER_CARD_TOP_STAT_ROWS, val, (layer) => ctx.buildWindyUrl(lat, lng, dateStr, hour, layer), 'wc-top-stats');
      html += buildWeatherCardMiddleHtml(val, (layer) => ctx.buildWindyUrl(lat, lng, dateStr, hour, layer));
      html += buildWeatherCardSectionHtml(ctx.WEATHER_CARD_BOTTOM_ROWS, val, (layer) => ctx.buildWindyUrl(lat, lng, dateStr, hour, layer), 'wc-bottom-facts');

      const windyUrl = ctx.buildWindyUrl(lat, lng, dateStr, hour);
      html += `<a class="wc-windy-btn" href="${windyUrl}" target="_blank" rel="noopener" title="在 Windy 開啟">`;
      html += `<img src="https://www.windy.com/favicon.ico" alt="Windy"><span>在 Windy 開啟</span>`;
      html += `</a>`;
    } else {
      html += `<div class="wc-info-grid"><div class="wc-info-item is-wide" style="grid-column: span 2;">`;
      html += `<span class="wc-info-label">坐標</span><span class="wc-info-value clickable-coords" data-coords="${formatCoords(lat, lng)}" title="點擊複製">${formatCoords(lat, lng)}</span>`;
      html += `</div></div>`;
    }

    html += `</div></div>`;
    return html;
  }

  function _bindCursorWeatherCardEvents(wrapper, lat, lng) {
    if (!wrapper) return;
    const closeCursorCard = () => {
      ctx.mapManager.closeCursorWeatherPopup();
      _resetCursorCatchment();
    };
    wrapper.querySelector('.q-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCursorCard();
    });
    wrapper.querySelector('.q-weather-icon-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCursorCard();
    });
    wrapper.querySelectorAll('.clickable-coords').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const text = e.currentTarget.dataset.coords || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        copyToClipboard(text, (ok) => ctx.showNotification(ok ? `已複製座標 ${text}` : '複製失敗', ok ? 'success' : 'error', 1500));
      });
    });

    // Weather ⇄ catchment view toggle for the GPS-cursor card.
    wrapper.querySelectorAll('.wc-view-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.disabled) return;
        const toCatch = btn.dataset.wcView === 'catchment';
        if (toCatch && !ctx.catchmentEnabled) return;
        if (toCatch === ctx.cursorCatchmentView) return;
        ctx.cursorCatchmentView = toCatch;
        if (!toCatch) clearCardCatchment('cursor');
        _rerenderCursorWeatherCard();
      });
    });

    if (ctx.cursorCatchmentView) {
      const container = wrapper.querySelector('.wc-catchment');
      const cardCtx = _cursorCardCtx;
      if (container && cardCtx) {
        if (ctx.catchmentPreloadEnabled || ctx.getCatchmentCacheHit(cardCtx.lat, cardCtx.lng)) {
          drawBasinOverlay('cursor', cardCtx.lat, cardCtx.lng, '#6366f1');   // basin on the map
        }
        renderCardCatchment({                                       // panel body
          key: 'cursor',
          semKey: null,   // GPS cursor is ephemeral — not remembered
          lat: cardCtx.lat,
          lng: cardCtx.lng,
          dateStr: cardCtx.dateStr,
          hour: cardCtx.hour,
          weatherVal: (k) => (cardCtx.data ? ctx.getCellValue(cardCtx.data, k, { lat: cardCtx.lat, lng: cardCtx.lng }) : '—'),
          container,
        });
      }
    }
  }

  function isWeatherCardBlankClickTarget(target, root) {
    if (!target?.closest || !root?.contains?.(target)) return false;
    if (!root.classList.contains('full')) return false;

    const contentOrControlSelector = [
      'button',
      'a',
      'input',
      'select',
      'textarea',
      '.clickable-coords',
      '.wc-title',
      '.wc-weather-icon',
      '.wc-weather-desc',
      '.wc-weather-temp',
      '.wc-info-item',
      '.wc-time-edit-wrap',
      '.wc-now-row',
      '.wc-view-toggle',
      '.wc-catchment',
      'details',
      'summary',
      '.wc-extra-details',
    ].join(',');
    const contentOrControl = target.closest(contentOrControlSelector);
    if (contentOrControl && root.contains(contentOrControl)) return false;

    return !!target.closest('.weather-card.full, .wc-header, .wc-body, .wc-weather-main, .wc-info-grid');
  }

  /** Bind click and touch events to the weather card DOM. */
  function _bindWeatherCardEvents(colIdx, wrapper) {
    const root = wrapper?.querySelector(`.weather-card`) || document.getElementById(`wc-root-${colIdx}`);
    if (!root) return;
    updateCompactWeatherMarquee(root);

    // Clicking the card highlights the point
    root.addEventListener('click', (e) => {
      // Requirement: Don't highlight when clicking inputs/selects in the card
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.target.closest('.clickable-coords')) return;
      const inTiledLayer = ctx._wcTiledMode || !!root.closest('.weather-card-tiled-layer');
      if (!inTiledLayer && isWeatherCardBlankClickTarget(e.target, root)) {
        e.stopPropagation();
        const targets = getWeatherCardInteractionIndices(colIdx, ctx._wcStates.get(colIdx) || 'full');
        setWeatherCardModeForTargets(targets, 'compact', colIdx);
        ctx.highlightPoint(colIdx, false, { centerMap: true });
        return;
      }
      ctx.highlightPoint(colIdx, false, inTiledLayer
        ? { centerFullCard: false, centerMap: true, scrollTiledCard: false }
        : { centerFullCard: true });
    });

    // Button clicks
    root.querySelector('.q-tile')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleWeatherCardTiledMode(colIdx);
    });
    root.querySelector('.q-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const targets = getWeatherCardInteractionIndices(colIdx, ctx._wcStates.get(colIdx) || 'compact');
      targets.forEach(idx => closeWeatherCard(idx, { centerAfterClose: idx === colIdx }));
    });
    root.querySelector('.q-weather-icon-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const targets = getWeatherCardInteractionIndices(colIdx, ctx._wcStates.get(colIdx) || 'compact');
      targets.forEach(idx => closeWeatherCard(idx, { centerAfterClose: idx === colIdx }));
    });
    root.querySelector('.q-toggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ctx._wcTiledMode && ctx._wcStates.get(colIdx) === 'full') {
        collapseFromTiledMode(colIdx);
        return;
      }
      const curMode = ctx._wcStates.get(colIdx) || 'compact';
      if (blockLockedCardExpand(colIdx, curMode)) return;
      const nextMode = curMode === 'compact' ? 'full' : 'compact';
      const targets = getWeatherCardInteractionIndices(colIdx, curMode);
      setWeatherCardModeForTargets(targets, nextMode, colIdx);
      ctx.highlightPoint(colIdx, false, { centerMap: nextMode === 'compact' });
    });
    root.querySelector('.q-prev')?.addEventListener('click', (e) => {
      e.stopPropagation();
      navigateWeatherCard(colIdx, -1);
    });
    root.querySelector('.q-next')?.addEventListener('click', (e) => {
      e.stopPropagation();
      navigateWeatherCard(colIdx, +1);
    });
    // Click to copy coordinates
    root.querySelectorAll('.clickable-coords').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const text = e.currentTarget.dataset.coords;
        if (!text) return;
        copyToClipboard(text, (ok) => ctx.showNotification(ok ? `已複製座標 ${text}` : '複製失敗', ok ? 'success' : 'error', 1500));
      });
    });

    let namePeekTimer = 0;
    const startNamePeek = () => {
      clearTimeout(namePeekTimer);
      namePeekTimer = setTimeout(() => ctx.showMainWaypointNamePeek(root), 650);
    };
    const cancelNamePeek = () => {
      clearTimeout(namePeekTimer);
      namePeekTimer = 0;
    };
    root.addEventListener('mousedown', startNamePeek);
    root.addEventListener('mouseup', cancelNamePeek);
    root.addEventListener('mouseleave', cancelNamePeek);

    // Sync changes back to the weather table
    root.querySelectorAll('.wc-date-input, .wc-time-select').forEach(el => {
      el.addEventListener('change', (e) => {
        e.stopPropagation();
        const container = document.getElementById('weather-table-container');
        if (!container) return;
        const isDate = e.target.classList.contains('wc-date-input');
        const tableInput = isDate
          ? container.querySelector(`.wt-th-date[data-idx="${colIdx}"] .wt-date-input`)
          : container.querySelector(`.wt-th-time[data-idx="${colIdx}"] .wt-time-select`);

        if (tableInput) {
          // Before changing, snapshot for delta shift logic if speed mode is on
          const th = container.querySelector(`.wt-th-date[data-idx="${colIdx}"]`);
          if (th) th.dataset.prevMs = String(ctx.colToMs(th));

          tableInput.value = e.target.value;
          ctx.handleWeatherTimeChange(colIdx);
          // Re-render card immediately so the user sees their changes (and eventually new weather data)
          _renderWeatherCard(colIdx);
        }
      });
    });

    const bindCardTimeAdjust = (selector, deltaMs) => {
      root.querySelector(selector)?.addEventListener('click', (e) => {
        e.stopPropagation();
        ctx.shiftWaypointTime(colIdx, deltaMs);
      });
    };
    bindCardTimeAdjust('.wc-adj-date-minus', -86400000);
    bindCardTimeAdjust('.wc-adj-date-plus', 86400000);
    bindCardTimeAdjust('.wc-adj-hour-minus', -3600000);
    bindCardTimeAdjust('.wc-adj-hour-plus', 3600000);

    // "Set to now" buttons — per-point, matching the ± buttons above.
    root.querySelector('.wc-adj-date-now')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setWeatherCardTimeToNow(colIdx, 'day');
    });
    root.querySelector('.wc-adj-hour-now')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setWeatherCardTimeToNow(colIdx, 'hour');
    });

    // Weather ⇄ catchment view toggle. Applies to the whole collective set (like
    // the card's expand/close), and the choice is remembered per card so it
    // reopens in the same view. Re-renders each target; the basin overlay is
    // drawn/cleared by the catchment fill below.
    root.querySelectorAll('.wc-view-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.disabled) return;
        const toCatch = btn.dataset.wcView === 'catchment';
        if (toCatch ? !ctx.catchmentDetailUnlocked(colIdx) : !ctx.weatherDetailUnlocked(colIdx)) return;
        if (toCatch === cardShowsCatchment(colIdx)) return;   // already in this view
        // Remember the choice for the whole collective set (so closed/compact cards
        // adopt it too), then re-render only the open cards via the safe refresh
        // path (raw _renderWeatherCard would close a momentarily-unloaded card).
        getWeatherCardInteractionIndices(colIdx).forEach((idx) => {
          setCatchmentViewMemory(idx, toCatch);
        });
        syncCatchmentBasins();   // draw/clear basins for the whole set (incl. compact/closed)
        ctx.refreshOpenWeatherCards();
        syncTiledToolbar();
      });
    });

    // If this full card is in catchment view, fill its panel (the basin overlay on
    // the map is handled separately by syncCatchmentBasins).
    if (cardShowsCatchment(colIdx)) {
      const container = root.querySelector('.wc-catchment');
      const info = _getWeatherCardData(colIdx);
      if (container && info?.pt) {
        renderCardCatchment({
          key: colIdx,
          semKey: ctx.getSemanticKey(info.pt),
          lat: info.pt.lat,
          lng: info.pt.lng,
          dateStr: info.dateStr,
          hour: info.hour,
          weatherVal: (k) => resolveCardWeatherValue(colIdx, info, k),
          container,
          detailed: ctx.catchmentDetailEnabledFor(info.pt),
          pt: info.pt,
        });
      }
    }

    // Touch gestures: swipe detection
    let _touchStartX = 0, _touchStartY = 0;
    let _touchStartTime = 0;

    root.addEventListener('touchstart', (e) => {
      const touch = e.touches[0];
      _touchStartX = touch.clientX;
      _touchStartY = touch.clientY;
      _touchStartTime = Date.now();
      startNamePeek();
    }, { passive: true });

    root.addEventListener('touchmove', cancelNamePeek, { passive: true });

    root.addEventListener('touchend', (e) => {
      cancelNamePeek();
      if (ctx._wcTiledMode || root.closest('.weather-card-tiled-layer')) return;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - _touchStartX;
      const dy = touch.clientY - _touchStartY;
      const dt = Date.now() - _touchStartTime;

      if (dt > 400) return;

      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const minSwipe = 40;

      if (absDx > absDy && absDx > minSwipe) {
        // Horizontal swipe
        if (dx < 0) {
          navigateWeatherCard(colIdx, +1);
        } else {
          navigateWeatherCard(colIdx, -1);
        }
      } else if (absDy > absDx && absDy > minSwipe) {
        // Vertical swipe
        if (dy < 0) {
          // Swipe up: cycle compact → full → tiled → compact
          cycleWeatherCardMode(colIdx);
        } else {
          // Swipe down: close
          const targets = getWeatherCardInteractionIndices(colIdx, ctx._wcStates.get(colIdx) || 'compact');
          targets.forEach(idx => closeWeatherCard(idx, { centerAfterClose: idx === colIdx }));
        }
      }
    }, { passive: false });
  }

  // Bind weather badge click callback on mapManager
  ctx.mapManager.onWeatherBadgeClick = (idx, isIntermediate) => {
    let targetColIdx = -1;
    if (isIntermediate) {
      targetColIdx = idx;
    } else {
      // waypoints use their waypoint index for badge click; map back to colIdx
      targetColIdx = ctx.weatherPoints.findIndex(p => p.isWaypoint && !p.isReturn && p.wpIndex === idx);
    }

    if (targetColIdx >= 0) {
      handleWeatherIconInteraction(targetColIdx);
    }
  };

  ctx.mapManager.onTiledWeatherCardActiveChange = (colIdx) => {
    ctx.highlightPoint(colIdx, false, { centerFullCard: false, centerMap: true, scrollTiledCard: false });
  };

  function syncTiledToolbar() {
    if (!ctx._wcTiledMode) return;
    const openCols = Array.from(ctx._wcStates.entries())
      .filter(([, m]) => m === 'full')
      .map(([i]) => i);
    const allCatchment = openCols.length > 0 && openCols.every((i) => cardShowsCatchment(i));
    const allWeather = openCols.length > 0 && openCols.every((i) => !cardShowsCatchment(i));
    const catchDisabled = !ctx.catchmentEnabled ? ' disabled' : '';
    const mainOnly = !!ctx.weatherTableCollapsed;
    const html = `
      <div class="wc-tiled-toolbar-group">
        <button type="button" class="wc-tiled-tool-btn is-accent" data-tiled-action="fetch-weather" title="${t('更新天氣')}">${t('更新天氣')}</button>
        <button type="button" class="wc-tiled-tool-btn is-accent" data-tiled-action="fetch-catchment" title="${t('取得集水區')}"${catchDisabled}>${t('取得集水區')}</button>
      </div>
      <div class="wc-tiled-toolbar-group">
        <span class="wc-tiled-tool-label">${t('日')}</span>
        <button type="button" class="wc-tiled-tool-btn is-compact" data-tiled-action="day-minus" title="${t('減少 1 天')}">-</button>
        <button type="button" class="wc-tiled-tool-btn" data-tiled-action="day-now" title="${t('設為今日')}">${t('今日')}</button>
        <button type="button" class="wc-tiled-tool-btn is-compact" data-tiled-action="day-plus" title="${t('增加 1 天')}">+</button>
      </div>
      <div class="wc-tiled-toolbar-group">
        <span class="wc-tiled-tool-label">${t('時')}</span>
        <button type="button" class="wc-tiled-tool-btn is-compact" data-tiled-action="hour-minus" title="${t('減少 1 小時')}">-</button>
        <button type="button" class="wc-tiled-tool-btn" data-tiled-action="hour-now" title="${t('設為現在')}">${t('現在')}</button>
        <button type="button" class="wc-tiled-tool-btn is-compact" data-tiled-action="hour-plus" title="${t('增加 1 小時')}">+</button>
      </div>
      <div class="wc-tiled-toolbar-group">
        <button type="button" class="wc-tiled-tool-btn${allWeather ? ' is-active' : ''}" data-tiled-action="view-weather" title="${t('全部天氣')}">${t('天氣')}</button>
        <button type="button" class="wc-tiled-tool-btn${allCatchment ? ' is-active' : ''}" data-tiled-action="view-catchment" title="${t('全部集水區')}"${catchDisabled}>${t('集水區')}</button>
      </div>
      <div class="wc-tiled-toolbar-group">
        <button type="button" class="wc-tiled-tool-btn${mainOnly ? ' is-active' : ''}" data-tiled-action="toggle-main-only" title="${mainOnly ? t('顯示全部') : t('只看主航點')}">${mainOnly ? t('只看主航點') : t('顯示全部')}</button>
        <button type="button" class="wc-tiled-tool-btn" data-tiled-action="close-tiled" title="${t('關閉並排')}">✕</button>
      </div>`;
    ctx.mapManager.setTiledWeatherCardToolbarHtml(html);
  }

  function getTiledAllEligibleIndices() {
    const mainOnly = !!ctx.weatherTableCollapsed;
    return ctx.weatherPoints
      .map((pt, i) => ({ pt, i }))
      .filter(({ pt, i }) => {
        if (!pt) return false;
        if (mainOnly && (!pt.isWaypoint || pt.isReturn)) return false;
        return hasLoadedWeatherCardInfo(i) && ctx.cardDetailUnlocked(i);
      })
      .map(({ i }) => i);
  }

  function openTiledWeatherCards({ view = null, pivotColIdx = -1 } = {}) {
    if (!Array.isArray(ctx.weatherPoints) || ctx.weatherPoints.length === 0) {
      ctx.showNotification('請先建立路線', 'warning', 1800);
      return false;
    }
    const targets = getTiledAllEligibleIndices();
    if (!targets.length) {
      ctx.showWeatherNotLoadedNotice();
      return false;
    }
    if (view === 'weather' || view === 'catchment') {
      const toCatch = view === 'catchment' && ctx.catchmentEnabled;
      targets.forEach((idx) => {
        if (!toCatch || ctx.catchmentDetailUnlocked(idx)) {
          setCatchmentViewMemory(idx, toCatch);
        }
      });
    }
    const pivot = (pivotColIdx >= 0 && targets.includes(pivotColIdx)) ? pivotColIdx : targets[0];
    const ok = enterWeatherCardTiledMode(pivot, { explicitTargets: targets });
    if (ok) syncTiledToolbar();
    return ok;
  }

  ctx.mapManager.onTiledWeatherCardToolbarAction = (action) => {
    switch (action) {
      case 'fetch-weather':
        ctx.fetchAllWeatherData({ force: true });
        break;
      case 'fetch-catchment':
        if (ctx.catchmentEnabled) ctx.fetchAllCatchmentData({ force: true });
        break;
      case 'day-minus':
        ctx.shiftAllDates(-1, 0);
        break;
      case 'day-plus':
        ctx.shiftAllDates(+1, 0);
        break;
      case 'day-now':
        ctx.shiftToNow('day');
        break;
      case 'hour-minus':
        ctx.shiftAllDates(0, -1);
        break;
      case 'hour-plus':
        ctx.shiftAllDates(0, +1);
        break;
      case 'hour-now':
        ctx.shiftToNow('hour');
        break;
      case 'view-weather':
      case 'view-catchment': {
        const toCatch = action === 'view-catchment';
        if (toCatch && !ctx.catchmentEnabled) return;
        const openCols = Array.from(ctx._wcStates.entries())
          .filter(([, m]) => m === 'full')
          .map(([i]) => i);
        openCols.forEach((idx) => {
          if (toCatch ? ctx.catchmentDetailUnlocked(idx) : ctx.weatherDetailUnlocked(idx)) {
            setCatchmentViewMemory(idx, toCatch);
          }
        });
        syncCatchmentBasins();
        ctx.refreshOpenWeatherCards();
        syncTiledToolbar();
        break;
      }
      case 'toggle-main-only': {
        ctx.toggleWeatherTableCollapsed();
        const targets = getTiledAllEligibleIndices();
        if (targets.length > 0) {
          const focus = resolveTiledFocusIdx();
          const pivot = targets.includes(focus) ? focus : targets[0];
          // Close cards outside new target set before re-entering
          Array.from(ctx._wcStates.keys()).forEach((idx) => {
            if (!targets.includes(idx)) closeWeatherCard(idx, { rememberMode: false });
          });
          enterWeatherCardTiledMode(pivot, { explicitTargets: targets });
        }
        syncTiledToolbar();
        break;
      }
      case 'close-tiled':
        collapseFromTiledMode();
        break;
    }
  };

  ctx.mapManager.onTiledWeatherCardBackdropClick = () => {
    if (ctx._wcTiledMode) collapseFromTiledMode();
  };



  return {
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
    openTiledWeatherCards,
    setWeatherCardModeForTargets,
    syncCatchmentBasins,
    syncTiledToolbar,
    syncWeatherCardTiledModeState,
  };
}
