/**
 * Mapping Elf — Layered Shape Route Solver (shapeLayeredSolver.js)
 *
 * Replaces the "航點 + 逐段弦走廊 A*" heuristic with a single global
 * shortest-path solve on the product graph  G' = G_road × P,  where P is the
 * drawn shape's arc length discretised into K progress buckets.
 *
 *   state       (v, k)            v = road node, k = shape progress bucket
 *   transition  (u,k) -> (v,k')   along road edge u->v of length L,  k <= k' <= k+Δ
 *
 * Pure module: takes an already-fetched RoadNetworkGraph; no DOM, no fetch.
 * Everything runs in the graph's local planar XY metres — graph.geoToXy /
 * graph.xyToGeo are the only geo boundary.
 */
import {
  resampleClosedStroke,
  ringRouteDeviation,
  shapeSimilarity,
  detectRouteSpurs,
  totalSpurLengthM,
  trimRouteSpurs,
} from './shapeGeometry.js';
import { totalDistance } from './utils.js';

export const LAYERED_DEFAULTS = {
  bucketTargetM: 72,          // nominal shape arc length per progress bucket
  minBuckets: 24,
  maxBuckets: 192,
  corridorRadiusM: null,      // null -> block-aware max(0.9 × bucketLen, blockFloor)
  corridorScale: 1,           // retry multiplier applied to the derived radius
  deltaMax: 2,                // max buckets a single transition may advance
  weightShape: 2.6,           // deviation from the sub-arc, normalised by corridor radius
  weightDir: 0.65,            // 1 - cos(edge, chord/tangent)
  weightSkip: 6.0,            // shape arc covered without road travel
  weightBacktrack: 3.0,       // multiplicative penalty for immediate A->B->A across buckets
  backtrackPenaltyM: 80,      // fixed penalty (m-equivalent) for immediate A->B->A
  connectorWeightScale: 0.15, // weightScale applied to inter-stroke connector segments
  // λ scales edge length against fidelity. Keeping λ >= 0 forbids zero-cost
  // mileage that would snake inside the corridor just to pad distance.
  lambdaMin: 0,
  lambdaMax: 3.0,
  bisectSolves: 4,
  lengthTolerance: 0.03,
  startNodeCandidates: 5,
  adaptiveBuckets: true,
  trimSpurs: true,
  allowDeadEnds: false,       // 2-core only: a spur then needs the same edge twice
  nodeCandidates: null,       // pre-filtered node list (see collectNodesInBounds)
  corridorAttempts: null,     // optional custom widening schedule
  maxStates: 600000,
  travelMode: 'foot',
  targetLengthM: 0,
};

const DEFAULT_CORRIDOR_ATTEMPTS = [
  { scale: 1 },
  { scale: 1.6 },
  { scale: 2.5 },
  { scale: 3.6 },
  { scale: 2.5, allowDeadEnds: true },
];

const COARSE_CORRIDOR_ATTEMPTS = [
  { scale: 1 },
  { scale: 1.8 },
  { scale: 2.6, allowDeadEnds: true },
];

/** Binary min-heap over (stateIndex, priority) using parallel typed arrays. */
class StateHeap {
  constructor(capacity = 4096) {
    this.ids = new Int32Array(Math.max(16, capacity));
    this.pri = new Float64Array(Math.max(16, capacity));
    this.n = 0;
  }

  get size() {
    return this.n;
  }

  clear() {
    this.n = 0;
  }

  push(id, pri) {
    if (this.n === this.ids.length) {
      const ids = new Int32Array(this.n * 2);
      const prs = new Float64Array(this.n * 2);
      ids.set(this.ids);
      prs.set(this.pri);
      this.ids = ids;
      this.pri = prs;
    }
    let i = this.n++;
    this.ids[i] = id;
    this.pri[i] = pri;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.pri[parent] <= this.pri[i]) break;
      this._swap(parent, i);
      i = parent;
    }
  }

  pop() {
    if (this.n === 0) return -1;
    const top = this.ids[0];
    this.n--;
    if (this.n > 0) {
      this.ids[0] = this.ids[this.n];
      this.pri[0] = this.pri[this.n];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.n && this.pri[l] < this.pri[m]) m = l;
        if (r < this.n && this.pri[r] < this.pri[m]) m = r;
        if (m === i) break;
        this._swap(m, i);
        i = m;
      }
    }
    return top;
  }

  _swap(a, b) {
    const id = this.ids[a];
    const pr = this.pri[a];
    this.ids[a] = this.ids[b];
    this.pri[a] = this.pri[b];
    this.ids[b] = id;
    this.pri[b] = pr;
  }
}

/** Min distance from (px, py) to segment a->b, all in planar metres. */
function pointSegDist(px, py, a, b) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const apx = px - a[0];
  const apy = py - a[1];
  const len2 = abx * abx + aby * aby;
  const u = len2 > 0 ? Math.max(0, Math.min(1, (apx * abx + apy * aby) / len2)) : 0;
  return Math.hypot(apx - u * abx, apy - u * aby);
}

