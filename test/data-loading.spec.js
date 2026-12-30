/**
 * Consolidated Data-Loading, Cancellation, Priority & Request-Race E2E Suite — 15 tests across 4 groups:
 *  1. Edit-lock & main-before-intermediate ordering (4 tests, formerly data-load-edit-lock.spec.js)
 *  2. Cancel & recovery from stuck loads (3 tests, formerly load-cancel-recovery.spec.js)
 *  3. Load priority & catchment retention (3 tests, formerly load-priority-and-retention.spec.js)
 *  4. Request race guards & continuous waypoint placement (5 tests, formerly request-race.spec.js)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, waitForAppReady } from './helpers/fixtures.mjs';
import { openTool } from './helpers/openTool.js';
import { coneElevation, flood, osrm } from './helpers/apiMocks.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const shortGpx = path.join(repoRoot, 'data', 'app-test-routes', 'short-zh-weather.gpx');

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stubForecast(page, { delayMs = 0, sink = null, wet = false } = {}) {
  return page.route(/v1\/forecast/, async (route) => {
    const url = new URL(route.request().url());
    if (sink) sink.push([Number(url.searchParams.get('latitude')), Number(url.searchParams.get('longitude'))]);
    if (delayMs) await wait(delayMs);
    const start = url.searchParams.get('start_date') || '2026-07-18';
    const end = url.searchParams.get('end_date') || start;
    const hourlyVars = (url.searchParams.get('hourly') || '').split(',').filter(Boolean);
    const days = [];
    for (let d = new Date(`${start}T00:00:00`); d <= new Date(`${end}T00:00:00`); d.setDate(d.getDate() + 1)) {
      days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
    const times = [];
    for (const day of days) {
      for (let h = 0; h < 24; h++) times.push(`${day}T${String(h).padStart(2, '0')}:00`);
    }
    const val = (n) => {
      if (wet && n === 'precipitation') return 8;
      if (n === 'weathercode') return wet ? 61 : 1;
      if (n === 'temperature_2m') return 21;
      return 1;
    };
    const hourly = { time: times };
    for (const v of hourlyVars) hourly[v] = times.map(() => val(v));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elevation: 1500, hourly, daily: { time: days } }) });
  });
}

function baseInit(page, extra = {}, { onceKey = null } = {}) {
  return page.addInitScript(({ extra, onceKey }) => {
    if (onceKey && sessionStorage.getItem(onceKey)) return;
    localStorage.clear();
    localStorage.setItem('mappingElf_routeMode', 'walking');
    localStorage.setItem('mappingElf_roundTrip', '0');
    localStorage.setItem('mappingElf_oLoop', '0');
    localStorage.setItem('mappingElf_speedMode', '0');
    localStorage.setItem('mappingElf_segmentKm', '0');
    localStorage.setItem('mappingElf_language', 'zh-TW');
    localStorage.setItem('mappingElf_collectiveMarked', '0');
    localStorage.setItem('mappingElf_collectiveIntermediate', '0');
    localStorage.setItem('mappingElf_collectiveAll', '0');
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    if (onceKey) sessionStorage.setItem(onceKey, '1');
  }, { extra, onceKey });
}

const wpCount = (page) => page.locator('#waypoint-list .waypoint-item');
const overlay = (page) => page.locator('#route-weather-busy-overlay');
const overlayHidden = (page, timeout = 30000) => page.waitForFunction(
  () => document.getElementById('route-weather-busy-overlay')?.classList.contains('hidden'),
  null,
  { timeout },
);
const dataLoadEdit = (page) => page.waitForFunction(
  () => document.body.classList.contains('data-load-edit'),
  null,
  { timeout: 20000 },
);

async function clickMap(page, fx, fy) {
  const box = await page.locator('#map').boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
}

async function waitUntil(fn, timeoutMs = 20000) {
  const t0 = Date.now();
  while (!fn() && Date.now() - t0 < timeoutMs) {
    await wait(200);
  }
}

async function settleIdle(page, timeout = 40000) {
  await overlayHidden(page, timeout);
  await page.waitForTimeout(1800);
  await overlayHidden(page, timeout);
}

// =========================================================================
// 1. Edit-Lock & Main-Before-Intermediate Ordering
// =========================================================================
test.describe('data-load edit lock & ordering', () => {
  async function twoStableWaypoints(page) {
    await clickMap(page, 0.35, 0.4);
    await expect(wpCount(page)).toHaveCount(1);
    await clickMap(page, 0.6, 0.4);
    await expect(wpCount(page)).toHaveCount(2);
    await settleIdle(page, 30000);
  }

  test('主航點 weather is fetched before 副航點 (ordering, #3)', async ({ page }) => {
    await baseInit(page, { mappingElf_segmentKm: '1' });
    await osrm(page);
    const order = [];
    await stubForecast(page, { sink: order });
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);

    await clickMap(page, 0.3, 0.4);
    await expect(wpCount(page)).toHaveCount(1);
    await clickMap(page, 0.65, 0.4);
    await expect(wpCount(page)).toHaveCount(2);

    const waypoints = await page.evaluate(() => JSON.parse(localStorage.getItem('mappingElf_waypoints') || '[]'));
    expect(waypoints.length).toBe(2);
    const near = (a, b) => Math.abs(a[0] - b[0]) < 0.003 && Math.abs(a[1] - b[1]) < 0.003;
    const isWaypoint = (c) => waypoints.some((w) => near(c, w));

    await waitUntil(() => order.some((c) => !isWaypoint(c))
      && new Set(order.filter(isWaypoint).map((c) => `${c[0].toFixed(3)},${c[1].toFixed(3)}`)).size >= 2);

    const seen = new Set();
    const deduped = [];
    for (const c of order) {
      const k = `${c[0].toFixed(3)},${c[1].toFixed(3)}`;
      if (!seen.has(k)) { seen.add(k); deduped.push(c); }
    }
    const mainIdx = deduped.map((c, i) => (isWaypoint(c) ? i : -1)).filter((i) => i >= 0);
    const subIdx = deduped.map((c, i) => (isWaypoint(c) ? -1 : i)).filter((i) => i >= 0);
    expect(mainIdx.length).toBe(2);
    expect(subIdx.length).toBeGreaterThan(0);
    expect(Math.max(...mainIdx)).toBeLessThan(Math.min(...subIdx));
  });

  test('append via map-click is allowed during a running weather load (#4)', async ({ page }) => {
    await baseInit(page);
    await osrm(page);
    await stubForecast(page, { delayMs: 2500 });
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);

    await clickMap(page, 0.35, 0.4);
    await expect(wpCount(page)).toHaveCount(1);
    await clickMap(page, 0.6, 0.4);
    await expect(wpCount(page)).toHaveCount(2);

    await dataLoadEdit(page);
    await clickMap(page, 0.5, 0.52);
    await expect(wpCount(page)).toHaveCount(3, { timeout: 15000 });
  });

  test('delete-last is allowed, but move/insert controls are hidden during a load (#4)', async ({ page }) => {
    await baseInit(page);
    await osrm(page);
    await stubForecast(page, { delayMs: 2500 });
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);

    await clickMap(page, 0.35, 0.4);
    await expect(wpCount(page)).toHaveCount(1);
    await clickMap(page, 0.6, 0.4);
    await expect(wpCount(page)).toHaveCount(2);

    await dataLoadEdit(page);
    await expect(page.locator('#waypoint-list .wp-up')).toHaveCount(0);
    await expect(page.locator('#waypoint-list .wp-down')).toHaveCount(0);
    const del = page.locator('#waypoint-list .wp-remove-live');
    await expect(del).toHaveCount(1);
    await expect(del).toBeEnabled();

    await del.click();
    await expect(wpCount(page)).toHaveCount(1, { timeout: 15000 });
  });

  test('undo is allowed during a running weather load (#4)', async ({ page }) => {
    await baseInit(page);
    await osrm(page);
    await stubForecast(page, { delayMs: 2500 });
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);

    await twoStableWaypoints(page);

    await clickMap(page, 0.5, 0.52);
    await expect(wpCount(page)).toHaveCount(3);
    await dataLoadEdit(page);
    await expect(page.locator('#btn-undo')).toBeEnabled();
    await page.keyboard.press('Control+z');
    await expect(wpCount(page)).toHaveCount(2, { timeout: 15000 });
  });
});

// =========================================================================
// 2. Cancel & Recovery from Stuck Loads
// =========================================================================
test.describe('load cancel & recovery', () => {
  test.describe.configure({ retries: 1 });

  async function setupRoute(page) {
    await baseInit(page);
    await osrm(page);
    await stubForecast(page, { wet: true });
    await flood(page);
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);
    await clickMap(page, 0.5, 0.5);
    await expect(wpCount(page)).toHaveCount(1);
    await clickMap(page, 0.66, 0.5);
    await expect(wpCount(page)).toHaveCount(2);
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first()).toBeVisible();
    await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'));
  }

  async function hangElevation(page) {
    await page.unroute(/v1\/elevation/);
    await page.route(/v1\/elevation/, () => new Promise(() => {}));
  }

  async function stopThenCancel(page) {
    await expect(page.locator('#route-weather-busy-toggle')).toBeVisible({ timeout: 30_000 });
    await page.locator('#route-weather-busy-toggle').click();
    await expect(page.locator('#route-weather-busy-cancel')).toBeVisible();
    await page.locator('#route-weather-busy-cancel').click();
  }

  test('cancelling a stuck per-card 集水區 compute closes the progress bar', async ({ page }) => {
    await setupRoute(page);
    await hangElevation(page);

    await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().click();
    await page.locator('.weather-card').first().waitFor();
    if (!(await page.locator('.weather-card.full').count())) {
      await page.locator('.weather-card .q-toggle').first().dispatchEvent('click');
    }
    await page.locator('.weather-card.full [data-wc-view="catchment"]').first().dispatchEvent('click');

    await stopThenCancel(page);
    await expect(overlay(page)).toHaveClass(/hidden/);
    await expect(page.locator('body')).not.toHaveClass(/route-weather-busy/);
  });

  test('a load started after a cancel completes and closes the bar', async ({ page }) => {
    await setupRoute(page);
    await hangElevation(page);

    await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().click();
    await page.locator('.weather-card').first().waitFor();
    if (!(await page.locator('.weather-card.full').count())) {
      await page.locator('.weather-card .q-toggle').first().dispatchEvent('click');
    }
    await page.locator('.weather-card.full [data-wc-view="catchment"]').first().dispatchEvent('click');
    await stopThenCancel(page);
    await expect(overlay(page)).toHaveClass(/hidden/);

    await page.unroute(/v1\/elevation/);
    await coneElevation(page);
    await openTool(page, '#btn-weather-tool');
    await page.locator('#btn-weather-quick-fetch').click();
    await expect(overlay(page)).toHaveClass(/hidden/, { timeout: 30_000 });
    await expect(page.locator('body')).not.toHaveClass(/route-weather-busy/);
  });

  test('cancelling the batch 集水區 load closes the bar and frees a re-run', async ({ page }) => {
    await setupRoute(page);
    await hangElevation(page);

    await openTool(page, '#btn-catchment-tool');
    await page.locator('#btn-catchment-quick-fetch').click();
    await stopThenCancel(page);
    await expect(overlay(page)).toHaveClass(/hidden/);

    await page.unroute(/v1\/elevation/);
    await coneElevation(page);
    await page.locator('#btn-catchment-quick-fetch').click();
    await expect(overlay(page)).toHaveClass(/hidden/, { timeout: 60_000 });
  });
});

// =========================================================================
// 3. Load Priority & Catchment Retention
// =========================================================================
test.describe('load priority & retention', () => {
  test.describe.configure({ retries: 0 });

  async function addWaypoint(page, fx, fy, expectedCount) {
    const items = wpCount(page);
    for (let attempt = 1; ; attempt++) {
      await settleIdle(page);
      await clickMap(page, fx, fy);
      try {
        await expect(items).toHaveCount(expectedCount, { timeout: 5_000 });
        break;
      } catch (err) {
        if (attempt >= 3) throw err;
      }
    }
    await settleIdle(page);
  }

  const catchmentCacheSize = (page) => page.evaluate(() =>
    Object.keys(JSON.parse(localStorage.getItem('mappingElf_catchmentCache') || '{}')).length);

  test('a data-less waypoint is loaded before waypoints that already have data', async ({ page }) => {
    test.setTimeout(180_000);
    await baseInit(page, {}, { onceKey: '__load_priority_setup' });
    await osrm(page);
    const order = [];
    await stubForecast(page, { sink: order, wet: true });
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);

    for (const [i, fx] of [0.3, 0.5, 0.7].entries()) {
      await addWaypoint(page, fx, 0.4, i + 1);
    }
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded'))
      .toHaveCount(3, { timeout: 60_000 });

    await page.unroute(/v1\/forecast/);
    await page.route(/v1\/forecast/, (route) => route.abort());
    await addWaypoint(page, 0.5, 0.62, 4);
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-placeholder'))
      .toHaveCount(1, { timeout: 20000 });

    const waypoints = await page.evaluate(() => JSON.parse(localStorage.getItem('mappingElf_waypoints') || '[]'));
    expect(waypoints.length).toBe(4);
    const near = (a, b) => Math.abs(a[0] - b[0]) < 0.004 && Math.abs(a[1] - b[1]) < 0.004;

    await page.unroute(/v1\/forecast/);
    order.length = 0;
    await stubForecast(page, { sink: order, wet: true });
    await openTool(page, '#btn-weather-tool');
    await page.locator('#btn-weather-quick-fetch').click();
    await overlayHidden(page, 40000);

    expect(order.length).toBeGreaterThan(1);
    expect(near(order[0], waypoints[waypoints.length - 1])).toBe(true);
  });

  test('catchment terrain data survives a weather-cache age wipe and is not re-downloaded', async ({ page }) => {
    const stats = { calls: 0 };
    await baseInit(page, {}, { onceKey: '__load_priority_setup' });
    await osrm(page);
    await stubForecast(page, { wet: true });
    await flood(page);
    await coneElevation(page, { stats });
    await page.goto('/');
    await waitForAppReady(page);

    await addWaypoint(page, 0.35, 0.4, 1);
    await addWaypoint(page, 0.6, 0.4, 2);
    await openTool(page, '#btn-catchment-tool');
    await page.locator('#btn-catchment-quick-fetch').click();
    await overlayHidden(page, 40000);
    await expect.poll(() => catchmentCacheSize(page), { timeout: 40000 }).toBeGreaterThan(0);
    const cachedBefore = await catchmentCacheSize(page);

    await page.evaluate(() => {
      const store = JSON.parse(localStorage.getItem('mappingElf_catchmentCache') || '{}');
      Object.values(store).forEach((e) => { e.updatedAt = 1; });
      localStorage.setItem('mappingElf_catchmentCache', JSON.stringify(store));
      localStorage.setItem('mappingElf_weatherCacheMaxAgeDays', '0.1');
    });
    await page.reload();
    await waitForAppReady(page);
    expect(await catchmentCacheSize(page)).toBe(cachedBefore);

    await overlayHidden(page, 40000);
    const callsBefore = stats.calls;
    await openTool(page, '#btn-catchment-tool');
    await page.locator('#btn-catchment-quick-fetch').click();
    await overlayHidden(page, 40000);
    expect(stats.calls).toBe(callsBefore);
    expect(await catchmentCacheSize(page)).toBe(cachedBefore);
  });

  test('catchment data is kept with the weather cache off, and 清除集水區資料 empties it', async ({ page }) => {
    await baseInit(page, { mappingElf_weatherCacheEnabled: '0' }, { onceKey: '__load_priority_setup' });
    await osrm(page);
    await stubForecast(page, { wet: true });
    await flood(page);
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);

    await addWaypoint(page, 0.35, 0.4, 1);
    await addWaypoint(page, 0.6, 0.4, 2);
    await openTool(page, '#btn-catchment-tool');
    await page.locator('#btn-catchment-quick-fetch').click();
    await overlayHidden(page, 40000);
    await expect.poll(() => catchmentCacheSize(page), { timeout: 40000 }).toBeGreaterThan(0);

    await page.locator('#btn-catchment-clear').click();
    await expect.poll(() => catchmentCacheSize(page)).toBe(0);
    expect(await page.evaluate(() =>
      Object.keys(JSON.parse(localStorage.getItem('mappingElf_catchmentCells') || '{}')).length)).toBe(0);
  });
});

// =========================================================================
// 4. Request Race Guards & Continuous Waypoint Placement
// =========================================================================
test.describe('request race guards', () => {
  function weatherPayload() {
    return {
      daily: {
        time: ['2026-05-20'],
        temperature_2m_max: [24],
        temperature_2m_min: [18],
        precipitation_sum: [0],
        weathercode: [1],
        windspeed_10m_max: [12],
        windgusts_10m_max: [18],
        sunrise: ['2026-05-20T05:10'],
        sunset: ['2026-05-20T18:30'],
        sunshine_duration: [18000],
        precipitation_probability_max: [10],
        uv_index_max: [7],
        shortwave_radiation_sum: [19],
      },
      hourly: {
        time: Array.from({ length: 24 }, (_, h) => `2026-05-20T${String(h).padStart(2, '0')}:00`),
        temperature_2m: Array.from({ length: 24 }, () => 21),
        apparent_temperature: Array.from({ length: 24 }, () => 20),
        relative_humidity_2m: Array.from({ length: 24 }, () => 65),
        dewpoint_2m: Array.from({ length: 24 }, () => 14),
        precipitation: Array.from({ length: 24 }, () => 0),
        precipitation_probability: Array.from({ length: 24 }, () => 10),
        weathercode: Array.from({ length: 24 }, () => 1),
        windspeed_10m: Array.from({ length: 24 }, () => 10),
        windgusts_10m: Array.from({ length: 24 }, () => 16),
        uv_index: Array.from({ length: 24 }, () => 4),
        visibility: Array.from({ length: 24 }, () => 10000),
        cloudcover: Array.from({ length: 24 }, () => 25),
      },
      elevation: 100,
    };
  }

  async function openRaceApp(page, options = {}) {
    const {
      routeDelayMs = 0,
      geocodeDelayMs = 0,
      routeEvents = [],
      geocodeEvents = [],
    } = options;

    await page.addInitScript(() => {
      localStorage.clear();
      localStorage.setItem('mappingElf_routeMode', 'walking');
      localStorage.setItem('mappingElf_roundTrip', '0');
      localStorage.setItem('mappingElf_oLoop', '0');
      localStorage.setItem('mappingElf_speedMode', '0');
      localStorage.setItem('mappingElf_segmentKm', '0');
      window.__mappingElfTestHooks = { events: [] };
    });

    await page.route('**/route/v1/**', async (route) => {
      const url = new URL(route.request().url());
      routeEvents.push({ type: 'start', url: route.request().url(), at: Date.now() });
      const coordPart = url.pathname.split('/').pop();
      const coords = coordPart.split(';').map((coord) => coord.split(',').map(Number));
      if (routeDelayMs > 0) await wait(routeDelayMs);
      routeEvents.push({ type: 'finish', url: route.request().url(), at: Date.now() });
      await route.fulfill({
        json: {
          code: 'Ok',
          routes: [{
            distance: 1000,
            duration: 1000,
            geometry: { type: 'LineString', coordinates: coords },
          }],
        },
      });
    });

    await page.route('**/v1/elevation**', async (route) => {
      const url = new URL(route.request().url());
      const count = (url.searchParams.get('latitude') || '').split(',').filter(Boolean).length || 3;
      await route.fulfill({ json: { elevation: Array.from({ length: count }, () => 100) } });
    });

    await page.route('**/v1/forecast**', async (route) => route.fulfill({ json: weatherPayload() }));
    await page.route('**/v1/archive**', async (route) => route.fulfill({ json: weatherPayload() }));

    await page.route('**/reverse?**', async (route) => {
      geocodeEvents.push({ type: 'reverse', url: route.request().url() });
      if (geocodeDelayMs > 0) await wait(geocodeDelayMs);
      await route.fulfill({
        json: {
          name: 'Old Peak',
          category: 'natural',
          type: 'peak',
          lat: '24.1000',
          lon: '121.1000',
          address: {},
        },
      });
    });

    await page.route('**/api/interpreter', async (route) => {
      geocodeEvents.push({ type: 'overpass', url: route.request().url() });
      if (geocodeDelayMs > 0) await wait(geocodeDelayMs);
      await route.fulfill({
        json: {
          elements: [{
            type: 'node',
            lat: 24.1,
            lon: 121.1,
            tags: { natural: 'peak', name: 'Old Peak' },
          }],
        },
      });
    });

    await page.goto('/');
    await waitForAppReady(page);
  }

  async function addWaypointsAtFractions(page, points) {
    const box = await page.locator('#map').boundingBox();
    expect(box).not.toBeNull();
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i];
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      await expect(wpCount(page)).toHaveCount(i + 1);
    }
  }

  async function expectHookEvent(page, type) {
    await expect.poll(async () => {
      const events = await page.evaluate(() => window.__mappingElfTestHooks?.events || []);
      return events.some((event) => event.type === type);
    }).toBe(true);
  }

  test('stale route result is discarded when a track is imported during planning', async ({ page }) => {
    const routeEvents = [];
    await openRaceApp(page, { routeDelayMs: 1500, routeEvents });

    await addWaypointsAtFractions(page, [[0.40, 0.50], [0.58, 0.50]]);
    await expect.poll(() => routeEvents.filter((event) => event.type === 'start').length).toBe(1);
    await expect(overlay(page)).toBeVisible();

    await page.locator('#gpx-file-input').setInputFiles(shortGpx);
    await expect.poll(() => page.evaluate(() => {
      const session = JSON.parse(localStorage.getItem('mappingElf_importedTrack') || 'null');
      return session?.coords?.length || 0;
    })).toBe(7);
    const importedDistance = await page.locator('#stat-distance').textContent();

    await expect.poll(
      () => routeEvents.filter((event) => event.type === 'finish').length,
      { timeout: 5000 },
    ).toBe(1);
    await expectHookEvent(page, 'route-plan-stale-discard');
    await page.waitForTimeout(800);

    expect(routeEvents.filter((event) => event.type === 'start')).toHaveLength(1);
    await expect(wpCount(page)).toHaveCount(3);
    expect(await page.locator('#stat-distance').textContent()).toBe(importedDistance);
    await expect.poll(() => page.evaluate(() => {
      const session = JSON.parse(localStorage.getItem('mappingElf_importedTrack') || 'null');
      return {
        coords: session?.coords?.length || 0,
        waypoints: session?.waypoints?.length || 0,
      };
    })).toEqual({ coords: 7, waypoints: 3 });
  });

  test('stale geocode result is discarded after waypoint state changes', async ({ page }) => {
    const geocodeEvents = [];
    await openRaceApp(page, { geocodeDelayMs: 700, geocodeEvents });

    await addWaypointsAtFractions(page, [[0.42, 0.52]]);
    await expect.poll(() => geocodeEvents.filter((event) => event.type === 'reverse').length).toBe(1);

    await page.locator('#btn-clear-route').evaluate((button) => button.click());
    await expect(wpCount(page)).toHaveCount(0);

    await expectHookEvent(page, 'geocode-stale-discard');
    await expect(wpCount(page)).toHaveCount(0);
  });

  test('editing, undo, and progress-bar cancel stay live while a route plan is in flight', async ({ page }) => {
    const routeEvents = [];
    await openRaceApp(page, { routeDelayMs: 4000, routeEvents });

    await addWaypointsAtFractions(page, [[0.40, 0.50], [0.58, 0.50]]);
    await expect.poll(() => routeEvents.filter((event) => event.type === 'start').length).toBe(1);
    await expect(overlay(page)).toBeVisible();

    expect(await page.evaluate(() => ({
      frozen: window.__mappingElfTestHooks?.mapManager?.isFrozen ?? null,
    }))).toEqual({ frozen: false });

    // Adding a waypoint while planning cancels the in-flight plan and keeps going.
    await clickMap(page, 0.49, 0.64);
    await expect(wpCount(page)).toHaveCount(3);

    // Progress-bar cancel button is visible during route planning and reverts to pre-plan state.
    const cancelBtn = page.locator('#route-weather-busy-cancel');
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();
    await expect(overlay(page)).toHaveClass(/hidden/);
    await expect(wpCount(page)).toHaveCount(1);
  });

  test('a superseded route request is aborted instead of blocking the fresh plan', async ({ page }) => {
    const routeEvents = [];
    await openRaceApp(page, { routeDelayMs: 6000, routeEvents });

    await addWaypointsAtFractions(page, [[0.40, 0.50], [0.58, 0.50]]);
    await expect.poll(() => routeEvents.filter((event) => event.type === 'start').length).toBe(1);

    await clickMap(page, 0.49, 0.64);
    await expect(wpCount(page)).toHaveCount(3);

    await expect.poll(
      () => routeEvents.filter((event) => event.type === 'start').length,
      { timeout: 4000 },
    ).toBe(2);
    const starts = routeEvents.filter((event) => event.type === 'start');
    expect(starts[1].at - starts[0].at).toBeLessThan(3000);
    await expectHookEvent(page, 'route-plan-stale-discard');
  });

  test('the brand splash is for the cold first plan only, not every re-plan', async ({ page }) => {
    const routeEvents = [];
    await openRaceApp(page, { routeDelayMs: 900, routeEvents });

    const brand = page.locator('#route-weather-busy-brand');
    await addWaypointsAtFractions(page, [[0.40, 0.50], [0.58, 0.50]]);
    await expect(overlay(page)).toBeVisible();
    await expect(brand).toBeVisible();
    await expect(overlay(page)).toBeHidden({ timeout: 20_000 });

    await clickMap(page, 0.49, 0.64);
    await expect(wpCount(page)).toHaveCount(3);
    await expect(overlay(page)).toBeVisible();
    await expect(brand).toBeHidden();
  });
});
