import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  computeHydroGeomorphFields,
  computeSatelliteStats,
  classifySatellitePixel,
  sculptTerrainReliefData,
  synthesizeSurfaceBuffers,
} from '../src/modules/terrainSurface.js';
import {
  SAT_DOMAINS,
  SAT_TYPES,
  satTypeToSubBiome,
  extractSatellitePatchFeatures,
  classifySatellitePatch,
  analyzeSatelliteTerrain,
} from '../src/modules/terrainSatelliteClassifier.js';
import { buildSatelliteProceduralTerrainObjects } from '../src/modules/terrainOsmObjects.js';
import { TerrainViewer } from '../src/modules/terrainViewer.js';
import {
  mergeStylizedParts,
  createClashStyleKit,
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
} from '../src/modules/terrainStyleKit.js';

function makePatchImage(size, fn) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a = 255] = fn(x, y);
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, Math.round(r)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[i + 3] = a;
    }
  }
  return { width: size, height: size, data };
}

// 1) Hydrological geomorphology on a synthetic V-valley + cliff bench DEM.
{
  const N = 25;
  const bbox = { minLat: 24.0, maxLat: 24.05, minLng: 121.0, maxLng: 121.05 };
  const field = [];
  for (let i = 0; i < N; i++) {
    const row = new Float32Array(N);
    for (let j = 0; j < N; j++) {
      const ridge = 400 * (1 - Math.cos(((j - 12) / 10) * Math.PI));
      row[j] = 1000 + i * 25 + ridge;
    }
    field.push(row);
  }
  const g = computeHydroGeomorphFields(field, bbox, N);
  assert.ok(g.flowAccum[2][12] > g.flowAccum[2][2], 'valley bottom must accumulate more drainage than ridge');
  assert.ok(g.twi[2][12] > g.twi[2][2], 'valley bottom must have higher TWI than ridge');
  assert.ok(g.aos[12][12] < g.aos[12][2], 'valley AO should be < ridge AO');

  field[10][10] = null;
  const gHole = computeHydroGeomorphFields(field, bbox, N);
  assert.ok(Number.isFinite(gHole.flowAccum[10][10]));
  assert.ok(Number.isFinite(gHole.twi[10][10]));
  assert.ok(Number.isFinite(gHole.talus[10][10]));

  const cliffField = [];
  for (let i = 0; i < N; i++) {
    const row = new Float32Array(N);
    for (let j = 0; j < N; j++) {
      row[j] = j <= 10 ? 1500 : (j === 11 ? 1050 : 1000);
    }
    cliffField.push(row);
  }
  const gc = computeHydroGeomorphFields(cliffField, bbox, N);
  assert.ok(gc.talus[12][12] > 0.1, `expected talus apron at cliff base, got ${gc.talus[12][12]}`);
}

// 2) Single-pixel satellite spectral classifier (legacy export).
{
  const cloud = classifySatellitePixel(0.95, 0.95, 0.95, 900, 0.15, 0);
  assert.ok(cloud.conf < 0.25, `lowland cloud should have low confidence, got ${cloud.conf}`);
  assert.notEqual(cloud.inferredSub, 'snow');
  assert.equal(classifySatellitePixel(0.94, 0.95, 0.97, 3200, 0.2, 0).inferredSub, 'snow');
  assert.equal(classifySatellitePixel(0.08, 0.16, 0.32, 120, 0.05, 0.9).inferredSub, 'water');
  assert.ok(classifySatellitePixel(0.03, 0.03, 0.03, 1800, 0.4, 0).conf < 0.35);
  assert.equal(classifySatellitePixel(0.62, 0.56, 0.50, 2200, 0.65, 0).inferredSub, 'rock');
  assert.equal(classifySatellitePixel(0.14, 0.30, 0.14, 1500, 0.3, 0).inferredSub, 'forest');
  assert.equal(classifySatellitePixel(0.38, 0.58, 0.30, 1200, 0.1, 0).inferredSub, 'grass');
  assert.equal(classifySatellitePixel(0.68, 0.62, 0.52, 80, 0.06, 0.4).inferredSub, 'sand');
  assert.equal(classifySatellitePixel(0.50, 0.50, 0.52, 60, 0.05, 0).inferredSub, 'urban');
}

