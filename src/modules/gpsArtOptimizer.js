/**
 * Mapping Elf — GPS Art Route Optimizer (gpsArtOptimizer.js)
 *
 * Core GIS road network graph and corridor-constrained routing primitives:
 * 1. KDTree2D: planar O(log N) nearest-neighbor and k-NN spatial index.
 * 2. RoadNetworkGraph: Overpass OSM ingestion with spatial containment LRU cache,
 *    travel-mode filtering, LCC pruning, 2-core dead-end tagging, and edge densification.
 * 3. GPSArtOptimizer: 2-core smart snapping, corridor-guided A* matching, and hairpin pruning.
 */

import { isExcessiveLegDetour } from './shapeGeometry.js';

export { isExcessiveLegDetour };
export const M_PER_DEG_LAT = 111320;

// In-memory LRU cache for downloaded OSM road network graphs (spatial containment)
const _osmGraphCache = new Map();
const MAX_OSM_CACHE_ENTRIES = 8;
let _osmCacheSeq = 0;

function createAbortError() {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

function createAbortScope(timeoutMs, externalSignal = null) {
  const controller = new AbortController();
  let timer = null;
  let onExternalAbort = null;

  const cleanup = () => {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
    if (externalSignal && onExternalAbort && typeof externalSignal.removeEventListener === 'function') {
      externalSignal.removeEventListener('abort', onExternalAbort);
      onExternalAbort = null;
    }
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason || createAbortError());
    } else if (typeof externalSignal.addEventListener === 'function') {
      onExternalAbort = () => {
        cleanup();
        controller.abort(externalSignal.reason || createAbortError());
      };
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  if (timeoutMs != null && timeoutMs > 0 && !controller.signal.aborted) {
    timer = setTimeout(() => {
      cleanup();
      controller.abort(createAbortError());
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    abort: (reason) => {
      cleanup();
      if (!controller.signal.aborted) controller.abort(reason || createAbortError());
    },
    cleanup,
  };
}

/**
 * 2D KD-Tree for fast nearest-neighbor lookups in planar metric space O(log N).
 *
 * Uses flat TypedArrays (Float64Array coords + Int32Array tree links) built
 * in-place with 3-way quickSelect in O(N log N) time and zero per-node object
 * allocations, while preserving the exact query / queryK API.
 */
export class KDTree2D {
  constructor(points) {
    this.points = points ? points.slice() : [];
    const n = this.points.length;
    this._n = n;
    this._px = new Float64Array(n);
    this._py = new Float64Array(n);
    this._origIdx = new Int32Array(n);
    this._left = new Int32Array(n);
    this._right = new Int32Array(n);
    this._axis = new Uint8Array(n);

    for (let i = 0; i < n; i++) {
      this._px[i] = this.points[i].x;
      this._py[i] = this.points[i].y;
      this._origIdx[i] = i;
      this._left[i] = -1;
      this._right[i] = -1;
    }

    this._root = n > 0 ? this._build(0, n - 1, 0) : -1;
  }

  _swap(i, j) {
    if (i === j) return;
    const px = this._px;
    const py = this._py;
    const oi = this._origIdx;
    const tx = px[i]; px[i] = px[j]; px[j] = tx;
    const ty = py[i]; py[i] = py[j]; py[j] = ty;
    const to = oi[i]; oi[i] = oi[j]; oi[j] = to;
  }

  _quickSelect(lo, hi, k, axis) {
    const arr = axis === 0 ? this._px : this._py;
    while (lo < hi) {
      const pivotVal = arr[(lo + hi) >> 1];
      let lt = lo;
      let i = lo;
      let gt = hi;
      while (i <= gt) {
        const v = arr[i];
        if (v < pivotVal) {
          this._swap(lt++, i++);
        } else if (v > pivotVal) {
          this._swap(i, gt--);
        } else {
          i++;
        }
      }
      if (k < lt) {
        hi = lt - 1;
      } else if (k > gt) {
        lo = gt + 1;
      } else {
        return;
      }
    }
  }

  _build(lo, hi, depth) {
    if (lo > hi) return -1;
    const axis = depth & 1; // 0 for x, 1 for y
    if (lo === hi) {
      this._axis[lo] = axis;
      return lo;
    }
    const mid = (lo + hi) >> 1;
    this._quickSelect(lo, hi, mid, axis);
    this._axis[mid] = axis;
    this._left[mid] = this._build(lo, mid - 1, depth + 1);
    this._right[mid] = this._build(mid + 1, hi, depth + 1);
    return mid;
  }

  query(targetPt, filterFn = null) {
    if (this._root === -1) return null;
    const qx = Array.isArray(targetPt) ? targetPt[0] : targetPt.x;
    const qy = Array.isArray(targetPt) ? targetPt[1] : targetPt.y;
    const px = this._px;
    const py = this._py;
    const origIdx = this._origIdx;
    const left = this._left;
    const right = this._right;
    const axisArr = this._axis;
    const pts = this.points;

    let bestNode = null;
    let bestDistSq = Infinity;

    const search = (idx) => {
      const dx = qx - px[idx];
      const dy = qy - py[idx];
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        const pt = pts[origIdx[idx]];
        if (!filterFn || filterFn(pt)) {
          bestDistSq = distSq;
          bestNode = pt;
        }
      }
      const axisVal = axisArr[idx] === 0 ? dx : dy;
      const first = axisVal <= 0 ? left[idx] : right[idx];
      const second = axisVal <= 0 ? right[idx] : left[idx];

      if (first !== -1) search(first);
      if (second !== -1 && axisVal * axisVal < bestDistSq) {
        search(second);
      }
    };

    search(this._root);
    return bestNode ? { node: bestNode, distance: Math.sqrt(bestDistSq) } : null;
  }

  queryK(targetPt, k = 5, filterFn = null) {
    if (k <= 0 || this._root === -1) return [];
    const qx = Array.isArray(targetPt) ? targetPt[0] : targetPt.x;
    const qy = Array.isArray(targetPt) ? targetPt[1] : targetPt.y;
    const px = this._px;
    const py = this._py;
    const origIdx = this._origIdx;
    const left = this._left;
    const right = this._right;
    const axisArr = this._axis;
    const pts = this.points;

    const resNodes = new Array(k);
    const resDistSq = new Float64Array(k);
    let count = 0;

    const search = (idx) => {
      const dx = qx - px[idx];
      const dy = qy - py[idx];
      const distSq = dx * dx + dy * dy;

      if (count < k || distSq < resDistSq[count - 1]) {
        const pt = pts[origIdx[idx]];
        if (!filterFn || filterFn(pt)) {
          let pos = count < k ? count++ : count - 1;
          while (pos > 0 && distSq < resDistSq[pos - 1]) {
            resDistSq[pos] = resDistSq[pos - 1];
            resNodes[pos] = resNodes[pos - 1];
            pos--;
          }
          resDistSq[pos] = distSq;
          resNodes[pos] = pt;
        }
      }

      const worstDistSq = count < k ? Infinity : resDistSq[count - 1];
      const axisVal = axisArr[idx] === 0 ? dx : dy;
      const first = axisVal <= 0 ? left[idx] : right[idx];
      const second = axisVal <= 0 ? right[idx] : left[idx];

      if (first !== -1) search(first);
      if (second !== -1 && axisVal * axisVal < worstDistSq) {
        search(second);
      }
    };

    search(this._root);
    const results = new Array(count);
    for (let i = 0; i < count; i++) {
      results[i] = {
        node: resNodes[i],
        distSq: resDistSq[i],
        distance: Math.sqrt(resDistSq[i]),
      };
    }
    return results;
  }
}

/**
 * Priority queue for Dijkstra / A* shortest path algorithm.
 */
class MinHeap {
  constructor() {
    this.heap = [];
  }

  push(item) {
    this.heap.push(item);
    this._up(this.heap.length - 1);
  }

  pop() {
    if (this.heap.length === 0) return null;
    const top = this.heap[0];
    const bottom = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = bottom;
      this._down(0);
    }
    return top;
  }

  get size() {
    return this.heap.length;
  }

  _up(i) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.heap[i].priority < this.heap[p].priority) {
        const tmp = this.heap[i];
        this.heap[i] = this.heap[p];
        this.heap[p] = tmp;
        i = p;
      } else break;
    }
  }

  _down(i) {
    const len = this.heap.length;
    while ((i << 1) + 1 < len) {
      let left = (i << 1) + 1;
      let right = left + 1;
      let smallest = i;
      if (this.heap[left].priority < this.heap[smallest].priority) smallest = left;
      if (right < len && this.heap[right].priority < this.heap[smallest].priority) smallest = right;
      if (smallest !== i) {
        const tmp = this.heap[i];
        this.heap[i] = this.heap[smallest];
        this.heap[smallest] = tmp;
        i = smallest;
      } else break;
    }
  }
}

/**
 * Planar metric road network graph with 2-Core KD-Tree, LCC pruning, Edge Densification,
 * and Corridor-Constrained Self-Avoiding A* routing.
 */
export class RoadNetworkGraph {
  constructor(centerLatLon = [25.034, 121.564]) {
    this.centerLatLon = [centerLatLon[0], centerLatLon[1]];
    this.cosLat = Math.max(0.01, Math.cos((this.centerLatLon[0] * Math.PI) / 180));
    this.nodes = new Map(); // id -> { id, x, y, lat, lng, isDeadEnd }
    this.adj = new Map(); // u -> Map(v -> minLength)
    this.kdtree = null;
    this.coreKdTree = null;
    this.nodeList = [];
    this.minX = Infinity;
    this.minY = Infinity;
    this.maxX = -Infinity;
    this.maxY = -Infinity;
    this._nextSyntheticId = -1;
  }

