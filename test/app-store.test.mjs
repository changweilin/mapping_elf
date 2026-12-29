import assert from 'node:assert/strict';
import { createAppStore } from '../src/app/appStore.js';
import { createUndoHistory } from '../src/app/undoHistory.js';
import { KDTree2D } from '../src/modules/gpsArtOptimizer.js';

// 1. appStore: patch, subscribe, wildcard, bumpVersion, reset
{
  const store = createAppStore({ ui: { language: 'en' } });
  assert.equal(store.getSlice('ui').language, 'en');
  assert.equal(store.getSlice('ui').theme, 'dark');

  const routeEvents = [];
  const allEvents = [];
  const unsubRoute = store.subscribe('route', (next, prev) => routeEvents.push({ next, prev }));
  const unsubAll = store.subscribe('*', (slice) => allEvents.push(slice));

  store.patch('route', { mode: 'driving', distanceMeters: 4200 }, { bumpVersion: 'route' });
  assert.equal(store.getSlice('route').mode, 'driving');
  assert.equal(store.getVersion('route'), 1);
  assert.equal(routeEvents.length, 1);
  assert.equal(routeEvents[0].prev.mode, 'walking');
  assert.deepEqual(allEvents, ['versions', 'route']);

  unsubRoute();
  store.patch('route', { roundTrip: true });
  assert.equal(routeEvents.length, 1);

  assert.throws(() => store.patch('nonexistent', {}), /Unknown appStore slice/);

  // New P3 slices exist with sensible defaults
  assert.equal(store.getSlice('pace').unit, 'kmh');
  assert.equal(store.getSlice('pace').calibrationFactor, 1);
  assert.equal(store.getSlice('favorites').max, 10);
  assert.equal(store.getSlice('elevationMarkers').showWpIcon, true);

  store.patch('pace', { unit: 'minkm', calibrationEnabled: true, calibrationFactor: 1.15 });
  assert.equal(store.getSlice('pace').unit, 'minkm');
  assert.equal(store.getSlice('pace').calibrationEnabled, true);

  store.patch('favorites', { count: 2, currentSavedId: 'fav-1' });
  assert.equal(store.getSlice('favorites').count, 2);
  assert.equal(store.getSlice('favorites').currentSavedId, 'fav-1');

  store.patch('elevationMarkers', { count: 7, showImIcon: false });
  assert.equal(store.getSlice('elevationMarkers').count, 7);
  assert.equal(store.getSlice('elevationMarkers').showImIcon, false);

  store.reset();
  assert.equal(store.getSlice('route').mode, 'walking');
  assert.equal(store.getVersion('route'), 0);
  assert.equal(store.getSlice('pace').unit, 'kmh');
  assert.equal(store.getSlice('favorites').count, 0);
  assert.equal(store.getSlice('elevationMarkers').count, 0);
  unsubAll();
}

// 2. Flat TypedArray KDTree2D: empty, single, collinear duplicates, query & queryK
{
  const empty = new KDTree2D([]);
  assert.equal(empty.query({ x: 0, y: 0 }), null);
  assert.deepEqual(empty.queryK({ x: 0, y: 0 }, 3), []);

  const single = new KDTree2D([{ id: 'only', x: 3, y: 4 }]);
  const sHit = single.query([0, 0]);
  assert.equal(sHit.node.id, 'only');
  assert.ok(Math.abs(sHit.distance - 5) < 1e-9);
  assert.equal(single.queryK([0, 0], 0).length, 0);
  assert.equal(single.queryK([0, 0], 5).length, 1);

  // Collinear + duplicate coordinates (verifies 3-way quickSelect never degrades)
  const pts = [];
  for (let i = 0; i < 60; i++) {
    pts.push({ id: `p${i}`, x: (i % 5) * 10, y: Math.floor(i / 5) * 10, odd: i % 2 === 1 });
  }
  const tree = new KDTree2D(pts);
  const target = { x: 21, y: 39 };

  // Brute-force oracle comparison
  const sorted = pts
    .map((node) => {
      const distSq = (node.x - target.x) ** 2 + (node.y - target.y) ** 2;
      return { node, distSq, distance: Math.sqrt(distSq) };
    })
    .sort((a, b) => a.distSq - b.distSq);

  const nn = tree.query(target);
  assert.ok(Math.abs(nn.distance - sorted[0].distance) < 1e-9);

  const top5 = tree.queryK(target, 5);
  assert.equal(top5.length, 5);
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(top5[i].distSq - sorted[i].distSq) < 1e-9);
    assert.ok(Math.abs(top5[i].distance - sorted[i].distance) < 1e-9);
  }

  // Filtered query & queryK
  const oddSorted = sorted.filter((r) => r.node.odd);
  const nnOdd = tree.query(target, (p) => p.odd);
  assert.equal(nnOdd.node.odd, true);
  assert.ok(Math.abs(nnOdd.distance - oddSorted[0].distance) < 1e-9);

  const top4Odd = tree.queryK(target, 4, (p) => p.odd);
  assert.equal(top4Odd.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.equal(top4Odd[i].node.odd, true);
    assert.ok(Math.abs(top4Odd[i].distSq - oddSorted[i].distSq) < 1e-9);
  }
}

// 3. Bounded Undo/Redo History Stack
{
  const h = createUndoHistory({ maxEntries: 3 });
  assert.equal(h.canUndo(), false);
  assert.equal(h.canRedo(), false);
  assert.equal(h.undo(), null);

  assert.equal(h.push({ wps: [1] }), true);
  assert.equal(h.push({ wps: [1] }), false); // duplicate suppressed
  assert.equal(h.push({ wps: [1, 2] }), true);
  assert.equal(h.push({ wps: [1, 2, 3] }), true);
  assert.equal(h.push({ wps: [1, 2, 3, 4] }), true); // trims oldest to stay <= 3
  assert.equal(h.size, 3);
  assert.deepEqual(h.undo(), { wps: [1, 2, 3] });
  assert.equal(h.canRedo(), true);
  assert.deepEqual(h.redo(), { wps: [1, 2, 3, 4] });
  assert.deepEqual(h.undo(), { wps: [1, 2, 3] });
  // Pushing after undo drops redo tail
  assert.equal(h.push({ wps: [1, 2, 99] }), true);
  assert.equal(h.canRedo(), false);
  h.replaceCurrent({ wps: [1, 2, 100] });
  assert.deepEqual(h.current(), { wps: [1, 2, 100] });
  h.clear();
  assert.equal(h.size, 0);
}

console.log('app-store + undoHistory + KDTree2D unit tests passed.');
