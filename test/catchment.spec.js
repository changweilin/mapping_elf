/**
 * Consolidated 集水區 (Catchment) E2E Suite — 19 tests across 5 cohesive groups:
 *  1. Master switch & gating (7 tests, formerly catchment-master-toggle.spec.js)
 *  2. Two-pass load order & 水文資訊 toggle (3 tests, formerly catchment-load-phases.spec.js)
 *  3. Bottom-panel map basins & card interplay (3 tests, formerly catchment-panel-basins.spec.js)
 *  4. Weather + hydrology panel & time picker (2 tests, formerly map-catchment-hydro.spec.js)
 *  5. DEM delineation, offline cache fallback & 平地 fast-path (4 tests, formerly map-catchment-tool.spec.js)
 */
import { test, expect, waitForAppReady } from './helpers/fixtures.mjs';
import { openTool } from './helpers/openTool.js';
import { ANCHOR, fbmElevation, flood, osrm } from './helpers/apiMocks.mjs';

const MEASURE_CATCHMENT = '#measure-mode-toggle [data-measure-mode="catchment"]';
const BP_CATCHMENT = '#bp-view-toggle [data-bp-view="catchment"]';

function stubForecast(page, { counter = null, fullWeather = false } = {}) {
  return page.route(/v1\/forecast/, (route) => {
    if (counter) counter.n++;
    const url = new URL(route.request().url());
    const start = url.searchParams.get('start_date') || '2026-07-18';
    const end = url.searchParams.get('end_date') || start;
    const hourlyVars = (url.searchParams.get('hourly') || '').split(',').filter(Boolean);
    const dailyVars = (url.searchParams.get('daily') || '').split(',').filter(Boolean);

    const days = [];
    for (let d = new Date(`${start}T00:00:00`); d <= new Date(`${end}T00:00:00`); d.setDate(d.getDate() + 1)) {
      const y = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const da = String(d.getDate()).padStart(2, '0');
      days.push(`${y}-${mo}-${da}`);
    }
    const times = [];
    for (const day of days) {
      for (let h = 0; h < 24; h++) times.push(`${day}T${String(h).padStart(2, '0')}:00`);
    }

    const val = (name) => {
      if (name === 'precipitation') return 8;
      if (name.startsWith('soil_moisture')) return 0.35;
      if (name === 'et0_fao_evapotranspiration') return 0.2;
      if (name === 'temperature_2m') return 21;
      if (name === 'apparent_temperature') return 20;
      if (name === 'relative_humidity_2m') return 88;
      if (name === 'precipitation_probability') return 90;
      if (name === 'weathercode') return 61;
      if (name === 'windspeed_10m') return 15;
      if (name === 'windgusts_10m') return 30;
      if (name === 'cloudcover') return 95;
      return 1;
    };

    const hourly = { time: times };
    for (const v of hourlyVars) hourly[v] = times.map(() => val(v));

    const daily = { time: days };
    if (fullWeather) {
      for (const v of dailyVars) {
        if (v === 'sunrise') daily[v] = days.map((d) => `${d}T05:30`);
        else if (v === 'sunset') daily[v] = days.map((d) => `${d}T18:30`);
        else if (v === 'temperature_2m_max') daily[v] = days.map(() => 25);
        else if (v === 'temperature_2m_min') daily[v] = days.map(() => 18);
        else if (v === 'precipitation_sum') daily[v] = days.map(() => 40);
        else daily[v] = days.map(() => 1);
      }
    }

    const payload = fullWeather
      ? { latitude: ANCHOR[0], longitude: ANCHOR[1], elevation: 1500, hourly, daily }
      : { elevation: 1500, hourly, daily };
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
}

function stubSyntheticElevation(page, shape) {
  const stats = { calls: 0, points: 0 };
  const routePromise = page.route(/api\.open-meteo\.com\/v1\/elevation/, (route) => {
    const url = new URL(route.request().url());
    const lats = (url.searchParams.get('latitude') || '').split(',').map(Number);
    const lngs = (url.searchParams.get('longitude') || '').split(',').map(Number);
    stats.calls++;
    stats.points += lats.length;
    const elevation = lats.map((la, i) => {
      if (shape === 'flat') return 100;
      const dy = (la - ANCHOR[0]) * 111320;
      const dx = (lngs[i] - ANCHOR[1]) * 111320 * Math.cos(ANCHOR[0] * Math.PI / 180);
      return 100 + 0.1 * Math.hypot(dx, dy);
    });
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elevation }) });
  });
  return routePromise.then(() => stats);
}