  geoToXy(lat, lng) {
    const x = (lng - this.centerLatLon[1]) * M_PER_DEG_LAT * this.cosLat;
    const y = (lat - this.centerLatLon[0]) * M_PER_DEG_LAT;
    return [x, y];
  }

  xyToGeo(x, y) {
    const lat = this.centerLatLon[0] + y / M_PER_DEG_LAT;
    const lng = this.centerLatLon[1] + x / (M_PER_DEG_LAT * this.cosLat);
    return [lat, lng];
  }

  addNode(id, x, y, lat = null, lng = null) {
    if (lat == null || lng == null) {
      const geo = this.xyToGeo(x, y);
      lat = geo[0];
      lng = geo[1];
    }
    const node = { id, x, y, lat, lng, isDeadEnd: false };
    this.nodes.set(id, node);
    if (!this.adj.has(id)) this.adj.set(id, new Map());
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (y < this.minY) this.minY = y;
    if (y > this.maxY) this.maxY = y;
    return node;
  }

  addEdge(u, v, length = null, tags = null) {
    if (u === v) return;
    const nU = this.nodes.get(u);
    const nV = this.nodes.get(v);
    if (!nU || !nV) return;
    const dist = length != null ? length : Math.hypot(nU.x - nV.x, nU.y - nV.y);
    if (!this.adj.has(u)) this.adj.set(u, new Map());
    const m = this.adj.get(u);
    const prev = m.get(v);
    if (prev == null || dist < prev) {
      m.set(v, dist);
    }
    if (tags && typeof tags === 'object') {
      RoadNetworkGraph._mergeNodeAttrs(nU, tags);
      RoadNetworkGraph._mergeNodeAttrs(nV, tags);
    }
  }

  static _normalizeTravelMode(mode) {
    if (mode === 'walk') return 'foot';
    if (mode === 'drive') return 'car';
    return mode;
  }

  static _isRestrictedHighway(hw) {
    return (
      hw === 'motorway' ||
      hw === 'motorway_link' ||
      hw === 'trunk' ||
      hw === 'trunk_link' ||
      (typeof hw === 'string' && hw.endsWith('_link'))
    );
  }

  static _mergeNodeAttrs(node, attrs) {
    if (!node || !attrs || typeof attrs !== 'object') return;
    const hasIncomingHw = attrs.highway != null && attrs.highway !== '';
    if (!node._hasWayAttrs) {
      node._hasWayAttrs = true;
      if (hasIncomingHw) node.highway = attrs.highway;
      if (attrs.hasExplicitFoot != null) node.hasExplicitFoot = Boolean(attrs.hasExplicitFoot);
      if (attrs.hasExplicitBike != null) node.hasExplicitBike = Boolean(attrs.hasExplicitBike);
      if (attrs.isSlowOrFrontage != null) node.isSlowOrFrontage = Boolean(attrs.isSlowOrFrontage);
      if (attrs.isExpressway != null) node.isExpressway = Boolean(attrs.isExpressway);
      if (attrs.isHighway != null) node.isHighway = Boolean(attrs.isHighway);
      if (attrs.isElevated != null) node.isElevated = Boolean(attrs.isElevated);
    } else {
      if (hasIncomingHw) {
        if (
          !node.highway ||
          (RoadNetworkGraph._isRestrictedHighway(node.highway) &&
            !RoadNetworkGraph._isRestrictedHighway(attrs.highway))
        ) {
          node.highway = attrs.highway;
        }
      }
      if (attrs.hasExplicitFoot != null) node.hasExplicitFoot = Boolean(node.hasExplicitFoot || attrs.hasExplicitFoot);
      if (attrs.hasExplicitBike != null) node.hasExplicitBike = Boolean(node.hasExplicitBike || attrs.hasExplicitBike);
      if (attrs.isSlowOrFrontage != null) node.isSlowOrFrontage = Boolean(node.isSlowOrFrontage || attrs.isSlowOrFrontage);
      if (hasIncomingHw || attrs._hasWayAttrs) {
        node.isExpressway = Boolean(node.isExpressway && Boolean(attrs.isExpressway));
        node.isHighway = Boolean(node.isHighway && Boolean(attrs.isHighway));
        node.isElevated = Boolean(node.isElevated && Boolean(attrs.isElevated));
      } else {
        if (attrs.isExpressway != null) node.isExpressway = Boolean(node.isExpressway && attrs.isExpressway);
        if (attrs.isHighway != null) node.isHighway = Boolean(node.isHighway && attrs.isHighway);
        if (attrs.isElevated != null) node.isElevated = Boolean(node.isElevated && attrs.isElevated);
      }
    }
    if (attrs.allowedModes) {
      if (!node.allowedModes) node.allowedModes = new Set();
      for (const m of attrs.allowedModes) {
        node.allowedModes.add(RoadNetworkGraph._normalizeTravelMode(m));
      }
    }
    if (attrs.mode) {
      if (!node.allowedModes) node.allowedModes = new Set();
      node.allowedModes.add(RoadNetworkGraph._normalizeTravelMode(attrs.mode));
    }
  }

  /**
   * Checks if a graph node is valid and allowed for the given travel mode.
   * Ensures pedestrians/runners never snap or route onto motorways, expressways,
   * or roads where foot traffic is forbidden.
   */
  isNodeAllowedForTravelMode(node, travelMode = 'foot') {
    if (!node) return false;
    const degree = this.adj.get(node.id)?.size || 0;
    if (degree === 0) return false;
    return RoadNetworkGraph.isNodeAllowedForTravelMode(node, travelMode);
  }

  static isNodeAllowedForTravelMode(node, travelMode = 'foot') {
    if (!node) return false;
    const mode = RoadNetworkGraph._normalizeTravelMode(travelMode);

    if (node.allowedModes && node.allowedModes.size > 0) {
      if (!node.allowedModes.has(mode) && !node.allowedModes.has('any')) {
        return false;
      }
    }

    const hw = node.highway || '';
    if (mode === 'foot') {
      const hasFootAccess = Boolean(node.hasExplicitFoot || node.isSlowOrFrontage);
      if (hw === 'motorway' || hw === 'motorway_link') return false;
      if ((hw === 'trunk' || hw === 'trunk_link') && !hasFootAccess) return false;
      if (node.isExpressway && !hasFootAccess) return false;
      if (node.isHighway && !hasFootAccess) return false;
      if (hw.endsWith('_link') && (hw === 'primary_link' || node.isElevated) && !hasFootAccess) return false;
      if (node.isElevated && (hw === 'primary' || hw === 'trunk') && !hasFootAccess) return false;
      if (node.tags && (node.tags.foot === 'no' || node.tags.pedestrian === 'no' || node.tags.access === 'no' || node.tags.access === 'private' || node.tags.motorroad === 'yes')) return false;
    } else if (mode === 'bike') {
      const hasBikeAccess = Boolean(node.hasExplicitBike || node.isSlowOrFrontage);
      if (hw === 'motorway' || hw === 'motorway_link') return false;
      if ((hw === 'trunk' || hw === 'trunk_link') && !hasBikeAccess) return false;
      if (node.isExpressway && !hasBikeAccess) return false;
      if (node.isHighway && !hasBikeAccess) return false;
      if (hw.endsWith('_link') && (node.isElevated || node.isExpressway || node.isHighway) && !hasBikeAccess) return false;
      if (node.isElevated && (hw === 'primary' || hw === 'trunk') && !hasBikeAccess) return false;
      if (hw === 'steps' && !node.hasExplicitBike) return false;
      if (node.tags && (node.tags.bicycle === 'no' || node.tags.access === 'no' || node.tags.access === 'private' || node.tags.motorroad === 'yes')) return false;
    } else if (mode === 'motorcycle') {
      if (hw === 'motorway' || hw === 'motorway_link') return false;
      if (node.isExpressway && !node.isSlowOrFrontage && node.tags?.motorcycle !== 'yes') return false;
      if (hw === 'footway' || hw === 'steps' || hw === 'pedestrian' || hw === 'cycleway' || hw === 'path' || hw === 'bridleway') return false;
      if (node.tags && (node.tags.motorcycle === 'no' || node.tags.motor_vehicle === 'no' || node.tags.access === 'no' || node.tags.access === 'private')) return false;
    } else if (mode === 'car' || mode === 'drive') {
      if (hw === 'footway' || hw === 'steps' || hw === 'pedestrian' || hw === 'cycleway' || hw === 'path' || hw === 'bridleway' || hw === 'track') return false;
      if (node.tags && (node.tags.motorcar === 'no' || node.tags.motor_vehicle === 'no' || node.tags.access === 'no' || node.tags.access === 'private')) return false;
    }
    return true;
  }

  hasAsymmetricEdges() {
    for (const [u, edges] of this.adj.entries()) {
      if (!this.nodes.has(u)) continue;
      for (const v of edges.keys()) {
        if (!this.nodes.has(v) || u === v) continue;
        const rev = this.adj.get(v);
        if (!rev || !rev.has(u)) return true;
      }
    }
    return false;
  }

