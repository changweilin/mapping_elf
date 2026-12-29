import assert from 'node:assert/strict';
import { polygonAreaM2, formatArea, latLngAtMileage } from '../src/modules/measureGeometry.js';

// 1. Degenerate polygons return 0
assert.equal(polygonAreaM2(null), 0);
assert.equal(polygonAreaM2([]), 0);
assert.equal(polygonAreaM2([[25, 121], [25.01, 121.01]]), 0);

// 2. ~1 km x 1 km square near Taipei (25°N)
{
  const lat0 = 25.0;
  const dLat = 1000 / 111194.9266; // ~1 km north
  const dLng = 1000 / (111194.9266 * Math.cos((lat0 + dLat / 2) * Math.PI / 180)); // ~1 km east
  const sq = [
    [lat0, 121.5],
    [lat0, 121.5 + dLng],
    [lat0 + dLat, 121.5 + dLng],
    [lat0 + dLat, 121.5],
  ];
  const area = polygonAreaM2(sq);
  assert.ok(Math.abs(area - 1e6) / 1e6 < 0.005, `expected ~1e6 m², got ${area}`);
  // Winding order invariance (CW vs CCW)
  assert.ok(Math.abs(polygonAreaM2([...sq].reverse()) - area) < 1e-6);
}

// 3. formatArea thresholds
assert.equal(formatArea(0), '0 m²');
assert.equal(formatArea(9999.4), '9999 m²');
assert.equal(formatArea(10000), '1.00 ha');
assert.equal(formatArea(250000), '25.00 ha');
assert.equal(formatArea(1000000), '1.00 km²');
assert.equal(formatArea(3456000), '3.46 km²');

// 4. latLngAtMileage clamping and interpolation
{
  const track = [
    [25.0, 121.0],
    [25.0, 121.2],
    [25.2, 121.2],
  ];
  const dists = [0, 1000, 3000];
  assert.deepEqual(latLngAtMileage(track, dists, -10), [25.0, 121.0]);
  assert.deepEqual(latLngAtMileage(track, dists, 0), [25.0, 121.0]);
  assert.deepEqual(latLngAtMileage(track, dists, 500), [25.0, 121.1]);
  assert.deepEqual(latLngAtMileage(track, dists, 1000), [25.0, 121.2]);
  assert.deepEqual(latLngAtMileage(track, dists, 2000), [25.1, 121.2]);
  assert.deepEqual(latLngAtMileage(track, dists, 3000), [25.2, 121.2]);
  assert.deepEqual(latLngAtMileage(track, dists, 9999), [25.2, 121.2]);
}

console.log('measure-geometry.test.mjs: all assertions passed');
