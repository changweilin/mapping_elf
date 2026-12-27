/**
 * Pure ESM geomorphology, satellite spectral fusion, and PBR terrain-surface
 * synthesis module for Mapping Elf's 3D Terrain Viewer.
 *
 * Intentionally free of Three.js and DOM imports so Node unit tests can exercise
 * hydrology, cloud-rejected satellite classification, relief sculpting, and
 * tangent-space normal generation directly.
 */

import { SAT_TYPE_LIST, SAT_DOMAINS, satTypeToSubBiome } from './terrainSatelliteClassifier.js';

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;

const D8_OFFSETS = [
  [-1, -1, Math.SQRT2],
  [-1,  0, 1],
  [-1,  1, Math.SQRT2],
  [ 0, -1, 1],
  [ 0,  1, 1],
  [ 1, -1, Math.SQRT2],
  [ 1,  0, 1],
  [ 1,  1, Math.SQRT2],
];

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

// Deterministic 2D hash & multi-octave procedural noise used for geomorphological
// micro-relief, canopy mottling, stratified rock grain, and cultivation rows.
export function hash2D(ix, iy) {
  let n = (ix * 374761393 + iy * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

export function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x, y, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    val += amp * valueNoise2D(x * freq, y * freq);
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return norm > 0 ? val / norm : 0.5;
}

// Ridged multifractal noise (0..1, sharp crests at 1) for craggy mountain spurs,
// gully incisions and bedrock strata.
export function ridgedFbm2D(x, y, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    let r = 1 - Math.abs(valueNoise2D(x * freq, y * freq) * 2 - 1);
    r = r * r * weight;
    weight = clamp(r * 1.6, 0.15, 1);
    val += r * amp;
    norm += amp;
    freq *= 2.13;
    amp *= 0.5;
  }
  return norm > 0 ? val / norm : 0.5;
}

function makeGridFloat32(N) {
  const rows = new Array(N);
  for (let i = 0; i < N; i++) rows[i] = new Float32Array(N);
  return rows;
}

/**
 * Compute full hydrological geomorphology fields on the N×N height field:
 *   • slopes    — true world rise/run gradient magnitude
 *   • aspects   — slope orientation in radians (0 = north, π/2 = east)
 *   • curvs     — multi-scale Topographic Position Index [-1..1] (+ridge, -valley)
 *   • aos       — topographic valley ambient occlusion [0.42..1]
 *   • flowAccum — multi-flow D8 drainage accumulation [0..1]
 *   • twi       — Topographic Wetness Index [0..1]
 *   • talus     — colluvial apron weight [0..1] at steep-to-gentle slope breaks
 */
export function computeHydroGeomorphFields(field, bbox, N, isHole = (v) => v == null || !Number.isFinite(v)) {
  const cy = (bbox.minLat + bbox.maxLat) / 2;
  const dx = EARTH_RADIUS_M * DEG_TO_RAD * ((bbox.maxLng - bbox.minLng) / Math.max(1, N - 1)) * Math.cos(DEG_TO_RAD * cy) || 1;
  const dz = EARTH_RADIUS_M * DEG_TO_RAD * ((bbox.maxLat - bbox.minLat) / Math.max(1, N - 1)) || 1;
  const cellScale = Math.max(4, Math.hypot(dx, dz));

  const at = (i, j) => {
    const ii = i < 0 ? 0 : (i >= N ? N - 1 : i);
    const jj = j < 0 ? 0 : (j >= N ? N - 1 : j);
    const v = field[ii][jj];
    return isHole(v) ? null : v;
  };

  const slopes = makeGridFloat32(N);
  const aspects = makeGridFloat32(N);
  const curvs = makeGridFloat32(N);
  const aos = makeGridFloat32(N);
  const flowAccum = makeGridFloat32(N);
  const twi = makeGridFloat32(N);
  const talus = makeGridFloat32(N);

  // 1) Slope, aspect, and multi-scale TPI curvature.
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const c = at(i, j);
      const center = c == null ? 0 : c;
      const hl = at(i, j - 1) ?? center;
      const hr = at(i, j + 1) ?? center;
      const hd = at(i - 1, j) ?? center;
      const hu = at(i + 1, j) ?? center;
      const gx = (hr - hl) / (2 * dx);
      const gz = (hu - hd) / (2 * dz);
      slopes[i][j] = Math.hypot(gx, gz);
      aspects[i][j] = Math.atan2(-gx, -gz);

      const avg1 = (hl + hr + hd + hu) * 0.25;
      const hll = at(i, j - 3) ?? center;
      const hrr = at(i, j + 3) ?? center;
      const hdd = at(i - 3, j) ?? center;
      const huu = at(i + 3, j) ?? center;
      const hdl = at(i - 2, j - 2) ?? center;
      const hdr = at(i - 2, j + 2) ?? center;
      const hul = at(i + 2, j - 2) ?? center;
      const hur = at(i + 2, j + 2) ?? center;
      const avg3 = (hll + hrr + hdd + huu + hdl + hdr + hul + hur) * 0.125;

      const diffFine = (center - avg1) / (cellScale * 0.14);
      const diffMeso = (center - avg3) / (cellScale * 0.36);
      curvs[i][j] = clamp(diffFine * 0.55 + diffMeso * 0.45, -1, 1);
    }
  }

  // 2) Multi-flow D8 drainage accumulation sorted descending by elevation.
  const total = N * N;
  const flatElev = new Float32Array(total);
  const validIndices = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const k = i * N + j;
      const v = field[i][j];
      if (!isHole(v)) {
        flatElev[k] = v;
        validIndices.push(k);
      } else {
        flatElev[k] = NaN;
      }
    }
  }
  validIndices.sort((a, b) => flatElev[b] - flatElev[a]);

  const area = new Float32Array(total);
  area.fill(1);
  const downWeights = new Float32Array(8);
  const downIdx = new Int32Array(8);

  for (let idx = 0; idx < validIndices.length; idx++) {
    const k = validIndices[idx];
    const i = (k / N) | 0;
    const j = k - i * N;
    const h = flatElev[k];
    let wSum = 0;
    let count = 0;
    for (let d = 0; d < 8; d++) {
      const ni = i + D8_OFFSETS[d][0];
      const nj = j + D8_OFFSETS[d][1];
      if (ni < 0 || ni >= N || nj < 0 || nj >= N) continue;
      const nk = ni * N + nj;
      const hn = flatElev[nk];
      if (Number.isNaN(hn) || hn >= h) continue;
      const w = (h - hn) / D8_OFFSETS[d][2];
      downIdx[count] = nk;
      downWeights[count] = w;
      wSum += w;
      count++;
    }
    if (wSum > 0) {
      const a = area[k];
      for (let m = 0; m < count; m++) {
        area[downIdx[m]] += a * (downWeights[m] / wSum);
      }
    }
  }

  // 3) Normalize flowAccum, compute TWI, colluvial talus aprons, and valley AO.
  const normDenom = Math.log1p(Math.max(4, N * 1.4));
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const k = i * N + j;
      const s = slopes[i][j];
      const curv = curvs[i][j];
      const valid = !Number.isNaN(flatElev[k]);
      const fa = valid ? clamp(Math.log1p(Math.max(0, area[k] - 1)) / normDenom, 0, 1) : 0;
      flowAccum[i][j] = fa;

      const rawTwi = valid ? Math.log((area[k] * cellScale + 1) / Math.max(0.04, s)) : 2.0;
      twi[i][j] = clamp((rawTwi - 2.0) / 7.5, 0, 1);

      let maxNeighSlope = s;
      for (let di = -1; di <= 1; di++) {
        const ii = i + di;
        if (ii < 0 || ii >= N) continue;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = j + dj;
          if (jj < 0 || jj >= N || (di === 0 && dj === 0)) continue;
          const ns = slopes[ii][jj];
          if (ns > maxNeighSlope) maxNeighSlope = ns;
        }
      }
      let tl = 0;
      if (valid && maxNeighSlope > 0.55 && s < 0.52 && curv < 0.12) {
        const steepBreak = clamp((maxNeighSlope - 0.55) / 0.65, 0, 1);
        const flatEase = clamp((0.52 - s) / 0.36, 0, 1);
        const concav = clamp((0.12 - curv) / 0.55, 0.25, 1);
        tl = steepBreak * flatEase * concav;
      }
      talus[i][j] = tl;

      const cavity = Math.max(0, -curv);
      aos[i][j] = clamp(1.0 - cavity * 0.34 - fa * 0.10 - Math.min(0.22, s * 0.12), 0.42, 1.0);
    }
  }

  return { slopes, aspects, curvs, aos, flowAccum, twi, talus };
}

