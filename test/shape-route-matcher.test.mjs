import assert from 'node:assert/strict';
import {
  GPSArtOptimizer,
  RoadNetworkGraph,
  KDTree2D,
  isExcessiveLegDetour,
} from '../src/modules/gpsArtOptimizer.js';
import { findOptimalViewportAnchor } from '../src/modules/shapeViewportSearch.js';
import { MELMAP_STATE_KEYS } from '../src/modules/stateKeys.js';

console.log('Testing gpsArtOptimizer.js and shapeRoutePlanner.js...');

// 1. Complete OSM Overpass `out geom qt` Parsing, LCC Pruning, 2-Core Dead-End Detection & Edge Densification
{
  const g = new RoadNetworkGraph([25.034, 121.564]);
  const mockOverpassGeom = {
    elements: [
      // Main connected city block loop (4 corners, ~110m per side)
      {
        type: 'way',
        id: 1001,
        tags: { highway: 'primary' },
        nodes: [1, 2, 3, 4, 1],
        geometry: [
          { lat: 25.034, lon: 121.564 },
          { lat: 25.034, lon: 121.565 },
          { lat: 25.035, lon: 121.565 },
          { lat: 25.035, lon: 121.564 },
          { lat: 25.034, lon: 121.564 },
        ],
      },
      // Attached dead-end cul-de-sac alley at node 2
      {
        type: 'way',
        id: 1002,
        tags: { highway: 'service' },
        nodes: [2, 5],
        geometry: [
          { lat: 25.034, lon: 121.565 },
          { lat: 25.034, lon: 121.5654 },
        ],
      },
      // Disconnected private/island footpath far away
      {
        type: 'way',
        id: 1003,
        tags: { highway: 'footway' },
        nodes: [90, 91],
        geometry: [
          { lat: 25.045, lon: 121.580 },
          { lat: 25.0452, lon: 121.5802 },
        ],
      },
      // Private road that must be ignored
      {
        type: 'way',
        id: 1004,
        tags: { highway: 'service', access: 'private' },
        nodes: [1, 99],
        geometry: [
          { lat: 25.034, lon: 121.564 },
          { lat: 25.033, lon: 121.564 },
        ],
      },
    ],
  };

  const addedEdges = RoadNetworkGraph.populateFromOverpassData(g, mockOverpassGeom, 'walk');
  assert.ok(addedEdges >= 5, 'Should parse embedded way geometry from out geom qt');
  assert.ok(!g.nodes.has(99), 'Private access ways must be excluded');

  g.buildIndex({ pruneComponents: true, anchorXY: [0, 0], densify: true, maxEdgeLengthM: 25 });
  assert.ok(!g.nodes.has(90) && !g.nodes.has(91), 'Disconnected island component must be pruned by LCC');
  assert.ok(g.nodes.size > 12, `Long edges should be densified into intermediate nodes, got ${g.nodes.size}`);
  assert.ok(g.nodes.get(5)?.isDeadEnd === true, 'Cul-de-sac leaf node must be marked as dead-end by 2-core peeling');
  assert.ok(g.nodes.get(1)?.isDeadEnd === false, 'Main block loop node must be in 2-core (not dead-end)');

  const opt = new GPSArtOptimizer(g);
  const nearCulDeSac = g.geoToXy(25.034, 121.5653);
  const snapped = opt.snapPointToRoad(nearCulDeSac, false);
  assert.ok(snapped && !snapped.isDeadEnd, 'Smart 2-core snapping should avoid snapping to cul-de-sac dead-end');
}

// 2. Viewport Optimal Anchor Search when no waypoints on map
{
  const city = RoadNetworkGraph.buildSyntheticCityGraph(26, 75.0, [25.034, 121.564]);
  const optimizer = new GPSArtOptimizer(city);
  const heart = [];
  for (let i = 0; i <= 64; i++) {
    const t = (i / 64) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    heart.push([150 + x * 7, 150 + y * 7]);
  }

  const viewportBounds = {
    south: 25.025,
    west: 121.554,
    north: 25.043,
    east: 121.574,
  };
  const viewportCenter = [25.034, 121.564];

  const optRes = findOptimalViewportAnchor({
    viewportBounds,
    viewportCenter,
    strokePts: heart,
    targetM: 4000,
    graph: city,
    optimizer,
    options: { angleTolDeg: 30 },
  });

  assert.ok(optRes.anchor, 'Optimal anchor must be found');
  assert.ok(optRes.similarity > 0.6, `Expected high similarity for optimal anchor, got ${optRes.similarity}`);
  assert.ok(optRes.candidatesCount > 1, `Expected multiple candidates evaluated, got ${optRes.candidatesCount}`);
  assert.ok(optRes.anchor[0] >= viewportBounds.south - 0.01 && optRes.anchor[0] <= viewportBounds.north + 0.01, 'Anchor lat inside viewport');
  assert.ok(optRes.anchor[1] >= viewportBounds.west - 0.01 && optRes.anchor[1] <= viewportBounds.east + 0.01, 'Anchor lng inside viewport');
}

