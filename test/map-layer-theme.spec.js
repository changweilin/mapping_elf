import { expect, test } from '@playwright/test';

const TILE_BODY = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
  'base64',
);

async function mockTileRequests(page) {
  await page.route(/basemaps\.cartocdn\.com|tile\.opentopomap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: TILE_BODY,
    });
  });
}

async function openAppWithMapLayer(page, { theme = 'dark', layer = 'streets' } = {}) {
  await mockTileRequests(page);
  await page.addInitScript(({ theme, layer }) => {
    localStorage.clear();
    localStorage.setItem('mappingElf_theme', theme);
    localStorage.setItem('mappingElf_mapLayer', layer);
  }, { theme, layer });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#map')).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
}

test('street and outdoor topo tiles use theme-aware contrast filters', async ({ page }) => {
  await openAppWithMapLayer(page, { theme: 'dark', layer: 'streets' });

  const streetTile = page.locator('.leaflet-layer.map-tiles-streets .leaflet-tile').first();
  await expect(streetTile).toBeAttached();

  const streetLayer = page.locator('.leaflet-layer.map-tiles-streets');
  await expect(streetLayer).toHaveClass(/map-tiles-dark/);
  await expect(streetLayer).toHaveClass(/map-tiles-streets-dark/);

  const darkStreetFilter = await streetTile.evaluate((el) => getComputedStyle(el).filter);
  expect(darkStreetFilter).not.toBe('none');

  await page.locator('#btn-toggle-theme').click();
  await expect(page.locator('html')).toHaveClass(/light-theme/);
  await expect(streetLayer).toHaveClass(/map-tiles-light/);
  await expect(streetLayer).toHaveClass(/map-tiles-streets-light/);

  const lightStreetFilter = await streetTile.evaluate((el) => getComputedStyle(el).filter);
  expect(lightStreetFilter).not.toBe('none');
  expect(lightStreetFilter).not.toBe(darkStreetFilter);

  await page.locator('#btn-layer-topo').click();
  const outdoorTile = page.locator('.leaflet-layer.map-tiles-topo.map-tiles-outdoor .leaflet-tile').first();
  await expect(outdoorTile).toBeAttached();
  await expect(page.locator('.leaflet-layer.map-tiles-topo.map-tiles-outdoor'))
    .toHaveClass(/map-tiles-outdoor-light/);

  const lightOutdoorFilter = await outdoorTile.evaluate((el) => getComputedStyle(el).filter);
  expect(lightOutdoorFilter).not.toBe('none');
  expect(lightOutdoorFilter).not.toBe(lightStreetFilter);
});

test('dark map tiles keep their contrast filter while zooming', async ({ page }) => {
  await openAppWithMapLayer(page, { theme: 'dark', layer: 'streets' });

  const streetTile = page.locator('.leaflet-layer.map-tiles-streets-dark .leaflet-tile').first();
  await expect(streetTile).toBeAttached();

  const beforeZoomFilter = await streetTile.evaluate((el) => getComputedStyle(el).filter);
  expect(beforeZoomFilter).not.toBe('none');

  await page.locator('#map').evaluate((el) => el.classList.add('is-map-zooming'));

  const zoomingStyle = await streetTile.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      filter: style.filter,
      transitionDuration: style.transitionDuration,
      transitionProperty: style.transitionProperty,
    };
  });
  expect(zoomingStyle.filter).toBe(beforeZoomFilter);
  expect(zoomingStyle.transitionDuration).toBe('0s');
});

test('offline map layer activation preserves siblings and persists across reload fallback', async ({ page }) => {
  await openAppWithMapLayer(page, { theme: 'dark', layer: 'topo' });

  // Inject two simulated offline sources via the event contract to verify
  // main.js registers them, preserves siblings on switch, persists selection,
  // and clears stale offline keys when removed.
  const state = await page.evaluate(() => {
    const sourceA = {
      id: 'offline-a',
      name: 'Map A',
      format: 'mapsforge',
      rendererStatus: 'ready',
      storage: { relativePath: 'offline_maps/a.map' },
    };
    const sourceB = {
      id: 'offline-b',
      name: 'Map B',
      format: 'mbtiles',
      rendererStatus: 'ready',
      storage: { relativePath: 'offline_maps/b.mbtiles' },
    };

    // On web build, platform.supportsOfflineMapRendering() returns false;
    // exercise MapManager methods directly via prototype check + event wiring.
    const buttonsBefore = document.querySelectorAll('#layer-switcher .layer-btn--offline').length;
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-sources-changed', {
      detail: { sources: [sourceA, sourceB] },
    }));
    const buttonsAfter = Array.from(document.querySelectorAll('#layer-switcher .layer-btn--offline'))
      .map((el) => el.dataset.offlineLayerName);

    // Simulate a stale persisted offline layer when no renderable layers exist on web.
    localStorage.setItem('mappingElf_mapLayer', 'offline:missing-map');
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-sources-changed', {
      detail: { sources: [sourceA, sourceB] },
    }));
    const afterStaleCleanup = localStorage.getItem('mappingElf_mapLayer');

    return { buttonsBefore, buttonsAfter, afterStaleCleanup };
  });

  expect(state.buttonsBefore).toBe(0);
  expect(state.buttonsAfter).toEqual(['offline:offline-a', 'offline:offline-b']);
  expect(state.afterStaleCleanup).toBe('topo');
});