// 3) Patch feature extraction & classification across vegetation / geology / man-made / water / cloud.
{
  // 1x1 green texture (matches test/terrain-3d-overlays.spec.js GREEN_PNG) must be NaN-safe and green.
  const onePx = { width: 1, height: 1, data: new Uint8ClampedArray([34, 128, 34, 255]) };
  const pOne = extractSatellitePatchFeatures(onePx, 0.5, 0.5, 2);
  assert.ok(pOne && Number.isFinite(pOne.coherence) && Number.isFinite(pOne.orientation));
  const cOne = classifySatellitePatch(pOne, { elevM: 800, slope: 0.15 });
  assert.equal(cOne.domain, SAT_DOMAINS.VEGETATION);

  // Vegetation: broadleaf forest, conifer forest, bamboo scrub, grassland, cultivated rows, riparian wetland.
  const broadleafImg = makePatchImage(7, (x, y) => {
    const v = ((x * 7 + y * 13) % 5) * 6;
    return [34 + v, 78 + v, 32 + v];
  });
  const cBroad = classifySatellitePatch(extractSatellitePatchFeatures(broadleafImg, 0.5, 0.5, 2), { elevM: 700, slope: 0.25 });
  assert.equal(cBroad.type, 'broadleaf_forest');

  const coniferImg = makePatchImage(7, (x, y) => {
    const v = ((x + y) % 3) * 5;
    return [26 + v, 62 + v, 32 + v];
  });
  const cConif = classifySatellitePatch(extractSatellitePatchFeatures(coniferImg, 0.5, 0.5, 2), { elevM: 2400, slope: 0.30 });
  assert.equal(cConif.type, 'conifer_forest');

  const scrubImg = makePatchImage(7, (x, y) => {
    const v = ((x * 3 + y * 5) % 4) * 10;
    return [82 + v, 114 + v, 62 + v];
  });
  const cScrub = classifySatellitePatch(extractSatellitePatchFeatures(scrubImg, 0.5, 0.5, 2), { elevM: 1200, slope: 0.56 });
  assert.equal(cScrub.type, 'bamboo_scrub');

  const grassImg = makePatchImage(7, () => [102, 160, 74]);
  const cGrass = classifySatellitePatch(extractSatellitePatchFeatures(grassImg, 0.5, 0.5, 2), { elevM: 600, slope: 0.1 });
  assert.equal(cGrass.type, 'grassland');

  const rowImg = makePatchImage(9, (x) => (x % 2 === 0 ? [58, 128, 48] : [96, 152, 72]));
  const rowPatch = extractSatellitePatchFeatures(rowImg, 0.5, 0.5, 2);
  assert.ok(rowPatch.coherence > 0.7, `expected strong row coherence, got ${rowPatch.coherence}`);
  assert.ok(Math.abs(Math.abs(rowPatch.orientation) - Math.PI / 2) < 0.25, `expected N-S row angle, got ${rowPatch.orientation}`);
  const cRows = classifySatellitePatch(rowPatch, { elevM: 900, slope: 0.15 });
  assert.equal(cRows.type, 'cultivated_rows');

  const ripImg = makePatchImage(7, () => [52, 112, 54]);
  const cRip = classifySatellitePatch(extractSatellitePatchFeatures(ripImg, 0.5, 0.5, 2), { elevM: 300, slope: 0.08, waterProx: 0.5 });
  assert.equal(cRip.type, 'riparian_wetland');

  // Geology: bedrock cliff, scree/talus, alluvial gravel, bare soil, alpine snow vs cloud.
  const rockImg = makePatchImage(7, () => [138, 134, 128]);
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(rockImg, 0.5, 0.5, 2), { elevM: 1800, slope: 0.62 }).type, 'bedrock_cliff');

  const screeImg = makePatchImage(7, () => [164, 156, 144]);
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(screeImg, 0.5, 0.5, 2), { elevM: 1600, slope: 0.28, talus: 0.35 }).type, 'scree_talus');

  const gravelImg = makePatchImage(7, () => [174, 168, 158]);
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(gravelImg, 0.5, 0.5, 2), { elevM: 200, slope: 0.08, waterProx: 0.4 }).type, 'alluvial_gravel');

  const soilImg = makePatchImage(7, () => [146, 112, 82]);
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(soilImg, 0.5, 0.5, 2), { elevM: 400, slope: 0.12 }).type, 'bare_soil');

  const whiteImg = makePatchImage(7, () => [244, 245, 247]);
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(whiteImg, 0.5, 0.5, 2), { elevM: 3200, slope: 0.2 }).type, 'alpine_snow');
  const cCloud = classifySatellitePatch(extractSatellitePatchFeatures(whiteImg, 0.5, 0.5, 2), { elevM: 800, slope: 0.15 });
  assert.equal(cCloud.type, 'unknown');
  assert.ok(cCloud.conf < 0.3);

  // Deep shadow rejection
  const shadowImg = makePatchImage(7, () => [8, 9, 10]);
  const cShadow = classifySatellitePatch(extractSatellitePatchFeatures(shadowImg, 0.5, 0.5, 2), { elevM: 1500, slope: 0.4 });
  assert.equal(cShadow.type, 'unknown');
  assert.ok(cShadow.conf < 0.3);

  // Man-made: terracotta roofs, blue metal roofs, bright concrete roof slab, greenhouse, solar array, asphalt plaza.
  const terraImg = makePatchImage(9, (x) => (x % 2 === 0 ? [188, 96, 68] : [148, 72, 52]));
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(terraImg, 0.5, 0.5, 2), { elevM: 200, slope: 0.08 }).type, 'building_cluster');

  const blueRoofImg = makePatchImage(9, (x) => (x % 2 === 0 ? [84, 128, 178] : [112, 156, 206]));
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(blueRoofImg, 0.5, 0.5, 2), { elevM: 150, slope: 0.08, waterProx: 0 }).type, 'building_cluster');

  const concRoofImg = makePatchImage(9, (x) => (x < 4 ? [196, 198, 200] : [112, 114, 116]));
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(concRoofImg, 0.5, 0.5, 2), { elevM: 120, slope: 0.06, waterProx: 0 }).type, 'building_cluster');

  const ghImg = makePatchImage(9, (x) => (x % 2 === 0 ? [216, 222, 226] : [148, 156, 162]));
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(ghImg, 0.5, 0.5, 2), { elevM: 180, slope: 0.05, waterProx: 0 }).type, 'greenhouse_shed');

  const solarImg = makePatchImage(9, (x) => (x % 2 === 0 ? [28, 52, 98] : [58, 86, 134]));
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(solarImg, 0.5, 0.5, 2), { elevM: 120, slope: 0.06, waterProx: 0 }).type, 'solar_array');

  const asphaltImg = makePatchImage(7, () => [88, 90, 92]);
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(asphaltImg, 0.5, 0.5, 2), { elevM: 100, slope: 0.05, waterProx: 0 }).type, 'paved_road_plaza');

  const waterImg = makePatchImage(7, () => [22, 46, 88]);
  assert.equal(classifySatellitePatch(extractSatellitePatchFeatures(waterImg, 0.5, 0.5, 2), { elevM: 50, slope: 0.02, waterProx: 0.9 }).type, 'water');

  assert.equal(satTypeToSubBiome('broadleaf_forest'), 'forest');
  assert.equal(satTypeToSubBiome('bedrock_cliff'), 'rock');
  assert.equal(satTypeToSubBiome('building_cluster'), 'urban');
}