// 3. Detection of excessive navigation detour between adjacent setting points
{
  // Normal city street turns or slight bends should NOT be flagged as excessive detours
  assert.equal(isExcessiveLegDetour(100, 135), false, 'Normal turn should be allowed');
  assert.equal(isExcessiveLegDetour(25, 120), false, 'Short city block turn (<250m) should be allowed');
  assert.equal(isExcessiveLegDetour(500, 900), false, 'Slightly winding road should be allowed');
  assert.equal(isExcessiveLegDetour(1000, 1500), false, 'Long winding street should be allowed');

  // Highway wall, river barrier, or interchange detours MUST be flagged
  assert.equal(isExcessiveLegDetour(60, 360), true, 'Short distance with huge detour (ratio 6.0, excess 300m) must be rejected');
  assert.equal(isExcessiveLegDetour(100, 550), true, 'Physical barrier crossing (ratio 5.5, excess 450m) must be rejected');
  assert.equal(isExcessiveLegDetour(300, 950), true, 'Excessive leg detour (>500m excess and >2.0 ratio) must be rejected');
}

// 4. Travel mode filtering on road network: prohibit highways for running/foot
{
  const graph = new RoadNetworkGraph([25.03, 121.56]);
  // Highway node: motorway (strictly disallowed for foot/running)
  const nHwy1 = graph.addNode('hwy1', 100, 100);
  const nHwy2 = graph.addNode('hwy2', 200, 100);
  graph.addEdge('hwy1', 'hwy2', 100, { highway: 'motorway' });
  graph.addEdge('hwy2', 'hwy1', 100, { highway: 'motorway' });

  // Urban street node: residential (allowed for foot/running)
  const nCity1 = graph.addNode('city1', 100, 105);
  const nCity2 = graph.addNode('city2', 200, 105);
  graph.addEdge('city1', 'city2', 100, { highway: 'residential' });
  graph.addEdge('city2', 'city1', 100, { highway: 'residential' });

  graph.buildIndex({ pruneComponents: false });

  assert.equal(RoadNetworkGraph.isNodeAllowedForTravelMode(nHwy1, 'foot'), false, 'Motorway node must NOT be allowed for foot');
  assert.equal(RoadNetworkGraph.isNodeAllowedForTravelMode(nHwy1, 'car'), true, 'Motorway node must be allowed for car');
  assert.equal(RoadNetworkGraph.isNodeAllowedForTravelMode(nCity1, 'foot'), true, 'Residential node must be allowed for foot');

  const optimizer = new GPSArtOptimizer(graph);
  // Point closer to highway node (y=101 vs y=105)
  const queryPt = { x: 100, y: 101 };

  // For car, it can snap to the closer highway node
  const snappedCar = optimizer.snapPointToRoad(queryPt, true, { travelMode: 'car' });
  assert.equal(snappedCar?.id, 'hwy1', 'Car mode should snap to closer highway node');

  // For foot/running, it MUST skip the illegal highway node and snap to the residential node
  const snappedFoot = optimizer.snapPointToRoad(queryPt, true, { travelMode: 'foot' });
  assert.equal(snappedFoot?.id, 'city1', 'Foot mode must snap to allowed residential street node');
}