/** First index in the ascending Int32Array `arr` whose value is >= value. */
function lowerBound(arr, value) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function turnAngleDeg(prev, curr, next) {
  const v1x = curr[0] - prev[0];
  const v1y = curr[1] - prev[1];
  const v2x = next[0] - curr[0];
  const v2y = next[1] - curr[1];
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (!(n1 > 1e-6) || !(n2 > 1e-6)) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function isSyntheticSubNodeId(id) {
  return typeof id === 'string' && id.startsWith('sub_');
}

/**
 * Estimate median real street-block edge length (metres) around the candidate
 * nodes. Walks through synthetic degree-2 `sub_*` chains inserted by
 * RoadNetworkGraph.densifyEdges() so densification does not flatten the median.
 */
function estimateMedianEdgeLen(graph, nodeSource) {
  const MAX_SAMPLES = 400;
  const lengths = [];
  const seenEdges = new Set();
  const iter = Array.isArray(nodeSource) && nodeSource.length > 0
    ? nodeSource
    : [...graph.nodes.values()];
  const step = Math.max(1, Math.floor(iter.length / 250));

  for (let idx = 0; idx < iter.length && lengths.length < MAX_SAMPLES; idx += step) {
    const node = iter[idx];
    if (!node || isSyntheticSubNodeId(node.id)) continue;
    const nbrs = graph.adj.get(node.id);
    if (!nbrs) continue;
    for (const [v, w] of nbrs.entries()) {
      if (lengths.length >= MAX_SAMPLES) break;
      const key = String(node.id) < String(v) ? `${node.id}_${v}` : `${v}_${node.id}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);

      let total = w > 0 ? w : 0;
      let prevId = node.id;
      let currId = v;
      let hops = 0;
      while (isSyntheticSubNodeId(currId) && hops < 16) {
        const cn = graph.adj.get(currId);
        if (!cn || cn.size !== 2) break;
        let nextId = null;
        let nextW = 0;
        for (const [nv, nw] of cn.entries()) {
          if (nv !== prevId) {
            nextId = nv;
            nextW = nw > 0 ? nw : 0;
            break;
          }
        }
        if (nextId == null) break;
        total += nextW;
        prevId = currId;
        currId = nextId;
        hops++;
      }
      if (total > 1) lengths.push(total);
    }
  }

  if (lengths.length === 0) return 0;
  lengths.sort((a, b) => a - b);
  return lengths[lengths.length >> 1];
}

/** Map uniform buckets onto the optional connectorSegments boolean mask. */
function mapUniformConnectors(K, connectorSegments) {
  const isConnector = new Uint8Array(K);
  if (!connectorSegments || connectorSegments.length === 0) return isConnector;
  const n = connectorSegments.length;
  for (let k = 0; k < K; k++) {
    const idx = Math.floor(((k + 0.5) / K) * n) % n;
    if (connectorSegments[idx]) isConnector[k] = 1;
  }
  return isConnector;
}

/**
 * Build progress bucket vertices using closed-ring RDP keypoints so corners
 * receive tighter sampling and straight segments receive fewer buckets.
 * Always preserves connector boundary vertices so multi-stroke jump spans stay exact.
 */
function buildAdaptiveFieldPoints(ringXY, perimM, opt, connectorSegments) {
  const n = ringXY.length;
  const targetK = Math.max(opt.minBuckets, Math.min(opt.maxBuckets, Math.round(perimM / opt.bucketTargetM)));
  if (opt.adaptiveBuckets === false || n < 6) {
    const fieldPts = resampleClosedStroke(ringXY, targetK);
    if (!fieldPts) return null;
    return { fieldPts, isConnector: mapUniformConnectors(fieldPts.length, connectorSegments) };
  }

  const hasConn = Array.isArray(connectorSegments) && connectorSegments.length === n;

  // Mandatory vertices: anchor (0), farthest vertex from 0, and connector transitions.
  const mandatorySet = new Set([0]);
  let farIdx = 0;
  let farD = -1;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(ringXY[i][0] - ringXY[0][0], ringXY[i][1] - ringXY[0][1]);
    if (d > farD) {
      farD = d;
      farIdx = i;
    }
    if (hasConn && Boolean(connectorSegments[i]) !== Boolean(connectorSegments[i - 1])) {
      mandatorySet.add(i);
    }
  }
  if (farIdx > 0) mandatorySet.add(farIdx);
  const mandatory = [...mandatorySet].sort((a, b) => a - b);

  const runRdp = (tol) => {
    const keep = new Uint8Array(n);
    for (const idx of mandatory) keep[idx] = 1;
    for (let m = 0; m < mandatory.length; m++) {
      const start = mandatory[m];
      const end = m < mandatory.length - 1 ? mandatory[m + 1] : n;
      if (end <= start + 1) continue;
      const stack = [[start, end]];
      while (stack.length > 0) {
        const [lo, hi] = stack.pop();
        if (hi <= lo + 1) continue;
        const a = ringXY[lo];
        const b = ringXY[hi % n];
        let worstIdx = -1;
        let worstD = tol;
        for (let i = lo + 1; i < hi; i++) {
          const d = pointSegDist(ringXY[i][0], ringXY[i][1], a, b);
          if (d > worstD) {
            worstD = d;
            worstIdx = i;
          }
        }
        if (worstIdx >= 0) {
          keep[worstIdx] = 1;
          stack.push([lo, worstIdx], [worstIdx, hi]);
        }
      }
    }
    const idxs = [];
    for (let i = 0; i < n; i++) if (keep[i]) idxs.push(i);
    return idxs;
  };

  let tol = Math.max(4, Math.min(25, perimM * 0.008));
  let kpIdxs = runRdp(tol);
  for (let attempt = 0; attempt < 6 && kpIdxs.length > opt.maxBuckets; attempt++) {
    tol *= 1.5;
    kpIdxs = runRdp(tol);
  }
  while (kpIdxs.length > opt.maxBuckets) {
    let dropPos = -1;
    let minAngle = Infinity;
    const m = kpIdxs.length;
    for (let i = 0; i < m; i++) {
      if (mandatorySet.has(kpIdxs[i])) continue;
      const ang = turnAngleDeg(ringXY[kpIdxs[(i - 1 + m) % m]], ringXY[kpIdxs[i]], ringXY[kpIdxs[(i + 1) % m]]);
      if (ang < minAngle) {
        minAngle = ang;
        dropPos = i;
      }
    }
    if (dropPos < 0) break;
    kpIdxs.splice(dropPos, 1);
  }

  const M = kpIdxs.length;
  if (M < 3) {
    const fieldPts = resampleClosedStroke(ringXY, targetK);
    if (!fieldPts) return null;
    return { fieldPts, isConnector: mapUniformConnectors(fieldPts.length, connectorSegments) };
  }

  const turnDeg = new Float64Array(M);
  const segLen = new Float64Array(M);
  const segIsConn = new Uint8Array(M);
  const segWeight = new Float64Array(M);
  for (let m = 0; m < M; m++) {
    const iPrev = kpIdxs[(m - 1 + M) % M];
    const iCurr = kpIdxs[m];
    const iNext = kpIdxs[(m + 1) % M];
    turnDeg[m] = turnAngleDeg(ringXY[iPrev], ringXY[iCurr], ringXY[iNext]);
    segLen[m] = Math.hypot(ringXY[iNext][0] - ringXY[iCurr][0], ringXY[iNext][1] - ringXY[iCurr][1]);
    if (hasConn) {
      const spanEnd = m < M - 1 ? kpIdxs[m + 1] : n;
      let connCount = 0;
      let totalSegs = 0;
      for (let i = iCurr; i < spanEnd; i++) {
        totalSegs++;
        if (connectorSegments[i]) connCount++;
      }
      if (totalSegs > 0 && connCount * 2 >= totalSegs) segIsConn[m] = 1;
    }
  }

  // Distribute targetK across the M RDP segments (at least 1 bucket per segment).
  const counts = new Int32Array(M);
  counts.fill(1);
  const extra = Math.max(0, targetK - M);
  for (let m = 0; m < M; m++) {
    const sharpStart = Math.min(1, Math.max(0, (turnDeg[m] - 20) / 70));
    const sharpEnd = Math.min(1, Math.max(0, (turnDeg[(m + 1) % M] - 20) / 70));
    // Give sharp turns extra density while leaving connectors lighter.
    const connFactor = segIsConn[m] ? 0.65 : 1;
    segWeight[m] = Math.max(1e-3, segLen[m] * (1 + 0.35 * (sharpStart + sharpEnd)) * connFactor);
  }
  const hasLonger = Math.max(...segLen) > 20;
  for (let r = 0; r < extra; r++) {
    let bestPreferredM = -1;
    let bestPreferredScore = -1;
    let bestFallbackM = -1;
    let bestFallbackScore = -1;
    for (let m = 0; m < M; m++) {
      const nextSubLen = segLen[m] / (counts[m] + 1);
      const score = segWeight[m] / counts[m];
      if (!hasLonger || nextSubLen >= 10) {
        if (score > bestPreferredScore) {
          bestPreferredScore = score;
          bestPreferredM = m;
        }
      } else if (score > bestFallbackScore) {
        bestFallbackScore = score;
        bestFallbackM = m;
      }
    }
    const bestM = bestPreferredM >= 0 ? bestPreferredM : bestFallbackM;
    if (bestM < 0) break;
    counts[bestM]++;
  }

  const fieldPts = [];
  const connList = [];
  for (let m = 0; m < M; m++) {
    const a = ringXY[kpIdxs[m]];
    const b = ringXY[kpIdxs[(m + 1) % M]];
    const subCount = counts[m];
    const sharpStart = Math.min(1, Math.max(0, (turnDeg[m] - 20) / 70));
    const sharpEnd = Math.min(1, Math.max(0, (turnDeg[(m + 1) % M] - 20) / 70));

    let cumFrac = null;
    if (subCount >= 3 && (sharpStart > 0 || sharpEnd > 0)) {
      const w = new Float64Array(subCount);
      let wSum = 0;
      for (let j = 0; j < subCount; j++) {
        const val = Math.max(
          0.25,
          1 - 0.35 * sharpStart * Math.exp(-j * 1.2) - 0.35 * sharpEnd * Math.exp(-(subCount - 1 - j) * 1.2)
        );
        w[j] = val;
        wSum += val;
      }
      cumFrac = new Float64Array(subCount);
      let acc = 0;
      for (let j = 0; j < subCount; j++) {
        cumFrac[j] = acc / wSum;
        acc += w[j];
      }
    }

    for (let j = 0; j < subCount; j++) {
      const t = cumFrac ? cumFrac[j] : j / subCount;
      fieldPts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      connList.push(segIsConn[m]);
    }
  }

  return { fieldPts, isConnector: Uint8Array.from(connList) };
}

/** Flat state index for (node index, bucket), or -1 when that pair is not in the corridor. */
export function layeredStateIndex(field, nodeIdx, bucket) {
  if (!field || nodeIdx == null || nodeIdx < 0) return -1;
  const buckets = field.bucketsOf[nodeIdx];
  if (!buckets) return -1;
  const j = lowerBound(buckets, bucket);
  if (j >= buckets.length || buckets[j] !== bucket) return -1;
  return field.stateBase[nodeIdx] + j;
}

/**
 * Pre-compute the progress-indexed corridor: which (road node, progress bucket)
 * pairs are admissible, how far each is from its sub-arc, and the sub-arc
 * tangents. Built once per ring and reused across every λ solve.
 */
export function buildLayeredField(graph, ring, options = {}) {
  const opt = { ...LAYERED_DEFAULTS, ...options };
  if (!graph || !graph.nodes || graph.nodes.size === 0) return null;
  if (!Array.isArray(ring) || ring.length < 3) return null;

  const ringXY = [];
  for (const p of ring) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    ringXY.push(graph.geoToXy(p[0], p[1]));
  }
  if (ringXY.length < 3) return null;

  let rawPerimM = 0;
  for (let i = 0; i < ringXY.length; i++) {
    const a = ringXY[i];
    const b = ringXY[(i + 1) % ringXY.length];
    rawPerimM += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  if (!(rawPerimM > 1)) return null;

  const connectorSegments = opt.connectorSegments || ring.connectorSegments || null;
  const adaptive = buildAdaptiveFieldPoints(ringXY, rawPerimM, opt, connectorSegments);
  if (!adaptive || adaptive.fieldPts.length < 3) return null;
  const { fieldPts, isConnector } = adaptive;
  const K = fieldPts.length;

  const bucketLens = new Float64Array(K);
  const bucketCumLen = new Float64Array(K + 1);
  const tanX = new Float64Array(K);
  const tanY = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    const a = fieldPts[k];
    const b = fieldPts[(k + 1) % K];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    bucketLens[k] = len;
    bucketCumLen[k + 1] = bucketCumLen[k] + len;
    const inv = len > 0 ? 1 / len : 0;
    tanX[k] = dx * inv;
    tanY[k] = dy * inv;
  }
  const perimM = bucketCumLen[K];
  const bucketLen = perimM / K;

  const nodeSource = Array.isArray(opt.nodeCandidates) && opt.nodeCandidates.length > 0
    ? opt.nodeCandidates
    : graph.nodes.values();
  const medianEdgeLenM = estimateMedianEdgeLen(graph, nodeSource);
  const blockFloor = medianEdgeLenM > 0 ? Math.min(180, perimM * 0.12, medianEdgeLenM * 1.2) : 0;
  const corridorScale = Number.isFinite(opt.corridorScale) && opt.corridorScale > 0 ? opt.corridorScale : 1;
  const corridorR = opt.corridorRadiusM != null
    ? Math.max(40, opt.corridorRadiusM) * corridorScale
    : Math.min(260, Math.max(bucketLen * 0.9, blockFloor)) * corridorScale;

  // Uniform grid over the bucket segments.
  const cell = Math.max(25, corridorR);
  const grid = new Map();
  for (let k = 0; k < K; k++) {
    const a = fieldPts[k];
    const b = fieldPts[(k + 1) % K];
    const x0 = Math.floor(Math.min(a[0], b[0]) / cell);
    const x1 = Math.floor(Math.max(a[0], b[0]) / cell);
    const y0 = Math.floor(Math.min(a[1], b[1]) / cell);
    const y1 = Math.floor(Math.max(a[1], b[1]) / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx}_${cy}`;
        let arr = grid.get(key);
        if (!arr) {
          arr = [];
          grid.set(key, arr);
        }
        arr.push(k);
      }
    }
  }

  const startPt = fieldPts[0];
  const nodeIndex = new Map();
  const nodeIds = [];
  const bucketsOf = [];
  const devOf = [];
  const nodeXs = [];
  const nodeYs = [];

  for (const node of nodeSource) {
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
    const degree = graph.adj.get(node.id)?.size || 0;
    if (degree === 0) continue;
    if (!opt.allowDeadEnds && node.isDeadEnd) continue;
    if (typeof graph.isNodeAllowedForTravelMode === 'function'
      && !graph.isNodeAllowedForTravelMode(node, opt.travelMode)) continue;

    const cx = Math.floor(node.x / cell);
    const cy = Math.floor(node.y / cell);
    const best = new Map();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const arr = grid.get(`${cx + dx}_${cy + dy}`);
        if (!arr) continue;
        for (const k of arr) {
          const d = pointSegDist(node.x, node.y, fieldPts[k], fieldPts[(k + 1) % K]);
          if (d > corridorR) continue;
          const prev = best.get(k);
          if (prev == null || d < prev) best.set(k, d);
        }
      }
    }
    const dStart = Math.hypot(node.x - startPt[0], node.y - startPt[1]);
    if (dStart <= corridorR) best.set(K, dStart);
    if (best.size === 0) continue;

    const ks = [...best.keys()].sort((a, b) => a - b);
    nodeIndex.set(node.id, nodeIds.length);
    nodeIds.push(node.id);
    bucketsOf.push(Int32Array.from(ks));
    devOf.push(Float64Array.from(ks, (k) => best.get(k)));
    nodeXs.push(node.x);
    nodeYs.push(node.y);
  }

  const N = nodeIds.length;
  if (N === 0) return null;

  const stateBase = new Int32Array(N + 1);
  for (let ni = 0; ni < N; ni++) stateBase[ni + 1] = stateBase[ni] + bucketsOf[ni].length;
  const stateCount = stateBase[N];
  if (stateCount > opt.maxStates) {
    return { tooLarge: true, stateCount, corridorR, K, nodeCount: N };
  }

  const stateBucket = new Int32Array(stateCount);
  const stateDev = new Float64Array(stateCount);
  const stateNode = new Int32Array(stateCount);
  for (let ni = 0; ni < N; ni++) {
    const base = stateBase[ni];
    const bs = bucketsOf[ni];
    const ds = devOf[ni];
    for (let j = 0; j < bs.length; j++) {
      stateBucket[base + j] = bs[j];
      stateDev[base + j] = ds[j];
      stateNode[base + j] = ni;
    }
  }

  const adjTo = new Array(N);
  const adjLen = new Array(N);
  let edgeCount = 0;
  for (let ni = 0; ni < N; ni++) {
    const neighbours = graph.adj.get(nodeIds[ni]);
    const to = [];
    const len = [];
    if (neighbours) {
      for (const [v, w] of neighbours.entries()) {
        const nj = nodeIndex.get(v);
        if (nj == null) continue;
        to.push(nj);
        len.push(w > 0 ? w : 1e-3);
      }
    }
    adjTo[ni] = Int32Array.from(to);
    adjLen[ni] = Float64Array.from(len);
    edgeCount += to.length;
  }

  const weightBacktrack = options.weightBacktrack != null
    ? options.weightBacktrack
    : (opt.trimSpurs === false ? 1.0 : LAYERED_DEFAULTS.weightBacktrack);
  const backtrackPenaltyM = options.backtrackPenaltyM != null
    ? options.backtrackPenaltyM
    : (opt.trimSpurs === false ? 20 : LAYERED_DEFAULTS.backtrackPenaltyM);

  return {
    K,
    bucketLen,
    bucketLens,
    bucketCumLen,
    perimM,
    corridorR,
    medianEdgeLenM,
    deltaMax: opt.deltaMax,
    weightShape: opt.weightShape,
    weightDir: opt.weightDir,
    weightSkip: opt.weightSkip,
    weightBacktrack,
    backtrackPenaltyM,
    connectorWeightScale: opt.connectorWeightScale,
    isConnector,
    fieldPts,
    tanX,
    tanY,
    nodeIndex,
    nodeIds,
    isSubNode: Uint8Array.from(nodeIds, (id) => (isSyntheticSubNodeId(id) ? 1 : 0)),
    nodeX: Float64Array.from(nodeXs),
    nodeY: Float64Array.from(nodeYs),
    bucketsOf,
    devOf,
    adjTo,
    adjLen,
    stateBase,
    stateBucket,
    stateDev,
    stateNode,
    stateCount,
    nodeCount: N,
    edgeCount,
    _dist: new Float64Array(stateCount),
    _trueLen: new Float64Array(stateCount),
    _prev: new Int32Array(stateCount),
    _prevPhysNode: new Int32Array(stateCount),
    _inReversal: new Uint8Array(stateCount),
    _done: new Uint8Array(stateCount),
    _heap: new StateHeap(Math.min(1 << 16, Math.max(4096, stateCount >> 2))),
  };
}