// 4) Full-grid analyzeSatelliteTerrain + buildSatelliteProceduralTerrainObjects (no OSM).
{
  const N = 25;
  const SW = 48;
  const bbox = { minLat: 24.10, maxLat: 24.12, minLng: 121.10, maxLng: 121.12 };
  const field = Array.from({ length: N }, (_, i) =>
    Array.from({ length: N }, (_, j) => (j >= 16 ? 1200 + j * 14 : 600 + i * 2))
  );
  const g = computeHydroGeomorphFields(field, bbox, N);

  // West: broadleaf forest; center-south: discrete terracotta roof cluster; east: steep bedrock cliff.
  const satImageData = makePatchImage(SW, (x, y) => {
    const u = x / (SW - 1);
    const v = 1 - y / (SW - 1);
    if (u >= 0.36 && u <= 0.48 && v >= 0.25 && v <= 0.40) {
      return (x % 2 === 0) ? [190, 92, 62] : [144, 68, 48];
    }
    if (u >= 0.68) {
      return [142, 138, 130];
    }
    const noise = ((x * 7 + y * 11) % 4) * 6;
    return [34 + noise, 82 + noise, 32 + noise];
  });

  const rec = analyzeSatelliteTerrain({
    satImageData,
    field,
    bbox,
    N,
    slopes: g.slopes,
    curvs: g.curvs,
    flowAccum: g.flowAccum,
    twi: g.twi,
    talus: g.talus,
  });
  assert.ok(rec.counts.vegetation > 0, 'expected vegetation cells');
  assert.ok(rec.counts.geology > 0, 'expected geology cells');
  assert.ok(rec.counts.manmade > 0, 'expected man-made cells');
  assert.ok(rec.manmadeClusters.length >= 1, 'expected discrete man-made cluster');
  assert.equal(rec.manmadeClusters[0].type, 'building_cluster');

  // Oversized blanket blob should be demoted as cloud false positive.
  const bigTerra = makePatchImage(32, (x) => (x % 2 === 0 ? [188, 92, 62] : [148, 70, 50]));
  const flatField = Array.from({ length: 17 }, () => new Float32Array(17).fill(500));
  const flatG = computeHydroGeomorphFields(flatField, bbox, 17);
  const bigRec = analyzeSatelliteTerrain({ satImageData: bigTerra, field: flatField, bbox, N: 17, slopes: flatG.slopes });
  assert.equal(bigRec.manmadeClusters.length, 0, 'giant blanket blob must be rejected');

  // Procedural 3D object generation from satellite recognition alone (data: null).
  const grp = new THREE.Group();
  const kit = createClashStyleKit();
  const worldFn = (la, lo, lift = 0) => new THREE.Vector3((lo - bbox.minLng) * 10000, lift, -(la - bbox.minLat) * 10000);
  const stats = buildSatelliteProceduralTerrainObjects({
    satRecognition: rec,
    data: null,
    bbox,
    fieldSize: N,
    slopeField: g.slopes,
    aspectField: g.aspects,
    ms: 1,
    worldFn,
    isOverHoleFn: () => false,
    sampleElevFn: () => 800,
    targetGroup: grp,
    styleKit: kit,
  });
  assert.equal(stats.source, 'satellite');
  assert.ok(stats.vegetationCount > 0, 'expected procedural vegetation instances');
  assert.ok(stats.geologyCount > 0, 'expected procedural geology instances');
  assert.ok(stats.manmadeCount > 0, 'expected procedural man-made instances');
  assert.ok(grp.children.length > 0);

  // Exclude procedural buildings overlapping osmBuildingMask.
  const fullOsmMask = new Uint8Array(N * N).fill(1);
  const grpMasked = new THREE.Group();
  const maskedStats = buildSatelliteProceduralTerrainObjects({
    satRecognition: rec,
    data: null,
    bbox,
    fieldSize: N,
    osmBuildingMask: fullOsmMask,
    ms: 1,
    worldFn,
    isOverHoleFn: () => false,
    sampleElevFn: () => 800,
    targetGroup: grpMasked,
    styleKit: kit,
  });
  assert.equal(maskedStats.totalCount, 0, 'osmBuildingMask must exclude overlapping procedural objects');

  // Offline OSM fallback generates mapped land-cover only (zero fake cars/boats/tombstones).
  const grpOsm = new THREE.Group();
  const osmStats = buildSatelliteProceduralTerrainObjects({
    satRecognition: null,
    data: {
      areas: [
        { cls: 'forest', rings: [[[24.102, 121.102], [24.108, 121.102], [24.108, 121.108], [24.102, 121.108]]] },
        { cls: 'rock', rings: [[[24.110, 121.110], [24.115, 121.110], [24.115, 121.115], [24.110, 121.115]]] },
      ],
    },
    bbox,
    fieldSize: N,
    ms: 1,
    worldFn,
    isOverHoleFn: () => false,
    sampleElevFn: () => 800,
    pointInRingFn: TerrainViewer.prototype._pointInRing,
    targetGroup: grpOsm,
    styleKit: kit,
  });
  assert.equal(osmStats.source, 'osm_fallback');
  assert.ok(osmStats.vegetationCount > 0);
  assert.ok(osmStats.geologyCount > 0);
  assert.equal(osmStats.manmadeCount, 0);
  kit.dispose();
}

