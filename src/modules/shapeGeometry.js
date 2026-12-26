/**
 * Mapping Elf — Shared Shape Geometry & Similarity Metrics
 *
 * Pure geometry helpers shared by shapeLayeredSolver.js and
 * shapeRoutePlanner.js so the dependency DAG stays acyclic:
 *   utils.js -> shapeGeometry.js -> shapeLayeredSolver.js -> shapeRoutePlanner.js
 */
import { haversineDistance, totalDistance } from './utils.js';

const M_PER_DEG_LAT = 111320;

/**
 * Clean a raw freehand stroke ([[x, y], ...] canvas pixels) and resample it as
 * a closed ring of `n` points evenly spaced along its arc length. The implicit
 * closing segment (last -> first) is included in the arc length.
 */
export function resampleClosedStroke(rawPoints, n = 96) {
  if (!Array.isArray(rawPoints) || n < 3) return null;
  const pts = [];
  for (const p of rawPoints) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const prev = pts[pts.length - 1];
    if (prev && Math.abs(prev[0] - p[0]) < 1e-6 && Math.abs(prev[1] - p[1]) < 1e-6) continue;
    pts.push([p[0], p[1]]);
  }
  if (pts.length < 3) return null;

  const ringLen = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + ringLen(pts[i - 1], pts[i]));
  const total = cum[pts.length - 1] + ringLen(pts[pts.length - 1], pts[0]);
  if (!(total > 0)) return null;

  const out = [];
  const step = total / n;
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const target = k * step;
    while (seg < pts.length - 1 && cum[seg + 1] < target) seg++;
    const a = pts[seg];
    const b = seg < pts.length - 1 ? pts[seg + 1] : pts[0];
    const segStart = cum[seg];
    const segSpan = (seg < pts.length - 1 ? cum[seg + 1] : total) - segStart || 1;
    const t = Math.min(1, Math.max(0, (target - segStart) / segSpan));
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/**
 * Compute normalized [tStart, tEnd] arc-length intervals in [0, 1] for
 * inter-stroke jumps (and the closing jump) when multiple strokes are chained.
 */
export function strokesToConnectorIntervals(strokes) {
  if (!Array.isArray(strokes) || strokes.length <= 1) return null;
  const cleanedStrokes = [];
  const flat = [];
  for (const stroke of strokes) {
    if (!Array.isArray(stroke)) continue;
    const pts = [];
    for (const p of stroke) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      const prevFlat = flat.length > 0 ? flat[flat.length - 1] : null;
      if (prevFlat && Math.abs(prevFlat[0] - p[0]) < 1e-6 && Math.abs(prevFlat[1] - p[1]) < 1e-6) continue;
      const pt = [p[0], p[1]];
      pts.push(pt);
      flat.push(pt);
    }
    if (pts.length > 0) cleanedStrokes.push(pts);
  }
  if (cleanedStrokes.length <= 1 || flat.length < 3) return null;

  const segLen = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const cum = [0];
  for (let i = 1; i < flat.length; i++) cum.push(cum[i - 1] + segLen(flat[i - 1], flat[i]));
  const total = cum[flat.length - 1] + segLen(flat[flat.length - 1], flat[0]);
  if (!(total > 0)) return null;

  const intervals = [];
  let cursor = 0;
  for (let s = 0; s < cleanedStrokes.length; s++) {
    const endIdx = cursor + cleanedStrokes[s].length - 1;
    const startArc = cum[endIdx];
    const endArc = s < cleanedStrokes.length - 1 ? cum[endIdx + 1] : total;
    if (endArc - startArc > 1e-6) {
      intervals.push([startArc / total, endArc / total]);
    }
    cursor = endIdx + 1;
  }
  intervals.sort((a, b) => a[0] - b[0]);
  return intervals.length > 0 ? intervals : null;
}

/** Local equirectangular projector centred on the ring centroid ([lat,lng] -> [xM, yM]). */
export function ringProjector(ring) {
  const clat = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const clng = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const cosLat = Math.max(0.01, Math.cos((clat * Math.PI) / 180));
  return ([lat, lng]) => [(lng - clng) * M_PER_DEG_LAT * cosLat, (lat - clat) * M_PER_DEG_LAT];
}

/** Min distance (m) from XY point p to XY segment ab. */
export function pointSegDistXY(p, a, b) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const apx = p[0] - a[0];
  const apy = p[1] - a[1];
  const len2 = abx * abx + aby * aby;
  const u = len2 > 0 ? Math.max(0, Math.min(1, (apx * abx + apy * aby) / len2)) : 0;
  return Math.hypot(apx - u * abx, apy - u * aby);
}

