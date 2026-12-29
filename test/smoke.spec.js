import { expect, test } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectUnexpectedConsoleErrors } from './helpers/consoleErrors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sampleKml = path.join(repoRoot, 'data', '820 林道_24.2133,121.3472_20260420_1510.kml');
const sampleMelmap = path.join(repoRoot, 'data', '820 林道_24.2133,121.3472_20260420_1510.melmap');

async function openApp(page) {
  const consoleErrors = collectUnexpectedConsoleErrors(page);

  await page.goto('/');
  await expect(page.locator('#map')).toBeVisible();
  await expect(page.locator('#side-panel-tabs')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });

  return consoleErrors;
}

async function importFixture(page, filePath) {
  await page.locator('#gpx-file-input').setInputFiles(filePath);
}

async function clickActionable(page, selector) {
  const locator = page.locator(selector);
  await expect(locator).toBeAttached();
  await locator.scrollIntoViewIfNeeded();
  await locator.click();
}

async function clickStable(page, selector) {
  const locator = page.locator(selector);
  await expect(locator).toBeAttached();
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate((el) => el.click());
}

async function openSidePanel(page) {
  const panel = page.locator('#side-panel');
  const className = await panel.getAttribute('class');
  if (!className?.includes('open')) {
    await page.locator('#btn-toggle-panel').click();
  }
  await expect(panel).toHaveClass(/open/);
}

async function openRouteLibrary(page, section = 'saved') {
  await openSidePanel(page);
  await clickStable(page, '[data-side-tab="files"]');
  await expect(page.locator('#side-tabpanel-files')).toBeVisible();
  const body = page.locator(`#route-library-tab-${section}`);
  await expect(body).toBeAttached();
  const className = await body.getAttribute('class');
  if (className?.includes('collapsed')) {
    await clickStable(page, `#route-library-${section}-toggle-header h3`);
  }
  await expect(body).not.toHaveClass(/collapsed/);
}

async function expectImportedRoute(page) {
  const waypointItems = page.locator('#waypoint-list .waypoint-item');
  await expect(waypointItems.first()).toBeVisible();
  expect(await waypointItems.count()).toBeGreaterThan(0);
  await expect(page.locator('#chart-empty')).toHaveClass(/hidden/);
  await expect(page.locator('#stat-distance')).not.toHaveText(/^[-\s]*$/);
  await expect(page.locator('#elevation-chart-container')).toBeVisible();
}