// 5) Relief sculpting protects flatMask, levels water basins & synthesizeSurfaceBuffers integrates satRecognition.
{
  const N = 17;
  const TEX = 64;
  const bbox = { minLat: 24.0, maxLat: 24.04, minLng: 121.0, maxLng: 121.04 };
  const field = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => 1200 + Math.sin(i * 0.4) * 80 + j * 12));
  const g = computeHydroGeomorphFields(field, bbox, N);
  const outField = field.map((r) => r.slice());
  const flatMask = Array.from({ length: N }, () => new Float32Array(N));
  const waterBasinElev = Array.from({ length: N }, () => new Float32Array(N).fill(NaN));
  flatMask[8][8] = 1.0;
  waterBasinElev[5][5] = 1240;
  const res = sculptTerrainReliefData({ baseField: field, outField, N, minV: 1100, maxV: 1500, flatMask, waterBasinElev });
  assert.ok(Number.isFinite(res.minV) && Number.isFinite(res.maxV));
  assert.ok(Math.abs(outField[5][5] - 1240) < Math.abs(field[5][5] - 1240));

  const sub = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (j < 6 ? 'forest' : (j < 10 ? 'rock' : (j < 13 ? 'farm' : 'orchard')))));
  const fam = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (j >= 6 && j < 10 ? 'soil' : 'green')));
  const waterProx = Array.from({ length: N }, (_, i) => {
    const row = new Float32Array(N);
    if (i < 3) row.fill(0.95);
    return row;
  });
  const satImageData = makePatchImage(16, (x, y) => (x < 4 && y < 4 ? [248, 248, 248] : [60 + x * 4, 110 + y * 3, 55]));
  const satStats = computeSatelliteStats(satImageData);
  assert.ok(satStats && satStats.lp.length === 400 && satStats.texVar.length === 400);

  const satRecognition = analyzeSatelliteTerrain({ satImageData, field, bbox, N, slopes: g.slopes, curvs: g.curvs, flowAccum: g.flowAccum, twi: g.twi, talus: g.talus, waterProx });
  const { albedoData, normalData, roughData } = synthesizeSurfaceBuffers({
    TEX, N, field, minElev: 1100,
    slopes: g.slopes, curvs: g.curvs, aspects: g.aspects, aos: g.aos,
    flowAccum: g.flowAccum, twi: g.twi, talus: g.talus,
    fam, sub, waterProx, satImageData, satStats, satRecognition, satMode: false,
    colorForFn: (f, e, s, o) => TerrainViewer._terrainColorFor(f, e, s, o),
  });
  assert.equal(albedoData.length, TEX * TEX * 4);
  assert.equal(normalData.length, TEX * TEX * 4);
  assert.equal(roughData.length, TEX * TEX * 4);
  for (let k = 0; k < TEX * TEX; k += 17) {
    const o = k * 4;
    assert.ok(normalData[o + 2] > 128);
    const len = Math.hypot((normalData[o] - 128) / 127, (normalData[o + 1] - 128) / 127, (normalData[o + 2] - 128) / 127);
    assert.ok(len > 0.85 && len < 1.15);
  }
  assert.ok(roughData[((TEX - 2) * TEX + 8) * 4] < roughData[(20 * TEX + 4) * 4]);
}

