/**
 * Consolidated Bottom Panel & Tiled Weather Card E2E Suite — 10 tests across 2 groups:
 *  1. Pure elevation bottom panel, measure icon switches & centered tiled weather cards (5 tests)
 *  2. Divider drag-collapse, dblclick cycle & tiling (5 tests)
 */
import { test, expect, waitForAppReady } from './helpers/fixtures.mjs';
import { openTool } from './helpers/openTool.js';
import { osrm } from './helpers/apiMocks.mjs';

const panelHeight = (page) => page.locator('#bottom-panel').evaluate((el) => el.offsetHeight);
const handleHeight = (page) => page.locator('#bp-resize-handle').evaluate((el) => el.offsetHeight);

async function dragDividerTo(page, clientY) {
  const handle = await page.locator('#bp-resize-handle').boundingBox();
  const { width: vw } = page.viewportSize();
  const x = Math.min(handle.x + handle.width - 20, vw - 20);
  await page.mouse.move(x, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, clientY, { steps: 10 });
  await page.mouse.up();
}

async function dblClickDivider(page) {
  const handle = await page.locator('#bp-resize-handle').boundingBox();
  const { width: vw } = page.viewportSize();
  await page.mouse.dblclick(Math.min(handle.x + handle.width - 20, vw - 20), handle.y + handle.height / 2);
}

// =========================================================================
// 1. Pure Elevation Bottom Panel, Measure Switches & Centered Tiled Cards
// =========================================================================
test.describe('bottom-panel elevation & tiled weather cards', () => {
  async function boot(page) {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#elevation-chart-container').waitFor();
  }

  test('bottom panel is pure elevation profile without weather/catchment view toggles', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await boot(page);

    await expect(page.locator('#bp-view-toggle')).toHaveCount(0);
    await expect(page.locator('.bp-weather-scroll')).toHaveCount(0);
    await expect(page.locator('.bp-catchment-scroll')).toHaveCount(0);
    await expect(page.locator('#bottom-panel')).toHaveClass(/bp-mode-elev/);
    await expect(page.locator('#elevation-chart-container')).toBeVisible();

    await page.locator('#rsb-time-chip').evaluate((el) => el.classList.remove('hidden'));
    const barBox = await page.locator('#route-summary-bar').boundingBox();
    for (const id of ['#rsb-distance', '#rsb-time']) {
      const chip = await page.locator(id).boundingBox();
      expect(chip.x + chip.width, `${id} stays within #route-summary-bar`).toBeLessThanOrEqual(barBox.x + barBox.width + 2);
    }
  });

  test('bottom panel stays in elevation mode even when legacy mappingElf_bpView is stored', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('mappingElf_bpView', 'weather');
    });
    await boot(page);
    await expect(page.locator('#btn-toggle-elevation')).toHaveCount(0);
    await expect(page.locator('#bottom-panel')).toHaveClass(/bp-mode-elev/);
    await expect(page.locator('#elevation-chart-container')).toBeVisible();
    expect(await page.locator('#bottom-panel').evaluate((el) => el.offsetHeight)).toBeGreaterThan(120);
  });

  test('icon switches keep localized accessible labels', async ({ page }) => {
    await boot(page);
    await page.locator('#btn-features-menu').click();
    await page.locator('#btn-measure-tool').click();
    const labelled = await page.evaluate(() => [...document.querySelectorAll('.measure-mode-btn')]
      .every((b) => !!b.getAttribute('title') && !!b.getAttribute('aria-label')));
    expect(labelled).toBe(true);
  });

  test('measure tool modes still switch as icons', async ({ page }) => {
    await boot(page);
    await page.locator('#btn-features-menu').click();
    await page.locator('#btn-measure-tool').click();
    await expect(page.locator('#measure-panel')).toBeVisible();
    await expect(page.locator('#measure-mode-toggle .measure-mode-btn svg')).toHaveCount(3);
    await expect(page.locator('[data-measure-mode="segment"]')).toHaveClass(/active/);
    await page.locator('[data-measure-mode="catchment"]').click();
    await expect(page.locator('[data-measure-mode="catchment"]')).toHaveClass(/active/);
    await expect(page.locator('[data-measure-mode="segment"]')).not.toHaveClass(/active/);
  });

  test('tiled weather cards center on desktop and expose integrated toolbar controls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      localStorage.clear();
      localStorage.setItem('mappingElf_routeMode', 'walking');
      localStorage.setItem('mappingElf_roundTrip', '0');
      localStorage.setItem('mappingElf_oLoop', '0');
      localStorage.setItem('mappingElf_language', 'zh-TW');
      localStorage.setItem('mappingElf_mapView', JSON.stringify({ lat: 23.5, lng: 121.0, zoom: 14 }));
    });
    await osrm(page);
    await page.route(/v1\/forecast/, (route) => {
      const url = new URL(route.request().url());
      const start = url.searchParams.get('start_date') || '2026-12-30';
      const end = url.searchParams.get('end_date') || start;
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
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          elevation: 1000,
          hourly: {
            time: times,
            temperature_2m: times.map(() => 22),
            apparent_temperature: times.map(() => 21),
            relative_humidity_2m: times.map(() => 68),
            precipitation_probability: times.map(() => 10),
            precipitation: times.map(() => 0),
            weathercode: times.map(() => 1),
            windspeed_10m: times.map(() => 8),
            windgusts_10m: times.map(() => 14),
            cloudcover: times.map(() => 20),
          },
          daily: {
            time: days,
            sunrise: days.map((d) => `${d}T05:30`),
            sunset: days.map((d) => `${d}T18:30`),
          },
        }),
      });
    });
    await boot(page);

    const box = await page.locator('#map').boundingBox();
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.45);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(1);
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.55);
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(2);
    await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first()).toBeVisible();
    await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'), null, { timeout: 30000 });

    await openTool(page, '#btn-weather-tool');
    await page.locator('#btn-weather-quick-view').click();
    await expect(page.locator('.weather-card-tiled-layer')).toHaveClass(/is-open/);

    const justify = await page.locator('.weather-card-tiled-layer > .wc-tiled-track')
      .evaluate((el) => getComputedStyle(el).justifyContent);
    expect(justify).toBe('center');

    for (const action of [
      'fetch-weather', 'fetch-catchment', 'day-minus', 'day-now', 'day-plus',
      'hour-minus', 'hour-now', 'hour-plus', 'view-weather', 'view-catchment',
      'toggle-main-only', 'close-tiled',
    ]) {
      await expect(page.locator(`.wc-tiled-toolbar [data-tiled-action="${action}"]`)).toBeVisible();
    }

    await page.locator('.wc-tiled-toolbar [data-tiled-action="close-tiled"]').click();
    await expect(page.locator('.weather-card-tiled-layer')).not.toHaveClass(/is-open/);
  });
});

