/**
 * Procedural building facade textures and GPU-instanced satellite-driven
 * vegetation, geology, and man-made 3D terrain objects for Mapping Elf's
 * 3D Terrain Viewer.
 */
import * as THREE from 'three';
import {
  CLASH_PALETTE,
  createStylizedBroadleafCrownGeo,
  createStylizedConiferCrownGeo,
  createStylizedFlaredTrunkGeo,
  createStylizedOrchardBushGeo,
  createStylizedBoulderClusterGeo,
  createStylizedSolarPanelGeo,
  createStylizedReedClusterGeo,
  createProceduralScrubClusterGeo,
  createProceduralRockOutcropGeo,
  createProceduralRiverCobbleGeo,
  createProceduralBuildingBodyGeo,
  createProceduralBuildingRoofGeo,
  createProceduralGreenhouseGeo,
} from './terrainStyleKit.js';
import { SAT_TYPE_LIST } from './terrainSatelliteClassifier.js';

function detHash(a, b, c = 0) {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Reuse stylized facade textures from `styleKit` when provided, otherwise
 * synthesize lightweight fallbacks for extruded OSM buildings.
 */
export function createBuildingFacadeTextures(styleKit = null) {
  if (styleKit && styleKit.facades && Object.keys(styleKit.facades).length) {
    return styleKit.facades;
  }
  if (typeof document === 'undefined') return null;

  const makeTex = (bg, band, win, winLit, cols, rows) => {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 128, 128);
    const cw = 128 / cols;
    const rh = 128 / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = band;
      ctx.fillRect(0, r * rh, 128, 3);
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = detHash(c + 3, r + 7, cols) > 0.7 ? winLit : win;
        ctx.fillRect(c * cw + 4, r * rh + 6, cw - 8, rh - 11);
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.075, 0.075);
    tex.needsUpdate = true;
    return tex;
  };

  return {
    standard:   makeTex('#f5ecd9', '#cbb795', '#5885af', '#fde047', 4, 3),
    commercial: makeTex('#c8d6e6', '#8fa4bc', '#1d4ed8', '#fef08a', 6, 5),
    school:     makeTex('#f2e4c8', '#c86f4c', '#7dd3fc', '#fde68a', 4, 3),
    industrial: makeTex('#8d9cae', '#768598', '#334155', '#7dd3fc', 4, 2),
    hut:        makeTex('#925d2e', '#583418', '#fcd34d', '#fde68a', 2, 2),
    temple:     makeTex('#b92b27', '#eab308', '#7f1d1d', '#f59e0b', 4, 2),
  };
}

