/**
 * Consolidated Bottom Panel & Icon-Switch E2E Suite — 9 tests across 2 groups:
 *  1. Icon-only view switches & layout clearance (4 tests, formerly bottom-bar-icon-toggles.spec.js)
 *  2. Divider drag-collapse, dblclick cycle & tiling (5 tests, formerly bottom-panel-collapse.spec.js)
 */
import { test, expect, waitForAppReady } from './helpers/fixtures.mjs';

function overlaps(a, b) {
  return !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
}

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
// 1. Icon-Only Switches & Layout Clearance
// =========================================================================
test.describe('bottom-bar icon toggles', () => {
  async function boot(page) {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#bp-view-toggle').waitFor();
  }

  test('bottom-panel view switch is icon-only and clears the summary chips', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await boot(page);

    const toggle = page.locator('#bp-view-toggle');
    expect((await toggle.innerText()).trim()).toBe('');
    await expect(toggle.locator('.bp-view-btn svg')).toHaveCount(3);
    expect((await toggle.boundingBox()).width).toBeLessThan(110);

    await page.locator('#rsb-time-chip').evaluate((el) => el.classList.remove('hidden'));
    const toggleBox = await toggle.boundingBox();
    for (const id of ['#rsb-distance', '#rsb-time']) {
      const chip = await page.locator(id).boundingBox();
      expect(overlaps(toggleBox, chip), `${id} sits under #bp-view-toggle`).toBe(false);
    }
  });

  test('bottom-panel view switch exchanges panes and survives a reload', async ({ page }) => {
    await boot(page);
    await expect(page.locator('#btn-toggle-elevation')).toHaveCount(0);

    const toggle = page.locator('#bp-view-toggle');
    const chart = page.locator('#elevation-chart-container');
    const weather = page.locator('.bp-weather-scroll');

    await expect(chart).toBeVisible();
    await expect(weather).toBeHidden();

    await toggle.locator('[data-bp-view="weather"]').click();
    await expect(weather).toBeVisible();
    await expect(chart).toBeHidden();

    await toggle.locator('[data-bp-view="elev"]').click();
    await expect(chart).toBeVisible();
    await expect(weather).toBeHidden();

    await toggle.locator('[data-bp-view="weather"]').click();
    await page.reload();
    await expect(page.locator('.bp-weather-scroll')).toBeVisible();
    await expect(page.locator('#elevation-chart-container')).toBeHidden();
    expect(await page.locator('#bottom-panel').evaluate((el) => el.offsetHeight)).toBeGreaterThan(120);
  });

  test('icon switches keep localized accessible labels', async ({ page }) => {
    await boot(page);
    await page.locator('#btn-features-menu').click();
    await page.locator('#btn-measure-tool').click();
    const labelled = await page.evaluate(() => [...document.querySelectorAll('.bp-view-btn, .measure-mode-btn')]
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
    await expect(page.locator('#bp-view-toggle')).toBeHidden();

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