/**
 * Graph nodes inside a planar bounding box, to pass to buildLayeredField as `nodeCandidates`.
 */
export function collectNodesInBounds(graph, bounds) {
  const out = [];
  if (!graph || !graph.nodes || !bounds) return out;
  const { minX, minY, maxX, maxY } = bounds;
  if (![minX, minY, maxX, maxY].every(Number.isFinite)) return out;
  for (const node of graph.nodes.values()) {
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
    if (node.x < minX || node.x > maxX || node.y < minY || node.y > maxY) continue;
    out.push(node);
  }
  return out;
}

/**
 * Exact Dijkstra on the layered field for one λ.
 * Incorporates:
 *  - 3-point edge deviation: (devU + 2 * devMid + devV) / 4
 *  - cross-bucket chord direction penalty (fieldPts[k] -> fieldPts[kp])
 *  - cross-bucket 180° reversal penalty via `_prevPhysNode` (preserved across stay-put)
 *  - multi-stroke `isConnector` down-weighting on shape and direction terms
 */
export function solveLayeredAtLambda(field, startNodeId, lambda) {
  if (!field || field.tooLarge || !Number.isFinite(lambda)) return null;
  const nodeIdx = field.nodeIndex.get(startNodeId);
  if (nodeIdx == null) return null;

  const {
    K,
    bucketLens,
    bucketCumLen,
    corridorR,
    deltaMax,
    weightShape,
    weightDir,
    weightSkip,
    weightBacktrack,
    backtrackPenaltyM,
    connectorWeightScale,
    isConnector,
    fieldPts,
  } = field;
  const sStart = layeredStateIndex(field, nodeIdx, 0);
  const sGoal = layeredStateIndex(field, nodeIdx, K);
  if (sStart < 0 || sGoal < 0) return null;

  const dist = field._dist;
  const trueLen = field._trueLen;
  const prev = field._prev;
  const prevPhysNode = field._prevPhysNode;
  const inReversal = field._inReversal;
  const isSubNode = field.isSubNode;
  const done = field._done;
  const heap = field._heap;
  dist.fill(Infinity);
  trueLen.fill(0);
  prev.fill(-1);
  prevPhysNode.fill(-1);
  inReversal.fill(0);
  done.fill(0);
  heap.clear();

  dist[sStart] = 0;
  heap.push(sStart, 0);
  let settled = 0;
  const startPt = fieldPts[0];

  while (heap.size > 0) {
    const s = heap.pop();
    if (done[s]) continue;
    done[s] = 1;
    settled++;
    if (s === sGoal) break;

    const ni = field.stateNode[s];
    const k = field.stateBucket[s];
    const devU = field.stateDev[s];
    const prevNode = prevPhysNode[s];
    const curReversal = inReversal[s];
    const curIsSub = isSubNode[ni] === 1;
    const baseCost = dist[s];
    const ux = field.nodeX[ni];
    const uy = field.nodeY[ni];

    // Stay-put progress: preserves prevPhysNode and inReversal so stay-put cannot mask a U-turn.
    if (k < K) {
      const sv = layeredStateIndex(field, ni, k + 1);
      if (sv >= 0 && !done[sv]) {
        const nd = baseCost + weightSkip * bucketLens[k];
        if (nd < dist[sv]) {
          dist[sv] = nd;
          trueLen[sv] = trueLen[s];
          prev[sv] = s;
          prevPhysNode[sv] = prevNode;
          inReversal[sv] = curReversal;
          heap.push(sv, nd);
        }
      }
    }

    const to = field.adjTo[ni];
    const lens = field.adjLen[ni];
    for (let e = 0; e < to.length; e++) {
      const nj = to[e];
      const L = lens[e];
      const vx = field.nodeX[nj];
      const vy = field.nodeY[nj];
      const ex = vx - ux;
      const ey = vy - uy;
      const eLen = Math.hypot(ex, ey) || 1;
      const mx = 0.5 * (ux + vx);
      const my = 0.5 * (uy + vy);
      const isDirectReverse = prevNode === nj;
      const isContinuingSubReversal = !isDirectReverse && curIsSub && curReversal === 1;
      const backtrackCost = isDirectReverse
        ? (L * weightBacktrack + backtrackPenaltyM)
        : (isContinuingSubReversal ? L * weightBacktrack : 0);
      const nextReversal = ((isDirectReverse || isContinuingSubReversal) && isSubNode[nj] === 1) ? 1 : 0;

      const buckets = field.bucketsOf[nj];
      const devs = field.devOf[nj];
      const limit = k + deltaMax;
      let midScanEnd = k - 1;
      let runningDevMid = Infinity;
      for (let j = lowerBound(buckets, k); j < buckets.length; j++) {
        const kp = buckets[j];
        if (kp > limit) break;
        const sv = field.stateBase[nj] + j;
        if (done[sv]) continue;

        // 3-point midpoint-weighted deviation against covered bucket segments (incremental).
        let devMid;
        if (k === K) {
          devMid = Math.hypot(mx - startPt[0], my - startPt[1]);
        } else {
          const bEnd = kp < K ? kp : K - 1;
          while (midScanEnd < bEnd) {
            midScanEnd++;
            const d = pointSegDist(mx, my, fieldPts[midScanEnd], fieldPts[(midScanEnd + 1) % K]);
            if (d < runningDevMid) runningDevMid = d;
          }
          devMid = runningDevMid;
        }
        const dev = 0.25 * (devU + 2 * devMid + devs[j]);

        // Cross-bucket direction penalty uses the spanned chord vector when kp > k.
        let dirPen;
        if (kp > k && k < K) {
          const pA = fieldPts[k];
          const pB = fieldPts[kp < K ? kp : 0];
          const cdx = pB[0] - pA[0];
          const cdy = pB[1] - pA[1];
          const cLen = Math.hypot(cdx, cdy);
          if (cLen > 1e-6) {
            dirPen = 1 - (ex * cdx + ey * cdy) / (eLen * cLen);
          } else {
            const tk = kp < K ? kp : K - 1;
            dirPen = 1 - (ex * field.tanX[tk] + ey * field.tanY[tk]) / eLen;
          }
        } else {
          const tk = kp < K ? kp : K - 1;
          dirPen = 1 - (ex * field.tanX[tk] + ey * field.tanY[tk]) / eLen;
        }

        // Down-weight inter-stroke connector transitions.
        let connMult = 1;
        if (k < K) {
          const cEnd = kp > k ? (kp < K ? kp : K) : k + 1;
          let connHits = 0;
          let span = 0;
          for (let b = k; b < cEnd; b++) {
            span++;
            if (isConnector[b]) connHits++;
          }
          if (span > 0 && connHits > 0) {
            connMult = 1 - (connHits / span) * (1 - connectorWeightScale);
          }
        }

        const skipped = kp > k + 1 ? (bucketCumLen[kp < K ? kp : K] - bucketCumLen[k + 1]) : 0;
        const cost = L * (
          1 + lambda
          + (weightShape * connMult) * (dev / corridorR)
          + (weightDir * connMult) * dirPen
        ) + weightSkip * skipped + backtrackCost;
        const nd = baseCost + cost;
        if (nd < dist[sv]) {
          dist[sv] = nd;
          trueLen[sv] = trueLen[s] + L;
          prev[sv] = s;
          prevPhysNode[sv] = ni;
          inReversal[sv] = nextReversal;
          heap.push(sv, nd);
        }
      }
    }
  }

  if (!done[sGoal] || !Number.isFinite(dist[sGoal])) return null;

  const statePath = [];
  for (let s = sGoal; s >= 0; s = prev[s]) {
    statePath.push(s);
    if (s === sStart) break;
  }
  statePath.reverse();
  if (statePath[0] !== sStart) return null;

  const nodePath = [];
  for (const s of statePath) {
    const id = field.nodeIds[field.stateNode[s]];
    if (nodePath.length === 0 || nodePath[nodePath.length - 1] !== id) nodePath.push(id);
  }

  return {
    nodePath,
    statePath,
    lengthM: trueLen[sGoal],
    cost: dist[sGoal],
    lambda,
    settledStates: settled,
  };
}

