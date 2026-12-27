/**
 * Pure ESM satellite-imagery patch analyzer and landform classifier for
 * Mapping Elf's 3D Terrain Viewer.
 *
 * Intentionally free of Three.js and DOM imports so Node unit tests can exercise
 * spectral + structure-tensor feature extraction, cloud/shadow rejection,
 * vegetation/geology/man-made classification, spatial denoising, and connected
 * man-made footprint extraction directly.
 */

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;

export const SAT_DOMAINS = Object.freeze({
  UNKNOWN: 0,
  VEGETATION: 1,
  GEOLOGY: 2,
  MANMADE: 3,
  WATER: 4,
});

export const SAT_TYPE_LIST = Object.freeze([
  'unknown',
  // Vegetation (1..6)
  'broadleaf_forest',
  'conifer_forest',
  'bamboo_scrub',
  'grassland',
  'cultivated_rows',
  'riparian_wetland',
  // Geology (7..11)
  'bedrock_cliff',
  'scree_talus',
  'alluvial_gravel',
  'bare_soil',
  'alpine_snow',
  // Man-made (12..15)
  'building_cluster',
  'greenhouse_shed',
  'solar_array',
  'paved_road_plaza',
  // Water (16)
  'water',
]);

export const SAT_TYPES = Object.freeze(
  SAT_TYPE_LIST.reduce((acc, name, idx) => {
    acc[name] = idx;
    return acc;
  }, {})
);

const TYPE_DOMAIN = new Uint8Array([
  SAT_DOMAINS.UNKNOWN,    // 0 unknown
  SAT_DOMAINS.VEGETATION, // 1 broadleaf_forest
  SAT_DOMAINS.VEGETATION, // 2 conifer_forest
  SAT_DOMAINS.VEGETATION, // 3 bamboo_scrub
  SAT_DOMAINS.VEGETATION, // 4 grassland
  SAT_DOMAINS.VEGETATION, // 5 cultivated_rows
  SAT_DOMAINS.VEGETATION, // 6 riparian_wetland
  SAT_DOMAINS.GEOLOGY,    // 7 bedrock_cliff
  SAT_DOMAINS.GEOLOGY,    // 8 scree_talus
  SAT_DOMAINS.GEOLOGY,    // 9 alluvial_gravel
  SAT_DOMAINS.GEOLOGY,    // 10 bare_soil
  SAT_DOMAINS.GEOLOGY,    // 11 alpine_snow
  SAT_DOMAINS.MANMADE,    // 12 building_cluster
  SAT_DOMAINS.MANMADE,    // 13 greenhouse_shed
  SAT_DOMAINS.MANMADE,    // 14 solar_array
  SAT_DOMAINS.MANMADE,    // 15 paved_road_plaza
  SAT_DOMAINS.WATER,      // 16 water
]);

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Map a recognized satellite type name to the terrain surface sub-biome used
 * by `terrainSurface.js`.
 */
export function satTypeToSubBiome(typeName) {
  switch (typeName) {
    case 'broadleaf_forest':
    case 'conifer_forest':
      return 'forest';
    case 'bamboo_scrub':
      return 'scrub';
    case 'grassland':
      return 'grass';
    case 'cultivated_rows':
      return 'orchard';
    case 'riparian_wetland':
      return 'riparian';
    case 'bedrock_cliff':
    case 'scree_talus':
      return 'rock';
    case 'alluvial_gravel':
      return 'sand';
    case 'bare_soil':
      return 'soil';
    case 'alpine_snow':
      return 'snow';
    case 'building_cluster':
    case 'greenhouse_shed':
    case 'solar_array':
    case 'paved_road_plaza':
      return 'urban';
    case 'water':
      return 'water';
    default:
      return null;
  }
}

/**
 * Extract spectral and 2D structure-tensor texture statistics from a local
 * satellite patch centered at normalized terrain UV `(u, v)` (`u`→east, `v`→north).
 * Safe on 1×1 textures (edge clamped, zero NaN/div-by-zero).
 */
