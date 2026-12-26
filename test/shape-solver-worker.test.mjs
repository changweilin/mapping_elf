import assert from 'node:assert/strict';
import { createShapeSolverClient } from '../src/modules/shapeSolverClient.js';

console.log('Testing shapeSolverClient & shapeSolverCore...');

const CENTER = [25.034, 121.564];
const SQUARE_STROKE = (() => {
  const pts = [];
  const side = 100;
  const n = 25;
  for (let i = 0; i < n; i++) pts.push([(side * i) / n, 0]);
  for (let i = 0; i < n; i++) pts.push([side, (side * i) / n]);
  for (let i = 0; i < n; i++) pts.push([side - (side * i) / n, side]);
  for (let i = 0; i < n; i++) pts.push([0, side - (side * i) / n]);
  return pts;
})();

// 1. End-to-end in-process fallback pipeline
{
  const client = createShapeSolverClient();

  const loadRes = await client.call('loadGraph', {
    centerLatLon: CENTER,
    distM: 1800,
    mode: 'walk',
    useFallbackGraph: true,
  });
  assert.ok(loadRes.graphId, 'loadGraph returns a graphId');
  assert.equal(loadRes.fromCache, false, 'initial loadGraph is not from cache');
  assert.ok(loadRes.nodeCount > 0, `expected nodes in fallback graph, got ${loadRes.nodeCount}`);

  const cachedRes = await client.call('loadGraph', {
    graphId: loadRes.graphId,
    centerLatLon: CENTER,
    distM: 1800,
    mode: 'walk',
    useFallbackGraph: true,
  });
  assert.equal(cachedRes.fromCache, true, 'second loadGraph with same graphId hits cache');
  assert.equal(cachedRes.graphId, loadRes.graphId, 'cached loadGraph preserves graphId');

  const screenProgress = [];
  const screenRes = await client.call(
    'screenFixedAnchor',
    {
      graphId: loadRes.graphId,
      strokePts: SQUARE_STROKE,
      anchor: CENTER,
      targetM: 3000,
      probeAngles: [0, 45, 90],
      probePhases: [0, 0.5],
      direction: 'any',
      travelMode: 'foot',
      bounds: {
        minLat: CENTER[0] - 0.015,
        maxLat: CENTER[0] + 0.015,
        minLng: CENTER[1] - 0.015,
        maxLng: CENTER[1] + 0.015,
      },
    },
    { onProgress: (info) => screenProgress.push(info) }
  );
  assert.ok(screenProgress.length > 0, 'screenFixedAnchor emits progress events');
  assert.ok(Array.isArray(screenRes.scoredAngles) && screenRes.scoredAngles.length > 0, 'screenFixedAnchor returns scoredAngles');
  for (let i = 1; i < screenRes.scoredAngles.length; i++) {
    assert.ok(
      screenRes.scoredAngles[i - 1].score >= screenRes.scoredAngles[i].score,
      'scoredAngles are sorted descending by score'
    );
  }

  const vpRes = await client.call('findViewportAnchor', {
    graphId: loadRes.graphId,
    viewportBounds: {
      south: CENTER[0] - 0.01,
      west: CENTER[1] - 0.01,
      north: CENTER[0] + 0.01,
      east: CENTER[1] + 0.01,
    },
    viewportCenter: CENTER,
    strokePts: SQUARE_STROKE,
    targetM: 3000,
    options: { travelMode: 'foot', direction: 'any' },
  });
  assert.ok(Array.isArray(vpRes.anchor) && vpRes.anchor.length === 2, 'findViewportAnchor returns anchor');
  assert.ok(Array.isArray(vpRes.rankedCandidates), 'findViewportAnchor returns rankedCandidates');

  const solveProgress = [];
  const solveRes = await client.call(
    'solveLayered',
    {
      graphId: loadRes.graphId,
      strokePts: SQUARE_STROKE,
      anchor: CENTER,
      targetM: 3000,
      rotationDeg: screenRes.scoredAngles[0].angleDeg,
      startFraction: screenRes.scoredAngles[0].startFraction,
      travelMode: 'foot',
      direction: 'any',
    },
    { onProgress: (info) => solveProgress.push(info) }
  );
  assert.equal(solveRes.ok, true, `solveLayered succeeds (got reason=${solveRes.reason})`);
  assert.ok(solveProgress.length > 0, 'solveLayered emits progress events');
  assert.equal(solveRes.solution.solver, 'layered', 'solution solver is layered');
  assert.ok(
    solveRes.solution.similarityPct >= 80,
    `expected similarityPct >= 80, got ${solveRes.solution.similarityPct}`
  );
  assert.ok(
    solveRes.solution.keyWaypoints.length >= 4,
    `expected >= 4 waypoints, got ${solveRes.solution.keyWaypoints.length}`
  );
  const lenErr = Math.abs(solveRes.solution.actualLengthM - 3000) / 3000;
  assert.ok(lenErr <= 0.12, `expected length error <= 12%, got ${(lenErr * 100).toFixed(2)}%`);
  console.log('PASS: in-process fallback pipeline', {
    nodeCount: loadRes.nodeCount,
    scoredCount: screenRes.scoredAngles.length,
    similarityPct: solveRes.solution.similarityPct,
    actualLengthM: Math.round(solveRes.solution.actualLengthM),
  });
}

// 2. Custom workerFactory: abort terminates worker immediately & next call respawns
{
  const created = [];
  const mockWorkerFactory = () => {
    const worker = {
      id: created.length + 1,
      terminated: false,
      onmessage: null,
      onerror: null,
      messages: [],
      postMessage(msg) {
        this.messages.push(msg);
        if (msg.action === 'hang') {
          return;
        }
        queueMicrotask(() => {
          if (this.terminated) return;
          if (msg.action === 'echo') {
            this.onmessage?.({ data: { id: msg.id, type: 'progress', payload: { pct: 50 } } });
            this.onmessage?.({ data: { id: msg.id, type: 'result', payload: { ok: true, workerId: this.id, value: msg.payload } } });
          } else if (msg.action === 'fail') {
            this.onmessage?.({ data: { id: msg.id, type: 'error', error: { name: 'RangeError', message: 'boom' } } });
          }
        });
      },
      terminate() {
        this.terminated = true;
      },
    };
    created.push(worker);
    return worker;
  };

  const client = createShapeSolverClient({ workerFactory: mockWorkerFactory });
  const ac = new AbortController();
  const hungPromise = client.call('hang', { x: 1 }, { signal: ac.signal });
  assert.equal(created.length, 1, 'first call spawns first worker');
  ac.abort();
  assert.equal(created[0].terminated, true, 'abort immediately terminates worker');

  await assert.rejects(hungPromise, (err) => err?.name === 'AbortError', 'aborted call rejects with AbortError');

  const progress = [];
  const res = await client.call('echo', { hello: 'world' }, { onProgress: (p) => progress.push(p) });
  assert.equal(created.length, 2, 'next call spawns a fresh worker');
  assert.equal(res.workerId, 2, 'response comes from fresh worker');
  assert.deepEqual(res.value, { hello: 'world' });
  assert.deepEqual(progress, [{ pct: 50 }]);

  await assert.rejects(
    client.call('fail', {}),
    (err) => err?.name === 'RangeError' && err?.message === 'boom',
    'worker error preserves name and message'
  );

  client.terminate();
  assert.equal(created[1].terminated, true, 'client.terminate terminates active worker');
  console.log('PASS: workerFactory abort & respawn lifecycle');
}

console.log('All shape-solver-worker tests passed!');