/**
 * Top-K closable start nodes sorted by distance to anchorXY, reserving the
 * remaining slots for spatially diverse candidates across the corridor.
 */
function pickStartNodes(field, anchorXY, maxK = 5) {
  const all = [];
  for (let ni = 0; ni < field.nodeCount; ni++) {
    const buckets = field.bucketsOf[ni];
    if (buckets[0] !== 0 || buckets[buckets.length - 1] !== field.K) continue;
    const x = field.nodeX[ni];
    const y = field.nodeY[ni];
    all.push({
      nodeId: field.nodeIds[ni],
      distM: Math.hypot(x - anchorXY[0], y - anchorXY[1]),
      x,
      y,
    });
  }
  if (all.length === 0) return [];
  all.sort((a, b) => a.distM - b.distM);

  const cap = Math.max(1, maxK | 0);
  const picked = [];
  const pickedSet = new Set();
  const closestCount = Math.min(3, cap, all.length);
  for (let i = 0; i < closestCount; i++) {
    picked.push(all[i]);
    pickedSet.add(all[i].nodeId);
  }

  const minSep = Math.max(30, field.corridorR * 0.35);
  for (let i = closestCount; i < all.length && picked.length < cap; i++) {
    const c = all[i];
    if (picked.every((p) => Math.hypot(c.x - p.x, c.y - p.y) >= minSep)) {
      picked.push(c);
      pickedSet.add(c.nodeId);
    }
  }
  for (let i = closestCount; i < all.length && picked.length < cap; i++) {
    if (!pickedSet.has(all[i].nodeId)) {
      picked.push(all[i]);
      pickedSet.add(all[i].nodeId);
    }
  }
  return picked.map(({ nodeId, distM }) => ({ nodeId, distM }));
}

