/**
 * Mapping Elf — Viewport Anchor Search (shapeViewportSearch.js)
 *
 * Searches the visible map viewport for the anchor point (and rotation) that
 * maximizes shape similarity after routing onto the road network. Split out
 * from shapeRoutePlanner.js so main.js does not statically pull
 * shapeLayeredSolver.js into the entry bundle.
 */
import { haversineDistance } from './utils.js';
import {
  strokeToLatLngRing,
  pickShapeWaypoints,
  rotationCandidates,
  shapeSimilarity,
} from './shapeRoutePlanner.js';
import { collectNodesInBounds, scoreShapeRingCoarse } from './shapeLayeredSolver.js';

/**
 * Searches the visible map viewport for the anchor point (and rotation) that
 * maximizes shape similarity after routing onto the road network.
 * Used when no waypoints exist on the map.
 *
 * @param {Object} params
 * @param {{ south: number, west: number, north: number, east: number }} params.viewportBounds
 * @param {Array<number>} params.viewportCenter [lat, lng]
 * @param {Array<Array<number>>} params.strokePts raw canvas drawing points
 * @param {number} params.targetM target route distance in meters
 * @param {RoadNetworkGraph} params.graph
 * @param {GPSArtOptimizer} params.optimizer
 * @param {Object} [params.options]
 * @returns {{ anchor: [number, number], angleDeg: number, similarity: number, score: number }}
 */