  _computeStronglyConnectedComponents() {
    let nextIndex = 0;
    const indexMap = new Map();
    const lowLink = new Map();
    const onStack = new Set();
    const tarjanStack = [];
    const sccs = [];

    for (const rootId of this.nodes.keys()) {
      if (indexMap.has(rootId)) continue;
      const callStack = [{ id: rootId, nbrs: Array.from(this.adj.get(rootId)?.keys() || []), nextNbr: 0 }];
      indexMap.set(rootId, nextIndex);
      lowLink.set(rootId, nextIndex);
      nextIndex++;
      tarjanStack.push(rootId);
      onStack.add(rootId);

      while (callStack.length > 0) {
        const frame = callStack[callStack.length - 1];
        const u = frame.id;
        if (frame.nextNbr < frame.nbrs.length) {
          const v = frame.nbrs[frame.nextNbr++];
          if (!this.nodes.has(v) || v === u) continue;
          if (!indexMap.has(v)) {
            indexMap.set(v, nextIndex);
            lowLink.set(v, nextIndex);
            nextIndex++;
            tarjanStack.push(v);
            onStack.add(v);
            callStack.push({ id: v, nbrs: Array.from(this.adj.get(v)?.keys() || []), nextNbr: 0 });
          } else if (onStack.has(v)) {
            if (indexMap.get(v) < lowLink.get(u)) {
              lowLink.set(u, indexMap.get(v));
            }
          }
        } else {
          callStack.pop();
          if (lowLink.get(u) === indexMap.get(u)) {
            const scc = [];
            while (true) {
              const w = tarjanStack.pop();
              onStack.delete(w);
              scc.push(w);
              if (w === u) break;
            }
            sccs.push(scc);
          }
          if (callStack.length > 0) {
            const parent = callStack[callStack.length - 1].id;
            if (lowLink.get(u) < lowLink.get(parent)) {
              lowLink.set(parent, lowLink.get(u));
            }
          }
        }
      }
    }
    return sccs;
  }

  /**
   * Prunes disconnected road islands by retaining only the main connected component
   * (either the component containing the anchor if substantial, or the Largest Connected Component).
   * For directed graphs (one-way streets), uses iterative Tarjan's SCC so one-way traps are pruned.
   */
  pruneToMainComponent(anchorXY = [0, 0], options = {}) {
    if (this.nodes.size < 4) return;

    const isDirected = options.directed ?? this.hasAsymmetricEdges();
    let components = null;

    if (isDirected) {
      const sccs = this._computeStronglyConnectedComponents();
      sccs.sort((a, b) => b.length - a.length);
      if (sccs.length > 0 && sccs[0].length >= 2) {
        components = sccs;
      }
    }

    if (!components) {
      // Build undirected adjacency view
      const undir = new Map();
      for (const id of this.nodes.keys()) undir.set(id, []);
      for (const [u, edges] of this.adj.entries()) {
        for (const v of edges.keys()) {
          if (this.nodes.has(v)) {
            undir.get(u).push(v);
            undir.get(v).push(u);
          }
        }
      }

      const visited = new Set();
      components = [];

      for (const startId of this.nodes.keys()) {
        if (visited.has(startId)) continue;
        const comp = [];
        const queue = [startId];
        visited.add(startId);
        let head = 0;
        while (head < queue.length) {
          const u = queue[head++];
          comp.push(u);
          const nbrs = undir.get(u) || [];
          for (let i = 0; i < nbrs.length; i++) {
            const v = nbrs[i];
            if (!visited.has(v)) {
              visited.add(v);
              queue.push(v);
            }
          }
        }
        components.push(comp);
      }
    }

    if (components.length <= 1) return;

    components.sort((a, b) => b.length - a.length);
    let chosen = components[0];

    // If anchorXY is provided, check if a component near anchor is large enough (>= 25% of largest)
    if (anchorXY && Number.isFinite(anchorXY[0]) && Number.isFinite(anchorXY[1])) {
      let bestAnchorComp = null;
      let bestDistSq = Infinity;
      const minAcceptableSize = Math.max(15, Math.floor(components[0].length * 0.25));
      for (const comp of components) {
        if (comp.length < minAcceptableSize) continue;
        for (const nid of comp) {
          const n = this.nodes.get(nid);
          const dSq = (n.x - anchorXY[0]) ** 2 + (n.y - anchorXY[1]) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestAnchorComp = comp;
          }
        }
      }
      if (bestAnchorComp) chosen = bestAnchorComp;
    }

    const keepSet = new Set(chosen);
    this.minX = Infinity;
    this.minY = Infinity;
    this.maxX = -Infinity;
    this.maxY = -Infinity;

    for (const [id, node] of this.nodes.entries()) {
      if (!keepSet.has(id)) {
        this.nodes.delete(id);
        this.adj.delete(id);
      } else {
        if (node.x < this.minX) this.minX = node.x;
        if (node.x > this.maxX) this.maxX = node.x;
        if (node.y < this.minY) this.minY = node.y;
        if (node.y > this.maxY) this.maxY = node.y;
      }
    }