/**
 * Full solve: build the corridor, try Top-K closable start nodes, then bisect λ
 * within [lambdaMin, lambdaMax] to match `targetLengthM`.
 */
export function solveShapeRoute(graph, ring, options = {}) {
  const opt = { ...LAYERED_DEFAULTS, ...options };
  if (!graph || typeof graph.geoToXy !== 'function' || !Array.isArray(ring) || ring.length < 3) {
    return { ok: false, reason: 'invalid-input' };
  }

  const anchorXY = graph.geoToXy(ring[0][0], ring[0][1]);
  let field = null;
  let start = null;
  let lastReason = 'no-corridor';

  const attempts = Array.isArray(opt.corridorAttempts) && opt.corridorAttempts.length > 0
    ? opt.corridorAttempts
    : DEFAULT_CORRIDOR_ATTEMPTS;

  const singleLambda = Math.abs(opt.lambdaMax - opt.lambdaMin) < 1e-9 || opt.bisectSolves <= 0;
  const probeLambda = singleLambda ? opt.lambdaMax : opt.lambdaMin;
  let loose = null;
  let usedAllowDeadEnds = false;
  for (const attempt of attempts) {
    const attemptAllowDeadEnds = attempt.allowDeadEnds ?? opt.allowDeadEnds;
    const built = buildLayeredField(graph, ring, {
      ...opt,
      corridorScale: attempt.scale,
      allowDeadEnds: attemptAllowDeadEnds,
    });
    if (!built) {
      lastReason = 'no-corridor';
      continue;
    }
    if (built.tooLarge) {
      lastReason = 'corridor-too-large';
      continue;
    }
    const candidates = pickStartNodes(built, anchorXY, opt.startNodeCandidates);
    if (candidates.length === 0) {
      lastReason = 'no-closable-start';
      continue;
    }
    let foundStart = null;
    let foundProbe = null;
    for (const candidate of candidates) {
      const probe = solveLayeredAtLambda(built, candidate.nodeId, probeLambda);
      if (probe) {
        foundStart = candidate;
        foundProbe = probe;
        break;
      }
    }
    if (!foundProbe) {
      lastReason = 'infeasible-loop';
      continue;
    }
    field = built;
    start = foundStart;
    loose = foundProbe;
    usedAllowDeadEnds = Boolean(attemptAllowDeadEnds);
    break;
  }

  if (!field || !start || !loose) return { ok: false, reason: lastReason };

  let solveCount = 1;
  const runAt = (lambda) => {
    const r = solveLayeredAtLambda(field, start.nodeId, lambda);
    if (r) solveCount++;
    return r;
  };

  let tight = loose;
  let best = loose;
  if (!singleLambda) {
    const target = Number(opt.targetLengthM) || 0;
    if (target > 0 && loose.lengthM > target * (1 + opt.lengthTolerance)) {
      tight = runAt(opt.lambdaMax);
      if (!tight) return { ok: false, reason: 'infeasible-loop' };

      if (tight.lengthM >= target) {
        best = tight;
      } else {
        let lo = opt.lambdaMin;
        let hi = opt.lambdaMax;
        best = Math.abs(loose.lengthM - target) <= Math.abs(tight.lengthM - target) ? loose : tight;
        for (let i = 0; i < opt.bisectSolves; i++) {
          const mid = (lo + hi) / 2;
          const r = runAt(mid);
          if (!r) {
            hi = mid;
            continue;
          }
          if (Math.abs(r.lengthM - target) < Math.abs(best.lengthM - target)) best = r;
          if (Math.abs(r.lengthM - target) / target <= opt.lengthTolerance) break;
          if (r.lengthM > target) lo = mid;
          else hi = mid;
        }
      }
    }
  }

  let routeCoordsGeo = [];
  for (const id of best.nodePath) {
    const n = graph.nodes.get(id);
    if (n) routeCoordsGeo.push([n.lat, n.lng]);
  }
  if (routeCoordsGeo.length < 3) return { ok: false, reason: 'degenerate-path' };

  let finalLengthM = best.lengthM;
  let spurTrimmedM = 0;
  if (opt.trimSpurs !== false && usedAllowDeadEnds) {
    const spurs = detectRouteSpurs(routeCoordsGeo);
    if (spurs.length > 0) {
      const trimmed = trimRouteSpurs(routeCoordsGeo, spurs);
      if (trimmed.length >= 3 && trimmed.length < routeCoordsGeo.length) {
        routeCoordsGeo = trimmed;
        finalLengthM = totalDistance(routeCoordsGeo);
        spurTrimmedM = totalSpurLengthM(spurs);
      }
    }
  }

  const dev = ringRouteDeviation(ring, routeCoordsGeo, { bidirectional: true });

  return {
    ok: true,
    routeCoordsGeo,
    nodePath: best.nodePath,
    lengthM: finalLengthM,
    spurTrimmedM,
    lambda: best.lambda,
    meanDevM: dev.meanM,
    maxDevM: dev.maxM,
    similarity: shapeSimilarity(routeCoordsGeo, ring),
    minLengthM: tight.lengthM,
    maxLengthM: loose.lengthM,
    startNodeId: start.nodeId,
    startOffsetM: start.distM,
    bucketCount: field.K,
    bucketLenM: field.bucketLen,
    corridorRadiusM: field.corridorR,
    stateCount: field.stateCount,
    solveCount,
  };
}

