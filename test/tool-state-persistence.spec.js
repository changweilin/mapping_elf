import { openTool } from './helpers/openTool.js';
import { expect, test, stubExternalDefaults } from './helpers/fixtures.mjs';

// 量測工具 / 繪圖板 暫存: panel state, settings and the user's own data (clicked
// points, drawn strokes) must survive a page reload.

async function openApp(page) {
  await page.goto('/');
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });
}

async function reloadApp(page) {
  await page.reload();
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });
}

// Non-transparent pixel count — proves the restored strokes were actually
// redrawn, not just held in localStorage.
function canvasInk(page) {
  return page.evaluate(() => {
    const cv = document.getElementById('shape-canvas');
    const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
    return n;
  });
}

test('drawing board keeps its sketch and settings across a reload', async ({ page }) => {
  await openApp(page);
  await openTool(page, '#btn-shape-tool');
  await expect(page.locator('#shape-panel')).toBeVisible();

  const box = await page.locator('#shape-canvas').boundingBox();
  const pad = 30;
  await page.mouse.move(box.x + pad, box.y + pad);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - pad, box.y + pad, { steps: 12 });
  await page.mouse.move(box.x + box.width - pad, box.y + box.height - pad, { steps: 12 });
  await page.mouse.move(box.x + pad, box.y + box.height - pad, { steps: 12 });
  await page.mouse.up();
  expect(await canvasInk(page)).toBeGreaterThan(0);

  // Settings are saved on change — no 產生路線 needed.
  await page.locator('#shape-distance-input').fill('4');
  await page.locator('#shape-distance-input').dispatchEvent('change');
  await page.locator('#shape-angle-select').selectOption('45');
  await page.locator('#shape-trim-spurs').uncheck();

  await reloadApp(page);

  await expect(page.locator('#shape-panel')).toBeVisible();
  await expect(page.locator('#btn-shape-tool')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#shape-distance-input')).toHaveValue('4');
  await expect(page.locator('#shape-angle-select')).toHaveValue('45');
  await expect(page.locator('#shape-trim-spurs')).not.toBeChecked();
  expect(await canvasInk(page)).toBeGreaterThan(0);

  // 清除 wipes the saved board too.
  await page.locator('#btn-shape-clear').click();
  await reloadApp(page);
  await expect(page.locator('#shape-panel')).toBeVisible();
  expect(await canvasInk(page)).toBe(0);
});

test('segment measurement replays once the restored route lands', async ({ page }) => {
  // Straight-line fallback route + stubbed elevation, weather & tiles, as in map-measure-tools.spec.js.
  await stubExternalDefaults(page);
  await page.addInitScript(() => {
    localStorage.setItem('mappingElf_mapView', JSON.stringify({ lat: 24.2133, lng: 121.3472, zoom: 14 }));
  });
  await page.route(/brouter\.de\/brouter/, (r) => r.fulfill({ status: 500, body: 'down' }));
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ hourly: { time: [] } }) }));
  await page.route(/archive-api\.open-meteo\.com\/v1\/archive/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ hourly: { time: [] } }) }));
  await page.route(/api\.open-meteo\.com\/v1\/elevation/, (route) => {
    const url = new URL(route.request().url());
    const n = (url.searchParams.get('latitude') || '').split(',').length;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elevation: Array.from({ length: n }, () => 100) }) });
  });

  await openApp(page);
  const box = await page.locator('#map').boundingBox();
  await page.mouse.click(box.x + 120, box.y + 180);
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);
  await page.mouse.click(box.x + 760, box.y + 420);
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
  await page.locator('#map .leaflet-overlay-pane path').first().waitFor({ timeout: 20_000 });
  await page.locator('#route-weather-busy-overlay').waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => { });
  await page.waitForTimeout(500);
  await page.addStyleTag({ content: '.leaflet-marker-icon, .leaflet-marker-icon *, .leaflet-tooltip-pane, .leaflet-shadow-pane { pointer-events: none !important; }' });

  await openTool(page, '#btn-measure-tool');
  await expect(page.locator('#measure-panel')).toBeVisible();
  const panel = await page.locator('#measure-panel').boundingBox();
  // Segment mode snaps any map click to the track, so click two clear points
  // to the left of the centered #measure-panel (away from the right-side drawer).
  const baseX = Math.max(box.x + 80, panel.x - 100);
  const a = { x: baseX, y: box.y + 180 };
  const b = { x: baseX, y: box.y + 340 };
  await page.mouse.click(a.x, a.y);
  await expect(page.locator('#measure-readout .mr-row')).toHaveCount(1);
  await page.mouse.click(b.x, b.y);
  await expect(page.locator('#measure-readout .mr-row').nth(1)).toBeVisible();

  await reloadApp(page);

  await expect(page.locator('#measure-panel')).toBeVisible();
  // The track only exists after the restored route is planned again, so the
  // measurement replays asynchronously.
  await expect(page.locator('#measure-readout .mr-row').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
});

test('measure tool keeps mode and clicked points across a reload', async ({ page }) => {
  await openApp(page);
  await openTool(page, '#btn-measure-tool');
  await expect(page.locator('#measure-panel')).toBeVisible();
  await page.locator('.measure-mode-btn[data-measure-mode="area"]').click();

  const map = await page.locator('#map').boundingBox();
  const panel = await page.locator('#measure-panel').boundingBox();
  // Click in open map area to the left of the centered measure panel.
  const baseX = Math.max(map.x + 60, panel.x - 160);
  const baseY = map.y + map.height / 2 - 80;
  for (const [dx, dy] of [[0, 0], [80, 0], [40, 140]]) {
    await page.mouse.click(baseX + dx, baseY + dy);
  }
  await expect(page.locator('#measure-readout .mr-row')).toHaveCount(3);

  await reloadApp(page);

  await expect(page.locator('#measure-panel')).toBeVisible();
  await expect(page.locator('.measure-mode-btn[data-measure-mode="area"]')).toHaveClass(/active/);
  // 點數 / 直線距離 / 包圍面積 are recomputed from the restored points.
  await expect(page.locator('#measure-readout .mr-row')).toHaveCount(3);
  await expect(page.locator('#measure-readout .mr-row').first().locator('.mr-value')).toHaveText('3');

  // Closing the tool drops the overlay, so nothing comes back on the next load.
  await page.locator('#btn-measure-close').click();
  await reloadApp(page);
  await expect(page.locator('#measure-panel')).toBeHidden();
  await expect(page.locator('#measure-readout .mr-row')).toHaveCount(0);
});