async function clickMapAnchor(page, anchor = ANCHOR) {
  await page.evaluate(() => {
    const map = window.__mappingElfTestHooks?.mapManager?.map;
    if (map) map.panBy([300, 0], { animate: false });
  });
  // Wait two animation frames for Leaflet to flush container transforms after panBy.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const box = await page.locator('#map').boundingBox();
  const pt = await page.evaluate((a) => window.__mappingElfTestHooks.mapManager.map.latLngToContainerPoint(a), anchor);
  const clickPos = { x: Math.round(box.x + pt.x), y: Math.round(box.y + pt.y) };
  await page.mouse.click(clickPos.x, clickPos.y);
  return clickPos;
}

const cells = (page, section) => page.locator(`[data-cat-section="${section}"] .wt-cell-value`);
const overlayHidden = (page) => page.waitForFunction(
  () => document.getElementById('route-weather-busy-overlay')?.classList.contains('hidden'),
  null,
  { timeout: 60000 },
);

function mapBasins(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('#map path.wc-catchment-poly')).map((p) => {
    const b = p.getBBox();
    return { w: Math.round(b.width), h: Math.round(b.height) };
  }));
}

function recordBusyDetails(page) {
  return page.addInitScript(() => {
    window.__busyDetails = [];
    const attach = () => {
      const el = document.getElementById('route-weather-busy-detail');
      if (!el) return false;
      const push = () => {
        const t = (el.textContent || '').trim();
        if (t && window.__busyDetails.at(-1) !== t) window.__busyDetails.push(t);
      };
      new MutationObserver(push).observe(el, { childList: true, characterData: true, subtree: true });
      push();
      return true;
    };
    if (!attach()) document.addEventListener('DOMContentLoaded', attach);
  });
}

async function setupCatchmentPanel(page, { stats = null, trackBusy = false } = {}) {
  if (trackBusy) await recordBusyDetails(page);
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('mappingElf_routeMode', 'walking');
    localStorage.setItem('mappingElf_roundTrip', '0');
    localStorage.setItem('mappingElf_oLoop', '0');
    localStorage.setItem('mappingElf_language', 'zh-TW');
    localStorage.setItem('mappingElf_bpView', 'catchment');
    localStorage.setItem('mappingElf_weatherTableCollapsed', '1');
    localStorage.setItem('mappingElf_collectiveMarked', '0');
    localStorage.setItem('mappingElf_collectiveIntermediate', '0');
    localStorage.setItem('mappingElf_collectiveAll', '0');
    localStorage.setItem('mappingElf_mapView', JSON.stringify({ lat: 23.5, lng: 121.0, zoom: 14 }));
  });
  await osrm(page);
  await stubForecast(page);
  await flood(page, stats ? { stats } : {});
  await fbmElevation(page, stats ? { stats } : {});
  await page.goto('/');
  await waitForAppReady(page);

  const box = await page.locator('#map').boundingBox();
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.45);
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.55);
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
  await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first()).toBeVisible();
  await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'), null, { timeout: 40000 });
}

