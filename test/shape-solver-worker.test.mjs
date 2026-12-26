import assert from 'node:assert/strict';
import { createShapeSolverClient } from '../src/modules/shapeSolverClient.js';
import { routeOverlapRatio } from '../src/modules/shapeGeometry.js';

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

  const carGraphRes = await client.call('loadGraph', {
    graphId: loadRes.graphId,
    centerLatLon: CENTER,
    distM: 1800,
    mode: 'car',
    useFallbackGraph: true,
  });
  assert.equal(carGraphRes.fromCache, false, 'loadGraph with mismatched travel mode must not reuse cached graph');
  assert.equal(carGraphRes.travelMode, 'car', 'loadGraph returns graph matching requested travel mode');

  const vpProgress = [];
  const vpRes = await client.call(
    'findViewportAnchor',
    {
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
    },
    { onProgress: (info) => vpProgress.push(info) }
  );
  assert.ok(Array.isArray(vpRes.anchor) && vpRes.anchor.length === 2, 'findViewportAnchor returns anchor');
  assert.ok(Array.isArray(vpRes.rankedCandidates), 'findViewportAnchor returns rankedCandidates');
  assert.ok(
    vpProgress.some((info) => info?.stage === 'findViewportAnchor'),
    'findViewportAnchor emits findViewportAnchor progress events'
  );

  const vpAbort = new AbortController();
  vpAbort.abort();
  await assert.rejects(
    client.call(
      'findViewportAnchor',
      {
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
      },
      { signal: vpAbort.signal }
    ),
    (err) => err?.name === 'AbortError',
    'aborted findViewportAnchor rejects with AbortError'
  );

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

  const refinedRes = await client.call('solveLayered', {
    graphId: loadRes.graphId,
    strokePts: SQUARE_STROKE,
    anchor: CENTER,
    targetM: 3000,
    rotationDeg: screenRes.scoredAngles[0].angleDeg,
    startFraction: screenRes.scoredAngles[0].startFraction,
    travelMode: 'foot',
    direction: 'any',
    bucketTargetM: 52,
    startNodeCandidates: 8,
  });
  assert.equal(refinedRes.ok, true, `refined solveLayered succeeds (got reason=${refinedRes.reason})`);
  assert.ok(
    refinedRes.solution.bucketCount >= solveRes.solution.bucketCount,
    `expected refined bucketCount (${refinedRes.solution.bucketCount}) >= default (${solveRes.solution.bucketCount})`
  );

  console.log('PASS: in-process fallback pipeline', {
    nodeCount: loadRes.nodeCount,
    scoredCount: screenRes.scoredAngles.length,
    similarityPct: solveRes.solution.similarityPct,
    actualLengthM: Math.round(solveRes.solution.actualLengthM),
    defaultBuckets: solveRes.solution.bucketCount,
    refinedBuckets: refinedRes.solution.bucketCount,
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

// 3. onmessageerror terminates worker, rejects pending call, and next call respawns
{
  const created = [];
  const mockWorkerFactory = () => {
    const worker = {
      id: created.length + 1,
      terminated: false,
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg) {
        if (msg.action === 'bad-clone') {
          queueMicrotask(() => {
            if (!this.terminated) this.onmessageerror?.({});
          });
          return;
        }
        queueMicrotask(() => {
          if (this.terminated) return;
          this.onmessage?.({ data: { id: msg.id, type: 'result', payload: { workerId: this.id } } });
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
  await assert.rejects(
    client.call('bad-clone', {}),
    /message error/i,
    'onmessageerror rejects pending promise'
  );
  assert.equal(created[0].terminated, true, 'onmessageerror terminates faulty worker');

  const recovered = await client.call('ok', {});
  assert.equal(created.length, 2, 'next call after onmessageerror respawns worker');
  assert.equal(recovered.workerId, 2, 'recovered call runs on fresh worker');
  client.terminate();
  console.log('PASS: workerFactory onmessageerror recovery');
}

// 4. routeOverlapRatio boundary checks
{
  assert.equal(routeOverlapRatio([]), 0, 'empty route has 0 overlap');
  assert.equal(routeOverlapRatio([[25.0, 121.5]]), 0, 'single-point route has 0 overlap');
  assert.equal(
    routeOverlapRatio([[25.0, 121.5], [25.001, 121.5], [25.001, 121.501]]),
    0,
    'simple path has 0 overlap'
  );
  assert.equal(
    routeOverlapRatio([[25.0, 121.5], [25.001, 121.5], [25.0, 121.5]]),
    0.5,
    'out-and-back route has 0.5 overlap'
  );
  console.log('PASS: routeOverlapRatio boundary checks');
}

console.log('All shape-solver-worker tests passed!');