    for (const edges of this.adj.values()) {
      for (const v of edges.keys()) {
        if (!keepSet.has(v)) edges.delete(v);
      }
    }
  }

  /**
   * Subdivides long edges (> maxEdgeLengthM) by inserting intermediate nodes
   * so KD-Tree snapping can snap accurately onto the middle of long streets.
   */
  densifyEdges(maxEdgeLengthM = 28) {
    if (!(maxEdgeLengthM > 5) || this.nodes.size === 0) return;

    const processedPairs = new Set();
    const edgesToSplit = [];

    for (const [u, nbrs] of this.adj.entries()) {
      for (const [v, len] of nbrs.entries()) {
        if (len <= maxEdgeLengthM) continue;
        const pairKey = String(u) < String(v) ? `${u}_${v}` : `${v}_${u}`;
        if (processedPairs.has(pairKey)) continue;
        processedPairs.add(pairKey);
        const reverseLen = this.adj.get(v)?.get(u);
        edgesToSplit.push({
          u,
          v,
          len,
          bidirectional: reverseLen != null,
        });
      }
    }

    for (const { u, v, len, bidirectional } of edgesToSplit) {
      const nU = this.nodes.get(u);
      const nV = this.nodes.get(v);
      if (!nU || !nV) continue;

      const steps = Math.min(12, Math.ceil(len / maxEdgeLengthM));
      if (steps <= 1) continue;

      this.adj.get(u)?.delete(v);
      if (bidirectional) this.adj.get(v)?.delete(u);

      const segLen = len / steps;
      let prevId = u;
      for (let s = 1; s < steps; s++) {
        const frac = s / steps;
        const mx = nU.x + (nV.x - nU.x) * frac;
        const my = nU.y + (nV.y - nU.y) * frac;
        const midId = `sub_${Math.abs(this._nextSyntheticId--)}`;
        const midNode = this.addNode(midId, mx, my);
        if (nU._hasWayAttrs || nU.highway || nU.allowedModes) {
          RoadNetworkGraph._mergeNodeAttrs(midNode, nU);
        }
        if (nV._hasWayAttrs || nV.highway || nV.allowedModes) {
          RoadNetworkGraph._mergeNodeAttrs(midNode, nV);
        }
        this.addEdge(prevId, midId, segLen);
        if (bidirectional) this.addEdge(midId, prevId, segLen);
        prevId = midId;
      }
      this.addEdge(prevId, v, segLen);
      if (bidirectional) this.addEdge(v, prevId, segLen);
    }
  }

  /**
   * Identifies dead-end trees / cul-de-sacs via iterative leaf peeling (2-core decomposition).
   * For directed graphs, also peels one-way sinks/sources (in-degree 0 or out-degree 0).
   * Nodes on dead-end branches get `node.isDeadEnd = true`.
   */
  markDeadEndNodes(options = {}) {
    const undir = new Map();
    for (const id of this.nodes.keys()) undir.set(id, new Set());

    for (const [u, edges] of this.adj.entries()) {
      for (const v of edges.keys()) {
        if (this.nodes.has(v) && u !== v) {
          undir.get(u).add(v);
          undir.get(v).add(u);
        }
      }
    }

    const degree = new Map();
    const queue = [];
    for (const [id, nbrs] of undir.entries()) {
      const deg = nbrs.size;
      degree.set(id, deg);
      if (deg <= 1) queue.push(id);
    }

    const peeled = new Set(queue);
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      const nbrs = undir.get(u);
      if (!nbrs) continue;
      for (const v of nbrs) {
        if (peeled.has(v)) continue;
        const nextDeg = (degree.get(v) || 0) - 1;
        degree.set(v, nextDeg);
        if (nextDeg <= 1) {
          peeled.add(v);
          queue.push(v);
        }
      }
    }

    for (const [id, node] of this.nodes.entries()) {
      node.isDeadEnd = peeled.has(id);
    }

    const isDirected = options.directed ?? this.hasAsymmetricEdges();
    if (isDirected) {
      const inNbrs = new Map();
      const outNbrs = new Map();
      for (const id of this.nodes.keys()) {
        inNbrs.set(id, new Set());
        outNbrs.set(id, new Set());
      }
      for (const [u, edges] of this.adj.entries()) {
        if (!this.nodes.has(u)) continue;
        for (const v of edges.keys()) {
          if (this.nodes.has(v) && u !== v) {
            outNbrs.get(u).add(v);
            inNbrs.get(v).add(u);
          }
        }
      }
      const dirPeeled = new Set();
      const dirQueue = [];
      for (const id of this.nodes.keys()) {
        if (inNbrs.get(id).size === 0 || outNbrs.get(id).size === 0) {
          dirPeeled.add(id);
          dirQueue.push(id);
        }
      }
      let dHead = 0;
      while (dHead < dirQueue.length) {
        const u = dirQueue[dHead++];
        const outs = outNbrs.get(u);
        const ins = inNbrs.get(u);
        if (outs) {
          for (const v of outs) {
            if (dirPeeled.has(v)) continue;
            const vIn = inNbrs.get(v);
            vIn.delete(u);
            if (vIn.size === 0) {
              dirPeeled.add(v);
              dirQueue.push(v);
            }
          }
        }
        if (ins) {
          for (const v of ins) {
            if (dirPeeled.has(v)) continue;
            const vOut = outNbrs.get(v);
            vOut.delete(u);
            if (vOut.size === 0) {
              dirPeeled.add(v);
              dirQueue.push(v);
            }
          }
        }
      }
      for (const id of dirPeeled) {
        const node = this.nodes.get(id);
        if (node) node.isDeadEnd = true;
      }
    }
  }

  buildIndex(options = {}) {
    if (options.pruneComponents !== false && this.nodes.size >= 4) {
      this.pruneToMainComponent(options.anchorXY || [0, 0], { directed: options.directed });
    }
    // Remove isolated / degree-0 nodes that have no routable edges
    for (const [id, node] of this.nodes.entries()) {
      if (!this.adj.has(id) || this.adj.get(id).size === 0) {
        this.nodes.delete(id);
        this.adj.delete(id);
      }
    }
    if (options.densify !== false && this.nodes.size >= 4 && this.nodes.size <= 25000) {
      this.densifyEdges(options.maxEdgeLengthM || 28);
    }
    this.markDeadEndNodes({ directed: options.directed });

    this.nodeList = Array.from(this.nodes.values());
    this.kdtree = new KDTree2D(this.nodeList);

    const coreNodes = this.nodeList.filter((n) => !n.isDeadEnd);
    this.coreKdTree = coreNodes.length >= 8 ? new KDTree2D(coreNodes) : this.kdtree;
  }

  /**
   * Standard A*-accelerated shortest path on the road graph.
   */
  dijkstra(sourceId, targetId) {
    if (sourceId === targetId) return { path: [sourceId], length: 0 };
    const targetNode = this.nodes.get(targetId);
    if (!this.nodes.has(sourceId) || !targetNode) return null;

    const dist = new Map();
    const prev = new Map();
    const visited = new Set();
    const heap = new MinHeap();

    dist.set(sourceId, 0);
    heap.push({ id: sourceId, priority: 0 });

    const tx = targetNode.x;
    const ty = targetNode.y;

    while (heap.size > 0) {
      const curr = heap.pop();
      const u = curr.id;
      if (visited.has(u)) continue;
      visited.add(u);

      if (u === targetId) break;

      const edges = this.adj.get(u);
      if (!edges) continue;

      const uDist = dist.get(u);
      for (const [v, weight] of edges.entries()) {
        if (visited.has(v)) continue;
        const newDist = uDist + weight;
        const oldDist = dist.get(v);
        if (oldDist == null || newDist < oldDist) {
          dist.set(v, newDist);
          prev.set(v, u);
          const vNode = this.nodes.get(v);
          const h = vNode ? Math.hypot(vNode.x - tx, vNode.y - ty) * 0.98 : 0;
          heap.push({ id: v, priority: newDist + h });
        }
      }
    }

    if (!dist.has(targetId)) return null;

    const path = [];
    let curr = targetId;
    while (curr !== undefined) {
      path.push(curr);
      curr = prev.get(curr);
    }
    path.reverse();
    return { path, length: dist.get(targetId) };
  }

  /**
   * Corridor-Constrained, Self-Avoiding A* Shortest Path:
   * Penalizes edges that stray far from the desired target segment (segStartXY -> segEndXY)
   * as well as edges already traversed in earlier legs and immediate 180-degree U-turns.
   */
  routeCorridor(
    sourceId,
    targetId,
    segStartXY = null,
    segEndXY = null,
    usedEdgeCounts = null,
    prevNodeId = null,
    corridorWeight = 0.022,
    recentEdgeSet = null
  ) {
    if (sourceId === targetId) return { path: [sourceId], length: 0 };
    const sourceNode = this.nodes.get(sourceId);
    const targetNode = this.nodes.get(targetId);
    if (!sourceNode || !targetNode) return null;

    const gCost = new Map();
    const trueLen = new Map();
    const prev = new Map();
    const visited = new Set();
    const heap = new MinHeap();

    gCost.set(sourceId, 0);
    trueLen.set(sourceId, 0);
    heap.push({ id: sourceId, priority: 0 });

    const tx = targetNode.x;
    const ty = targetNode.y;
    const pA = segStartXY || [sourceNode.x, sourceNode.y];
    const pB = segEndXY || [tx, ty];
    const abx = pB[0] - pA[0];
    const aby = pB[1] - pA[1];
    const abLenSq = abx * abx + aby * aby;

    const segDist = (x, y) => {
      if (abLenSq < 1e-6) return Math.hypot(x - pA[0], y - pA[1]);
      const u = Math.max(0, Math.min(1, ((x - pA[0]) * abx + (y - pA[1]) * aby) / abLenSq));
      return Math.hypot(x - (pA[0] + u * abx), y - (pA[1] + u * aby));
    };

    while (heap.size > 0) {
      const curr = heap.pop();
      const u = curr.id;
      if (visited.has(u)) continue;
      visited.add(u);

      if (u === targetId) break;

      const edges = this.adj.get(u);
      if (!edges) continue;

      const uNode = this.nodes.get(u);
      const uCost = gCost.get(u);
      const uLen = trueLen.get(u);

      for (const [v, weight] of edges.entries()) {
        if (visited.has(v)) continue;
        const vNode = this.nodes.get(v);
        if (!vNode) continue;

        let penaltyMultiplier = 1.0;

        // 1. Cross-track corridor deviation penalty (keeps route hugging the drawn segment)
        if (corridorWeight > 0) {
          const midX = 0.5 * (uNode.x + vNode.x);
          const midY = 0.5 * (uNode.y + vNode.y);
          const xtrackM = segDist(midX, midY);
          penaltyMultiplier += corridorWeight * Math.min(180, xtrackM);
        }

        // 2. Self-avoiding edge reuse penalty (prevents retracing and loop collapse)
        const edgeKey = String(u) < String(v) ? `${u}_${v}` : `${v}_${u}`;
        const isRecentTailEdge = recentEdgeSet && recentEdgeSet.has(edgeKey);
        if (isRecentTailEdge) {
          penaltyMultiplier += 0.35;
        } else {
          if (usedEdgeCounts) {
            const used = usedEdgeCounts.get(edgeKey) || 0;
            if (used > 0) {
              penaltyMultiplier += 2.4 * used;
            }
          }
          // 3. Immediate U-turn backtracking penalty at leg boundary
          if (u === sourceId && prevNodeId != null && v === prevNodeId) {
            penaltyMultiplier += 3.5;
          }
        }

        // 4. Slight penalty for entering dead-end branches unless target itself is on a dead end
        if (vNode.isDeadEnd && !targetNode.isDeadEnd) {
          penaltyMultiplier += 1.5;
        }

        const stepCost = weight * penaltyMultiplier;
        const newCost = uCost + stepCost;
        const oldCost = gCost.get(v);

        if (oldCost == null || newCost < oldCost) {
          gCost.set(v, newCost);
          trueLen.set(v, uLen + weight);
          prev.set(v, u);
          const h = Math.hypot(vNode.x - tx, vNode.y - ty) * 0.98;
          heap.push({ id: v, priority: newCost + h });
        }
      }
    }

    if (!gCost.has(targetId)) return null;

    const path = [];
    let curr = targetId;
    while (curr !== undefined) {
      path.push(curr);
      curr = prev.get(curr);
    }
    path.reverse();
    return { path, length: trueLen.get(targetId) };
  }

  /**
   * Creates a synthetic urban street graph with irregular perturbations, diagonal avenues,
   * and an uncrossable river/park barrier to test obstacle avoidance.
   * Matches build_synthetic_city_graph from reference paper.
   */
  static buildSyntheticCityGraph(gridSize = 22, blockSizeM = 100.0, centerLatLon = [25.034, 121.564]) {
    const graph = new RoadNetworkGraph(centerLatLon);

    let seed = 7;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const uniform = (min, max) => min + rng() * (max - min);

    const halfGrid = (gridSize * blockSizeM) / 2;

    for (let ix = 0; ix < gridSize; ix++) {
      for (let iy = 0; iy < gridSize; iy++) {
        // Uncrossable river gap in the middle, except at bridge nodes (4, 10, 16)
        if (iy === Math.floor(gridSize / 2) && ix !== 4 && ix !== 10 && ix !== 16) {
          continue;
        }
        const nid = ix * gridSize + iy;
        const jitterX = uniform(-18.0, 18.0);
        const jitterY = uniform(-18.0, 18.0);
        const x = ix * blockSizeM - halfGrid + jitterX;
        const y = iy * blockSizeM - halfGrid + jitterY;
        graph.addNode(nid, x, y);
      }
    }

    const nodesSet = new Set(graph.nodes.keys());
    for (let ix = 0; ix < gridSize; ix++) {
      for (let iy = 0; iy < gridSize; iy++) {
        const u = ix * gridSize + iy;
        if (!nodesSet.has(u)) continue;

        const neighbors = [[ix + 1, iy], [ix, iy + 1]];
        if ((ix + iy) % 4 === 0) {
          neighbors.push([ix + 1, iy + 1]);
        }

        for (const [nxIdx, nyIdx] of neighbors) {
          if (nxIdx >= 0 && nxIdx < gridSize && nyIdx >= 0 && nyIdx < gridSize) {
            const v = nxIdx * gridSize + nyIdx;
            if (nodesSet.has(v)) {
              graph.addEdge(u, v);
              graph.addEdge(v, u);
            }
          }
        }
      }
    }

    graph.buildIndex({ densify: true, maxEdgeLengthM: 35 });
    return graph;
  }

  /**
   * Creates a well-connected fallback urban street network (blocks + diagonal avenues)
   * without an artificial river barrier through the origin, used when offline or in non-live test hooks.
   */
  static buildFallbackUrbanGraph(distM = 1800, centerLatLon = [25.034, 121.564]) {
    const graph = new RoadNetworkGraph(centerLatLon);
    const blockSizeM = 85.0;
    const gridSize = Math.max(24, Math.min(44, Math.ceil((distM * 2.1) / blockSizeM)));
    const halfGrid = (gridSize * blockSizeM) / 2;

    for (let ix = 0; ix < gridSize; ix++) {
      for (let iy = 0; iy < gridSize; iy++) {
        const nid = ix * gridSize + iy;
        const x = ix * blockSizeM - halfGrid;
        const y = iy * blockSizeM - halfGrid;
        graph.addNode(nid, x, y);
      }
    }

    for (let ix = 0; ix < gridSize; ix++) {
      for (let iy = 0; iy < gridSize; iy++) {
        const u = ix * gridSize + iy;
        const neighbors = [
          [ix + 1, iy],
          [ix, iy + 1],
        ];
        if ((ix + iy) % 3 === 0) {
          neighbors.push([ix + 1, iy + 1]);
        }
        if ((ix - iy + gridSize) % 4 === 0) {
          neighbors.push([ix + 1, iy - 1]);
        }

        for (const [nxIdx, nyIdx] of neighbors) {
          if (nxIdx >= 0 && nxIdx < gridSize && nyIdx >= 0 && nyIdx < gridSize) {
            const v = nxIdx * gridSize + nyIdx;
            graph.addEdge(u, v);
            graph.addEdge(v, u);
          }
        }
      }
    }

    graph.buildIndex({ densify: true, maxEdgeLengthM: 30 });
    return graph;
  }

  /**
   * Parses Overpass JSON response (`out geom qt` or `out skel`) into `graph`.
   */
  static populateFromOverpassData(graph, data, mode = 'walk') {
    if (!data || !Array.isArray(data.elements)) return 0;
    const normMode = RoadNetworkGraph._normalizeTravelMode(mode);
    if (!graph.travelMode) graph.travelMode = normMode;

    // 1. Add standalone node elements if present (`out skel` / `out body`)
    for (const el of data.elements) {
      if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
        const [x, y] = graph.geoToXy(el.lat, el.lon);
        graph.addNode(el.id, x, y, el.lat, el.lon);
      }
    }

    // 2. Process way elements (both `out geom qt` embedded geometry and node-ref lists)
    let edgeCount = 0;
    for (const el of data.elements) {
      if (el.type !== 'way') continue;
      const tags = el.tags || {};

      // Skip impassable / private roads
      if (tags.area === 'yes') continue;
      if (tags.access === 'private' || tags.access === 'no') continue;

      const isCar = mode === 'car' || mode === 'drive';
      const isMotorcycle = mode === 'motorcycle';
      const isMotorVehicle = isCar || isMotorcycle;
      const isPedestrian = mode === 'walk' || mode === 'foot';
      const isBike = mode === 'bike';

      const hw = tags.highway || '';
      const nameStr = [
        tags.name,
        tags['name:zh'],
        tags['name:en'],
        tags.ref,
        tags.destination,
        tags['destination:ref'],
        tags.description,
      ].filter(Boolean).join(' ');

      // Check explicit pedestrian infrastructure
      const hasExplicitFoot =
        tags.foot === 'yes' ||
        tags.foot === 'designated' ||
        tags.foot === 'permissive' ||
        tags.sidewalk === 'yes' ||
        tags.sidewalk === 'both' ||
        tags.sidewalk === 'left' ||
        tags.sidewalk === 'right' ||
        tags.sidewalk === 'separate' ||
        tags['sidewalk:left'] === 'yes' ||
        tags['sidewalk:right'] === 'yes' ||
        tags['sidewalk:both'] === 'yes';

      const isBannedFoot =
        tags.foot === 'no' ||
        tags.foot === 'private' ||
        tags.foot === 'use_sidepath' ||
        tags.pedestrians === 'no' ||
        tags.pedestrian === 'no' ||
        tags.access === 'no' ||
        tags.access === 'private' ||
        tags.sidewalk === 'no' ||
        tags.sidewalk === 'none' ||
        tags.footway === 'no' ||
        tags.motorroad === 'yes' ||
        tags.expressway === 'yes' ||
        tags.toll === 'yes';

      // Check explicit bicycle infrastructure
      const hasExplicitBike =
        tags.bicycle === 'yes' ||
        tags.bicycle === 'designated' ||
        tags.bicycle === 'permissive' ||
        Boolean(tags.cycleway) ||
        Boolean(tags['cycleway:left']) ||
        Boolean(tags['cycleway:right']) ||
        Boolean(tags['cycleway:both']);

      const isBannedBike =
        tags.bicycle === 'no' ||
        tags.bicycle === 'private' ||
        tags.bicycle === 'use_sidepath' ||
        tags.access === 'no' ||
        tags.access === 'private';

      // Mode-specific negative access tags
      if (isPedestrian && isBannedFoot) continue;
      if (isBike && isBannedBike) continue;
      if (isMotorVehicle && (tags.motor_vehicle === 'no' || tags.motor_vehicle === 'private')) continue;
      if (isMotorcycle && (tags.motorcycle === 'no' || tags.motorcycle === 'private')) continue;
      if (isCar && (tags.motorcar === 'no' || tags.motorcar === 'private')) continue;

      // Distinguish slow lane / frontage road / surface road from expressway mainlines
      const isSlowOrFrontage = /慢車道|側車道|平面|機慢車|機車道|Frontage|Side\s*Road|Service/i.test(nameStr);

      // Detect expressway / viaduct / highway interchange keywords
      const isExpresswayKeyword = /高架|快速道路|快速公路|高速公路|國道|交流道|匝道|引道|環快|快速路|公路|專用道|快車道|主線|外環|台6\d|台7[2468]|台8[2468]|Freeway|Motorway|Expressway|Highway|Flyover|Viaduct|Parkway|Bypass|Tollway|Turnpike|Autobahn|Autopista|Slip\s*road|Ramp|Overpass|Underpass/i.test(nameStr);
      const isExpresswayTag = tags.motorroad === 'yes' || tags.expressway === 'yes';
      const isExpresswayMain = isExpresswayTag || (isExpresswayKeyword && !isSlowOrFrontage);

      const isMotorway = hw === 'motorway' || hw === 'motorway_link';
      const isTrunk = hw === 'trunk';
      const isLink = hw.endsWith('_link');
      const isElevated = tags.bridge === 'yes' || (Number(tags.layer) >= 1);
      const isTunnel = tags.tunnel === 'yes' || (Number(tags.layer) <= -1);
      const speed = parseInt(tags.maxspeed, 10);
      const isHighSpeed = Number.isFinite(speed) && speed >= 70;
      const isModerateHighSpeed = Number.isFinite(speed) && speed >= 60;

      // 1. Motorway / Freeway: STRICTLY car/drive only. Foot, bike, motorcycle forbidden.
      if (isMotorway && !isCar) continue;

      // 2. Expressway main carriage / viaducts (快速道路主線快車道 / 高架橋快車道)
      if (isExpresswayMain) {
        if (isPedestrian && !hasExplicitFoot) continue;
        if (isBike && !hasExplicitBike) continue;
        if (isMotorcycle && (tags.motorcycle !== 'yes' && tags.motor_vehicle !== 'yes')) continue;
        if (!isCar && !isMotorcycle && !hasExplicitFoot && !hasExplicitBike) continue;
      }

      // 3. Highway Interchange Ramps & Connectors (_link: trunk_link, primary_link, etc.)
      if (isLink) {
        if (isPedestrian && !hasExplicitFoot) continue;
        if (isBike && !hasExplicitBike && (hw === 'motorway_link' || hw === 'trunk_link' || isExpresswayKeyword || isElevated)) continue;
        if (isMotorcycle && (tags.motorcycle === 'no' || tags.motor_vehicle === 'no')) continue;
      }

      // 4. Trunk Roads (省道主線 / 快速公路主線)
      if (isTrunk) {
        // Pedestrians strictly forbidden unless sidewalk, explicit foot tag, or slow lane
        if (isPedestrian && !hasExplicitFoot && !isSlowOrFrontage) continue;
        // Bicycles forbidden if expressway, elevated, high-speed, or trunk without bike infrastructure
        if (isBike && !hasExplicitBike && !isSlowOrFrontage && (isExpresswayKeyword || isElevated || isHighSpeed || isExpresswayTag)) continue;
        if (isMotorcycle && (isExpresswayTag || isExpresswayKeyword) && !isSlowOrFrontage && tags.motorcycle !== 'yes' && tags.motor_vehicle !== 'yes') continue;
      }

      // 5. Elevated Viaducts, Bridges & Tunnels on primary/trunk/secondary/link
      if ((isElevated || isTunnel) && (isTrunk || hw === 'primary' || hw === 'secondary' || isLink) && !isSlowOrFrontage) {
        if (isPedestrian && !hasExplicitFoot) continue;
        if (isBike && !hasExplicitBike && (isExpresswayKeyword || isHighSpeed || tags.oneway === 'yes')) continue;
      }

      // 6. High Speed Roads (maxspeed >= 70 km/h, or >= 60 km/h on elevated/link/trunk)
      if (isHighSpeed) {
        if (isPedestrian && !hasExplicitFoot) continue;
        if (isBike && !hasExplicitBike) continue;
      }
      if (isModerateHighSpeed && isPedestrian && !hasExplicitFoot && (isElevated || isTunnel || isLink || isTrunk || hw === 'primary')) continue;
      if (isPedestrian && hw === 'primary' && !hasExplicitFoot && (tags.oneway === 'yes' || tags.sidewalk === 'no' || tags.sidewalk === 'none')) continue;

      // 2. Footways, steps, cycleways: forbidden for motorized vehicles unless explicitly designated
      const isPedestrianOrCycleTrack =
        tags.highway === 'footway' ||
        tags.highway === 'steps' ||
        tags.highway === 'pedestrian' ||
        tags.highway === 'cycleway' ||
        tags.highway === 'bridleway' ||
        tags.highway === 'path';
      if (isMotorVehicle && isPedestrianOrCycleTrack) {
        if (isMotorcycle) {
          if (tags.motorcycle !== 'yes' && tags.motor_vehicle !== 'yes') continue;
        } else {
          if (tags.motorcar !== 'yes' && tags.motor_vehicle !== 'yes') continue;
        }
      }
      if (mode === 'bike' && tags.highway === 'steps' && tags.bicycle !== 'yes') continue;

      // 3. Directional oneway constraints by travel mode
      let isOneway = false;
      let isReverseOneway = false;

      if (isPedestrian) {
        // Pedestrians can walk in both directions unless specifically signed oneway:foot
        if (tags['oneway:foot'] === 'yes') isOneway = true;
        else if (tags['oneway:foot'] === '-1' || tags['oneway:foot'] === 'reverse') isReverseOneway = true;
      } else if (mode === 'bike') {
        const contraflowCycle =
          tags.cycleway === 'opposite' ||
          tags.cycleway === 'opposite_lane' ||
          tags.cycleway === 'opposite_track' ||
          tags['cycleway:left'] === 'opposite' ||
          tags['cycleway:right'] === 'opposite';
        if (tags['oneway:bicycle'] === 'no' || contraflowCycle) {
          isOneway = false;
          isReverseOneway = false;
        } else if (tags['oneway:bicycle'] === 'yes' || tags['oneway:bicycle'] === '1') {
          isOneway = true;
        } else if (tags['oneway:bicycle'] === '-1' || tags['oneway:bicycle'] === 'reverse') {
          isReverseOneway = true;
        } else {
          if (tags.oneway === 'yes' || tags.oneway === '1' || tags.oneway === 'true' || tags.junction === 'roundabout' || tags.junction === 'circular') {
            isOneway = true;
          } else if (tags.oneway === '-1' || tags.oneway === 'reverse') {
            isReverseOneway = true;
          }
        }
      } else if (isMotorcycle) {
        if (tags['oneway:motorcycle'] === 'no') {
          isOneway = false;
          isReverseOneway = false;
        } else if (tags['oneway:motorcycle'] === 'yes' || tags['oneway:motorcycle'] === '1') {
          isOneway = true;
        } else if (tags['oneway:motorcycle'] === '-1' || tags['oneway:motorcycle'] === 'reverse') {
          isReverseOneway = true;
        } else {
          if (tags.oneway === 'yes' || tags.oneway === '1' || tags.oneway === 'true' || tags.junction === 'roundabout' || tags.junction === 'circular') {
            isOneway = true;
          } else if (tags.oneway === '-1' || tags.oneway === 'reverse') {
            isReverseOneway = true;
          }
        }
      } else {
        // Car / driving
        if (tags['oneway:motorcar'] === 'no') {
          isOneway = false;
          isReverseOneway = false;
        } else if (tags['oneway:motorcar'] === 'yes' || tags['oneway:motorcar'] === '1') {
          isOneway = true;
        } else if (tags['oneway:motorcar'] === '-1' || tags['oneway:motorcar'] === 'reverse') {
          isReverseOneway = true;
        } else {
          if (tags.oneway === 'yes' || tags.oneway === '1' || tags.oneway === 'true' || tags.junction === 'roundabout' || tags.junction === 'circular' || isMotorway) {
            isOneway = true;
          } else if (tags.oneway === '-1' || tags.oneway === 'reverse') {
            isReverseOneway = true;
          }
        }
      }

      const addEdgePair = (u, v) => {
        if (isReverseOneway) {
          graph.addEdge(v, u);
        } else if (isOneway) {
          graph.addEdge(u, v);
        } else {
          graph.addEdge(u, v);
          graph.addEdge(v, u);
        }
        edgeCount++;
      };

      const hasGeom = Array.isArray(el.geometry) && el.geometry.length >= 2;
      const hasNodes = Array.isArray(el.nodes) && el.nodes.length >= 2;

      if (hasGeom) {
        const nodeAttrs = {
          highway: hw,
          hasExplicitFoot: Boolean(hasExplicitFoot),
          hasExplicitBike: Boolean(hasExplicitBike),
          isSlowOrFrontage: Boolean(isSlowOrFrontage),
          isExpressway: Boolean(isExpresswayMain || isExpresswayKeyword),
          isHighway: Boolean(isMotorway || isTrunk),
          isElevated: Boolean(isElevated),
          mode: normMode,
        };
        const nodeIds = [];
        for (let i = 0; i < el.geometry.length; i++) {
          const pt = el.geometry[i];
          if (!pt || typeof pt.lat !== 'number' || typeof pt.lon !== 'number') continue;
          const nid = hasNodes && el.nodes[i] != null ? el.nodes[i] : `w${el.id}_${i}`;
          let n = graph.nodes.get(nid);
          if (!n) {
            const [x, y] = graph.geoToXy(pt.lat, pt.lon);
            n = graph.addNode(nid, x, y, pt.lat, pt.lon);
          }
          RoadNetworkGraph._mergeNodeAttrs(n, nodeAttrs);
          nodeIds.push(nid);
        }

        for (let i = 0; i < nodeIds.length - 1; i++) {
          addEdgePair(nodeIds[i], nodeIds[i + 1]);
        }
      } else if (hasNodes) {
        const nodeAttrs = {
          highway: hw,
          hasExplicitFoot: Boolean(hasExplicitFoot),
          hasExplicitBike: Boolean(hasExplicitBike),
          isSlowOrFrontage: Boolean(isSlowOrFrontage),
          isExpressway: Boolean(isExpresswayMain || isExpresswayKeyword),
          isHighway: Boolean(isMotorway || isTrunk),
          isElevated: Boolean(isElevated),
          mode: normMode,
        };
        for (let i = 0; i < el.nodes.length - 1; i++) {
          const u = el.nodes[i];
          const v = el.nodes[i + 1];
          if (graph.nodes.has(u) && graph.nodes.has(v)) {
            RoadNetworkGraph._mergeNodeAttrs(graph.nodes.get(u), nodeAttrs);
            RoadNetworkGraph._mergeNodeAttrs(graph.nodes.get(v), nodeAttrs);
            addEdgePair(u, v);
          }
        }
      }
    }

    return edgeCount;
  }

  static computeQueryBounds(centerLatLon, distM) {
    const [cLat, cLng] = centerLatLon;
    const safeDistM = Math.max(900, Math.min(12000, Math.round(distM)));
    const cosLat = Math.max(0.01, Math.cos((cLat * Math.PI) / 180));
    const dLat = (safeDistM * 1.05) / M_PER_DEG_LAT;
    const dLng = (safeDistM * 1.05) / (M_PER_DEG_LAT * cosLat);
    return {
      south: cLat - dLat,
      west: cLng - dLng,
      north: cLat + dLat,
      east: cLng + dLng,
      safeDistM,
    };
  }

  static findCachedOsmGraph(bounds, mode, anchorGeo = null) {
    const normMode = RoadNetworkGraph._normalizeTravelMode(mode);
    const hasAnchor =
      Array.isArray(anchorGeo) &&
      Number.isFinite(anchorGeo[0]) &&
      Number.isFinite(anchorGeo[1]);
    let bestKey = null;
    let bestEntry = null;
    for (const [key, entry] of _osmGraphCache) {
      if (entry.mode !== normMode) continue;
      if (
        entry.bounds.south <= bounds.south &&
        entry.bounds.west <= bounds.west &&
        entry.bounds.north >= bounds.north &&
        entry.bounds.east >= bounds.east
      ) {
        if (hasAnchor && entry.graph?.kdtree) {
          const hit = entry.graph.kdtree.query(entry.graph.geoToXy(anchorGeo[0], anchorGeo[1]));
          if (!hit || hit.distance > 600) continue;
        }
        if (!bestEntry || entry.area < bestEntry.area) {
          bestKey = key;
          bestEntry = entry;
        }
      }
    }
    if (bestEntry) {
      _osmGraphCache.delete(bestKey);
      _osmGraphCache.set(bestKey, bestEntry);
      return bestEntry.graph;
    }
    return null;
  }

  static _putCachedOsmGraph(bounds, mode, graph) {
    const normMode = RoadNetworkGraph._normalizeTravelMode(mode);
    const area = Math.max(0, (bounds.north - bounds.south) * (bounds.east - bounds.west));
    while (_osmGraphCache.size >= MAX_OSM_CACHE_ENTRIES) {
      const oldestKey = _osmGraphCache.keys().next().value;
      _osmGraphCache.delete(oldestKey);
    }
    _osmGraphCache.set(`osm_${++_osmCacheSeq}`, {
      bounds: {
        south: bounds.south,
        west: bounds.west,
        north: bounds.north,
        east: bounds.east,
      },
      mode: normMode,
      graph,
      area,
    });
  }

  static clearOsmGraphCache() {
    _osmGraphCache.clear();
  }

  /**
   * Fetches complete real-world OSM road network via Overpass API and builds a connected,
   * densified planar graph. Gracefully falls back to synthetic urban network on offline/timeout.
   */
  static async fromOsm(centerLatLon, distM = 1800, mode = 'walk', options = {}) {
    const externalSignal = options.signal;
    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    const normMode = RoadNetworkGraph._normalizeTravelMode(mode);
    const {
      south: sNum,
      west: wNum,
      north: nNum,
      east: eNum,
      safeDistM,
    } = RoadNetworkGraph.computeQueryBounds(centerLatLon, distM);
    const reqBounds = { south: sNum, west: wNum, north: nNum, east: eNum };

    // Fast path for offline or automated test hooks (unless live Overpass is explicitly requested)
    const isTestHookMode =
      Boolean(options.useFallbackGraph) ||
      (typeof window !== 'undefined' &&
        Boolean(window.__mappingElfTestHooks) &&
        !window.__mappingElfTestHooks?.forceLiveOsm &&
        !options.forceLiveOsm);
    if ((typeof navigator !== 'undefined' && navigator?.onLine === false) || isTestHookMode) {
      const g = RoadNetworkGraph.buildFallbackUrbanGraph(safeDistM, centerLatLon);
      g.isRealOsm = false;
      g.travelMode = normMode;
      return g;
    }

    // Check in-memory spatial containment graph cache
    const cached = RoadNetworkGraph.findCachedOsmGraph(reqBounds, normMode, options.anchorGeo || centerLatLon);
    if (cached) {
      return cached;
    }

    const graph = new RoadNetworkGraph(centerLatLon);

    // Complete highway filter including primary/secondary/tertiary streets, links, footpaths, and crossings
    const highwayFilter =
      normMode === 'bike'
        ? 'cycleway|path|pedestrian|living_street|residential|unclassified|tertiary|secondary|primary|trunk|service|track|tertiary_link|secondary_link|primary_link|trunk_link|road'
        : normMode === 'car'
          ? 'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street|service|road'
          : normMode === 'motorcycle'
            ? 'trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street|service|road'
            : 'footway|path|pedestrian|living_street|residential|unclassified|tertiary|secondary|primary|trunk|service|cycleway|track|steps|tertiary_link|secondary_link|primary_link|trunk_link|road|bridleway|corridor|crossing';

    // Use bounding box query for fast Overpass R-tree spatial index lookup
    const south = sNum.toFixed(6);
    const west = wNum.toFixed(6);
    const north = nNum.toFixed(6);
    const east = eNum.toFixed(6);

    const query =
      `[out:json][timeout:18];` +
      `way["highway"~"^(${highwayFilter})$"](${south},${west},${north},${east});` +
      `out geom qt;`;

    const fastEndpoints = [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.private.coffee/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter',
    ];

    let data = null;
    const timeoutMs = options.timeoutMs || 14000;
    const raceScope = createAbortScope(null, externalSignal);

    const fetchFromEndpoint = async (ep) => {
      const postScope = createAbortScope(timeoutMs, raceScope.signal);
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: new URLSearchParams({ data: query }),
          signal: postScope.signal,
        });
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && Array.isArray(parsed.elements) && parsed.elements.length > 0) {
            return parsed;
          }
        }
      } catch (postErr) {
        if (raceScope.signal.aborted) throw postErr;
        const getScope = createAbortScope(Math.min(10000, timeoutMs), raceScope.signal);
        try {
          const resGet = await fetch(`${ep}?data=${encodeURIComponent(query)}`, {
            signal: getScope.signal,
          });
          if (resGet.ok) {
            const parsed = await resGet.json();
            if (parsed && Array.isArray(parsed.elements) && parsed.elements.length > 0) {
              return parsed;
            }
          }
        } finally {
          getScope.cleanup();
        }
      } finally {
        postScope.cleanup();
      }
      throw new Error(`Overpass endpoint failed: ${ep}`);
    };

    try {
      data = await Promise.any(fastEndpoints.map((ep) => fetchFromEndpoint(ep)));
    } catch (_err) {
      data = null;
    } finally {
      raceScope.abort();
      raceScope.cleanup();
    }

    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    if (data && Array.isArray(data.elements)) {
      RoadNetworkGraph.populateFromOverpassData(graph, data, normMode);

      if (graph.nodes.size >= 12) {
        const anchorXY = Array.isArray(options.anchorGeo)
          ? graph.geoToXy(options.anchorGeo[0], options.anchorGeo[1])
          : [0, 0];
        graph.buildIndex({
          pruneComponents: true,
          anchorXY,
          densify: true,
          maxEdgeLengthM: 25,
        });
        graph.isRealOsm = true;
        graph.travelMode = normMode;
        graph.osmBounds = reqBounds;
        RoadNetworkGraph._putCachedOsmGraph(reqBounds, normMode, graph);
        return graph;
      }
    }

    // Fallback to well-connected urban street graph centered at location
    const fallback = RoadNetworkGraph.buildFallbackUrbanGraph(safeDistM, centerLatLon);
    fallback.isRealOsm = false;
    fallback.travelMode = normMode;
    return fallback;
  }
}