test('app shell loads without console errors', async ({ page }) => {
  const consoleErrors = await openApp(page);

  await expect(page.locator('#side-panel')).toBeAttached();
  await expect(page.locator('.privacy-link')).toHaveAttribute(
    'href',
    'https://changweilin.github.io/mapping_elf/privacy.html',
  );
  await expect(page.locator('#route-toggle-header #btn-favorite-add')).toHaveCount(0);
  await expect(page.locator('#route-toggle-header #btn-export-gpx')).toHaveCount(0);
  await expect(page.locator('#file-management-header #btn-panel-narrow')).toHaveCount(0);
  await expect(page.locator('#instructions-section')).toHaveCount(0);
  // Single search entrypoint: sidebar search section is removed.
  await expect(page.locator('#search-section')).toHaveCount(0);
  await expect(page.locator('#search-input')).toHaveCount(0);
  // Flat 3-tab structure with zero nested route-library tabs.
  await expect(page.locator('#side-panel-tabs [role="tab"]')).toHaveCount(3);
  await expect(page.locator('.route-library-tabs')).toHaveCount(0);
  await expect(page.locator('#side-panel-header #btn-panel-narrow')).toBeVisible();
  await expect(page.locator('#side-panel-header .panel-width-btn').first()).toHaveAttribute('id', 'btn-panel-widen');
  await expect(page.locator('#side-panel-header .panel-width-btn').last()).toHaveAttribute('id', 'btn-panel-narrow');
  await expect(page.locator('#side-panel-header #btn-toggle-theme')).toBeVisible();

  // Instructions now live in a modal opened from the panel header.
  await expect(page.locator('#instructions-modal')).toHaveClass(/hidden/);
  await page.locator('#btn-open-instructions').click();
  await expect(page.locator('#instructions-modal')).not.toHaveClass(/hidden/);
  await expect(page.locator('#instructions-modal .instructions-content .instr-group').first()).toBeVisible();
  await page.locator('#btn-instructions-close').click();
  await expect(page.locator('#instructions-modal')).toHaveClass(/hidden/);

  // 顯示 tab mirrors weather/catchment display controls bidirectionally.
  await clickStable(page, '[data-side-tab="display"]');
  await expect(page.locator('#side-tabpanel-display')).toBeVisible();
  await expect(page.locator('#waypoint-settings-body')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#mirror-weather-enable')).toBeChecked();
  await page.locator('#mirror-weather-enable').uncheck();
  await expect(page.locator('#weather-enable')).not.toBeChecked();
  await page.locator('#mirror-show-waypoint-weather-icon').uncheck();
  await expect(page.locator('#show-waypoint-weather-icon')).not.toBeChecked();
  await clickStable(page, '#btn-display-open-weather');
  await expect(page.locator('#weather-panel')).not.toHaveClass(/hidden/);
  await page.locator('#weather-enable').check();
  await expect(page.locator('#mirror-weather-enable')).toBeChecked();
  await page.locator('#show-waypoint-weather-icon').check();
  await expect(page.locator('#mirror-show-waypoint-weather-icon')).toBeChecked();
  await clickStable(page, '#btn-weather-close');

  // 檔案 tab: flat summary header + 3 flat collapsible sections.
  await openRouteLibrary(page, 'saved');
  await expect(page.locator('#file-management-header .h3-label')).toHaveText(/目前路線|Current route/);
  await expect(page.locator('#file-management-header #btn-favorite-add')).toBeVisible();
  await expect(page.locator('#file-management-header #btn-import-gpx')).toBeVisible();
  await expect(page.locator('#file-management-header #btn-export-gpx')).toBeVisible();
  await expect(page.locator('#file-management-header #btn-favorite-add')).toHaveAttribute('aria-label', '加到最愛');
  await expect(page.locator('#file-management-header #btn-export-gpx')).toHaveAttribute('aria-label', /匯出|Export/);
  await openRouteLibrary(page, 'offline');
  await expect(page.locator('#elevation-chart-container')).toBeVisible();
  await expect(page.locator('#chart-empty')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    window.dispatchEvent(new Event('offline'));
  });
  await expect(page.locator('.offline-status span:last-child')).toContainText(/Offline|離線/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.locator('.offline-status span:last-child')).toContainText(/Online|線上/);

  // Weather-center quick entries live in the map-corner weather panel and the
  // view shortcut switches the bottom panel to the detailed weather table.
  await clickStable(page, '#btn-weather-tool');
  await expect(page.locator('#weather-panel')).not.toHaveClass(/hidden/);
  await expect(page.locator('#btn-weather-quick-fetch')).toBeVisible();
  await clickStable(page, '#btn-weather-quick-view');
  await expect(page.locator('#bottom-panel')).toHaveClass(/bp-mode-weather/);

  // Single map-side search entry opens without opening the side panel.
  await clickStable(page, '#btn-toggle-panel');
  await expect(page.locator('#side-panel')).not.toHaveClass(/open/);
  await clickStable(page, '#btn-map-search');
  await expect(page.locator('#map-search-bar')).toBeVisible();
  await expect(page.locator('#side-panel')).not.toHaveClass(/open/);
  await expect(page.locator('#map-search-input')).toBeFocused();
  await expect(page.locator('#map-search-bar #search-gmaps-link')).toBeVisible();
  await page.locator('#map-search-input').fill('25.03396, 121.56447');
  await expect(page.locator('#btn-map-search-clear')).not.toHaveClass(/hidden/);
  await clickStable(page, '#btn-map-search-go');
  await expect(page.locator('#map-search-results .search-result-item').first()).toBeVisible();
  await clickStable(page, '#btn-map-search-clear');
  await expect(page.locator('#map-search-input')).toHaveValue('');
  await expect(page.locator('#map-search-results')).toBeHidden();
  await expect(page.locator('#btn-map-search-clear')).toHaveClass(/hidden/);
  await clickStable(page, '#btn-map-search-close');
  await expect(page.locator('#map-search-bar')).toHaveClass(/hidden/);

  // Language selector lives inside the side panel header, not the top toolbar.
  await expect(page.locator('#toolbar #language-select')).toHaveCount(0);
  await openSidePanel(page);
  await expect(page.locator('#side-panel-header #language-select')).toBeVisible();

  // About Me lives inside the 檔案 tab, starts collapsed, and expands on header click.
  await clickStable(page, '[data-side-tab="files"]');
  await expect(page.locator('#about-me-body')).toHaveClass(/collapsed/);
  await clickStable(page, '#about-me-toggle-header');
  await expect(page.locator('#about-me-body')).not.toHaveClass(/collapsed/);

  expect(consoleErrors).toEqual([]);
});

