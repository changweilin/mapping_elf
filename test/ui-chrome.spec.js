/**
 * Consolidated UI Chrome, Layout, Handedness & Map-Layer Theme E2E Suite — 14 tests across 4 groups:
 *  1. Radial features menu (4 tests, formerly features-radial-menu.spec.js)
 *  2. Left/right-handed UI mirroring (2 tests, formerly handedness-toggle.spec.js)
 *  3. Map-layer contrast filters & offline layer wiring (3 tests, formerly map-layer-theme.spec.js)
 *  4. Floating overlay bounds & hit-testing on mobile/desktop (5 tests, formerly panel-overlay-bounds.spec.js)
 */
import { test, expect, waitForAppReady } from './helpers/fixtures.mjs';
import { openTool } from './helpers/openTool.js';
import { mapTiles } from './helpers/apiMocks.mjs';

function overlaps(a, b) {
  return !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
}

function intersectionCentre(a, b) {
  const x1 = Math.max(a.x, b.x);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.max(a.y, b.y);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
}

async function bootApp(page) {
  await page.goto('/');
  await waitForAppReady(page);
}

// =========================================================================
// 1. Radial Features Menu
// =========================================================================
test.describe('環狀功能選單 (Radial Features Menu)', () => {
  test('功能按鍵整合 6 大功能區並能展開/收回環狀選單', async ({ page }) => {
    await bootApp(page);

    const btnFeatures = page.locator('#btn-features-menu');
    const overlay = page.locator('#radial-menu-overlay');
    const btnCenter = page.locator('#btn-radial-center');

    await expect(btnFeatures).toBeVisible();
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'false');
    await expect(overlay).not.toHaveClass(/open/);

    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'true');
    await expect(btnCenter).toBeVisible();

    const measureBtn = page.locator('#btn-measure-tool');
    const shapeBtn = page.locator('#btn-shape-tool');
    const starBtn = page.locator('#btn-star-tool');
    const weatherBtn = page.locator('#btn-weather-tool');
    const catchmentBtn = page.locator('#btn-catchment-tool');
    const view3dBtn = page.locator('#btn-view-3d');

    for (const btn of [measureBtn, shapeBtn, starBtn, weatherBtn, catchmentBtn, view3dBtn]) {
      await expect(btn).toBeVisible();
    }

    const mapBox = await page.locator('#map').boundingBox();
    const centerBox = await btnCenter.boundingBox();
    const mapCenter = { x: mapBox.x + mapBox.width / 2, y: mapBox.y + mapBox.height / 2 };
    const btnCenterPoint = { x: centerBox.x + centerBox.width / 2, y: centerBox.y + centerBox.height / 2 };
    expect(Math.abs(btnCenterPoint.x - mapCenter.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(btnCenterPoint.y - mapCenter.y)).toBeLessThanOrEqual(2);

    for (const btn of [measureBtn, shapeBtn, starBtn, weatherBtn, catchmentBtn, view3dBtn]) {
      await expect.poll(async () => {
        const box = await btn.boundingBox();
        if (!box) return Infinity;
        const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        return Math.abs(Math.hypot(pt.x - btnCenterPoint.x, pt.y - btnCenterPoint.y) - 125);
      }, { timeout: 2000 }).toBeLessThanOrEqual(3);
    }

    await btnFeatures.click();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'false');

    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await btnCenter.click();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'false');

    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await page.locator('#radial-menu-backdrop').click({ position: { x: 200, y: 200 } });
    await expect(overlay).not.toHaveClass(/open/);

    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(overlay).not.toHaveClass(/open/);

    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await measureBtn.click();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(page.locator('#measure-panel')).toBeVisible();
    await expect(btnFeatures).toHaveAttribute('aria-pressed', 'true');

    const mapBoxCurrent = await page.locator('#map').boundingBox();
    const toolbarBox = await page.locator('#toolbar').boundingBox();
    const viewport = page.viewportSize();
    const panelBox = await page.locator('#measure-panel').boundingBox();
    const expectedCenterX = mapBoxCurrent.x + mapBoxCurrent.width / 2;
    const toolbarBottom = toolbarBox.y + toolbarBox.height;
    const expectedCenterY = toolbarBottom + (viewport.height - toolbarBottom) / 2;
    const panelCenter = { x: panelBox.x + panelBox.width / 2, y: panelBox.y + panelBox.height / 2 };
    expect(Math.abs(panelCenter.x - expectedCenterX)).toBeLessThanOrEqual(2);
    expect(Math.abs(panelCenter.y - expectedCenterY)).toBeLessThanOrEqual(2);

    await btnFeatures.click();
    await expect(page.locator('#measure-panel')).toBeHidden();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-pressed', 'false');

    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    const colors = await Promise.all([
      measureBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      shapeBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      starBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      weatherBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      catchmentBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      view3dBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
    ]);
    expect(colors.every((c) => !!c)).toBe(true);
    expect(new Set(colors).size).toBe(6);

    await btnCenter.click();
    await expect(overlay).not.toHaveClass(/open/);
  });

  test('手機視窗下叉叉鍵依然在地圖最中間且各功能鍵以其為圓心', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootApp(page);

    const btnFeatures = page.locator('#btn-features-menu');
    const btnCenter = page.locator('#btn-radial-center');

    await btnFeatures.click();

    const mapBox = await page.locator('#map').boundingBox();
    const centerBox = await btnCenter.boundingBox();
    const mapCenter = { x: mapBox.x + mapBox.width / 2, y: mapBox.y + mapBox.height / 2 };
    const btnCenterPoint = { x: centerBox.x + centerBox.width / 2, y: centerBox.y + centerBox.height / 2 };

    expect(Math.abs(btnCenterPoint.x - mapCenter.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(btnCenterPoint.y - mapCenter.y)).toBeLessThanOrEqual(2);

    for (const id of ['#btn-measure-tool', '#btn-shape-tool', '#btn-star-tool', '#btn-weather-tool', '#btn-catchment-tool', '#btn-view-3d']) {
      await expect.poll(async () => {
        const box = await page.locator(id).boundingBox();
        if (!box) return Infinity;
        const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        return Math.abs(Math.hypot(pt.x - btnCenterPoint.x, pt.y - btnCenterPoint.y) - 108);
      }, { timeout: 2000 }).toBeLessThanOrEqual(3);
    }
  });

  test('3D 地形成為功能選單的一項，地圖上不再有獨立的 2D/3D 切換', async ({ page }) => {
    await bootApp(page);

    await expect(page.locator('#view-mode-toggle')).toHaveCount(0);
    await expect(page.locator('.view-mode-toggle')).toHaveCount(0);
    await expect(page.locator('#btn-features-menu svg circle[r="1.9"]')).toHaveCount(6);

    await page.locator('#btn-features-menu').click();
    await expect(page.locator('#radial-menu-overlay')).toHaveClass(/open/);

    const btn3d = page.locator('#btn-view-3d');
    await expect(btn3d).toBeVisible();
    await expect(btn3d).toBeEnabled();
    await expect(btn3d).toHaveAttribute('aria-disabled', 'false');
    await expect(btn3d.locator('.radial-btn-label')).toBeVisible();
  });

  test('各功能頁面上方標題列貼齊頂部且不遮住下方操作區塊', async ({ page }) => {
    await bootApp(page);
    const btnFeatures = page.locator('#btn-features-menu');

    const tools = [
      { btn: '#btn-measure-tool', panel: '#measure-panel', close: '#btn-measure-close' },
      { btn: '#btn-shape-tool', panel: '#shape-panel', close: '#btn-shape-close' },
      { btn: '#btn-star-tool', panel: '#star-panel', close: '#btn-star-close' },
      { btn: '#btn-weather-tool', panel: '#weather-panel', close: '#btn-weather-close' },
      { btn: '#btn-catchment-tool', panel: '#catchment-panel', close: '#btn-catchment-close' },
    ];

    for (const t of tools) {
      await btnFeatures.click();
      await page.locator(t.btn).click();
      const panel = page.locator(t.panel);
      await expect(panel).toBeVisible();

      const head = panel.locator('.measure-panel-head');
      const panelBox = await panel.boundingBox();
      const headBox = await head.boundingBox();
      expect(headBox.y - panelBox.y).toBeLessThanOrEqual(3.5);

      const nextOp = panel.locator('> *:nth-child(2)');
      const nextBox = await nextOp.boundingBox();
      expect(nextBox.y).toBeGreaterThanOrEqual(headBox.y + headBox.height);

      await page.locator(t.close).click();
      await expect(panel).toBeHidden();
    }
  });
});

