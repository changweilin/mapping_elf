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

export const test = base.extend({
  consoleErrors: async ({ page }, use) => {
    const errors = collectUnexpectedConsoleErrors(page);
    await use(errors);
  },
});

export { expect };