test('Phase B: explicit layer pills with offline map integration and map undo button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const consoleErrors = await openApp(page);

  // All built-in layer pills are visible and one-tap selectable on mobile width.
  const builtInBtns = page.locator('#layer-switcher .layer-btn:not(.layer-btn--offline)');
  await expect(builtInBtns).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await expect(builtInBtns.nth(i)).toBeVisible();
  }

  // Dynamic offline base map capsule appears when sources change event fires.
  await page.evaluate(() => {
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-sources-changed', {
      detail: {
        sources: [{ id: 'test-offline-1', name: '魯地圖測試', format: 'mbtiles' }],
      },
    }));
  });
  const offlinePill = page.locator('#layer-switcher .layer-btn--offline[data-offline-source-id="test-offline-1"]');
  await expect(offlinePill).toBeVisible();
  await expect(offlinePill).toContainText('魯地圖測試');

  // Duplicate floating map undo button was removed; route planning panel owns #btn-undo.
  await expect(page.locator('#btn-map-undo')).toHaveCount(0);
  await expect(page.locator('#btn-map-undo')).toHaveCount(0);
  await clickStable(page, '#btn-map-search');
  await page.locator('#map-search-input').fill('25.03396, 121.56447');
  await clickStable(page, '#btn-map-search-go');
  await clickStable(page, '#map-search-results .search-result-add');
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);
  // Verify #btn-map-undo stays absent after adding a waypoint.
  await clickStable(page, '#btn-toggle-panel');
  await expect(page.locator('#btn-undo')).toBeEnabled();
  await clickStable(page, '#btn-undo');
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(0);
  await expect(page.locator('#btn-map-undo')).toHaveCount(0);

  expect(consoleErrors).toEqual([]);
});