/** Cumulative arc lengths: cum[i] = metres from vertex 0 to vertex i; total includes closing leg. */
export function ringArcMetrics(ring) {
  const cum = [0];
  for (let i = 1; i < ring.length; i++) cum.push(cum[i - 1] + haversineDistance(ring[i - 1], ring[i]));
  const total = cum[ring.length - 1] + haversineDistance(ring[ring.length - 1], ring[0]);
  return { cum, total };
}

/**
 * Shared point-to-segment deviation computation used by both
 * ringRouteDeviation() and shapeSimilarity().
 */
function computeSegmentDeviations(ring, routeCoords, options = {}) {
  const ringProj = ringProjector(ring);
  const ringXY = ring.map(ringProj);
  const routeXY = routeCoords.map(ringProj);

  let ringPerimM = 0;
  let sumRadius = 0;
  for (let i = 0; i < ringXY.length; i++) {
    const a = ringXY[i];
    const b = ringXY[(i + 1) % ringXY.length];
    ringPerimM += Math.hypot(b[0] - a[0], b[1] - a[1]);
    sumRadius += Math.hypot(a[0], a[1]);
  }
  const meanRadiusM = sumRadius / ringXY.length;

  const connMask =
    Array.isArray(ring.connectorSegments) && ring.connectorSegments.length === ringXY.length
      ? ring.connectorSegments
      : null;
  const ringN = ringXY.length;
  const CONN_WEIGHT = 0.15;

  let ringToRouteMaxM = 0;
  let allRingToRouteMaxM = 0;
  let hasNonConnRing = false;
  let sumRing = 0;
  let sumSqRing = 0;
  let weightRing = 0;
  for (let idx = 0; idx < ringN; idx++) {
    const q = ringXY[idx];
    let best = Infinity;
    for (let i = 0; i < routeXY.length - 1; i++) {
      const d = pointSegDistXY(q, routeXY[i], routeXY[i + 1]);
      if (d < best) best = d;
    }
    const isConnVertex = connMask
      ? Boolean(connMask[(idx - 1 + ringN) % ringN] && connMask[idx])
      : false;
    const w = isConnVertex ? CONN_WEIGHT : 1;
    if (best > allRingToRouteMaxM) allRingToRouteMaxM = best;
    if (!isConnVertex) {
      hasNonConnRing = true;
      if (best > ringToRouteMaxM) ringToRouteMaxM = best;
    }
    sumRing += w * best;
    sumSqRing += w * best * best;
    weightRing += w;
  }
  if (!hasNonConnRing) ringToRouteMaxM = allRingToRouteMaxM;
  const denomRing = weightRing > 0 ? weightRing : ringN;
  const meanRingToRoute = sumRing / denomRing;
  const rmsRingToRoute = Math.sqrt(sumSqRing / denomRing);

  let routeToRingMaxM = 0;
  let allRouteToRingMaxM = 0;
  let hasNonConnRoute = false;
  let meanRouteToRing = 0;
  let rmsRouteToRing = 0;
  if (options.bidirectional) {
    let evalRouteXY = routeXY;
    if (options.densifyRoute && routeXY.length >= 2) {
      let routePerimM = 0;
      for (let i = 0; i < routeXY.length - 1; i++) {
        routePerimM += Math.hypot(routeXY[i + 1][0] - routeXY[i][0], routeXY[i + 1][1] - routeXY[i][1]);
      }
      const baseStep = Math.max(15, ringPerimM / 96);
      const maxPts = 360;
      const stepM = routePerimM > 0 ? Math.max(baseStep, routePerimM / Math.max(1, maxPts - routeXY.length)) : baseStep;
      const densified = [routeXY[0]];
      for (let i = 0; i < routeXY.length - 1; i++) {
        const a = routeXY[i];
        const b = routeXY[i + 1];
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (segLen > stepM && densified.length < maxPts) {
          const remainingBudget = maxPts - densified.length - (routeXY.length - 2 - i);
          const subs = Math.max(1, Math.min(remainingBudget, Math.ceil(segLen / stepM)));
          for (let s = 1; s < subs; s++) {
            const f = s / subs;
            densified.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
          }
        }
        densified.push(b);
      }
      evalRouteXY = densified;
    }

    let sumRoute = 0;
    let sumSqRoute = 0;
    let weightRoute = 0;
    for (const q of evalRouteXY) {
      let best = Infinity;
      let bestSegIdx = 0;
      for (let i = 0; i < ringN; i++) {
        const a = ringXY[i];
        const b = ringXY[(i + 1) % ringN];
        const d = pointSegDistXY(q, a, b);
        if (d < best) {
          best = d;
          bestSegIdx = i;
        }
      }
      const isConnSeg = connMask ? Boolean(connMask[bestSegIdx]) : false;
      const w = isConnSeg ? CONN_WEIGHT : 1;
      if (best > allRouteToRingMaxM) allRouteToRingMaxM = best;
      if (!isConnSeg) {
        hasNonConnRoute = true;
        if (best > routeToRingMaxM) routeToRingMaxM = best;
      }
      sumRoute += w * best;
      sumSqRoute += w * best * best;
      weightRoute += w;
    }
    if (!hasNonConnRoute) routeToRingMaxM = allRouteToRingMaxM;
    const denomRoute = weightRoute > 0 ? weightRoute : evalRouteXY.length;
    meanRouteToRing = sumRoute / denomRoute;
    rmsRouteToRing = Math.sqrt(sumSqRoute / denomRoute);
  }

  const maxM = options.bidirectional ? Math.max(ringToRouteMaxM, routeToRingMaxM) : ringToRouteMaxM;
  const meanM = options.bidirectional ? (meanRingToRoute + meanRouteToRing) / 2 : meanRingToRoute;
  return {
    meanRingToRoute,
    rmsRingToRoute,
    ringToRouteMaxM,
    meanRouteToRing,
    rmsRouteToRing,
    routeToRingMaxM,
    maxM,
    meanM,
    meanRadiusM,
  };
}

