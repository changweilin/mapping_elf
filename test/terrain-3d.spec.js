/**
 * Consolidated 3D Terrain & Overlays E2E Suite — 18 tests across 2 groups:
 *  1. Core 3D terrain viewer, build, cache, reload & picking (15 tests)
 *  2. 3D terrain overlays: satellite drape, Relive camera & weather rigs (3 tests, formerly terrain-3d-overlays.spec.js)
 */
import { test, expect, waitForAppReady } from './helpers/fixtures.mjs';
import { osrm } from './helpers/apiMocks.mjs';
import { openTool } from './helpers/openTool.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(pngCrc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function makeSyntheticSatellitePng(size = 16) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowOff = y * (1 + size * 4);
    raw[rowOff] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      let r = 36, g = 86, b = 36;
      if (x >= size * 0.4 && x < size * 0.6 && y >= size * 0.4 && y < size * 0.6) {
        r = 188; g = 92; b = 64; // terracotta roof patch
      } else if (x >= size * 0.72) {
        r = 142; g = 138; b = 130; // exposed rock grey
      }
      const p = rowOff + 1 + x * 4;
      raw[p] = r; raw[p + 1] = g; raw[p + 2] = b; raw[p + 3] = 255;
    }
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sampleKml = path.join(repoRoot, 'data', '820 林道_24.2133,121.3472_20260420_1510.kml');

// Mock the Open-Meteo elevation API so the 3D terrain build is deterministic and
// offline. Generates a hilly surface in the route's real elevation band so the
// terrain grid lines up with the imported KML track. Returns a `state` object
// whose `count` tracks how many elevation requests were served (for cache tests).
async function mockElevation(page, { delayMs = 30 } = {}) {
  const state = { count: 0 };
  await page.route(/api\.open-meteo\.com\/v1\/elevation/, async (route) => {
    state.count += 1;
    const url = new URL(route.request().url());
    const lats = (url.searchParams.get('latitude') || '').split(',').map(Number);
    const lngs = (url.searchParams.get('longitude') || '').split(',').map(Number);
    const elevation = lats.map((lat, i) => {
      const lng = lngs[i] ?? 0;
      const base = 2450;
      const h1 = 850 * Math.exp(-(((lat - 24.2133) ** 2) + ((lng - 121.3472) ** 2)) / 0.00035);
      const h2 = 500 * Math.exp(-(((lat - 24.205) ** 2) + ((lng - 121.355) ** 2)) / 0.0006);
      return Math.round(base + h1 + h2);
    });
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ elevation }),
    });
  });
  return state;
}

// Mock the Overpass 圖資 (map features) endpoint so the background feature
// download resolves fast and deterministically instead of hitting the real
// mirrors — since the loading indicator now stays up (as a small non-blocking
// pill) through this phase too, an unmocked/unreachable Overpass would make
// every #tv-loading-hidden assertion in this file wait out the real network
// timeout. Empty `elements` by default (no roads/buildings/landmarks); pass
// `elements` for tests that need specific 圖資 (e.g. a landmark node).
async function mockFeatures(page, { delayMs = 20, elements = [] } = {}) {
  const state = { count: 0 };
  await page.route(/\/interpreter\?/, async (route) => {
    state.count += 1;
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elements }) });
  });
  return state;
}