// =========================================================================
// 2. Divider Drag-Collapse, Dbl-Click Cycle & Side-Panel Tiling
// =========================================================================
test.describe('bottom-panel collapse & resize', () => {
  async function boot(page) {
    await page.goto('/');
    await waitForAppReady(page);
    await expect.poll(() => panelHeight(page)).toBeGreaterThan(100);
  }

  test('dragging the 分割線 to the floor collapses the panel to its grab bar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const bar = await handleHeight(page);

    await dragDividerTo(page, 800);

    await expect.poll(() => panelHeight(page)).toBeLessThanOrEqual(bar + 2);
    await expect(page.locator('#bottom-panel')).toHaveClass(/bp-collapsed/);
    await expect(page.locator('#bp-resize-handle')).toBeVisible();
    await expect(page.locator('#route-summary-bar')).toBeHidden();

    const mapBottom = await page.locator('#map').evaluate((el) => el.getBoundingClientRect().bottom);
    expect(mapBottom).toBeGreaterThanOrEqual(800 - bar - 2);

    await dragDividerTo(page, 450);
    await expect.poll(() => panelHeight(page)).toBeGreaterThan(300);
    await expect(page.locator('#bottom-panel')).not.toHaveClass(/bp-collapsed/);
  });

  test('a collapsed panel comes back collapsed after a reload', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const bar = await handleHeight(page);
    await dragDividerTo(page, 800);
    await expect.poll(() => panelHeight(page)).toBeLessThanOrEqual(bar + 2);

    await page.reload();
    await waitForAppReady(page);

    await expect(page.locator('#bottom-panel')).toHaveClass(/bp-collapsed/);
    expect(await panelHeight(page)).toBeLessThanOrEqual(bar + 2);
    await expect(page.locator('#bp-resize-handle')).toBeVisible();
  });

  test('dbl-clicking the 分割線 cycles 預設 → 全展開 → 全收起 → 預設', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const bar = await handleHeight(page);
    const toolbarH = await page.locator('#toolbar').evaluate((el) => el.offsetHeight);
    const defaultH = await panelHeight(page);

    await dblClickDivider(page);
    await expect.poll(() => panelHeight(page)).toBeGreaterThanOrEqual(800 - toolbarH - 1);

    await dblClickDivider(page);
    await expect.poll(() => panelHeight(page)).toBeLessThanOrEqual(bar + 2);

    await dblClickDivider(page);
    await expect.poll(async () => Math.abs(await panelHeight(page) - defaultH)).toBeLessThanOrEqual(4);
  });

  test('an expanded panel tiles with the 設置面板 instead of eating it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await expect(page.locator('#side-panel')).toHaveClass(/open/);

    await dblClickDivider(page);
    await expect.poll(() => panelHeight(page)).toBeGreaterThan(600);

    const side = await page.locator('#side-panel').boundingBox();
    const bottom = await page.locator('#bottom-panel').boundingBox();
    expect(side.height, '設置面板 keeps its full height').toBeGreaterThan(600);
    expect(bottom.x + bottom.width, 'panel stops at the 設置面板 edge').toBeLessThanOrEqual(side.x + 1);

    const handle = await page.locator('#bp-resize-handle').boundingBox();
    const pt = { x: Math.round(handle.x + handle.width - 10), y: Math.round(handle.y + handle.height / 2) };
    expect(await page.evaluate((p) => !!document.elementFromPoint(p.x, p.y)?.closest('#bp-resize-handle'), pt)).toBe(true);
  });

  test('a fully expanded panel keeps the floating map buttons on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);

    await dblClickDivider(page);
    await expect.poll(() => panelHeight(page)).toBeGreaterThan(600);

    const btns = await page.locator('.map-action-btns').boundingBox();
    const toolbar = await page.locator('#toolbar').boundingBox();
    expect(btns.y, 'buttons stay below the toolbar').toBeGreaterThanOrEqual(toolbar.y + toolbar.height - 1);
    expect(btns.y + btns.height, 'buttons stay on screen').toBeLessThanOrEqual(800);
  });
});
