/**
 * Consolidated Weather E2E Suite — 20 tests across 3 groups:
 *  1. Weather-card catchment view & GPS cursor (8 tests, formerly weather-card-catchment.spec.js)
 *  2. Tiled weather cards layout across viewports (10 tests, formerly weather-card-tiled.spec.js)
 *  3. Weather timeline regression (2 tests, formerly weather-regression.spec.js)
 */
import { test, expect, waitForAppReady } from './helpers/fixtures.mjs';
import { openTool } from './helpers/openTool.js';
import {
  ANCHOR,
  coneElevation,
  flatElevation,
  flood,
  mapTiles,
  osrm,
  reverseGeocode,
} from './helpers/apiMocks.mjs';

// =========================================================================
// 1. Weather-card catchment view & GPS cursor
// =========================================================================
test.describe('weather card catchment', () => {
  // These drive Leaflet weather-card popups that pan/animate for a moment after
  // opening; under CI/load the popup can still be settling when a step fires.
  test.describe.configure({ retries: 0 });

  function forecast(page) {
    return page.route(/v1\/forecast/, (route) => {
      const url = new URL(route.request().url());
      const start = url.searchParams.get('start_date') || '2026-07-18';
      const end = url.searchParams.get('end_date') || start;
      const hourlyVars = (url.searchParams.get('hourly') || '').split(',').filter(Boolean);
      const days = [];
      for (let d = new Date(`${start}T00:00:00`); d <= new Date(`${end}T00:00:00`); d.setDate(d.getDate() + 1)) {
        days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
      }
      const times = [];
      for (const day of days) for (let h = 0; h < 24; h++) times.push(`${day}T${String(h).padStart(2, '0')}:00`);
      const val = (n) => {
        if (n === 'precipitation') return 8;
        if (n.startsWith('soil_moisture')) return 0.35;
        if (n === 'et0_fao_evapotranspiration') return 0.2;
        if (n === 'temperature_2m') return 21;
        if (n === 'apparent_temperature') return 20;
        if (n === 'relative_humidity_2m') return 88;
        if (n === 'precipitation_probability') return 90;
        if (n === 'weathercode') return 61;
        if (n === 'windspeed_10m') return 15;
        if (n === 'windgusts_10m') return 30;
        if (n === 'cloudcover') return 95;
        return 1;
      };
      const hourly = { time: times };
      for (const v of hourlyVars) hourly[v] = times.map(() => val(v));
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elevation: 1500, hourly, daily: { time: days } }) });
    });
  }

  // Two waypoints (wp1 at the cone centre → a large basin) with weather and catchment loaded.
  // `collective` links the two waypoint cards; when off, one centred card opens.
  async function setupRoute(page, { collective = false } = {}) {
    await page.addInitScript((collective) => {
      localStorage.clear();
      localStorage.setItem('mappingElf_routeMode', 'walking');
      localStorage.setItem('mappingElf_roundTrip', '0');
      localStorage.setItem('mappingElf_oLoop', '0');
      localStorage.setItem('mappingElf_speedMode', '0');
      localStorage.setItem('mappingElf_segmentKm', '0');
      localStorage.setItem('mappingElf_language', 'zh-TW');
      localStorage.setItem('mappingElf_collectiveMarked', collective ? '1' : '0');
      localStorage.setItem('mappingElf_collectiveIntermediate', '0');
      localStorage.setItem('mappingElf_collectiveAll', '0');
    }, collective);
    await osrm(page);
    await forecast(page);
    await flood(page);
    await coneElevation(page);
    await page.goto('/');
    await waitForAppReady(page);
    const box = await page.locator('#map').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);
    await page.mouse.click(box.x + box.width * 0.66, box.y + box.height * 0.5);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded')).toHaveCount(2);
    await page.waitForFunction(() => (
      !document.body.classList.contains('weather-card-busy')
      && !document.body.classList.contains('route-weather-progress-busy')
    ));
  }

  // Weather cards are Leaflet popups that keep panning/re-rendering while the map
  // settles, so locator.click flakes on "element is not stable / detached" under
  // load. We're exercising the card's click HANDLER (view switch), not hit-testing,
  // so dispatch the click directly on the button — robust against map animation.
  async function clickCardControl(locator) {
    const el = locator.first();
    await el.waitFor({ state: 'attached', timeout: 15000 });
    await el.dispatchEvent('click');
  }

  // Open the first waypoint card and ensure it is expanded to full; returns its id.
  async function openFirstCardFull(page) {
    await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().click();
    await page.locator('.weather-card').first().waitFor();
    if (!(await page.locator('.weather-card.full').count())) {
      await page.locator('.weather-card .q-toggle').first().click();
    }
    return page.locator('.weather-card.full').first().getAttribute('id');
  }

  test('weather card: catchment toggle draws basin + set-to-now buttons work', async ({ page }) => {
    await setupRoute(page, { collective: false });

    const cardId = await openFirstCardFull(page);
    const card = page.locator(`#${cardId}`);
    await expect(card).toBeVisible();

    // New controls present in weather view.
    await expect(card.locator('.wc-view-toggle')).toBeVisible();
    await expect(card.locator('.wc-now-btn')).toHaveCount(2);

    const pathsBefore = await page.locator('#map .leaflet-overlay-pane path').count();

    // Switch this freshly-centred card to catchment view.
    await clickCardControl(card.locator('.wc-view-btn[data-wc-view="catchment"]'));
    const catch1 = card.locator('.wc-catchment');
    await expect(catch1).toContainText('集水區面積', { timeout: 20000 });
    await expect(catch1).toContainText('海拔範圍');
    await expect(catch1).toContainText('土壤含水量', { timeout: 20000 });
    await expect(catch1).toContainText('僅供參考');
    await expect(catch1).not.toContainText('NaN');
    await expect(catch1).not.toContainText('undefined');
    // 天氣/溫度/體感溫度 are shown in the card header line, so the catchment panel omits them.
    await expect(catch1).not.toContainText('天氣');
    await expect(catch1).not.toContainText('溫度');

    // Basin polygon drawn on the map, and it added a path.
    await expect(page.locator('#map .leaflet-overlay-pane path.wc-catchment-poly')).toHaveCount(1, { timeout: 20000 });
    expect(await page.locator('#map .leaflet-overlay-pane path').count()).toBeGreaterThan(pathsBefore);

    // Weather-card format: 2-column info grid, all rows present up front (terrain 5
    // + weather 4 [humidity/wind/precip×2] + hydrology 6), so the card does not
    // balloon when async data lands.
    await expect(card.locator('.wc-catchment [data-catch] .wc-info-item')).toHaveCount(15);
    // 前期降雨 + 河川流量 carry the long values and stay marked .is-wide.
    await expect(card.locator('[data-catch="hydro"] .wc-info-item.is-wide')).toHaveCount(2);

    // 集水區域 (terrain) and 水文 (hydrology) sit LEFT-RIGHT: same top edge, no overlap.
    const cols = card.locator('.wc-catchment .wc-catch-col');
    await expect(cols).toHaveCount(2);
    await expect(cols.nth(0)).toContainText('集水區域');
    await expect(cols.nth(1)).toContainText('水文');
    // Measure BOTH in one evaluate: the popup is still panning, so two separate
    // boundingBox() round-trips sample different animation frames.
    const geom = await card.locator('.wc-catchment').evaluate((el) => {
      const [l, r] = el.querySelectorAll('.wc-catch-col');
      const a = l.getBoundingClientRect();
      const b = r.getBoundingClientRect();
      return { lx: a.x, lw: a.width, ly: a.y, rx: b.x, ry: b.y };
    });
    expect(geom.rx).toBeGreaterThanOrEqual(geom.lx + geom.lw);
    expect(Math.abs(geom.ry - geom.ly)).toBeLessThanOrEqual(1);
    const skelH = await card.locator('.wc-catchment').evaluate((el) => el.getBoundingClientRect().height);
    await expect(card.locator('[data-catch="hydro"] .wc-catch-val').first()).not.toHaveText('…', { timeout: 20000 });
    const fullH = await card.locator('.wc-catchment').evaluate((el) => el.getBoundingClientRect().height);
    expect(Math.abs(fullH - skelH)).toBeLessThanOrEqual(30); // ~a row of wrap variance, not a balloon

    // Switch back to weather → windy button returns, polygon removed.
    await clickCardControl(card.locator('.wc-view-btn[data-wc-view="weather"]'));
    await expect(card.locator('.wc-windy-btn')).toBeVisible();
    await expect(page.locator('#map .leaflet-overlay-pane path.wc-catchment-poly')).toHaveCount(0);

    // Set-to-now buttons don't throw and keep the card alive.
    await clickCardControl(card.locator('.wc-adj-date-now'));
    await clickCardControl(card.locator('.wc-adj-hour-now'));
    await expect(page.locator(`#${cardId}`)).toBeVisible();

    // Catchment cache persisted for reuse.
    const cacheLen = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mappingElf_catchmentCache') || '{}')).length);
    expect(cacheLen).toBeGreaterThan(0);
  });

  // The side-by-side pair only makes sense with BOTH halves. With 水文資訊 off the
  // card must fall back to a single full-width 集水區域 block rather than a lonely
  // half-width column beside empty space.
  test('水文資訊 off: the card shows 集水區域 alone, not the side-by-side pair', async ({ page }) => {
    await setupRoute(page, { collective: false });

    const cardId = await openFirstCardFull(page);
    const card = page.locator(`#${cardId}`);
    await clickCardControl(card.locator('.wc-view-btn[data-wc-view="catchment"]'));
    await expect(card.locator('.wc-catchment')).toContainText('集水區面積', { timeout: 20000 });
    await expect(card.locator('.wc-catchment .wc-catch-col')).toHaveCount(2);

    await openTool(page, '#btn-catchment-tool');
    await page.locator('#catchment-enable-info').uncheck();

    await expect(card.locator('.wc-catchment .wc-catch-pair')).toHaveCount(0);
    await expect(card.locator('.wc-catchment [data-catch="hydro"]')).toHaveCount(0);
    await expect(card.locator('.wc-catchment [data-catch="terrain"]')).toHaveCount(1);
    await expect(card.locator('.wc-catchment')).toContainText('集水區面積');
  });

  test('catchment basin persists through compact / minimize / reopen', async ({ page }) => {
    await setupRoute(page, { collective: false });
    const poly = page.locator('#map .leaflet-overlay-pane path.wc-catchment-poly');

    const cardId = await openFirstCardFull(page);
    const card = () => page.locator(`#${cardId}`);
    await clickCardControl(card().locator('.wc-view-btn[data-wc-view="catchment"]'));
    await expect(card().locator('.wc-catchment')).toContainText('集水區面積', { timeout: 20000 });
    await expect(poly).toHaveCount(1, { timeout: 20000 });

    // Shrink to compact (縮小) → basin stays on the map even without the panel.
    await clickCardControl(card().locator('.q-toggle').first());
    await expect(card()).toHaveClass(/compact/);
    await expect(card().locator('.wc-catchment')).toHaveCount(0); // no panel while compact
    await expect(poly).toHaveCount(1, { timeout: 20000 });

    // Close/minimize (最小) → basin still shown; the view choice is remembered.
    await clickCardControl(card().locator('.q-close').first());
    await expect(page.locator(`#${cardId}`)).toHaveCount(0);
    await expect(poly).toHaveCount(1, { timeout: 20000 });

    // Reopen → back in catchment view, basin still there.
    await openFirstCardFull(page);
    await expect(card().locator('.wc-view-btn[data-wc-view="catchment"].active')).toBeVisible();
    await expect(card().locator('.wc-catchment')).toContainText('集水區面積', { timeout: 20000 });
    await expect(poly).toHaveCount(1, { timeout: 20000 });

    // Toggling back to weather removes the basin.
    await clickCardControl(card().locator('.wc-view-btn[data-wc-view="weather"]'));
    await expect(poly).toHaveCount(0, { timeout: 20000 });
  });

  test('catchment view choice is remembered across a page reload', async ({ page }) => {
    // addInitScript reruns on every navigation (incl. reload), so guard the reset
    // with sessionStorage — the route + persisted view choice must survive the reload.
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__catch_reload_setup')) return;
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
      sessionStorage.setItem('__catch_reload_setup', '1');
    });
    await osrm(page);
    await forecast(page);
    await flood(page);
    await coneElevation(page);

    await page.goto('/');
    await waitForAppReady(page);
    const box = await page.locator('#map').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);
    await page.mouse.click(box.x + box.width * 0.66, box.y + box.height * 0.5);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded')).toHaveCount(2);
    await page.waitForFunction(() => (
      !document.body.classList.contains('weather-card-busy')
      && !document.body.classList.contains('route-weather-progress-busy')
    ));

    const cardId = await openFirstCardFull(page);
    const card = page.locator(`#${cardId}`);
    await clickCardControl(card.locator('.wc-view-btn[data-wc-view="catchment"]'));
    await expect(card.locator('.wc-catchment')).toContainText('集水區面積', { timeout: 20000 });
    const poly = page.locator('#map .leaflet-overlay-pane path.wc-catchment-poly');
    await expect(poly).toHaveCount(1, { timeout: 20000 });

    // The choice is written to localStorage under the registered key.
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mappingElf_cardCatchmentView') || '[]'));
    expect(Array.isArray(stored)).toBe(true);
    expect(stored.length).toBeGreaterThan(0);

    // Reload → route restores AND the basin is auto-redrawn from the remembered view
    // choice (syncCatchmentBasins reconciles on panel render, no card reopen needed).
    await page.reload();
    await waitForAppReady(page);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
    await expect(poly).toHaveCount(1, { timeout: 20000 });
  });

  test('waypoint catchment readout is remembered across a page reload', async ({ page }) => {
    // Reload-safe reset (see the view-choice test): the route, weather cache and the
    // persisted catchment readout must all survive the reload.
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__catch_data_setup')) return;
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
      sessionStorage.setItem('__catch_data_setup', '1');
    });
    await osrm(page);
    await forecast(page);
    await flood(page);
    await coneElevation(page);

    await page.goto('/');
    await waitForAppReady(page);
    const box = await page.locator('#map').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);
    await page.mouse.click(box.x + box.width * 0.66, box.y + box.height * 0.5);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded')).toHaveCount(2);
    await page.waitForFunction(() => (
      !document.body.classList.contains('weather-card-busy')
      && !document.body.classList.contains('route-weather-progress-busy')
    ));

    const cardId = await openFirstCardFull(page);
    const card = page.locator(`#${cardId}`);
    await clickCardControl(card.locator('.wc-view-btn[data-wc-view="catchment"]'));
    await expect(card.locator('.wc-catchment')).toContainText('集水區面積', { timeout: 20000 });
    // Wait for the full readout (last hydrology cell resolves off the "…" skeleton).
    await expect(card.locator('[data-catch="hydro"] .wc-catch-val').last()).not.toHaveText('…', { timeout: 20000 });

    // The full readout is now persisted under the registered key: an ok entry with a
    // 6-row hydrology array + terrain values.
    const store = await page.evaluate(() => JSON.parse(localStorage.getItem('mappingElf_catchmentCells') || '{}'));
    const entries = Object.values(store);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries[0].status).toBe('ok');
    expect(Array.isArray(entries[0].hydro)).toBe(true);
    expect(entries[0].hydro.length).toBe(6);
    expect(Array.isArray(entries[0].terrain)).toBe(true);
    expect(entries[0].terrain.length).toBeGreaterThan(0);

    // Reload → the remembered readout survives storage AND the card (reopened in its
    // remembered catchment view) shows real terrain + hydrology, no "…" placeholders.
    await page.reload();
    await waitForAppReady(page);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
    const survived = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mappingElf_catchmentCells') || '{}')).length);
    expect(survived).toBeGreaterThan(0);

    const cardId2 = await openFirstCardFull(page);
    const card2 = page.locator(`#${cardId2}`);
    await expect(card2.locator('.wc-view-btn[data-wc-view="catchment"].active')).toBeVisible({ timeout: 10000 });
    await expect(card2.locator('.wc-catchment')).toContainText('集水區面積', { timeout: 20000 });
    await expect(card2.locator('[data-catch="hydro"] .wc-catch-val').last()).not.toHaveText('…', { timeout: 20000 });
    await expect(card2.locator('.wc-catchment')).not.toContainText('…');
  });

  test('view toggle applies to the whole collective set', async ({ page }) => {
    await setupRoute(page, { collective: true });

    // Collective marked-point mode: opening one waypoint opens both cards full.
    await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().click();
    await expect(page.locator('.weather-card.full')).toHaveCount(2, { timeout: 10000 });

    // Toggle the centred (pivot) card to catchment → BOTH linked cards follow, so
    // both open cards render a catchment panel and select the 集水區 tab.
    await clickCardControl(page.locator('#wc-root-0 .wc-view-btn[data-wc-view="catchment"]'));
    await expect(page.locator('.weather-card.full .wc-catchment')).toHaveCount(2, { timeout: 20000 });
    await expect(page.locator('.weather-card.full .wc-view-btn[data-wc-view="catchment"].active')).toHaveCount(2);

    // Toggle back → both return to weather view.
    await clickCardControl(page.locator('#wc-root-0 .wc-view-btn[data-wc-view="weather"]'));
    await expect(page.locator('.weather-card.full .wc-catchment')).toHaveCount(0);
  });

  test('expanding waypoint card from compact to full shows detailed weather and catchment', async ({ page }) => {
    await setupRoute(page, { collective: false });

    // Open first card and ensure it starts in compact mode
    const badge = page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first();
    await badge.click();
    await page.locator('.weather-card').first().waitFor({ timeout: 10000 });
    if ((await page.locator('.weather-card.full').count()) > 0) {
      await clickCardControl(page.locator('.weather-card .q-toggle').first());
      await expect(page.locator('.weather-card.compact').first()).toBeVisible();
    }

    // Expand to full card
    await clickCardControl(page.locator('.weather-card .q-toggle').first());
    const card = page.locator('.weather-card.full').first();
    await expect(card).toBeVisible();

    // Weather view: detailed weather info rows present
    await expect(card.locator('.wc-windy-btn')).toHaveCount(1);
    await expect(card.locator('.wc-bottom-facts')).toHaveCount(1);

    // Catchment view: detailed catchment terrain and hydrology present
    await clickCardControl(card.locator('.wc-view-btn[data-wc-view="catchment"]'));
    const catchPanel = card.locator('.wc-catchment');
    await expect(catchPanel).toContainText('集水區面積', { timeout: 20000 });
    await expect(catchPanel).toContainText('土壤含水量', { timeout: 20000 });
    await expect(page.locator('#map .leaflet-overlay-pane path.wc-catchment-poly')).toHaveCount(1, { timeout: 20000 });
  });

  test.describe('GPS cursor', () => {
    test.use({ permissions: ['geolocation'], geolocation: { latitude: ANCHOR[0], longitude: ANCHOR[1] } });

    test('GPS-cursor card: catchment toggle draws basin', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.clear();
        localStorage.setItem('mappingElf_language', 'zh-TW');
      });
      await forecast(page);
      await flood(page);
      await coneElevation(page);

      await page.goto('/');
      await waitForAppReady(page);

      // Drop the GPS cursor at the cone centre, then open its cursor menu.
      await page.locator('#btn-my-location').click();
      await page.locator('.map-cursor-icon').first().waitFor({ timeout: 15000 });
      await page.locator('.map-cursor-icon').first().click({ button: 'right' });
      await page.locator('.map-cursor-menu').waitFor({ timeout: 10000 });
      await page.locator('.map-cursor-menu [data-action="weather"]').click();

      const cursor = page.locator('.cursor-weather-card');
      await expect(cursor).toBeVisible({ timeout: 15000 });
      await expect(cursor.locator('.wc-view-toggle')).toBeVisible();

      // Switch to catchment view → data + basin polygon.
      await cursor.locator('.wc-view-btn[data-wc-view="catchment"]').click();
      await expect(cursor.locator('.wc-catchment')).toContainText('集水區面積', { timeout: 20000 });
      await expect(cursor.locator('.wc-catchment')).toContainText('土壤含水量', { timeout: 20000 });
      await expect(page.locator('#map .leaflet-overlay-pane path.wc-catchment-poly')).toHaveCount(1, { timeout: 20000 });

      // Switch back → polygon removed.
      await cursor.locator('.wc-view-btn[data-wc-view="weather"]').click();
      await expect(page.locator('#map .leaflet-overlay-pane path.wc-catchment-poly')).toHaveCount(0);
    });
  });
});