/**
 * Directed (or bidirectional) point-to-segment deviation of the routed polyline
 * from the drawn ring, in metres.
 */
export function ringRouteDeviation(ring, routeCoords, options = {}) {
  if (!Array.isArray(ring) || ring.length < 3) {
    return { maxM: 0, meanM: 0, ringToRouteMaxM: 0, routeToRingMaxM: 0 };
  }
  if (!Array.isArray(routeCoords) || routeCoords.length < 2) {
    return { maxM: Infinity, meanM: Infinity, ringToRouteMaxM: Infinity, routeToRingMaxM: Infinity };
  }
  const m = computeSegmentDeviations(ring, routeCoords, { bidirectional: Boolean(options.bidirectional) });
  return {
    maxM: m.maxM,
    meanM: m.meanM,
    ringToRouteMaxM: m.ringToRouteMaxM,
    routeToRingMaxM: m.routeToRingMaxM,
  };
}

/**
 * Detect out-and-back spurs on a routed polyline.
 */
export function detectRouteSpurs(coords, options = {}) {
  const corridorM = options.corridorM ?? 25;
  const minLengthM = options.minLengthM ?? 40;
  if (!Array.isArray(coords) || coords.length < 5) return [];
  const spurs = [];
  let lastSpurEnd = -1;
  let i = 1;
  while (i < coords.length - 1) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const next = coords[i + 1];
    const v1Lat = curr[0] - prev[0];
    const v1Lng = curr[1] - prev[1];
    const v2Lat = next[0] - curr[0];
    const v2Lng = next[1] - curr[1];
    const isReversal = (v1Lat * v2Lat + v1Lng * v2Lng) <= 0;

    if (isReversal && haversineDistance(prev, next) < corridorM) {
      let k = 1;
      while (i - 1 - k > lastSpurEnd && i + 1 + k < coords.length
        && haversineDistance(coords[i - 1 - k], coords[i + 1 + k]) < corridorM) k++;
      const start = i - k;
      const end = Math.min(coords.length - 1, i + k);
      const junction = Math.max(0, start - 1);
      let lengthM = 0;
      for (let j = junction; j < i; j++) lengthM += haversineDistance(coords[j], coords[j + 1]);
      const tipDisplacementM = haversineDistance(coords[junction], curr);
      if (lengthM >= minLengthM && tipDisplacementM >= minLengthM * 0.5) {
        spurs.push({ start, end, tip: i, junction, lengthM });
        lastSpurEnd = end;
        i = end + 1;
        continue;
      }
    }
    i++;
  }
  return spurs;
}

/** Min distance (m) from a point to the closed ring's polyline. */
function distToRingM(ring, point) {
  const proj = ringProjector(ring);
  const p = proj(point);
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = proj(ring[i]);
    const b = proj(ring[(i + 1) % ring.length]);
    const d = pointSegDistXY(p, a, b);
    if (d < best) best = d;
  }
  return best;
}

