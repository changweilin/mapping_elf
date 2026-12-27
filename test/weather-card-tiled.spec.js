import { expect, test } from '@playwright/test';
import { flatElevation, mapTiles, reverseGeocode } from './helpers/apiMocks.mjs';

const loadedCells = (weather, temp) => ({
  _weatherLoaded: true,
  _weatherLoadState: 'loaded',
  weather,
  _icon: weather.split(' ')[0],
  temp,
  apparentTemp: temp,
  humidity: '65%',
  dewPoint: '14 °C',
  precipitation: '0 mm',
  precipProb: '10%',
  windSpeed: '10 km/h',
  windGust: '16 km/h',
  uvIndex: '4',
  visibility: '10 km',
  cloudCover: '25%',
});

function buildImportedTrackSession(count = 5) {
  const coords = [];
  const elevations = [];
  const waypoints = [];
  const waypointMeta = [];
  const weatherCells = {};

  for (let i = 0; i < count; i++) {
    const lat = 24.0 + i * 0.15;
    const lng = 121.0 + i * 0.15;
    const id = `tiled-wp-${i}`;
    coords.push([lat, lng]);
    elevations.push(100 + i * 20);
    waypoints.push([lat, lng]);
    waypointMeta.push({ waypointId: id, label: `Point ${i + 1}`, cumDistM: i * 15000 });
    weatherCells[`wp:${id}`] = loadedCells(i % 2 === 0 ? '☀️ Sunny' : '☁️ Cloudy', `${20 + i} °C`);
  }

  return {
    importedTrackSession: { coords, elevations, waypoints, waypointMeta, intermediates: [] },
    weatherCells,
  };
}

async function openTiledTestApp(page, { count = 5, collectiveMarked = false } = {}) {
  const { importedTrackSession, weatherCells } = buildImportedTrackSession(count);
  await page.addInitScript(({ importedTrackSession, weatherCells, collectiveMarked }) => {
    localStorage.clear();
    localStorage.setItem('mappingElf_routeMode', 'walking');
    localStorage.setItem('mappingElf_roundTrip', '0');
    localStorage.setItem('mappingElf_oLoop', '0');
    localStorage.setItem('mappingElf_speedMode', '0');
    localStorage.setItem('mappingElf_segmentKm', '0');
    localStorage.setItem('mappingElf_language', 'zh-TW');
    localStorage.setItem('mappingElf_collectiveMarked', collectiveMarked ? '1' : '0');
    localStorage.setItem('mappingElf_collectiveIntermediate', '0');
    localStorage.setItem('mappingElf_collectiveAll', '0');
    localStorage.setItem('mappingElf_showImIcon', '0');
    localStorage.setItem('mappingElf_importedTrack', JSON.stringify(importedTrackSession));
    localStorage.setItem('mappingElf_weatherCells', JSON.stringify(weatherCells));
  }, { importedTrackSession, weatherCells, collectiveMarked });

  await mapTiles(page);
  await reverseGeocode(page);
  await flatElevation(page);
  await page.route('**/route/v1/**', (route) => {
    const coordPart = new URL(route.request().url()).pathname.split('/').pop();
    const coords = coordPart.split(';').map((c) => c.split(',').map(Number));
    route.fulfill({ json: { code: 'Ok', routes: [{ distance: 60000, duration: 36000, geometry: { type: 'LineString', coordinates: coords } }] } });
  });
  await page.route(/v1\/(forecast|archive)/, (route) => {
    const hours = Array.from({ length: 24 }, (_, h) => `2026-05-12T${String(h).padStart(2, '0')}:00`);
    const hourly = (v) => Array.from({ length: 24 }, () => v);
    route.fulfill({
      json: {
        elevation: 100,
        daily: {
          time: ['2026-05-12'],
          temperature_2m_max: [24], temperature_2m_min: [18],
          precipitation_sum: [0], weathercode: [1],
          windspeed_10m_max: [12], windgusts_10m_max: [18],
          sunrise: ['2026-05-12T05:10'], sunset: ['2026-05-12T18:30'],
          sunshine_duration: [18000], precipitation_probability_max: [10],
          uv_index_max: [7], shortwave_radiation_sum: [19],
        },
        hourly: {
          time: hours, temperature_2m: hourly(21), apparent_temperature: hourly(20),
          relative_humidity_2m: hourly(65), dewpoint_2m: hourly(14),
          precipitation: hourly(0), precipitation_probability: hourly(10),
          weathercode: hourly(1), windspeed_10m: hourly(10), windgusts_10m: hourly(16),
          uv_index: hourly(4), visibility: hourly(10000), cloudcover: hourly(25),
        },
      },
    });
  });

  await page.goto('/');
  await expect(page.locator('#map')).toBeVisible();
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });
  await expect(page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded')).toHaveCount(count);
  await page.waitForFunction(() => !document.body.classList.contains('weather-card-busy'));
}

