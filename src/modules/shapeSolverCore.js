/**
 * Mapping Elf — Shape Solver Core
 *
 * Pure ESM action handlers shared by the Web Worker entry point
 * (shapeSolver.worker.js) and the in-process fallback in shapeSolverClient.js.
 * No DOM or `window` references.
 */
import { RoadNetworkGraph, GPSArtOptimizer } from './gpsArtOptimizer.js';
import {
  strokeToLatLngRing,
  shapeSimilarity,
  ringRouteDeviation,
  routeOverlapRatio,
} from './shapeRoutePlanner.js';
import { findOptimalViewportAnchor } from './shapeViewportSearch.js';
import {
  solveShapeRoute,
  scoreShapeRingCoarse,
  waypointsFromSolvedPath,
  collectNodesInBounds,
} from './shapeLayeredSolver.js';
import { totalDistance } from './utils.js';

const MAX_GRAPHS = 6;
const COARSE_PAD_M = 1000;
const RING_PAD_M = 1000;
const DETOUR_GUESS = 1.18;

function createAbortError() {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

function formatGraphMeta(graphId, graph, fromCache) {
  return {
    graphId,
    isRealOsm: Boolean(graph.isRealOsm),
    nodeCount: graph.nodes.size,
    travelMode: graph.travelMode,
    fromCache,
  };
}

export function createShapeSolverHandlers() {
  const graphs = new Map();
  const graphToId = new WeakMap();
  let nextGraphNum = 1;

  function touchGraph(graphId, graph) {
    if (graphs.has(graphId)) {
      graphs.delete(graphId);
    }
    graphs.set(graphId, graph);
    if (graphs.size > MAX_GRAPHS) {
      const oldestKey = graphs.keys().next().value;
      graphs.delete(oldestKey);
    }
  }

  function requireGraph(graphId) {
    if (!graphId || !graphs.has(graphId)) {
      throw new Error(`Graph handle not found: ${graphId}`);
    }
    const graph = graphs.get(graphId);
    touchGraph(graphId, graph);
    return graph;
  }

  return {
    async loadGraph(payload = {}, ctx = {}) {
      const {
        graphId,
        centerLatLon,
        distM,
        mode,
        anchorGeo,
        useFallbackGraph,
        timeoutMs,
      } = payload;

      const normMode = mode ? RoadNetworkGraph._normalizeTravelMode(mode) : null;
      if (graphId && graphs.has(graphId)) {
        const cached = graphs.get(graphId);
        if (!normMode || cached.travelMode === normMode) {
          touchGraph(graphId, cached);
          return formatGraphMeta(graphId, cached, true);
        }
      }

      const graph = await RoadNetworkGraph.fromOsm(centerLatLon, distM, mode, {
        anchorGeo,
        useFallbackGraph: Boolean(useFallbackGraph),
        timeoutMs,
        signal: ctx?.signal,
      });

      let resolvedId = graphToId.get(graph);
      if (!resolvedId) {
        resolvedId = `g${nextGraphNum++}`;
        graphToId.set(graph, resolvedId);
      }
      touchGraph(resolvedId, graph);

      return formatGraphMeta(resolvedId, graph, false);
    },

    async screenFixedAnchor(payload = {}, ctx = {}) {
      const {
        graphId,
        strokePts,
        anchor,
        targetM,
        probeAngles = [],
        probePhases = [],
        direction = 'any',
        strokes = null,
        travelMode = 'foot',
        bounds = {},
      } = payload;

      const graph = requireGraph(graphId);
      const { minLat, maxLat, minLng, maxLng } = bounds;
      const swXY = graph.geoToXy(minLat, minLng);
      const neXY = graph.geoToXy(maxLat, maxLng);
      const coarseNodeCandidates = collectNodesInBounds(graph, {
        minX: Math.min(swXY[0], neXY[0]) - COARSE_PAD_M,
        minY: Math.min(swXY[1], neXY[1]) - COARSE_PAD_M,
        maxX: Math.max(swXY[0], neXY[0]) + COARSE_PAD_M,
        maxY: Math.max(swXY[1], neXY[1]) + COARSE_PAD_M,
      });

      const probePairs = [];
      for (const candAngle of probeAngles) {
        for (const startFraction of probePhases) {
          probePairs.push({ candAngle, startFraction });
        }
      }

      const scoredAngles = [];
      for (let i = 0; i < probePairs.length; i++) {
        if (ctx?.signal?.aborted) throw createAbortError();
        const { candAngle, startFraction } = probePairs[i];
        const ring = strokeToLatLngRing(strokePts, anchor, targetM / 1.22, {
          rotationDeg: candAngle,
          direction,
          startFraction,
          strokes,
        });
        if (ring) {
          const coarse = scoreShapeRingCoarse(graph, ring, {
            travelMode,
            nodeCandidates: coarseNodeCandidates,
          });
          if (coarse) {
            scoredAngles.push({ angleDeg: candAngle, startFraction, score: coarse.score });
          }
        }
        if (i % 4 === 0 || i === probePairs.length - 1) {
          ctx?.onProgress?.({
            stage: 'screenFixedAnchor',
            completed: i + 1,
            total: probePairs.length,
          });
        }
      }

      scoredAngles.sort((a, b) => b.score - a.score);
      return { scoredAngles };
    },

    async findViewportAnchor(payload = {}, ctx = {}) {
      const {
        graphId,
        viewportBounds,
        viewportCenter,
        strokePts,
        targetM,
        options,
      } = payload;

      const graph = requireGraph(graphId);
      return findOptimalViewportAnchor({
        viewportBounds,
        viewportCenter,
        strokePts,
        targetM,
        graph,
        optimizer: new GPSArtOptimizer(graph),
        options: {
          ...(options || {}),
          onProgress: ctx?.onProgress,
          signal: ctx?.signal,
        },
      });
    },

    async solveLayered(payload = {}, ctx = {}) {
      const {
        graphId,
        strokePts,
        anchor,
        targetM,
        rotationDeg = 0,
        startFraction = null,
        strokes = null,
        trimSpurs = true,
        initialScaleM = null,
        travelMode = 'foot',
        direction = 'any',
        bucketTargetM = null,
        startNodeCandidates = null,
        maxBuckets = null,
      } = payload;

      const graph = requireGraph(graphId);
      if (!anchor || !(targetM > 0)) {
        return { ok: false, reason: 'invalid-input' };
      }

      let scaled = initialScaleM && initialScaleM > 0 ? initialScaleM : targetM / DETOUR_GUESS;
      let prevScale = null;
      let prevLen = null;
      let best = null;
      let iterations = 0;
      let lastReason = 'no-corridor';

      // Outer secant-method scale loop (up to 4 attempts) keeps λ >= 0 so mileage
      // is matched by scaling the shape rather than snaking inside the corridor.
      for (let attempt = 0; attempt < 4; attempt++) {
        if (ctx?.signal?.aborted) throw createAbortError();
        ctx?.onProgress?.({
          stage: 'solveAttempt',
          attempt: attempt + 1,
          total: 4,
          progress: 0.12 + attempt * 0.2,
        });

        const candidateRing = strokeToLatLngRing(strokePts, anchor, scaled, {
          rotationDeg,
          direction,
          startFraction,
          strokes,
        });
        if (!candidateRing) {
          return { ok: false, reason: 'invalid-ring' };
        }

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const [la, ln] of candidateRing) {
          const [x, y] = graph.geoToXy(la, ln);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const nodeCandidates = collectNodesInBounds(graph, {
          minX: minX - RING_PAD_M,
          minY: minY - RING_PAD_M,
          maxX: maxX + RING_PAD_M,
          maxY: maxY + RING_PAD_M,
        });

        const solveOpts = {
          targetLengthM: targetM,
          travelMode,
          nodeCandidates,
          trimSpurs,
        };
        if (Number.isFinite(bucketTargetM) && bucketTargetM > 0) solveOpts.bucketTargetM = bucketTargetM;
        if (Number.isFinite(startNodeCandidates) && startNodeCandidates > 0) solveOpts.startNodeCandidates = startNodeCandidates;
        if (Number.isFinite(maxBuckets) && maxBuckets > 0) solveOpts.maxBuckets = maxBuckets;

        const solved = solveShapeRoute(graph, candidateRing, solveOpts);
        if (!solved.ok) {
          lastReason = solved.reason;
          if (attempt === 0) {
            scaled *= 0.8;
            continue;
          }
          if (prevScale != null && Math.abs(scaled - prevScale) > 1) {
            scaled = 0.5 * (scaled + prevScale);
            continue;
          }
          break;
        }

        iterations++;
        const err = Math.abs(solved.lengthM - targetM) / targetM;
        const candBest = { ring: candidateRing, res: solved, scaled, err };
        if (!best) {
          best = candBest;
        } else if (err <= 0.03 && (best.err > 0.03 || solved.similarity > best.res.similarity)) {
          best = candBest;
        } else if (best.err > 0.03 && Math.abs(solved.lengthM - targetM) < Math.abs(best.res.lengthM - targetM)) {
          best = candBest;
        }
        if (err <= 0.03) break;

        let nextScale;
        if (prevScale != null && Math.abs(scaled - prevScale) > 1) {
          const slope = (solved.lengthM - prevLen) / (scaled - prevScale);
          if (slope > 0.25 && slope < 4.0) {
            nextScale = scaled + (targetM - solved.lengthM) / slope;
          } else {
            nextScale = scaled * (targetM / Math.max(1, solved.lengthM));
          }
        } else {
          nextScale = scaled * (targetM / Math.max(1, solved.lengthM));
        }
        nextScale = Math.max(scaled * 0.55, Math.min(scaled * 1.8, nextScale));
        nextScale = Math.max(targetM * 0.35, Math.min(targetM * 2.5, nextScale));
        prevScale = scaled;
        prevLen = solved.lengthM;
        if (Math.abs(nextScale - scaled) / Math.max(1, scaled) < 0.005) break;
        scaled = nextScale;
      }

      if (!best) {
        return { ok: false, reason: lastReason };
      }

      const { ring, res, scaled: optScaled } = best;
      ctx?.onProgress?.({ stage: 'metrics', progress: 0.9 });

      const coords = res.routeCoordsGeo;
      const wps = waypointsFromSolvedPath(graph, coords, { maxCount: 28, minCount: 6 });
      if (wps.length < 3) {
        return { ok: false, reason: 'few-waypoints' };
      }
      wps[0] = [anchor[0], anchor[1]];

      const plainRing = ring.map((p) => [p[0], p[1]]);
      const actual = totalDistance(coords);
      const similarityPct = Math.round(shapeSimilarity(coords, ring) * 100);
      const maxDevM = Math.round(ringRouteDeviation(ring, coords, { bidirectional: true }).maxM);
      const overlapRatio = routeOverlapRatio(coords);
      const lenErr = Math.abs(actual - targetM) / targetM;

      return {
        ok: true,
        solution: {
          routedGeometryGeo: coords,
          targetGeometryGeo: plainRing,
          actualLengthM: actual,
          overlapRatio,
          optimalScaleM: optScaled,
          optimalAngleDeg: rotationDeg,
          optimalStartFraction: startFraction ?? 0,
          objectiveScore: (100 - similarityPct) * 3.5 + lenErr * 180 + overlapRatio * 240,
          similarityPct,
          maxDevM,
          meanDevM: Math.round(res.meanDevM),
          spurTrimmedM: Math.round(res.spurTrimmedM || 0),
          keyWaypoints: wps,
          ts: [],
          ring: plainRing,
          iteration: iterations,
          travelMode,
          direction,
          solver: 'layered',
          lambda: res.lambda,
          bucketCount: res.bucketCount,
          corridorRadiusM: res.corridorRadiusM,
          stateCount: res.stateCount,
          solveCount: res.solveCount,
        },
      };
    },
  };
}