// =========================================================================
// 1. Master Toggle & Gating
// =========================================================================
test.describe('catchment master toggle', () => {
  async function openCatchmentTool(page) {
    await page.goto('/');
    await page.locator('.leaflet-container').waitFor();
    await openTool(page, '#btn-catchment-tool');
    await expect(page.locator('#catchment-enable-block')).toBeVisible();
  }

  test('catchment switch defaults on and every catchment control is usable', async ({ page }) => {
    await openCatchmentTool(page);
    await expect(page.locator('#catchment-enable-block')).toBeChecked();
    for (const sel of [MEASURE_CATCHMENT, BP_CATCHMENT, '#wp-detail-catchment', '#im-detail-catchment',
      '#btn-catchment-quick-fetch', '#btn-catchment-quick-view']) {
      await expect(page.locator(sel)).toBeEnabled();
    }
  });

  test('集水區域 and 水文資訊 sit side by side on one row', async ({ page }) => {
    await openCatchmentTool(page);
    const boxes = async () => ({
      block: await page.locator('#catchment-enable-block').locator('xpath=ancestor::label').boundingBox(),
      info: await page.locator('#catchment-enable-info').locator('xpath=ancestor::label').boundingBox(),
    });
    await expect.poll(async () => {
      const { block, info } = await boxes();
      return Math.round(block.y) === Math.round(info.y);
    }).toBe(true);

    const { block, info } = await boxes();
    expect(block.x + block.width).toBeLessThanOrEqual(info.x + 1);
    expect(Math.abs(block.width - info.width)).toBeLessThan(5);
  });

  test('switching off locks every catchment entry point, switching back on restores them', async ({ page }) => {
    await openCatchmentTool(page);
    await page.locator('#catchment-enable-block').uncheck();

    const gated = [MEASURE_CATCHMENT, BP_CATCHMENT, '#catchment-enable-info',
      '#wp-detail-catchment', '#im-detail-catchment',
      '#btn-catchment-quick-fetch', '#btn-catchment-quick-view'];
    for (const sel of gated) await expect(page.locator(sel)).toBeDisabled();
    await expect(page.locator('.wpm-row-label.catchment-gated')).toHaveClass(/is-locked/);

    await page.locator('#catchment-enable-block').check();
    for (const sel of gated) await expect(page.locator(sel)).toBeEnabled();
  });

  test('switching off steps the bottom panel out of the 集水區 view', async ({ page }) => {
    await openCatchmentTool(page);
    await page.locator(BP_CATCHMENT).click();
    await expect(page.locator('#bottom-panel')).toHaveClass(/bp-mode-catchment/);

    await page.locator('#catchment-enable-block').uncheck();
    await expect(page.locator('#bottom-panel')).toHaveClass(/bp-mode-elev/);
    await expect(page.locator(BP_CATCHMENT)).not.toHaveClass(/active/);
  });

  test('switching off drops the 量測工具 out of catchment mode', async ({ page }) => {
    await openCatchmentTool(page);
    await openTool(page, '#btn-measure-tool');
    await expect(page.locator('#measure-panel')).toBeVisible();
    await page.locator(MEASURE_CATCHMENT).click();
    await expect(page.locator(MEASURE_CATCHMENT)).toHaveClass(/active/);

    await openTool(page, '#btn-catchment-tool');
    await page.locator('#catchment-enable-block').uncheck();
    await expect(page.locator(MEASURE_CATCHMENT)).not.toHaveClass(/active/);
    await expect(page.locator('#measure-mode-toggle [data-measure-mode="segment"]')).toHaveClass(/active/);
  });

  test('the off state persists across a reload and blocks a restored catchment surface', async ({ page }) => {
    await openCatchmentTool(page);
    await page.locator(BP_CATCHMENT).click();
    await openTool(page, '#btn-measure-tool');
    await page.locator(MEASURE_CATCHMENT).click();
    await expect(page.locator(MEASURE_CATCHMENT)).toHaveClass(/active/);
    await openTool(page, '#btn-catchment-tool');
    await page.locator('#catchment-enable-block').uncheck();

    await page.reload();
    await page.locator('.leaflet-container').waitFor();
    await openTool(page, '#btn-catchment-tool');
    await expect(page.locator('#catchment-enable-block')).not.toBeChecked();
    await expect(page.locator(MEASURE_CATCHMENT)).toBeDisabled();
    await expect(page.locator(BP_CATCHMENT)).toBeDisabled();
    await expect(page.locator('#bottom-panel')).toHaveClass(/bp-mode-elev/);
    await expect(page.locator('#measure-mode-toggle [data-measure-mode="segment"]')).toHaveClass(/active/);
  });

  test('a locked 集水區 measure mode cannot be entered by clicking the map', async ({ page }) => {
    let elevationCalls = 0;
    await page.route(/api\.open-meteo\.com\/v1\/elevation/, (route) => { elevationCalls++; route.abort(); });
    await openCatchmentTool(page);
    await page.locator('#catchment-enable-block').uncheck();
    await openTool(page, '#btn-measure-tool');
    await expect(page.locator('#measure-panel')).toBeVisible();

    await page.locator(MEASURE_CATCHMENT).click({ force: true });
    await expect(page.locator(MEASURE_CATCHMENT)).not.toHaveClass(/active/);
    expect(elevationCalls).toBe(0);
  });
});