test('Phase C: browse lock, GPS continuous follow, and map offline status badge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.__mappingElfTestHooks = { events: [] };
    const stats = { watchCalls: 0, clearCalls: 0, nextId: 1 };
    const watchers = new Map();
    window.__gpsWatchStats = stats;
    window.__emitGpsFix = (lat, lng, accuracy = 15) => {
      for (const entry of watchers.values()) {
        entry.onSuccess?.({
          coords: { latitude: lat, longitude: lng, accuracy },
          timestamp: Date.now(),
        });
      }
    };
    const mockGeo = {
      getCurrentPosition(onSuccess, onError) {
        if (window.__lastMockGps) {
          onSuccess(window.__lastMockGps);
          return;
        }
        onError?.({ code: 2, message: 'No fix yet' });
      },
      watchPosition(onSuccess, onError) {
        const id = stats.nextId++;
        stats.watchCalls += 1;
        watchers.set(id, { onSuccess, onError });
        return id;
      },
      clearWatch(id) {
        stats.clearCalls += 1;
        watchers.delete(id);
      },
    };
    Object.defineProperty(navigator, 'geolocation', {
      value: mockGeo,
      configurable: true,
    });
  });

  const consoleErrors = await openApp(page);

  // 1) Browse anti-accidental-touch lock
  const lockBtn = page.locator('#btn-browse-lock');
  await expect(lockBtn).toBeVisible();
  await expect(lockBtn).toHaveAttribute('aria-pressed', 'false');
  await clickStable(page, '#btn-browse-lock');
  await expect(lockBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveClass(/browse-locked/);
  expect(await page.evaluate(() => localStorage.getItem('mappingElf_browseLock'))).toBe('1');

  // Map click while locked must not create a waypoint and should raise a warning toast.
  const mapBox = await page.locator('#map').boundingBox();
  await page.mouse.click(mapBox.x + mapBox.width * 0.6, mapBox.y + mapBox.height * 0.45);
  await page.waitForTimeout(500);
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(0);
  await expect(page.locator('.notification').first()).toBeVisible();

  // Reload persists browse lock.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });
  await expect(page.locator('#btn-browse-lock')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveClass(/browse-locked/);

  // Unlock browse lock.
  await clickStable(page, '#btn-browse-lock');
  await expect(page.locator('#btn-browse-lock')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('mappingElf_browseLock'))).toBe('0');

  // 2) GPS continuous follow mode
  const gpsBtn = page.locator('#btn-my-location');
  await expect(gpsBtn).toHaveAttribute('data-gps-mode', 'off');
  await clickStable(page, '#btn-my-location');
  await expect(gpsBtn).toHaveAttribute('data-gps-mode', 'follow');
  await expect(gpsBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__gpsWatchStats.watchCalls)).toBe(1);

  await page.evaluate(() => window.__emitGpsFix(25.03396, 121.56447, 18));
  await expect(page.locator('.map-cursor-icon')).toHaveCount(1);
  await expect(page.locator('path.gps-accuracy-circle')).toHaveCount(1);
  await expect.poll(async () => page.evaluate(() => {
    const c = window.__mappingElfTestHooks.mapManager.map.getCenter();
    return Math.hypot(c.lat - 25.03396, c.lng - 121.56447);
  })).toBeLessThan(0.002);

  // Subsequent GPS update pans along while following.
  await page.evaluate(() => window.__emitGpsFix(25.04200, 121.57200, 12));
  await expect.poll(async () => page.evaluate(() => {
    const c = window.__mappingElfTestHooks.mapManager.map.getCenter();
    return Math.hypot(c.lat - 25.04200, c.lng - 121.57200);
  })).toBeLessThan(0.002);

  // User drag detaches follow -> 'locate'; cursor updates without yanking center back.
  await page.evaluate(() => {
    const m = window.__mappingElfTestHooks.mapManager.map;
    m.stop();
    m.fire('dragstart');
  });
  await expect(gpsBtn).toHaveAttribute('data-gps-mode', 'locate');
  await expect(gpsBtn).toHaveAttribute('aria-pressed', 'true');
  const detachedCenter = await page.evaluate(() => {
    const c = window.__mappingElfTestHooks.mapManager.map.getCenter();
    return { lat: c.lat, lng: c.lng };
  });
  await page.evaluate(() => window.__emitGpsFix(25.05000, 121.58000, 10));
  await page.waitForTimeout(300);
  const afterDetachedFix = await page.evaluate((prev) => {
    const mm = window.__mappingElfTestHooks.mapManager;
    const c = mm.map.getCenter();
    return {
      centerDist: Math.hypot(c.lat - prev.lat, c.lng - prev.lng),
      cursorLat: mm._mapCursorLatLng?.[0],
      cursorLng: mm._mapCursorLatLng?.[1],
    };
  }, detachedCenter);
  expect(afterDetachedFix.centerDist).toBeLessThan(0.002);
  expect(afterDetachedFix.cursorLat).toBeCloseTo(25.05000, 4);
  expect(afterDetachedFix.cursorLng).toBeCloseTo(121.58000, 4);

  // Click GPS button in 'locate' resumes 'follow' and re-centers.
  await clickStable(page, '#btn-my-location');
  await expect(gpsBtn).toHaveAttribute('data-gps-mode', 'follow');
  await expect.poll(async () => page.evaluate(() => {
    const c = window.__mappingElfTestHooks.mapManager.map.getCenter();
    return Math.hypot(c.lat - 25.05000, c.lng - 121.58000);
  })).toBeLessThan(0.002);

  // Click GPS button in 'follow' stops watch and removes accuracy circle.
  await clickStable(page, '#btn-my-location');
  await expect(gpsBtn).toHaveAttribute('data-gps-mode', 'off');
  await expect(gpsBtn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__gpsWatchStats.clearCalls)).toBeGreaterThanOrEqual(1);
  await expect(page.locator('path.gps-accuracy-circle')).toHaveCount(0);

  // 3) Map offline status badge
  const badge = page.locator('#map-offline-badge');
  await expect(badge).toHaveClass(/hidden/);

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    window.dispatchEvent(new Event('offline'));
  });
  await expect(badge).not.toHaveClass(/hidden/);
  await expect(badge).toHaveAttribute('data-offline-state', 'offline-no-cache');

  // Clicking badge opens the 檔案 tab and expands the offline section in the side panel.
  await clickStable(page, '#map-offline-badge');
  await expect(page.locator('#side-panel')).toHaveClass(/open/);
  await expect(page.locator('#side-tab-files')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#route-library-tab-offline')).not.toHaveClass(/collapsed/);

  // Back online hides badge again.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    window.dispatchEvent(new Event('online'));
  });
  await expect(badge).toHaveClass(/hidden/);

  // Online while viewing an offline basemap shows the emerald 'offline-map' badge.
  await page.evaluate(() => {
    const mm = window.__mappingElfTestHooks.mapManager;
    mm.currentLayerName = 'offline:test-offline-1';
    mm.tileLayers['offline:test-offline-1'] = { options: { maxZoom: 18 } };
    mm.offlineMapSources['offline:test-offline-1'] = { id: 'test-offline-1', name: '魯地圖測試', format: 'mbtiles' };
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-status-changed', {
      detail: { isOnline: true, cachedTileCount: 0 },
    }));
  });
  await expect(badge).not.toHaveClass(/hidden/);
  await expect(badge).toHaveAttribute('data-offline-state', 'offline-map');
  await expect(badge).toContainText('魯地圖測試');

  expect(consoleErrors).toEqual([]);
});