/**
 * Low-resolution single-λ (K=24, λ=0.5, no bisection) layered coarse screener
 * shared by fixed-anchor rotation/phase screening and viewport anchor search.
 */
export function scoreShapeRingCoarse(graph, ring, options = {}) {
  if (!graph || typeof graph.geoToXy !== 'function' || !Array.isArray(ring) || ring.length < 3) {
    return null;
  }
  let perimM = 0;
  let prev = graph.geoToXy(ring[0][0], ring[0][1]);
  const first = prev;
  for (let i = 1; i < ring.length; i++) {
    const cur = graph.geoToXy(ring[i][0], ring[i][1]);
    perimM += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    prev = cur;
  }
  perimM += Math.hypot(first[0] - prev[0], first[1] - prev[1]);
  if (!(perimM > 1)) return null;

  const res = solveShapeRoute(graph, ring, {
    ...options,
    minBuckets: 24,
    maxBuckets: 24,
    bucketTargetM: perimM / 24,
    lambdaMin: 0.5,
    lambdaMax: 0.5,
    bisectSolves: 0,
    targetLengthM: 0,
    corridorAttempts: COARSE_CORRIDOR_ATTEMPTS,
  });
  if (!res.ok) return null;

  const seenEdges = new Set();
  let totalEdges = 0;
  for (let i = 0; i < res.nodePath.length - 1; i++) {
    const a = String(res.nodePath[i]);
    const b = String(res.nodePath[i + 1]);
    if (a === b) continue;
    totalEdges++;
    seenEdges.add(a < b ? `${a}_${b}` : `${b}_${a}`);
  }
  const overlapRatio = totalEdges > 0 ? Math.max(0, 1 - seenEdges.size / totalEdges) : 0;
  const corridorPenalty = res.corridorRadiusM > res.bucketLenM * 1.35 ? 3 : 0;

  return {
    sim: res.similarity,
    overlapRatio,
    score: res.similarity * 100 - overlapRatio * 25 - corridorPenalty,
    lengthM: res.lengthM,
    routeCoordsGeo: res.routeCoordsGeo,
    ring,
  };
}

