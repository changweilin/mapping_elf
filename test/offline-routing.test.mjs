import assert from 'node:assert/strict';
import { RouteEngine } from '../src/modules/routeEngine.js';

// In-memory Cache API stub for offlineMapSourceIndex
const memStore = new Map();
globalThis.caches = {
  async open(name) {
    if (!memStore.has(name)) memStore.set(name, new Map());
    const bucket = memStore.get(name);
    return {
      async match(key) {
        const value = bucket.get(key);
        return value ? new Response(value, { headers: { 'Content-Type': 'application/json' } }) : undefined;
      },
      async put(key, response) {
        bucket.set(key, await response.text());
      },
      async delete(key) {
        return bucket.delete(key);
      },
    };
  },
  async delete(name) {
    return memStore.delete(name);
  },
};

const {
  addOfflineRoutingSegment,
  normalizeOfflineMapSourceIndex,
  normalizeRoutingSegment,
  readOfflineMapSourceIndex,
  removeOfflineRoutingSegment,
} = await import('../src/modules/offlineMapSourceIndex.js');

function makeBrouterGeoJson(coordsLngLatElev, messages = null) {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {
        'track-length': '1200',
        'total-time': '900',
        ...(messages ? { messages } : {}),
      },
      geometry: {
        type: 'LineString',
        coordinates: coordsLngLatElev,
      },
    }],
  });
}

const originalFetch = globalThis.fetch;