// =========================================================================
// 2. Left/Right-Handed UI Mirroring
// =========================================================================
test.describe('handedness toggle', () => {
  test('desktop left/right-handed UI mirrors cleanly and persists across reload', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await bootApp(page);

    const toggleBtn = page.locator('#btn-toggle-handedness');
    await expect(toggleBtn).toBeVisible();
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

    let side = await page.locator('#side-panel').boundingBox();
    let bottom = await page.locator('#bottom-panel').boundingBox();
    let actionBtns = await page.locator('.map-action-btns').boundingBox();
    let panelBtn = await page.locator('#btn-toggle-panel').boundingBox();
    let bpToggle = await page.locator('#bp-view-toggle').boundingBox();

    expect(side.x, 'default side panel is on the right').toBeGreaterThan(640);
    expect(bottom.x + bottom.width, 'default bottom panel stops at side panel left edge').toBeLessThanOrEqual(side.x + 1);
    expect(actionBtns.x, 'default map action buttons are on the left').toBeLessThan(100);
    expect(panelBtn.x, 'default hamburger button is on the right').toBeGreaterThan(640);
    expect(bpToggle.x, 'default bottom view toggle is on the right').toBeGreaterThan(400);
    await expect(page.locator('.leaflet-control-zoom')).toHaveCount(0);

    await toggleBtn.click();
    await expect(page.locator('html')).toHaveClass(/left-handed/);
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('mappingElf_handedness'))).toBe('left');

    await expect.poll(async () => (await page.locator('#side-panel').boundingBox())?.x ?? Infinity, { timeout: 2000 }).toBeLessThan(10);

    side = await page.locator('#side-panel').boundingBox();
    bottom = await page.locator('#bottom-panel').boundingBox();
    actionBtns = await page.locator('.map-action-btns').boundingBox();
    panelBtn = await page.locator('#btn-toggle-panel').boundingBox();
    bpToggle = await page.locator('#bp-view-toggle').boundingBox();

    expect(side.x, 'left-handed side panel is on the left').toBeLessThan(10);
    expect(bottom.x, 'left-handed bottom panel starts at side panel right edge').toBeGreaterThanOrEqual(side.x + side.width - 1);
    expect(actionBtns.x + actionBtns.width, 'left-handed map action buttons are on the right').toBeGreaterThan(1180);
    expect(panelBtn.x, 'left-handed hamburger button is on the left').toBeLessThan(100);
    expect(bpToggle.x - bottom.x, 'left-handed bottom view toggle is on the left edge of bottom panel').toBeLessThan(100);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#btn-toggle-handedness', { state: 'visible' });
    await expect(page.locator('html')).toHaveClass(/left-handed/);
    await expect(page.locator('#btn-toggle-handedness')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await page.locator('#side-panel').boundingBox())?.x ?? Infinity, { timeout: 2000 }).toBeLessThan(10);

    side = await page.locator('#side-panel').boundingBox();
    actionBtns = await page.locator('.map-action-btns').boundingBox();
    expect(side.x, 'reloaded side panel stays on the left').toBeLessThan(10);
    expect(actionBtns.x + actionBtns.width, 'reloaded map action buttons stay on the right').toBeGreaterThan(1180);

    await page.locator('#btn-toggle-handedness').click();
    await expect(page.locator('html')).not.toHaveClass(/left-handed/);
    expect(await page.evaluate(() => localStorage.getItem('mappingElf_handedness'))).toBe('right');
  });

  test('mobile portrait left-handed layout keeps controls reachable and inside viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootApp(page);

    const sidePanel = page.locator('#side-panel');
    if (!(await sidePanel.evaluate((el) => el.classList.contains('open')))) {
      await page.locator('#btn-toggle-panel').click();
      await expect(sidePanel).toHaveClass(/open/);
    }
    await page.locator('#btn-toggle-handedness').click();
    await expect(page.locator('html')).toHaveClass(/left-handed/);
    await page.locator('#btn-toggle-panel').click();
    await expect(sidePanel).not.toHaveClass(/open/);
    await expect.poll(async () => {
      const box = await page.locator('.map-action-btns').boundingBox();
      return box ? box.x + box.width : 0;
    }, { timeout: 2000 }).toBeGreaterThan(330);

    const actionBtns = await page.locator('.map-action-btns').boundingBox();
    const panelBtn = await page.locator('#btn-toggle-panel').boundingBox();
    const bpToggle = await page.locator('#bp-view-toggle').boundingBox();

    expect(panelBtn.x, 'mobile left-handed menu button on left').toBeLessThan(80);
    expect(actionBtns.x + actionBtns.width, 'mobile left-handed action buttons on right').toBeGreaterThan(330);
    expect(actionBtns.x + actionBtns.width, 'mobile left-handed action buttons inside viewport').toBeLessThanOrEqual(390);
    expect(bpToggle.x, 'mobile left-handed bottom view toggle on left').toBeLessThan(60);
    await expect(page.locator('.leaflet-control-zoom')).toHaveCount(0);
  });
});

