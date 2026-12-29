/**
 * Pace unit conversion, calibration, activity applicability, and
 * weather-table pace/time-interval synchronization controller.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import {
  DEFAULT_PACE_PARAMS,
  computeCalibrationFromTracks,
  defaultSpeed,
  formatDuration,
  summarizeImportedTrackForCalibration,
} from '../modules/paceEngine.js';
import { getLanguage, translatePhrase } from '../modules/i18n.js';
import { platform } from '../platform/index.js';
import { appStore } from './appStore.js';

export function createPaceController(ctx) {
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
      formatPlaceholder: (speedKmh) => (ctx.SHANHE_BASE / speedKmh).toFixed(2),
    },
  };

  /** Convert km/h → displayed value in current unit */
  function kmhToDisplayForUnit(v, unit = ctx.paceUnit) {
    return unit === 'shanhe' ? +(ctx.SHANHE_BASE / v).toFixed(2)
      : unit === 'minkm' ? +(60 / v).toFixed(1)
        : +v.toFixed(2);
  }

  /** Convert displayed value → km/h */
  function displayToKmhForUnit(v, unit = ctx.paceUnit) {
    return unit === 'shanhe' ? ctx.SHANHE_BASE / v
      : unit === 'minkm' ? 60 / v
        : v;
  }

  function formatKmhForUnit(v, unit = ctx.paceUnit) {
    return unit === 'shanhe' ? (ctx.SHANHE_BASE / v).toFixed(2)
      : unit === 'minkm' ? (60 / v).toFixed(1)
        : v.toFixed(2);
  }

  const kmhToDisplay = (v) => kmhToDisplayForUnit(v);
  const displayToKmh = (v) => displayToKmhForUnit(v);

  function getPaceUnitInputSettings(unit = ctx.paceUnit) {
    return PACE_UNIT_INPUT_SETTINGS[unit] || PACE_UNIT_INPUT_SETTINGS.kmh;
  }

  function formatFlatPacePlaceholder(speedKmh, unit = ctx.paceUnit) {
    const speed = Number(speedKmh);
    if (!Number.isFinite(speed) || speed <= 0) return '—';
    return getPaceUnitInputSettings(unit).formatPlaceholder(speed);
  }

  function applyFlatPaceInputConstraints(input = ctx.paceFlatInput, unit = ctx.paceUnit) {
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

  function syncPaceStoreSlice() {
    appStore.patch('pace', {
      unit: ctx.paceUnit,
      activity: ctx.speedActivity,
      calibrationEnabled: !!ctx.paceCalibration?.enabled,
      calibrationFactor: Number(ctx.paceCalibration?.factor) || 1,
      calibrationTrackCount: Array.isArray(ctx.paceCalibration?.tracks) ? ctx.paceCalibration.tracks.length : 0,
    });
  }

  function syncCalibrationIntoPaceParams() {
    ctx.paceParams = {
      ...DEFAULT_PACE_PARAMS,
      ...ctx.paceParams,
      calibrationEnabled: !!ctx.paceCalibration.enabled,
      calibrationFactor: Number(ctx.paceCalibration.factor) || 1,
    };
  }

  function savePaceCalibration() {
    ctx.paceCalibration = {
      enabled: !!ctx.paceCalibration.enabled,
      factor: Number(ctx.paceCalibration.factor) || 1,
      tracks: (ctx.paceCalibration.tracks || []).slice(0, 5),
    };
    localStorage.setItem(ctx.LS_PACE_CALIBRATION_KEY, JSON.stringify(ctx.paceCalibration));
    syncCalibrationIntoPaceParams();
    localStorage.setItem(ctx.LS_PACE_PARAMS_KEY, JSON.stringify(ctx.paceParams));
    syncPaceStoreSlice();
    ctx.bumpPaceVersion();
  }

  function formatCalibrationTrackSummary(track) {
    const distKm = ((track.distanceM || 0) / 1000).toFixed(1);
    const est = formatDuration(track.estimatedH || 0, getLanguage());
    return `${distKm} km · +${Math.round(track.ascentM || 0)} m / -${Math.round(track.descentM || 0)} m · ${translatePhrase('預估')} ${est}`;
  }

  function syncPaceCalibrationUI() {
    if (ctx.paceCalibrationEnable) ctx.paceCalibrationEnable.checked = !!ctx.paceCalibration.enabled;
    if (ctx.paceCalibrationFactor) {
      ctx.paceCalibrationFactor.textContent = `個人校正 ×${(Number(ctx.paceCalibration.factor) || 1).toFixed(2)}`;
      ctx.paceCalibrationFactor.classList.toggle('disabled', !ctx.paceCalibration.enabled);
    }
    if (!ctx.paceCalibrationList) return;
    const tracks = ctx.paceCalibration.tracks || [];
    if (tracks.length === 0) {
      ctx.paceCalibrationList.innerHTML = '<div class="pace-calibration-empty">尚未載入校正軌跡</div>';
      return;
    }
    ctx.paceCalibrationList.innerHTML = tracks.map((track, idx) => `
      <div class="pace-calibration-item" data-idx="${idx}">
        <div class="pace-calibration-main">
          <div class="pace-calibration-name">${ctx._escapeHtml(track.name || `Track ${idx + 1}`)}</div>
          <div class="pace-calibration-meta">${ctx._escapeHtml(formatCalibrationTrackSummary(track))}</div>
        </div>
        <label class="pace-calibration-hours">
          <span>實際</span>
          <input type="number" min="0.1" step="0.1" value="${track.actualHours ?? ''}" data-calibration-hours="${idx}" placeholder="小時">
        </label>
        <button type="button" class="btn-secondary pace-calibration-remove" data-calibration-remove="${idx}">移除</button>
      </div>
    `).join('');

    ctx.paceCalibrationList.querySelectorAll('[data-calibration-hours]').forEach(input => {
      input.addEventListener('change', () => {
        const idx = parseInt(input.dataset.calibrationHours);
        const val = parseFloat(input.value);
        if (ctx.paceCalibration.tracks[idx]) {
          ctx.paceCalibration.tracks[idx].actualHours = Number.isFinite(val) && val > 0 ? val : null;
          savePaceCalibration();
        }
      });
    });
    ctx.paceCalibrationList.querySelectorAll('[data-calibration-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.calibrationRemove);
        ctx.paceCalibration.tracks.splice(idx, 1);
        savePaceCalibration();
        syncPaceCalibrationUI();
        updateTimeStat();
        ctx.updateIntermediateMarkers();
        ctx.renderWeatherPanel();
      });
    });
  }

  async function parseCalibrationFile(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    const text = await platform.readFileAsText(file);
    const { GpxExporter, KmlExporter } = await ctx.ensureRouteExporters();
    let result;
    if (ext === 'gpx') result = GpxExporter.parse(text);
    else if (ext === 'kml') result = KmlExporter.parse(text);
    else throw new Error('Unsupported calibration file');
    const summary = summarizeImportedTrackForCalibration(
      result,
      null,
      ctx.speedActivity || 'hiking',
      { ...ctx.paceParams, calibrationEnabled: false, calibrationFactor: 1 }
    );
    return {
      id: `cal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      ...summary,
    };
  }

  async function loadPaceCalibrationFiles(files) {
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    const incoming = Array.from(files || []).filter(file => /\.(gpx|kml)$/i.test(file.name));
    if (incoming.length === 0) {
      ctx.showNotification('請選擇 GPX 或 KML 軌跡', 'warning');
      return;
    }
    const remainingSlots = Math.max(0, 5 - (ctx.paceCalibration.tracks?.length || 0));
    if (remainingSlots <= 0) {
      ctx.showNotification('最多只能保留 5 條校正軌跡', 'warning');
      return;
    }
    const selected = incoming.slice(0, remainingSlots);
    if (incoming.length > selected.length) ctx.showNotification('已達 5 條上限，只載入前幾條軌跡', 'warning');

    // Each file is read, parsed and summarised (distance/ascent/pace) — seconds
    // apiece on a long track. Display-only ('none'): calibration tracks are
    // separate data from the current route, so editing stays free.
    const busyTask = ctx.beginRouteWeatherBusyTask({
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
          ctx.showNotification(`校正軌跡讀取失敗：${file.name}`, 'error');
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
      ctx.paceCalibration.tracks = [...(ctx.paceCalibration.tracks || []), ...loaded].slice(0, 5);
      savePaceCalibration();
      syncPaceCalibrationUI();
      ctx.showNotification(`已載入 ${loaded.length} 條校正軌跡`, 'success');
    }
  }

  function computeAndApplyPaceCalibration() {
    const result = computeCalibrationFromTracks(ctx.paceCalibration.tracks || []);
    if (result.count === 0) {
      ctx.showNotification('請先為至少一條校正軌跡輸入實際耗時', 'warning');
      return;
    }
    ctx.paceCalibration.factor = result.factor;
    ctx.paceCalibration.enabled = true;
    savePaceCalibration();
    syncPaceCalibrationUI();
    updateTimeStat();
    ctx.updateIntermediateMarkers();
    ctx.renderWeatherPanel();
    const clipNote = result.clipped ? '，倍率已限制在 0.6–1.8' : '';
    ctx.showNotification(`個人校正已更新：×${result.factor.toFixed(2)}${clipNote}`, result.clipped ? 'warning' : 'success');
  }

  /** Sync placeholder and input constraints to current unit */
  function updateFlatPlaceholder() {
    if (!ctx.paceFlatInput) return;
    const body = parseFloat(ctx.paceBodyWeight?.value) || 70;
    const pack = parseFloat(ctx.pacePackWeight?.value) || 0;
    const spdKmh = defaultSpeed(ctx.speedActivity, body, pack);
    applyFlatPaceInputConstraints(ctx.paceFlatInput, ctx.paceUnit);
    setDynamicPlaceholder(ctx.paceFlatInput, formatFlatPacePlaceholder(spdKmh, ctx.paceUnit));
  }

  function shouldShowTimeStat() {
    return ctx.speedIntervalMode || ctx.segmentIntervalKm > 0 || ['driving', 'motorcycle'].includes(ctx.speedActivity);
  }

  function syncRouteSpeedLimitOffsetUI() {
    const isMotor = ['motorcycle', 'driving'].includes(ctx.routeEngine.mode);
    const routeSpeedRow = document.getElementById('route-speed-limit-row');
    if (routeSpeedRow) {
      routeSpeedRow.style.display = isMotor ? 'flex' : 'none';
    }
    const paceSpeedOffsetField = document.getElementById('pace-speed-limit-offset-field');
    if (paceSpeedOffsetField) {
      paceSpeedOffsetField.style.display = isMotor ? '' : 'none';
    }
    const offset = ctx.paceParams.speedLimitOffsetKmH ?? 0;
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
    ctx.paceParams = {
      ...ctx.paceParams,
      speedLimitOffsetKmH: offset,
    };
    localStorage.setItem(ctx.LS_PACE_PARAMS_KEY, JSON.stringify(ctx.paceParams));
    ctx.bumpPaceVersion();
    syncRouteSpeedLimitOffsetUI();
    updateTimeStat();
    ctx.updateIntermediateMarkers();
    ctx.renderWeatherPanel();
  }

  function shouldShowEnergyStats() {
    return !['driving', 'motorcycle'].includes(ctx.speedActivity);
  }

  function syncPaceActivityApplicabilityUi() {
    const showEnergy = shouldShowEnergyStats();
    const showTime = shouldShowTimeStat();
    const active = ctx.speedIntervalMode || ctx.segmentIntervalKm > 0;
    const paceLoadRow = document.getElementById('pace-load-row');
    const paceFatigueField = document.getElementById('pace-fatigue-field');
    if (paceLoadRow) paceLoadRow.style.display = showEnergy ? '' : 'none';
    if (paceFatigueField) paceFatigueField.style.display = showEnergy ? '' : 'none';
    syncRouteSpeedLimitOffsetUI();
    if (ctx.statTimeCard) ctx.statTimeCard.style.display = showTime ? '' : 'none';
    if (ctx.paceRestRow) {
      ctx.paceRestRow.style.display = showEnergy && ctx.paceFatigueLevelEl?.value !== 'none' ? '' : 'none';
    }
    if (ctx.statKcalCard) ctx.statKcalCard.style.display = active && showEnergy ? '' : 'none';
    if (ctx.statIntakeCard) ctx.statIntakeCard.style.display = active && showEnergy ? '' : 'none';
    if (!showEnergy) {
      if (ctx.statKcal) ctx.statKcal.textContent = '—';
      if (ctx.statIntake) ctx.statIntake.textContent = '—';
    }
  }

  function applySpeedActivity(nextActivity, options = {}) {
    const {
      convertFlatPace = true,
      persist = true,
      syncSelect = true,
    } = options;
    const normalized = ctx.normalizeSpeedActivity(nextActivity);
    const previousActivity = ctx.normalizeSpeedActivity(ctx.speedActivity);
    const changed = normalized !== previousActivity;

    if (changed && convertFlatPace) {
      const rawDisplay = parseFloat(ctx.paceFlatInput?.value);
      if (ctx.paceFlatInput && !isNaN(rawDisplay) && ctx.paceFlatInput.value !== '') {
        const currentKmh = displayToKmhForUnit(rawDisplay);
        const body = parseFloat(ctx.paceBodyWeight?.value) || 70;
        const pack = parseFloat(ctx.pacePackWeight?.value) || 0;
        const prevDefault = defaultSpeed(previousActivity, body, pack);
        const newDefault = defaultSpeed(normalized, body, pack);
        if (prevDefault > 0) {
          const newKmh = +(currentKmh / prevDefault * newDefault).toFixed(2);
          ctx.paceFlatInput.value = formatKmhForUnit(newKmh);
          ctx.paceParams = { ...ctx.paceParams, flatPaceKmH: newKmh };
          localStorage.setItem(ctx.LS_PACE_PARAMS_KEY, JSON.stringify(ctx.paceParams));
        }
      }
    }

    ctx.speedActivity = normalized;
    if (syncSelect) {
      const speedActivityEl = document.getElementById('speed-activity-select');
      if (speedActivityEl) speedActivityEl.value = ctx.speedActivity;
    }
    if (persist) localStorage.setItem(ctx.LS_SPEED_ACTIVITY_KEY, ctx.speedActivity);
    if (changed) {
      syncPaceStoreSlice();
      ctx.bumpPaceVersion();
    }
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

  // =========== Pace / Speed Interval ===========

  /** Compute total travel time and calorie stats for the current route. */
  function updateTimeStat() {
    const showTime = shouldShowTimeStat();
    if (ctx.statTimeCard) ctx.statTimeCard.style.display = showTime ? '' : 'none';
    if (!showTime || !ctx.statTime) return;
    const pts = ctx.elevationProfile.points;
    const elevs = ctx.elevationProfile.elevations;
    const dists = ctx.elevationProfile.distances;
    if (!pts || pts.length < 2 || !elevs.length) {
      ctx.statTime.textContent = '—';
      if (ctx.statKcal) ctx.statKcal.textContent = '—';
      if (ctx.statIntake) ctx.statIntake.textContent = '—';
      ctx.updateRouteLibraryCurrent();
      return;
    }
    const pace = ctx.getPaceComputation(elevs, dists);
    const times = pace.times;
    const totalH = times[times.length - 1] || 0;
    ctx.statTime.textContent = formatDuration(totalH, getLanguage());

    if (!shouldShowEnergyStats()) {
      if (ctx.statKcal) ctx.statKcal.textContent = '—';
      if (ctx.statIntake) ctx.statIntake.textContent = '—';
      syncPaceActivityApplicabilityUi();
      ctx.updateRouteLibraryCurrent();
      return;
    }

    const trip = pace.trip;
    if (ctx.statKcal) ctx.statKcal.textContent = `${trip.kcalExpended.toLocaleString()} kcal`;
    if (ctx.statIntake) ctx.statIntake.textContent = `${trip.kcalSuggested.toLocaleString()} kcal`;
    syncPaceActivityApplicabilityUi();
    ctx.updateRouteLibraryCurrent();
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
    const pts = ctx.weatherPoints;
    for (let i = idx + direction; i >= 0 && i < pts.length; i += direction) {
      if (pts[i]?.isWaypoint) return i;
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
    const pts = ctx.weatherPoints;
    if (!container || pts.length === 0) return;

    // 1. Identify anchor: Highlighted col OR col 0
    const highlightedTh = container.querySelector('.wt-col-head.wt-col-highlight');
    let anchorIdx = 0;
    if (highlightedTh) {
      anchorIdx = parseInt(highlightedTh.dataset.idx);
    }

    const anchorPt = pts[anchorIdx];
    const anchorDate = container.querySelector(`.wt-th-date[data-idx="${anchorIdx}"] .wt-date-input`)?.value;
    const hsSelect = container.querySelector(`.wt-th-time[data-idx="${anchorIdx}"] .wt-time-select`);
    const anchorHour = parseInt(hsSelect?.value ?? '8');
    const anchorElapsedH = anchorPt._elapsedH || 0;

    if (!anchorDate) {
      ctx.showNotification('請先設定基準航點的日期', 'warning');
      return;
    }

    // 2. Cascade to all points
    pts.forEach((pt, i) => {
      // We update every point (waypoint or interval) to match the global pace timeline
      const deltaH = (pt._elapsedH || 0) - anchorElapsedH;
      const { date, hour } = addHoursToDateTime(anchorDate, anchorHour, deltaH);

      const di = container.querySelector(`.wt-th-date[data-idx="${i}"] .wt-date-input`);
      const hs = container.querySelector(`.wt-th-time[data-idx="${i}"] .wt-time-select`);

      if (di) di.value = date;
      if (hs) hs.value = String(hour);
    });

    // 3. Sync and Save
    ctx.saveWeatherSettings();
    ctx.refreshWindyLinks();
    ctx.fetchAllWeatherData({ force: false });

    // Refresh weather cards if any are open
    if (ctx._wcStates) {
      ctx._wcStates.forEach((mode, colIdx) => ctx._renderWeatherCard(colIdx));
    }

    const label = anchorPt.label || (anchorPt.isWaypoint ? `航點 ${anchorPt.wpIndex + 1}` : '副航點');
    ctx.showNotification(`已依據「${label}」重置配速時間`, 'success');
    ctx.historyRecord();
  }

  /**
   * When speed mode is ON, cascade column 0's date/time to all other columns
   * using each point's _elapsedH.
   */
  function cascadeWeatherTimes() {
    const pts = ctx.weatherPoints;
    if (!ctx.speedIntervalMode || pts.length === 0) return;
    const container = document.getElementById('weather-table-container');
    if (!container) return;

    const saved = ctx.loadWeatherSettings();
    const col0 = ctx.getSavedCol(pts[0], 0, saved);

    let anchorDate = col0?.date || container.querySelector('.wt-th-date[data-idx="0"] .wt-date-input')?.value || '';
    let anchorHour = parseInt(col0?.hour ?? container.querySelector('.wt-th-time[data-idx="0"] .wt-time-select')?.value ?? '8');
    let anchorElapsedH = 0;
    if (!anchorDate) return;

    pts.forEach((pt, i) => {
      if (i === 0) return;

      const sv = ctx.getSavedCol(pt, i, saved);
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
   *
   * @param {boolean} [fromWP] - true = anchor each interval from its closest
   *   preceding waypoint (perSegmentMode ON, or any manual-edit cascade).
   *   false (default when perSegmentMode OFF) = anchor from col-0 so all
   *   times are continuous from trip start.
   */
  function cascadeIntervalTimes(fromWP = ctx.perSegmentMode) {
    const container = document.getElementById('weather-table-container');
    if (!container) return;
    const pts = ctx.weatherPoints;
    const startDate = container.querySelector('.wt-th-date[data-idx="0"] .wt-date-input')?.value || '';
    const startHour = parseInt(container.querySelector('.wt-th-time[data-idx="0"] .wt-time-select')?.value ?? '8');
    if (!startDate) return;

    pts.forEach((pt, i) => {
      if (pt.isWaypoint) return;

      let anchorDate = startDate;
      let anchorHour = startHour;
      let anchorElapsedH = 0;
      if (fromWP) {
        for (let j = i - 1; j >= 0; j--) {
          if (pts[j]?.isWaypoint) {
            anchorDate = container.querySelector(`.wt-th-date[data-idx="${j}"] .wt-date-input`)?.value || startDate;
            anchorHour = parseInt(container.querySelector(`.wt-th-time[data-idx="${j}"] .wt-time-select`)?.value ?? String(startHour));
            anchorElapsedH = pts[j]._elapsedH || 0;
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
    if (!ctx.strictLinearMode) return;
    const container = document.getElementById('weather-table-container');
    if (!container) return;
    const pts = ctx.weatherPoints;
    const N = pts.length;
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
      const pt = pts[i];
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
    if (!ctx.strictLinearMode) return;
    const container = document.getElementById('weather-table-container');
    if (!container) return;
    const pts = ctx.weatherPoints;
    const heads = Array.from(container.querySelectorAll('.wt-th-date'));
    for (const th of heads) {
      const i = parseInt(th.dataset.idx, 10);
      if (!Number.isFinite(i) || i <= 0) continue;
      const pt = pts[i];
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
    const pts = ctx.weatherPoints;

    pts.forEach((pt, i) => {
      const locked = !pt?.isWaypoint;
      const thDate = container.querySelector(`.wt-th-date[data-idx="${i}"]`);
      const thTime = container.querySelector(`.wt-th-time[data-idx="${i}"]`);
      if (!thDate || !thTime) return;

      let canMinusDay = !locked;
      const canPlus = !locked;

      if (ctx.strictLinearMode && !locked && i > 0) {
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
    ctx.refreshWeatherDateDisplays(container);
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
    const pts = ctx.weatherPoints;
    let anchorEntry = null;
    if (container && anchorIdx != null && pts[anchorIdx]?.isWaypoint) {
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
    ctx.saveWeatherSettings();
    cascadeWeatherTimes();
    if (anchorEntry?.date) {
      const di = container.querySelector(`.wt-th-date[data-idx="${anchorIdx}"] .wt-date-input`);
      const hs = container.querySelector(`.wt-th-time[data-idx="${anchorIdx}"] .wt-time-select`);
      if (di) di.value = anchorEntry.date;
      if (hs) hs.value = String(anchorEntry.hour);
    }
    enforceTimeOrdering();
  }

  return {
    addHoursToDateTime,
    applyFlatPaceInputConstraints,
    applySpeedActivity,
    cascadeIntervalTimes,
    cascadeWeatherTimes,
    colToMs,
    computeAndApplyPaceCalibration,
    displayToKmh,
    displayToKmhForUnit,
    enforceTimeOrdering,
    findAdjacentWaypointIndex,
    flashPaceActivitySync,
    formatCalibrationTrackSummary,
    formatFlatPacePlaceholder,
    formatKmhForUnit,
    getPaceUnitInputSettings,
    getWeatherDateHead,
    kmhToDisplay,
    kmhToDisplayForUnit,
    loadPaceCalibrationFiles,
    onSpeedLimitOffsetChange,
    parseCalibrationFile,
    resetPaceToAnchor,
    savePaceCalibration,
    setColToMs,
    setDynamicPlaceholder,
    shouldShowEnergyStats,
    shouldShowTimeStat,
    syncCalibrationIntoPaceParams,
    syncIntervalTimes,
    syncIntervalTimesFromWP,
    syncPaceActivityApplicabilityUi,
    syncPaceCalibrationUI,
    syncPaceWeatherTimes,
    syncRouteSpeedLimitOffsetUI,
    updateDateConstraints,
    updateFlatPlaceholder,
    updateTimeStat,
    updateWeatherTimeAdjustButtons,
  };
}
