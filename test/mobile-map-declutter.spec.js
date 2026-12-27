import { expect, test } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectUnexpectedConsoleErrors } from './helpers/consoleErrors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sampleKml = path.join(repoRoot, 'data', '820 林道_24.2133,121.3472_20260420_1510.kml');

function weatherPayload() {
  return {
    daily: {
      time: ['2026-04-20'],
      temperature_2m_max: [14],
      temperature_2m_min: [4],
      precipitation_sum: [0],
      weathercode: [2],
      windspeed_10m_max: [12],
      windgusts_10m_max: [25],
      sunrise: ['2026-04-20T05:28'],
      sunset: ['2026-04-20T18:18'],
      sunshine_duration: [36000],
      precipitation_probability_max: [10],
      uv_index_max: [6],
      shortwave_radiation_sum: [20],
    },
    hourly: {
      time: Array.from({ length: 24 }, (_, h) => `2026-04-20T${String(h).padStart(2, '0')}:00`),
      temperature_2m: Array(24).fill(11),
      apparent_temperature: Array(24).fill(8),
      relative_humidity_2m: Array(24).fill(65),
      dewpoint_2m: Array(24).fill(4),
      precipitation: Array(24).fill(0),
      precipitation_probability: Array(24).fill(15),
      weathercode: Array(24).fill(2),
      windspeed_10m: Array(24).fill(12),
      windgusts_10m: Array(24).fill(24),
      uv_index: Array(24).fill(4),
      visibility: Array(24).fill(18000),
      cloudcover: Array(24).fill(40),
    },
    elevation: 2000,
  };
}

async function mockExternalServices(page) {
  await page.route('**/tile.opentopomap.org/**', (r) => r.fulfill({
    status: 200,
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
  }));
  await page.route('**/v1/elevation**', (r) => {
    const url = new URL(r.request().url());
    const count = (url.searchParams.get('latitude') || '').split(',').filter(Boolean).length || 5;
    r.fulfill({ json: { elevation: Array.from({ length: count }, (_, i) => 1800 + Math.round(Math.sin(i * 0.4) * 350 + i * 8)) } });
  });
  await page.route('**/v1/forecast**', (r) => r.fulfill({ json: weatherPayload() }));
  await page.route('**/v1/archive**', (r) => r.fulfill({ json: weatherPayload() }));
}

async function loadKmlAndClosePanel(page) {
  await page.goto('/');
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });

  await page.locator('#gpx-file-input').setInputFiles(sampleKml);
  await expect(page.locator('#waypoint-list .waypoint-item').first()).toBeVisible();
  await page.locator('#route-weather-busy-overlay.hidden').waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});

  const isOpen = await page.locator('#side-panel').evaluate((el) => el.classList.contains('open'));
  if (isOpen) {
    await page.locator('#btn-toggle-panel').evaluate((el) => el.click());
  }
  await expect(page.locator('#side-panel')).not.toHaveClass(/open/);
  await page.waitForTimeout(450);
}

async function measureOverlapPairs(page, selector) {
  return page.evaluate((sel) => {
    const items = Array.from(document.querySelectorAll(sel))
      .map((el) => {
        const st = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          visible: st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity) > 0 && r.width > 0 && r.height > 0,
          text: (el.dataset.label || el.textContent || '').trim(),
          x1: r.left,
          y1: r.top,
          x2: r.right,
          y2: r.bottom,
        };
      })
      .filter((i) => i.visible);

    const pairs = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.x1 < b.x2 - 1 && a.x2 > b.x1 + 1 && a.y1 < b.y2 - 1 && a.y2 > b.y1 + 1) {
          pairs.push([a.text, b.text]);
        }
      }
    }
    return { count: items.length, pairs };
  }, selector);
}

