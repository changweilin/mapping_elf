/**
 * Magic circle (star tool) controller and route header/library UI wiring.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import L from 'leaflet';
import { formatDistance } from '../modules/utils.js';
import { applyTranslations, t, translatePhrase } from '../modules/i18n.js';
import { platform } from '../platform/index.js';
import { categoryById } from '../modules/star/categories.js';
import { fetchPoisDetailed } from '../modules/star/overpass.js';
import { searchPlaces } from '../modules/star/placeSearch.js';
import { solveStarFromPoisSteps } from '../modules/star/solver.js';
import { maxAngleToleranceForMode, starLineSequencesForMode, starModeLabel } from '../modules/star/starPatterns.js';
import { MAGIC_DRAW_SHAPE_OPTIONS, getMagicDrawVariantOption, MAGIC_DRAW_VARIANT_OPTIONS } from '../modules/star/magicDraw.js';
import { MAGIC_SPEED_OPTIONS, ZODIAC_CONSTELLATIONS, getMagicAnimationOptions } from '../modules/star/magicCircle.js';
import { getCategoryGroups, loadStarSettings, loadStarToolState, normalizeStarSettings, saveStarSettings, saveStarToolState } from '../modules/star/starSettings.js';
import { makeRadiusBounds, makeStarBounds, renderMagicCircle, renderSearchContext } from '../modules/star/starLayers.js';

export function createStarToolController(ctx) {
  // =========== 魔法陣 (star tool) ===========
  // Pick a centre and a radius ring, pull POIs from Overpass, and let the solver
  // find the combination that best forms a star. The winning result is drawn as
  // an animated magic circle, and its vertices can be handed to route planning.
  //
  // All the maths/POI logic lives in src/modules/star/* (a 1:1 port of the
  // mapping_star project, verified bit-identical against the original); this
  // block is only the elf wiring — panel state, Leaflet groups, progress/cancel
  // and the route handoff.
  const starPanel = document.getElementById('star-panel');
  const btnStarTool = document.getElementById('btn-star-tool');
  const starCenterInput = document.getElementById('star-center-input');
  const starPlaceList = document.getElementById('star-place-list');
  const starCenterReadout = document.getElementById('star-center-readout');
  const starInnerInput = document.getElementById('star-inner-input');
  const starOuterInput = document.getElementById('star-outer-input');
  const starShapeSelect = document.getElementById('star-shape-select');
  const starVariantSelect = document.getElementById('star-variant-select');
  const starElementSelect = document.getElementById('star-element-select');
  const starStrategySelect = document.getElementById('star-strategy-select');
  const starToleranceInput = document.getElementById('star-tolerance-input');
  const starRotationInput = document.getElementById('star-rotation-input');
  const starCandidatesInput = document.getElementById('star-candidates-input');
  const starHexCellInput = document.getElementById('star-hexcell-input');
  const starHexCellRow = document.getElementById('star-hexcell-row');
  const starCategoryList = document.getElementById('star-category-list');
  const starCategoryCount = document.getElementById('star-category-count');
  const starResultBox = document.getElementById('star-result');
  const starResultIndexEl = document.getElementById('star-result-index');
  const starReadoutEl = document.getElementById('star-readout');
  const starSpeedSelect = document.getElementById('star-speed-select');
  const btnStarPlay = document.getElementById('btn-star-play');

  let starSettings = normalizeStarSettings(null);   // real values loaded on restore
  let starCenter = null;
  let starCenterName = '';
  let starPois = [];
  let starResults = [];
  let starResultIndex = 0;
  let starSolveRun = null;
  let starSolving = false;

  function cancelStarSolve() {
    if (starSolveRun) {
      const run = starSolveRun;
      starSolveRun = null;
      starSolving = false;
      run.cancelled = true;
      run.controller?.abort();
      ctx.unparkLoadRun(run);
      ctx.pausableLoadRuns.delete(run);
      run.busyTask?.end();
    }
  }
  let starPlaceAbort = null;
  let starContextLayer = null;
  let starMagicLayer = null;
  // Playback clock. CSS drives the animation itself (animation-play-state), so we
  // only track where the timeline stands, to re-render mid-animation without
  // snapping the circle back to frame zero.
  let starPlayback = 'playing';
  let starDirection = 'forward';
  let starTimelineDurationMs = 0;
  let starTimelineBaseMs = 0;      // position banked at the last pause
  let starTimelineStartedAt = 0;   // performance.now() when playback last started

  function starCurrentPositionMs() {
    if (starPlayback !== 'playing') return starTimelineBaseMs;
    const elapsed = (performance.now() - starTimelineStartedAt) * starSettings.magicSpeed;
    return Math.max(0, Math.min(starTimelineDurationMs, starTimelineBaseMs + elapsed));
  }

  function starBankPosition() {
    starTimelineBaseMs = starCurrentPositionMs();
    starTimelineStartedAt = performance.now();
  }

  function ensureStarLayers() {
    if (!starContextLayer) starContextLayer = L.layerGroup().addTo(ctx.mapManager.map);
    if (!starMagicLayer) starMagicLayer = L.layerGroup().addTo(ctx.mapManager.map);
  }

  function starSelectedResult() {
    return starResults[starResultIndex] || null;
  }

  function starGeometry() {
    const option = getMagicDrawVariantOption(starSettings.magicShape, starSettings.magicVariants[starSettings.magicShape]);
    return { pattern: option.geometryPattern, options: option.geometryOptions || {} };
  }

  // --- Panel population -------------------------------------------------------
  function populateStarSelects() {
    if (starShapeSelect && !starShapeSelect.options.length) {
      MAGIC_DRAW_SHAPE_OPTIONS.forEach(({ id, label }) => {
        starShapeSelect.add(new Option(translatePhrase(label), id));
      });
    }
    if (starElementSelect && !starElementSelect.options.length) {
      getMagicAnimationOptions(starSettings.mode).forEach(({ index, label }) => {
        starElementSelect.add(new Option(translatePhrase(label), String(index)));
      });
    }
    if (starSpeedSelect && !starSpeedSelect.options.length) {
      MAGIC_SPEED_OPTIONS.forEach((speed) => starSpeedSelect.add(new Option(`${speed}x`, String(speed))));
    }
    if (starCategoryList && !starCategoryList.childElementCount) {
      getCategoryGroups().forEach(([group, categories]) => {
        const wrap = document.createElement('div');
        wrap.className = 'star-category-group';
        const head = document.createElement('p');
        head.className = 'star-category-group-title';
        head.textContent = translatePhrase(group);
        wrap.appendChild(head);
        categories.forEach((category) => {
          const label = document.createElement('label');
          label.className = 'star-category-item';
          label.title = category.description;
          const box = document.createElement('input');
          box.type = 'checkbox';
          box.value = category.id;
          box.addEventListener('change', onStarCategoryToggle);
          const swatch = document.createElement('span');
          swatch.className = 'star-category-swatch';
          swatch.style.background = category.color;
          const text = document.createElement('span');
          text.textContent = translatePhrase(category.label);
          label.append(box, swatch, text);
          wrap.appendChild(label);
        });
        starCategoryList.appendChild(wrap);
      });
    }
  }

  // Variant labels are composed rather than translated whole: mapping_star bakes
  // numbers into them ("1 牡羊座", "k=4 (8瓣)"), which no phrase table can match.
  // Only the words go through i18n.
  function starVariantLabel(shape, option) {
    const opts = option.geometryOptions || {};
    if (shape === 'zodiac' && Number.isInteger(opts.zodiacIndex)) {
      const constellation = ZODIAC_CONSTELLATIONS[opts.zodiacIndex];
      return `${opts.zodiacIndex + 1} ${translatePhrase(constellation?.name || option.label)}`;
    }
    if (shape === 'rose' && Number.isFinite(opts.rosePetalFactor)) {
      const k = opts.rosePetalFactor;
      return k % 2 === 0 ? `k=${k} (${k * 2}${translatePhrase('瓣')})` : `k=${k}`;
    }
    if (shape === 'star') {
      const names = { '5': '五芒星', '6': '六芒星', '7': '七芒星', '8': '八芒星' };
      const name = names[option.id];
      return name ? `${option.id} (${translatePhrase(name)})` : translatePhrase(option.label);
    }
    if (shape === 'cross') {
      return `${option.label} (${translatePhrase('十字星')})`;
    }
    if (shape === 'bagua') {
      return `${option.label} (${translatePhrase('八卦圖')})`;
    }
    return translatePhrase(option.label);
  }

  function syncStarVariantSelect() {
    if (!starVariantSelect) return;
    const options = MAGIC_DRAW_VARIANT_OPTIONS[starSettings.magicShape] || [];
    starVariantSelect.replaceChildren();
    options.forEach((option) => starVariantSelect.add(new Option(starVariantLabel(starSettings.magicShape, option), option.id)));
    starVariantSelect.value = getMagicDrawVariantOption(starSettings.magicShape, starSettings.magicVariants[starSettings.magicShape]).id;
    starVariantSelect.disabled = options.length <= 1;
    // Which shape these options belong to. On a shape change the select still
    // holds the OLD shape's id until this runs, and reading it as the new shape's
    // variant would clobber that shape's saved choice with an invalid value.
    starVariantSelect.dataset.shape = starSettings.magicShape;
  }

  function syncStarControls() {
    populateStarSelects();
    if (starInnerInput) starInnerInput.value = String(starSettings.innerRadiusKm);
    if (starOuterInput) starOuterInput.value = String(starSettings.outerRadiusKm);
    if (starShapeSelect) starShapeSelect.value = starSettings.magicShape;
    if (starElementSelect) starElementSelect.value = String(starSettings.magicElement);
    if (starSpeedSelect) starSpeedSelect.value = String(starSettings.magicSpeed);
    if (starStrategySelect) starStrategySelect.value = starSettings.searchStrategy;
    if (starToleranceInput) {
      // The ceiling is half a slot and moves with the mode, so re-clamp the input
      // whenever the mode changes rather than only on read.
      starToleranceInput.max = String(maxAngleToleranceForMode(starSettings.mode));
      starToleranceInput.value = String(starSettings.angleToleranceDeg);
    }
    if (starRotationInput) starRotationInput.value = String(starSettings.rotationStepDeg);
    if (starCandidatesInput) starCandidatesInput.value = String(starSettings.candidatesPerSlot);
    if (starHexCellInput) starHexCellInput.value = String(starSettings.hexCellRadiusKm);
    if (starHexCellRow) starHexCellRow.classList.toggle('hidden', starSettings.searchStrategy !== 'honeycomb');
    syncStarVariantSelect();

    const selected = new Set(starSettings.categoryIds);
    starCategoryList?.querySelectorAll('input[type="checkbox"]').forEach((box) => {
      box.checked = selected.has(box.value);
    });
    if (starCategoryCount) starCategoryCount.textContent = `(${starSettings.categoryIds.length})`;
    syncStarCenterReadout();
  }

  function syncStarCenterReadout() {
    if (!starCenterReadout) return;
    if (!starCenter) {
      starCenterReadout.textContent = translatePhrase('尚未設定中心');
      return;
    }
    const coords = `${starCenter.lat.toFixed(5)}, ${starCenter.lng.toFixed(5)}`;
    // A coordinate search names the place after the coordinates themselves, which
    // would render as "25.033964, 121.564468 · 25.03396, 121.56447".
    const isCoordName = /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(starCenterName.trim());
    // Stored canonically (zh-TW for our own labels, verbatim for Nominatim
    // results) and translated on render — a translated string must never be what
    // gets persisted.
    starCenterReadout.textContent = starCenterName && !isCoordName
      ? `${translatePhrase(starCenterName)} · ${coords}`
      : coords;
  }

  function onStarCategoryToggle() {
    const ids = [...(starCategoryList?.querySelectorAll('input[type="checkbox"]:checked') || [])].map((b) => b.value);
    starSettings = normalizeStarSettings({ ...starSettings, categoryIds: ids.length ? ids : starSettings.categoryIds });
    if (!ids.length) {
      ctx.showNotification('請至少選擇一種目標類別', 'warning', 1800);
      syncStarControls();
      return;
    }
    if (starCategoryCount) starCategoryCount.textContent = `(${starSettings.categoryIds.length})`;
    saveStarSettings(starSettings);
  }

  // Read every control back into `starSettings` at once — normalizeStarSettings
  // owns all the clamping, so no caller has to know the individual limits.
  function readStarSettingsFromControls() {
    const shape = starShapeSelect?.value || starSettings.magicShape;
    // Only take the variant select when it was populated for THIS shape — right
    // after a shape change it still lists the previous shape's values.
    const variants = { ...starSettings.magicVariants };
    if (starVariantSelect && starVariantSelect.dataset.shape === shape) {
      variants[shape] = starVariantSelect.value;
    }
    const option = getMagicDrawVariantOption(shape, variants[shape]);
    const mode = Number(option?.mode) || (shape === 'cross' ? 4 : shape === 'bagua' ? 8 : starSettings.mode || 5);
    starSettings = normalizeStarSettings({
      ...starSettings,
      mode,
      innerRadiusKm: Number(starInnerInput?.value),
      outerRadiusKm: Number(starOuterInput?.value),
      angleToleranceDeg: Number(starToleranceInput?.value),
      rotationStepDeg: Number(starRotationInput?.value),
      candidatesPerSlot: Number(starCandidatesInput?.value),
      hexCellRadiusKm: Number(starHexCellInput?.value),
      searchStrategy: starStrategySelect?.value,
      magicShape: shape,
      magicVariants: variants,
      magicElement: Number(starElementSelect?.value),
      magicSpeed: Number(starSpeedSelect?.value),
    });
    saveStarSettings(starSettings);
    syncStarControls();
  }

  // --- Rendering --------------------------------------------------------------
  function renderStarContext() {
    if (!starContextLayer) return;
    const isConstellation = starSettings.magicShape === 'zodiac';
    renderSearchContext(starContextLayer, {
      center: starCenter,
      innerRadiusMeters: isConstellation ? 0 : starSettings.innerRadiusKm * 1000,
      outerRadiusMeters: starSettings.outerRadiusKm * 1000,
      pois: starPois,
      showRing: !!starCenter,
      onPoiClick: null,
    });
  }

  function renderStarMagic({ restart = false } = {}) {
    if (!starMagicLayer) return;
    const result = starSelectedResult();
    if (!result) {
      starMagicLayer.clearLayers();
      starResultBox?.classList.add('hidden');
      return;
    }
    if (restart) {
      starTimelineBaseMs = 0;
      starTimelineStartedAt = performance.now();
    }
    const geometry = starGeometry();
    const { durationMs } = renderMagicCircle(starMagicLayer, result, {
      elementIndex: starSettings.magicElement,
      geometryPattern: geometry.pattern,
      geometryOptions: geometry.options,
      speed: starSettings.magicSpeed,
      playback: starPlayback,
      direction: starDirection,
      positionMs: starCurrentPositionMs(),
    });
    starTimelineDurationMs = durationMs;
    renderStarReadout(result);
  }

  function renderStarReadout(result) {
    starResultBox?.classList.remove('hidden');
    if (starResultIndexEl) starResultIndexEl.textContent = `${starResultIndex + 1} / ${starResults.length}`;
    const row = (label, value) =>
      `<div class="mr-row"><span class="mr-label">${translatePhrase(label)}</span><span class="mr-value">${value}</span></div>`;
    const shapeTitle = result.patternName
      ? `${result.patternName} (${result.points.length} ${translatePhrase('星點')})`
      : translatePhrase(starModeLabel(result.mode));
    starReadoutEl.innerHTML = [
      row('星形', shapeTitle),
      row('平均半徑', formatDistance(result.radiusMeanMeters)),
      row('圓周誤差', formatDistance(result.radiusStdMeters)),
      row('角度偏差', `${result.angleErrorDeg.toFixed(1)}°`),
      row('中心偏移', formatDistance(result.centerErrorMeters)),
      `<div class="mr-section">${translatePhrase('頂點')}</div>`,
      // POI names come straight from OSM tags, which anybody can edit — escape.
      ...result.points.map((poi, i) =>
        `<div class="mr-row"><span class="mr-label">${i + 1}. ${ctx._escapeHtml(poi.name)}</span>`
        + `<span class="mr-value">${ctx._escapeHtml(translatePhrase(poi.categoryLabel))}</span></div>`),
    ].join('');
  }

  function setStarPlayback(playback) {
    if (playback === starPlayback) return;
    starBankPosition();
    starPlayback = playback;
    btnStarPlay?.setAttribute('aria-pressed', String(playback === 'playing'));
    btnStarPlay?.classList.toggle('active', playback === 'playing');
    renderStarMagic();
  }

  // --- Panel state ------------------------------------------------------------
  function setStarActive(active) {
    if (!starPanel) return;
    starPanel.classList.toggle('hidden', !active);
    btnStarTool?.setAttribute('aria-pressed', String(active));
    if (active) {
      ctx.updateMapCenterVariables();
      ctx.setMeasureActive(false);
      setShapeActive(false);
      ctx.closeFeaturePanels();
      ensureStarLayers();
      if (!starResults.length) {
        const targetWp = ctx.mapManager.getSelectedWaypoint?.() || ctx.mapManager.getRecentWaypoint?.();
        if (targetWp) {
          const idx = ctx.mapManager.highlightedWpIndex >= 0 ? ctx.mapManager.highlightedWpIndex : ctx.mapManager.waypoints.length - 1;
          const name = (typeof ctx.getWaypointLabel === 'function' ? ctx.getWaypointLabel(idx, targetWp[0], targetWp[1], ctx.mapManager.highlightedIsReturn) : '')
            || (typeof ctx.getEffectiveName === 'function' ? ctx.getEffectiveName(targetWp[0], targetWp[1]) : '')
            || '選取航點';
          setStarCenter({ lat: targetWp[0], lng: targetWp[1] }, name);
        }
      }
      syncStarControls();
      renderStarContext();
      renderStarMagic();
    } else {
      starContextLayer?.clearLayers();
      if (!starResults.length) {
        starMagicLayer?.clearLayers();
      }
    }
    saveStarToolStateNow();
    ctx.syncFeaturesMenuState();
  }

  function saveStarToolStateNow() {
    if (!ctx.toolStateRestored) return;
    saveStarToolState({
      open: !!starPanel && !starPanel.classList.contains('hidden'),
      center: starCenter,
      centerName: starCenterName,
    });
  }

  function clearStarTool() {
    starPois = [];
    starResults = [];
    starResultIndex = 0;
    starTimelineDurationMs = 0;
    starTimelineBaseMs = 0;
    starMagicLayer?.clearLayers();
    starResultBox?.classList.add('hidden');
    renderStarContext();
    saveStarToolStateNow();
  }

  function setStarCenter(center, name = '') {
    starCenter = center ? { lat: Number(center.lat), lng: Number(center.lng) } : null;
    starCenterName = name || '';
    syncStarCenterReadout();
    renderStarContext();
    saveStarToolStateNow();
    if (starCenter) {
      ctx.mapManager.map.fitBounds(makeRadiusBounds(starCenter, starSettings.outerRadiusKm * 1000), { padding: [40, 40] });
    }
  }

  // --- Place search -----------------------------------------------------------
  function hideStarPlaceList() {
    starPlaceList?.classList.add('hidden');
    if (starPlaceList) starPlaceList.replaceChildren();
  }

  function setStarCenterToRecentWaypoint() {
    hideStarPlaceList();
    const targetWp = ctx.mapManager.getSelectedWaypoint?.() || ctx.mapManager.getRecentWaypoint?.();
    if (targetWp) {
      const idx = ctx.mapManager.highlightedWpIndex >= 0 ? ctx.mapManager.highlightedWpIndex : ctx.mapManager.waypoints.length - 1;
      const name = (typeof ctx.getWaypointLabel === 'function' ? ctx.getWaypointLabel(idx, targetWp[0], targetWp[1], ctx.mapManager.highlightedIsReturn) : '')
        || (typeof ctx.getEffectiveName === 'function' ? ctx.getEffectiveName(targetWp[0], targetWp[1]) : '')
        || '選取航點';
      setStarCenter({ lat: targetWp[0], lng: targetWp[1] }, name);
    } else {
      ctx.showNotification('尚未建立任何航點', 'warning', 1800);
    }
  }

  async function runStarPlaceSearch() {
    const text = (starCenterInput?.value || '').trim();
    if (!text) { ctx.showNotification('請輸入地標、地址或座標', 'warning', 1800); return; }
    starPlaceAbort?.abort();
    const controller = new AbortController();
    starPlaceAbort = controller;
    try {
      const results = await searchPlaces(text, { signal: controller.signal });
      if (starPlaceAbort !== controller) return;   // superseded by a newer search
      if (results.length === 1) { hideStarPlaceList(); setStarCenter(results[0].center, results[0].label); return; }
      if (!starPlaceList) return;
      starPlaceList.replaceChildren();
      results.slice(0, 8).forEach((place) => {
        const item = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'star-place-item';
        // Nominatim display names are third-party data — build with text nodes.
        const name = document.createElement('strong');
        name.textContent = place.label;
        btn.appendChild(name);
        if (place.detail) {
          const detail = document.createElement('small');
          detail.textContent = place.detail;
          btn.appendChild(detail);
        }
        btn.addEventListener('click', () => { hideStarPlaceList(); setStarCenter(place.center, place.label); });
        item.appendChild(btn);
        starPlaceList.appendChild(item);
      });
      starPlaceList.classList.remove('hidden');
    } catch (err) {
      if (ctx.isAbortError(err) || starPlaceAbort !== controller) return;
      console.warn('Star place search failed:', err);
      ctx.showNotification(err.message || '地點搜尋失敗', 'warning', 2400);
    } finally {
      if (starPlaceAbort === controller) starPlaceAbort = null;
    }
  }

  // --- Search + solve ---------------------------------------------------------
  async function runStarSolve() {
    if (starSolving) return;
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    readStarSettingsFromControls();
    if (!starCenter) {
      const targetWp = ctx.mapManager.getSelectedWaypoint?.() || ctx.mapManager.getRecentWaypoint?.();
      if (targetWp) {
        const idx = ctx.mapManager.highlightedWpIndex >= 0 ? ctx.mapManager.highlightedWpIndex : ctx.mapManager.waypoints.length - 1;
        const name = (typeof ctx.getWaypointLabel === 'function' ? ctx.getWaypointLabel(idx, targetWp[0], targetWp[1], ctx.mapManager.highlightedIsReturn) : '')
          || (typeof ctx.getEffectiveName === 'function' ? ctx.getEffectiveName(targetWp[0], targetWp[1]) : '')
          || '選取航點';
        setStarCenter({ lat: targetWp[0], lng: targetWp[1] }, name);
      }
    }
    if (!starCenter) { ctx.showNotification('請先設定搜索中心', 'warning', 2000); return; }
    const categories = starSettings.categoryIds.map(categoryById).filter(Boolean);
    if (!categories.length) { ctx.showNotification('請至少選擇一種目標類別', 'warning', 2000); return; }

    ensureStarLayers();
    const settingsSnapshot = { ...starSettings, categoryIds: [...starSettings.categoryIds] };
    const centerSnapshot = { lat: starCenter.lat, lng: starCenter.lng };
    const geometrySnapshot = starGeometry();
    const isConstellation = settingsSnapshot.magicShape === 'zodiac';
    const outerM = settingsSnapshot.outerRadiusKm * 1000;
    const innerM = isConstellation ? 0 : settingsSnapshot.innerRadiusKm * 1000;
    const controller = new AbortController();
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: '魔法陣搜尋中',
      detail: '取得周邊地標...',
      progress: 0,
      // 'none': the star search is independent of the route, so it shows progress
      // (and 停止/取消) without freezing unrelated route editing.
      lockScope: 'none',
    });
    const run = { id: `star_${Date.now()}`, cancelled: false, paused: false, lockScope: 'none', _resume: null, busyTask, controller };
    starSolveRun = run;
    starSolving = true;
    ctx.registerPausableLoad(run);

    try {
      const { pois, warnings } = await fetchPoisDetailed(centerSnapshot, outerM, categories, innerM, {
        signal: controller.signal,
        onCategoryResult: (progress) => {
          busyTask.set({
            detail: `${translatePhrase('取得地標')} ${progress.completedCategories}/${progress.totalCategories} · ${progress.category.label}`,
            // busyTask progress is 0-100 (see updateRouteWeatherBusyOverlay's clamp).
            // The Overpass fetch owns the first 40% of the bar, the solve the rest.
            progress: (progress.completedCategories / Math.max(1, progress.totalCategories)) * 40,
          });
        },
      });
      if (run.cancelled) return;
      warnings.forEach((warning) => console.warn('Overpass:', warning));

      starPois = pois;
      renderStarContext();

      let patternNodes = null;
      let patternEdges = null;
      let patternName = null;

      if (isConstellation) {
        const zodiacIndex = geometrySnapshot.options?.zodiacIndex ?? 0;
        const constellation = ZODIAC_CONSTELLATIONS[zodiacIndex];
        if (constellation) {
          patternName = `${constellation.name} (${constellation.latinName})`;
          patternNodes = constellation.points.map((p, i) => ({
            id: `${constellation.id}-${i}`,
            x: p.x,
            y: p.y,
            weight: 1.0,
          }));
          patternEdges = constellation.lines.flatMap((line) =>
            line.slice(0, -1).map((from, idx) => ({ fromIndex: from, toIndex: line[idx + 1] }))
          );
        }
      }

      const minRequiredPois = patternNodes ? patternNodes.length : settingsSnapshot.mode;
      if (pois.length < minRequiredPois) {
        ctx.showNotification(
          patternNodes
            ? `周邊地標不足以構成${patternName}，請放大半徑或增加類別`
            : '周邊地標不足以構成星形，請放大半徑或增加類別',
          'warning',
          3000
        );
        ctx.emitTestEvent('star-solve-empty', { poiCount: pois.length });
        return;
      }

      const iterator = solveStarFromPoisSteps(pois, {
        mode: patternNodes ? patternNodes.length : settingsSnapshot.mode,
        center: centerSnapshot,
        radiusMeters: outerM,
        innerRadiusMeters: innerM,
        maxResults: settingsSnapshot.maxResults,
        angleToleranceDeg: settingsSnapshot.angleToleranceDeg,
        candidatesPerSlot: settingsSnapshot.candidatesPerSlot,
        rotationStepDeg: settingsSnapshot.rotationStepDeg,
        searchStrategy: settingsSnapshot.searchStrategy,
        hexCellRadiusMeters: settingsSnapshot.hexCellRadiusKm * 1000,
        patternNodes,
        patternEdges,
        patternName,
      });

      // The solver is a synchronous generator; drive it in slices so the progress
      // bar paints and 停止/取消 stay responsive on long searches.
      //
      // The overlay is repainted on the SAME ~60/s cadence as the yield, not once
      // per stage: a default 五芒星 sweep is ~144 stages, and repainting on every
      // one of them costs more than the search itself on a slow device.
      let step = iterator.next();
      let lastYield = performance.now();
      while (!step.done) {
        if (performance.now() - lastYield > 16) {
          busyTask.set({ detail: step.value.label, progress: 40 + step.value.progress * 60 });
          await new Promise((resolve) => setTimeout(resolve, 0));
          await ctx.waitIfLoadPaused(run);
          lastYield = performance.now();
        }
        if (run.cancelled) return;
        step = iterator.next();
      }

      const foundResults = step.value || [];
      if (!foundResults.length) {
        ctx.showNotification('找不到符合條件的星形組合，請放寬角度容差或半徑', 'warning', 3000);
        ctx.emitTestEvent('star-solve-empty', { poiCount: pois.length });
        return;
      }

      starResults = foundResults;
      starResultIndex = 0;

      setStarPlaybackSilently('playing');
      renderStarMagic({ restart: true });
      ctx.mapManager.map.fitBounds(makeStarBounds(starResults[0]), { padding: [50, 50] });
      ctx.showNotification(`已找到 ${starResults.length} 個魔法陣`, 'success', 2400);
      ctx.emitTestEvent('star-solved', {
        resultCount: starResults.length,
        poiCount: pois.length,
        mode: settingsSnapshot.mode,
        pointCount: starResults[0].points.length,
      });
    } catch (err) {
      if (ctx.isAbortError(err) || run.cancelled) return;
      console.warn('Star solve failed:', err);
      ctx.showNotification(err.message || '魔法陣搜尋失敗', 'error', 3200);
    } finally {
      starSolving = false;
      ctx.pausableLoadRuns.delete(run);
      if (starSolveRun === run) starSolveRun = null;
      busyTask.end();
    }
  }

  function setStarPlaybackSilently(playback) {
    starPlayback = playback;
    starTimelineBaseMs = 0;
    starTimelineStartedAt = performance.now();
    btnStarPlay?.setAttribute('aria-pressed', String(playback === 'playing'));
    btnStarPlay?.classList.toggle('active', playback === 'playing');
  }

  // The star selects and the category checklist carry translated text inside
  // generated options, which applyTranslations() (data-i18n attributes only)
  // cannot reach — so drop and rebuild them on a language switch.
  function refreshStarToolLanguage() {
    // Nothing to re-translate until the panel has been opened once — the controls
    // do not exist yet, and building them here would undo that saving.
    if (!starPanel || starPanel.classList.contains('hidden')) return;
    starShapeSelect?.replaceChildren();
    starElementSelect?.replaceChildren();
    starCategoryList?.replaceChildren();
    syncStarControls();
    const result = starSelectedResult();
    if (result) renderStarReadout(result);
  }

  // Boot restore. Only the user's own inputs come back (settings, centre, panel
  // open state) — the POIs and the solved star are recomputed on demand, exactly
  // like 量測工具 recomputes its readout.
  //
  // The controls themselves (5 selects plus 19 translated category rows) are NOT
  // built here: setStarActive(true) builds them on first open, and most sessions
  // never open this tool. Doing it at boot added measurable startup work for
  // everyone and delayed the point where the map accepts its first click.
  function restoreStarToolState() {
    starSettings = loadStarSettings();
    const saved = loadStarToolState();
    starCenter = saved.center;
    starCenterName = saved.centerName;
    if (saved.open) setStarActive(true);
  }

  // --- Wiring -----------------------------------------------------------------
  btnStarTool?.addEventListener('click', () => {
    const opening = starPanel?.classList.contains('hidden');
    if (opening) { ctx.setMeasureActive(false); setShapeActive(false); }   // shared map corner
    setStarActive(opening);
    ctx.closeRadialMenu();
  });
  document.getElementById('btn-star-close')?.addEventListener('click', () => setStarActive(false));
  document.getElementById('btn-star-clear')?.addEventListener('click', clearStarTool);
  document.getElementById('btn-star-solve')?.addEventListener('click', () => { void runStarSolve(); });
  document.getElementById('btn-star-search-place')?.addEventListener('click', () => { void runStarPlaceSearch(); });
  document.getElementById('btn-star-center-waypoint')?.addEventListener('click', setStarCenterToRecentWaypoint);
  document.getElementById('btn-star-center-map')?.addEventListener('click', () => {
    const c = ctx.mapManager.map.getCenter();
    hideStarPlaceList();
    setStarCenter({ lat: c.lat, lng: c.lng }, '地圖中心');   // canonical; translated on render
  });
  starCenterInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); void runStarPlaceSearch(); }
  });

  [starShapeSelect, starVariantSelect, starElementSelect, starStrategySelect,
    starInnerInput, starOuterInput, starToleranceInput, starRotationInput, starCandidatesInput, starHexCellInput]
    .forEach((el) => el?.addEventListener('change', () => {
      readStarSettingsFromControls();
      renderStarContext();
      renderStarMagic({ restart: true });
    }));

  starSpeedSelect?.addEventListener('change', () => {
    starBankPosition();
    readStarSettingsFromControls();
    renderStarMagic();
  });

  btnStarPlay?.addEventListener('click', () => {
    setStarPlayback(starPlayback === 'playing' ? 'paused' : 'playing');
  });
  document.getElementById('btn-star-rewind')?.addEventListener('click', () => {
    starDirection = starDirection === 'reverse' ? 'forward' : 'reverse';
    setStarPlaybackSilently('playing');
    renderStarMagic({ restart: true });
  });
  document.getElementById('btn-star-prev')?.addEventListener('click', () => {
    if (starResults.length < 2) return;
    starResultIndex = (starResultIndex - 1 + starResults.length) % starResults.length;
    renderStarMagic({ restart: true });
  });
  document.getElementById('btn-star-next')?.addEventListener('click', () => {
    if (starResults.length < 2) return;
    starResultIndex = (starResultIndex + 1) % starResults.length;
    renderStarMagic({ restart: true });
  });
  const btnStarExportGpx = document.getElementById('btn-star-export-gpx');
  const btnStarToRoute = document.getElementById('btn-star-to-route');
  [btnStarExportGpx, btnStarToRoute].forEach((btn) => {
    btn?.addEventListener('click', () => { void exportStarRouteGpx(); });
  });

  // --- 魔法陣 → 匯出 GPX ------------------------------------------------------
  // Visit order comes from the star's own line sequence (starLineSequencesForMode),
  // so the route traces the figure the user watched being drawn rather than the
  // solver's slot order. Modes whose figure is several disjoint strokes (六芒星 =
  // two triangles, 八卦圖 = ring + diagonals) flatten to first-visit order: every
  // vertex once, in an order that still follows the drawing.
  function starVisitOrder(mode, pointCount, patternEdges = null) {
    const order = [];
    const seen = new Set();
    if (Array.isArray(patternEdges) && patternEdges.length > 0) {
      patternEdges.forEach((edge) => {
        [edge.fromIndex, edge.toIndex].forEach((index) => {
          if (Number.isInteger(index) && index >= 0 && index < pointCount && !seen.has(index)) {
            seen.add(index);
            order.push(index);
          }
        });
      });
    } else {
      starLineSequencesForMode(mode).flat().forEach((index) => {
        if (index < 0 || index >= pointCount || seen.has(index)) return;
        seen.add(index);
        order.push(index);
      });
    }
    // Defensive: a sequence that somehow misses a vertex must not silently drop it.
    for (let i = 0; i < pointCount; i += 1) if (!seen.has(i)) order.push(i);
    return order;
  }

  async function exportStarRouteGpx() {
    const result = starSelectedResult();
    if (!result) { ctx.showNotification('請先搜尋並繪製魔法陣', 'warning', 2000); return; }

    const order = starVisitOrder(result.mode, result.points.length, result.patternEdges);
    const points = order.map((index) => result.points[index]);
    if (points.length < 2) { ctx.showNotification('魔法陣頂點不足以匯出 GPX', 'warning', 2000); return; }

    try {
      const { GpxExporter } = await ctx.ensureRouteExporters();
      const wpData = points.map((poi, i) => ({
        lat: poi.lat,
        lng: poi.lng,
        label: poi.name || `星點 ${i + 1}`,
        isWaypoint: true,
        isReturn: false,
      }));
      const loopPoints = points.map((poi) => [poi.lat, poi.lng]);
      if (loopPoints.length > 0) {
        loopPoints.push([loopPoints[0][0], loopPoints[0][1]]);
      }

      ctx.showNotification('正在以 OSM 真實路網規劃魔法陣軌跡...', 'info', 1500);
      let routeCoords = null;
      try {
        const realRoute = await ctx.routeEngine.getRoute(loopPoints);
        if (Array.isArray(realRoute) && realRoute.length >= 2) {
          routeCoords = realRoute;
        }
      } catch (err) {
        console.warn('Star real OSM route planning failed, falling back to star lines:', err);
      }
      if (!routeCoords || routeCoords.length < 2) {
        routeCoords = loopPoints;
      }
      const shapeTitle = result.patternName || starModeLabel(result.mode) || 'MagicCircle';
      const cleanTitle = shapeTitle.replace(/[^\w\u4e00-\u9fa5]/g, '_');
      const radiusStr = Math.round(result.radiusMeanMeters || (starSettings.outerRadiusKm * 1000) || 0);
      const filename = `MagicCircle_${cleanTitle}_${radiusStr}m`;
      const gpxXml = GpxExporter.generate(wpData, routeCoords, [], filename, { includeWeather: false });
      await platform.shareFile(GpxExporter.createDownloadPayload(gpxXml, `${filename}.gpx`));
      ctx.showNotification('已匯出 GPX 檔案', 'success');
      ctx.emitTestEvent('star-gpx-exported', {
        waypointCount: points.length,
        mode: result.mode,
        order,
      });
    } catch (err) {
      console.error('Star GPX export failed:', err);
      ctx.showNotification('匯出 GPX 失敗', 'error');
    }
  }

  function pickRouteFile() {
    return platform.pickFile({
      accept: '.gpx,.kml,.melmap,.zip',
      inputElement: ctx.gpxFileInput,
    });
  }

  function setRouteLibraryTab(name = 'saved') {
    const tabName = ['saved', 'offline', 'import'].includes(name) ? name : 'saved';
    document.querySelectorAll('[data-route-library-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.routeLibraryTab === tabName);
    });
    document.querySelectorAll('.route-library-tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `route-library-tab-${tabName}`);
    });
  }

  function openRouteLibrary(tabName = 'saved') {
    if (!ctx.sidePanel.classList.contains('open')) ctx.sidePanel.classList.add('open');
    const section = document.getElementById('file-management-section');
    const header = document.getElementById('file-management-toggle-header');
    const body = document.getElementById('file-management-body');
    body?.classList.remove('collapsed');
    header?.classList.remove('collapsed');
    section?.scrollIntoView({ block: 'nearest' });
    setRouteLibraryTab(tabName);
    ctx.updateRouteLibraryCurrent();
    ctx.renderFavoritesList();
  }

  document.querySelectorAll('[data-route-library-tab]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      setRouteLibraryTab(btn.dataset.routeLibraryTab);
    });
  });

  ctx.btnExportGpx.addEventListener('click', ctx.openExportModal);
  ctx.btnImportGpx.addEventListener('click', pickRouteFile);
  ctx.btnResetDefaults?.addEventListener('click', () => {
    if (confirm('確定要全部回到預設值嗎？這將會清除目前的設置並重啟頁面。')) {
      ctx.resetToDefaults();
    }
  });
  ctx.gpxFileInput.addEventListener('change', ctx.importFile);

  function syncRouteHeaderButtons() {
    const busy = ctx.isRouteWeatherBusy();
    if (ctx.btnReplanRoute) {
      ctx.btnReplanRoute.disabled = busy || !ctx.importedTrackMode;
    }
    if (ctx.btnReverseReplanRoute) {
      ctx.btnReverseReplanRoute.disabled = busy || ctx.mapManager.waypoints.length < 2;
    }
    ctx.updateRouteLibraryCurrent();
  }

  function prepareImportedTrackForRouteReplan() {
    if (!ctx.importedTrackMode) return;

    const toRemove = [];
    for (let i = 0; i < ctx.mapManager.waypoints.length; i++) {
      const meta = ctx.importedWaypointMeta[i];
      const label = meta?.label || "";
      if (/\s*[↺↻↩]$|\s*\(回程\)$/.test(label)) {
        toRemove.push(i);
      }
    }

    ctx.importedTrackMode = false;
    ctx.importedIntermediatePoints = [];
    ctx.importedWaypointMeta = [];
    ctx.clearImportedTrackSession();
    syncTrackModeUI();
    ctx.mapManager.clearRoute();

    const cb = ctx.mapManager.onWaypointChange;
    ctx.mapManager.onWaypointChange = () => { };
    try {
      for (let i = toRemove.length - 1; i >= 0; i--) {
        ctx.mapManager.removeWaypoint(toRemove[i]);
      }
    } finally {
      ctx.mapManager.onWaypointChange = cb;
    }

    for (let i = 0; i < ctx.mapManager.waypoints.length; i++) {
      const [lat, lng] = ctx.mapManager.waypoints[i];
      const key = ctx._geocodeKey(lat, lng);
      if (ctx.waypointCustomNames[key]) {
        const old = ctx.waypointCustomNames[key];
        ctx.waypointCustomNames[key] = old.replace(/\s*[↺↻↩]$/, '').trim();
      }
    }
    try { localStorage.setItem(ctx.LS_CUSTOM_NAMES_KEY, JSON.stringify(ctx.waypointCustomNames)); } catch (_) { }
  }

  /** Sync route header controls for imported-track and route-busy state. */
  function syncTrackModeUI() {
    const busy = ctx.isRouteWeatherBusy();
    syncRouteHeaderButtons();

    // Freeze route and pace parameter inputs when in imported track mode (except replan/reverse/clear)
    const freezeSelectors = [
      '.nav-mode-row input',
      '.segment-interval-row input',
      '.segment-interval-row select',
      '.route-mode-selector input',
      '#route-section .pace-check-opt input',
      '#pace-params-panel input',
      '#pace-params-panel select'
    ];

    const frozen = !!ctx.importedTrackMode;
    document.querySelectorAll(freezeSelectors.join(',')).forEach(el => {
      el.disabled = frozen;
    });

    // Also freeze search result buttons if they exist
    document.querySelectorAll('.search-result-add').forEach(btn => {
      btn.disabled = frozen;
    });

    // Sync frozen state to map manager
    if (ctx.mapManager) {
      ctx.mapManager.setFrozen(frozen || busy);
    }

    // Visual dimming for frozen sections
    const frozenContainers = [
      '.nav-mode-row',
      '.segment-interval-row',
      '.route-mode-selector',
      '#route-section .pace-checks-row',
      '#pace-params-panel'
    ];
    document.querySelectorAll(frozenContainers.join(',')).forEach(c => {
      c.classList.toggle('is-frozen', frozen);
    });

    ctx._updateHistoryButtons();
  }

  ctx.btnReplanRoute?.addEventListener('click', () => {
    if (ctx.isRouteWeatherBusy()) {
      ctx.showRouteWeatherBusyNotice();
      return;
    }
    prepareImportedTrackForRouteReplan();
    ctx.onWaypointsChanged(ctx.mapManager.waypoints);
    ctx.showNotification('重新規劃路線中…', 'info', 1500);
  });

  ctx.btnReverseReplanRoute?.addEventListener('click', () => {
    if (ctx.isRouteWeatherBusy()) {
      ctx.showRouteWeatherBusyNotice();
      return;
    }
    prepareImportedTrackForRouteReplan();
    if (ctx.mapManager.waypoints.length < 2) {
      ctx.onWaypointsChanged(ctx.mapManager.waypoints);
      ctx.showNotification('至少需 2 個航點才能反向重新規劃', 'warning');
      return;
    }
    ctx.mapManager.reverseWaypoints();
    ctx.showNotification('航點已反向排序，重新規劃路線中…', 'info', 1500);
  });

  ctx.btnClearRoute.addEventListener('click', () => {
    if (ctx.isRouteWeatherBusy()) {
      ctx.showRouteWeatherBusyNotice();
      return;
    }
    ctx.importedTrackMode = false;
    ctx.importedIntermediatePoints = [];
    ctx.importedWaypointMeta = [];
    ctx.clearImportedTrackSession();
    syncTrackModeUI();
    ctx._wcStates.clear();
    ctx._wcTiledMode = false;
    ctx._wcTiledAutoOpenedCols.clear();
    ctx.mapManager.setWeatherCardTiledMode(false);
    ctx.mapManager.closeWeatherPopup();
    ctx.mapManager.clearMapCursor();
    ctx.mapManager.clearWaypoints();
    ctx.mapManager.clearIntermediateMarkers();
    ctx.elevationProfile.clear();
    ctx.resetStats();
    ctx.weatherPoints = [];
    ctx.setCurrentRouteData([], []);
    ctx.lastWaypoints = [];
    ctx.pendingNewWaypointIndex = null;
    ctx.waypointCumDistM = [];
    delete window._pendingGpxDates;
    Object.keys(ctx.waypointCustomNames).forEach(k => delete ctx.waypointCustomNames[k]);
    localStorage.removeItem(ctx.LS_CUSTOM_NAMES_KEY);
    Object.keys(ctx.waypointPlaceNames).forEach(k => delete ctx.waypointPlaceNames[k]);
    localStorage.removeItem(ctx.LS_GEOCODE_KEY);
    localStorage.removeItem(ctx.LS_WAYPOINTS_KEY);
    localStorage.removeItem(ctx.LS_WAYPOINT_IDS_KEY);
    const _wc = document.getElementById('weather-table-container');
    if (_wc) _wc.innerHTML = '<div class="weather-empty-state"><p>完成規劃路線後點擊「更新天氣」</p></div>';
    ctx.hideAlternatives();
    ctx.showNotification('路線已清除', 'info');
  });

  ctx.btnUndo.addEventListener('click', () => ctx.historyUndo());
  ctx.btnMapUndo?.addEventListener('click', () => ctx.historyUndo());
  ctx.btnRedo?.addEventListener('click', () => ctx.historyRedo());

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const tag = t?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || t?.isContentEditable) return;

    const k = (e.key || '').toLowerCase();

    // Weather Card Keyboard Controls (Arrow keys)
    // Operates on the highlighted weather card/point if open, or the first open card found.
    const highlightedTh = document.querySelector('#weather-table-container .wt-col-head.wt-col-highlight');
    const highlightedColIdx = highlightedTh ? parseInt(highlightedTh.dataset.idx) : -1;
    let activeColIdx = -1;
    if (highlightedColIdx !== -1 && ctx._wcStates.has(highlightedColIdx)) {
      activeColIdx = highlightedColIdx;
    } else if (ctx._wcStates.size > 0) {
      activeColIdx = ctx._wcStates.keys().next().value;
    }

    if (activeColIdx !== -1) {
      if (k === 'escape' && ctx._wcTiledMode) {
        e.preventDefault();
        ctx.exitWeatherCardTiledMode(activeColIdx);
        return;
      }
      if (k === 'arrowleft') {
        e.preventDefault();
        ctx.navigateWeatherCard(activeColIdx, -1);
        return;
      }
      if (k === 'arrowright') {
        e.preventDefault();
        ctx.navigateWeatherCard(activeColIdx, 1);
        return;
      }
      if (k === 'arrowup') {
        e.preventDefault();
        ctx.cycleWeatherCardMode(activeColIdx);
        return;
      }
      if (k === 'arrowdown') {
        e.preventDefault();
        if (ctx._wcTiledMode) {
          const autoOpened = new Set(ctx._wcTiledAutoOpenedCols);
          const fullCols = Array.from(ctx._wcStates.entries())
            .filter(([, m]) => m === 'full')
            .map(([i]) => i);
          fullCols.forEach(idx => ctx.closeWeatherCard(idx, {
            centerAfterClose: idx === activeColIdx,
            rememberMode: idx === activeColIdx || !autoOpened.has(idx),
          }));
          return;
        }
        const targets = ctx.getWeatherCardInteractionIndices(activeColIdx, ctx._wcStates.get(activeColIdx) || 'compact');
        targets.forEach(idx => ctx.closeWeatherCard(idx, { centerAfterClose: idx === activeColIdx }));
        return;
      }
    }

    // Undo/Redo/Search (requires Ctrl/Meta)
    if (!(e.ctrlKey || e.metaKey)) return;
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); ctx.historyUndo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); ctx.historyRedo(); }
  });



  return {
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
  };
}