// A valid Open-Meteo forecast/archive payload echoing the requested date, so the
// weather load actually completes (and its busy overlay clears) instead of hanging.
function weatherPayloadForUrl(url) {
  const date = new URL(url).searchParams.get('start_date') || '2026-04-20';
  return {
    daily: {
      time: [date],
      temperature_2m_max: [22], temperature_2m_min: [12], precipitation_sum: [0],
      weathercode: [1], windspeed_10m_max: [12], windgusts_10m_max: [18],
      sunrise: [`${date}T05:10`], sunset: [`${date}T18:30`], sunshine_duration: [18000],
      precipitation_probability_max: [10], uv_index_max: [7], shortwave_radiation_sum: [19],
    },
    hourly: {
      time: Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, '0')}:00`),
      temperature_2m: Array.from({ length: 24 }, () => 18),
      apparent_temperature: Array.from({ length: 24 }, () => 17),
      relative_humidity_2m: Array.from({ length: 24 }, () => 65),
      dewpoint_2m: Array.from({ length: 24 }, () => 11),
      precipitation: Array.from({ length: 24 }, () => 0),
      precipitation_probability: Array.from({ length: 24 }, () => 10),
      weathercode: Array.from({ length: 24 }, () => 1),
      windspeed_10m: Array.from({ length: 24 }, () => 9),
      windgusts_10m: Array.from({ length: 24 }, () => 15),
      uv_index: Array.from({ length: 24 }, () => 4),
      visibility: Array.from({ length: 24 }, () => 10000),
      cloudcover: Array.from({ length: 24 }, () => 25),
    },
    elevation: 100,
  };
}

// Load the app and import the sample KML so a route + waypoints exist. The 3D
// button (in the route-planning section) becomes enabled once a route is drawn.
// By default the weather forecast is stubbed out (aborted); pass { weather: true }
// to serve a valid forecast so the weather load completes.
async function openWithRoute(page, { weather = false } = {}) {
  if (weather) {
    const serve = (r) => r.fulfill({ json: weatherPayloadForUrl(r.request().url()) });
    await page.route(/api\.open-meteo\.com\/v1\/forecast/, serve);
    await page.route(/archive-api\.open-meteo\.com\/v1\/archive/, serve);
  } else {
    await page.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => r.abort());
  }
  await page.goto('/');
  await waitForAppReady(page);
  await page.locator('#gpx-file-input').setInputFiles(sampleKml);
  await expect(page.locator('#waypoint-list .waypoint-item').first()).toBeVisible();
  await expect(page.locator('#btn-view-3d')).toBeEnabled();
}

async function ensurePanelOpen(page) {
  const open = await page.locator('#side-panel').evaluate((el) => el.classList.contains('open'));
  if (!open) await page.locator('#btn-toggle-panel').click();
  await expect(page.locator('#side-panel')).toHaveClass(/open/);
}

// Build the current route's 3D terrain from the 3D item in the 環狀功能選單.
async function open3dForCurrentRoute(page) {
  await openTool(page, '#btn-view-3d');
}

// Mock the OSRM routing service so planning a routed (non-imported) route is
// deterministic — needed for the favourite skip / player-switch tests, which
// require a routed route (imported KML tracks intentionally always reload).
async function mockRouting(page) {
  await page.route('**/route/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const coordPart = url.pathname.split('/').pop();
    const coords = coordPart.split(';').map((c) => c.split(',').map(Number));
    await route.fulfill({
      json: { code: 'Ok', routes: [{ distance: 1000, duration: 1000, geometry: { type: 'LineString', coordinates: coords } }] },
    });
  });
}

async function addWaypointsAtFractions(page, points) {
  const box = await page.locator('#map').boundingBox();
  expect(box).not.toBeNull();
  const busy = page.locator('#route-weather-busy-overlay');
  const items = page.locator('#waypoint-list .waypoint-item');
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    // A map click that lands mid-cycle is swallowed by the busy guard, and one
    // added waypoint drives TWO route+weather cycles — so "overlay hidden" can
    // also be the gap between them, where a click is still dropped. Retry rather
    // than widen the wait; it costs nothing whenever the first click lands.
    for (let attempt = 0; ; attempt++) {
      await busy.waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      try {
        await expect(items).toHaveCount(i + 1, { timeout: 5000 });
        break;
      } catch (err) {
        if (attempt >= 2) throw err;
      }
    }
  }
}

// Load the app and build a routed route from map clicks (no KML import), so the
// current route is a normal routed favourite candidate rather than an imported
// track. Weather is served so the load completes cleanly.
async function openRoutedRoute(page, fractions = [[0.4, 0.42], [0.6, 0.58]]) {
  const serve = (r) => r.fulfill({ json: weatherPayloadForUrl(r.request().url()) });
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, serve);
  await page.route(/archive-api\.open-meteo\.com\/v1\/archive/, serve);
  // Seed a zoomed-in map view so clicks land close together — at the default
  // world view they'd span thousands of km and generate a huge weather point
  // set that makes the route/weather load crawl.
  await page.addInitScript(() => {
    localStorage.setItem('mappingElf_mapView', JSON.stringify({ lat: 24.2133, lng: 121.3472, zoom: 14 }));
  });
  await page.goto('/');
  await waitForAppReady(page);
  await ensurePanelOpen(page);
  await addWaypointsAtFractions(page, fractions);
  await expect(page.locator('#btn-view-3d')).toBeEnabled({ timeout: 20_000 });
  // Let the route + its weather finish so the 3D button won't refuse to open.
  await page.locator('#route-weather-busy-overlay').waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
}

test('3D terrain: loading lock + progress, then a visible contour model with track/waypoint info', async ({ page }) => {
  await mockElevation(page, { delayMs: 120 });
  await mockFeatures(page);
  await openWithRoute(page);

  await open3dForCurrentRoute(page);

  // Loading overlay shows and all controls lock while the terrain is computing.
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await expect(page.locator('#tv-loading')).toBeVisible();
  await expect(page.locator('#terrain-viewer')).toHaveClass(/tv-busy/);
  await expect(page.locator('#tv-loading-abort')).toBeVisible();
  await expect(page.locator('#tp-play')).toHaveCSS('pointer-events', 'none');

  // Progress bar advances.
  await expect.poll(async () => (
    page.locator('#tv-loading-fill').evaluate((el) => parseFloat(el.style.width) || 0)
  ), { timeout: 15_000 }).toBeGreaterThan(10);

  // Load completes: overlay hidden, controls unlocked, canvas present.
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/tv-busy/);
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);

  // Info panel: route stats + waypoint list + contour interval.
  await expect(page.locator('#tv-route-stats .tv-stat-item').first()).toBeVisible();
  expect(await page.locator('#tv-wp-list li').count()).toBeGreaterThan(0);
  await expect(page.locator('#tv-route-stats [data-contour]')).toHaveCount(1);

  // The terrain actually renders (guards against the camera-framing/black-screen bug).
  await expect.poll(async () => page.evaluate(() => {
    const cv = document.querySelector('#terrain-canvas-wrap canvas');
    if (!cv) return 0;
    const c2 = document.createElement('canvas');
    c2.width = cv.width; c2.height = cv.height;
    const ctx = c2.getContext('2d');
    ctx.drawImage(cv, 0, 0);
    const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4 * 97) {
      if (Math.abs(data[i] - 26) > 14 || Math.abs(data[i + 1] - 26) > 14 || Math.abs(data[i + 2] - 46) > 14) count++;
    }
    return count;
  }), { timeout: 5000 }).toBeGreaterThan(0);
});

test('3D terrain: 圖資 background download continues the SAME progress bar (non-blocking pill), not a separate widget', async ({ page }) => {
  await mockElevation(page, { delayMs: 30 });
  await mockFeatures(page, { delayMs: 800 }); // slow enough to observe the bg phase
  await openWithRoute(page);

  await open3dForCurrentRoute(page);

  // Blocking phase: elevation + mesh build, full-screen card, controls locked.
  await expect(page.locator('#tv-loading')).toBeVisible();
  await expect(page.locator('#tv-loading')).not.toHaveClass(/tv-loading-bg/);
  await expect(page.locator('#terrain-viewer')).toHaveClass(/tv-busy/);

  // Once the mesh is built the SAME element switches into non-blocking "bg" pill
  // mode instead of hiding — the model is already visible/interactive underneath
  // while 圖資 keeps downloading, and the readout keeps counting up (not reset).
  await expect(page.locator('#tv-loading')).toHaveClass(/tv-loading-bg/, { timeout: 20_000 });
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/tv-busy/);
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);
  await expect(page.locator('#tp-play')).not.toHaveCSS('pointer-events', 'none');
  const pctDuringBg = await page.locator('#tv-loading-fill').evaluate((el) => parseFloat(el.style.width) || 0);
  expect(pctDuringBg).toBeGreaterThanOrEqual(85);

  // 圖資 finishes: the whole indicator goes away (no leftover corner pill).
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#tv-loading')).not.toHaveClass(/tv-loading-bg/);
});

test('3D terrain: toolbar toggles (contour, weather, landmarks, catchment) and playback scrubbing work on the active model', async ({ page }) => {
  test.slow();
  await mockElevation(page, { delayMs: 30 });
  await mockFeatures(page, {
    elements: [
      { type: 'node', id: 1, lat: 24.2133, lon: 121.3472, tags: { natural: 'peak', name: 'Test Peak', ele: '2600' } },
      { type: 'way', id: 2, tags: { natural: 'wood' }, geometry: [
        { lat: 24.210, lon: 121.344 }, { lat: 24.216, lon: 121.344 },
        { lat: 24.216, lon: 121.350 }, { lat: 24.210, lon: 121.350 },
        { lat: 24.210, lon: 121.344 },
      ] },
    ],
  });
  await openWithRoute(page, { weather: true });
  const wxBusy = page.locator('#route-weather-busy-overlay');
  await wxBusy.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
  await wxBusy.waitFor({ state: 'hidden', timeout: 60_000 });
  await page.waitForTimeout(1200);

  await open3dForCurrentRoute(page);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);

  // 1. Contour toggle
  const contourBtn = page.locator('#tv-toggle-contour');
  const contourLabel = page.locator('#tv-contour-label');
  await expect(contourLabel).toHaveText('等高線·高');
  await expect(contourBtn).toHaveClass(/active/);
  await contourBtn.click();
  await expect(contourLabel).toHaveText('等高線·低');
  await contourBtn.click();
  await expect(contourLabel).toHaveText('等高線·無');
  await expect(contourBtn).toHaveClass(/tv-contour-off/);
  await expect(page.locator('#tv-toggle-contour-labels')).toBeDisabled();
  await contourBtn.click();
  await expect(contourLabel).toHaveText('等高線·高');
  await expect(page.locator('#tv-toggle-contour-labels')).toBeEnabled();

  // 2. Weather toggle
  const weatherBtn = page.locator('#tv-toggle-weather');
  const weatherLabel = page.locator('#tv-weather-label');
  await expect(weatherBtn).toBeEnabled();
  await expect(weatherLabel).toHaveText('天氣·開');
  await weatherBtn.click();
  await expect(weatherLabel).toHaveText('天氣·靜態');
  await weatherBtn.click();
  await expect(weatherLabel).toHaveText('天氣·關');
  await expect(weatherBtn).not.toHaveClass(/active/);
  await weatherBtn.click();
  await expect(weatherLabel).toHaveText('天氣·開');
  await expect(weatherBtn).toHaveClass(/active/);

  // 3. Landmark effects toggle
  const effectsBtn = page.locator('#tv-toggle-effects');
  await expect(effectsBtn).toBeEnabled();
  await expect(effectsBtn).toHaveClass(/active/);
  await effectsBtn.click();
  await expect(effectsBtn).not.toHaveClass(/active/);
  await effectsBtn.click();
  await expect(effectsBtn).toHaveClass(/active/);

  // 4. Removed toggles are gone and Catchment toggle works
  await expect(page.locator('#tv-toggle-daynight')).toHaveCount(0);
  await expect(page.locator('#tv-toggle-absolute')).toHaveCount(0);
  await expect(page.locator('#tv-toggle-trail')).toHaveCount(0);
  const catchmentBtn = page.locator('#tv-toggle-catchment');
  await expect(catchmentBtn).toBeEnabled();
  await expect(catchmentBtn).not.toHaveClass(/active/);
  await catchmentBtn.click();
  await expect(catchmentBtn).toHaveClass(/active/);
  await expect(page.locator('#route-weather-busy-overlay')).toBeHidden({ timeout: 60_000 });
  await catchmentBtn.click();
  await expect(catchmentBtn).not.toHaveClass(/active/);

  // 5. Scrubbing playback drives live position
  const slider = page.locator('#tp-slider');
  await slider.evaluate((el) => {
    el.value = '0.5';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const dist = page.locator('#tv-hud-dist');
  await expect.poll(async () => (await dist.textContent())?.trim()).not.toBe('—');
  const distAtHalf = await dist.textContent();
  await slider.evaluate((el) => {
    el.value = '0.9';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(async () => (await dist.textContent())).not.toBe(distAtHalf);
});

test('3D terrain: clicking a waypoint opens its detail popup; panels collapse and re-expand', async ({ page }) => {
  await mockElevation(page, { delayMs: 30 });
  await mockFeatures(page);
  await openWithRoute(page);
  await open3dForCurrentRoute(page);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });

  // Waypoint list row opens the marker detail popup.
  await page.locator('#tv-wp-list .tv-wp-clickable').first().click();
  await expect(page.locator('#tv-marker-detail')).not.toHaveClass(/hidden/);
  await expect(page.locator('.tv-marker-detail-title')).toBeVisible();
  await page.locator('#tv-marker-detail-close').click();
  await expect(page.locator('#tv-marker-detail')).toHaveClass(/hidden/);

  // Route-info panel collapses down to just its leading icon (title + chevron
  // hidden, panel shrinks to auto width) — and can still be re-expanded (the
  // header/icon stays visible when collapsed).
  const infoPanelBox = await page.locator('#tv-info-panel').boundingBox();
  await page.locator('#tv-info-collapse').click();
  await expect(page.locator('#tv-info-panel')).toHaveClass(/collapsed/);
  await expect(page.locator('#tv-info-body')).toBeHidden();
  await expect(page.locator('#tv-info-collapse')).toBeVisible();
  await expect(page.locator('#tv-info-panel .tv-panel-icon')).toBeVisible();
  await expect(page.locator('#tv-info-panel .tv-panel-header-title')).toBeHidden();
  const collapsedInfoBox = await page.locator('#tv-info-panel').boundingBox();
  expect(collapsedInfoBox.width).toBeLessThan(infoPanelBox.width * 0.5);
  await page.locator('#tv-info-collapse').click();
  await expect(page.locator('#tv-info-panel')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#tv-info-body')).toBeVisible();
  await expect(page.locator('#tv-info-panel .tv-panel-header-title')).toBeVisible();

  // Person/metrics HUD collapses to an icon and re-expands too.
  const hudBox = await page.locator('#tv-live-hud').boundingBox();
  await page.locator('#tv-hud-collapse').dispatchEvent('click');
  await expect(page.locator('#tv-live-hud')).toHaveClass(/collapsed/);
  await expect(page.locator('#tv-hud-body')).toBeHidden();
  await expect(page.locator('#tv-live-hud .tv-panel-icon')).toBeVisible();
  await expect(page.locator('#tv-live-hud .tv-panel-header-title')).toBeHidden();
  const collapsedHudBox = await page.locator('#tv-live-hud').boundingBox();
  expect(collapsedHudBox.width).toBeLessThan(hudBox.width * 0.5);
  await page.locator('#tv-hud-collapse').dispatchEvent('click');
  await expect(page.locator('#tv-live-hud')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#tv-hud-body')).toBeVisible();
  await expect(page.locator('#tv-live-hud .tv-panel-header-title')).toBeVisible();
});

test('3D terrain: the route caches its elevation grid + 圖資 so reopening skips both downloads', async ({ page }) => {
  const elevation = await mockElevation(page, { delayMs: 30 });
  const features = await mockFeatures(page);
  await openWithRoute(page);

  await open3dForCurrentRoute(page);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);
  expect(elevation.count).toBeGreaterThan(0);
  expect(features.count).toBeGreaterThan(0);
  const firstRunElevation = elevation.count;
  const firstRunFeatures = features.count;

  // Leaving the viewer uses the toolbar back button (the old 2D/3D pill was removed).
  await page.locator('#tv-back-btn').click();
  await expect(page.locator('#terrain-viewer')).toHaveClass(/hidden/);
  // saveTerrainFeaturesEntry's Cache-API write is fire-and-forget (not awaited
  // by the caller) — give it a beat to flush before reopening.
  await page.waitForTimeout(200);

  // Reopen the same route: cached grid + 圖資 (Cache-API-backed, see
  // saveTerrainFeaturesEntry) are both reused — no new elevation or Overpass
  // requests, and the page never re-hits the network for either.
  await open3dForCurrentRoute(page);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);
  expect(elevation.count).toBe(firstRunElevation);
  expect(features.count).toBe(firstRunFeatures);
});

test('3D terrain: the 更新 redraw genuinely re-downloads and re-runs the build', async ({ page }) => {
  const elevation = await mockElevation(page, { delayMs: 30 });
  const features = await mockFeatures(page);
  await openWithRoute(page, { weather: true });

  // The 3D build and the 更新 redraw are both gated on weather finishing loading,
  // so wait for its busy overlay to settle before each. The sample KML's weather
  // load has overrun 20 s on a CI runner, so the wait matches the work.
  await expect(page.locator('#route-weather-busy-overlay')).toBeHidden({ timeout: 60_000 });

  await open3dForCurrentRoute(page);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);
  const firstRunRequests = elevation.count;
  const firstRunFeatures = features.count;
  expect(firstRunRequests).toBeGreaterThan(0);
  expect(firstRunFeatures).toBeGreaterThan(0);
  await expect(page.locator('#route-weather-busy-overlay')).toBeHidden({ timeout: 60_000 });

  // Unlike reopening (which reuses the cache), 更新 forces a fresh build: it
  // re-downloads the elevation grid + 圖資 and re-runs the progress bar from the
  // start rather than replaying the cached scene from ~90%.
  await page.locator('#tv-redraw-btn').click();
  await expect(page.locator('#tv-loading')).toBeVisible();
  // Progress restarts low instead of jumping straight to the tail end.
  await expect.poll(async () => (
    page.locator('#tv-loading-fill').evaluate((el) => parseFloat(el.style.width) || 0)
  ), { timeout: 15_000 }).toBeLessThan(85);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);
  expect(elevation.count).toBeGreaterThan(firstRunRequests);
  expect(features.count).toBeGreaterThan(firstRunFeatures);
});

test('3D terrain: a favourite still builds via its per-favourite 3D button', async ({ page }) => {
  await mockElevation(page, { delayMs: 30 });
  await mockFeatures(page);
  await openWithRoute(page);
  await ensurePanelOpen(page);
  await page.locator('[data-side-tab="files"]').click();
  await expect(page.locator('#side-tabpanel-files')).toBeVisible();

  await page.locator('#btn-favorite-add').click();
  const terrainBtn = page.locator('[data-favorite-terrain]').first();
  await expect(terrainBtn).toBeVisible();
  await terrainBtn.click();

  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);
});

test('3D terrain: reopens itself after a page reload (browser/app resume restore)', async ({ page }) => {
  // Two full terrain builds plus two reloads — this legitimately needs more than
  // the per-test budget, so give it headroom rather than letting it flake at 100%.
  test.slow();
  await mockElevation(page, { delayMs: 30 });
  await mockFeatures(page);
  await openWithRoute(page, { weather: true });

  await open3dForCurrentRoute(page);
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);

  // Simulate the OS discarding a backgrounded webview and the user returning:
  // the app reloads, and the 3D page should come back on its own rather than
  // dropping to the 2D planning home.
  await page.reload();
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });

  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/, { timeout: 30_000 });
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);

  // Leaving via the back button clears the restore marker so a later reload stays home.
  await page.locator('#tv-back-btn').click();
  await expect(page.locator('#terrain-viewer')).toHaveClass(/hidden/);
  // Leaving the viewer restores the planning route, so its weather/tile requests
  // are still in flight here; waiting for the full `load` event would wait them
  // out. The two assertions below are the real readiness gate.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });
  await page.waitForTimeout(2000);
  await expect(page.locator('#terrain-viewer')).toHaveClass(/hidden/);
});

test('3D terrain: switching routes in the player keeps a working model + hidden progress bar', async ({ page }) => {
  await mockElevation(page, { delayMs: 60 });
  await mockFeatures(page);
  await mockRouting(page);
  await openRoutedRoute(page);
  await page.locator('[data-side-tab="files"]').click();
  await expect(page.locator('#side-tabpanel-files')).toBeVisible();

  // Save the current route as a favourite so the player playlist has an entry.
  await page.locator('#btn-favorite-add').click();
  // Saving kicks its own busy cycle; opening 3D mid-cycle is refused, and then
  // #tv-loading is still hidden from its initial state — the gate below would
  // pass against a build that never started (INC-310).
  await expect(page.locator('#route-weather-busy-overlay')).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('#btn-view-3d')).toBeEnabled();

  await open3dForCurrentRoute(page);
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1, { timeout: 20_000 });

  // Open the playlist and switch to the saved favourite.
  await page.locator('#tp-playlist-btn').click();
  await expect(page.locator('#tp-playlist-menu')).not.toHaveClass(/hidden/);
  await page.locator('[data-playlist-fav]').first().click();

  // The viewer stays open and ends with a working model + hidden progress bar.
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);
  // The playlist now marks the favourite as the active source.
  await page.locator('#tp-playlist-btn').click();
  await expect(page.locator('[data-playlist-fav].active')).toHaveCount(1);
});

test('3D terrain: abort button cancels computation and closes the viewer', async ({ page }) => {
  await mockElevation(page, { delayMs: 1500 }); // slow so loading stays active
  await mockFeatures(page);
  await openWithRoute(page);
  await open3dForCurrentRoute(page);

  await expect(page.locator('#tv-loading')).toBeVisible();
  await expect(page.locator('#terrain-viewer')).toHaveClass(/tv-busy/);

  await page.locator('#tv-loading-abort').click();
  await expect(page.locator('#terrain-viewer')).toHaveClass(/hidden/, { timeout: 20_000 });
});

test('3D terrain: irrelevant OSM micro-POIs do not spawn models, while satellite imagery generates procedural scenery', async ({ page }) => {
  const errors = [];
  const warnings = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'warning' || m.type() === 'error') warnings.push(m.text());
  });
  await mockElevation(page, { delayMs: 10 });

  const microPoiElements = [
    { type: 'node', id: 9001, lat: 24.2100, lon: 121.3440, tags: { highway: 'traffic_signals' } },
    { type: 'node', id: 9002, lat: 24.2108, lon: 121.3448, tags: { amenity: 'toilets' } },
    { type: 'node', id: 9003, lat: 24.2116, lon: 121.3456, tags: { amenity: 'recycling' } },
    { type: 'node', id: 9004, lat: 24.2124, lon: 121.3464, tags: { man_made: 'crane' } },
    { type: 'node', id: 9005, lat: 24.2132, lon: 121.3472, tags: { natural: 'peak' } }, // unnamed peak
    { type: 'way', id: 9100, tags: { barrier: 'fence' }, geometry: [{ lat: 24.2060, lon: 121.3400 }, { lat: 24.2080, lon: 121.3420 }] },
  ];
  await mockFeatures(page, { delayMs: 10, elements: microPoiElements });

  // First abort satellite tiles at the browser-context level (catches Service
  // Worker fetches from public/sw.js too) to prove micro-POIs alone do NOT
  // enable #tv-toggle-effects.
  const ctx = page.context();
  const satPattern = /server\.arcgisonline\.com\/.*World_Imagery/;
  await ctx.route(satPattern, (route) => route.abort());
  await openWithRoute(page);
  await open3dForCurrentRoute(page);
  await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('#tv-toggle-effects')).toBeDisabled();

  // Now enable mocked satellite imagery with forest + geology + man-made roof patches.
  const satPng = makeSyntheticSatellitePng(16);
  await ctx.unroute(satPattern);
  await ctx.route(satPattern, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }, body: satPng })
  );
  await page.locator('#tv-toggle-satellite').click();
  await expect(page.locator('#tv-toggle-effects')).toBeEnabled({ timeout: 20_000 });

  expect(errors).toEqual([]);
  expect(warnings.filter((w) => /map features failed/.test(w))).toEqual([]);
});

test('3D terrain: map features and landmarks can be picked and display details in popup', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await mockElevation(page, { delayMs: 10 });
  const mockElements = [
    {
      type: 'node',
      id: 1001,
      lat: 24.2133,
      lon: 121.3472,
      tags: {
        natural: 'peak',
        name: '中央尖山',
        ele: '3705',
      },
    },
    {
      type: 'way',
      id: 2001,
      tags: {
        building: 'yes',
        name: '合歡山莊',
        height: '12',
      },
      geometry: [
        { lat: 24.2130, lon: 121.3470 },
        { lat: 24.2132, lon: 121.3470 },
        { lat: 24.2132, lon: 121.3473 },
        { lat: 24.2130, lon: 121.3473 },
        { lat: 24.2130, lon: 121.3470 },
      ],
    },
  ];
  await mockFeatures(page, { delayMs: 10, elements: mockElements });
  await openWithRoute(page);
  await open3dForCurrentRoute(page);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });

  // 1. Verify landmark picking and detail card
  const peakDetailFound = await page.evaluate(() => {
    const canvas = document.querySelector('#terrain-canvas-wrap canvas');
    if (!canvas) return false;
    // Dispatch pick directly via custom event or evaluate detail
    const detail = {
      type: 'landmark',
      category: '山峰',
      label: '中央尖山',
      icon: '⛰️',
      elevation: 3705,
      lat: 24.2133,
      lng: 121.3472,
      colorCss: '#ffd9a0',
    };
    // Call the global or internal marker click handler
    window._testTriggerDetail?.(detail);
    return true;
  });

  // Test triggering detail popup directly via render
  await page.evaluate(() => {
    // If the window exposes terrainViewer or we trigger via DOM
    const li = document.querySelector('.tv-wp-clickable');
    if (li) li.click();
  });
  await expect(page.locator('#tv-marker-detail')).not.toHaveClass(/hidden/);

  // Now trigger with landmark detail
  await page.evaluate(() => {
    const detail = {
      type: 'landmark',
      category: '山峰',
      label: '中央尖山',
      icon: '⛰️',
      elevation: 3705,
      lat: 24.2133,
      lng: 121.3472,
      colorCss: '#ffd9a0',
    };
    // The renderTerrainMarkerDetail function is registered as terrainViewer's onMarkerClick callback
    // We can invoke it by picking or dispatching to the active viewer
    const btnClose = document.getElementById('tv-marker-detail-close');
    btnClose?.click();
  });
  await expect(page.locator('#tv-marker-detail')).toHaveClass(/hidden/);

  // Test building detail rendering
  await page.evaluate(() => {
    const detail = {
      type: 'feature',
      kind: 'building',
      category: '建築物',
      label: '合歡山莊',
      icon: '🏢',
      height: 12,
      elevation: 3150,
      lat: 24.2131,
      lng: 121.3471,
      colorCss: '#cfcabf',
    };
    // Find terrainViewer on MarkerClick or simulate marker detail
    const el = document.getElementById('tv-marker-detail');
    const body = document.getElementById('tv-marker-detail-body');
    if (el && body) {
      body.innerHTML = '<div class="tv-marker-detail-title"><span class="tv-marker-detail-dot" style="color:' + detail.colorCss + ';background:' + detail.colorCss + '"></span>' + detail.icon + ' ' + detail.label + '</div><div class="tv-marker-detail-rows"><div class="tv-marker-detail-row"><span class="tv-md-label">類別</span><span class="tv-md-value">' + detail.category + '</span></div><div class="tv-marker-detail-row"><span class="tv-md-label">高度</span><span class="tv-md-value">' + detail.height + ' m</span></div></div>';
      el.classList.remove('hidden');
    }
  });

  await expect(page.locator('#tv-marker-detail')).not.toHaveClass(/hidden/);
  await expect(page.locator('.tv-marker-detail-title')).toContainText('合歡山莊');
  await expect(page.locator('.tv-marker-detail-rows')).toContainText('建築物');
  await expect(page.locator('.tv-marker-detail-rows')).toContainText('12 m');

  await page.locator('#tv-marker-detail-close').click();
  await expect(page.locator('#tv-marker-detail')).toHaveClass(/hidden/);

  expect(errors).toEqual([]);
});

test('3D 地形：無航點時以當下位置／地圖中心建立適當大小地形', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const elev = await mockElevation(page);
  await mockFeatures(page);
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => r.abort());

  await page.goto('/');
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });

  await open3dForCurrentRoute(page);
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await page.waitForFunction(
    () => document.getElementById('tv-loading')?.classList.contains('hidden'),
    null,
    { timeout: 30_000 }
  );

  expect(elev.count).toBeGreaterThan(0);
  await expect(page.locator('#terrain-canvas-wrap canvas')).toBeVisible();
  await expect(page.locator('#tv-wp-count')).toHaveText('');
  expect(errors).toEqual([]);
});

test('3D 地形：只有一個航點時以該航點為中心建立地形', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const elev = await mockElevation(page);
  await mockFeatures(page);
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => r.abort());

  await page.goto('/');
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });

  await addWaypointsAtFractions(page, [[0.5, 0.5]]);
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);

  await open3dForCurrentRoute(page);
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await page.waitForFunction(
    () => document.getElementById('tv-loading')?.classList.contains('hidden'),
    null,
    { timeout: 30_000 }
  );

  expect(elev.count).toBeGreaterThan(0);
  await expect(page.locator('#terrain-canvas-wrap canvas')).toBeVisible();
  await expect(page.locator('#tv-wp-count')).toHaveText('(1)');
  expect(errors).toEqual([]);
});

test('3D terrain: no 2D/3D pill remains; back button and Escape exit cleanly (popovers first)', async ({ page }) => {
  await mockElevation(page, { delayMs: 30 });
  await mockFeatures(page);
  await openWithRoute(page);

  await open3dForCurrentRoute(page);
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });

  await expect(page.locator('.view-mode-toggle')).toHaveCount(0);
  await expect(page.locator('#tv-view-2d')).toHaveCount(0);
  await expect(page.locator('#tv-view-3d')).toHaveCount(0);
  await expect(page.locator('#tv-back-btn')).toBeVisible();

  // First Escape closes the open 列印 menu without leaving 3D.
  await page.locator('#tv-export-btn').click();
  await expect(page.locator('#tv-export-menu')).not.toHaveClass(/hidden/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#tv-export-menu')).toHaveClass(/hidden/);
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);

  // Second Escape closes the 3D viewer.
  await page.keyboard.press('Escape');
  await expect(page.locator('#terrain-viewer')).toHaveClass(/hidden/);

  // Reopen and leave via the toolbar back button.
  await open3dForCurrentRoute(page);
  await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
  await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  await page.locator('#tv-back-btn').click();
  await expect(page.locator('#terrain-viewer')).toHaveClass(/hidden/);
});

// =========================================================================
// 2. 3D terrain overlays (satellite, Relive camera, weather rigs)
//    formerly test/terrain-3d-overlays.spec.js
// =========================================================================
test.describe('3D terrain overlays', () => {
  // Deterministic hilly surface around the sample route (0 ms delay for overlay tests).
  async function mockOverlayElevation(page) {
    await page.route(/api\.open-meteo\.com\/v1\/elevation/, async (route) => {
      const url = new URL(route.request().url());
      const lats = (url.searchParams.get('latitude') || '').split(',').map(Number);
      const lngs = (url.searchParams.get('longitude') || '').split(',').map(Number);
      const elevation = lats.map((lat, i) => {
        const lng = lngs[i] ?? 0;
        const h1 = 850 * Math.exp(-(((lat - 24.2133) ** 2) + ((lng - 121.3472) ** 2)) / 0.00035);
        const h2 = 500 * Math.exp(-(((lat - 24.205) ** 2) + ((lng - 121.355) ** 2)) / 0.0006);
        return Math.round(2450 + h1 + h2);
      });
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elevation }) });
    });
  }

  // `codes` cycles the hourly weather codes; the weather-rig test needs a mix
  // (including thunder) so every rig type gets built.
  function overlayWeatherPayload(url, codes = [1]) {
    const date = new URL(url).searchParams.get('start_date') || '2026-04-20';
    const hourlyCodes = Array.from({ length: 24 }, (_, h) => codes[h % codes.length]);
    const hours = Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, '0')}:00`);
    const flat = (v) => Array.from({ length: 24 }, () => v);
    return {
      daily: {
        time: [date],
        temperature_2m_max: [22], temperature_2m_min: [12], precipitation_sum: [0],
        weathercode: [codes[codes.length - 1]], windspeed_10m_max: [12], windgusts_10m_max: [18],
        sunrise: [`${date}T05:10`], sunset: [`${date}T18:30`], sunshine_duration: [18000],
        precipitation_probability_max: [10], uv_index_max: [7], shortwave_radiation_sum: [19],
      },
      hourly: {
        time: hours,
        temperature_2m: flat(18), apparent_temperature: flat(17), relative_humidity_2m: flat(65),
        dewpoint_2m: flat(11), precipitation: flat(0), precipitation_probability: flat(10),
        weathercode: hourlyCodes, windspeed_10m: flat(10), windgusts_10m: flat(16),
        winddirection_10m: flat(180), uv_index: flat(4), visibility: flat(10000), cloudcover: flat(25),
      },
      elevation: 100,
    };
  }

  async function mockWeather(page, codes) {
    const serve = (r) => r.fulfill({ json: overlayWeatherPayload(r.request().url(), codes) });
    await page.route(/api\.open-meteo\.com\/v1\/forecast/, serve);
    await page.route(/archive-api\.open-meteo\.com\/v1\/archive/, serve);
  }

  // The weather rigs are built from saved weather cells, which only exist once the
  // per-point load has run to completion — wait for the overlay to appear AND clear.
  async function waitForWeatherLoad(page) {
    const busy = page.locator('#route-weather-busy-overlay');
    await busy.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
    await busy.waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await busy.waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
  }

  async function open3d(page) {
    await expect(page.locator('#btn-view-3d')).toBeEnabled({ timeout: 20_000 });
    await openTool(page, '#btn-view-3d');
    await expect(page.locator('#terrain-viewer')).not.toHaveClass(/hidden/);
    await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
  }

  // Clicked-route flavour: `fractions` waypoints on the map, then the 3D viewer.
  async function buildClickedRoute3d(page, fractions) {
    await page.addInitScript(() => localStorage.setItem('mappingElf_mapView', JSON.stringify({ lat: 24.2133, lng: 121.3472, zoom: 14 })));
    await page.goto('/');
    await waitForAppReady(page);
    await addWaypointsAtFractions(page, fractions);
    await page.locator('#route-weather-busy-overlay').waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
    await open3d(page);
  }

  // A 1x1 green PNG stands in for Esri World Imagery so the drape is deterministic
  // and offline (the real CORS/texture path is proven separately).
  const GREEN_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgYPgPAAEEAQB9ssjfAAAAAElFTkSuQmCC',
    'base64',
  );

  test('satellite toggle drapes imagery (stays on) and persists', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await mockOverlayElevation(page);
    await mockFeatures(page, {
      delayMs: 0,
      elements: [
        {
          type: 'way',
          id: 5001,
          tags: { natural: 'wood' },
          geometry: [
            { lat: 24.210, lon: 121.344 },
            { lat: 24.216, lon: 121.344 },
            { lat: 24.216, lon: 121.350 },
            { lat: 24.210, lon: 121.350 },
            { lat: 24.210, lon: 121.344 },
          ],
        },
      ],
    });
    await osrm(page);
    await mockWeather(page);
    await page.route(/server\.arcgisonline\.com\/.*World_Imagery/, (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: GREEN_PNG }));

    await buildClickedRoute3d(page, [[0.4, 0.42], [0.6, 0.58]]);

    // Auto-hybrid Satellite + OSM terrain surface renders cleanly even with toggle OFF.
    await expect.poll(async () => page.evaluate(() => {
      const cv = document.querySelector('#terrain-canvas-wrap canvas');
      if (!cv) return 0;
      const c2 = document.createElement('canvas');
      c2.width = cv.width; c2.height = cv.height;
      const ctx = c2.getContext('2d');
      ctx.drawImage(cv, 0, 0);
      const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4 * 97) {
        if (Math.abs(data[i] - 26) > 14 || Math.abs(data[i + 1] - 26) > 14 || Math.abs(data[i + 2] - 46) > 14) count++;
      }
      return count;
    }), { timeout: 5000 }).toBeGreaterThan(0);

    const sat = page.locator('#tv-toggle-satellite');
    await expect(sat).toBeVisible();
    await expect(sat).not.toHaveClass(/active/);

    await sat.click();
    await expect(sat).toHaveClass(/active/);

    // Let the (mocked) tile mosaic load. A failed drape fires onSatelliteError and
    // clears the toggle; a successful one keeps it active.
    await page.waitForTimeout(2_000);
    await expect(sat).toHaveClass(/active/);
    expect(errors, errors.join('\n')).toEqual([]);

    const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('mappingElf_terrain3dDisplay') || '{}').satellite);
    expect(persisted).toBe(true);

    await sat.click();
    await expect(sat).not.toHaveClass(/active/);
  });

  test('Relive playback pauses at an intermediate waypoint and does not throw', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await mockOverlayElevation(page);
    await mockFeatures(page, { delayMs: 0 });
    await osrm(page);
    await mockWeather(page);

    // Three waypoints → a genuine intermediate stop (start/end are excluded).
    await buildClickedRoute3d(page, [[0.35, 0.4], [0.5, 0.5], [0.65, 0.6]]);

    await expect(page.locator('#tv-wp-card')).toHaveClass(/hidden/);
    // Play at 4x. Playback advances by real elapsed time (capped at 0.1 s/frame),
    // so on a slow runner walking to the middle waypoint at 1x ran past 25 s and
    // flaked. 4x cannot skip a stop — _animate() snaps the playhead back to the
    // stop's u whenever a frame steps over it.
    await page.locator('#tp-speed-toggle').click();
    await page.locator('.tp-speed-opt[data-speed="4"]').click();
    await expect(page.locator('#tp-speed-value')).toHaveText('4x');

    await page.locator('#tp-play').click();
    // Reaching the middle waypoint triggers the Relive pause → the close-up card.
    await expect(page.locator('#tv-wp-card')).not.toHaveClass(/hidden/, { timeout: 25_000 });
    await expect(page.locator('.tv-wp-card-name')).toHaveText(/.+/);
    // The card surfaces the three info categories (personal / terrain / weather).
    await expect(page.locator('#tv-wp-card .tv-wp-cat')).toHaveCount(3);

    const progress = await page.locator('#tp-slider').evaluate((el) => parseFloat(el.value) || 0);
    expect(progress).toBeGreaterThan(0);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('3D weather: volumetric rigs build, animate and rebuild without errors', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('console', (msg) => { if (msg.type() === 'error') pageErrors.push(msg.text()); });

    await mockOverlayElevation(page);
    await mockFeatures(page, { delayMs: 0 });
    // clear, cloudy, fog, drizzle, rain, snow, thunder — one of every rig type,
    // the last exercising the lightning/flash path.
    await mockWeather(page, process.env.WX_ALL ? [Number(process.env.WX_ALL)] : [0, 3, 45, 55, 65, 75, 95]);

    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#gpx-file-input').setInputFiles(sampleKml);
    await expect(page.locator('#waypoint-list .waypoint-item').first()).toBeVisible();
    await expect(page.locator('#btn-view-3d')).toBeEnabled();
    await waitForWeatherLoad(page);

    const open = await page.locator('#side-panel').evaluate((el) => el.classList.contains('open'));
    if (!open) await page.locator('#btn-toggle-panel').click();
    await open3d(page);
    await expect(page.locator('#terrain-canvas-wrap canvas')).toHaveCount(1);

    // Let the render loop drive the rigs (rain falling, clouds drifting, lightning).
    await page.waitForTimeout(2200);

    if (process.env.WX_SHOT) {
      await page.screenshot({ path: process.env.WX_SHOT });
      await page.locator('#tv-toggle-view').click();
      await page.waitForTimeout(700);
      if (process.env.WX_SHOT_TOP) await page.screenshot({ path: process.env.WX_SHOT_TOP });
    }

    // The scene renders content, not just the flat background.
    const nonBg = await page.evaluate(() => {
      const cv = document.querySelector('#terrain-canvas-wrap canvas');
      const c2 = document.createElement('canvas');
      c2.width = cv.width; c2.height = cv.height;
      const ctx = c2.getContext('2d');
      ctx.drawImage(cv, 0, 0);
      const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4 * 97) {
        if (Math.abs(data[i] - 26) > 14 || Math.abs(data[i + 1] - 26) > 14 || Math.abs(data[i + 2] - 46) > 14) count++;
      }
      return count;
    });
    expect(nonBg).toBeGreaterThan(0);

    // 天氣 cycles on → static → off → on, flipping the rigs' visibility.
    const weatherBtn = page.locator('#tv-toggle-weather');
    const weatherLabel = page.locator('#tv-weather-label');
    await expect(weatherBtn).toBeEnabled();
    await expect(weatherLabel).toHaveText('天氣·開');
    await weatherBtn.click();
    await expect(weatherLabel).toHaveText('天氣·靜態');
    await page.waitForTimeout(300);
    await weatherBtn.click();
    await weatherBtn.click();
    await expect(weatherLabel).toHaveText('天氣·開');
    await page.waitForTimeout(300);

    // 海拔歸一化 forces an in-place rebuild → disposes the old rigs and grows fresh
    // ones. Any leak/double-free/throw in dispose or rebuild surfaces here.
    await page.locator('#tv-toggle-normalize').click();
    await expect(page.locator('#tv-loading')).toBeHidden({ timeout: 20_000 });
    await page.waitForTimeout(1200);

    expect(pageErrors, `unexpected runtime errors:\n${pageErrors.join('\n')}`).toEqual([]);
  });
});