export function findOptimalViewportAnchor({
  viewportBounds,
  viewportCenter,
  strokePts,
  targetM,
  graph,
  optimizer,
  options = {},
}) {
  const fallback = {
    anchor: viewportCenter || [25.034, 121.564],
    angleDeg: 0,
    similarity: 0,
    score: -Infinity,
  };
  if (!viewportBounds || !graph || !optimizer || !Array.isArray(strokePts) || strokePts.length < 3 || !(targetM > 0)) {
    return fallback;
  }

  const { south, west, north, east } = viewportBounds;
  const dLat = north - south;
  const dLng = east - west;
  if (!(dLat > 0) || !(dLng > 0)) {
    return fallback;
  }

  const isExpanded = Boolean(options.expandedSearch);
  const uSteps = isExpanded ? [0.15, 0.32, 0.50, 0.68, 0.85] : [0.30, 0.50, 0.70];
  const vSteps = isExpanded ? [0.15, 0.32, 0.50, 0.68, 0.85] : [0.30, 0.50, 0.70];
  const rawPoints = [];

  if (viewportCenter && Number.isFinite(viewportCenter[0]) && Number.isFinite(viewportCenter[1])) {
    rawPoints.push([viewportCenter[0], viewportCenter[1]]);
  }

  if (Array.isArray(options.hintPoints)) {
    for (const hp of options.hintPoints) {
      if (Array.isArray(hp) && Number.isFinite(hp[0]) && Number.isFinite(hp[1])) {
        rawPoints.push([hp[0], hp[1]]);
      }
    }
  }

  for (const v of vSteps) {
    const lat = south + dLat * v;
    for (const u of uSteps) {
      const lng = west + dLng * u;
      rawPoints.push([lat, lng]);
    }
  }

  const travelMode = options.travelMode || graph.travelMode || 'foot';

  // In expanded search, also add radial concentric points around center
  if (isExpanded && viewportCenter) {
    const cLat = viewportCenter[0];
    const cLng = viewportCenter[1];
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.cos(cLat * (Math.PI / 180));
    const viewHalfDiagM = haversineDistance([south, west], [north, east]) * 0.5;
    const radialDistsM = [viewHalfDiagM * 0.4, viewHalfDiagM * 0.8, viewHalfDiagM * 1.25, viewHalfDiagM * 1.6];
    const radialAnglesDeg = [0, 45, 90, 135, 180, 225, 270, 315];

    for (const distM of radialDistsM) {
      for (const ang of radialAnglesDeg) {
        const rad = (ang * Math.PI) / 180;
        const rLat = cLat + (distM * Math.cos(rad)) / mPerDegLat;
        const rLng = cLng + (distM * Math.sin(rad)) / mPerDegLng;
        rawPoints.push([rLat, rLng]);
      }
    }

    // Also pick prominent connected road network nodes from the graph
    if (Array.isArray(graph.nodeList) && graph.nodeList.length > 0) {
      const connected = graph.nodeList.filter(
        (n) => graph.isNodeAllowedForTravelMode(n, travelMode) && (graph.adj.get(n.id)?.size || 0) >= 3
      );
      const step = Math.max(1, Math.floor(connected.length / 16));
      for (let k = 0; k < connected.length && rawPoints.length < 80; k += step) {
        rawPoints.push([connected[k].lat, connected[k].lng]);
      }
    }
  }

  // Snap candidates to road network and deduplicate within 75m
  const snapRawPoints = (points) => {
    const candidates = [];
    const padLat = dLat * (isExpanded ? 0.35 : 0.1);
    const padLng = dLng * (isExpanded ? 0.35 : 0.1);
    for (const [la, ln] of points) {
      const xy = graph.geoToXy(la, ln);
      const node = optimizer.snapPointToRoad(xy, false, { travelMode });
      if (!node) continue;
      if (graph.isNodeAllowedForTravelMode && !graph.isNodeAllowedForTravelMode(node, travelMode)) {
        continue;
      }
      const geo = graph.xyToGeo(node.x, node.y);
      if (geo[0] < south - padLat || geo[0] > north + padLat || geo[1] < west - padLng || geo[1] > east + padLng) {
        continue;
      }
      const dup = candidates.some((c) => haversineDistance(c, geo) < 75);
      if (!dup) candidates.push(geo);
    }
    return candidates;
  };

  let uniqueCandidates = snapRawPoints(rawPoints);

  if (uniqueCandidates.length === 0) {
    if (viewportCenter) uniqueCandidates.push([viewportCenter[0], viewportCenter[1]]);
    else return fallback;
  }

  const angleTol = Number(options.angleTolDeg) || 0;
  const direction = options.direction || 'any';
  const strokes = Array.isArray(options.strokes) ? options.strokes : null;
  const probeAngles = angleTol > 0
    ? (angleTol >= 180 ? [0, 45, 90, 135, 180, 225, 270, 315] : rotationCandidates(angleTol))
    : (isExpanded ? [0, 45, 90, 135, 180, 225, 270, 315] : [0]);

  const canUseLayeredCoarse = typeof graph.geoToXy === 'function' && graph.nodes && graph.nodes.size > 0;
  const buildCoarseNodes = (padLatExtra = 0, padLngExtra = 0) => {
    if (!canUseLayeredCoarse) return null;
    const padM = Math.max(1200, targetM * 0.45);
    const sw = graph.geoToXy(south - padLatExtra, west - padLngExtra);
    const ne = graph.geoToXy(north + padLatExtra, east + padLngExtra);
    return collectNodesInBounds(graph, {
      minX: Math.min(sw[0], ne[0]) - padM,
      minY: Math.min(sw[1], ne[1]) - padM,
      maxX: Math.max(sw[0], ne[0]) + padM,
      maxY: Math.max(sw[1], ne[1]) + padM,
    });
  };
  let coarseNodeCandidates = buildCoarseNodes(isExpanded ? dLat * 0.35 : dLat * 0.1, isExpanded ? dLng * 0.35 : dLng * 0.1);

  const evalCandidate = (cand, ang) => {
    const ring = strokeToLatLngRing(strokePts, cand, targetM / 1.22, { rotationDeg: ang, direction, strokes });
    if (!ring || ring.length < 3) return null;
    if (canUseLayeredCoarse) {
      return scoreShapeRingCoarse(graph, ring, { travelMode, nodeCandidates: coarseNodeCandidates });
    }
    const probeWps = pickShapeWaypoints(ring, 10);
    const xyPts = probeWps.concat([probeWps[0]]).map((p) => graph.geoToXy(p[0], p[1]));
    const routed = optimizer.matchAndRoute(xyPts, {
      pruneSpurs: true,
      rejectExcessiveDetours: true,
      travelMode,
    });
    if (!routed || !Array.isArray(routed.routeCoordsXY) || routed.routeCoordsXY.length < 2) return null;
    const routedGeo = routed.routeCoordsXY.map(([x, y]) => graph.xyToGeo(x, y));
    const sim = shapeSimilarity(routedGeo, ring);
    const score = sim * 100 - (routed.overlapRatio || 0) * 25;
    return { sim, score, ring, routedGeo };
  };

  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const signal = options.signal || null;
  const checkAborted = () => {
    if (signal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
  };
  checkAborted();

  const evaluateCandidateList = (candidates) => {
    const scored = [];
    for (let idx = 0; idx < candidates.length; idx++) {
      checkAborted();
      const cand = candidates[idx];
      let bestForCand = null;
      const res0 = evalCandidate(cand, 0);
      if (res0) {
        bestForCand = { cand, score: res0.score, similarity: res0.sim, angleDeg: 0 };
      } else if (probeAngles.length > 1) {
        for (const ang of probeAngles) {
          checkAborted();
          if (ang === 0) continue;
          const res = evalCandidate(cand, ang);
          if (res && (!bestForCand || res.score > bestForCand.score)) {
            bestForCand = { cand, score: res.score, similarity: res.sim, angleDeg: ang };
          }
        }
      }
      if (bestForCand) scored.push(bestForCand);
      if (idx % 3 === 0 || idx === candidates.length - 1) {
        onProgress?.({ stage: 'findViewportAnchor', completed: idx + 1, total: candidates.length });
      }
    }
    return scored;
  };

  let scoredCandidates = evaluateCandidateList(uniqueCandidates);

  // If no initial candidate could route without excessive detours, trigger in-situ candidate expansion
  if (scoredCandidates.length === 0 && !isExpanded && options.autoExpand !== false && viewportCenter) {
    const fallbackRawPoints = [];
    const cLat = viewportCenter[0];
    const cLng = viewportCenter[1];
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.cos(cLat * (Math.PI / 180));
    const viewHalfDiagM = haversineDistance([south, west], [north, east]) * 0.5;
    const radialDistsM = [viewHalfDiagM * 0.45, viewHalfDiagM * 0.9, viewHalfDiagM * 1.4];
    const radialAnglesDeg = [0, 45, 90, 135, 180, 225, 270, 315];

    for (const distM of radialDistsM) {
      for (const ang of radialAnglesDeg) {
        const rad = (ang * Math.PI) / 180;
        fallbackRawPoints.push([
          cLat + (distM * Math.cos(rad)) / mPerDegLat,
          cLng + (distM * Math.sin(rad)) / mPerDegLng,
        ]);
      }
    }
    if (Array.isArray(graph.nodeList)) {
      const connected = graph.nodeList.filter(
        (n) => graph.isNodeAllowedForTravelMode(n, travelMode) && (graph.adj.get(n.id)?.size || 0) >= 3
      );
      const step = Math.max(1, Math.floor(connected.length / 14));
      for (let k = 0; k < connected.length && fallbackRawPoints.length < 50; k += step) {
        fallbackRawPoints.push([connected[k].lat, connected[k].lng]);
      }
    }

    const fallbackCandidates = snapRawPoints(fallbackRawPoints);
    if (fallbackCandidates.length > 0) {
      coarseNodeCandidates = buildCoarseNodes(dLat * 0.6, dLng * 0.6);
      const fallbackScored = evaluateCandidateList(fallbackCandidates);
      if (fallbackScored.length > 0) {
        scoredCandidates = fallbackScored;
        uniqueCandidates = fallbackCandidates;
      }
    }
  }

  scoredCandidates.sort((a, b) => b.score - a.score);

  // Pass 2: Refine angle tolerance for top candidate locations
  if (probeAngles.length > 1 && scoredCandidates.length > 0) {
    const topPicks = scoredCandidates.slice(0, 3);
    for (let tIdx = 0; tIdx < topPicks.length; tIdx++) {
      checkAborted();
      const item = topPicks[tIdx];
      const baseScore = item.score;
      let bestAlt = null;
      for (const ang of probeAngles) {
        checkAborted();
        if (ang === item.angleDeg) continue;
        const res = evalCandidate(item.cand, ang);
        if (res && (!bestAlt || res.score > bestAlt.score)) {
          bestAlt = { score: res.score, sim: res.sim, ang };
        }
      }
      if (bestAlt && bestAlt.score > baseScore + 0.5) {
        item.score = bestAlt.score;
        item.similarity = bestAlt.sim;
        item.angleDeg = bestAlt.ang;
      }
      onProgress?.({ stage: 'findViewportAnchorRefine', completed: tIdx + 1, total: topPicks.length });
    }
    scoredCandidates.sort((a, b) => b.score - a.score);
  }

  const bestAnchor = scoredCandidates[0]?.cand || uniqueCandidates[0];
  const bestAngleDeg = scoredCandidates[0]?.angleDeg || 0;
  const bestScore = scoredCandidates[0]?.score ?? -Infinity;
  const bestSimilarity = scoredCandidates[0]?.similarity ?? 0;

  return {
    anchor: bestAnchor,
    angleDeg: bestAngleDeg,
    similarity: bestSimilarity,
    score: bestScore,
    candidatesCount: uniqueCandidates.length,
    rankedCandidates: scoredCandidates.slice(0, 6),
    searchExpanded: isExpanded,
  };
}