async function openFirstFullCard(page) {
  await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().dispatchEvent('click');
  await page.locator('.weather-card.full').first().waitFor({ state: 'visible' });
  return page.locator('.weather-card.full').first();
}

test.describe('tiled weather cards layout', () => {
  test.describe('desktop (1440x900)', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('renders neat 2D grid, cycles highlight without closing, and exits cleanly', async ({ page }) => {
      await openTiledTestApp(page, { count: 5 });
      const firstCard = await openFirstFullCard(page);
      const tileBtn = firstCard.locator('.q-tile');
      await expect(tileBtn).toBeVisible();
      await expect(tileBtn).toHaveAttribute('aria-pressed', 'false');

      await tileBtn.click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      const cards = layer.locator('.weather-card.full');
      await expect(cards).toHaveCount(5);

      const layout = await layer.evaluate(async (el) => {
        const track = el.querySelector('.wc-tiled-track');
        await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
        const ts = getComputedStyle(track);
        const rects = Array.from(el.querySelectorAll('.wc-tiled-item')).map((c) => {
          const r = c.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
        let overlaps = false;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
              overlaps = true;
            }
          }
        }
        const distinctTops = new Set(rects.map((r) => Math.round(r.top / 10)));
        const distinctLefts = new Set(rects.map((r) => Math.round(r.left / 10)));
        return {
          display: ts.display,
          overlaps,
          rowCount: distinctTops.size,
          colCount: distinctLefts.size,
        };
      });

      expect(layout.display).toBe('grid');
      expect(layout.overlaps).toBe(false);
      expect(layout.rowCount).toBeGreaterThanOrEqual(2);
      expect(layout.colCount).toBeGreaterThanOrEqual(2);

      // Next/Prev cycle highlight without closing cards.
      const colIds = await layer.locator('.wc-tiled-item').evaluateAll((els) => els.map((el) => el.dataset.colIdx));
      const activeCard = layer.locator('.weather-card.is-highlighted');
      await expect(activeCard).toHaveAttribute('data-col-idx', colIds[0]);
      await activeCard.locator('.q-next').click();
      await expect(layer.locator('.weather-card.full')).toHaveCount(5);
      await expect(layer.locator('.weather-card.is-highlighted')).toHaveAttribute('data-col-idx', colIds[1]);
      await layer.locator('.weather-card.is-highlighted .q-prev').click();
      await expect(layer.locator('.weather-card.is-highlighted')).toHaveAttribute('data-col-idx', colIds[0]);

      // Clicking toggle again exits tiled mode back to inline map card and cleans up auto-opened cards.
      await layer.locator('.weather-card.is-highlighted .q-tile').click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(1);
    });

    test('ArrowUp cycles compact -> full -> tiled -> compact and closes auto-opened cards', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-toggle').click();
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);

      await page.keyboard.press('ArrowUp');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(1);

      await page.keyboard.press('ArrowUp');
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      await page.keyboard.press('ArrowUp');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });

    test('side panel collective toggle cycles full -> tiled -> compact -> full', async ({ page }) => {
      await openTiledTestApp(page, { count: 3, collectiveMarked: true });
      await openFirstFullCard(page);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(3);

      const btnToggle = page.locator('#btn-collective-toggle-grid');
      if (!(await btnToggle.isVisible())) {
        await page.locator('#btn-toggle-panel, #btn-open-panel, .panel-toggle-btn').first().click();
      }
      await btnToggle.evaluate((el) => {
        const details = el.closest('section.collapsible');
        const header = details?.querySelector('.collapsible-header');
        if (header?.classList.contains('collapsed')) header.click();
      });
      await expect(btnToggle).toBeVisible();

      await btnToggle.click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toBeVisible();
      await expect(page.locator('#weather-card-tiled-layer .weather-card.full')).toHaveCount(3);

      await btnToggle.click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(3);

      await btnToggle.click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.wp-weather-card-slot .weather-card.full')).toHaveCount(3);
    });

    test('remembers tiled mode across close and reopen via map badge', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();

      // Close cards via ArrowDown while tiled mode is active.
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card')).toHaveCount(0);

      // Reopen via map badge -> should restore tiled mode directly.
      await page.locator('.custom-waypoint-icon .wp-weather-badge.is-loaded').first().dispatchEvent('click');
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toBeVisible();
      await expect(page.locator('#weather-card-tiled-layer .weather-card.full')).toHaveCount(4);
    });

    test('selecting a tiled card centers the map and clicking outer blank area collapses to compact', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();

      const measureMarkerCenter = (selector) => page.evaluate((sel) => {
        const mapRect = document.getElementById('map').getBoundingClientRect();
        const sidePanel = document.getElementById('side-panel');
        const panelOpen = sidePanel?.classList.contains('open');
        const panelRect = panelOpen ? sidePanel.getBoundingClientRect() : null;
        const panelOverlap = panelRect ? Math.max(0, mapRect.right - panelRect.left) : 0;
        const bp = document.getElementById('bottom-panel')?.getBoundingClientRect();
        const bottomOverlap = bp ? Math.max(0, mapRect.bottom - bp.top) : 0;
        const safeCx = mapRect.left + (mapRect.width - panelOverlap) / 2;
        const safeCy = mapRect.top + (mapRect.height - bottomOverlap) / 2;
        const marker = document.querySelector(sel);
        if (!marker) return null;
        const r = marker.getBoundingClientRect();
        return {
          mx: r.left + r.width / 2,
          my: r.top + r.height / 2,
          dx: Math.abs((r.left + r.width / 2) - safeCx),
          dy: Math.abs((r.top + r.height / 2) - safeCy),
        };
      }, selector);

      await page.waitForTimeout(450);
      const targetMarkerBefore = await page.evaluate(() => {
        const all = Array.from(document.querySelectorAll('.custom-waypoint-icon'));
        const last = all[all.length - 1];
        if (!last) return null;
        const r = last.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      expect(targetMarkerBefore).not.toBeNull();

      // Select the last tiled card -> map pans to center that waypoint.
      await layer.locator('.weather-card.full').last().locator('.wc-title').click();
      await page.waitForTimeout(450);
      const after = await measureMarkerCenter('.custom-waypoint-icon.is-selected');
      expect(after).not.toBeNull();
      expect(Math.hypot(after.mx - targetMarkerBefore.x, after.my - targetMarkerBefore.y)).toBeGreaterThan(20);
      expect(after.dx).toBeLessThan(60);
      expect(after.dy).toBeLessThan(60);

      // Click outer blank area inside .wc-tiled-track below the cards -> collapses to compact.
      const clickPoint = await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        const tr = track.getBoundingClientRect();
        const cards = Array.from(el.querySelectorAll('.weather-card')).map((c) => c.getBoundingClientRect());
        const maxBottom = Math.max(...cards.map((r) => r.bottom));
        if (tr.bottom - maxBottom > 24) {
          return { x: tr.left + tr.width / 2, y: maxBottom + 14 };
        }
        return { x: tr.left + 6, y: tr.top + 6 };
      });
      await page.mouse.click(clickPoint.x, clickPoint.y);
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('.weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });
  });

  test.describe('tablet portrait (768x1024)', () => {
    test.use({ viewport: { width: 768, height: 1024 } });

    test('renders 2D grid with 2 side-by-side columns without overlap', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      const layout = await layer.evaluate(async (el) => {
        const track = el.querySelector('.wc-tiled-track');
        await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
        const ts = getComputedStyle(track);
        const rects = Array.from(el.querySelectorAll('.wc-tiled-item')).map((c) => {
          const r = c.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
        let overlaps = false;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
              overlaps = true;
            }
          }
        }
        return {
          display: ts.display,
          overlaps,
          colCount: new Set(rects.map((r) => Math.round(r.left / 10))).size,
          rowCount: new Set(rects.map((r) => Math.round(r.top / 10))).size,
        };
      });

      expect(layout.display).toBe('grid');
      expect(layout.overlaps).toBe(false);
      expect(layout.colCount).toBe(2);
      expect(layout.rowCount).toBe(2);
    });
  });

  test.describe('mobile portrait (390x844)', () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

    test('renders horizontal single-card scroll-snap carousel and syncs pager on swipe', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      const carousel = await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        const item = el.querySelector('.wc-tiled-item');
        const card = item?.querySelector('.weather-card');
        const ts = getComputedStyle(track);
        return {
          display: ts.display,
          scrollSnapType: ts.scrollSnapType,
          itemWidth: item?.getBoundingClientRect().width || 0,
          viewportWidth: window.innerWidth,
          touchAction: card ? getComputedStyle(card).touchAction : '',
          pagerText: el.querySelector('.wc-tiled-count')?.textContent?.trim() || '',
        };
      });

      expect(carousel.display).toBe('flex');
      expect(carousel.scrollSnapType).toContain('mandatory');
      expect(Math.abs(carousel.itemWidth - carousel.viewportWidth)).toBeLessThanOrEqual(2);
      expect(carousel.touchAction).not.toBe('none');
      expect(carousel.pagerText).toBe('1 / 4');

      // Scroll horizontally by 1 viewport width to advance to card 2.
      const colIds = await layer.locator('.wc-tiled-item').evaluateAll((els) => els.map((el) => el.dataset.colIdx));
      await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        track.scrollTo({ left: track.clientWidth, behavior: 'auto' });
      });
      await expect(layer.locator('.wc-tiled-count')).toHaveText('2 / 4', { timeout: 5000 });
      await expect(layer.locator('.weather-card.is-highlighted')).toHaveAttribute('data-col-idx', colIds[1]);

      // Exit tiled mode back to single card inside #mobile-weather-card-layer.
      await layer.locator('.weather-card.is-highlighted .q-tile').click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('#mobile-weather-card-layer .weather-card.full')).toHaveCount(1);
    });

    test('tiled .q-toggle collapses to focused compact card only', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      await layer.locator('.weather-card.is-highlighted .q-toggle').click();
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('#mobile-weather-card-layer .weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });

    test('swiping centers map and tapping outer blank area collapses to compact', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();
      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await page.waitForTimeout(450);

      const measureSelectedCenter = () => page.evaluate(() => {
        const mapRect = document.getElementById('map').getBoundingClientRect();
        const bp = document.getElementById('bottom-panel')?.getBoundingClientRect();
        const bottomOverlap = bp ? Math.max(0, mapRect.bottom - bp.top) : 0;
        const safeCx = mapRect.left + mapRect.width / 2;
        const safeCy = mapRect.top + (mapRect.height - bottomOverlap) / 2;
        const marker = document.querySelector('.custom-waypoint-icon.is-selected');
        if (!marker) return null;
        const r = marker.getBoundingClientRect();
        return {
          mx: r.left + r.width / 2,
          my: r.top + r.height / 2,
          dx: Math.abs((r.left + r.width / 2) - safeCx),
          dy: Math.abs((r.top + r.height / 2) - safeCy),
        };
      });

      const targetBefore = await page.evaluate(() => {
        const all = Array.from(document.querySelectorAll('.custom-waypoint-icon'));
        const second = all[1];
        if (!second) return null;
        const r = second.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      expect(targetBefore).not.toBeNull();

      // Swipe/scroll horizontally to card 2 -> syncs pager and pans map.
      await layer.evaluate((el) => {
        const track = el.querySelector('.wc-tiled-track');
        track.scrollTo({ left: track.clientWidth, behavior: 'auto' });
      });
      await expect(layer.locator('.wc-tiled-count')).toHaveText('2 / 4', { timeout: 5000 });
      await page.waitForTimeout(450);

      const after = await measureSelectedCenter();
      expect(after).not.toBeNull();
      expect(Math.hypot(after.mx - targetBefore.x, after.my - targetBefore.y)).toBeGreaterThan(20);
      expect(after.dx).toBeLessThan(60);
      expect(after.dy).toBeLessThan(60);

      // Tap outer blank area below the pager -> collapses tiled mode into 1 compact card.
      const tapPoint = await layer.evaluate((el) => {
        const lr = el.getBoundingClientRect();
        const pager = el.querySelector('.wc-tiled-pager')?.getBoundingClientRect();
        const card = el.querySelector('.weather-card.is-highlighted')?.getBoundingClientRect();
        const minY = Math.max(pager?.bottom || 0, card?.bottom || 0);
        return { x: lr.left + lr.width / 2, y: Math.min(lr.bottom - 16, minY + 40) };
      });
      await page.mouse.click(tapPoint.x, tapPoint.y);
      await expect(page.locator('#weather-card-tiled-layer.is-open')).toHaveCount(0);
      await expect(page.locator('#mobile-weather-card-layer .weather-card.full')).toHaveCount(0);
      await expect(page.locator('.weather-card.compact')).toHaveCount(1);
    });
  });

  test.describe('mobile landscape (844x390)', () => {
    test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });

    test('uses horizontal single-card flex layout instead of 2D grid', async ({ page }) => {
      await openTiledTestApp(page, { count: 4 });
      const firstCard = await openFirstFullCard(page);
      await firstCard.locator('.q-tile').click();

      const layer = page.locator('#weather-card-tiled-layer.is-open');
      await expect(layer).toBeVisible();
      await expect(layer.locator('.weather-card.full')).toHaveCount(4);

      const layout = await layer.evaluate(async (el) => {
        const track = el.querySelector('.wc-tiled-track');
        await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
        const ts = getComputedStyle(track);
        const item = el.querySelector('.wc-tiled-item');
        return {
          display: ts.display,
          scrollSnapType: ts.scrollSnapType,
          itemWidth: item?.getBoundingClientRect().width || 0,
          viewportWidth: window.innerWidth,
        };
      });

      expect(layout.display).toBe('flex');
      expect(layout.scrollSnapType).toContain('mandatory');
      expect(Math.abs(layout.itemWidth - layout.viewportWidth)).toBeLessThanOrEqual(2);
    });
  });
});