// =========================================================================
// 2. Tiled weather cards layout
// =========================================================================
test.describe('tiled weather cards layout', () => {
  const loadedCells = (weather, temp) => ({
    _weatherLoaded: true,
    _weatherLoadState: 'loaded',
    weather,
    _icon: weather.split(' ')[0],
    temp,
    apparentTemp: temp,
    humidity: '65%',
    dewPoint: '14 °C',
    precipitation: '0 mm',
    precipProb: '10%',
    windSpeed: '10 km/h',
    windGust: '16 km/h',
    uvIndex: '4',
    visibility: '10 km',
    cloudCover: '25%',
  });

  function buildImportedTrackSession(count = 5) {
    const coords = [];
    const elevations = [];
    const waypoints = [];
    const waypointMeta = [];
    const weatherCells = {};

    for (let i = 0; i < count; i++) {
      const lat = 24.0 + i * 0.15;
      const lng = 121.0 + i * 0.15;
      const id = `tiled-wp-${i}`;
      coords.push([lat, lng]);
      elevations.push(100 + i * 20);
      waypoints.push([lat, lng]);
      waypointMeta.push({ waypointId: id, label: `Point ${i + 1}`, cumDistM: i * 15000 });
      weatherCells[`wp:${id}`] = loadedCells(i % 2 === 0 ? '☀️ Sunny' : '☁️ Cloudy', `${20 + i} °C`);
    }

    return {
      importedTrackSession: { coords, elevations, waypoints, waypointMeta, intermediates: [] },
      weatherCells,
    };
  }

  async function openTiledTestApp(page, { count = 5, collectiveMarked = false } = {}) {
    const { importedTrackSession, weatherCells } = buildImportedTrackSession(count);
    await page.addInitScript(({ importedTrackSession, weatherCells, collectiveMarked }) => {
      localStorage.clear();
      localStorage.setItem('mappingElf_routeMode', 'walking');
      localStorage.setItem('mappingElf_roundTrip', '0');
      localStorage.setItem('mappingElf_oLoop', '0');
      localStorage.setItem('mappingElf_speedMode', '0');
      localStorage.setItem('mappingElf_segmentKm', '0');
      localStorage.setItem('mappingElf_language', 'zh-TW');
      localStorage.setItem('mappingElf_collectiveMarked', collectiveMarked ? '1' : '0');
      localStorage.setItem('mappingElf_collectiveIntermediate', '0');
      localStorage.setItem('mappingElf_collectiveAll', '0');
      localStorage.setItem('mappingElf_showImIcon', '0');
      localStorage.setItem('mappingElf_importedTrack', JSON.stringify(importedTrackSession));
      localStorage.setItem('mappingElf_weatherCells', JSON.stringify(weatherCells));
    }, { importedTrackSession, weatherCells, collectiveMarked });

    await mapTiles(page);
    await reverseGeocode(page);
    await flatElevation(page);
    await osrm(page);
    await page.route(/v1\/(forecast|archive)/, (route) => {
      const hours = Array.from({ length: 24 }, (_, h) => `2026-05-12T${String(h).padStart(2, '0')}:00`);
      const hourly = (v) => Array.from({ length: 24 }, () => v);
      route.fulfill({
        json: {
          elevation: 100,
          daily: {
            time: ['2026-05-12'],
            temperature_2m_max: [24], temperature_2m_min: [18],
            precipitation_sum: [0], weathercode: [1],
            windspeed_10m_max: [12], windgusts_10m_max: [18],
            sunrise: ['2026-05-12T05:10'], sunset: ['2026-05-12T18:30'],
            sunshine_duration: [18000], precipitation_probability_max: [10],
            uv_index_max: [7], shortwave_radiation_sum: [19],
          },
          hourly: {
            time: hours, temperature_2m: hourly(21), apparent_temperature: hourly(20),
            relative_humidity_2m: hourly(65), dewpoint_2m: hourly(14),
            precipitation: hourly(0), precipitation_probability: hourly(10),
            weathercode: hourly(1), windspeed_10m: hourly(10), windgusts_10m: hourly(16),
            uv_index: hourly(4), visibility: hourly(10000), cloudcover: hourly(25),
          },
        },
      });
    });

    await page.goto('/');
    await waitForAppReady(page);
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded')).toHaveCount(count);
    await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'));
  }

  async function openFirstFullCard(page) {
    await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().dispatchEvent('click');
    await page.locator('.weather-card.full').first().waitFor({ state: 'visible' });
    return page.locator('.weather-card.full').first();
  }

  async function waitLayerAnimations(layer) {
    await layer.evaluate(async (el) => {
      await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
    });
  }

  test.describe('desktop (1440x900)', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('renders neat 2D grid, cycles highlight without closing, and exits cleanly', async ({ page }) => {
      await openTiledTestApp(page, { count: 5 });
      const firstCard = await openFirstFullCard(page);
      const tileBtn = firstCard.locator('.q-tile');
      await expect(tileBtn).toBeVisible();
      await expect(tileBtn).toHaveAttribute('aria-pressed', 'false');

      await tileBtn.click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      const cards = layer.locator('.weather-card.full');
      await expect(cards).toHaveCount(5);

      const layout = await layer.evaluate(async (el) => {
        const track = el.querySelector('.wc-tiled-track');
        await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
        const ts = getComputedStyle(track);
        const rects = Array.from(el.querySelectorAll('.wc-tiled-item')).map((c) => {
          const r = c.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
        let overlaps = false;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
              overlaps = true;
            }
          }
        }
        const distinctTops = new Set(rects.map((r) => Math.round(r.top / 10)));
        const distinctLefts = new Set(rects.map((r) => Math.round(r.left / 10)));
        return {
          display: ts.display,
          overlaps,
          rowCount: distinctTops.size,
          colCount: distinctLefts.size,
        };
      });

      expect(layout.display).toBe('grid');
      expect(layout.overlaps).toBe(false);
      expect(layout.rowCount).toBeGreaterThanOrEqual(2);
      expect(layout.colCount).toBeGreaterThanOrEqual(2);

      // Next/Prev cycle highlight without closing cards.
      const colIds = await layer.locator('.wc-tiled-item').evaluateAll((els) => els.map((el) => el.dataset.colIdx));
      const activeCard = layer.locator('.weather-card.is-highlighted');
      await expect(activeCard).toHaveAttribute('data-col-idx', colIds[0]);
      await activeCard.locator('.q-next').click();
      await expect(layer.locator('.weather-card.full')).toHaveCount(5);
      await expect(layer.locator('.weather-card.is-highlighted')).toHaveAttribute('data-col-idx', colIds[1]);
      await layer.locator('.weather-card.is-highlighted .q-prev').click();
      await expect(layer.locator('.weather-card.is-highlighted')).toHaveAttribute('data-col-idx', colIds[0]);

      // Clicking toggle again exits tiled mode back to inline map card and cleans up auto-opened cards.
      await layer.locator('.weather-card.is-highlighted .q-tile').click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(1);
    });

    test('ArrowUp cycles compact -> full -> tiled -> compact and closes auto-opened cards', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-toggle').click();
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);

      await page.keyboard.press('ArrowUp');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(1);

      await page.keyboard.press('ArrowUp');
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      await page.keyboard.press('ArrowUp');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });

    test('side panel collective toggle cycles full -> tiled -> compact -> full', async ({ page }) => {
      await openTiledTestApp(page, { count: 3, collectiveMarked: true });
      await openFirstFullCard(page);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(3);

      const btnToggle = page.locator('#btn-collective-toggle-grid');
      const sidePanel = page.locator('#side-panel');
      if (!(await sidePanel.evaluate((el) => el.classList.contains('open')))) {
        await page.locator('#btn-toggle-panel, #btn-open-panel, .panel-toggle-btn').first().click();
      }
      await page.locator('[data-side-tab="display"]').click();
      await btnToggle.evaluate((el) => {
        const details = el.closest('section.collapsible');
        const header = details?.querySelector('.collapsible-header');
        if (header?.classList.contains('collapsed')) header.click();
      });
      await expect(btnToggle).toBeVisible();

      await btnToggle.click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toBeVisible();
      await expect(page.locator('#weather-card-tiled-layer .weather-card.full')).toHaveCount(3);

      await btnToggle.click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(3);

      await btnToggle.click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(3);
    });

    test('remembers tiled mode across close and reopen via map badge', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();

      // Close cards via ArrowDown while tiled mode is active.
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card')).toHaveCount(0);

      // Reopen via map badge -> should restore tiled mode directly.
      await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().dispatchEvent('click');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toBeVisible();
      await expect(page.locator('#weather-card-tiled-layer .weather-card.full')).toHaveCount(4);
    });

    test('selecting a tiled card centers the map and clicking outer blank area collapses to compact', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();

      const measureMarkerCenter = (selector) => page.evaluate((sel) => {
        const mapRect = document.getElementById('map').getBoundingClientRect();
        const sidePanel = document.getElementById('side-panel');
        const panelOpen = sidePanel?.classList.contains('open');
        const panelRect = panelOpen ? sidePanel.getBoundingClientRect() : null;
        const panelOverlap = panelRect ? Math.max(0, mapRect.right - panelRect.left) : 0;
        const bp = document.getElementById('bottom-panel')?.getBoundingClientRect();
        const bottomOverlap = bp ? Math.max(0, mapRect.bottom - bp.top) : 0;
        const safeCx = mapRect.left + (mapRect.width - panelOverlap) / 2;
        const safeCy = mapRect.top + (mapRect.height - bottomOverlap) / 2;
        const marker = document.querySelector(sel);
        if (!marker) return null;
        const r = marker.getBoundingClientRect();
        return {
          mx: r.left + r.width / 2,
          my: r.top + r.height / 2,
          dx: Math.abs((r.left + r.width / 2) - safeCx),
          dy: Math.abs((r.top + r.height / 2) - safeCy),
        };
      }, selector);

      await waitLayerAnimations(layer);
      const targetMarkerBefore = await page.evaluate(() => {
        const all = Array.from(document.querySelectorAll('.custom-waypoint-icon'));
        const last = all[all.length - 1];
        if (!last) return null;
        const r = last.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      expect(targetMarkerBefore).not.toBeNull();

      // Select the last tiled card -> map pans to center that waypoint.
      await layer.locator('.weather-card.full').last().locator('.wc-title').click();
      await expect.poll(async () => {
        const cur = await measureMarkerCenter('.custom-waypoint-icon.is-selected');
        if (!cur) return false;
        const moved = Math.hypot(cur.mx - targetMarkerBefore.x, cur.my - targetMarkerBefore.y);
        return moved > 20 && cur.dx < 60 && cur.dy < 60;
      }, { timeout: 5000 }).toBe(true);
      const after = await measureMarkerCenter('.custom-waypoint-icon.is-selected');
      expect(after).not.toBeNull();
      expect(Math.hypot(after.mx - targetMarkerBefore.x, after.my - targetMarkerBefore.y)).toBeGreaterThan(20);
      expect(after.dx).toBeLessThan(60);
      expect(after.dy).toBeLessThan(60);

      // Click outer blank area inside .wc-tiled-track below the cards -> collapses to compact.
      const clickPoint = await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        const tr = track.getBoundingClientRect();
        const cards = Array.from(el.querySelectorAll('.weather-card')).map((c) => c.getBoundingClientRect());
        const maxBottom = Math.max(...cards.map((r) => r.bottom));
        if (tr.bottom - maxBottom > 24) {
          return { x: tr.left + tr.width / 2, y: maxBottom + 14 };
        }
        return { x: tr.left + 6, y: tr.top + 6 };
      });
      await page.mouse.click(clickPoint.x, clickPoint.y);
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });
  });

  test.describe('tablet portrait (768x1024)', () => {
    test.use({ viewport: { width: 768, height: 1024 } });

    test('renders 2D grid with 2 side-by-side columns without overlap', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      const layout = await layer.evaluate(async (el) => {
        const track = el.querySelector('.wc-tiled-track');
        await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
        const ts = getComputedStyle(track);
        const rects = Array.from(el.querySelectorAll('.wc-tiled-item')).map((c) => {
          const r = c.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
        let overlaps = false;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
              overlaps = true;
            }
          }
        }
        return {
          display: ts.display,
          overlaps,
          colCount: new Set(rects.map((r) => Math.round(r.left / 10))).size,
          rowCount: new Set(rects.map((r) => Math.round(r.top / 10))).size,
        };
      });

      expect(layout.display).toBe('grid');
      expect(layout.overlaps).toBe(false);
      expect(layout.colCount).toBe(2);
      expect(layout.rowCount).toBe(2);
    });
  });

  test.describe('mobile portrait (390x844)', () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

    test('renders horizontal single-card scroll-snap carousel and syncs pager on swipe', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      const carousel = await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        const item = el.querySelector('.wc-tiled-item');
        const card = item?.querySelector('.weather-card');
        const ts = getComputedStyle(track);
        return {
          display: ts.display,
          scrollSnapType: ts.scrollSnapType,
          itemWidth: item?.getBoundingClientRect().width || 0,
          viewportWidth: window.innerWidth,
          touchAction: card ? getComputedStyle(card).touchAction : '',
          pagerText: el.querySelector('.wc-tiled-count')?.textContent?.trim() || '',
        };
      });

      expect(carousel.display).toBe('flex');
      expect(carousel.scrollSnapType).toContain('mandatory');
      expect(Math.abs(carousel.itemWidth - carousel.viewportWidth)).toBeLessThanOrEqual(2);
      expect(carousel.touchAction).not.toBe('none');
      expect(carousel.pagerText).toBe('1 / 4');

      // Scroll horizontally by 1 viewport width to advance to card 2.
      const colIds = await layer.locator('.wc-tiled-item').evaluateAll((els) => els.map((el) => el.dataset.colIdx));
      await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        track.scrollTo({ left: track.clientWidth, behavior: 'auto' });
      });
      await expect(layer.locator('.wc-tiled-count')).toHaveText('2 / 4', { timeout: 5000 });
      await expect(layer.locator('.weather-card.is-highlighted')).toHaveAttribute('data-col-idx', colIds[1]);

      // Exit tiled mode back to single card inside #mobile-weather-card-layer.
      await layer.locator('.weather-card.is-highlighted .q-tile').click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('#mobile-weather-card-layer .weather-card.full')).toHaveCount(1);
    });

    test('tiled .q-toggle collapses to focused compact card only', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      await layer.locator('.weather-card.is-highlighted .q-toggle').click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('#mobile-weather-card-layer .weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });

    test('swiping centers map and tapping outer blank area collapses to compact', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await waitLayerAnimations(layer);

      const measureSelectedCenter = () => page.evaluate(() => {
        const mapRect = document.getElementById('map').getBoundingClientRect();
        const bp = document.getElementById('bottom-panel')?.getBoundingClientRect();
        const bottomOverlap = bp ? Math.max(0, mapRect.bottom - bp.top) : 0;
        const safeCx = mapRect.left + mapRect.width / 2;
        const safeCy = mapRect.top + (mapRect.height - bottomOverlap) / 2;
        const marker = document.querySelector('.custom-waypoint-icon.is-selected');
        if (!marker) return null;
        const r = marker.getBoundingClientRect();
        return {
          mx: r.left + r.width / 2,
          my: r.top + r.height / 2,
          dx: Math.abs((r.left + r.width / 2) - safeCx),
          dy: Math.abs((r.top + r.height / 2) - safeCy),
        };
      });

      const targetBefore = await page.evaluate(() => {
        const all = Array.from(document.querySelectorAll('.custom-waypoint-icon'));
        const second = all[1];
        if (!second) return null;
        const r = second.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      expect(targetBefore).not.toBeNull();

      // Swipe/scroll horizontally to card 2 -> syncs pager and pans map.
      await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        track.scrollTo({ left: track.clientWidth, behavior: 'auto' });
      });
      await expect(layer.locator('.wc-tiled-count')).toHaveText('2 / 4', { timeout: 5000 });
      await expect.poll(async () => {
        const cur = await measureSelectedCenter();
        if (!cur) return false;
        const moved = Math.hypot(cur.mx - targetBefore.x, cur.my - targetBefore.y);
        return moved > 20 && cur.dx < 60 && cur.dy < 60;
      }, { timeout: 5000 }).toBe(true);

      const after = await measureSelectedCenter();
      expect(after).not.toBeNull();
      expect(Math.hypot(after.mx - targetBefore.x, after.my - targetBefore.y)).toBeGreaterThan(20);
      expect(after.dx).toBeLessThan(60);
      expect(after.dy).toBeLessThan(60);

      // Tap outer blank area below the pager -> collapses tiled mode into 1 compact card.
      const tapPoint = await layer.evaluate((el) => {
        const lr = el.getBoundingClientRect();
        const pager = el.querySelector('.wc-tiled-pager')?.getBoundingClientRect();
        const card = el.querySelector('.weather-card.is-highlighted')?.getBoundingClientRect();
        const minY = Math.max(pager?.bottom || 0, card?.bottom || 0);
        return { x: lr.left + lr.width / 2, y: Math.min(lr.bottom - 16, minY + 40) };
      });
      await page.mouse.click(tapPoint.x, tapPoint.y);
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('#mobile-weather-card-layer .weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });
  });

  test.describe('mobile landscape (844x390)', () => {
    test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });

    test('uses horizontal single-card flex layout instead of 2D grid', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      const layout = await layer.evaluate(async (el) => {
        const track = el.querySelector('.wc-tiled-track');
        await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
        const ts = getComputedStyle(track);
        const item = el.querySelector('.wc-tiled-item');
        return {
          display: ts.display,
          scrollSnapType: ts.scrollSnapType,
          itemWidth: item?.getBoundingClientRect().width || 0,
          viewportWidth: window.innerWidth,
        };
      });

      expect(layout.display).toBe('flex');
      expect(layout.scrollSnapType).toContain('mandatory');
      expect(Math.abs(layout.itemWidth - layout.viewportWidth)).toBeLessThanOrEqual(2);
    });
  });
});