// 6) OSM classifiers prune irrelevant micro-POIs & keep named topo labels + mapped features.
{
  const rejectedPoints = [
    { highway: 'traffic_signals' },
    { amenity: 'fire_station', name: '消防隊' },
    { amenity: 'police', name: '派出所' },
    { amenity: 'toilets' },
    { shop: 'convenience' },
    { amenity: 'bench' },
    { amenity: 'parking' },
    { amenity: 'recycling' },
    { man_made: 'crane' },
    { historic: 'tomb' },
    { natural: 'peak' }, // unnamed peak omitted
    { natural: 'tree' },
    { power: 'tower' },
  ];
  for (const tags of rejectedPoints) {
    assert.equal(TerrainViewer._classifyPoint(tags), null, `expected rejected point ${JSON.stringify(tags)}`);
  }
  assert.equal(TerrainViewer._classifyPoint({ natural: 'peak', name: '玉山主峰' })?.cls, 'peak');
  assert.equal(TerrainViewer._classifyPoint({ natural: 'saddle', name: '八通關' })?.cls, 'saddle');
  assert.equal(TerrainViewer._classifyPoint({ waterway: 'waterfall', name: '十分瀑布' })?.cls, 'waterfall');

  assert.equal(TerrainViewer._classifyFeature({ highway: 'steps' })?.cls, 'steps');
  assert.equal(TerrainViewer._classifyFeature({ highway: 'footway', surface: 'wood' })?.cls, 'boardwalk');
  assert.equal(TerrainViewer._classifyFeature({ waterway: 'rapids' })?.cls, 'rapids');
  assert.equal(TerrainViewer._classifyFeature({ barrier: 'fence' }), null);
  assert.equal(TerrainViewer._classifyFeature({ barrier: 'hedge' }), null);
  assert.equal(TerrainViewer._classifyFeature({ natural: 'tree_row' }), null);
  assert.equal(TerrainViewer._classifyFeature({ man_made: 'pipeline' }), null);
  assert.equal(TerrainViewer._classifyFeature({ aerialway: 'gondola' }), null);
  assert.equal(TerrainViewer._classifyFeature({ power: 'line' }), null);
  assert.equal(TerrainViewer._classifyFeature({ power: 'plant', 'plant:source': 'solar' })?.cls, 'solar_farm');
}