// =========================================================================
// 3. Map Layer Contrast Filters & Offline Layer Registration
// =========================================================================
test.describe('map layer theme & offline registry', () => {
  async function openAppWithMapLayer(page, { theme = 'dark', layer = 'streets' } = {}) {
    await mapTiles(page);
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

      const buttonsBefore = document.querySelectorAll('#layer-switcher .layer-btn--offline').length;
      document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-sources-changed', {
        detail: { sources: [sourceA, sourceB] },
      }));
      const buttonsAfter = Array.from(document.querySelectorAll('#layer-switcher .layer-btn--offline'))
        .map((el) => el.dataset.offlineLayerName);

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
});

// =========================================================================
// 4. Floating Panel & 3D Toolbar Overlay Bounds
// =========================================================================
test.describe('panel overlay bounds', () => {
  async function dragDivider(page, targetHeight) {
    const bottom = page.locator('#bottom-panel');
    const before = (await bottom.boundingBox()).height;
    const handle = await page.locator('#bp-resize-handle').boundingBox();
    const { width: vw, height: vh } = page.viewportSize();
    const x = Math.min(handle.x + handle.width - 20, vw - 20);
    await page.mouse.move(x, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, vh - targetHeight, { steps: 10 });
    await page.mouse.up();
    await expect.poll(async () => (await bottom.boundingBox()).height).toBeGreaterThan(before);
  }

  for (const size of [
    { width: 390, height: 844 },
    { width: 360, height: 640 },
  ]) {
    test(`3D toolbar back button and 列印 dropdown fit cleanly on phones (${size.width}x${size.height})`, async ({ page }) => {
      await page.setViewportSize(size);
      await bootApp(page);

      await page.evaluate(() => {
        document.getElementById('terrain-viewer').classList.remove('hidden');
        document.getElementById('tv-export-menu').classList.remove('hidden');
      });

      await expect(page.locator('.view-mode-toggle')).toHaveCount(0);

      const toolbar = await page.locator('.terrain-viewer-toolbar').boundingBox();
      const back = await page.locator('#tv-back-btn').boundingBox();
      const actions = await page.locator('.tv-toolbar-actions').boundingBox();
      expect(back.x, 'back button starts inside toolbar').toBeGreaterThanOrEqual(toolbar.x);
      expect(back.x + back.width, 'back button ends inside toolbar').toBeLessThanOrEqual(toolbar.x + toolbar.width);
      expect(overlaps(back, actions), 'back button does not overlap toolbar actions').toBe(false);

      const backPt = { x: back.x + back.width / 2, y: back.y + back.height / 2 };
      expect(await page.evaluate((pt) => !!document.elementFromPoint(pt.x, pt.y)?.closest('#tv-back-btn'), backPt)).toBe(true);

      const stlBtn = await page.locator('#tv-export-stl').boundingBox();
      const stlPt = { x: stlBtn.x + stlBtn.width / 2, y: stlBtn.y + stlBtn.height / 2 };
      expect(await page.evaluate((pt) => !!document.elementFromPoint(pt.x, pt.y)?.closest('#tv-export-stl'), stlPt)).toBe(true);
    });
  }

  for (const [label, size] of [
    ['portrait', { width: 390, height: 844 }],
    ['landscape', { width: 740, height: 360 }],
  ]) {
    test(`繪圖板 stays inside the viewport with a tall bottom panel (${label})`, async ({ page }) => {
      await page.setViewportSize(size);
      await bootApp(page);
      await openTool(page, '#btn-shape-tool');
      await expect(page.locator('#shape-panel')).toBeVisible();

      await dragDivider(page, size.height - 80);

      const panel = await page.locator('#shape-panel').boundingBox();
      const toolbar = await page.locator('#toolbar').boundingBox();
      expect(panel.y, 'panel top clears the toolbar').toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
      expect(panel.y + panel.height, 'panel bottom stays on screen').toBeLessThanOrEqual(size.height);

      const close = page.locator('#btn-shape-close');
      const box = await close.boundingBox();
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect(await page.evaluate((p) => !!document.elementFromPoint(p.x, p.y)?.closest('#btn-shape-close'), centre)).toBe(true);
      await close.click();
      await expect(page.locator('#shape-panel')).toBeHidden();
    });
  }

  test('量測工具 overlays the bottom panel instead of being pushed off screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootApp(page);
    await openTool(page, '#btn-measure-tool');
    await expect(page.locator('#measure-panel')).toBeVisible();

    const before = await page.locator('#measure-panel').boundingBox();
    await dragDivider(page, 600);
    const after = await page.locator('#measure-panel').boundingBox();

    expect(Math.round(after.y), 'panel does not follow the divider').toBe(Math.round(before.y));

    const bottom = await page.locator('#bottom-panel').boundingBox();
    expect(overlaps(after, bottom), 'panel now overlaps the bottom panel').toBe(true);
    const p = intersectionCentre(after, bottom);
    expect(await page.evaluate((pt) => !!document.elementFromPoint(pt.x, pt.y)?.closest('#measure-panel'), p)).toBe(true);
  });
});