try {
  // 1. Offline mode routes directly through native offline BRouter, swaps coords,
  // anchors endpoints (INC-133), preserves inline elevations (zero fetch calls),
  // and parses speedSegments.
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('Network should not be called while offline with inline elevation');
  };

  const wpStart = [25.0330, 121.5654];
  const wpEnd = [25.0478, 121.5170];
  const engine = new RouteEngine();
  engine.setMode('hiking');
  let capturedCall = null;
  engine.setOfflineRouter({
    isOnline: () => false,
    async calculateRoute(payload) {
      capturedCall = payload;
      return {
        found: true,
        geojson: makeBrouterGeoJson(
          [
            [121.5660, 25.0335, 10],
            [121.5400, 25.0400, 120],
            [121.5165, 25.0472, 60],
          ],
          [
            ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags', 'Time', 'Energy'],
            ['121540000', '25040000', '120', '600', '1000', '0', '0', '0', '0', 'highway=path maxspeed=50', '', '450', '0'],
            ['121516500', '25047200', '60', '600', '1000', '0', '0', '0', '0', 'highway=track', '', '900', '0'],
          ]
        ),
      };
    },
    async cancelRoute() { return { cancelled: true }; },
  });
  engine.setOfflineRoutingAvailable(true);

  const offlineRes = await engine.getAlternativeRoutes([wpStart, wpEnd]);
  assert.equal(fetchCalls, 0, 'Offline route with inline elevation must not hit network');
  assert.equal(capturedCall.profile, 'hiking-mountain');
  assert.equal(offlineRes.length, 1);
  assert.deepEqual(offlineRes[0].coords[0], wpStart, 'Start endpoint must be anchored (INC-133)');
  assert.deepEqual(offlineRes[0].coords[offlineRes[0].coords.length - 1], wpEnd, 'End endpoint must be anchored (INC-133)');
  assert.deepEqual(offlineRes[0].coords[1], [25.0400, 121.5400], 'BRouter [lng,lat] must swap to [lat,lng] (INC-101)');
  assert.equal(offlineRes[0].ascent, 110);
  assert.equal(offlineRes[0].descent, 60);
  assert.ok(Array.isArray(offlineRes[0].speedSegments) && offlineRes[0].speedSegments.length === 2);
  assert.equal(offlineRes[0].speedSegments[0].maxspeed, 50);

  // 2. Online success uses online fetch and does not call offline router
  let offlineCalled = false;
  globalThis.fetch = async (url) => {
    fetchCalls += 1;
    if (String(url).includes('brouter.de')) {
      return new Response(makeBrouterGeoJson([
        [121.5654, 25.0330, 10],
        [121.5170, 25.0478, 20],
      ]), { status: 200 });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };
  engine.setOfflineRouter({
    isOnline: () => true,
    async calculateRoute() {
      offlineCalled = true;
      return { found: false };
    },
    async cancelRoute() {},
  });
  const onlineRes = await engine.getAlternativeRoutes([wpStart, wpEnd]);
  assert.equal(offlineCalled, false, 'Online success must not call offline router');
  assert.equal(onlineRes.length, 1);

  // 3. Online failure falls back to offline BRouter for both hiking (BRouter) and cycling (OSRM)
  for (const [mode, expectedProfile] of [['hiking', 'hiking-mountain'], ['walking', 'shortest'], ['cycling', 'trekking']]) {
    let seenProfile = null;
    globalThis.fetch = async () => { throw new Error('network down'); };
    engine.setMode(mode);
    engine.setOfflineRouter({
      isOnline: () => true,
      async calculateRoute(payload) {
        seenProfile = payload.profile;
        return {
          found: true,
          geojson: makeBrouterGeoJson([
            [121.5654, 25.0330, 10],
            [121.5170, 25.0478, 30],
          ]),
        };
      },
      async cancelRoute() {},
    });
    const fallbackRes = await engine.getAlternativeRoutes([wpStart, wpEnd]);
    assert.equal(seenProfile, expectedProfile, `Mode ${mode} should fall back to ${expectedProfile}`);
    assert.equal(fallbackRes.length, 1);
    assert.equal(fallbackRes[0].ascent, 20);
  }

  // 4. Combined offline failure falls back to per-leg offline routing (straight-lining only the failed leg)
  const wpMid = [25.0400, 121.5400];
  let legAttempts = 0;
  engine.setMode('hiking');
  engine.setOfflineRouter({
    isOnline: () => false,
    async calculateRoute({ waypoints }) {
      legAttempts += 1;
      if (waypoints.length === 3) {
        return { found: false, reason: 'routing-error', error: 'snap failed' };
      }
      if (legAttempts === 2) {
        return {
          found: true,
          geojson: makeBrouterGeoJson([
            [wpStart[1], wpStart[0], 10],
            [121.5500, 25.0365, 50],
            [wpMid[1], wpMid[0], 30],
          ]),
        };
      }
      return { found: false, reason: 'no-route' };
    },
    async cancelRoute() {},
  });
  const perLegRes = await engine.getAlternativeRoutes([wpStart, wpMid, wpEnd]);
  assert.equal(perLegRes.length, 1);
  assert.equal(perLegRes[0].coords.length, 4, 'First leg routed (3 pts) + failed second leg straight-lined (+1 pt)');
  assert.deepEqual(perLegRes[0].coords[1], [25.0365, 121.5500]);
  assert.deepEqual(perLegRes[0].coords[3], wpEnd);

  // 5. Abort signal calls cancelRoute({ requestId }) and throws AbortError
  const controller = new AbortController();
  let cancelledId = null;
  let startedId = null;
  engine.setOfflineRouter({
    isOnline: () => false,
    calculateRoute({ requestId }) {
      startedId = requestId;
      return new Promise((resolve) => {
        setTimeout(() => resolve({ found: false, cancelled: true }), 10);
      });
    },
    cancelRoute({ requestId }) {
      cancelledId = requestId;
      return Promise.resolve({ cancelled: true });
    },
  });
  const pending = engine.getAlternativeRoutes([wpStart, wpEnd], { signal: controller.signal });
  controller.abort();
  await assert.rejects(() => pending, (err) => err?.name === 'AbortError');
  assert.ok(startedId && cancelledId === startedId, 'Abort signal must cancel active offline route requestId');

  // 6. offlineMapSourceIndex routingSegments normalization & CRUD
  const legacy = normalizeOfflineMapSourceIndex({ version: 1, sources: {} });
  assert.deepEqual(legacy.routingSegments, {});

  assert.equal(normalizeRoutingSegment({ filename: 'E121_N20.rd5' }), null);
  assert.equal(normalizeRoutingSegment({ filename: 'e005_s05.rd5' })?.tileName, 'E5_S5');

  const seg1 = await addOfflineRoutingSegment({
    filename: 'E120_N20.rd5',
    sizeBytes: 12345,
    storedPath: '/app/offline_routing_segments/E120_N20.rd5',
    relativePath: 'offline_routing_segments/E120_N20.rd5',
  });
  assert.equal(seg1?.id, 'E120_N20');

  const seg1Updated = await addOfflineRoutingSegment({
    filename: 'e120_n20.rd5',
    sizeBytes: 54321,
    storedPath: '/app/offline_routing_segments/E120_N20.rd5',
    relativePath: 'offline_routing_segments/E120_N20.rd5',
  });
  assert.equal(seg1Updated?.id, 'E120_N20');
  const idxAfterUpsert = await readOfflineMapSourceIndex();
  assert.equal(Object.keys(idxAfterUpsert.routingSegments).length, 1, 'Re-importing same tile must upsert in place');
  assert.equal(idxAfterUpsert.routingSegments.E120_N20.sizeBytes, 54321);

  await removeOfflineRoutingSegment('E120_N20');
  const idxAfterDelete = await readOfflineMapSourceIndex();
  assert.deepEqual(idxAfterDelete.routingSegments, {});

  console.log('offline-routing check ok');
} finally {
  globalThis.fetch = originalFetch;
}