// =========================================================================
// 3. Weather timeline regression
// =========================================================================
test.describe('weather timeline regression', () => {
  const VISIBLE_ROUTE_PATH_SELECTOR = '.leaflet-overlay-pane path:not(.route-hit-line)';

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

  async function openWeatherRegressionApp(page, options = {}) {
    const {
      roundTrip = '1',
      oLoop = '0',
      speedMode = '0',
      segmentKm = '0',
      perSegment = '0',
    } = options;

    await page.addInitScript(({ roundTrip, oLoop, speedMode, segmentKm, perSegment }) => {
      localStorage.clear();
      localStorage.setItem('mappingElf_routeMode', 'walking');
      localStorage.setItem('mappingElf_roundTrip', roundTrip);
      localStorage.setItem('mappingElf_oLoop', oLoop);
      localStorage.setItem('mappingElf_speedMode', speedMode);
      localStorage.setItem('mappingElf_segmentKm', segmentKm);
      localStorage.setItem('mappingElf_perSegment', perSegment);
    }, { roundTrip, oLoop, speedMode, segmentKm, perSegment });

    await page.route('**/route/v1/**', async (route) => {
      const url = new URL(route.request().url());
      const coordPart = url.pathname.split('/').pop();
      const coords = coordPart.split(';').map((coord) => coord.split(',').map(Number));
      await route.fulfill({
        json: {
          code: 'Ok',
          routes: [{
            distance: 12000,
            duration: 10800,
            geometry: { type: 'LineString', coordinates: coords },
          }],
        },
      });
    });

    await flatElevation(page);
    await page.route('**/v1/forecast**', async (route) => route.fulfill({ json: weatherPayload() }));
    await page.route('**/v1/archive**', async (route) => route.fulfill({ json: weatherPayload() }));

    await page.goto('/');
    await waitForAppReady(page);
  }

  async function addWaypointByCoordinateSearch(page, lat, lng, expectedCount) {
    const bar = page.locator('#map-search-bar');
    if (await bar.evaluate((el) => el.classList.contains('hidden'))) {
      await page.locator('#btn-map-search').click();
      await expect(bar).toBeVisible();
    }
    await page.locator('#map-search-input').fill(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    await page.locator('#btn-map-search-go').click();
    const addButton = page.locator('#map-search-results .search-result-add').first();
    await expect(addButton).toBeVisible();
    await addButton.click();
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(expectedCount);
    await page.locator('#btn-map-search-close').click();
  }

  async function addCoordinateSearchWaypoints(page, coords) {
    for (let i = 0; i < coords.length; i++) {
      await addWaypointByCoordinateSearch(page, coords[i][0], coords[i][1], i + 1);
    }
    await expect(page.locator('#chart-empty')).toHaveClass(/hidden/);
    await expect(page.locator(VISIBLE_ROUTE_PATH_SELECTOR).first()).toBeVisible();
  }

  async function weatherColumnSnapshot(page) {
    return page.locator('#weather-table-container .wt-header-row-label .wt-col-head').evaluateAll((heads) => {
      const container = document.getElementById('weather-table-container');
      return heads.map((th) => {
        const idx = Number.parseInt(th.dataset.idx, 10);
        const labelEl = th.querySelector('.wt-col-label');
        const label = Array.from(labelEl?.childNodes || [])
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent || '')
          .join('')
          .trim();
        return {
          idx,
          label,
          isInterval: th.classList.contains('wt-interval-col'),
          isReturn: th.classList.contains('wt-return-col'),
          date: container.querySelector(`.wt-th-date[data-idx="${idx}"] .wt-date-input`)?.value || '',
          hour: Number.parseInt(container.querySelector(`.wt-th-time[data-idx="${idx}"] .wt-time-select`)?.value || '', 10),
        };
      });
    });
  }

  function columnTimeMs(column) {
    return new Date(`${column.date}T00:00:00`).getTime() + column.hour * 60 * 60 * 1000;
  }

  test('round-trip per-segment weather timeline stays monotonic and keeps interval schedules ephemeral', async ({ page, consoleErrors }) => {
    await openWeatherRegressionApp(page, {
      roundTrip: '1',
      speedMode: '1',
      perSegment: '1',
    });

    await addCoordinateSearchWaypoints(page, [
      [25.0300, 121.5000],
      [25.0800, 121.5500],
      [25.1300, 121.6000],
    ]);

    await expect(page.locator('#weather-table-container .wt-header-row-label .wt-col-head.wt-return-col')).not.toHaveCount(0);
    await expect(page.locator('#weather-table-container .wt-header-row-label .wt-col-head.wt-interval-col')).not.toHaveCount(0);

    const columns = await weatherColumnSnapshot(page);
    expect(columns.some((column) => column.isReturn)).toBe(true);
    expect(columns.some((column) => column.isInterval)).toBe(true);

    const times = columns.map(columnTimeMs);
    for (const time of times) {
      expect(Number.isFinite(time)).toBe(true);
    }
    for (let i = 1; i < times.length; i++) {
      expect(times[i], `${columns[i - 1].label} -> ${columns[i].label}`).toBeGreaterThanOrEqual(times[i - 1]);
    }

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mappingElf_weather') || 'null'));
    expect(stored).toBeTruthy();
    expect(Object.keys(stored.byKey || {}).some((key) => key.startsWith('int:'))).toBe(false);

    const intervalIndices = columns.filter((column) => column.isInterval).map((column) => column.idx);
    for (const idx of intervalIndices) {
      expect(stored.cols?.[idx] ?? null).toBeNull();
    }

    const waypointIndices = columns.filter((column) => !column.isInterval).map((column) => column.idx);
    for (const idx of waypointIndices) {
      expect(stored.cols?.[idx]).toEqual(expect.objectContaining({
        date: expect.any(String),
        hour: expect.anything(),
      }));
    }

    expect(consoleErrors).toEqual([]);
  });

  test('O-loop weather columns end at the synthetic return-to-start waypoint', async ({ page, consoleErrors }) => {
    await openWeatherRegressionApp(page, {
      roundTrip: '0',
      oLoop: '1',
      speedMode: '1',
    });

    await addCoordinateSearchWaypoints(page, [
      [25.0300, 121.5000],
      [25.0800, 121.5500],
      [25.1300, 121.6000],
    ]);

    await expect(page.locator('#weather-table-container .wt-header-row-label .wt-col-head.wt-return-col')).not.toHaveCount(0);
    const columns = await weatherColumnSnapshot(page);
    const returnWaypoints = columns.filter((column) => column.isReturn && !column.isInterval);

    expect(returnWaypoints).toHaveLength(1);
    expect(columns.at(-1)).toEqual(expect.objectContaining({
      isReturn: true,
      isInterval: false,
    }));
    expect(columns.at(-1).label).toBe(columns[0].label);

    expect(consoleErrors).toEqual([]);
  });
});