/**
 * Per-mosaic satellite luminance statistics for contrast stretching,
 * low-pass de-illumination (removing capture-time shadows/haze), and local
 * texture variance. Clouds (bright + colourless) are excluded from the
 * percentile stretch when enough non-cloud pixels exist.
 */
export function computeSatelliteStats(satImageData) {
  if (!satImageData || !satImageData.data || !satImageData.width || !satImageData.height) {
    return null;
  }

  const data = satImageData.data;
  const W = satImageData.width;
  const H = satImageData.height;
  const LP = 20;
  const hist = new Float64Array(256);
  const histAll = new Float64Array(256);
  const sum = new Float64Array(LP * LP);
  const sumSq = new Float64Array(LP * LP);
  const cnt = new Float64Array(LP * LP);
  const step = Math.max(1, Math.round(Math.min(W, H) / 256));
  let nClean = 0;
  let nAll = 0;

  for (let y = 0; y < H; y += step) {
    const ly = Math.min(LP - 1, Math.floor((y / H) * LP));
    for (let x = 0; x < W; x += step) {
      const k = (y * W + x) * 4;
      if (data[k + 3] < 32) continue;
      const r = data[k] / 255;
      const g = data[k + 1] / 255;
      const b = data[k + 2] / 255;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = mx > 0.01 ? (mx - mn) / mx : 0;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      const bin = clamp(Math.round(l * 255), 0, 255);
      histAll[bin]++;
      nAll++;
      const isCloud = l > 0.85 && sat < 0.10;
      if (!isCloud) {
        hist[bin]++;
        nClean++;
      }
      const c = ly * LP + Math.min(LP - 1, Math.floor((x / W) * LP));
      sum[c] += l;
      sumSq[c] += l * l;
      cnt[c]++;
    }
  }

  if (nAll < 64) return null;
  const useHist = nClean >= Math.max(64, nAll * 0.25) ? hist : histAll;
  const useN = nClean >= Math.max(64, nAll * 0.25) ? nClean : nAll;

  const pct = (frac) => {
    const target = useN * frac;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += useHist[i];
      if (acc >= target) return i / 255;
    }
    return 1;
  };
  const lo = pct(0.02);
  const hi = Math.max(lo + 0.08, pct(0.98));
  let mean = 0;
  for (let i = 0; i < 256; i++) mean += (i / 255) * useHist[i];
  mean /= useN;

  const lpRaw = new Float32Array(LP * LP);
  const varRaw = new Float32Array(LP * LP);
  for (let c = 0; c < lpRaw.length; c++) {
    if (cnt[c] > 0) {
      const m = sum[c] / cnt[c];
      lpRaw[c] = m;
      varRaw[c] = Math.max(0, sumSq[c] / cnt[c] - m * m);
    } else {
      lpRaw[c] = mean;
      varRaw[c] = 0;
    }
  }

  const lp = new Float32Array(LP * LP);
  const texVar = new Float32Array(LP * LP);
  for (let i = 0; i < LP; i++) {
    for (let j = 0; j < LP; j++) {
      let accL = 0;
      let accV = 0;
      let w = 0;
      for (let di = -1; di <= 1; di++) {
        const ii = clamp(i + di, 0, LP - 1);
        for (let dj = -1; dj <= 1; dj++) {
          const jj = clamp(j + dj, 0, LP - 1);
          const idx = ii * LP + jj;
          accL += lpRaw[idx];
          accV += varRaw[idx];
          w++;
        }
      }
      lp[i * LP + j] = accL / w;
      texVar[i * LP + j] = accV / w;
    }
  }

  return { lo, hi, mean, lp, texVar, lpN: LP };
}

/**
 * Spectral landform classifier for a single normalized RGB satellite pixel
 * paired with DEM elevation/slope and OSM water proximity.
 * Rejects bright lowland clouds and deep cast shadows via `conf ∈ [0.05, 1]`.
 */