/** Spurs whose tip wanders further than `offShapeM` from the target ring. */
export function offShapeRouteSpurs(coords, ring, options = {}) {
  const offShapeM = options.offShapeM ?? 50;
  if (!Array.isArray(ring) || ring.length < 3) return [];
  return detectRouteSpurs(coords, options)
    .map((s) => ({ ...s, tipDistM: distToRingM(ring, coords[s.tip]) }))
    .filter((s) => s.tipDistM > offShapeM);
}

/** Total one-way length (m) of the given spurs. */
export function totalSpurLengthM(spurs) {
  return (spurs || []).reduce((s, x) => s + x.lengthM, 0);
}

/** Copy of the route with the given spur spans collapsed to their junction vertices. */
export function trimRouteSpurs(coords, spurs) {
  if (!Array.isArray(spurs) || !spurs.length) return coords;
  const out = [];
  let cursor = 0;
  for (const s of spurs) {
    for (let i = cursor; i <= s.junction; i++) out.push(coords[i]);
    cursor = s.end + 1;
  }
  for (let i = cursor; i < coords.length; i++) out.push(coords[i]);
  return out.length >= 2 ? out : coords;
}

/**
 * Similarity between the planned route and the drawn target ring, as 0..1.
 * Uses bidirectional point-to-segment Chamfer + RMS sharing the exact same
 * projection/distance math as ringRouteDeviation(), with arc-length route
 * densification so sparse straight road segments carry no systematic bias.
 */
export function shapeSimilarity(routeCoords, ring) {
  if (!Array.isArray(routeCoords) || routeCoords.length < 2) return 0;
  if (!Array.isArray(ring) || ring.length < 3) return 0;

  const metrics = computeSegmentDeviations(ring, routeCoords, {
    bidirectional: true,
    densifyRoute: true,
  });
  const meanRadius = metrics.meanRadiusM;
  if (!(meanRadius > 0)) return 0;

  const effectiveAtoB = 0.5 * metrics.meanRouteToRing + 0.5 * metrics.rmsRouteToRing;
  const effectiveBtoA = 0.5 * metrics.meanRingToRoute + 0.5 * metrics.rmsRingToRoute;
  const d = 0.5 * (effectiveAtoB + effectiveBtoA);
  let sim = Math.max(0, Math.min(1, 1 - d / meanRadius));

  const spurs = offShapeRouteSpurs(routeCoords, ring);
  const spurM = totalSpurLengthM(spurs) * 2;
  const routeLen = totalDistance(routeCoords);
  if (routeLen > 0 && spurM > 0) {
    const spurRatio = Math.min(1, spurM / routeLen);
    sim *= (1 - spurRatio * 0.8);
  }

  const maxDev = metrics.maxM;
  if (maxDev > 0.4 * meanRadius) {
    const excessRatio = maxDev / meanRadius - 0.4;
    sim *= Math.max(0.05, 1 - Math.min(0.85, excessRatio * 0.6));
  }

  return Math.max(0, Math.min(1, sim));
}

/**
 * Detects if a routed navigation leg between two adjacent setting points is far
 * greater than their Euclidean/straight-line distance (e.g. crossing an uncrossable
 * barrier, river without bridge, or entering highway interchange detours).
 */
export function isExcessiveLegDetour(straightDistM, routeDistM, options = {}) {
  if (!(routeDistM > 0) || !(straightDistM > 0)) return false;
  const excess = routeDistM - straightDistM;
  if (excess <= 0) return false;

  // Normal short neighborhood street turns (< 250m route distance and < 180m excess)
  // are standard city block walking paths, not excessive highway or physical barrier detours.
  if (routeDistM < 250 && excess < 180) return false;

  const maxRatio = options.maxRatio ?? 3.2;
  const minExcessM = options.minExcessM ?? 250;
  const ratio = routeDistM / straightDistM;

  if (ratio > maxRatio && excess > minExcessM) return true;
  if (ratio >= 5.0 && excess > 180) return true;
  if (excess > 500 && ratio > 2.2) return true;

  return false;
}

/** Fraction of route segments that are traversed more than once. */
export function routeOverlapRatio(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return 0;
  const segSet = new Set();
  let totalSegs = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = `${coords[i][0].toFixed(5)},${coords[i][1].toFixed(5)}`;
    const b = `${coords[i + 1][0].toFixed(5)},${coords[i + 1][1].toFixed(5)}`;
    if (a === b) continue;
    totalSegs++;
    segSet.add(a < b ? `${a}_${b}` : `${b}_${a}`);
  }
  return totalSegs > 0 ? Math.max(0, 1 - segSet.size / totalSegs) : 0;
}