function finalizeInstancedMesh(geo, mat, matrices, colors, parentGroup, castShadow = true) {
  if (!matrices.length) {
    geo.dispose();
    mat.dispose();
    return 0;
  }
  const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
  const useColors = Array.isArray(colors) && colors.length === matrices.length;
  for (let i = 0; i < matrices.length; i++) {
    mesh.setMatrixAt(i, matrices[i]);
    if (useColors) mesh.setColorAt(i, colors[i]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  parentGroup.add(mesh);
  return matrices.length;
}

function harmonizeRgb(rByte, gByte, bByte, targetR, targetG, targetB, satBlend = 0.42, shade = 1) {
  const sr = rByte / 255;
  const sg = gByte / 255;
  const sb = bByte / 255;
  const r = clamp((targetR * (1 - satBlend) + sr * satBlend) * shade, 0.08, 1);
  const g = clamp((targetG * (1 - satBlend) + sg * satBlend) * shade, 0.08, 1);
  const b = clamp((targetB * (1 - satBlend) + sb * satBlend) * shade, 0.08, 1);
  return new THREE.Color(r, g, b);
}

/**
 * Build GPU-instanced procedural vegetation, geology, and man-made 3D objects
 * driven primarily by satellite-imagery recognition (`satRecognition`).
 * When satellite recognition is unavailable (offline), falls back cleanly to
 * mapped OSM land-cover polygons only (never inventing fake POIs, cars, boats,
 * or tombstones).
 */
export function buildSatelliteProceduralTerrainObjects({
  satRecognition = null,
  data = null,
  bbox = null,
  fieldSize = 0,
  subBiomeField = null,
  waterDistField = null,
  flatMask = null,
  talusField = null,
  slopeField = null,
  aspectField = null,
  osmBuildingMask = null,
  routePoints = null,
  waypoints = null,
  ms = 1,
  worldFn,
  isOverHoleFn,
  sampleElevFn,
  pointInRingFn,
  targetGroup,
  styleKit = null,
}) {
  const emptyStats = {
    vegetationCount: 0,
    geologyCount: 0,
    manmadeCount: 0,
    totalCount: 0,
    source: satRecognition ? 'satellite' : 'osm_fallback',
  };
  if (!bbox || !targetGroup || !fieldSize) return emptyStats;

  const latSpan = bbox.maxLat - bbox.minLat || 1;
  const lngSpan = bbox.maxLng - bbox.minLng || 1;
  const N = fieldSize;

  // Build clearance mask around routePoints AND waypoints so procedural objects
  // never obscure the track or waypoint markers.
  const clearGrid = new Set();
  const markClear = (lat, lng, pad = 1) => {
    const gi = Math.round(((lat - bbox.minLat) / latSpan) * (N - 1));
    const gj = Math.round(((lng - bbox.minLng) / lngSpan) * (N - 1));
    for (let di = -pad; di <= pad; di++) {
      for (let dj = -pad; dj <= pad; dj++) {
        clearGrid.add(((gi + di) << 10) | ((gj + dj) & 1023));
      }
    }
  };
  if (Array.isArray(routePoints)) {
    const step = Math.max(1, Math.floor(routePoints.length / 260));
    for (let i = 0; i < routePoints.length; i += step) {
      const pt = routePoints[i];
      if (Array.isArray(pt) && pt.length >= 2) markClear(pt[0], pt[1], 1);
    }
  }
  if (Array.isArray(waypoints)) {
    for (const wp of waypoints) {
      const c = wp?.coords || (wp?.lat != null ? [wp.lat, wp.lng] : null);
      if (Array.isArray(c) && c.length >= 2) markClear(c[0], c[1], 2);
    }
  }
  const nearRouteOrWaypoint = (lat, lng) => {
    if (!clearGrid.size) return false;
    const gi = Math.round(((lat - bbox.minLat) / latSpan) * (N - 1));
    const gj = Math.round(((lng - bbox.minLng) / lngSpan) * (N - 1));
    return clearGrid.has((gi << 10) | (gj & 1023));
  };

  const gridIdx = (lat, lng) => [
    clamp(Math.round(((lat - bbox.minLat) / latSpan) * (N - 1)), 0, N - 1),
    clamp(Math.round(((lng - bbox.minLng) / lngSpan) * (N - 1)), 0, N - 1),
  ];

  const isOsmBuildingAt = (gi, gj) => {
    if (!osmBuildingMask) return false;
    return osmBuildingMask[gi * N + gj] > 0;
  };

  const dummy = new THREE.Object3D();

  // Vegetation buckets
  const broadleafTrunkMats = [];
  const broadleafCrownMats = [];
  const broadleafCrownCols = [];
  const coniferTrunkMats = [];
  const coniferCrownMats = [];
  const coniferCrownCols = [];
  const scrubMats = [];
  const scrubCols = [];
  const orchardMats = [];
  const orchardCols = [];
  const reedMats = [];
  const reedCols = [];

  // Geology buckets
  const outcropMats = [];
  const outcropCols = [];
  const boulderMats = [];
  const boulderCols = [];
  const cobbleMats = [];
  const cobbleCols = [];

  // Man-made buckets
  const bldgBodyMats = [];
  const bldgRoofMats = [];
  const bldgRoofCols = [];
  const greenhouseMats = [];
  const solarMats = [];

  const MAX_TREES = 700;
  const MAX_SCRUB = 300;
  const MAX_ORCHARD = 240;
  const MAX_REEDS = 180;
  const MAX_OUTCROPS = 180;
  const MAX_BOULDERS = 220;
  const MAX_COBBLES = 180;
  const MAX_BUILDINGS = 120;
  const MAX_GREENHOUSES = 80;
  const MAX_SOLAR = 160;

  const pushTree = (lat, lng, isConifer, seed, rgbColor = null) => {
    if (broadleafCrownMats.length + coniferCrownMats.length >= MAX_TREES) return;
    if (lat < bbox.minLat || lat > bbox.maxLat || lng < bbox.minLng || lng > bbox.maxLng) return;
    if (isOverHoleFn(lat, lng) || nearRouteOrWaypoint(lat, lng)) return;
    const [gi, gj] = gridIdx(lat, lng);
    if (isOsmBuildingAt(gi, gj)) return;
    if (flatMask && flatMask[gi][gj] > 0.35) return;
    if (waterDistField && waterDistField[gi][gj] > 0.45) return;
    const elev = sampleElevFn(lat, lng);
    if (!Number.isFinite(elev) || elev > 3550) return;

    const p = worldFn(lat, lng, 0);
    const zoneScale = elev > 3100 ? 0.62 : (elev > 2500 ? 0.86 : 1.04);
    const sc = (0.76 + seed * 0.62) * zoneScale;
    dummy.rotation.set(0, seed * Math.PI * 2, 0);
    const shade = 0.86 + seed * 0.30;

    if (isConifer) {
      dummy.position.set(p.x, p.y + 1.35 * ms * sc, p.z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      coniferTrunkMats.push(dummy.matrix.clone());

      dummy.position.set(p.x, p.y + 3.85 * ms * sc, p.z);
      dummy.scale.set(sc * 0.98, sc * 1.12, sc * 0.98);
      dummy.updateMatrix();
      coniferCrownMats.push(dummy.matrix.clone());
      coniferCrownCols.push(
        rgbColor
          ? harmonizeRgb(rgbColor[0], rgbColor[1], rgbColor[2], 0.17, 0.44, 0.22, 0.35, shade)
          : new THREE.Color(0.18 * shade, 0.46 * shade, 0.22 * shade)
      );
    } else {
      dummy.position.set(p.x, p.y + 1.45 * ms * sc, p.z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      broadleafTrunkMats.push(dummy.matrix.clone());

      dummy.position.set(p.x, p.y + 4.15 * ms * sc, p.z);
      dummy.scale.set(sc * 1.08, sc * 0.96, sc * 1.04);
      dummy.updateMatrix();
      broadleafCrownMats.push(dummy.matrix.clone());
      broadleafCrownCols.push(
        rgbColor
          ? harmonizeRgb(rgbColor[0], rgbColor[1], rgbColor[2], 0.27, 0.62, 0.23, 0.38, shade)
          : new THREE.Color(0.28 * shade, 0.64 * shade, 0.24 * shade)
      );
    }
  };

  if (satRecognition && satRecognition.typeId && satRecognition.N === N) {
    const { typeId, conf, orient, rgb, manmadeClusters } = satRecognition;
    const placedCells = new Set();
    const stride = 4;

    // 1) Vegetation & Geology scatter driven by satellite recognition grid.
    for (let i = 2; i < N - 2; i += stride) {
      for (let j = 2; j < N - 2; j += stride) {
        const k = i * N + j;
        if (conf[k] < 0.38) continue;
        const tName = SAT_TYPE_LIST[typeId[k]];
        if (!tName || tName === 'unknown' || tName === 'water') continue;

        const h1 = detHash(i, j, 711);
        const h2 = detHash(i, j, 719);
        const lat = bbox.minLat + latSpan * clamp(i + (h1 - 0.5) * 2.1, 0, N - 1) / (N - 1);
        const lng = bbox.minLng + lngSpan * clamp(j + (h2 - 0.5) * 2.1, 0, N - 1) / (N - 1);
        if (isOverHoleFn(lat, lng) || nearRouteOrWaypoint(lat, lng)) continue;
        const [gi, gj] = gridIdx(lat, lng);
        if (isOsmBuildingAt(gi, gj)) continue;
        const rByte = rgb[k * 3];
        const gByte = rgb[k * 3 + 1];
        const bByte = rgb[k * 3 + 2];
        const cellKey = `${gi >> 1},${gj >> 1}`;
        const slope = slopeField ? slopeField[gi][gj] : 0;
        const wp = waterDistField ? waterDistField[gi][gj] : 0;
        const shade = 0.85 + h1 * 0.3;

        if (tName === 'broadleaf_forest') {
          if (slope > 0.82 || placedCells.has(cellKey)) continue;
          placedCells.add(cellKey);
          pushTree(lat, lng, false, h1, [rByte, gByte, bByte]);
        } else if (tName === 'conifer_forest') {
          if (slope > 0.86 || placedCells.has(cellKey)) continue;
          placedCells.add(cellKey);
          pushTree(lat, lng, true, h1, [rByte, gByte, bByte]);
        } else if (tName === 'bamboo_scrub' && scrubMats.length < MAX_SCRUB) {
          if (wp > 0.45 || (flatMask && flatMask[gi][gj] > 0.35)) continue;
          const p = worldFn(lat, lng, 0);
          const sc = 0.72 + h1 * 0.58;
          dummy.position.set(p.x, p.y + 0.4 * ms * sc, p.z);
          dummy.rotation.set(0, h1 * Math.PI * 2, 0);
          dummy.scale.set(sc, sc * (0.85 + h2 * 0.35), sc);
          dummy.updateMatrix();
          scrubMats.push(dummy.matrix.clone());
          scrubCols.push(harmonizeRgb(rByte, gByte, bByte, 0.36, 0.56, 0.24, 0.45, shade));
        } else if (tName === 'cultivated_rows' && orchardMats.length < MAX_ORCHARD) {
          if (wp > 0.40 || (flatMask && flatMask[gi][gj] > 0.45)) continue;
          const p = worldFn(lat, lng, 0);
          const sc = 0.76 + h1 * 0.32;
          dummy.position.set(p.x, p.y + 0.75 * ms * sc, p.z);
          dummy.rotation.set(0, orient[k] || 0, 0);
          dummy.scale.set(sc * 1.1, sc * 0.9, sc * 0.82);
          dummy.updateMatrix();
          orchardMats.push(dummy.matrix.clone());
          orchardCols.push(harmonizeRgb(rByte, gByte, bByte, 0.34, 0.62, 0.22, 0.42, shade));
        } else if (tName === 'riparian_wetland' && reedMats.length < MAX_REEDS) {
          if (wp >= 0.85) continue;
          const p = worldFn(lat, lng, 0);
          const sc = 0.78 + h1 * 0.55;
          dummy.position.set(p.x, p.y + 0.72 * ms * sc, p.z);
          dummy.rotation.set(0, h1 * Math.PI * 2, 0);
          dummy.scale.set(sc, sc * 1.15, sc);
          dummy.updateMatrix();
          reedMats.push(dummy.matrix.clone());
          reedCols.push(harmonizeRgb(rByte, gByte, bByte, 0.40, 0.58, 0.24, 0.4, shade));
        } else if (tName === 'bedrock_cliff' && outcropMats.length < MAX_OUTCROPS) {
          const p = worldFn(lat, lng, 0);
          const sc = 0.78 + h1 * 0.85;
          const yaw = aspectField ? aspectField[gi][gj] : h1 * Math.PI * 2;
          dummy.position.set(p.x, p.y + 0.2 * ms * sc, p.z);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(sc, sc * (0.9 + h2 * 0.55), sc * 0.9);
          dummy.updateMatrix();
          outcropMats.push(dummy.matrix.clone());
          outcropCols.push(harmonizeRgb(rByte, gByte, bByte, 0.52, 0.49, 0.46, 0.55, shade));
        } else if (tName === 'scree_talus' && boulderMats.length < MAX_BOULDERS) {
          const p = worldFn(lat, lng, 0);
          const sc = 0.65 + h1 * 0.82;
          dummy.position.set(p.x, p.y + 0.42 * ms * sc, p.z);
          dummy.rotation.set(0, h1 * Math.PI * 2, 0);
          dummy.scale.set(sc, sc * (0.75 + h2 * 0.35), sc);
          dummy.updateMatrix();
          boulderMats.push(dummy.matrix.clone());
          boulderCols.push(harmonizeRgb(rByte, gByte, bByte, 0.60, 0.56, 0.51, 0.55, shade));
        } else if (tName === 'alluvial_gravel' && cobbleMats.length < MAX_COBBLES) {
          if (wp >= 0.88) continue;
          const p = worldFn(lat, lng, 0);
          const sc = 0.68 + h1 * 0.72;
          dummy.position.set(p.x, p.y + 0.16 * ms * sc, p.z);
          dummy.rotation.set(0, h1 * Math.PI * 2, 0);
          dummy.scale.set(sc * 1.15, sc * 0.82, sc);
          dummy.updateMatrix();
          cobbleMats.push(dummy.matrix.clone());
          cobbleCols.push(harmonizeRgb(rByte, gByte, bByte, 0.66, 0.63, 0.58, 0.55, shade));
        }
      }
    }

    // 2) Man-made clusters extracted from satellite connected components.
    const clusters = Array.isArray(manmadeClusters) ? manmadeClusters : [];
    for (const cl of clusters) {
      if (!cl || !Number.isFinite(cl.lat) || !Number.isFinite(cl.lng)) continue;
      if (isOverHoleFn(cl.lat, cl.lng) || nearRouteOrWaypoint(cl.lat, cl.lng)) continue;
      const [gi, gj] = gridIdx(cl.lat, cl.lng);
      if (isOsmBuildingAt(gi, gj)) continue;
      if (waterDistField && waterDistField[gi][gj] > 0.78) continue;

      const p = worldFn(cl.lat, cl.lng, 0);
      const yaw = Number.isFinite(cl.orientation) ? cl.orientation : 0;

      if (cl.type === 'building_cluster' && bldgBodyMats.length < MAX_BUILDINGS) {
        const sx = clamp(cl.widthM * 0.8, 3.2 * ms, 18 * ms);
        const sz = clamp(cl.depthM * 0.8, 3.2 * ms, 18 * ms);
        const sy = clamp(Math.sqrt(sx * sz) * 0.62, 3.4 * ms, 11 * ms);

        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        bldgBodyMats.push(dummy.matrix.clone());

        dummy.position.set(p.x, p.y + sy, p.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(sx * 1.08, Math.max(1.8 * ms, sy * 0.82), sz * 1.08);
        dummy.updateMatrix();
        bldgRoofMats.push(dummy.matrix.clone());

        const col = Array.isArray(cl.color) ? cl.color : [188, 92, 68];
        bldgRoofCols.push(harmonizeRgb(col[0], col[1], col[2], col[0] / 255, col[1] / 255, col[2] / 255, 0.85, 1.05));
      } else if (cl.type === 'greenhouse_shed' && greenhouseMats.length < MAX_GREENHOUSES) {
        const sx = clamp(cl.widthM * 0.82, 4.0 * ms, 20 * ms);
        const sz = clamp(cl.depthM * 0.82, 2.8 * ms, 12 * ms);
        const sy = clamp(sz * 0.58, 2.2 * ms, 5.2 * ms);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        greenhouseMats.push(dummy.matrix.clone());
      } else if (cl.type === 'solar_array' && solarMats.length < MAX_SOLAR) {
        const rows = clamp(Math.round(cl.depthM / Math.max(6, 4.5 * ms)), 1, 3);
        const cols = clamp(Math.round(cl.widthM / Math.max(6, 4.5 * ms)), 1, 4);
        const step = 3.6 * ms;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        for (let r = 0; r < rows && solarMats.length < MAX_SOLAR; r++) {
          for (let c = 0; c < cols && solarMats.length < MAX_SOLAR; c++) {
            const ox = (c - (cols - 1) * 0.5) * step;
            const oz = (r - (rows - 1) * 0.5) * step;
            dummy.position.set(p.x + ox * cosY - oz * sinY, p.y + 0.82 * ms, p.z + ox * sinY + oz * cosY);
            dummy.rotation.set(-0.34, yaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            solarMats.push(dummy.matrix.clone());
          }
        }
      }
    }
  } else if (data && Array.isArray(data.areas) && data.areas.length && pointInRingFn) {
    // Offline fallback: only real mapped OSM land-cover polygons (zero fake POIs/cars/boats/tombstones).
    const sampleAreaPoints = (outer, maxCount, stepDiv, seedOffset, cb) => {
      let minLa = Infinity, maxLa = -Infinity, minLo = Infinity, maxLo = -Infinity;
      for (const [la, lo] of outer) {
        if (la < minLa) minLa = la; if (la > maxLa) maxLa = la;
        if (lo < minLo) minLo = lo; if (lo > maxLo) maxLo = lo;
      }
      minLa = Math.max(bbox.minLat, minLa); maxLa = Math.min(bbox.maxLat, maxLa);
      minLo = Math.max(bbox.minLng, minLo); maxLo = Math.min(bbox.maxLng, maxLo);
      const sLa = (maxLa - minLa) || 0;
      const sLo = (maxLo - minLo) || 0;
      if (sLa <= 0 || sLo <= 0) return;

      const dLa = Math.max(latSpan / stepDiv, sLa / Math.sqrt(Math.max(4, maxCount)));
      const dLo = Math.max(lngSpan / stepDiv, sLo / Math.sqrt(Math.max(4, maxCount)));
      let placed = 0;
      let r = 0;
      for (let la = minLa + dLa * 0.5; la < maxLa && placed < maxCount; la += dLa, r++) {
        let c = 0;
        for (let lo = minLo + dLo * 0.5; lo < maxLo && placed < maxCount; lo += dLo, c++) {
          const h1 = detHash(r + seedOffset, c + seedOffset * 3, 1);
          const h2 = detHash(r + seedOffset * 5, c + seedOffset, 2);
          const jLa = la + (h1 - 0.5) * dLa * 0.65;
          const jLo = lo + (h2 - 0.5) * dLo * 0.65;
          if (!pointInRingFn(jLa, jLo, outer)) continue;
          cb(jLa, jLo, h1);
          placed++;
        }
      }
    };

    const placedTreeCells = new Set();
    for (let ai = 0; ai < data.areas.length; ai++) {
      const ar = data.areas[ai];
      const outer = ar.rings && ar.rings[0];
      if (!outer || outer.length < 3) continue;

      if (ar.cls === 'forest') {
        sampleAreaPoints(outer, 90, 46, ai + 11, (la, lo, seed) => {
          const ck = `${Math.round(la * 2200)},${Math.round(lo * 2200)}`;
          if (placedTreeCells.has(ck)) return;
          placedTreeCells.add(ck);
          const elev = sampleElevFn(la, lo);
          pushTree(la, lo, Number.isFinite(elev) && (elev > 2200 || (elev > 1400 && seed > 0.48)), seed);
        });
      } else if (ar.cls === 'scrub' && scrubMats.length < MAX_SCRUB) {
        sampleAreaPoints(outer, 45, 56, ai + 23, (la, lo, seed) => {
          if (scrubMats.length >= MAX_SCRUB || isOverHoleFn(la, lo) || nearRouteOrWaypoint(la, lo)) return;
          const p = worldFn(la, lo, 0);
          const sc = 0.72 + seed * 0.48;
          dummy.position.set(p.x, p.y + 0.4 * ms * sc, p.z);
          dummy.rotation.set(0, seed * Math.PI * 2, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          scrubMats.push(dummy.matrix.clone());
          scrubCols.push(new THREE.Color(0.35 + seed * 0.08, 0.56 + seed * 0.08, 0.24));
        });
      } else if (ar.cls === 'orchard' && orchardMats.length < MAX_ORCHARD) {
        sampleAreaPoints(outer, 45, 58, ai + 31, (la, lo, seed) => {
          if (orchardMats.length >= MAX_ORCHARD || isOverHoleFn(la, lo) || nearRouteOrWaypoint(la, lo)) return;
          const p = worldFn(la, lo, 0);
          const sc = 0.8 + seed * 0.34;
          dummy.position.set(p.x, p.y + 0.9 * ms * sc, p.z);
          dummy.rotation.set(0, seed * Math.PI * 2, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          orchardMats.push(dummy.matrix.clone());
          orchardCols.push(new THREE.Color(0.32 + seed * 0.1, 0.6 + seed * 0.1, 0.22));
        });
      } else if (ar.cls === 'rock' && boulderMats.length < MAX_BOULDERS) {
        sampleAreaPoints(outer, 40, 52, ai + 53, (la, lo, seed) => {
          if (boulderMats.length >= MAX_BOULDERS || isOverHoleFn(la, lo) || nearRouteOrWaypoint(la, lo)) return;
          const p = worldFn(la, lo, 0);
          const sc = 0.7 + seed * 0.9;
          dummy.position.set(p.x, p.y + 0.5 * ms * sc, p.z);
          dummy.rotation.set(0, seed * Math.PI * 2, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          boulderMats.push(dummy.matrix.clone());
          const g = 0.62 + seed * 0.2;
          boulderCols.push(new THREE.Color(g, g * 0.96, g * 0.9));
        });
      } else if (ar.cls === 'wetland' && reedMats.length < MAX_REEDS) {
        sampleAreaPoints(outer, 40, 62, ai + 71, (la, lo, seed) => {
          if (reedMats.length >= MAX_REEDS || isOverHoleFn(la, lo) || nearRouteOrWaypoint(la, lo)) return;
          const p = worldFn(la, lo, 0);
          const sc = 0.8 + seed * 0.55;
          dummy.position.set(p.x, p.y + 0.78 * ms * sc, p.z);
          dummy.rotation.set(0, seed * Math.PI * 2, 0);
          dummy.scale.set(sc, sc * 1.15, sc);
          dummy.updateMatrix();
          reedMats.push(dummy.matrix.clone());
          reedCols.push(new THREE.Color(0.38 + seed * 0.12, 0.58 + seed * 0.1, 0.24));
        });
      } else if (ar.cls === 'solar_farm' && solarMats.length < MAX_SOLAR) {
        sampleAreaPoints(outer, 50, 62, ai + 97, (la, lo) => {
          if (solarMats.length >= MAX_SOLAR || isOverHoleFn(la, lo)) return;
          const p = worldFn(la, lo, 0.2);
          dummy.position.set(p.x, p.y + 0.85 * ms, p.z);
          dummy.rotation.set(-0.36, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          solarMats.push(dummy.matrix.clone());
        });
      }
    }
  }

  const foliageTex = styleKit?.textures?.foliage || null;
  const stoneTex = styleKit?.textures?.stone || null;
  const stuccoTex = styleKit?.textures?.stucco || null;

  // Vegetation instanced meshes
  finalizeInstancedMesh(
    createStylizedFlaredTrunkGeo(ms),
    new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodCedar, roughness: 0.86, vertexColors: true }),
    broadleafTrunkMats, null, targetGroup, false
  );
  const blCount = finalizeInstancedMesh(
    createStylizedBroadleafCrownGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.8, vertexColors: true }),
    broadleafCrownMats, broadleafCrownCols, targetGroup, true
  );
  finalizeInstancedMesh(
    createStylizedFlaredTrunkGeo(ms),
    new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodDark, roughness: 0.88, vertexColors: true }),
    coniferTrunkMats, null, targetGroup, false
  );
  const cfCount = finalizeInstancedMesh(
    createStylizedConiferCrownGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.82, vertexColors: true }),
    coniferCrownMats, coniferCrownCols, targetGroup, true
  );
  const scrubCount = finalizeInstancedMesh(
    createProceduralScrubClusterGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.84, vertexColors: true }),
    scrubMats, scrubCols, targetGroup, false
  );
  const orchardCount = finalizeInstancedMesh(
    createStylizedOrchardBushGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.8, vertexColors: true }),
    orchardMats, orchardCols, targetGroup, true
  );
  const reedCount = finalizeInstancedMesh(
    createStylizedReedClusterGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, vertexColors: true }),
    reedMats, reedCols, targetGroup, false
  );

  // Geology instanced meshes
  const outcropCount = finalizeInstancedMesh(
    createProceduralRockOutcropGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneTex, roughness: 0.92, vertexColors: true, flatShading: true }),
    outcropMats, outcropCols, targetGroup, true
  );
  const boulderCount = finalizeInstancedMesh(
    createStylizedBoulderClusterGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneTex, roughness: 0.9, vertexColors: true, flatShading: true }),
    boulderMats, boulderCols, targetGroup, true
  );
  const cobbleCount = finalizeInstancedMesh(
    createProceduralRiverCobbleGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneTex, roughness: 0.84, vertexColors: true }),
    cobbleMats, cobbleCols, targetGroup, false
  );

  // Man-made instanced meshes
  const bldgCount = finalizeInstancedMesh(
    createProceduralBuildingBodyGeo(),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: stuccoTex, roughness: 0.8, vertexColors: true }),
    bldgBodyMats, null, targetGroup, true
  );
  finalizeInstancedMesh(
    createProceduralBuildingRoofGeo(),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.08, vertexColors: true }),
    bldgRoofMats, bldgRoofCols, targetGroup, true
  );
  const ghCount = finalizeInstancedMesh(
    createProceduralGreenhouseGeo(),
    new THREE.MeshStandardMaterial({ color: 0xdcf4fa, roughness: 0.24, metalness: 0.14, transparent: true, opacity: 0.72, vertexColors: true }),
    greenhouseMats, null, targetGroup, true
  );
  const solarCount = finalizeInstancedMesh(
    createStylizedSolarPanelGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.52, vertexColors: true }),
    solarMats, null, targetGroup, true
  );

  const vegetationCount = blCount + cfCount + scrubCount + orchardCount + reedCount;
  const geologyCount = outcropCount + boulderCount + cobbleCount;
  const manmadeCount = bldgCount + ghCount + solarCount;
  return {
    vegetationCount,
    geologyCount,
    manmadeCount,
    totalCount: vegetationCount + geologyCount + manmadeCount,
    source: satRecognition ? 'satellite' : 'osm_fallback',
  };
}