// 5. Search and routing rejects excessive detours between adjacent setting points
{
  const graph = new RoadNetworkGraph([25.03, 121.56]);
  // Create two points close to each other (dist = 10m) separated by a barrier
  // Routing between them requires going around a 600m loop
  graph.addNode('p1', 10, 0);
  graph.addNode('far1', 0, 300);
  graph.addNode('far2', 20, 300);
  graph.addNode('p2', 10, 10);

  graph.addEdge('p1', 'far1', 300, { highway: 'residential' });
  graph.addEdge('far1', 'p1', 300, { highway: 'residential' });
  graph.addEdge('far1', 'far2', 20, { highway: 'residential' });
  graph.addEdge('far2', 'far1', 20, { highway: 'residential' });
  graph.addEdge('far2', 'p2', 300, { highway: 'residential' });
  graph.addEdge('p2', 'far2', 300, { highway: 'residential' });

  graph.buildIndex({ pruneComponents: false });
  const optimizer = new GPSArtOptimizer(graph);

  // Directly routing between p1 and p2: straight distance is 10m, route distance is 620m
  const resWithDetourCheck = optimizer.matchAndRoute([{ x: 10, y: 0 }, { x: 10, y: 10 }], {
    rejectExcessiveDetours: true,
  });
  assert.equal(resWithDetourCheck, null, 'Leg with excessive detour (10m vs 620m) must be rejected');

  // Without excessive detour rejection, route would be produced
  const resWithoutCheck = optimizer.matchAndRoute([{ x: 10, y: 0 }, { x: 10, y: 10 }], {
    rejectExcessiveDetours: false,
  });
  assert.ok(resWithoutCheck !== null, 'Route produced when detour rejection is disabled');
}

// 6. Search range expansion when initial candidates fail to route
{
  const city = RoadNetworkGraph.buildSyntheticCityGraph(26, 75.0, [25.034, 121.564]);
  const optimizer = new GPSArtOptimizer(city);
  const heart = [];
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    heart.push([150 + x * 6, 150 + y * 6]);
  }

  const viewportBounds = {
    south: 25.028,
    west: 121.558,
    north: 25.040,
    east: 121.570,
  };
  const viewportCenter = [25.034, 121.564];

  // Test expanded search mode
  const expRes = findOptimalViewportAnchor({
    viewportBounds,
    viewportCenter,
    strokePts: heart,
    targetM: 3500,
    graph: city,
    optimizer,
    options: {
      angleTolDeg: 180,
      expandedSearch: true,
      travelMode: 'foot',
    },
  });

  assert.ok(expRes.anchor, 'Expanded search must find viable anchor');
  assert.ok(expRes.similarity > 0.5, `Expanded search similarity should be solid, got ${expRes.similarity}`);
  assert.ok(Array.isArray(expRes.rankedCandidates), 'Must return rankedCandidates array');
  assert.ok(expRes.rankedCandidates.length >= 1, 'Must have at least one ranked candidate');
}

