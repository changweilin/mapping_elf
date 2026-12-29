import assert from 'node:assert/strict';
import {
  formatWindyUrl,
  buildRowWindyIconHtml,
  ROW_KEY_TO_WINDY_LAYER,
  WINDY_LAYER_LABELS,
  REMAINING_WINDY_LAYERS,
} from '../src/modules/windyUrlBuilder.js';

// 1. ECMWF default query-only layer (temp, rain, radar)
{
  const url = formatWindyUrl({ lat: 25.03396, lng: 121.56447, layer: 'temp', model: 'ecmwf', zoom: 12.6 });
  assert.equal(url, 'https://www.windy.com/25.034/121.564?temp,25.034,121.564,13');
}

// 2. ECMWF wind & clouds special paths
{
  const wind = formatWindyUrl({ lat: 24.5, lng: 121.25, layer: 'wind', model: 'ecmwf', zoom: 10 });
  assert.equal(wind, 'https://www.windy.com/24.500/121.250/wind?satellite,24.500,121.250,10');

  const clouds = formatWindyUrl({ lat: 24.5, lng: 121.25, layer: 'clouds', model: 'ecmwf', zoom: 10 });
  assert.equal(clouds, 'https://www.windy.com/24.500/121.250/meteogram?clouds,24.500,121.250,10');
}

// 3. Non-ECMWF model path + layer query
{
  const gfs = formatWindyUrl({ lat: 23.47, lng: 120.957, layer: 'rain', model: 'gfs', zoom: 11 });
  assert.equal(gfs, 'https://www.windy.com/23.470/120.957/gfs?rain,23.470,120.957,11');
}

// 4. Multimodel overrides layer
{
  const mm = formatWindyUrl({ lat: 23.47, lng: 120.957, layer: 'wind', model: 'multimodel', zoom: 9 });
  assert.equal(mm, 'https://www.windy.com/multimodel/23.470/120.957?satellite,23.470,120.957,9');
}

// 5. Fixed-path layers: meteogram, airgram, airq
{
  const mgEcmwf = formatWindyUrl({ lat: 25.0, lng: 121.5, layer: 'meteogram', model: 'ecmwf', zoom: 11 });
  assert.equal(mgEcmwf, 'https://www.windy.com/25.000/121.500/meteogram?satellite,25.000,121.500,11');

  const mgGfs = formatWindyUrl({ lat: 25.0, lng: 121.5, layer: 'meteogram', model: 'gfs', zoom: 11 });
  assert.equal(mgGfs, 'https://www.windy.com/25.000/121.500/meteogram?gfs,25.000,121.500,11');

  const ag = formatWindyUrl({ lat: 25.0, lng: 121.5, layer: 'airgram', model: 'icon', zoom: 11 });
  assert.equal(ag, 'https://www.windy.com/25.000/121.500/airgram?icon,25.000,121.500,11');

  const aq = formatWindyUrl({ lat: 25.0, lng: 121.5, layer: 'airq', model: 'gfs', zoom: 11 });
  assert.equal(aq, 'https://www.windy.com/25.000/121.500/cams/airq?satellite,25.000,121.500,11');
}

// 6. Local date+hour converted to UTC timestamp suffix
{
  const localDt = new Date('2026-07-18T08:00:00');
  const expectedUtc =
    localDt.getUTCFullYear() + '-' +
    String(localDt.getUTCMonth() + 1).padStart(2, '0') + '-' +
    String(localDt.getUTCDate()).padStart(2, '0') + '-' +
    String(localDt.getUTCHours()).padStart(2, '0');

  const url = formatWindyUrl({
    lat: 25.0,
    lng: 121.5,
    date: '2026-07-18',
    hour: 8,
    layer: 'rain',
    model: 'ecmwf',
    zoom: 12,
  });
  assert.equal(url, `https://www.windy.com/25.000/121.500?rain,${expectedUtc},25.000,121.500,12`);
}

// 7. Row metadata & icon HTML
{
  assert.equal(ROW_KEY_TO_WINDY_LAYER.precipitation, 'rain');
  assert.equal(WINDY_LAYER_LABELS.clouds, '雲');
  assert.ok(REMAINING_WINDY_LAYERS.has('radar'));
  assert.ok(!REMAINING_WINDY_LAYERS.has('temp'));

  const html = buildRowWindyIconHtml('rain', 'https://www.windy.com/25.000/121.500?rain,25.000,121.500,12', 14);
  assert.ok(html.includes('data-layer="rain"'));
  assert.ok(html.includes('width="14" height="14"'));
  assert.ok(html.includes('降雨'));
}

console.log('windy-url-builder.test.mjs: all assertions passed');