export function classifySatellitePixel(r, g, b, elevM = null, slope = 0, waterProx = 0) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const sat = mx > 0.01 ? (mx - mn) / mx : 0;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const exg = clamp((2 * g - r - b) * 1.8, -1, 1);
  const warmth = r - b;
  const s = Number.isFinite(slope) ? slope : 0;
  const wp = Number.isFinite(waterProx) ? waterProx : 0;
  const hasElev = Number.isFinite(elevM);

  // Cloud & deep-shadow confidence rejection so clouds/shadows never smear onto terrain.
  let conf = 1.0;
  if (luma > 0.80 && sat < 0.12 && (!hasElev || elevM < 2400)) {
    const cloudT = clamp((luma - 0.80) / 0.12, 0, 1) * clamp((0.12 - sat) / 0.08, 0, 1);
    conf = Math.min(conf, 1.0 - cloudT * 0.94);
  }
  if (luma < 0.08) {
    const shT = clamp((0.08 - luma) / 0.06, 0, 1);
    conf = Math.min(conf, 1.0 - shT * 0.88);
  }
  conf = clamp(conf, 0.05, 1.0);

  const isGreen = g > r + 0.015 && g > b + 0.015;
  let inferredSub = null;
  if (luma > 0.78 && sat < 0.10 && hasElev && elevM > 2400) {
    inferredSub = 'snow';
  } else if (luma < 0.34 && b > r * 1.12 && exg < -0.02 && s < 0.28) {
    inferredSub = 'water';
  } else if (conf > 0.5 && !isGreen && exg < 0.08 && luma > 0.34 && s > 0.34) {
    inferredSub = 'rock';
  } else if (conf > 0.5 && !isGreen && luma > 0.44 && warmth > 0.03 && (wp > 0.22 || (s < 0.18 && hasElev && elevM < 600))) {
    inferredSub = 'sand';
  } else if (conf > 0.5 && !isGreen && sat < 0.16 && s < 0.20 && luma > 0.28 && luma < 0.76) {
    inferredSub = 'urban';
  } else if (conf > 0.5 && isGreen && exg > 0.10 && luma < 0.42 && (!hasElev || elevM < 3350)) {
    inferredSub = 'forest';
  } else if (conf > 0.5 && isGreen && exg > 0.05 && luma >= 0.42 && (!hasElev || elevM < 3500)) {
    inferredSub = 'grass';
  }

  return { luma, sat, exg, conf, inferredSub };
}

function sampleSatExgFast(satImageData, u, v) {
  if (!satImageData || !satImageData.data || !satImageData.width || !satImageData.height) return null;
  const x = clamp(Math.round(u * (satImageData.width - 1)), 0, satImageData.width - 1);
  const y = clamp(Math.round((1 - v) * (satImageData.height - 1)), 0, satImageData.height - 1);
  const idx = (y * satImageData.width + x) * 4;
  const d = satImageData.data;
  if (d[idx + 3] < 32) return null;
  const r = d[idx] / 255;
  const g = d[idx + 1] / 255;
  const b = d[idx + 2] / 255;
  return clamp((2 * g - r - b) * 1.8, -1, 1);
}

/**
 * Sculpt realistic geomorphological micro-relief, hydrological incisions (both
 * OSM waterways and DEM flowAccum gullies), lake/reservoir basin leveling,
 * cliff escarpments, and forest canopy undulation onto `outField` while
 * keeping roads/buildings/pitches flat via `flatMask`.
 */
export function sculptTerrainReliefData({
  baseField,
  outField,
  N,
  minV: baseMinV,
  maxV: baseMaxV,
  subBiomeField = null,
  waterDistField = null,
  waterBasinElev = null,
  flatMask = null,
  cliffMask = null,
  flowAccum = null,
  satImageData = null,
  satRecognition = null,
  isHole = (v) => v == null || !Number.isFinite(v),
}) {
  if (!baseField || !outField) return { minV: baseMinV, maxV: baseMaxV };
  const range = Math.max(10, baseMaxV - baseMinV);
  const ridgeAmp = Math.min(6.5, Math.max(0.8, range * 0.0085));
  const riverCarveAmp = Math.min(4.2, Math.max(0.6, range * 0.0055));
  const canopyAmp = Math.min(2.8, Math.max(0.45, range * 0.0038));
  const cliffAmp = Math.min(5.0, Math.max(0.8, range * 0.0065));

  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < N; i++) {
    const v = i / (N - 1);
    for (let j = 0; j < N; j++) {
      const h0 = baseField[i][j];
      if (isHole(h0)) {
        outField[i][j] = null;
        continue;
      }
      const u = j / (N - 1);
      const edgeFade = Math.min(1, Math.min(i, j, N - 1 - i, N - 1 - j) / 4);
      const cellIdx = i * N + j;
      const satRecType = satRecognition ? SAT_TYPE_LIST[satRecognition.typeId[cellIdx]] : null;
      const satRecDomain = satRecognition ? satRecognition.domain[cellIdx] : SAT_DOMAINS.UNKNOWN;
      let flat = flatMask ? clamp(flatMask[i][j] || 0, 0, 1) : 0;
      if (satRecDomain === SAT_DOMAINS.MANMADE) flat = Math.max(flat, 0.85);
      const nonFlat = 1 - flat * 0.85;

      // Lake/reservoir basin leveling so calm water bodies don't tilt on DEM facets.
      let hStart = h0;
      if (waterBasinElev && Number.isFinite(waterBasinElev[i][j])) {
        hStart = h0 * 0.35 + waterBasinElev[i][j] * 0.65;
      }

      const hl = baseField[i][Math.max(0, j - 1)] ?? h0;
      const hr = baseField[i][Math.min(N - 1, j + 1)] ?? h0;
      const hd = baseField[Math.max(0, i - 1)][j] ?? h0;
      const hu = baseField[Math.min(N - 1, i + 1)][j] ?? h0;
      const localGrad = Math.hypot(hr - hl, hu - hd) / Math.max(8, range * 0.04);
      const slopeFactor = clamp(localGrad, 0, 1);
      const lap = h0 - (hl + hr + hd + hu) * 0.25;

      // 1) Multi-octave ridged micro-relief on mountain slopes and spurs.
      const ridged = ridgedFbm2D(u * 14 + 1.7, v * 14 + 3.1, 3) - 0.48;
      const fineRib = (fbm2D(u * 32 + 5.2, v * 32 + 8.4, 2) - 0.5) * 0.45;
      let dh = ((ridged + fineRib) * ridgeAmp * (0.22 + 0.78 * slopeFactor) + clamp(lap * 0.18, -1.5, 1.5)) * nonFlat;

      // 2) Hydrological channel incision: OSM water corridors + DEM flowAccum gullies.
      const wp = waterDistField ? waterDistField[i][j] : 0;
      const fa = flowAccum ? flowAccum[i][j] : 0;
      if (wp > 0.2) {
        dh -= Math.pow((wp - 0.2) / 0.8, 1.35) * riverCarveAmp * nonFlat;
      } else if (fa > 0.48) {
        dh -= Math.pow((fa - 0.48) / 0.52, 1.4) * (riverCarveAmp * 0.55) * nonFlat;
      }

      // 3) Cliff escarpment accentuation along natural=cliff structures.
      const cf = cliffMask ? clamp(cliffMask[i][j] || 0, 0, 1) : 0;
      if (cf > 0.05) {
        dh += (lap >= 0 ? 1 : -1) * cf * cliffAmp * 0.45;
      }

      // 4) Altitude-zoned forest canopy crown undulation (suppressed on flatMask/water).
      const sb = subBiomeField ? subBiomeField[i][j] : null;
      const satExg = satImageData ? sampleSatExgFast(satImageData, u, v) : null;
      let isForest = sb === 'forest' || sb === 'riparian'
        || satRecType === 'broadleaf_forest' || satRecType === 'conifer_forest';
      if (!isForest && sb == null && satExg != null && satExg > 0.18 && h0 < 3250) isForest = true;
      if (isForest && wp < 0.55 && flat < 0.35 && !(waterBasinElev && Number.isFinite(waterBasinElev[i][j]))) {
        const altScale = h0 > 2800 ? 0.55 : (h0 > 2000 ? 0.82 : 1.0);
        const crownWave = Math.sin(valueNoise2D(u * 48, v * 48) * Math.PI);
        dh += (crownWave - 0.35) * canopyAmp * altScale * nonFlat;
      } else if (satRecType === 'bedrock_cliff' || satRecType === 'scree_talus') {
        dh += (ridged + 0.15) * (ridgeAmp * 0.35) * nonFlat;
      } else if (sb === 'urban' || sb === 'farm' || sb === 'orchard' || satRecDomain === SAT_DOMAINS.MANMADE) {
        dh *= 0.28;
      }

      if (waterBasinElev && Number.isFinite(waterBasinElev[i][j])) {
        dh *= 0.12;
      }

      const hFinal = hStart + dh * edgeFade;
      outField[i][j] = hFinal;
      if (hFinal < minV) minV = hFinal;
      if (hFinal > maxV) maxV = hFinal;
    }
  }

  return {
    minV: Number.isFinite(minV) ? minV : baseMinV,
    maxV: Number.isFinite(maxV) ? maxV : baseMaxV,
  };
}