// 7. Highway avoidance and candidate recovery near highway barriers
{
  const graph = new RoadNetworkGraph([25.034, 121.564]);

  // West side walkable local street network
  graph.addNode('w0', 0, 0);
  graph.addNode('w1', 0, 50);
  graph.addNode('w2', 0, 100);
  graph.addNode('w3', 50, 100);
  graph.addNode('w4', 50, 50);
  graph.addNode('w5', 50, 0);

  const localEdges = [
    ['w0', 'w1'], ['w1', 'w2'], ['w2', 'w3'],
    ['w3', 'w4'], ['w4', 'w5'], ['w5', 'w0'],
    ['w1', 'w4'], ['w0', 'w5']
  ];
  for (const [u, v] of localEdges) {
    const dist = Math.hypot(graph.nodes.get(u).x - graph.nodes.get(v).x, graph.nodes.get(u).y - graph.nodes.get(v).y);
    graph.addEdge(u, v, dist, { highway: 'residential' });
    graph.addEdge(v, u, dist, { highway: 'residential' });
  }

  // Freeway running north-south, forbidden for pedestrians
  graph.addNode('hw1', 60, 0);
  graph.addNode('hw2', 60, 50);
  graph.addNode('hw3', 60, 100);
  graph.addNode('ramp1', 58, 25);
  graph.addEdge('hw1', 'hw2', 50, { highway: 'motorway', isHighway: true });
  graph.addEdge('hw2', 'hw3', 50, { highway: 'motorway', isHighway: true });
  graph.addEdge('ramp1', 'hw2', 30, { highway: 'motorway_link', isHighway: true });

  // East side across the freeway, only reachable via far underpass at y=1200
  graph.addNode('e1', 75, 0);
  graph.addNode('e2', 75, 50);
  graph.addNode('e3', 75, 100);
  graph.addEdge('e1', 'e2', 50, { highway: 'residential' });
  graph.addEdge('e2', 'e3', 50, { highway: 'residential' });
  graph.addEdge('e3', 'e2', 50, { highway: 'residential' });
  graph.addEdge('e2', 'e1', 50, { highway: 'residential' });

  // Distant crossing at y=1200
  graph.addNode('cross_w', 50, 1200);
  graph.addNode('cross_e', 75, 1200);
  graph.addEdge('w3', 'cross_w', 1100, { highway: 'residential' });
  graph.addEdge('cross_w', 'w3', 1100, { highway: 'residential' });
  graph.addEdge('cross_w', 'cross_e', 25, { highway: 'footway' });
  graph.addEdge('cross_e', 'cross_w', 25, { highway: 'footway' });
  graph.addEdge('cross_e', 'e3', 1100, { highway: 'residential' });
  graph.addEdge('e3', 'cross_e', 1100, { highway: 'residential' });

  graph.buildIndex({ pruneComponents: false });
  const optimizer = new GPSArtOptimizer(graph);

  // 1. Verify candidate query for foot mode steers away from highway and ramps
  const candidates = optimizer.snapPointCandidates({ x: 59, y: 50 }, 4, { travelMode: 'foot' });
  assert.ok(candidates.length > 0, 'Should find candidates on allowed roads');
  for (const cand of candidates) {
    assert.ok(
      cand.id !== 'hw1' && cand.id !== 'hw2' && cand.id !== 'hw3' && cand.id !== 'ramp1',
      `Candidate ${cand.id} must NOT be on disallowed highway or ramp`
    );
  }

  // 2. Drawing board route drawn near highway fence with one point at { x: 62, y: 100 }
  const drawnStroke = [
    { x: 0, y: 0 },
    { x: 0, y: 100 },
    { x: 62, y: 100 }, // Drawn over the highway corridor
    { x: 50, y: 0 },
    { x: 0, y: 0 }
  ];

  const routeRes = optimizer.matchAndRoute(drawnStroke, {
    travelMode: 'foot',
    rejectExcessiveDetours: true,
  });

  assert.ok(routeRes !== null, 'Route generation near highway must succeed by adjusting setting points');
  assert.ok(Array.isArray(routeRes.routeCoordsXY) && routeRes.routeCoordsXY.length >= 4, 'Route should contain coordinates');
  assert.ok(
    !routeRes.snappedNodes.includes('hw1') &&
    !routeRes.snappedNodes.includes('hw2') &&
    !routeRes.snappedNodes.includes('hw3') &&
    !routeRes.snappedNodes.includes('ramp1'),
    'Setting points must steer away from disallowed highway roads'
  );
  // Route distance should remain reasonable (local loop ~200-350m) instead of detouring 2400m to distant bridge
  assert.ok(
    routeRes.totalLengthM < 600,
    `Route should not detour wildly across barrier, got ${routeRes.totalLengthM}m`
  );
}

// 8. Shared-node attribute merge & mode normalization ('walk' -> 'foot')
{
  const makeOverpassData = (order) => {
    const residentialWay = {
      type: 'way',
      id: 2001,
      tags: { highway: 'residential' },
      nodes: [10, 11],
      geometry: [
        { lat: 25.034, lon: 121.564 },
        { lat: 25.034, lon: 121.565 },
      ],
    };
    const elevatedPrimaryWay = {
      type: 'way',
      id: 2002,
      tags: { highway: 'primary', bridge: 'yes', foot: 'yes' },
      nodes: [11, 12],
      geometry: [
        { lat: 25.034, lon: 121.565 },
        { lat: 25.035, lon: 121.565 },
      ],
    };
    return {
      elements: order === 'resFirst'
        ? [residentialWay, elevatedPrimaryWay]
        : [elevatedPrimaryWay, residentialWay],
    };
  };

  for (const order of ['resFirst', 'elevFirst']) {
    const g = new RoadNetworkGraph([25.034, 121.564]);
    RoadNetworkGraph.populateFromOverpassData(g, makeOverpassData(order), 'walk');
    const shared = g.nodes.get(11);
    assert.ok(shared, `Shared node should exist (${order})`);
    assert.equal(shared.hasExplicitFoot, true, `hasExplicitFoot should be OR-merged (${order})`);
    assert.equal(shared.isElevated, false, `isElevated should be AND-merged (${order})`);
    assert.ok(shared.allowedModes?.has('foot'), `walk mode should normalize to foot (${order})`);
    assert.equal(g.isNodeAllowedForTravelMode(shared, 'foot'), true, `Shared node must be allowed for foot (${order})`);
  }
}

