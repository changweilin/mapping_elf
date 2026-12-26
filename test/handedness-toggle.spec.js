import { test, expect } from '@playwright/test';

async function boot(page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#side-panel', { state: 'attached' });
  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => !document.getElementById('loading-screen') || document.getElementById('loading-screen').classList.contains('hidden') || getComputedStyle(document.getElementById('loading-screen')).opacity === '0', { timeout: 15000 }).catch(() => {});
}

test('desktop left/right-handed UI mirrors cleanly and persists across reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page);

  const toggleBtn = page.locator('#btn-toggle-handedness');
  await expect(toggleBtn).toBeVisible();
  await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

  // Default (right-handed): side panel on right, map action buttons on left, toggle button on right
  let side = await page.locator('#side-panel').boundingBox();
  let bottom = await page.locator('#bottom-panel').boundingBox();
  let actionBtns = await page.locator('.map-action-btns').boundingBox();
  let panelBtn = await page.locator('#btn-toggle-panel').boundingBox();
  let bpToggle = await page.locator('#bp-view-toggle').boundingBox();
  let zoom = await page.locator('.leaflet-control-zoom').boundingBox();

  expect(side.x, 'default side panel is on the right').toBeGreaterThan(640);
  expect(bottom.x + bottom.width, 'default bottom panel stops at side panel left edge').toBeLessThanOrEqual(side.x + 1);
  expect(actionBtns.x, 'default map action buttons are on the left').toBeLessThan(100);
  expect(panelBtn.x, 'default hamburger button is on the right').toBeGreaterThan(640);
  expect(bpToggle.x, 'default bottom view toggle is on the right').toBeGreaterThan(400);
  expect(zoom.x, 'default zoom control is on the left').toBeLessThan(100);

  // Switch to left-handed mode
  await toggleBtn.click();
  await expect(page.locator('html')).toHaveClass(/left-handed/);
  await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('mappingElf_handedness'))).toBe('left');

  // Wait for slide transition to finish
  await page.waitForTimeout(450);

  side = await page.locator('#side-panel').boundingBox();
  bottom = await page.locator('#bottom-panel').boundingBox();
  actionBtns = await page.locator('.map-action-btns').boundingBox();
  panelBtn = await page.locator('#btn-toggle-panel').boundingBox();
  bpToggle = await page.locator('#bp-view-toggle').boundingBox();
  zoom = await page.locator('.leaflet-control-zoom').boundingBox();

  expect(side.x, 'left-handed side panel is on the left').toBeLessThan(10);
  expect(bottom.x, 'left-handed bottom panel starts at side panel right edge').toBeGreaterThanOrEqual(side.x + side.width - 1);
  expect(actionBtns.x + actionBtns.width, 'left-handed map action buttons are on the right').toBeGreaterThan(1180);
  expect(panelBtn.x, 'left-handed hamburger button is on the left').toBeLessThan(100);
  expect(bpToggle.x - bottom.x, 'left-handed bottom view toggle is on the left edge of bottom panel').toBeLessThan(100);
  expect(zoom.x + zoom.width, 'left-handed zoom control is on the right').toBeGreaterThan(1180);

  // Verify persistence across reload
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#btn-toggle-handedness', { state: 'visible' });
  await expect(page.locator('html')).toHaveClass(/left-handed/);
  await expect(page.locator('#btn-toggle-handedness')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(450);

  side = await page.locator('#side-panel').boundingBox();
  actionBtns = await page.locator('.map-action-btns').boundingBox();
  zoom = await page.locator('.leaflet-control-zoom').boundingBox();
  expect(side.x, 'reloaded side panel stays on the left').toBeLessThan(10);
  expect(actionBtns.x + actionBtns.width, 'reloaded map action buttons stay on the right').toBeGreaterThan(1180);
  expect(zoom.x + zoom.width, 'reloaded zoom control stays on the right').toBeGreaterThan(1180);

  // Toggle back to right-handed mode
  await page.locator('#btn-toggle-handedness').click();
  await expect(page.locator('html')).not.toHaveClass(/left-handed/);
  expect(await page.evaluate(() => localStorage.getItem('mappingElf_handedness'))).toBe('right');
});

test('mobile portrait left-handed layout keeps controls reachable and inside viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);

  const sidePanel = page.locator('#side-panel');
  if (!(await sidePanel.evaluate((el) => el.classList.contains('open')))) {
    await page.locator('#btn-toggle-panel').click();
    await expect(sidePanel).toHaveClass(/open/);
  }
  await page.locator('#btn-toggle-handedness').click();
  await expect(page.locator('html')).toHaveClass(/left-handed/);
  await page.locator('#btn-toggle-panel').click();
  await expect(sidePanel).not.toHaveClass(/open/);
  await page.waitForTimeout(400);

  const actionBtns = await page.locator('.map-action-btns').boundingBox();
  const zoom = await page.locator('.leaflet-control-zoom').boundingBox();
  const panelBtn = await page.locator('#btn-toggle-panel').boundingBox();
  const bpToggle = await page.locator('#bp-view-toggle').boundingBox();

  expect(panelBtn.x, 'mobile left-handed menu button on left').toBeLessThan(80);
  expect(actionBtns.x + actionBtns.width, 'mobile left-handed action buttons on right').toBeGreaterThan(330);
  expect(actionBtns.x + actionBtns.width, 'mobile left-handed action buttons inside viewport').toBeLessThanOrEqual(390);
  expect(zoom.x + zoom.width, 'mobile left-handed zoom control on right').toBeGreaterThan(330);
  expect(bpToggle.x, 'mobile left-handed bottom view toggle on left').toBeLessThan(60);
});