/**
 * GIS Road Network Route Optimizer for GPS Art.
 * Matches a 2D vector pattern onto a real-world traversable road network.
 */
export class GPSArtOptimizer {
  constructor(graph) {
    this.G = graph;
    this.kdtree = graph.kdtree;
    this.coreKdTree = graph.coreKdTree || graph.kdtree;
    this.minX = graph.minX;
    this.minY = graph.minY;
    this.maxX = graph.maxX;
    this.maxY = graph.maxY;
  }

  /**
   * Snaps a planar target point to the road network, preferring 2-core (non-dead-end)
   * streets to avoid cul-de-sac spikes unless a dead-end node is much closer at a sharp corner.
   */
  snapPointToRoad(pt, isCorner = false, options = {}) {
    const travelMode = options.travelMode || this.G?.travelMode || null;
    const filterFn = travelMode && this.G.isNodeAllowedForTravelMode
      ? (node) => this.G.isNodeAllowedForTravelMode(node, travelMode)
      : null;

    const allHit = this.kdtree ? this.kdtree.query(pt, filterFn) : null;
    if (!allHit || !allHit.node) return null;

    if (this.coreKdTree && this.coreKdTree !== this.kdtree) {
      const coreHit = this.coreKdTree.query(pt, filterFn);
      if (coreHit && coreHit.node) {
        const toleranceM = allHit.node.isDeadEnd ? 160 : (isCorner ? 40 : 120);
        if (coreHit.distance <= allHit.distance + toleranceM) {
          return coreHit.node;
        }
      }
    }
    return allHit.node;
  }