// 9. Directed Tarjan SCC pruning removes one-way sink/source traps
{
  const g = new RoadNetworkGraph([25.034, 121.564]);
  // Main directed cycle: 1 -> 2 -> 3 -> 4 -> 1
  g.addNode(1, 0, 0);
  g.addNode(2, 100, 0);
  g.addNode(3, 100, 100);
  g.addNode(4, 0, 100);
  g.addEdge(1, 2);
  g.addEdge(2, 3);
  g.addEdge(3, 4);
  g.addEdge(4, 1);

  // One-way source trap: s1 -> s2 -> 1
  g.addNode('s1', -200, 0);
  g.addNode('s2', -100, 0);
  g.addEdge('s1', 's2');
  g.addEdge('s2', 1);

  // One-way sink trap: 2 -> t1 -> t2
  g.addNode('t1', 200, 0);
  g.addNode('t2', 300, 0);
  g.addEdge(2, 't1');
  g.addEdge('t1', 't2');

  assert.equal(g.hasAsymmetricEdges(), true, 'Directed graph should report asymmetric edges');
  g.pruneToMainComponent([0, 0]);
  assert.ok(g.nodes.has(1) && g.nodes.has(2) && g.nodes.has(3) && g.nodes.has(4), 'Main directed cycle must be preserved');
  assert.ok(!g.nodes.has('s1') && !g.nodes.has('s2'), 'One-way source trap must be pruned by SCC');
  assert.ok(!g.nodes.has('t1') && !g.nodes.has('t2'), 'One-way sink trap must be pruned by SCC');
}

// 10. Directed dead-end peeling marks one-way sink/source chains without pruning
{
  const g = new RoadNetworkGraph([25.034, 121.564]);
  g.addNode(1, 0, 0);
  g.addNode(2, 100, 0);
  g.addNode(3, 100, 100);
  g.addNode(4, 0, 100);
  g.addEdge(1, 2);
  g.addEdge(2, 3);
  g.addEdge(3, 4);
  g.addEdge(4, 1);

  g.addNode('src', -100, 0);
  g.addEdge('src', 1);
  g.addNode('mid', 200, 0);
  g.addNode('sink', 300, 0);
  g.addEdge(2, 'mid');
  g.addEdge('mid', 'sink');

  g.markDeadEndNodes();
  assert.equal(g.nodes.get('src')?.isDeadEnd, true, 'One-way source node must be marked dead-end');
  assert.equal(g.nodes.get('mid')?.isDeadEnd, true, 'Intermediate node leading only to sink must be marked dead-end');
  assert.equal(g.nodes.get('sink')?.isDeadEnd, true, 'One-way sink node must be marked dead-end');
  assert.equal(g.nodes.get(1)?.isDeadEnd, false, 'Cycle node must stay non-dead-end');
  assert.equal(g.nodes.get(2)?.isDeadEnd, false, 'Cycle node with outgoing sink branch must stay non-dead-end');

  // buildIndex removes out-degree-0 sink nodes and still marks remaining source/mid as dead-end
  g.buildIndex({ pruneComponents: false, densify: false });
  assert.equal(g.nodes.has('sink'), false, 'buildIndex removes out-degree-0 sink node');
  assert.equal(g.nodes.get('src')?.isDeadEnd, true, 'source remains marked dead-end after buildIndex');
  assert.equal(g.nodes.get('mid')?.isDeadEnd, true, 'mid remains marked dead-end after buildIndex');
  assert.equal(g.nodes.get(1)?.isDeadEnd, false, 'cycle node stays non-dead-end after buildIndex');
}