// =========================================================================
// 2. Two-Pass Load Phases & 水文資訊 Toggle
// =========================================================================
test.describe('catchment load phases', () => {
  test('the progress bar runs 集水區域 to completion before 水文資訊 starts', async ({ page }) => {
    const stats = { demCalls: 0, floodCalls: 0 };
    await setupCatchmentPanel(page, { stats, trackBusy: true });

    await expect(cells(page, 'hydro').filter({ hasText: '…' })).toHaveCount(0, { timeout: 60000 });
    await overlayHidden(page);

    const details = await page.evaluate(() => window.__busyDetails);
    const blockLines = details.filter((d) => d.startsWith('載入集水區域'));
    const infoLines = details.filter((d) => d.startsWith('載入水文資訊'));
    expect(blockLines.length).toBeGreaterThan(0);
    expect(infoLines.length).toBeGreaterThan(0);

    const lastBlock = details.lastIndexOf(blockLines.at(-1));
    const firstInfo = details.indexOf(infoLines[0]);
    expect(lastBlock).toBeLessThan(firstInfo);
    expect(blockLines.at(-1)).toMatch(/載入集水區域 (\d+)\/\1$/);

    await expect(cells(page, 'terrain').filter({ hasText: '—' })).toHaveCount(0);
    expect(await page.locator('[data-cat-section="hydro"] .risk-chip').count()).toBeGreaterThanOrEqual(4);
    expect(stats.floodCalls).toBeGreaterThan(0);
  });

  test('水文資訊 off: 水文 rows are neither rendered nor requested', async ({ page }) => {
    const stats = { demCalls: 0, floodCalls: 0 };
    await setupCatchmentPanel(page, { stats, trackBusy: true });
    await expect(cells(page, 'hydro').filter({ hasText: '…' })).toHaveCount(0, { timeout: 60000 });
    await overlayHidden(page);

    await openTool(page, '#btn-catchment-tool');
    await page.locator('#catchment-enable-info').uncheck();

    await expect(cells(page, 'hydro')).toHaveCount(0);
    await expect(cells(page, 'terrain').first()).toBeVisible();

    const floodBefore = stats.floodCalls;
    await page.locator('#btn-catchment-quick-fetch').click();
    await overlayHidden(page);
    expect(stats.floodCalls).toBe(floodBefore);

    await page.locator('#catchment-enable-info').check();
    expect(await page.locator('[data-cat-section="hydro"] .risk-chip').count()).toBeGreaterThanOrEqual(4);
    expect(stats.floodCalls).toBe(floodBefore);
  });

  test('the 水文資訊 choice persists on its own, independently of 集水區域', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('mappingElf_language', 'zh-TW'); });
    await page.goto('/');
    await page.locator('.leaflet-container').waitFor();
    await openTool(page, '#btn-catchment-tool');
    await expect(page.locator('#catchment-enable-info')).toBeChecked();

    await page.locator('#catchment-enable-info').uncheck();
    await page.reload();
    await page.locator('.leaflet-container').waitFor();
    await openTool(page, '#btn-catchment-tool');
    await expect(page.locator('#catchment-enable-info')).not.toBeChecked();
    await expect(page.locator('#catchment-enable-block')).toBeChecked();

    await page.locator('#catchment-enable-block').uncheck();
    await expect(page.locator('#catchment-enable-info')).toBeDisabled();
    await page.locator('#catchment-enable-block').check();
    await expect(page.locator('#catchment-enable-info')).toBeEnabled();
    await expect(page.locator('#catchment-enable-info')).not.toBeChecked();
  });
});