  /**
   * Finds the top-k candidate allowed road network nodes near a target point.
   * Prioritizes 2-core through-streets over cul-de-sacs.
   */
  snapPointCandidates(pt, count = 6, options = {}) {
    const travelMode = options.travelMode || this.G?.travelMode || null;
    const filterFn = travelMode && this.G.isNodeAllowedForTravelMode
      ? (node) => this.G.isNodeAllowedForTravelMode(node, travelMode)
      : null;

    if (!this.kdtree) return [];
    const hits = this.kdtree.queryK(pt, count * 3, filterFn);
    if (!hits || hits.length === 0) return [];

    const candidates = [];
    const seen = new Set();
    const coreHits = hits.filter((h) => !h.node.isDeadEnd);
    const otherHits = hits.filter((h) => h.node.isDeadEnd);

    for (const h of coreHits) {
      if (!seen.has(h.node.id)) {
        seen.add(h.node.id);
        candidates.push(h.node);
        if (candidates.length >= count) break;
      }
    }
    for (const h of otherHits) {
      if (candidates.length >= count) break;
      if (!seen.has(h.node.id)) {
        seen.add(h.node.id);
        candidates.push(h.node);
      }
    }
    return candidates;
  }

  /**
   * Snaps transformed pattern turning points to nearest road nodes and computes
   * corridor-guided, self-avoiding shortest paths along the road network.
   * Returns: { routeCoordsXY, totalLengthM, overlapRatio, fullNodePath, snappedNodes } or null.
   */
  matchAndRoute(transformedPattern, options = {}) {
    if (!transformedPattern || transformedPattern.length < 2) return null;

    const travelMode = options.travelMode || this.G?.travelMode || null;
    const normPattern = transformedPattern.map((p) => {
      if (Array.isArray(p)) return [Number(p[0]) || 0, Number(p[1]) || 0];
      if (p && typeof p === 'object') {
        const x = Number(p.x != null ? p.x : (p.lng != null ? p.lng : 0)) || 0;
        const y = Number(p.y != null ? p.y : (p.lat != null ? p.lat : 0)) || 0;
        return [x, y];
      }
      return [0, 0];
    });

    const nPts = normPattern.length;
    const snappedNodes = [];
    const snappedTargetPts = [];

    for (let i = 0; i < nPts; i++) {
      const pt = normPattern[i];
      // Check if vertex i is a sharp corner
      let isCorner = i === 0 || i === nPts - 1;
      if (!isCorner && i > 0 && i < nPts - 1) {
        const pPrev = normPattern[i - 1];
        const pNext = normPattern[i + 1];
        const v1x = pt[0] - pPrev[0], v1y = pt[1] - pPrev[1];
        const v2x = pNext[0] - pt[0], v2y = pNext[1] - pt[1];
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l1 > 1e-3 && l2 > 1e-3) {
          const cos = (v1x * v2x + v1y * v2y) / (l1 * l2);
          if (cos < 0.5) isCorner = true; // turn > 60 deg
        }
      }

      const node = this.snapPointToRoad(pt, isCorner, { travelMode });
      if (!node) return null;
      snappedNodes.push(node.id);
      snappedTargetPts.push(pt);
    }