export function extractSatellitePatchFeatures(satImageData, u, v, radiusPx = 2) {
  if (!satImageData || !satImageData.data || !satImageData.width || !satImageData.height) {
    return null;
  }
  const W = satImageData.width;
  const H = satImageData.height;
  const data = satImageData.data;
  const cx = clamp(Math.round(u * (W - 1)), 0, W - 1);
  const cy = clamp(Math.round((1 - v) * (H - 1)), 0, H - 1);
  const rad = Math.max(0, Math.floor(radiusPx));
  const size = rad * 2 + 1;

  const lumaGrid = new Float32Array(size * size);
  const validGrid = new Uint8Array(size * size);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumL = 0;
  let sumL2 = 0;
  let validCount = 0;
  const totalCount = size * size;

  for (let dy = -rad; dy <= rad; dy++) {
    const sy = clamp(cy + dy, 0, H - 1);
    const py = dy + rad;
    for (let dx = -rad; dx <= rad; dx++) {
      const sx = clamp(cx + dx, 0, W - 1);
      const px = dx + rad;
      const gIdx = py * size + px;
      const idx = (sy * W + sx) * 4;
      if (data[idx + 3] < 32) {
        lumaGrid[gIdx] = 0;
        validGrid[gIdx] = 0;
        continue;
      }
      const r = data[idx] / 255;
      const g = data[idx + 1] / 255;
      const b = data[idx + 2] / 255;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      lumaGrid[gIdx] = l;
      validGrid[gIdx] = 1;
      sumR += r;
      sumG += g;
      sumB += b;
      sumL += l;
      sumL2 += l * l;
      validCount++;
    }
  }

  if (validCount === 0) return null;

  const invV = 1 / validCount;
  const r = sumR * invV;
  const g = sumG * invV;
  const b = sumB * invV;
  const luma = sumL * invV;
  const lumaVar = Math.max(0, sumL2 * invV - luma * luma);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const sat = mx > 0.01 ? (mx - mn) / mx : 0;
  const exg = 2 * g - r - b;
  const vari = (g - r) / (g + r - b + 0.01);
  const warmth = r - b;
  const validFrac = validCount / totalCount;

  // Compute 2D structure tensor over interior/clamped patch coordinates.
  let jxx = 0;
  let jyy = 0;
  let jxy = 0;
  let gradSum = 0;
  let gradCnt = 0;
  if (size >= 3) {
    for (let py = 0; py < size; py++) {
      const y0 = py > 0 ? py - 1 : 0;
      const y1 = py < size - 1 ? py + 1 : size - 1;
      const dyDenom = (y1 - y0) || 1;
      for (let px = 0; px < size; px++) {
        const gIdx = py * size + px;
        if (!validGrid[gIdx]) continue;
        const x0 = px > 0 ? px - 1 : 0;
        const x1 = px < size - 1 ? px + 1 : size - 1;
        const dxDenom = (x1 - x0) || 1;

        const lL = validGrid[py * size + x0] ? lumaGrid[py * size + x0] : lumaGrid[gIdx];
        const lR = validGrid[py * size + x1] ? lumaGrid[py * size + x1] : lumaGrid[gIdx];
        const lU = validGrid[y0 * size + px] ? lumaGrid[y0 * size + px] : lumaGrid[gIdx];
        const lD = validGrid[y1 * size + px] ? lumaGrid[y1 * size + px] : lumaGrid[gIdx];

        const gx = (lR - lL) / dxDenom;
        // Image Y increases downward; invert so gradient Y aligns with north (+v).
        const gy = (lU - lD) / dyDenom;
        jxx += gx * gx;
        jyy += gy * gy;
        jxy += gx * gy;
        gradSum += Math.hypot(gx, gy);
        gradCnt++;
      }
    }
  }

  let edgeMag = 0;
  let coherence = 0;
  let orientation = 0;
  if (gradCnt > 0) {
    edgeMag = gradSum / gradCnt;
    const xx = jxx / gradCnt;
    const yy = jyy / gradCnt;
    const xy = jxy / gradCnt;
    const trace = xx + yy;
    if (trace > 1e-7) {
      const diff = xx - yy;
      const disc = Math.sqrt(diff * diff + 4 * xy * xy);
      coherence = clamp(disc / trace, 0, 1);
      // Dominant gradient angle gives perpendicular edge/row direction.
      const gradAngle = 0.5 * Math.atan2(2 * xy, diff);
      let rowAngle = gradAngle + Math.PI * 0.5;
      while (rowAngle > Math.PI * 0.5) rowAngle -= Math.PI;
      while (rowAngle < -Math.PI * 0.5) rowAngle += Math.PI;
      orientation = rowAngle;
    }
  }

  return {
    r,
    g,
    b,
    luma,
    sat,
    exg,
    vari,
    warmth,
    lumaVar,
    edgeMag,
    coherence,
    orientation,
    validFrac,
  };
}

