/**
 * Detailed catchment table controller (bottom-panel view).
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import { fetchHydroData, computeHydroIndicators, computeGeometryRows } from '../modules/catchmentHydro.js';
import { formatElevation } from '../modules/utils.js';

export function createCatchmentTableController(ctx) {
  // =========== Detailed Catchment Table (bottom-panel view) ===========
  // A read-only table mirroring the detailed-weather table's look (same
  // .weather-table classes + per-waypoint column widths aligned to the chart X
  // axis): one column per visible weather point, rows = 集水區 terrain + hydrology
  // indicators. Cell values come from the shared 集水區 cache (savedCatchmentCells);
  // fetchAllCatchmentData backfills missing ones under the busy/progress overlay.

  // Row plan: label + which saved-cells array (terrain|hydro) + index within it.
  const CATCHMENT_TABLE_ROWS = [
    ...ctx.CATCHMENT_TERRAIN_LABELS.map((label, i) => ({ label, section: 'terrain', i })),
    ...ctx.CATCHMENT_HYDRO_LABELS.map((label, i) => ({ label, section: 'hydro', i })),
  ];

  // Detailed catchment is kept COLUMN-IDENTICAL to detailed weather (同調): same
  // visible set — primary waypoints + 副航點 (intermediate points) + return legs —
  // and it inherits the weather table's collapse state (which drops to main
  // waypoints only). Each column is still a cache-first per-point DEM read, so the
  // batch loader's progress bar + 300 ms spacing carry a long 副航點-heavy load.
  function getCatchmentColumnIndices() {
    const indices = ctx.weatherPoints
      .map((_, i) => i)
      .filter((i) => ctx.catchmentDetailEnabledFor(ctx.weatherPoints[i]));
    const activeIndices = indices.length > 0 ? indices : ctx.weatherPoints.map((_, i) => i);
    if (!ctx.weatherTableCollapsed) return activeIndices;
    const main = activeIndices.filter(i => ctx.weatherPoints[i]?.isWaypoint && !ctx.weatherPoints[i]?.isReturn);
    return main.length > 0 ? main : activeIndices;
  }

  // Column layout matching the weather table's look (voronoi widths over the chosen
  // waypoint columns → the same proportional spread across the panel width).
  function computeCatchmentColumnLayout() {
    const positions = ctx.computeWeatherPointPositions();
    const visibleIndices = getCatchmentColumnIndices();
    const visiblePositions = visibleIndices.map(i => positions[i]);
    const visibleN = visibleIndices.length;
    const voronoi = visiblePositions.map((p, i) => {
      const left = i === 0 ? p : (p - visiblePositions[i - 1]) / 2;
      const right = i === visibleN - 1 ? (1 - p) : (visiblePositions[i + 1] - p) / 2;
      return left + right;
    });
    const panelW = document.getElementById('bottom-panel')?.offsetWidth || window.innerWidth;
    const labelW = ctx.weatherTableCollapsed ? 36 : 68;
    const minColW = ctx.weatherTableCollapsed ? 30 : 110;
    const dataW = ctx.weatherTableCollapsed ? visibleN * minColW : Math.max(panelW - labelW, visibleN * minColW);
    const colWidths = voronoi.map(v => Math.max(v * dataW, minColW));
    return { labelW, colWidths, visibleIndices, firstReturnIdx: ctx.weatherPoints.findIndex(pt => pt.isReturn) };
  }

  // Saved-cell value (HTML, may carry a risk chip) for a catchment row/column, or '…'.
  function catchmentTableCellHtml(pt, row) {
    const saved = ctx.getSavedCatchmentCells(ctx.getSemanticKey(pt));
    if (ctx.isSettledCatchmentReadout(saved)) {
      const arr = row.section === 'terrain' ? saved.terrain : saved.hydro;
      if (Array.isArray(arr) && arr[row.i] != null) return arr[row.i];
    }
    return '…';
  }

  function buildCatchmentFetchControlHtml() {
    return `<th class="wt-label-cell wt-th">
        <button class="wt-ctrl-fetch" data-action="fetch-catchment" title="取得集水區">
          <svg class="wt-ctrl-fetch-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5C8.2 6.7 5.5 10 5.5 13.4a6.5 6.5 0 0 0 13 0C18.5 10 15.8 6.7 12 2.5z" fill="currentColor"/></svg>
          <span>取得集水區</span>
        </button>
      </th>`;
  }

  // Read-only per-column date+hour line (mirrors the weather table's time header,
  // without editors). Reflects each column's live schedule (weather-table DOM → saved).
  function buildCatchmentScheduleRowHtml(visibleIndices, firstReturnIdx, saved) {
    let html = `<tr class="wt-header-row wt-header-row-time"><th class="wt-label-cell wt-th"><span class="wt-catch-sched-head">時間</span></th>`;
    visibleIndices.forEach((colIdx) => {
      const pt = ctx.weatherPoints[colIdx];
      const thClass = ctx.buildWeatherColumnClassNames(pt, colIdx, firstReturnIdx, 'wt-col-head wt-th');
      const sched = ctx.getWeatherPointSchedule(pt, colIdx, saved);
      const txt = sched?.date
        ? `${sched.date.slice(5).replace('-', '/')} ${String(sched.hour ?? 8).padStart(2, '0')}:00`
        : '—';
      html += `<th class="${thClass}" data-idx="${colIdx}"><span class="wt-catch-sched">${txt}</span></th>`;
    });
    return `${html}</tr>`;
  }

  function buildCatchmentDataRowHtml(row, visibleIndices, firstReturnIdx) {
    let html = `<tr><td class="wt-label-cell wt-td"${ctx.wcTipAttr(row.label)}>${row.label}</td>`;
    visibleIndices.forEach((colIdx) => {
      const pt = ctx.weatherPoints[colIdx];
      const tdClass = ctx.buildWeatherDataColumnClassNames(pt, colIdx, firstReturnIdx, 'wt-data-cell wt-td');
      const cellStyle = !pt.isWaypoint ? ' style="opacity: 0.8;"' : '';
      html += `<td class="${tdClass}" data-cat-col="${colIdx}" data-cat-section="${row.section}" data-cat-i="${row.i}"${cellStyle}>`
        + `<span class="wt-cell-value">${catchmentTableCellHtml(pt, row)}</span></td>`;
    });
    return `${html}</tr>`;
  }

  function renderCatchmentPanel() {
    const container = document.getElementById('catchment-table-container');
    if (!container) return;
    if (!Array.isArray(ctx.weatherPoints) || ctx.weatherPoints.length === 0) {
      container.innerHTML = '<div class="weather-empty-state"><p>完成規劃路線後點擊「取得集水區」</p></div>';
      return;
    }
    premarkFlatCatchmentPoints();
    const { labelW, colWidths, visibleIndices, firstReturnIdx } = computeCatchmentColumnLayout();
    const saved = ctx.loadWeatherSettings();

    // Column-collapse toggle (shared weatherTableCollapsed state) — parity with the
    // weather table, so the user can drop to 主航點-only columns from catchment view too.
    let html = ctx.buildWeatherCollapseButton();
    html += `<table class="weather-table catchment-table${ctx.weatherTableCollapsed ? ' is-collapsed' : ''}">`;
    html += ctx.buildWeatherColgroupHtml(labelW, colWidths);
    html += '<thead>';
    html += `<tr class="wt-header-row wt-header-row-label">${buildCatchmentFetchControlHtml()}`;
    visibleIndices.forEach((colIdx, visiblePos) => {
      html += ctx.buildWeatherLabelHeaderCellHtml(ctx.weatherPoints[colIdx], colIdx, visiblePos, firstReturnIdx);
    });
    html += `</tr>`;
    html += buildCatchmentScheduleRowHtml(visibleIndices, firstReturnIdx, saved);
    html += '</thead><tbody>';
    // 水文資訊 off → the 水文 rows are neither rendered nor computed, so the table is
    // 區域-only. The cell writers below key off `data-cat-section`, so the missing rows
    // simply have no cells to fill; no other call site needs to know.
    const hydroOn = ctx.catchmentHydroEnabled();
    CATCHMENT_TABLE_ROWS
      .filter((row) => hydroOn || row.section !== 'hydro')
      .forEach((row) => { html += buildCatchmentDataRowHtml(row, visibleIndices, firstReturnIdx); });
    html += '</tbody></table>';
    if (hydroOn) html += `<div class="ct-disclaimer catchment-table-note">水文指標為粗略估算，僅供參考</div>`;
    container.innerHTML = html;
  }

  let isCatchmentFetching = false;
  let activeCatchmentFetchRun = null;
  let catchmentFetchRunSeq = 0;

  function isCatchmentFetchRunCancelled(run) {
    return !run || run.cancelled || run.signal?.aborted || activeCatchmentFetchRun !== run;
  }

  function cancelCatchmentFetchForRouteReplan() {
    if (!activeCatchmentFetchRun || activeCatchmentFetchRun.cancelled) return;
    activeCatchmentFetchRun.cancelled = true;
    activeCatchmentFetchRun.controller?.abort();
    ctx.unparkLoadRun(activeCatchmentFetchRun);   // wake a paused loop so it can unwind
  }

  let catchmentAutoFetchTimeout = 0;
  let catchmentReadNoticeAt = 0;

  // Hint shown when the catchment view has missing data but the read is currently
  // restricted — a route re-plan / weather load owns the edit lock, or a batch just
  // came back empty (network / API-quota limited). Throttled like the other notices.
  function showCatchmentReadRestrictedNotice(kind = 'busy') {
    const now = Date.now();
    if (now - catchmentReadNoticeAt < 1500) return;
    catchmentReadNoticeAt = now;
    const msg = kind === 'failed'
      ? '集水區資訊讀取受限，請稍後再試'
      : '資料處理中，集水區資訊將於完成後自動載入';
    ctx.showNotification(msg, 'warning', 2400);
  }

  // Parity with weather's weatherCellsMatchSchedule: a saved 集水區 readout is stale
  // once the column's date/hour changes, because the hydrology rows depend on
  // dateStr/hour. Terrain is time-independent, but the readout is stored as a unit.
  function catchmentCellsMatchSchedule(saved, dateStr, hour) {
    if (!saved) return false;
    const sd = saved.dateStr ?? null;
    const sh = saved.hour ?? null;
    if (!sd && sh == null) return true;   // legacy entry with no schedule stamp
    if (sd && dateStr && sd !== dateStr) return false;
    if (sh != null && hour != null && Number(sh) !== Number(hour)) return false;
    return true;
  }

  // Flat-terrain detector for route points: checks whether the point sits in a flat plain
  // based on elevation profile metrics. When true, the column is settled as 平地 immediately,
  // avoiding expensive DEM downloads and hydrology requests.
  function isPointFlat(pt) {
    if (!pt) return false;

    const elevs = ctx.elevationProfile?.elevations;
    const dists = ctx.elevationProfile?.distances;
    if (!Array.isArray(elevs) || elevs.length < 2 || !Array.isArray(dists) || dists.length < 2) {
      return false;
    }

    // 1. Entire route check: relief <= 8m across the route
    const stats = typeof ctx.elevationProfile._calcStats === 'function' ? ctx.elevationProfile._calcStats() : null;
    if (stats && Number.isFinite(stats.maxElev) && Number.isFinite(stats.minElev)) {
      const routeRelief = stats.maxElev - stats.minElev;
      if (routeRelief <= 8 && (stats.ascent || 0) <= 15) {
        return true;
      }
    }

    // 2. Local window check around pt._cum (±700m window matching FLAT_WINDOW_R * 100m)
    const cumM = Number.isFinite(pt._cum) ? pt._cum : null;
    if (cumM == null) return false;

    const windowRadiusM = 700;
    const minCum = cumM - windowRadiusM;
    const maxCum = cumM + windowRadiusM;

    const winElevs = [];
    const winDists = [];
    for (let i = 0; i < dists.length; i++) {
      const d = dists[i];
      if (d >= minCum && d <= maxCum) {
        const e = elevs[i];
        if (Number.isFinite(e)) {
          winElevs.push(e);
          winDists.push(d);
        }
      }
    }

    if (winElevs.length < 2) return false;
    const spanM = winDists[winDists.length - 1] - winDists[0];
    if (spanM < 200) return false;

    const lo = Math.min(...winElevs);
    const hi = Math.max(...winElevs);
    const relief = hi - lo;
    if (relief > 8) return false;

    const flatTan = Math.tan(2 * Math.PI / 180);
    let flatSegments = 0;
    let totalSegments = 0;
    for (let i = 0; i < winElevs.length - 1; i++) {
      const dx = winDists[i + 1] - winDists[i];
      if (dx <= 0) continue;
      totalSegments++;
      const dy = Math.abs(winElevs[i + 1] - winElevs[i]);
      if (dy / dx < flatTan) flatSegments++;
    }

    return totalSegments > 0 && (flatSegments / totalSegments) >= 0.85;
  }

  function premarkFlatCatchmentPoints() {
    if (!Array.isArray(ctx.weatherPoints) || !ctx.weatherPoints.length) return;
    ctx.weatherPoints.forEach((pt) => {
      if (isPointFlat(pt)) {
        const semKey = ctx.getSemanticKey(pt);
        const existing = ctx.getSavedCatchmentCells(semKey);
        if (!ctx.isSettledCatchmentReadout(existing)) {
          ctx.saveCatchmentCells(semKey, ctx.buildFlatCatchmentReadout());
          ctx.setCatchmentCacheData(pt.lat, pt.lng, { status: 'flat', source: 'profile' });
        }
      }
    });
  }

  // 區域 (delineation) is needed until the column has a settled readout. NO schedule
  // check: the terrain is time-independent, so changing a column's date/hour must
  // never cost a second DEM read. Flat ground settles immediately with no fetch.
  function catchmentBlockNeedsFetch(pt, force = false) {
    if (!pt || !ctx.catchmentDetailEnabledFor(pt)) return false;
    if (isPointFlat(pt)) {
      const semKey = ctx.getSemanticKey(pt);
      if (!ctx.isSettledCatchmentReadout(ctx.getSavedCatchmentCells(semKey))) {
        ctx.saveCatchmentCells(semKey, ctx.buildFlatCatchmentReadout());
        ctx.setCatchmentCacheData(pt.lat, pt.lng, { status: 'flat', source: 'profile' });
      }
      return false;
    }
    if (force) return true;
    return !ctx.isSettledCatchmentReadout(ctx.getSavedCatchmentCells(ctx.getSemanticKey(pt)));
  }

  // 資訊 (hydrology) is needed once the basin is settled and the saved 水文 rows are
  // missing or were computed for a different schedule than the column shows now —
  // parity with weather's hasCompletedWeatherLoad gating.
  function catchmentInfoNeedsFetch(pt, colIdx, force = false) {
    if (!pt || !ctx.catchmentDetailEnabledFor(pt)) return false;
    if (isPointFlat(pt)) return false;
    const saved = ctx.getSavedCatchmentCells(ctx.getSemanticKey(pt));
    if (!ctx.isSettledCatchmentReadout(saved)) return true;   // 區域 pass settles it first
    if (saved.status === 'flat') return false;            // 平地: no basin to describe
    if (force || !Array.isArray(saved.hydro)) return true;
    const schedule = ctx.getWeatherPointSchedule(pt, colIdx);
    return !catchmentCellsMatchSchedule(saved, schedule?.date || null, schedule?.hour ?? null);
  }

  // Does this column still owe EITHER half of the work? Drives the auto-fetch.
  function catchmentColumnNeedsFetch(pt, colIdx) {
    if (!pt || !ctx.catchmentDetailEnabledFor(pt)) return false;
    return catchmentBlockNeedsFetch(pt)
      || (ctx.catchmentHydroEnabled() && catchmentInfoNeedsFetch(pt, colIdx));
  }

  // Load-priority tier of a 集水區 column: nothing stored → an unsettled/partial
  // readout → a settled readout for the schedule the column currently shows.
  function catchmentDataTier(pt, colIdx) {
    if (!pt || !ctx.catchmentDetailEnabledFor(pt)) return ctx.DATA_TIER_COMPLETE;
    const saved = ctx.getSavedCatchmentCells(ctx.getSemanticKey(pt));
    if (!saved) return ctx.DATA_TIER_NONE;
    if (!ctx.isSettledCatchmentReadout(saved)) return ctx.DATA_TIER_PARTIAL;
    const schedule = ctx.getWeatherPointSchedule(pt, colIdx);
    return catchmentCellsMatchSchedule(saved, schedule?.date || null, schedule?.hour ?? null)
      ? ctx.DATA_TIER_COMPLETE
      : ctx.DATA_TIER_PARTIAL;
  }

  // Auto-load 集水區 for any visible column still missing it — the catchment
  // counterpart to autoFetchWeather, so a freshly-planned route backfills new
  // waypoints without a manual 取得集水區. Only runs while the catchment view is
  // showing; when a route/weather load holds priority it defers (and, if the user
  // just switched in, hints why) then retries once that work settles.
  function autoFetchCatchment({ notify = false } = {}) {
    if (catchmentAutoFetchTimeout) { clearTimeout(catchmentAutoFetchTimeout); catchmentAutoFetchTimeout = 0; }
    if (!ctx.catchmentEnabled) return;
    if (!ctx.catchmentEnabled || !ctx.catchmentPreloadEnabled) return;
    if (!ctx.bottomPanelReady) return;
    if (isCatchmentFetching) return;

    const anyMissing = getCatchmentColumnIndices().some((colIdx) => {
      const pt = ctx.weatherPoints[colIdx];
      return pt && catchmentColumnNeedsFetch(pt, colIdx);
    });
    if (!anyMissing) return;

    // Defer only while an active route re-plan owns the state (columns are still
    // being rebuilt); a concurrent weather load is fine — catchment loads alongside
    // it, same as the manual 取得集水區 during a weather fetch.
    if (ctx.isProcessing || ctx.hasActiveLongComputeTask()) {
      if (notify) showCatchmentReadRestrictedNotice('busy');
      catchmentAutoFetchTimeout = setTimeout(() => autoFetchCatchment({ notify: false }), 1200);
      return;
    }
    fetchAllCatchmentData();
  }

  // 區域 half: delineate one point (cache-first) and save its 地形 rows. Deliberately
  // carries NO schedule stamp of its own — the terrain is time-independent, so the
  // saved dateStr/hour describe the hydrology only and are left to the 資訊 half.
  // Remembered hydrology is preserved so a re-run never blanks rows already on screen.
  // Returns { status, terrain[], hydro[]|null }. Aborts propagate to the caller.
  async function computeCatchmentBlock(pt, signal) {
    if (!pt || !ctx.catchmentDetailEnabledFor(pt)) return null;
    const semKey = ctx.getSemanticKey(pt);
    const prev = ctx.getSavedCatchmentCells(semKey);
    if (isPointFlat(pt)) {
      const flat = {
        ...buildFlatCatchmentReadout(),
        dateStr: prev?.dateStr ?? null,
        hour: prev?.hour ?? null,
      };
      ctx.saveCatchmentCells(semKey, flat);
      ctx.setCatchmentCacheData(pt.lat, pt.lng, { status: 'flat', source: 'profile' });
      return flat;
    }
    const result = await ctx.getCatchmentFor(pt.lat, pt.lng, { signal });
    // 平地: a settled answer with no basin — save it so the column shows 平地 and the
    // auto-fetch stops asking. No hydrology either; there is no catchment to describe.
    if (result?.status === 'flat') {
      const flat = {
        ...buildFlatCatchmentReadout(),
        dateStr: prev?.dateStr ?? null,
        hour: prev?.hour ?? null,
      };
      ctx.saveCatchmentCells(semKey, flat);
      return flat;
    }
    if (!result || result.status !== 'ok' || !result.outer?.length) return { status: result?.status || 'error' };

    const outlet = Number.isFinite(result.outletEle) ? formatElevation(result.outletEle) : '—';
    const readout = {
      status: 'ok',
      terrain: [ctx.formatArea(result.areaM2), outlet, ...computeGeometryRows(result).map(ctx.catchmentValueHtml)],
      hydro: Array.isArray(prev?.hydro) ? prev.hydro : null,
      dateStr: prev?.dateStr ?? null,
      hour: prev?.hour ?? null,
    };
    ctx.saveCatchmentCells(semKey, readout);
    return readout;
  }

  // 資訊 half: the time-dependent hydrology read for the column's schedule, folded
  // into the saved readout. Runs only after the 區域 pass settled this column, so the
  // getCatchmentFor below is a cache hit — no second DEM read. Returns the merged
  // readout, or null when the environment read gave nothing (cells keep what they had).
  async function computeCatchmentInfo(pt, colIdx, signal) {
    if (!pt || !ctx.catchmentDetailEnabledFor(pt)) return null;
    const semKey = ctx.getSemanticKey(pt);
    const saved = ctx.getSavedCatchmentCells(semKey);
    if (!ctx.isSettledCatchmentReadout(saved) || saved.status === 'flat') return saved;

    const schedule = ctx.getWeatherPointSchedule(pt, colIdx);
    const dateStr = schedule?.date || null;
    const hour = schedule?.hour ?? 8;

    const result = await ctx.getCatchmentFor(pt.lat, pt.lng, { signal });
    if (!result || result.status !== 'ok' || !result.outer?.length) return null;
    if (!ctx.catchmentHydroEnabled()) return null;

    let hydroEnv = null;
    try {
      hydroEnv = await fetchHydroData(pt.lat, pt.lng, dateStr, hour, { signal });
    } catch (err) {
      if (ctx.isAbortError(err)) throw err;
      hydroEnv = null;
    }
    if (!hydroEnv?.available) return null;

    const merged = {
      ...saved,
      hydro: computeHydroIndicators(result, hydroEnv).map(ctx.catchmentValueHtml),
      dateStr: dateStr || null,
      hour: Number.isFinite(Number(hour)) ? Number(hour) : null,
    };
    ctx.saveCatchmentCells(semKey, merged);
    return merged;
  }

  // `section` limits the write to one half of the column (null = both), so the 區域
  // pass never stamps over 水文 cells the 資訊 pass owns, and vice versa.
  function setCatchmentColumnCells(colIdx, valueFor, section = null) {
    const container = document.getElementById('catchment-table-container');
    if (!container) return;
    CATCHMENT_TABLE_ROWS.forEach((row) => {
      if (section && row.section !== section) return;
      const cell = container.querySelector(`[data-cat-col="${colIdx}"][data-cat-section="${row.section}"][data-cat-i="${row.i}"] .wt-cell-value`);
      if (cell) cell.innerHTML = valueFor(row);
    });
  }

  function fillCatchmentTableColumn(colIdx, readout, section = null) {
    const settled = ctx.isSettledCatchmentReadout(readout);
    setCatchmentColumnCells(colIdx, (row) => {
      const arr = settled ? (row.section === 'terrain' ? readout.terrain : readout.hydro) : null;
      return (arr && arr[row.i] != null) ? arr[row.i] : '—';
    }, section);
  }

  // Batch-load 集水區 read-outs for every visible column, progress-bar managed, in
  // TWO ordered passes: every column's 集水區域 first, then every column's 水文資訊.
  // The basins land on the map as a group before the hydrology starts, and the 資訊
  // pass reads each basin straight out of the cache the 區域 pass just filled.
  // `force` re-fetches all columns; otherwise only the uncached ones.
  async function fetchAllCatchmentData(options = {}) {
    const { force = false, onlyColIndex = null } = options;
    if (!ctx.catchmentEnabled) return;
    if (isCatchmentFetching) return;
    if (ctx.hasActiveLongComputeTask()) {
      ctx.showLongComputeBusyNotice();
      return;
    }
    if (!Array.isArray(ctx.weatherPoints) || ctx.weatherPoints.length === 0) {
      ctx.showNotification('請先建立路線', 'warning');
      return;
    }
    renderCatchmentPanel();   // ensure the cells exist to receive values

    const visibleIndices = getCatchmentColumnIndices();
    // Progress-bar parity with weather (fetchAllWeatherData): 分母 = 全部可見欄位,
    // NOT only the uncached ones, so 航點完成數 climbs through the whole route. Each
    // target carries whether it still needs a DEM read; cached columns are applied
    // instantly in-loop (no fetch, no inter-request delay) yet still count toward N/total.
    const hydroOn = ctx.catchmentHydroEnabled();
    const allTargets = visibleIndices
      .filter((colIdx) => onlyColIndex === null || colIdx === onlyColIndex)   // single-column retry
      .map((colIdx) => ({ colIdx, pt: ctx.weatherPoints[colIdx] }))
      .filter(({ pt }) => pt && (onlyColIndex !== null || ctx.catchmentDetailEnabledFor(pt)))
      .map((t) => ({
        ...t,
        needsBlock: catchmentBlockNeedsFetch(t.pt, force),
        needsInfo: hydroOn && catchmentInfoNeedsFetch(t.pt, t.colIdx, force),
        tier: catchmentDataTier(t.pt, t.colIdx),   // captured before this pass rewrites the readouts
      }));

    if (allTargets.length === 0) return;

    // Nothing needs a fetch → apply saved readouts synchronously, no progress bar
    // (mirrors weather's !needsNetworkFetch fast path).
    if (!allTargets.some((t) => t.needsBlock || t.needsInfo)) {
      allTargets.forEach(({ colIdx }) =>
        fillCatchmentTableColumn(colIdx, ctx.getSavedCatchmentCells(ctx.getSemanticKey(ctx.weatherPoints[colIdx]))));
      ctx.syncCatchmentBasins();   // readouts were cached, the basins may not be drawn yet
      ctx.showNotification('集水區資訊已更新', 'success', 1500);
      return;
    }

    // Empty columns first, then partial, then already-complete; 主航點 before 副航點
    // inside each tier. On a long, DEM-heavy load that puts the blank cells the user
    // is watching ahead of the many intermediates and the already-answered columns.
    const orderedTargets = ctx.orderByLoadPriority(allTargets, (t) => t.pt, (t) => t.tier);

    const controller = new AbortController();
    const run = { id: ++catchmentFetchRunSeq, controller, signal: controller.signal, cancelled: false, paused: false, lockScope: 'edit', _resume: null };
    activeCatchmentFetchRun = run;
    isCatchmentFetching = true;
    // Progress runs as ONE monotonic 0-100% sweep across both passes, so the ring
    // never resets at the hand-over; the N/total in the detail line restarts per pass
    // because that is the count the user is watching (每欄一次區域、每欄一次水文).
    const total = allTargets.length;
    const grandTotal = total + (hydroOn ? total : 0);
    let doneAll = 0;
    let okCount = 0;
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: '正在載入集水區域',
      detail: `載入集水區域 0/${total}`,
      progress: 0,
      lockScope: 'edit',
    });
    run.busyTask = busyTask;
    ctx.registerPausableLoad(run);
    const fetchBtn = document.querySelector('[data-action="fetch-catchment"]');
    if (fetchBtn) fetchBtn.disabled = true;

    // Delineate + apply ONE column's 區域. Returns 'ok' | 'fail' | 'cancel'. Draws the
    // point's map basin incrementally (cache hit → no refetch), mirroring weather's
    // per-point setWaypointWeather so 已算完的航點先顯示集水區.
    const loadOneBlock = async ({ colIdx, pt }) => {
      if (isCatchmentFetchRunCancelled(run)) return 'cancel';
      if (!ctx.catchmentDetailEnabledFor(pt)) return 'skip';
      await ctx.waitIfLoadPaused(run);                        // park here while 停止 is active
      if (isCatchmentFetchRunCancelled(run)) return 'cancel';
      setCatchmentColumnCells(colIdx, () => '…', 'terrain');
      let readout;
      try {
        readout = await computeCatchmentBlock(pt, run.signal);
      } catch (err) {
        if (ctx.isAbortError(err) || isCatchmentFetchRunCancelled(run)) return 'cancel';
        console.warn(`Catchment block failed for ${pt.label}:`, err?.message);
        readout = { status: 'error' };
      }
      if (isCatchmentFetchRunCancelled(run)) return 'cancel';
      // 平地 has no 水文 to come, so it fills both halves here; an 'ok' basin leaves the
      // 水文 cells to the 資訊 pass rather than blanking them to '—' in between.
      fillCatchmentTableColumn(colIdx, readout, readout?.status === 'flat' ? null : 'terrain');
      // 平地 counts as answered, not failed: there is nothing to draw and nothing a
      // retry would change, so it must not join the retry sweep or the 部分失敗 tally.
      const settled = ctx.isSettledCatchmentReadout(readout);
      if (readout?.status === 'ok' && ctx.catchmentBasinWanted(colIdx) && !ctx._cardCatchmentLayers.has(colIdx)) ctx.drawCatchmentPolygonForCard(colIdx);
      // Keep an open card that's showing this point's catchment view in sync.
      if (ctx._wcStates && ctx._wcStates.has(colIdx) && ctx.isCatchmentView(colIdx)) ctx._renderWeatherCard(colIdx);
      return settled ? 'ok' : 'fail';
    };

    // Hydrology for ONE column, after its 區域 settled. A column whose 區域 failed has
    // nothing to describe — it is already counted as a 區域 failure, so it is skipped
    // here rather than being tallied (and retried) a second time.
    const loadOneInfo = async ({ colIdx, pt }) => {
      if (isCatchmentFetchRunCancelled(run)) return 'cancel';
      if (!ctx.catchmentDetailEnabledFor(pt)) return 'skip';
      await ctx.waitIfLoadPaused(run);                        // park here while 停止 is active
      if (isCatchmentFetchRunCancelled(run)) return 'cancel';
      if (!ctx.isSettledCatchmentReadout(ctx.getSavedCatchmentCells(ctx.getSemanticKey(pt)))) return 'skip';
      setCatchmentColumnCells(colIdx, () => '…', 'hydro');
      let readout;
      try {
        readout = await computeCatchmentInfo(pt, colIdx, run.signal);
      } catch (err) {
        if (ctx.isAbortError(err) || isCatchmentFetchRunCancelled(run)) return 'cancel';
        console.warn(`Catchment hydrology failed for ${pt.label}:`, err?.message);
        readout = null;
      }
      if (isCatchmentFetchRunCancelled(run)) return 'cancel';
      fillCatchmentTableColumn(colIdx, readout || ctx.getSavedCatchmentCells(ctx.getSemanticKey(pt)), 'hydro');
      if (ctx._wcStates && ctx._wcStates.has(colIdx) && ctx.isCatchmentView(colIdx)) ctx._renderWeatherCard(colIdx);
      return Array.isArray(readout?.hydro) ? 'ok' : 'fail';
    };

    // Apply ONE already-cached column instantly (parity with weather's cache path):
    // fills the table + syncs an open card, no DEM read and no inter-request delay,
    // but still advances N/total. Basins for cached columns are reconciled by
    // syncCatchmentBasins() at completion, matching the all-cached fast path.
    const fillCachedColumn = ({ colIdx, pt }) => {
      const saved = ctx.getSavedCatchmentCells(ctx.getSemanticKey(pt));
      fillCatchmentTableColumn(colIdx, saved);
      if (ctx._wcStates && ctx._wcStates.has(colIdx) && ctx.isCatchmentView(colIdx)) ctx._renderWeatherCard(colIdx);
      return ctx.isSettledCatchmentReadout(saved);
    };

    // One progress pass over the ordered targets. Both halves share it so the cancel /
    // 停止 / inter-request-delay guards live in exactly one place. `countOk` is set for
    // the 區域 pass only: 有無算出集水區 is what decides the 全軍覆沒 message, and counting
    // both passes would double it. Returns the targets whose work failed.
    const runPass = async ({ title, label, needs, loadOne, countOk = false }) => {
      let passDone = 0;
      const failed = [];
      busyTask.set({ title, detail: `${label} 0/${total}`, progress: (doneAll / grandTotal) * 100 });
      for (const target of orderedTargets) {
        if (isCatchmentFetchRunCancelled(run)) return failed;
        await ctx.waitIfLoadPaused(run);                       // park here while 停止 is active
        if (isCatchmentFetchRunCancelled(run)) return failed;   // cancelled while paused

        let fetched = false;
        if (needs(target)) {
          const outcome = await loadOne(target);       // 'ok' | 'fail' | 'skip' | 'cancel'
          if (outcome === 'cancel') return failed;
          if (outcome === 'fail') failed.push(target);
          else if (outcome === 'ok' && countOk) okCount++;
          fetched = outcome !== 'skip';               // a skip issued no request → no spacing
        } else if (fillCachedColumn(target) && countOk) {
          okCount++;
        }
        passDone++;
        doneAll++;
        busyTask.set({ detail: `${label} ${passDone}/${total}`, progress: (doneAll / grandTotal) * 100 });
        // Only a real request earns the rate-limit spacing; cached columns fly through.
        if (fetched && passDone < total) {
          const cont = await ctx.waitForWeatherFetchDelay(300, run.signal);
          if (!cont || isCatchmentFetchRunCancelled(run)) return failed;
        }
      }
      return failed;
    };

    // Retry sweep — parity with weather: the burst tail is the most 429/timeout-prone;
    // re-attempt failures once (主航點 first) now the rate-limit window has recovered.
    const runRetry = async ({ label, targets, loadOne, countOk = false }) => {
      if (isCatchmentFetchRunCancelled(run) || !targets.length) return targets;
      const retryList = ctx.orderByLoadPriority(targets, (t) => t.pt);
      const stillFailed = [];
      let retryDone = 0;
      for (const target of retryList) {
        if (isCatchmentFetchRunCancelled(run)) { stillFailed.push(target); continue; }
        busyTask.set({ detail: `${label} ${retryDone + 1}/${retryList.length}` });
        const outcome = await loadOne(target);
        if (outcome === 'cancel') { stillFailed.push(target); break; }
        if (outcome === 'fail') stillFailed.push(target);
        else if (outcome === 'ok' && countOk) okCount++;
        retryDone++;
        if (retryDone < retryList.length) {
          const cont = await ctx.waitForWeatherFetchDelay(500, run.signal);
          if (!cont || isCatchmentFetchRunCancelled(run)) break;
        }
      }
      return stillFailed;
    };

    let remainingFailures = 0;
    try {
      // ---- Pass 1: 集水區域 (DEM delineation) for every column ----
      let blockFailed = await runPass({
        title: '正在載入集水區域',
        label: '載入集水區域',
        needs: (t) => t.needsBlock,
        loadOne: loadOneBlock,
        countOk: true,
      });
      blockFailed = await runRetry({
        label: '重試載入集水區域', targets: blockFailed, loadOne: loadOneBlock, countOk: true,
      });

      // ---- Pass 2: 水文資訊 (hydrology) for every column, basins now in cache ----
      let infoFailed = [];
      // Re-asked AFTER pass 1, never OR-ed with the pre-pass `needsInfo` snapshot: that
      // snapshot says "true" for every column that had no readout yet, which would drag
      // the 平地 columns pass 1 just settled through a hydrology pass they can never use
      // (there is no basin to describe) — paying the inter-request spacing for nothing.
      const infoNeeded = hydroOn
        ? new Set(allTargets.filter((t) => catchmentInfoNeedsFetch(t.pt, t.colIdx, force)).map((t) => t.colIdx))
        : new Set();
      if (infoNeeded.size && !isCatchmentFetchRunCancelled(run)) {
        infoFailed = await runPass({
          title: '正在載入水文資訊',
          label: '載入水文資訊',
          needs: (t) => infoNeeded.has(t.colIdx),
          loadOne: loadOneInfo,
        });
        infoFailed = await runRetry({
          label: '重試載入水文資訊', targets: infoFailed, loadOne: loadOneInfo,
        });
      }
      remainingFailures = blockFailed.length + infoFailed.length;
    } finally {
      const wasCancelled = isCatchmentFetchRunCancelled(run);
      ctx.pausableLoadRuns.delete(run);
      if (activeCatchmentFetchRun === run) { activeCatchmentFetchRun = null; isCatchmentFetching = false; }
      if (!wasCancelled) busyTask.set({ detail: '完成', progress: 100 });
      busyTask.end();
      if (fetchBtn) fetchBtn.disabled = false;
      if (!wasCancelled) { ctx.syncCatchmentBasins(); ctx.refreshOpenWeatherCards(); }   // reconcile every catchment-view basin + card lock state at completion
      // Honest completion (parity with weather): total blackout keeps the restricted
      // hint; a partial failure warns + invites a per-column retry; else success.
      if (!wasCancelled) {
        if (okCount === 0) showCatchmentReadRestrictedNotice('failed');
        else if (remainingFailures > 0) ctx.showNotification(`部分集水區載入失敗（${remainingFailures}），點擊該欄可重試`, 'warning', 3200);
        else ctx.showNotification('集水區資訊已更新', 'success', 2000);
      }
    }
  }

  // Single-column catchment re-fetch, the parity counterpart of
  // fetchWeatherForUnloadedCard: clicking a failed/stale 集水區 column retries just
  // that column. Deferred (not swallowed) while a batch load already owns the state.
  function fetchCatchmentForUnloadedColumn(colIdx) {
    if (isCatchmentFetching) {
      ctx.showNotification('集水區載入中，該欄會自動重試', 'info', 1800);
      return false;
    }
    if (ctx.hasActiveLongComputeTask()) {
      ctx.showLongComputeBusyNotice();
      return false;
    }
    ctx.showNotification('開始載入此欄集水區資訊...', 'info', 1600);
    fetchAllCatchmentData({ onlyColIndex: colIdx, force: true });
    return true;
  }



  return {
    autoFetchCatchment,
    catchmentCellsMatchSchedule,
    cancelCatchmentFetchForRouteReplan,
    catchmentColumnNeedsFetch,
    fetchAllCatchmentData,
    fetchCatchmentForUnloadedColumn,
    getCatchmentColumnIndices,
    isPointFlat,
    premarkFlatCatchmentPoints,
    renderCatchmentPanel,
  };
}