// =========================================================================
// 3. Bottom-Panel Map Basins & Card Interplay
// =========================================================================
test.describe('catchment panel basins', () => {
  test('集水區 panel draws each column\'s basin on the map', async ({ page }) => {
    await setupCatchmentPanel(page);

    await expect.poll(async () => (await mapBasins(page)).length, { timeout: 30000 }).toBe(2);
    for (const b of await mapBasins(page)) {
      expect(b.w).toBeGreaterThan(20);
      expect(b.h).toBeGreaterThan(20);
    }

    await expect(page.locator('.catchment-table .wt-data-cell').first()).not.toHaveText('…');
  });

  test('panel-driven basins clear when the bottom panel leaves 集水區 view', async ({ page }) => {
    await setupCatchmentPanel(page);
    await expect.poll(async () => (await mapBasins(page)).length, { timeout: 30000 }).toBe(2);

    await page.locator('#bp-view-toggle .bp-view-btn[data-bp-view="elev"]').click();
    await expect.poll(async () => (await mapBasins(page)).length, { timeout: 10000 }).toBe(0);

    await page.locator('#bp-view-toggle .bp-view-btn[data-bp-view="catchment"]').click();
    await expect.poll(async () => (await mapBasins(page)).length, { timeout: 30000 }).toBe(2);
  });

  test('a card-chosen 集水區 basin survives the panel leaving 集水區 view', async ({ page }) => {
    await setupCatchmentPanel(page);
    await expect.poll(async () => (await mapBasins(page)).length, { timeout: 30000 }).toBe(2);

    await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().click();
    await page.locator('.weather-card').first().waitFor();
    if (!(await page.locator('.weather-card.full').count())) {
      await page.locator('.weather-card .q-toggle').first().click();
    }
    const viewBtn = page.locator('.weather-card.full [data-wc-view="catchment"]').first();
    await viewBtn.waitFor({ state: 'attached' });
    await viewBtn.dispatchEvent('click');
    await expect(page.locator('.weather-card.full [data-wc-view="catchment"].active').first()).toBeVisible();

    await page.locator('#bp-view-toggle .bp-view-btn[data-bp-view="elev"]').click();
    await expect.poll(async () => (await mapBasins(page)).length, { timeout: 15000 }).toBe(1);
  });
});

// =========================================================================
// 4. Weather + Hydrology Panel & Time Picker
// =========================================================================
test.describe('catchment weather & hydrology', () => {
  async function openCatchmentClick(page, forecastCounter) {
    await page.addInitScript(() => {
      window.__mappingElfTestHooks = { events: [] };
      localStorage.setItem('mappingElf_language', 'zh-TW');
    });
    await stubSyntheticElevation(page, 'cone');
    await flood(page);
    await stubForecast(page, { counter: forecastCounter, fullWeather: true });

    await page.goto('/');
    await page.locator('.leaflet-container').waitFor();
    await openTool(page, '#btn-measure-tool');
    await page.locator('[data-measure-mode="catchment"]').click();
    await clickMapAnchor(page);
    await expect(page.locator('#map .leaflet-overlay-pane path')).toHaveCount(1, { timeout: 15_000 });
  }

  test('catchment: renders weather + hydrology with picker and risk chips', async ({ page }) => {
    const forecastCounter = { n: 0 };
    await openCatchmentClick(page, forecastCounter);

    await expect(page.locator('#ct-date')).toHaveCount(1);
    await expect(page.locator('#ct-hour')).toHaveCount(1);
    await expect(page.locator('#ct-date')).not.toHaveValue('');

    const readout = page.locator('#measure-readout');
    await expect(readout).toContainText('平均坡度');
    await expect(readout).toContainText('海拔範圍');

    const weather = page.locator('#ct-weather');
    await expect(weather.locator('.mr-row')).toHaveCount(7, { timeout: 15_000 });
    await expect(weather).toContainText('溫度');

    const hydro = page.locator('#ct-hydro');
    await expect(hydro).toContainText('土壤含水量', { timeout: 15_000 });
    await expect(hydro).toContainText('溪水暴漲風險');
    await expect(hydro).toContainText('土石流風險');
    await expect(hydro.locator('.risk-chip')).not.toHaveCount(0);

    await expect(readout).toContainText('僅供參考');
    await expect(readout).not.toContainText('NaN');
    await expect(readout).not.toContainText('undefined');
  });

  test('catchment: changing the hour re-fetches and re-renders', async ({ page }) => {
    const forecastCounter = { n: 0 };
    await openCatchmentClick(page, forecastCounter);
    await expect(page.locator('#ct-hydro')).toContainText('土壤含水量', { timeout: 15_000 });

    const before = forecastCounter.n;
    const cur = await page.locator('#ct-hour').inputValue();
    await page.locator('#ct-hour').selectOption(cur === '3' ? '4' : '3');

    await expect.poll(() => forecastCounter.n, { timeout: 15_000 }).toBeGreaterThan(before);
    await expect(page.locator('#ct-hydro')).toContainText('土壤含水量', { timeout: 15_000 });
  });
});