    // Remove consecutive duplicate nodes while keeping target segment endpoints aligned
    const cleanedNodes = [snappedNodes[0]];
    const cleanedTargets = [snappedTargetPts[0]];
    for (let i = 1; i < snappedNodes.length; i++) {
      if (snappedNodes[i] !== cleanedNodes[cleanedNodes.length - 1]) {
        cleanedNodes.push(snappedNodes[i]);
        cleanedTargets.push(snappedTargetPts[i]);
      }
    }

    if (cleanedNodes.length < 2) return null;

    const fullNodePath = [];
    const waypointNodeSet = new Set(cleanedNodes);
    const usedEdgeCounts = new Map();
    const corridorWeight = options.corridorWeight ?? 0.022;
    const allowHairpinTrim = options.pruneSpurs !== false;

    const checkDetour = (fromId, toId, fromTarget, toTarget, routeRes) => {
      if (!routeRes || !routeRes.path || routeRes.path.length === 0) return true;
      if (options.rejectExcessiveDetours === false) return false;
      const nFrom = this.G.nodes.get(fromId);
      const nTo = this.G.nodes.get(toId);
      const nodeStraightDist = (nFrom && nTo) ? Math.hypot(nFrom.x - nTo.x, nFrom.y - nTo.y) : 0;
      const targetStraightDist = (fromTarget && toTarget)
        ? Math.hypot(toTarget[0] - fromTarget[0], toTarget[1] - fromTarget[1])
        : nodeStraightDist;
      const straightDist = Math.max(nodeStraightDist, targetStraightDist);
      const legRouteLen = routeRes.length != null ? routeRes.length : straightDist;
      return isExcessiveLegDetour(straightDist, legRouteLen, options.detourOptions);
    };