/**
 * Classify a single satellite patch + DEM geomorphology context into
 * vegetation / geology / man-made / water / unknown.
 */
export function classifySatellitePatch(patch, context = {}) {
  if (!patch || patch.validFrac <= 0) {
    return { domain: SAT_DOMAINS.UNKNOWN, typeId: SAT_TYPES.unknown, type: 'unknown', conf: 0, density: 0, orientation: 0 };
  }

  const { r, g, b, luma, sat, exg, vari, warmth, lumaVar, edgeMag, coherence, orientation } = patch;
  const elevM = context.elevM;
  const hasElev = Number.isFinite(elevM);
  const slope = Number.isFinite(context.slope) ? context.slope : 0;
  const curv = Number.isFinite(context.curv) ? context.curv : 0;
  const waterProx = Number.isFinite(context.waterProx) ? context.waterProx : 0;
  const flowAccum = Number.isFinite(context.flowAccum) ? context.flowAccum : 0;
  const twi = Number.isFinite(context.twi) ? context.twi : 0;
  const talus = Number.isFinite(context.talus) ? context.talus : 0;

  // Reject lowland clouds and deep cast shadows before landform matching.
  if (luma > 0.82 && sat < 0.11 && (!hasElev || elevM < 2400) && edgeMag < 0.14) {
    const cloudT = clamp((luma - 0.82) / 0.12, 0, 1) * clamp((0.11 - sat) / 0.08, 0, 1);
    return {
      domain: SAT_DOMAINS.UNKNOWN,
      typeId: SAT_TYPES.unknown,
      type: 'unknown',
      conf: clamp(1 - cloudT * 0.92, 0.05, 0.25),
      density: 0,
      orientation,
    };
  }
  if (luma < 0.075) {
    return {
      domain: SAT_DOMAINS.UNKNOWN,
      typeId: SAT_TYPES.unknown,
      type: 'unknown',
      conf: clamp(luma / 0.075 * 0.25, 0.05, 0.25),
      density: 0,
      orientation,
    };
  }

  const isGreen = g > r + 0.012 && g > b + 0.012;

  const make = (typeName, conf, density = 0.7) => {
    const typeId = SAT_TYPES[typeName] ?? SAT_TYPES.unknown;
    return {
      domain: TYPE_DOMAIN[typeId],
      typeId,
      type: typeName,
      conf: clamp(conf, 0.05, 1),
      density: clamp(density, 0, 1),
      orientation,
    };
  };

  // Water: dark blue-shifted, flat, and smooth (low structure/edge energy so
  // striped dark-blue solar arrays are not swallowed as water).
  if (slope < 0.22 && luma < 0.36 && b > r * 1.08 && exg < 0.02 && lumaVar < 0.0035 && edgeMag < 0.045) {
    const conf = clamp(0.62 + (b - r) * 1.8 + (0.22 - slope), 0.55, 0.96);
    return make('water', conf, 1.0);
  }

  // Alpine snow: bright colourless surfaces at high elevation.
  if (hasElev && elevM >= 2400 && luma > 0.76 && sat < 0.12) {
    const conf = clamp(0.68 + (luma - 0.76) * 1.2 + Math.min(0.2, (elevM - 2400) / 3000), 0.65, 0.98);
    return make('alpine_snow', conf, 0.9);
  }

  // Man-made structures on buildable slopes (not open water).
  if (slope < 0.36 && waterProx < 0.85) {
    // Dark blue metallic solar arrays with structure.
    if (b > r + 0.06 && b > g + 0.015 && luma >= 0.12 && luma <= 0.42
      && slope < 0.24 && waterProx < 0.45 && (coherence > 0.35 || edgeMag > 0.045)) {
      const conf = clamp(0.58 + coherence * 0.22 + (b - r) * 0.8, 0.58, 0.94);
      return make('solar_array', conf, clamp(0.65 + coherence * 0.3, 0.6, 1));
    }
    // Bright translucent rectilinear agricultural greenhouses.
    if (luma >= 0.62 && luma <= 0.88 && sat < 0.18 && slope < 0.20
      && coherence > 0.45 && edgeMag > 0.05 && waterProx < 0.30) {
      const conf = clamp(0.56 + coherence * 0.25 + Math.min(0.18, edgeMag), 0.56, 0.92);
      return make('greenhouse_shed', conf, clamp(0.6 + coherence * 0.3, 0.6, 1));
    }
    // Terracotta / red roofs.
    if (warmth > 0.14 && r > g + 0.07 && sat > 0.24 && luma >= 0.24 && luma <= 0.76
      && slope < 0.32 && (edgeMag > 0.045 || lumaVar > 0.0025)) {
      const conf = clamp(0.62 + (r - g) * 0.8 + Math.min(0.2, edgeMag * 2), 0.62, 0.95);
      return make('building_cluster', conf, clamp(0.55 + edgeMag * 2.2, 0.55, 1));
    }
    // Blue / cyan corrugated metal roofs.
    if (b > r + 0.07 && sat > 0.18 && luma >= 0.28 && luma <= 0.76
      && slope < 0.30 && waterProx < 0.45 && (edgeMag > 0.04 || coherence > 0.30)) {
      const conf = clamp(0.58 + (b - r) * 0.9 + coherence * 0.16, 0.58, 0.92);
      return make('building_cluster', conf, clamp(0.55 + edgeMag * 2.0, 0.55, 1));
    }
    // Concrete roof slabs with strong rectilinear edges.
    if (!isGreen && sat < 0.15 && luma >= 0.44 && luma <= 0.82
      && slope < 0.26 && waterProx < 0.25 && edgeMag > 0.06 && coherence > 0.32) {
      const conf = clamp(0.54 + coherence * 0.22 + Math.min(0.2, edgeMag * 1.4), 0.54, 0.90);
      return make('building_cluster', conf, clamp(0.55 + coherence * 0.35, 0.55, 1));
    }
    // Neutral asphalt / concrete roads & plazas.
    if (!isGreen && exg < 0.02 && sat < 0.13 && luma >= 0.20 && luma <= 0.46
      && slope < 0.22 && waterProx < 0.30 && lumaVar < 0.006) {
      const conf = clamp(0.52 + (0.13 - sat) * 1.6 + (0.22 - slope) * 0.4, 0.52, 0.86);
      return make('paved_road_plaza', conf, 0.7);
    }
  }

  // Vegetation classes.
  if ((isGreen || exg > 0.045 || vari > 0.035) && (!hasElev || elevM < 3550)) {
    const vegConf = clamp(0.52 + Math.max(exg, vari) * 1.8, 0.50, 0.96);
    if ((waterProx > 0.30 || twi > 0.72) && slope < 0.24) {
      return make('riparian_wetland', vegConf, clamp(0.6 + waterProx * 0.35, 0.55, 1));
    }
    if (slope < 0.38 && coherence > 0.48 && (lumaVar > 0.0012 || edgeMag > 0.035) && (!hasElev || elevM < 2500)) {
      return make('cultivated_rows', clamp(vegConf * 0.95 + coherence * 0.12, 0.55, 0.95), clamp(0.55 + coherence * 0.4, 0.5, 1));
    }
    if ((hasElev && elevM >= 2000 && luma < 0.42) || (luma < 0.28 && b >= r * 0.85)) {
      return make('conifer_forest', vegConf, clamp(0.68 + (0.45 - luma) * 0.8, 0.55, 1));
    }
    if (luma < 0.44 && (lumaVar > 0.001 || edgeMag > 0.02 || luma < 0.35 || exg > 0.14)) {
      return make('broadleaf_forest', vegConf, clamp(0.65 + (0.48 - luma) * 0.8 + Math.min(0.18, lumaVar * 25), 0.5, 1));
    }
    if ((hasElev && elevM > 2500) || slope > 0.50 || (luma >= 0.32 && luma < 0.48 && lumaVar > 0.0012)) {
      return make('bamboo_scrub', clamp(vegConf * 0.92, 0.48, 0.90), clamp(0.55 + slope * 0.25, 0.45, 0.9));
    }
    return make('grassland', clamp(vegConf * 0.9, 0.48, 0.90), 0.45);
  }

  // Geology classes (non-green, non-water, non-manmade).
  if ((slope > 0.44 || (curv > 0.30 && slope > 0.32)) && sat < 0.24 && luma >= 0.22 && luma <= 0.78) {
    return make('bedrock_cliff', clamp(0.58 + slope * 0.35, 0.56, 0.95), clamp(0.6 + slope * 0.35, 0.55, 1));
  }
  if ((slope > 0.22 || talus > 0.20) && luma >= 0.34 && luma <= 0.82 && exg < 0.03) {
    return make('scree_talus', clamp(0.55 + Math.max(slope * 0.3, talus * 0.5), 0.54, 0.92), clamp(0.5 + talus * 0.45, 0.45, 0.95));
  }
  if ((waterProx > 0.15 || flowAccum > 0.42 || twi > 0.65) && slope < 0.24 && luma > 0.38 && sat < 0.28) {
    return make('alluvial_gravel', clamp(0.55 + Math.max(waterProx, flowAccum) * 0.3, 0.54, 0.92), clamp(0.5 + waterProx * 0.4, 0.45, 0.95));
  }
  if (warmth > 0.04 && r >= g && luma >= 0.18 && luma <= 0.68) {
    return make('bare_soil', clamp(0.50 + warmth * 0.9, 0.48, 0.85), 0.5);
  }
  if (slope > 0.42) {
    return make('bedrock_cliff', clamp(0.50 + slope * 0.25, 0.48, 0.85), clamp(0.55 + slope * 0.3, 0.5, 0.9));
  }
  if (slope > 0.22 && luma > 0.32) {
    return make('scree_talus', 0.50, 0.45);
  }

  return make('unknown', 0.2, 0);
}

