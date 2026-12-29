/**
 * Shared Playwright fixtures & deterministic readiness helpers.
 *
 * Usage:
 *   import { test, expect, waitForAppReady, stubExternalDefaults } from './helpers/fixtures.mjs';
 *
 * Provides:
 *  - `consoleErrors`: automatically collects unexpected console/page errors
 *    (filtering known offline tile / external resource noise via consoleErrors.js).
 *  - `waitForAppReady(page)`: deterministic readiness check replacing arbitrary
 *    `waitForTimeout(300)` calls after `page.goto('/')`.
 *  - `stubExternalDefaults(page)`: stubs tile servers & reverse geocoding so
 *    tests stay fast and deterministic without live network calls.
 */
import { test as base, expect } from '@playwright/test';
import { collectUnexpectedConsoleErrors } from './consoleErrors.js';
import { mapTiles, reverseGeocode } from './apiMocks.mjs';

export async function stubExternalDefaults(page) {
  await mapTiles(page);
  await reverseGeocode(page);
}

export async function waitForAppReady(page, { timeout = 20000 } = {}) {
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached', timeout });
  await page.locator('.leaflet-container').waitFor({ state: 'visible', timeout });
}

/**
 * Add a waypoint via the single map-side coordinate search bar.
 * Shared helper replacing per-spec duplicates across E2E files.
 */
export async function addWaypointByCoordinateSearch(page, lat, lng, expectedCount) {
  const bar = page.locator('#map-search-bar');
  if (await bar.evaluate((el) => el.classList.contains('hidden'))) {
    await page.locator('#btn-map-search').click();
  }
  await expect(bar).toBeVisible();
  await page.locator('#map-search-input').fill(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
  await page.locator('#btn-map-search-go').click();
  const addButton = page.locator('#map-search-results .search-result-add').first();
  await expect(addButton).toBeVisible();
  await addButton.click();
  if (expectedCount != null) {
    await expect(page.locator('#waypoint-list .waypoint-item')).toHaveCount(expectedCount);
  }
  await page.locator('#btn-map-search-close').click();
}

export async function addCoordinateSearchWaypoints(page, coords) {
  for (let i = 0; i < coords.length; i++) {
    await addWaypointByCoordinateSearch(page, coords[i][0], coords[i][1], i + 1);
  }
}

export const test = base.extend({
  consoleErrors: async ({ page }, use) => {
    const errors = collectUnexpectedConsoleErrors(page);
    await use(errors);
  },
});

export { expect };