/**
 * Reduce a solved node path to waypoints handed to the routing pipeline.
 * Ramer-Douglas-Peucker in planar metres.
 */
export function waypointsFromSolvedPath(graph, routeCoordsGeo, options = {}) {
  const maxCount = options.maxCount ?? 28;
  const minCount = options.minCount ?? 6;
  if (!Array.isArray(routeCoordsGeo) || routeCoordsGeo.length < 3) return [];

  const last = routeCoordsGeo[routeCoordsGeo.length - 1];
  const closed = Math.abs(routeCoordsGeo[0][0] - last[0]) < 1e-9
    && Math.abs(routeCoordsGeo[0][1] - last[1]) < 1e-9;
  const open = closed ? routeCoordsGeo.slice(0, -1) : routeCoordsGeo.slice();
  if (open.length < 3) return [];

  const xy = open.map(([lat, lng]) => graph.geoToXy(lat, lng));

  const simplify = (toleranceM) => {
    const keep = new Uint8Array(xy.length);
    keep[0] = 1;
    keep[xy.length - 1] = 1;
    const stack = [[0, xy.length - 1]];
    while (stack.length > 0) {
      const [lo, hi] = stack.pop();
      if (hi <= lo + 1) continue;
      let worst = -1;
      let worstD = toleranceM;
      for (let i = lo + 1; i < hi; i++) {
        const d = pointSegDist(xy[i][0], xy[i][1], xy[lo], xy[hi]);
        if (d > worstD) {
          worstD = d;
          worst = i;
        }
      }
      if (worst < 0) continue;
      keep[worst] = 1;
      stack.push([lo, worst], [worst, hi]);
    }
    const out = [];
    for (let i = 0; i < xy.length; i++) if (keep[i]) out.push(open[i]);
    return out;
  };

  let tolerance = options.toleranceM ?? 25;
  let wps = simplify(tolerance);
  for (let i = 0; i < 8 && wps.length > maxCount; i++) {
    tolerance *= 1.5;
    wps = simplify(tolerance);
  }
  for (let i = 0; i < 6 && wps.length < minCount && tolerance > 4; i++) {
    tolerance /= 1.8;
    wps = simplify(tolerance);
  }
  if (wps.length > maxCount) {
    const stride = wps.length / maxCount;
    const thinned = [];
    for (let i = 0; i < maxCount; i++) thinned.push(wps[Math.floor(i * stride)]);
    wps = thinned;
  }
  return wps;
}