// 11. Spatial containment & LRU eviction for RoadNetworkGraph._osmGraphCache
{
  RoadNetworkGraph.clearOsmGraphCache();

  const center = [25.034, 121.564];
  const bounds = RoadNetworkGraph.computeQueryBounds(center, 3000);
  assert.ok(bounds.south < center[0] && center[0] < bounds.north, 'Query bounds must enclose center latitude');
  assert.ok(bounds.west < center[1] && center[1] < bounds.east, 'Query bounds must enclose center longitude');
  assert.equal(bounds.safeDistM, 3000, 'computeQueryBounds should preserve safeDistM');

  const largeBounds = { south: 25.00, west: 121.52, north: 25.08, east: 121.62 };
  const mediumBounds = { south: 25.02, west: 121.54, north: 25.05, east: 121.59 };
  const smallInnerBounds = { south: 25.03, west: 121.55, north: 25.04, east: 121.57 };
  const outsideBounds = { south: 26.00, west: 122.00, north: 26.05, east: 122.05 };
  const largerThanCachedBounds = { south: 24.99, west: 121.51, north: 25.09, east: 121.63 };

  const largeGraph = new RoadNetworkGraph(center);
  const mediumGraph = new RoadNetworkGraph(center);

  RoadNetworkGraph._putCachedOsmGraph(largeBounds, 'walk', largeGraph);
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(smallInnerBounds, 'foot'),
    largeGraph,
    'Inner bbox with normalized mode foot should hit enclosing walk graph'
  );
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(smallInnerBounds, 'car'),
    null,
    'Different travel mode must miss cache'
  );
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(outsideBounds, 'foot'),
    null,
    'Outside bbox must miss cache'
  );
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(largerThanCachedBounds, 'foot'),
    null,
    'Bbox larger than cached graph must miss cache'
  );

  // Tightest-fit selection regardless of insertion order
  RoadNetworkGraph._putCachedOsmGraph(mediumBounds, 'foot', mediumGraph);
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(smallInnerBounds, 'foot'),
    mediumGraph,
    'Should return smallest enclosing cached graph'
  );

  RoadNetworkGraph.clearOsmGraphCache();
  RoadNetworkGraph._putCachedOsmGraph(mediumBounds, 'foot', mediumGraph);
  RoadNetworkGraph._putCachedOsmGraph(largeBounds, 'foot', largeGraph);
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(smallInnerBounds, 'foot'),
    mediumGraph,
    'Should still return tightest-fit graph even when larger graph was inserted later'
  );

  // LRU eviction (> 8 entries) and hit refresh
  RoadNetworkGraph.clearOsmGraphCache();
  const lruEntries = [];
  for (let i = 0; i < 9; i++) {
    lruEntries.push({
      bounds: {
        south: 25.0 + i * 0.1,
        west: 121.0,
        north: 25.05 + i * 0.1,
        east: 121.05,
      },
      graph: new RoadNetworkGraph([25.025 + i * 0.1, 121.025]),
    });
  }

  for (let i = 0; i < 8; i++) {
    RoadNetworkGraph._putCachedOsmGraph(lruEntries[i].bounds, 'foot', lruEntries[i].graph);
  }

  // Hit entry 0 so it moves to MRU; entry 1 becomes LRU
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(lruEntries[0].bounds, 'foot'),
    lruEntries[0].graph,
    'Accessing oldest entry should hit before eviction'
  );

  RoadNetworkGraph._putCachedOsmGraph(lruEntries[8].bounds, 'foot', lruEntries[8].graph);

  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(lruEntries[1].bounds, 'foot'),
    null,
    'Least-recently-used entry should be evicted after exceeding 8 entries'
  );
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(lruEntries[0].bounds, 'foot'),
    lruEntries[0].graph,
    'Recently-hit entry should survive LRU eviction'
  );
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(lruEntries[8].bounds, 'foot'),
    lruEntries[8].graph,
    'Newly inserted entry should be cached'
  );

  RoadNetworkGraph.clearOsmGraphCache();
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(lruEntries[8].bounds, 'foot'),
    null,
    'clearOsmGraphCache must reset cached entries'
  );
}