// =========================================================================
// 5. Measure Tool DEM Delineation, Offline Cache & 平地 Fast-Path
// =========================================================================
test.describe('catchment measure tool', () => {
  async function openCatchmentMeasure(page, shape) {
    await page.addInitScript(() => { window.__mappingElfTestHooks = { events: [] }; });
    const stats = await stubSyntheticElevation(page, shape);
    await page.goto('/');
    await page.locator('.leaflet-container').waitFor();
    await openTool(page, '#btn-measure-tool');
    await expect(page.locator('#measure-panel')).toBeVisible();
    await page.locator('[data-measure-mode="catchment"]').click();
    await expect(page.locator('[data-measure-mode="catchment"]')).toHaveClass(/active/);
    return stats;
  }

  test('catchment: cone terrain draws a basin polygon and reports area', async ({ page }) => {
    const stats = await openCatchmentMeasure(page, 'cone');
    await clickMapAnchor(page);

    await expect(page.locator('#map .leaflet-overlay-pane path')).toHaveCount(1, { timeout: 15_000 });
    const readout = page.locator('#measure-readout');
    await expect(readout).toContainText(/(km²|ha|m²)/);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(0);
    expect(stats.points).toBe(529);
  });

  test('catchment: falls back to cached 3D terrain when offline (no API call)', async ({ page }) => {
    let elevationCalls = 0;
    await page.route(/api\.open-meteo\.com\/v1\/elevation/, (route) => { elevationCalls++; route.abort(); });

    await page.addInitScript(([alat, alng]) => {
      window.__mappingElfTestHooks = { events: [] };
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
      const G = 25, half = 0.1;
      const bbox = { minLat: alat - half, maxLat: alat + half, minLng: alng - half, maxLng: alng + half };
      const grid = [];
      for (let i = 0; i < G; i++) {
        const lat = bbox.minLat + (bbox.maxLat - bbox.minLat) * i / (G - 1);
        const row = [];
        for (let j = 0; j < G; j++) {
          const lng = bbox.minLng + (bbox.maxLng - bbox.minLng) * j / (G - 1);
          const dy = (lat - alat) * 111320;
          const dx = (lng - alng) * 111320 * Math.cos(alat * Math.PI / 180);
          row.push(100 + 0.1 * Math.hypot(dx, dy));
        }
        grid.push(row);
      }
      localStorage.setItem('mappingElf_terrain3dCache', JSON.stringify({ 'route:test': { grid, bbox, savedAt: 0 } }));
    }, ANCHOR);

    await page.goto('/');
    await page.locator('.leaflet-container').waitFor();
    await openTool(page, '#btn-measure-tool');
    await page.locator('[data-measure-mode="catchment"]').click();

    await clickMapAnchor(page, ANCHOR);

    await expect(page.locator('#map .leaflet-overlay-pane path')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#notifications')).toContainText(/近似|approximate|Näherung|approximatif|caché|cache|근사/, { timeout: 15_000 });
    expect(elevationCalls).toBe(0);
  });

  test('catchment: large flat area is marked 平地 after a single probe request', async ({ page }) => {
    const stats = await openCatchmentMeasure(page, 'flat');
    await clickMapAnchor(page);

    await expect(page.locator('#measure-readout')).toContainText(/平地|flat|Ebene|plane|llana|piano|평지/, { timeout: 15_000 });
    await expect(page.locator('#notifications')).toContainText(/平地|flat|Ebene|plane|llana|piano|평지|平/);
    await expect(page.locator('#map .leaflet-overlay-pane path')).toHaveCount(0);

    expect(stats.calls).toBe(1);
    expect(stats.points).toBeLessThanOrEqual(100);
  });

  test('catchment: a 平地 verdict is cached — clicking again issues no request', async ({ page }) => {
    const stats = await openCatchmentMeasure(page, 'flat');
    const centre = await clickMapAnchor(page);

    await expect(page.locator('#measure-readout')).toContainText(/平地|flat|Ebene|plane|llana|piano|평지/, { timeout: 15_000 });
    const afterFirst = stats.calls;

    await page.mouse.click(centre.x, centre.y);
    await expect(page.locator('#measure-readout')).toContainText(/平地|flat|Ebene|plane|llana|piano|평지/, { timeout: 15_000 });
    await page.evaluate(() => new Promise((r) => setTimeout(r, 250)));
    expect(stats.calls).toBe(afterFirst);
  });
});