// 7) Procedural geometry builders produce valid position/normal/uv/color buffers.
{
  const merged = mergeStylizedParts([
    { geo: new THREE.BoxGeometry(1, 2, 1), pos: [0, 1, 0], color: 0xffffff, aoBottom: 0.5, aoTop: 1.0 },
    { geo: new THREE.BoxGeometry(2, 1, 2), pos: [0, 2.5, 0], color: 0xffffff, aoBottom: 0.5, aoTop: 1.0 },
  ]);
  assert.ok(merged.getAttribute('position').count > 0);
  merged.dispose();

  const geos = [
    createStylizedBroadleafCrownGeo(1),
    createStylizedConiferCrownGeo(1),
    createStylizedFlaredTrunkGeo(1),
    createStylizedOrchardBushGeo(1),
    createStylizedBoulderClusterGeo(1),
    createStylizedSolarPanelGeo(1),
    createStylizedReedClusterGeo(1),
    createProceduralScrubClusterGeo(1),
    createProceduralRockOutcropGeo(1),
    createProceduralRiverCobbleGeo(1),
    createProceduralBuildingBodyGeo(),
    createProceduralBuildingRoofGeo(),
    createProceduralGreenhouseGeo(),
  ];
  for (const g of geos) {
    assert.ok(g.getAttribute('position').count > 0);
    assert.equal(g.getAttribute('normal').count, g.getAttribute('position').count);
    assert.equal(g.getAttribute('color').count, g.getAttribute('position').count);
    assert.equal(g.getAttribute('uv').count, g.getAttribute('position').count);
    g.dispose();
  }
}

console.log('terrain-surface-osm check ok');