/**
 * Synthesize high-detail Albedo, tangent-space RGB Normal, and calibrated
 * Roughness RGBA buffers fusing DEM geomorphology, OSM land cover, procedural
 * landform micro-textures, and cloud-rejected satellite imagery.
 */
export function synthesizeSurfaceBuffers({
  TEX,
  N,
  field,
  minElev,
  slopes,
  curvs,
  aspects,
  aos,
  flowAccum = null,
  twi = null,
  talus = null,
  fam = null,
  sub = null,
  waterProx = null,
  flatMask = null,
  cliffMask = null,
  satImageData = null,
  satStats = null,
  satRecognition = null,
  satMode = false,
  colorForFn,
  isHole = (v) => v == null || !Number.isFinite(v),
}) {
  const totalG = N * N;
  const rawR = new Float32Array(totalG);
  const rawG = new Float32Array(totalG);
  const rawB = new Float32Array(totalG);
  const rawCanopy = new Float32Array(totalG);
  const rawRock = new Float32Array(totalG);
  const rawFarm = new Float32Array(totalG);
  const rawOrchard = new Float32Array(totalG);
  const rawSnow = new Float32Array(totalG);
  const rawSand = new Float32Array(totalG);
  const rawWetland = new Float32Array(totalG);
  const rawUrban = new Float32Array(totalG);
  const rawHasOsm = new Float32Array(totalG);

  const gridR = new Float32Array(totalG);
  const gridG = new Float32Array(totalG);
  const gridB = new Float32Array(totalG);
  const gridCanopy = new Float32Array(totalG);
  const gridRock = new Float32Array(totalG);
  const gridFarm = new Float32Array(totalG);
  const gridOrchard = new Float32Array(totalG);
  const gridSnow = new Float32Array(totalG);
  const gridSand = new Float32Array(totalG);
  const gridWetland = new Float32Array(totalG);
  const gridUrban = new Float32Array(totalG);
  const gridHasOsm = new Float32Array(totalG);

  const gridWater = new Float32Array(totalG);
  const gridTalus = new Float32Array(totalG);
  const gridFlat = new Float32Array(totalG);
  const gridCliff = new Float32Array(totalG);
  const gridFlow = new Float32Array(totalG);
  const gridSlope = new Float32Array(totalG);
  const gridShade = new Float32Array(totalG);
  const gridElev = new Float32Array(totalG);
  const gridOrient = new Float32Array(totalG);

  const satW = satImageData ? satImageData.width : 0;
  const satH = satImageData ? satImageData.height : 0;
  const satData = satImageData ? satImageData.data : null;
  const hasSat = !!(satData && satW > 0 && satH > 0 && satStats);
  const satLo = satStats ? satStats.lo : 0;
  const satSpan = satStats ? Math.max(0.08, satStats.hi - satStats.lo) : 1;
  const lpN = satStats ? satStats.lpN : 1;
  const lpArr = satStats ? satStats.lp : null;

  for (let i = 0; i < N; i++) {
    const v = i / (N - 1);
    for (let j = 0; j < N; j++) {
      const u = j / (N - 1);
      const k = i * N + j;
      const raw = field[i][j];
      const elev = isHole(raw) ? minElev : raw;
      gridElev[k] = elev;
      const s = slopes[i][j] || 0;
      const c = curvs ? curvs[i][j] : 0;
      const a = aspects ? aspects[i][j] : 0;
      const ao = aos ? aos[i][j] : 1;
      const wp = waterProx ? waterProx[i][j] : 0;
      const fa = flowAccum ? flowAccum[i][j] : 0;
      const tw = twi ? twi[i][j] : 0;
      const tl = talus ? talus[i][j] : 0;
      let fl = flatMask ? flatMask[i][j] : 0;
      const cf = cliffMask ? cliffMask[i][j] : 0;
      const osmSb = sub ? sub[i][j] : null;
      const osmFm = fam ? fam[i][j] : null;
      const satRecType = satRecognition ? SAT_TYPE_LIST[satRecognition.typeId[k]] : null;
      const satRecDomain = satRecognition ? satRecognition.domain[k] : SAT_DOMAINS.UNKNOWN;
      const satRecConf = satRecognition ? satRecognition.conf[k] : 0;
      const satRecSub = satRecType ? satTypeToSubBiome(satRecType) : null;
      if (satRecognition) gridOrient[k] = satRecognition.orient[k] || 0;
      if (satRecDomain === SAT_DOMAINS.MANMADE && satRecConf > 0.5) fl = Math.max(fl, 0.72);
      const sb = osmSb != null ? osmSb : (satRecConf > 0.45 && satRecSub !== 'water' ? satRecSub : null);
      const fm = osmFm != null ? osmFm : (
        satRecDomain === SAT_DOMAINS.MANMADE ? 'urban'
          : (satRecDomain === SAT_DOMAINS.GEOLOGY ? 'soil'
            : (satRecDomain === SAT_DOMAINS.VEGETATION ? 'green' : null))
      );

      let satExg = null;
      let satCls = null;
      if (hasSat) {
        const sx = clamp(Math.round(u * (satW - 1)), 0, satW - 1);
        const sy = clamp(Math.round((1 - v) * (satH - 1)), 0, satH - 1);
        const si = (sy * satW + sx) * 4;
        if (satData[si + 3] >= 32) {
          satCls = classifySatellitePixel(satData[si] / 255, satData[si + 1] / 255, satData[si + 2] / 255, elev, s, wp);
          satExg = satCls.conf > 0.35 ? satCls.exg : null;
        }
      }

      const [cr, cg, cb] = colorForFn(fm, elev, s, {
        sub: sb, curvature: c, aspect: a, ao, waterProx: wp, satVeg: satExg, twi: tw, flowAccum: fa, talus: tl,
      });
      rawR[k] = cr; rawG[k] = cg; rawB[k] = cb;
      rawHasOsm[k] = osmSb != null ? 1 : 0;

      rawFarm[k] = sb === 'farm' ? 1 : 0;
      rawOrchard[k] = (sb === 'orchard' || satRecType === 'cultivated_rows') ? 1 : 0;
      rawSand[k] = (sb === 'sand' || satRecType === 'alluvial_gravel') ? 1 : 0;
      rawWetland[k] = (sb === 'wetland' || satRecType === 'riparian_wetland') ? 1 : 0;
      rawUrban[k] = (sb === 'urban' || fm === 'urban' || satRecDomain === SAT_DOMAINS.MANMADE) ? 1 : 0;

      let snowW = sb === 'snow' ? 1 : 0;
      if (elev > 3750) snowW = Math.max(snowW, clamp((elev - 3750) / 260, 0, 1));
      rawSnow[k] = snowW;
      const cultivated = rawFarm[k] > 0 || rawOrchard[k] > 0 || snowW > 0.4 || rawUrban[k] > 0.5;

      let cw = 0;
      if (sb === 'forest') cw = 0.96;
      else if (sb === 'riparian') cw = 0.80;
      else if (sb === 'scrub') cw = 0.56;
      else if (sb === 'cemetery') cw = 0.30;
      else if (sb === 'grass' || sb === 'wetland') cw = 0.16;
      else if (fm == null && elev < 3300 && s < 0.85) {
        cw = clamp(0.46 - c * 0.24 + wp * 0.28 + tw * 0.14 + (satExg != null ? satExg * 0.45 : 0), 0.12, 0.86);
      }
      if (satCls && satCls.conf > 0.45 && satCls.exg > 0.12 && sb !== 'urban' && sb !== 'rock' && !cultivated) {
        cw = Math.max(cw, clamp(0.35 + satCls.exg * 0.85, 0, 0.92));
      }
      if (cultivated || fl > 0.55) cw = Math.min(cw, fl > 0.55 ? 0.04 : 0.10);
      rawCanopy[k] = cw;

      let rw = sb === 'rock' ? 0.96 : (sb === 'soil' ? 0.36 : 0);
      const slopeRock = clamp((s + Math.max(0, c) * 0.25 + cf * 0.45 - 0.50) / 0.82, 0, 1);
      rw = Math.max(rw, slopeRock * (sb === 'forest' ? 0.34 : 0.90), tl * 0.58);
      if (satCls && satCls.conf > 0.45 && satCls.exg < -0.05 && s > 0.25 && rawUrban[k] < 0.4) {
        rw = Math.max(rw, clamp((-satCls.exg) * 1.3, 0, 0.86));
      }
      if (satRecType === 'bedrock_cliff') rw = Math.max(rw, 0.94);
      else if (satRecType === 'scree_talus') rw = Math.max(rw, 0.82);
      if (snowW > 0.2) rw *= Math.max(0, 1 - snowW);
      if (rawFarm[k] > 0 || rawOrchard[k] > 0 || rawUrban[k] > 0.5) rw *= 0.18;
      rawRock[k] = rw;

      gridWater[k] = wp;
      gridTalus[k] = tl;
      gridFlat[k] = fl;
      gridCliff[k] = cf;
      gridFlow[k] = fa;
      gridSlope[k] = s;

      // Dual-azimuth cartographic hillshade factor + valley AO.
      const slopeAngle = Math.atan(s);
      const sinSlope = Math.sin(slopeAngle);
      const cosSlope = Math.cos(slopeAngle);
      const nw = cosSlope * 0.62 + sinSlope * 0.78 * Math.cos(a - (-Math.PI * 0.72));
      const se = cosSlope * 0.72 + sinSlope * 0.68 * Math.cos(a - (Math.PI * 0.28));
      const hs = 0.68 * Math.max(0.15, nw) + 0.32 * Math.max(0.2, se);
      gridShade[k] = clamp((0.55 + 0.62 * hs) * (0.76 + 0.24 * ao), 0.50, 1.22);
    }
  }

  // 5×5 inverse-square spatial feather over biome arrays so OSM edges dissolve naturally.
  const FEATHER = 2;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      let sr = 0, sg = 0, sb = 0, sc = 0, srk = 0, sf = 0, so = 0, sn = 0, ssd = 0, swt = 0, su = 0, sho = 0, wSum = 0;
      for (let di = -FEATHER; di <= FEATHER; di++) {
        const ii = i + di < 0 ? 0 : (i + di >= N ? N - 1 : i + di);
        for (let dj = -FEATHER; dj <= FEATHER; dj++) {
          const jj = j + dj < 0 ? 0 : (j + dj >= N ? N - 1 : j + dj);
          const wt = 1 / (1 + di * di + dj * dj);
          const nk = ii * N + jj;
          sr += rawR[nk] * wt;
          sg += rawG[nk] * wt;
          sb += rawB[nk] * wt;
          sc += rawCanopy[nk] * wt;
          srk += rawRock[nk] * wt;
          sf += rawFarm[nk] * wt;
          so += rawOrchard[nk] * wt;
          sn += rawSnow[nk] * wt;
          ssd += rawSand[nk] * wt;
          swt += rawWetland[nk] * wt;
          su += rawUrban[nk] * wt;
          sho += rawHasOsm[nk] * wt;
          wSum += wt;
        }
      }
      const k = i * N + j;
      const invW = 1 / wSum;
      gridR[k] = sr * invW;
      gridG[k] = sg * invW;
      gridB[k] = sb * invW;
      gridCanopy[k] = sc * invW;
      gridRock[k] = srk * invW;
      gridFarm[k] = sf * invW;
      gridOrchard[k] = so * invW;
      gridSnow[k] = sn * invW;
      gridSand[k] = ssd * invW;
      gridWetland[k] = swt * invW;
      gridUrban[k] = su * invW;
      gridHasOsm[k] = sho * invW;
    }
  }

  const totalTex = TEX * TEX;
  const albedoData = new Uint8ClampedArray(totalTex * 4);
  const normalData = new Uint8ClampedArray(totalTex * 4);
  const roughData = new Uint8ClampedArray(totalTex * 4);
  const heightBuf = new Float32Array(totalTex);
  const normalStrengthBuf = new Float32Array(totalTex);

  const bilerp = (arr, gi, gj) => {
    const i0 = clamp(Math.floor(gi), 0, N - 2);
    const j0 = clamp(Math.floor(gj), 0, N - 2);
    const ty = gi - i0;
    const tx = gj - j0;
    const k00 = i0 * N + j0;
    const top = arr[k00] + (arr[k00 + 1] - arr[k00]) * tx;
    const bot = arr[k00 + N] + (arr[k00 + N + 1] - arr[k00 + N]) * tx;
    return top + (bot - top) * ty;
  };

  const lpAt = (u, v) => {
    const fi = clamp((1 - v) * (lpN - 1), 0, lpN - 1);
    const fj = clamp(u * (lpN - 1), 0, lpN - 1);
    const i0 = clamp(Math.floor(fi), 0, lpN - 2);
    const j0 = clamp(Math.floor(fj), 0, lpN - 2);
    const ty = fi - i0;
    const tx = fj - j0;
    const k00 = i0 * lpN + j0;
    const top = lpArr[k00] + (lpArr[k00 + 1] - lpArr[k00]) * tx;
    const bot = lpArr[k00 + lpN] + (lpArr[k00 + lpN + 1] - lpArr[k00 + lpN]) * tx;
    return top + (bot - top) * ty;
  };

  // Pass 1: per-texel albedo, calibrated roughness, and micro-height.
  for (let py = 0; py < TEX; py++) {
    const v = 1 - py / (TEX - 1);
    const gi = v * (N - 1);
    for (let px = 0; px < TEX; px++) {
      const u = px / (TEX - 1);
      const gj = u * (N - 1);
      const tIdx = py * TEX + px;
      const pIdx = tIdx * 4;

      const nCrown1 = valueNoise2D(u * 96, v * 96);
      const nCrown2 = valueNoise2D(u * 44 + 17.3, v * 44 + 9.1);
      const nFine = valueNoise2D(u * 180 + 2.9, v * 180 + 14.7);
      const nPatch = valueNoise2D(u * 18 + 3.7, v * 18 + 11.2) - 0.5;
      const crownDome = Math.sin(nCrown1 * Math.PI) * 0.65 + nCrown2 * 0.35;

      // Low-frequency domain warp breaks grid-aligned polygon staircases.
      const bi = clamp(gi + (valueNoise2D(u * 6.5 + 21.3, v * 6.5 + 5.9) - 0.5) * 1.6, 0, N - 1);
      const bj = clamp(gj + (valueNoise2D(u * 6.5 + 77.1, v * 6.5 + 41.2) - 0.5) * 1.6, 0, N - 1);

      let r = bilerp(gridR, bi, bj);
      let g = bilerp(gridG, bi, bj);
      let b = bilerp(gridB, bi, bj);
      const canopy = bilerp(gridCanopy, bi, bj);
      const rock = bilerp(gridRock, bi, bj);
      const farm = bilerp(gridFarm, bi, bj);
      const orchard = bilerp(gridOrchard, bi, bj);
      const snow = bilerp(gridSnow, bi, bj);
      const sand = bilerp(gridSand, bi, bj);
      const wetland = bilerp(gridWetland, bi, bj);
      const urban = bilerp(gridUrban, bi, bj);
      const hasOsm = bilerp(gridHasOsm, bi, bj);
      const water = bilerp(gridWater, gi, gj);
      const tal = bilerp(gridTalus, bi, bj);
      const flat = bilerp(gridFlat, gi, gj);
      const cliff = bilerp(gridCliff, gi, gj);
      const flow = bilerp(gridFlow, gi, gj);
      const slope = bilerp(gridSlope, gi, gj);
      const shade = bilerp(gridShade, gi, gj);
      const elev = bilerp(gridElev, gi, gj);
      const rowOrient = satRecognition ? bilerp(gridOrient, gi, gj) : 0;

      const nonFlat = 1 - flat * 0.85;
      const strataWave = Math.sin((elev * 0.16) + nCrown2 * 4.4) * 0.5 + 0.5;
      let microH = (nCrown2 - 0.5) * 0.12;

      // Elevation-adaptive forest canopy crowns with inter-crown gap AO.
      if (canopy > 0.08 && flat < 0.7) {
        const coniferT = clamp((elev - 1700) / 900, 0, 1);
        const star = Math.abs(Math.sin(u * 190 + nCrown1 * 4.2) * Math.sin(v * 190 + nCrown2 * 4.2));
        const dome = crownDome * (1 - coniferT * 0.45) + star * coniferT * 0.45;
        const crownDelta = (dome - 0.52) * 0.25 * canopy * nonFlat;
        r += crownDelta * 0.70 + nPatch * 0.04 * canopy;
        g += crownDelta * 1.06 + nPatch * 0.06 * canopy;
        b += crownDelta * 0.52;
        if (dome < 0.28) {
          const gapAo = 1 - (0.28 - dome) * 0.48 * canopy;
          r *= gapAo; g *= gapAo; b *= gapAo;
        }
        microH += (dome - 0.5) * 0.62 * canopy * nonFlat;
      } else if (urban > 0.35 || flat > 0.55) {
        const grain = (nFine - 0.5) * 0.045;
        r += grain; g += grain; b += grain;
        microH += (nFine - 0.5) * 0.08;
      } else {
        const grain = ((nCrown1 - 0.5) * 0.055 + nPatch * 0.04) * (1 - snow * 0.75);
        r += grain; g += grain; b += grain * 0.85;
      }

      // Contour-following mountain terraces & flat patchwork crop fields.
      if (farm > 0.05) {
        if (slope > 0.10) {
          const terrace = Math.sin(elev * 0.55 + nPatch * 2.2) * 0.5 + 0.5;
          const stepTone = (terrace - 0.5) * 0.16 * farm;
          r += stepTone * 0.9; g += stepTone; b += stepTone * 0.65;
          microH += (terrace - 0.5) * 0.38 * farm;
        } else {
          const ang = nPatch * 2.4;
          const rows = Math.sin((u * Math.cos(ang) + v * Math.sin(ang)) * 430) * 0.5 + 0.5;
          const furrow = (rows - 0.5) * 0.16 * farm;
          r += furrow; g += furrow * 0.92; b += furrow * 0.58;
          microH += (rows - 0.5) * 0.26 * farm;
        }
      }

      // Contour-following curved tea/orchard planting rows (rotated to satellite orientation when available).
      if (orchard > 0.05) {
        const ru = u * Math.cos(rowOrient) + v * Math.sin(rowOrient);
        const rv = -u * Math.sin(rowOrient) + v * Math.cos(rowOrient);
        const contourRows = satRecognition
          ? Math.sin(ru * 260 + nPatch * 2.2) * 0.5 + 0.5
          : Math.sin(elev * 0.42 + nPatch * 3.8 + (u * 0.4 + v * 0.4) * 190) * 0.5 + 0.5;
        const bead = Math.sin(rv * 290 + nCrown2 * 3.0) * 0.5 + 0.5;
        const hedge = contourRows * 0.68 + bead * 0.32;
        const d = (hedge - 0.42) * 0.24 * orchard;
        r += d * 0.68; g += d; b += d * 0.48;
        microH += (hedge - 0.45) * 0.42 * orchard;
      }

      // Stratified bedrock bands + vertical joint cracks + cliff crevice AO + talus cobbles.
      if (rock > 0.08 || cliff > 0.08) {
        const rk = Math.max(rock, cliff);
        const crack = Math.abs(valueNoise2D(u * 68 + nCrown2 * 2.5, v * 68 + 7.1) - 0.5);
        const fissure = crack < 0.055 ? -0.18 * rk : 0;
        const rockMod = ((strataWave - 0.5) * 0.20 + (nFine - 0.5) * 0.12) * rk + fissure;
        r += rockMod;
        g += rockMod * 0.96;
        b += rockMod * 0.90;
        microH += ((strataWave - 0.5) * 0.45 + (nCrown1 - 0.5) * 0.32 + fissure * 1.4) * rk;
      }
      if (tal > 0.08) {
        const cobble = (nFine - 0.5) * 0.14 * tal;
        r += cobble; g += cobble * 0.97; b += cobble * 0.92;
        microH += (nFine - 0.5) * 0.30 * tal;
      }
      if (sand > 0.08) {
        const ripple = (Math.sin((u * 220 + v * 120) + nPatch * 4.5) * 0.5 + 0.5 - 0.5) * 0.08 * sand;
        r += ripple + (nFine - 0.5) * 0.06 * sand;
        g += ripple + (nFine - 0.5) * 0.05 * sand;
        b += ripple * 0.8 + (nFine - 0.5) * 0.04 * sand;
        microH += ripple * 1.2;
      }
      if (wetland > 0.08) {
        const hummock = Math.sin(u * 120 + nPatch * 5) * Math.sin(v * 120 + nCrown2 * 4);
        const darkChan = hummock < -0.25 ? -0.12 * wetland : 0.05 * wetland;
        r += darkChan * 0.7; g += darkChan * 0.9; b += darkChan * 0.85;
        microH += hummock * 0.18 * wetland;
      }

      // Alpine snow sastrugi & glacier blue crevasses.
      if (snow > 0.05) {
        const streak = Math.sin((u * 0.8 + v * 0.6) * 160 + nCrown2 * 5) * 0.5 + 0.5;
        const d = (streak - 0.5) * 0.07 * snow;
        r += d * 0.8; g += d * 0.9; b += d;
        if (slope > 0.35) {
          const crev = Math.abs(Math.sin(elev * 0.3 + u * 85));
          if (crev < 0.08) {
            r -= 0.12 * snow; g -= 0.05 * snow; b += 0.03 * snow;
            microH -= 0.28 * snow;
          }
        }
        microH += (streak - 0.5) * 0.18 * snow;
      }

      // Flow-accumulation moist gully tint.
      if (flow > 0.42 && water < 0.6 && snow < 0.4) {
        const gt = clamp((flow - 0.42) / 0.58, 0, 1);
        const dark = 1 - gt * 0.16;
        r *= dark; g *= 1 - gt * 0.10; b *= dark;
      }

      // Shoreline wetness darkening band + calm water ripples.
      let wetShore = 0;
      if (water > 0.30 && water < 0.86) {
        wetShore = Math.sin(clamp((water - 0.30) / 0.56, 0, 1) * Math.PI);
        const wd = 1 - wetShore * 0.22;
        r *= wd; g *= wd; b *= wd * 0.96;
      } else if (water >= 0.86) {
        const wave = (Math.sin(u * 210 + nCrown2 * 5.0) * Math.sin(v * 210 + nCrown1 * 4.0)) * 0.025;
        r = r * 0.65 + 0.08 + wave * 0.4;
        g = g * 0.65 + 0.21 + wave * 0.7;
        b = b * 0.65 + 0.36 + wave;
        microH = wave * 2.2;
      }

      // Apply dual-azimuth DEM hillshade & valley AO to procedural base.
      r *= shade; g *= shade; b *= shade;

      // Satellite confidence-weighted fusion with cloud/shadow rejection.
      let satDetail = 0;
      if (hasSat) {
        const fx = u * (satW - 1);
        const fy = (1 - v) * (satH - 1);
        const sx0 = clamp(Math.floor(fx), 0, satW - 1);
        const sy0 = clamp(Math.floor(fy), 0, satH - 1);
        const sx1 = Math.min(satW - 1, sx0 + 1);
        const sy1 = Math.min(satH - 1, sy0 + 1);
        const tx = fx - sx0;
        const ty = fy - sy0;
        const i00 = (sy0 * satW + sx0) * 4;
        const i10 = (sy0 * satW + sx1) * 4;
        const i01 = (sy1 * satW + sx0) * 4;
        const i11 = (sy1 * satW + sx1) * 4;
        if (satData[i00 + 3] > 32 && satData[i11 + 3] > 32) {
          const top0 = satData[i00] + (satData[i10] - satData[i00]) * tx;
          const bot0 = satData[i01] + (satData[i11] - satData[i01]) * tx;
          const s0 = (top0 + (bot0 - top0) * ty) / 255;

          const top1 = satData[i00 + 1] + (satData[i10 + 1] - satData[i00 + 1]) * tx;
          const bot1 = satData[i01 + 1] + (satData[i11 + 1] - satData[i01 + 1]) * tx;
          const s1 = (top1 + (bot1 - top1) * ty) / 255;

          const top2 = satData[i00 + 2] + (satData[i10 + 2] - satData[i00 + 2]) * tx;
          const bot2 = satData[i01 + 2] + (satData[i11 + 2] - satData[i01 + 2]) * tx;
          const s2 = (top2 + (bot2 - top2) * ty) / 255;

          const satCls = classifySatellitePixel(s0, s1, s2, elev, slope, water);
          const conf = satCls.conf;
          const sLuma = satCls.luma;
          const stretched = clamp((sLuma - satLo) / satSpan, 0, 1);
          const localL = clamp((lpAt(u, v) - satLo) / satSpan, 0, 1);
          satDetail = clamp(stretched - localL, -0.5, 0.5) * conf;
          const tone = stretched * 0.45 + (0.5 + satDetail * 1.25) * 0.55;
          const relit = clamp(tone * shade * 1.08, 0.03, 1.3);

          const vib = 1.28;
          const sr = clamp(relit + (s0 - sLuma) * vib, 0, 1);
          const sg = clamp(relit + (s1 - sLuma) * vib, 0, 1);
          const sb = clamp(relit + (s2 - sLuma) * vib, 0, 1);

          const baseMix = satMode ? 0.82 : (hasOsm > 0.5 ? 0.36 : 0.52);
          const satMix = baseMix * conf;
          r = r * (1 - satMix) + sr * satMix;
          g = g * (1 - satMix) + sg * satMix;
          b = b * (1 - satMix) + sb * satMix;

          microH += satDetail * 0.55 * (1 - water * 0.85);
        }
      }

      const waterFlatten = Math.max(0, 1 - water * 0.86);
      heightBuf[tIdx] = microH * waterFlatten;
      normalStrengthBuf[tIdx] = (2.1 + rock * 2.2 + cliff * 1.8 + canopy * 1.4 - flat * 1.3) * (water >= 0.86 ? 0.25 : 1.0);

      albedoData[pIdx]     = clamp(Math.round(r * 255), 0, 255);
      albedoData[pIdx + 1] = clamp(Math.round(g * 255), 0, 255);
      albedoData[pIdx + 2] = clamp(Math.round(b * 255), 0, 255);
      albedoData[pIdx + 3] = 255;

      // Physically calibrated roughness per landform family.
      let rough = 0.88 + canopy * 0.08 - rock * 0.10 - sand * 0.08 - urban * 0.20 - flat * 0.12 - snow * 0.32 - wetShore * 0.50;
      if (water >= 0.86) rough = 0.18;
      rough = clamp(rough, 0.16, 0.98);
      const rByte = Math.round(rough * 255);
      roughData[pIdx] = rByte;
      roughData[pIdx + 1] = rByte;
      roughData[pIdx + 2] = rByte;
      roughData[pIdx + 3] = 255;
    }
  }

  // Pass 2: 3×3 Scharr tangent-space normal map (+X east, +Y north, +Z up).
  for (let py = 0; py < TEX; py++) {
    const y0 = py > 0 ? py - 1 : 0;
    const y1 = py < TEX - 1 ? py + 1 : TEX - 1;
    for (let px = 0; px < TEX; px++) {
      const x0 = px > 0 ? px - 1 : 0;
      const x1 = px < TEX - 1 ? px + 1 : TEX - 1;

      const hTL = heightBuf[y0 * TEX + x0];
      const hTC = heightBuf[y0 * TEX + px];
      const hTR = heightBuf[y0 * TEX + x1];
      const hML = heightBuf[py * TEX + x0];
      const hMR = heightBuf[py * TEX + x1];
      const hBL = heightBuf[y1 * TEX + x0];
      const hBC = heightBuf[y1 * TEX + px];
      const hBR = heightBuf[y1 * TEX + x1];

      // Scharr weights (3, 10, 3) / 16 give far lower rotational error than Sobel.
      const gx = ((3 * hTR + 10 * hMR + 3 * hBR) - (3 * hTL + 10 * hML + 3 * hBL)) * 0.0625;
      const gy = ((3 * hBL + 10 * hBC + 3 * hBR) - (3 * hTL + 10 * hTC + 3 * hTR)) * 0.0625;
      const tIdx = py * TEX + px;
      const str = normalStrengthBuf[tIdx];

      // Mesh UV: +U is east (+X), +V is north (-Z, decreasing py).
      const nx = -gx * str;
      const ny = gy * str;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const pIdx = tIdx * 4;
      normalData[pIdx]     = clamp(Math.round(128 + nx * invLen * 127), 0, 255);
      normalData[pIdx + 1] = clamp(Math.round(128 + ny * invLen * 127), 0, 255);
      normalData[pIdx + 2] = clamp(Math.round(128 + nz * invLen * 127), 0, 255);
      normalData[pIdx + 3] = 255;
    }
  }

  return { albedoData, normalData, roughData };
}