/**
 * Full-grid satellite terrain analysis: classifies every N×N terrain vertex,
 * runs a light majority denoise on vegetation/geology cells (preserving man-made
 * and water edges), and extracts connected man-made footprint clusters.
 */
export function analyzeSatelliteTerrain({
  satImageData,
  field,
  bbox,
  N,
  slopes = null,
  curvs = null,
  flowAccum = null,
  twi = null,
  talus = null,
  waterProx = null,
  isHole = (v) => v == null || !Number.isFinite(v),
}) {
  if (!satImageData || !satImageData.data || !satImageData.width || !satImageData.height || !field || !bbox || !N) {
    return null;
  }

  const total = N * N;
  const domain = new Uint8Array(total);
  const typeId = new Uint8Array(total);
  const conf = new Float32Array(total);
  const density = new Float32Array(total);
  const orient = new Float32Array(total);
  const rgb = new Uint8Array(total * 3);

  const patchRadius = Math.max(1, Math.min(2, Math.floor(Math.min(satImageData.width, satImageData.height) / 16)));
  const useRadius = Math.min(satImageData.width, satImageData.height) < 4 ? 0 : patchRadius;

  for (let i = 0; i < N; i++) {
    const v = N > 1 ? i / (N - 1) : 0.5;
    for (let j = 0; j < N; j++) {
      const u = N > 1 ? j / (N - 1) : 0.5;
      const k = i * N + j;
      const patch = extractSatellitePatchFeatures(satImageData, u, v, useRadius);
      if (!patch) continue;

      rgb[k * 3] = clamp(Math.round(patch.r * 255), 0, 255);
      rgb[k * 3 + 1] = clamp(Math.round(patch.g * 255), 0, 255);
      rgb[k * 3 + 2] = clamp(Math.round(patch.b * 255), 0, 255);

      const rawElev = field[i] ? field[i][j] : null;
      const res = classifySatellitePatch(patch, {
        elevM: isHole(rawElev) ? null : rawElev,
        slope: slopes ? slopes[i][j] : 0,
        curv: curvs ? curvs[i][j] : 0,
        waterProx: waterProx ? waterProx[i][j] : 0,
        flowAccum: flowAccum ? flowAccum[i][j] : 0,
        twi: twi ? twi[i][j] : 0,
        talus: talus ? talus[i][j] : 0,
      });
      domain[k] = res.domain;
      typeId[k] = res.typeId;
      conf[k] = res.conf;
      density[k] = res.density;
      orient[k] = res.orientation;
    }
  }

  // Light 3×3 majority spatial denoise on vegetation/geology cells only so
  // crisp man-made roofs and water shorelines are never smeared out.
  const denoisedType = new Uint8Array(typeId);
  const typeHist = new Uint8Array(SAT_TYPE_LIST.length);
  for (let i = 1; i < N - 1; i++) {
    for (let j = 1; j < N - 1; j++) {
      const k = i * N + j;
      const d = domain[k];
      if (d !== SAT_DOMAINS.VEGETATION && d !== SAT_DOMAINS.GEOLOGY) continue;
      typeHist.fill(0);
      let sameCount = 0;
      let bestType = typeId[k];
      let bestCount = 0;
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const nk = (i + di) * N + (j + dj);
          const nd = domain[nk];
          if (nd === SAT_DOMAINS.VEGETATION || nd === SAT_DOMAINS.GEOLOGY) {
            const nt = typeId[nk];
            const c = ++typeHist[nt];
            if (nt === typeId[k]) sameCount++;
            if (c > bestCount) {
              bestCount = c;
              bestType = nt;
            }
          }
        }
      }
      if (sameCount <= 2 && bestCount >= 5) {
        denoisedType[k] = bestType;
      }
    }
  }
  typeId.set(denoisedType);
  for (let k = 0; k < total; k++) {
    domain[k] = TYPE_DOMAIN[typeId[k]];
  }

  // Connected-component extraction for discrete man-made clusters.
  const latSpan = bbox.maxLat - bbox.minLat;
  const lngSpan = bbox.maxLng - bbox.minLng;
  const centerLat = (bbox.minLat + bbox.maxLat) * 0.5;
  const cellH = EARTH_RADIUS_M * DEG_TO_RAD * (latSpan / Math.max(1, N - 1)) || 1;
  const cellW = EARTH_RADIUS_M * DEG_TO_RAD * (lngSpan / Math.max(1, N - 1)) * Math.cos(DEG_TO_RAD * centerLat) || 1;
  const cellArea = cellW * cellH;
  const maxClusterCells = Math.max(8, Math.floor(total * 0.12));

  const clusterable = new Uint8Array(SAT_TYPE_LIST.length);
  clusterable[SAT_TYPES.building_cluster] = 1;
  clusterable[SAT_TYPES.greenhouse_shed] = 1;
  clusterable[SAT_TYPES.solar_array] = 1;

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const manmadeClusters = [];

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const startK = i * N + j;
      if (visited[startK]) continue;
      const t = typeId[startK];
      if (!clusterable[t]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startK;
      visited[startK] = 1;

      let sumI = 0;
      let sumJ = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumConf = 0;
      let sumCos = 0;
      let sumSin = 0;
      let minI = i;
      let maxI = i;
      let minJ = j;
      let maxJ = j;
      const cells = [];

      while (head < tail) {
        const k = queue[head++];
        cells.push(k);
        const ci = (k / N) | 0;
        const cj = k - ci * N;
        sumI += ci;
        sumJ += cj;
        sumR += rgb[k * 3];
        sumG += rgb[k * 3 + 1];
        sumB += rgb[k * 3 + 2];
        sumConf += conf[k];
        const a2 = orient[k] * 2;
        sumCos += Math.cos(a2);
        sumSin += Math.sin(a2);
        if (ci < minI) minI = ci;
        if (ci > maxI) maxI = ci;
        if (cj < minJ) minJ = cj;
        if (cj > maxJ) maxJ = cj;

        // 4-connected BFS keeps adjacent distinct structures cleanly separated.
        if (ci > 0) {
          const nk = k - N;
          if (!visited[nk] && typeId[nk] === t) { visited[nk] = 1; queue[tail++] = nk; }
        }
        if (ci < N - 1) {
          const nk = k + N;
          if (!visited[nk] && typeId[nk] === t) { visited[nk] = 1; queue[tail++] = nk; }
        }
        if (cj > 0) {
          const nk = k - 1;
          if (!visited[nk] && typeId[nk] === t) { visited[nk] = 1; queue[tail++] = nk; }
        }
        if (cj < N - 1) {
          const nk = k + 1;
          if (!visited[nk] && typeId[nk] === t) { visited[nk] = 1; queue[tail++] = nk; }
        }
      }

      const cellCount = cells.length;
      if (cellCount > maxClusterCells) {
        // Oversized blanket blob is almost certainly unrejected cloud cover; demote it.
        for (let m = 0; m < cellCount; m++) {
          const ck = cells[m];
          typeId[ck] = SAT_TYPES.unknown;
          domain[ck] = SAT_DOMAINS.UNKNOWN;
          conf[ck] = Math.min(conf[ck], 0.15);
        }
        continue;
      }

      const centerI = sumI / cellCount;
      const centerJ = sumJ / cellCount;
      const lat = bbox.minLat + latSpan * (N > 1 ? centerI / (N - 1) : 0.5);
      const lng = bbox.minLng + lngSpan * (N > 1 ? centerJ / (N - 1) : 0.5);
      const widthM = Math.max(cellW * 0.85, (maxJ - minJ + 1) * cellW);
      const depthM = Math.max(cellH * 0.85, (maxI - minI + 1) * cellH);
      const orientation = 0.5 * Math.atan2(sumSin, sumCos);

      manmadeClusters.push({
        type: SAT_TYPE_LIST[t],
        lat,
        lng,
        centerI,
        centerJ,
        widthM,
        depthM,
        areaM2: cellCount * cellArea,
        orientation,
        color: [
          Math.round(sumR / cellCount),
          Math.round(sumG / cellCount),
          Math.round(sumB / cellCount),
        ],
        confidence: sumConf / cellCount,
        cellCount,
      });
    }
  }

  manmadeClusters.sort((a, b) => (b.confidence * b.areaM2) - (a.confidence * a.areaM2));

  const counts = { vegetation: 0, geology: 0, manmade: 0, water: 0, unknown: 0 };
  const byType = {};
  for (let k = 0; k < total; k++) {
    const tName = SAT_TYPE_LIST[typeId[k]];
    byType[tName] = (byType[tName] || 0) + 1;
    const d = domain[k];
    if (d === SAT_DOMAINS.VEGETATION) counts.vegetation++;
    else if (d === SAT_DOMAINS.GEOLOGY) counts.geology++;
    else if (d === SAT_DOMAINS.MANMADE) counts.manmade++;
    else if (d === SAT_DOMAINS.WATER) counts.water++;
    else counts.unknown++;
  }

  return {
    N,
    domain,
    typeId,
    conf,
    density,
    orient,
    rgb,
    manmadeClusters,
    counts,
    byType,
  };
}