    for (let i = 0; i < cleanedNodes.length - 1; i++) {
      let u = cleanedNodes[i];
      let v = cleanedNodes[i + 1];
      const prevNodeId = fullNodePath.length >= 2 ? fullNodePath[fullNodePath.length - 2] : null;
      let recentEdgeSet = null;
      if (allowHairpinTrim && fullNodePath.length >= 2) {
        recentEdgeSet = new Set();
        const tailStart = Math.max(0, fullNodePath.length - 3);
        for (let t = tailStart; t < fullNodePath.length - 1; t++) {
          const a = fullNodePath[t];
          const b = fullNodePath[t + 1];
          recentEdgeSet.add(String(a) < String(b) ? `${a}_${b}` : `${b}_${a}`);
        }
      }

      let res = this.G.routeCorridor(
        u,
        v,
        cleanedTargets[i],
        cleanedTargets[i + 1],
        usedEdgeCounts,
        prevNodeId,
        corridorWeight,
        recentEdgeSet
      );

      let isDetour = checkDetour(u, v, cleanedTargets[i], cleanedTargets[i + 1], res);

      // If routing failed or detoured excessively (e.g. across an uncrossable highway or barrier),
      // evaluate alternative setting points on allowed roads when we have a multi-point shape.
      // "只要導航沒有偏掉(導航長度遠大於直線長度),設置點距離遠一點也沒關係"
      if (isDetour && cleanedNodes.length > 2) {
        // 1. Try alternative allowed candidate setting points for target v
        const vCandidates = this.snapPointCandidates(cleanedTargets[i + 1], 8, { travelMode });
        for (const cand of vCandidates) {
          if (cand.id === v || cand.id === u) continue;
          const distToTarget = Math.hypot(cand.x - cleanedTargets[i + 1][0], cand.y - cleanedTargets[i + 1][1]);
          if (distToTarget > 180) continue;

          const candRes = this.G.routeCorridor(
            u,
            cand.id,
            cleanedTargets[i],
            [cand.x, cand.y],
            usedEdgeCounts,
            prevNodeId,
            corridorWeight,
            recentEdgeSet
          );
          if (!checkDetour(u, cand.id, cleanedTargets[i], [cand.x, cand.y], candRes)) {
            v = cand.id;
            cleanedNodes[i + 1] = cand.id;
            res = candRes;
            waypointNodeSet.add(cand.id);
            isDetour = false;
            break;
          }
        }

        // 2. If candidates for v still detour (e.g. waypoint placed in an unreachable pocket across the barrier),
        // and we have a subsequent waypoint i + 2, check if bypassing i + 1 directly to i + 2 routes cleanly.
        if (isDetour && i + 2 < cleanedNodes.length) {
          const bypassRes = this.G.routeCorridor(
            u,
            cleanedNodes[i + 2],
            cleanedTargets[i],
            cleanedTargets[i + 2],
            usedEdgeCounts,
            prevNodeId,
            corridorWeight,
            recentEdgeSet
          );
          if (!checkDetour(u, cleanedNodes[i + 2], cleanedTargets[i], cleanedTargets[i + 2], bypassRes)) {
            cleanedNodes.splice(i + 1, 1);
            cleanedTargets.splice(i + 1, 1);
            v = cleanedNodes[i + 1];
            res = bypassRes;
            isDetour = false;
          }
        }

        // 3. If i === 0 and still detouring, try alternative allowed candidate setting points for start node u
        if (isDetour && i === 0) {
          const uCandidates = this.snapPointCandidates(cleanedTargets[0], 6, { travelMode });
          for (const candU of uCandidates) {
            if (candU.id === u || candU.id === v) continue;
            const distToTarget = Math.hypot(candU.x - cleanedTargets[0][0], candU.y - cleanedTargets[0][1]);
            if (distToTarget > 180) continue;

            const candRes = this.G.routeCorridor(
              candU.id,
              v,
              [candU.x, candU.y],
              cleanedTargets[1],
              usedEdgeCounts,
              prevNodeId,
              corridorWeight,
              recentEdgeSet
            );
            if (!checkDetour(candU.id, v, [candU.x, candU.y], cleanedTargets[1], candRes)) {
              cleanedNodes[0] = candU.id;
              u = candU.id;
              res = candRes;
              waypointNodeSet.add(candU.id);
              isDetour = false;
              break;
            }
          }
        }

        // 4. If closing leg to start point (i === cleanedNodes.length - 2), try alternative candidates for penultimate node u
        if (isDetour && i === cleanedNodes.length - 2 && i > 0) {
          const uCandidates = this.snapPointCandidates(cleanedTargets[i], 6, { travelMode });
          for (const candU of uCandidates) {
            if (candU.id === u || candU.id === v) continue;
            const distToTarget = Math.hypot(candU.x - cleanedTargets[i][0], candU.y - cleanedTargets[i][1]);
            if (distToTarget > 180) continue;

            const candRes = this.G.routeCorridor(
              candU.id,
              v,
              [candU.x, candU.y],
              cleanedTargets[i + 1],
              usedEdgeCounts,
              prevNodeId,
              corridorWeight,
              recentEdgeSet
            );
            if (!checkDetour(candU.id, v, [candU.x, candU.y], cleanedTargets[i + 1], candRes)) {
              cleanedNodes[i] = candU.id;
              u = candU.id;
              res = candRes;
              waypointNodeSet.add(candU.id);
              isDetour = false;
              break;
            }
          }
        }
      }

      if (isDetour || !res || !res.path || res.path.length === 0) {
        return null; // Exclude route that detours excessively or is impassable
      }

      if (i === 0) {
        fullNodePath.push(...res.path);
      } else {
        fullNodePath.push(...res.path.slice(1));
      }

      for (let j = 0; j < res.path.length - 1; j++) {
        const a = res.path[j];
        const b = res.path[j + 1];
        const edgeKey = String(a) < String(b) ? `${a}_${b}` : `${b}_${a}`;
        usedEdgeCounts.set(edgeKey, (usedEdgeCounts.get(edgeKey) || 0) + 1);
      }
    }

    if (fullNodePath.length < 2) return null;

    // Eliminate accidental micro-hairpin reversals (A -> B -> A) unless B is a sharp corner waypoint
    const prunedPath = GPSArtOptimizer.pruneNodePathHairpins(fullNodePath, waypointNodeSet, allowHairpinTrim);

    // Recompute exact physical length and edge overlap from prunedPath
    let totalLengthM = 0;
    const traversedEdges = [];
    const routeCoordsXY = [];

    for (let i = 0; i < prunedPath.length; i++) {
      const node = this.G.nodes.get(prunedPath[i]);
      if (!node) continue;
      routeCoordsXY.push([node.x, node.y]);

      if (i > 0) {
        const u = prunedPath[i - 1];
        const v = prunedPath[i];
        const prevNode = this.G.nodes.get(u);
        const edgeLen = this.G.adj.get(u)?.get(v) ?? Math.hypot(node.x - prevNode.x, node.y - prevNode.y);
        totalLengthM += edgeLen;
        const edgeKey = String(u) < String(v) ? `${u}_${v}` : `${v}_${u}`;
        traversedEdges.push(edgeKey);
      }
    }

    if (routeCoordsXY.length < 2 || traversedEdges.length === 0) return null;

    const uniqueEdges = new Set(traversedEdges).size;
    const overlapRatio = 1.0 - uniqueEdges / traversedEdges.length;

    return {
      routeCoordsXY,
      totalLengthM,
      overlapRatio,
      fullNodePath: prunedPath,
      snappedNodes: cleanedNodes,
    };
  }

  /**
   * Collapses immediate out-and-back hairpins (u -> v -> u) on the graph node sequence.
   */
  static pruneNodePathHairpins(nodePath, protectedNodes = new Set(), aggressive = true) {
    if (!nodePath || nodePath.length < 4) return nodePath ? nodePath.slice() : [];
    let current = nodePath.slice();

    for (let pass = 0; pass < 3; pass++) {
      const stack = [];
      let changed = false;
      for (let i = 0; i < current.length; i++) {
        const nid = current[i];
        if (
          stack.length >= 2 &&
          stack[stack.length - 2] === nid &&
          (aggressive || !protectedNodes.has(stack[stack.length - 1]))
        ) {
          stack.pop(); // remove the spike tip
          changed = true;
        } else {
          stack.push(nid);
        }
      }
      current = stack;
      if (!changed || current.length < 4) break;
    }

    return current.length >= 2 ? current : nodePath;
  }
}