test.describe('mobile map decluttering', () => {
  test.describe('portrait (390x844)', () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

    test('declutters overlapping waypoint labels and badges, reveals on select', async ({ page }) => {
      const consoleErrors = collectUnexpectedConsoleErrors(page);
      await mockExternalServices(page);
      await loadKmlAndClosePanel(page);

      const labelMetrics = await measureOverlapPairs(page, '.marker-external-label');
      expect(labelMetrics.count).toBeGreaterThan(0);
      expect(labelMetrics.pairs, `overlapping labels: ${JSON.stringify(labelMetrics.pairs)}`).toEqual([]);

      const badgeMetrics = await measureOverlapPairs(page, '.wp-weather-badge');
      expect(badgeMetrics.pairs, `overlapping badges: ${JSON.stringify(badgeMetrics.pairs)}`).toEqual([]);

      // Selecting a decluttered waypoint must reveal its label immediately.
      const declutteredCount = await page.locator('.custom-waypoint-icon.is-declutter-label').count();
      if (declutteredCount > 0) {
        const target = page.locator('.custom-waypoint-icon.is-declutter-label').first();
        await target.evaluate((el) => el.click());
        await expect.poll(async () => {
          return page.locator('.custom-waypoint-icon.is-selected.is-declutter-label').count();
        }).toBe(0);
      }

      expect(consoleErrors).toEqual([]);
    });

    test('summary bar stays unclipped and compact weather cards hide secondary metrics', async ({ page }) => {
      const consoleErrors = collectUnexpectedConsoleErrors(page);
      await mockExternalServices(page);
      await loadKmlAndClosePanel(page);

      await page.locator('#rsb-time-chip').evaluate((el) => el.classList.remove('hidden'));
      await page.locator('#rsb-time').evaluate((el) => { el.textContent = '3h 20m'; });

      const summary = await page.evaluate(() => {
        const bar = document.getElementById('route-summary-bar');
        const toggle = document.getElementById('bp-view-toggle');
        const bRect = bar.getBoundingClientRect();
        const tRect = toggle.getBoundingClientRect();
        const overlap = bRect.left < tRect.right && bRect.right > tRect.left && bRect.top < tRect.bottom && bRect.bottom > tRect.top;
        return {
          scrollWidth: bar.scrollWidth,
          clientWidth: bar.clientWidth,
          overlap,
          distanceVisible: getComputedStyle(document.getElementById('rsb-distance')).display !== 'none',
          ascentVisible: getComputedStyle(document.getElementById('rsb-ascent')).display !== 'none',
          descentVisible: getComputedStyle(document.getElementById('rsb-descent')).display !== 'none',
          timeVisible: getComputedStyle(document.getElementById('rsb-time')).display !== 'none',
        };
      });
      expect(summary.distanceVisible && summary.ascentVisible && summary.descentVisible && summary.timeVisible).toBe(true);
      expect(summary.overlap).toBe(false);
      expect(summary.scrollWidth).toBeLessThanOrEqual(summary.clientWidth + 2);

      // Open weather card and switch to compact mode
      await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'));
      await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().dispatchEvent('click');
      await expect(page.locator('.weather-card').first()).toBeVisible();
      if ((await page.locator('.weather-card.full').count()) > 0) {
        await page.locator('.weather-card.full .q-toggle').first().dispatchEvent('click');
      }
      const compactCard = page.locator('.weather-card.compact').first();
      await expect(compactCard).toBeVisible();
      await page.waitForTimeout(350);

      const cardCheck = await compactCard.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const precip = el.querySelector('.wc-compact-value[data-metric="precipitation"]');
        const wind = el.querySelector('.wc-compact-value[data-metric="windSpeed"]');
        const temp = el.querySelector('.wc-compact-value[data-metric="temp"]');
        return {
          width: r.width,
          tempVisible: !!temp && getComputedStyle(temp).display !== 'none',
          precipHidden: !precip || getComputedStyle(precip).display === 'none',
          windHidden: !wind || getComputedStyle(wind).display === 'none',
        };
      });
      expect(cardCheck.width).toBeLessThanOrEqual(120);
      expect(cardCheck.tempVisible).toBe(true);
      expect(cardCheck.precipHidden).toBe(true);
      expect(cardCheck.windHidden).toBe(true);

      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('landscape (667x375)', () => {
    test.use({ hasTouch: true, viewport: { width: 667, height: 375 } });

    test('declutters overlapping waypoint labels and badges', async ({ page }) => {
      const consoleErrors = collectUnexpectedConsoleErrors(page);
      await mockExternalServices(page);
      await loadKmlAndClosePanel(page);

      const labelMetrics = await measureOverlapPairs(page, '.marker-external-label');
      expect(labelMetrics.count).toBeGreaterThan(0);
      expect(labelMetrics.pairs, `overlapping labels: ${JSON.stringify(labelMetrics.pairs)}`).toEqual([]);

      const badgeMetrics = await measureOverlapPairs(page, '.wp-weather-badge');
      expect(badgeMetrics.pairs, `overlapping badges: ${JSON.stringify(badgeMetrics.pairs)}`).toEqual([]);

      expect(consoleErrors).toEqual([]);
    });

    test('landscape weather view clears toggle and action buttons; 3D panels stay compact', async ({ page }) => {
      const consoleErrors = collectUnexpectedConsoleErrors(page);
      await mockExternalServices(page);
      await loadKmlAndClosePanel(page);

      // Switch to weather view and verify #bp-view-toggle clears table column headers
      // and .map-action-btns clears 更新天氣.
      await page.locator('#bp-view-toggle [data-bp-view="weather"]').click();
      await expect(page.locator('#weather-table-container .wt-ctrl-fetch')).toBeVisible();
      const layout = await page.evaluate(() => {
        const overlaps = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const toggleRect = document.getElementById('bp-view-toggle').getBoundingClientRect();
        const colHeads = Array.from(document.querySelectorAll('#weather-table-container .wt-col-head'))
          .map((el) => el.getBoundingClientRect());
        const fetchRect = document.querySelector('#weather-table-container .wt-ctrl-fetch').getBoundingClientRect();
        const actionRect = document.querySelector('.map-action-btns').getBoundingClientRect();
        return {
          toggleOverlapsHead: colHeads.some((r) => overlaps(toggleRect, r)),
          actionOverlapsFetch: overlaps(actionRect, fetchRect),
        };
      });
      expect(layout.toggleOverlapsHead, '#bp-view-toggle should not cover weather column headers').toBe(false);
      expect(layout.actionOverlapsFetch, '.map-action-btns should not cover 更新天氣').toBe(false);

      // Open 3D viewer chrome and verify icon-only layers + mutually exclusive collapse
      await page.evaluate(() => {
        document.getElementById('terrain-viewer').classList.remove('hidden');
        document.getElementById('tv-info-panel').classList.add('collapsed');
        document.getElementById('tv-live-hud').classList.add('collapsed');
        document.getElementById('tv-info-collapse').setAttribute('aria-expanded', 'false');
        document.getElementById('tv-hud-collapse').setAttribute('aria-expanded', 'false');
      });
      const layerCheck = await page.evaluate(() => {
        const wrap = document.getElementById('terrain-canvas-wrap').getBoundingClientRect();
        const controls = document.querySelector('.tv-layer-controls').getBoundingClientRect();
        const labelsHidden = Array.from(document.querySelectorAll('.tv-layer-btn span'))
          .every((s) => getComputedStyle(s).display === 'none');
        return {
          labelsHidden,
          fitsInside: controls.bottom <= wrap.bottom + 1,
        };
      });
      expect(layerCheck.labelsHidden, '3D layer buttons should be icon-only on landscape phone').toBe(true);
      expect(layerCheck.fitsInside, '3D layer controls should fit inside canvas height').toBe(true);

      await page.locator('#tv-info-collapse').click();
      await expect(page.locator('#tv-info-panel')).not.toHaveClass(/collapsed/);
      await expect(page.locator('#tv-live-hud')).toHaveClass(/collapsed/);
      await page.locator('#tv-hud-collapse').click();
      await expect(page.locator('#tv-live-hud')).not.toHaveClass(/collapsed/);
      await expect(page.locator('#tv-info-panel')).toHaveClass(/collapsed/);

      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('portrait compact checks (360x780)', () => {
    test.use({ hasTouch: true, viewport: { width: 360, height: 780 } });

    test('weather card extra metrics collapse, stacking stays under overlays, feature notes/cache declutter', async ({ page }) => {
      const consoleErrors = collectUnexpectedConsoleErrors(page);
      await mockExternalServices(page);
      await loadKmlAndClosePanel(page);

      // Feature panels declutter: weather cache collapsed, catchment wall-of-text hidden
      await page.locator('#btn-features-menu').click();
      await page.locator('#btn-weather-tool').click();
      await expect(page.locator('#weather-panel')).toBeVisible();
      await expect(page.locator('#weather-cache-details')).not.toHaveAttribute('open', '');
      await page.locator('#btn-weather-close').click();

      await page.locator('#btn-features-menu').click();
      await page.locator('#btn-catchment-tool').click();
      await expect(page.locator('#catchment-panel')).toBeVisible();
      await expect(page.locator('.catchment-feature-note')).toBeHidden();
      await page.locator('#btn-catchment-close').click();

      // Full weather card: extra metrics collapsed by default and toggling does not shrink card
      await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'));
      await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().dispatchEvent('click');
      const card = page.locator('#mobile-weather-card-layer .weather-card.full').first();
      await expect(card).toBeVisible();
      const extraDetails = card.locator('.wc-extra-details');
      await expect(extraDetails).not.toHaveAttribute('open', '');
      await extraDetails.locator('summary').click();
      await expect(extraDetails).toHaveAttribute('open', '');
      await expect(card).toHaveClass(/full/);

      // Radial menu and side panel must paint above #mobile-weather-card-layer
      await page.locator('#btn-features-menu').click();
      await expect(page.locator('#radial-menu-overlay')).toHaveClass(/open/);
      const radialOnTop = await page.evaluate(() => {
        const cardRect = document.querySelector('#mobile-weather-card-layer .weather-card.full').getBoundingClientRect();
        const hit = document.elementFromPoint(cardRect.left + cardRect.width / 2, cardRect.top + 40);
        return !hit?.closest('#mobile-weather-card-layer');
      });
      expect(radialOnTop, 'radial menu must paint above mobile weather card').toBe(true);
      await page.locator('#btn-radial-center').click();

      await page.locator('#btn-toggle-panel').click();
      await expect(page.locator('#side-panel')).toHaveClass(/open/);
      await page.waitForTimeout(350);
      const sideOnTop = await page.evaluate(() => {
        const btn = document.getElementById('btn-open-instructions').getBoundingClientRect();
        const hit = document.elementFromPoint(btn.left + btn.width / 2, btn.top + btn.height / 2);
        return !!hit?.closest('#btn-open-instructions');
      });
      expect(sideOnTop, 'side panel must paint above mobile weather card').toBe(true);
      await page.locator('#btn-toggle-panel').click();
      await page.waitForTimeout(350);

      // Expanded weather table: sticky collapse button clears header row 3
      await page.locator('#bp-view-toggle [data-bp-view="weather"]').click();
      await page.evaluate(() => { document.getElementById('bottom-panel').style.height = '420px'; });
      await page.waitForTimeout(150);
      const collapseClears = await page.evaluate(() => {
        const btn = document.querySelector('#weather-table-container .wt-ctrl-collapse').getBoundingClientRect();
        const lastAdj = document.querySelector('#weather-table-container .wt-th-time .wt-ctrl-adj')?.getBoundingClientRect()
          || Array.from(document.querySelectorAll('#weather-table-container .wt-ctrl-adj')).at(-1)?.getBoundingClientRect();
        if (!lastAdj) return true;
        return btn.top >= lastAdj.bottom - 2;
      });
      expect(collapseClears, 'weather table collapse button clears header adjust row').toBe(true);

      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('wide landscape (844x390)', () => {
    test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });

    test('mobile weather card layer stays visible above 768px width in landscape', async ({ page }) => {
      const consoleErrors = collectUnexpectedConsoleErrors(page);
      await mockExternalServices(page);
      await loadKmlAndClosePanel(page);

      await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'));
      await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().dispatchEvent('click');
      const card = page.locator('#mobile-weather-card-layer .weather-card.full').first();
      await expect(card).toBeVisible();
      expect(await page.locator('#mobile-weather-card-layer').evaluate((el) => getComputedStyle(el).display)).toBe('block');

      expect(consoleErrors).toEqual([]);
    });
  });
});