// 12. P0: densifyEdges merges endpoint attributes non-destructively (order-independent)
{
  for (const reverseOrder of [false, true]) {
    const g = new RoadNetworkGraph([25.034, 121.564]);
    const a = g.addNode('a', 0, 0);
    const b = g.addNode('b', 100, 0);
    const m1 = g.addNode('m1', 0, 200);
    const m2 = g.addNode('m2', 100, 200);

    const trunkAttrs = {
      highway: 'trunk',
      isHighway: true,
      isElevated: true,
      hasExplicitFoot: false,
      isExpressway: true,
    };
    const resAttrs = {
      highway: 'residential',
      isHighway: false,
      isElevated: false,
      hasExplicitFoot: false,
      isExpressway: false,
    };
    const mwAttrs = {
      highway: 'motorway',
      isHighway: true,
      isElevated: true,
      isExpressway: true,
    };

    if (!reverseOrder) {
      RoadNetworkGraph._mergeNodeAttrs(a, trunkAttrs);
      RoadNetworkGraph._mergeNodeAttrs(b, resAttrs);
    } else {
      RoadNetworkGraph._mergeNodeAttrs(a, resAttrs);
      RoadNetworkGraph._mergeNodeAttrs(b, trunkAttrs);
    }
    g.addEdge('a', 'b', 100);
    g.addEdge('b', 'a', 100);

    RoadNetworkGraph._mergeNodeAttrs(m1, mwAttrs);
    RoadNetworkGraph._mergeNodeAttrs(m2, mwAttrs);
    g.addEdge('m1', 'm2', 100);
    g.addEdge('m2', 'm1', 100);

    g.densifyEdges(25);

    const subNodes = [...g.nodes.values()].filter((n) => String(n.id).startsWith('sub_'));
    const surfaceSubs = subNodes.filter((n) => Math.abs(n.y) < 1);
    const motorwaySubs = subNodes.filter((n) => Math.abs(n.y - 200) < 1);
    assert.ok(surfaceSubs.length >= 2, 'Surface edge should be densified');
    assert.ok(motorwaySubs.length >= 2, 'Motorway edge should be densified');

    for (const mid of surfaceSubs) {
      assert.equal(
        g.isNodeAllowedForTravelMode(mid, 'foot'),
        true,
        `Surface sub-node must stay foot-allowed (reverseOrder=${reverseOrder})`
      );
    }
    for (const mid of motorwaySubs) {
      assert.equal(
        g.isNodeAllowedForTravelMode(mid, 'foot'),
        false,
        `Motorway sub-node must stay rejected for foot (reverseOrder=${reverseOrder})`
      );
    }
  }
}

// 13. P0: Slow lanes / frontage roads remain allowed without explicit sidewalk tags
{
  const data = {
    elements: [
      {
        type: 'way',
        id: 5001,
        tags: { highway: 'trunk', name: '台1線慢車道' },
        nodes: [10, 11],
        geometry: [
          { lat: 25.034, lon: 121.564 },
          { lat: 25.034, lon: 121.565 },
        ],
      },
      {
        type: 'way',
        id: 5002,
        tags: { highway: 'trunk', name: '台1線高架主線' },
        nodes: [20, 21],
        geometry: [
          { lat: 25.036, lon: 121.564 },
          { lat: 25.036, lon: 121.565 },
        ],
      },
    ],
  };

  for (const mode of ['foot', 'bike']) {
    const g = new RoadNetworkGraph([25.034, 121.564]);
    RoadNetworkGraph.populateFromOverpassData(g, data, mode);
    const slowNode = g.nodes.get(10);
    assert.ok(slowNode, `Slow lane node must be imported for ${mode}`);
    assert.equal(slowNode.isSlowOrFrontage, true, `Slow lane node must flag isSlowOrFrontage for ${mode}`);
    assert.equal(
      g.isNodeAllowedForTravelMode(slowNode, mode),
      true,
      `Slow lane without sidewalk/foot tags must remain allowed for ${mode}`
    );
    assert.equal(
      g.nodes.has(20),
      false,
      `Elevated trunk mainline without slow-lane/sidewalk tags must be excluded for ${mode}`
    );
  }
}