test('pace flat placeholder follows unit and activity changes', async ({ page }) => {
  const consoleErrors = await openApp(page);
  const flatInput = page.locator('#pace-flat-input');
  const unitSelect = page.locator('#pace-unit-select');
  const activitySelect = page.locator('#speed-activity-select');

  await unitSelect.selectOption('minkm');
  await expect(flatInput).toHaveAttribute('placeholder', '15.0');
  await activitySelect.selectOption('walking');
  await expect(flatInput).toHaveAttribute('placeholder', '17.1');

  await unitSelect.selectOption('shanhe');
  await expect(flatInput).toHaveAttribute('placeholder', '0.86');
  await activitySelect.selectOption('hiking');
  await expect(flatInput).toHaveAttribute('placeholder', '0.75');

  await unitSelect.selectOption('kmh');
  await expect(flatInput).toHaveAttribute('placeholder', '4.0');
  await activitySelect.selectOption('walking');
  await expect(flatInput).toHaveAttribute('placeholder', '3.5');

  expect(consoleErrors).toEqual([]);
});

test('route mode syncs the default pace activity and keeps manual overrides available', async ({ page }) => {
  const consoleErrors = await openApp(page);
  const activitySelect = page.locator('#speed-activity-select');
  const flatInput = page.locator('#pace-flat-input');

  const chooseRouteMode = async (mode) => {
    await page.locator(`input[name="route-mode"][value="${mode}"]`).evaluate((input) => {
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };

  await chooseRouteMode('cycling');
  await expect(activitySelect).toHaveValue('cycling');
  await expect(flatInput).toHaveAttribute('placeholder', '15.0');

  await activitySelect.selectOption('trail-run');
  await expect(activitySelect).toHaveValue('trail-run');
  await expect(flatInput).toHaveAttribute('placeholder', '8.0');

  await chooseRouteMode('driving');
  await expect(activitySelect).toHaveValue('driving');
  await expect(flatInput).toHaveAttribute('placeholder', '40.0');
  await expect(page.locator('#stat-kcal-card')).toHaveCSS('display', 'none');
  await expect(page.locator('#pace-load-row')).toHaveCSS('display', 'none');

  await chooseRouteMode('walking');
  await expect(activitySelect).toHaveValue('walking');
  await expect(flatInput).toHaveAttribute('placeholder', '3.5');
  await expect(page.locator('#pace-load-row')).toHaveCSS('display', 'grid');

  expect(consoleErrors).toEqual([]);
});

test('dynamic DOM added after language switch is translated', async ({ page }) => {
  const consoleErrors = await openApp(page);

  await page.locator('#language-select').selectOption('en');
  await page.evaluate(() => {
    const probe = document.createElement('button');
    probe.id = 'dynamic-i18n-probe';
    probe.textContent = '更新天氣';
    probe.title = '點擊複製座標';
    probe.setAttribute('aria-label', '關閉天氣卡');
    document.body.appendChild(probe);
  });

  const probe = page.locator('#dynamic-i18n-probe');
  await expect(probe).toHaveText('Update weather');
  await expect(probe).toHaveAttribute('title', 'Click to copy coordinates');
  await expect(probe).toHaveAttribute('aria-label', 'close the weather card');
  expect(consoleErrors).toEqual([]);
});

test('privacy policy page is available in the release build', async ({ page }) => {
  await page.goto('privacy.html');
  await expect(page.locator('h1')).toContainText('Mapping Elf');
  await expect(page.locator('body')).toContainText('定位權限');
});

test('imports sample KML and keeps route UI functional', async ({ page }) => {
  const consoleErrors = await openApp(page);

  await importFixture(page, sampleKml);
  await expectImportedRoute(page);

  // Bottom panel toggles between the elevation chart and the weather table.
  await clickActionable(page, '#bp-view-toggle [data-bp-view="weather"]');
  await expect(page.locator('.bp-weather-scroll')).toBeVisible();
  await expect(page.locator('#elevation-chart-container')).toBeHidden();
  await clickActionable(page, '#bp-view-toggle [data-bp-view="elev"]');
  await expect(page.locator('#elevation-chart-container')).toBeVisible();
  await expect(page.locator('.bp-weather-scroll')).toBeHidden();

  await clickActionable(page, '#btn-fit-route');
  // Import closes the side panel; reopen it like a user would so the clear
  // button is genuinely actionable instead of DOM-clicked off-canvas.
  await openSidePanel(page);
  await clickActionable(page, '#btn-clear-route');
  await expect(page.locator('#chart-empty')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('opens export modal and reveals map-pack options', async ({ page }) => {
  const consoleErrors = await openApp(page);

  await importFixture(page, sampleKml);
  await expectImportedRoute(page);

  await openSidePanel(page);
  await openRouteLibrary(page);
  await clickActionable(page, '#btn-export-gpx');
  await expect(page.locator('#export-modal')).toBeVisible();
  await expect(page.locator('#export-modal .modal-title')).toHaveText(/匯出|Export/);
  await expect(page.locator('input[name="export-fmt"][value="gpx"]')).toBeChecked();
  await page.locator('input[name="export-fmt"][value="kml"]').check();
  await expect(page.locator('#melmap-sub-options')).not.toBeVisible();
  await page.locator('input[name="export-fmt"][value="melmap"]').check();
  await expect(page.locator('#melmap-sub-options')).toBeVisible();
  await expect(page.locator('#mappack-inc-route')).toBeChecked();
  await page.locator('#btn-export-cancel').click();
  await expect(page.locator('#export-modal')).toHaveClass(/hidden/);
  expect(consoleErrors).toEqual([]);
});

test('imports sample melmap through restore modal', async ({ page }) => {
  const consoleErrors = await openApp(page);

  await importFixture(page, sampleMelmap);
  await expect(page.locator('#mappack-import-modal')).toBeVisible();
  await expect(page.locator('#mappack-restore-route')).toBeEnabled();
  await expect(page.locator('#mappack-restore-route')).toBeChecked();
  await expect(page.locator('#mappack-restore-tiles')).toBeEnabled();
  await expect(page.locator('#mappack-import-meta')).not.toHaveText('');

  await page.locator('#mappack-restore-tiles').uncheck();
  await page.locator('#btn-mappack-import-confirm').click();
  await expect(page.locator('#mappack-import-modal')).toHaveClass(/hidden/);
  await expectImportedRoute(page);
  expect(consoleErrors).toEqual([]);
});