// 14. P0: findOptimalViewportAnchor Pass 2 writes back improved angle/score to rankedCandidates
{
  const center = [25.034, 121.564];
  const g = new RoadNetworkGraph(center);
  // Narrow north-south corridor (wide in Y, narrow in X) so a tall rectangle
  // fits cleanly at 90 deg while 0 deg (wide in X) falls outside the road network.
  const spacing = 50;
  const cols = 6;   // x: -150..+150 (300m wide)
  const rows = 26;  // y: -650..+650 (1300m tall)
  const idOf = (i, j) => i * (rows + 1) + j + 1;
  for (let i = 0; i <= cols; i++) {
    for (let j = 0; j <= rows; j++) {
      g.addNode(idOf(i, j), (i - cols / 2) * spacing, (j - rows / 2) * spacing);
    }
  }
  for (let i = 0; i <= cols; i++) {
    for (let j = 0; j <= rows; j++) {
      if (i < cols) {
        g.addEdge(idOf(i, j), idOf(i + 1, j), spacing);
        g.addEdge(idOf(i + 1, j), idOf(i, j), spacing);
      }
      if (j < rows) {
        g.addEdge(idOf(i, j), idOf(i, j + 1), spacing);
        g.addEdge(idOf(i, j + 1), idOf(i, j), spacing);
      }
    }
  }
  g.buildIndex({ pruneComponents: false, densify: false });

  // Horizontal rectangle stroke: wide in X, short in Y. Rotating by ±90 aligns it N-S.
  const wideRect = [
    [0, 0], [200, 0], [200, 40], [0, 40],
  ];
  const optRes = findOptimalViewportAnchor({
    viewportBounds: {
      south: center[0] - 0.005,
      west: center[1] - 0.002,
      north: center[0] + 0.005,
      east: center[1] + 0.002,
    },
    viewportCenter: center,
    strokePts: wideRect,
    targetM: 1800,
    graph: g,
    optimizer: new GPSArtOptimizer(g),
    options: { angleTolDeg: 90, travelMode: 'foot', autoExpand: false },
  });

  assert.ok(optRes.rankedCandidates.length > 0, 'rankedCandidates must be non-empty');
  assert.notEqual(optRes.angleDeg, 0, 'Anisotropic corridor should favor a rotated angle in Pass 2');
  assert.equal(
    optRes.rankedCandidates[0].angleDeg,
    optRes.angleDeg,
    'rankedCandidates[0].angleDeg must stay synced with Pass 2 best angleDeg'
  );
  assert.equal(
    optRes.rankedCandidates[0].score,
    optRes.score,
    'rankedCandidates[0].score must stay synced with Pass 2 best score'
  );
  assert.deepEqual(
    optRes.rankedCandidates[0].cand,
    optRes.anchor,
    'rankedCandidates[0].cand must match returned anchor'
  );
}

// 15. P0: Cross-barrier cache guard and AbortError propagation in fromOsm
{
  RoadNetworkGraph.clearOsmGraphCache();
  const northCenter = [25.05, 121.564];
  const northGraph = new RoadNetworkGraph(northCenter);
  northGraph.addNode('n1', 0, 0);
  northGraph.addNode('n2', 50, 0);
  northGraph.addNode('n3', 50, 50);
  northGraph.addNode('n4', 0, 50);
  northGraph.addEdge('n1', 'n2', 50);
  northGraph.addEdge('n2', 'n3', 50);
  northGraph.addEdge('n3', 'n4', 50);
  northGraph.addEdge('n4', 'n1', 50);
  northGraph.buildIndex({ pruneComponents: false, densify: false });

  const largeBounds = { south: 25.00, west: 121.52, north: 25.08, east: 121.62 };
  const southInnerBounds = { south: 25.01, west: 121.55, north: 25.02, east: 121.57 };
  const northInnerBounds = { south: 25.045, west: 121.555, north: 25.055, east: 121.575 };
  RoadNetworkGraph._putCachedOsmGraph(largeBounds, 'foot', northGraph);

  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(southInnerBounds, 'foot', [25.015, 121.564]),
    null,
    'Cache lookup far from any graph node (>600m) must miss to avoid cross-barrier reuse'
  );
  assert.equal(
    RoadNetworkGraph.findCachedOsmGraph(northInnerBounds, 'foot', [25.0505, 121.564]),
    northGraph,
    'Cache lookup near actual graph nodes (<=600m) must still hit'
  );
  RoadNetworkGraph.clearOsmGraphCache();

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    RoadNetworkGraph.fromOsm([25.034, 121.564], 1800, 'walk', { signal: ac.signal }),
    (err) => err?.name === 'AbortError',
    'fromOsm must reject with AbortError instead of returning a fallback graph when aborted'
  );
}

// 16. P0: stateKeys.js registers shape travel mode and direction keys
{
  assert.ok(
    MELMAP_STATE_KEYS.includes('mappingElf_shapeRouteMode'),
    'MELMAP_STATE_KEYS must include mappingElf_shapeRouteMode'
  );
  assert.ok(
    MELMAP_STATE_KEYS.includes('mappingElf_shapeRouteDirection'),
    'MELMAP_STATE_KEYS must include mappingElf_shapeRouteDirection'
  );
}

console.log('All gpsArtOptimizer.js and shapeRoutePlanner.js tests passed successfully!');



