import assert from 'node:assert/strict';
import {
  computeHydroGeomorphFields,
  computeSatelliteStats,
  classifySatellitePixel,
  sculptTerrainReliefData,
  synthesizeSurfaceBuffers,
} from '../src/modules/terrainSurface.js';
import { TerrainViewer } from '../src/modules/terrainViewer.js';
import * as THREE from 'three';
import {
  mergeStylizedParts,
  createClashStyleKit,
  polishClashLandmark,
  createStylizedBroadleafCrownGeo,
  createStylizedConiferCrownGeo,
  createStylizedFlaredTrunkGeo,
  createStylizedOrchardBushGeo,
  createStylizedBoulderClusterGeo,
  createStylizedCarGeo,
  createStylizedBoatGeo,
  createStylizedSolarPanelGeo,
  createStylizedReedClusterGeo,
  createStylizedTombstoneGeo,
} from '../src/modules/terrainStyleKit.js';

// 1) Hydrological geomorphology on a synthetic V-valley + cliff bench DEM.
{
  const N = 25;
  const bbox = { minLat: 24.0, maxLat: 24.05, minLng: 121.0, maxLng: 121.05 };
  const field = [];
  for (let i = 0; i < N; i++) {
    const row = new Float32Array(N);
    for (let j = 0; j < N; j++) {
      // Smooth cosine ridges at j=2 & j=22 draining into central valley (j=12), sloping down toward i=0.
      const ridge = 400 * (1 - Math.cos(((j - 12) / 10) * Math.PI));
      row[j] = 1000 + i * 25 + ridge;
    }
    field.push(row);
  }
  const g = computeHydroGeomorphFields(field, bbox, N);
  assert.ok(g.flowAccum[2][12] > g.flowAccum[2][2], 'valley bottom must accumulate more drainage than ridge');
  assert.ok(g.twi[2][12] > g.twi[2][2], 'valley bottom must have higher TWI than ridge');
  assert.ok(g.aos[12][12] < g.aos[12][2], 'valley AO should be < ridge AO');

  // Verify holes don't produce NaNs.
  field[10][10] = null;
  const gHole = computeHydroGeomorphFields(field, bbox, N);
  assert.ok(Number.isFinite(gHole.flowAccum[10][10]));
  assert.ok(Number.isFinite(gHole.twi[10][10]));
  assert.ok(Number.isFinite(gHole.talus[10][10]));

  // Verify colluvial talus apron activates at a sharp steep-to-flat slope break.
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

// 2) Satellite spectral classifier with cloud & shadow confidence rejection.
{
  const cloud = classifySatellitePixel(0.95, 0.95, 0.95, 900, 0.15, 0);
  assert.ok(cloud.conf < 0.25, `lowland cloud should have low confidence, got ${cloud.conf}`);
  assert.notEqual(cloud.inferredSub, 'snow', 'lowland cloud must not be classified as snow');

  const snow = classifySatellitePixel(0.94, 0.95, 0.97, 3200, 0.2, 0);
  assert.equal(snow.inferredSub, 'snow');

  const water = classifySatellitePixel(0.08, 0.16, 0.32, 120, 0.05, 0.9);
  assert.equal(water.inferredSub, 'water');

  const shadow = classifySatellitePixel(0.03, 0.03, 0.03, 1800, 0.4, 0);
  assert.ok(shadow.conf < 0.35, `deep shadow should have low confidence, got ${shadow.conf}`);

  const rock = classifySatellitePixel(0.62, 0.56, 0.50, 2200, 0.65, 0);
  assert.equal(rock.inferredSub, 'rock');

  const forest = classifySatellitePixel(0.14, 0.30, 0.14, 1500, 0.3, 0);
  assert.equal(forest.inferredSub, 'forest');

  const grass = classifySatellitePixel(0.38, 0.58, 0.30, 1200, 0.1, 0);
  assert.equal(grass.inferredSub, 'grass');

  const sand = classifySatellitePixel(0.68, 0.62, 0.52, 80, 0.06, 0.4);
  assert.equal(sand.inferredSub, 'sand');

  const urban = classifySatellitePixel(0.50, 0.50, 0.52, 60, 0.05, 0);
  assert.equal(urban.inferredSub, 'urban');
}

// 3) Relief sculpting protects flatMask & levels water basins.
{
  const N = 17;
  const baseField = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => 1000 + i * 10 + j * 4));
  const outField = baseField.map((r) => r.slice());
  const flatMask = Array.from({ length: N }, () => new Float32Array(N));
  const waterBasinElev = Array.from({ length: N }, () => new Float32Array(N).fill(NaN));
  flatMask[8][8] = 1.0;
  waterBasinElev[5][5] = 1040;
  const res = sculptTerrainReliefData({ baseField, outField, N, minV: 1000, maxV: 1224, flatMask, waterBasinElev });
  assert.ok(Number.isFinite(res.minV) && Number.isFinite(res.maxV));
  assert.ok(Math.abs(outField[5][5] - 1040) < Math.abs(baseField[5][5] - 1040), 'lake cell should move toward basin level');
}

// 4) synthesizeSurfaceBuffers produces valid albedo, tangent-space normal, and calibrated roughness.
{
  const N = 17;
  const TEX = 64;
  const bbox = { minLat: 24.0, maxLat: 24.04, minLng: 121.0, maxLng: 121.04 };
  const field = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => 1200 + Math.sin(i * 0.4) * 80 + j * 12));
  const g = computeHydroGeomorphFields(field, bbox, N);
  const sub = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (j < 6 ? 'forest' : (j < 10 ? 'rock' : (j < 13 ? 'farm' : 'orchard')))));
  const fam = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (j >= 6 && j < 10 ? 'soil' : 'green')));
  const waterProx = Array.from({ length: N }, (_, i) => {
    const row = new Float32Array(N);
    if (i < 3) row.fill(0.95);
    return row;
  });

  // Synthetic 16×16 satellite image with a cloud patch.
  const SW = 16;
  const satData = new Uint8ClampedArray(SW * SW * 4);
  for (let y = 0; y < SW; y++) {
    for (let x = 0; x < SW; x++) {
      const idx = (y * SW + x) * 4;
      const isCloud = x < 4 && y < 4;
      satData[idx] = isCloud ? 248 : 60 + x * 4;
      satData[idx + 1] = isCloud ? 248 : 110 + y * 3;
      satData[idx + 2] = isCloud ? 248 : 55;
      satData[idx + 3] = 255;
    }
  }
  const satImageData = { width: SW, height: SW, data: satData };
  const satStats = computeSatelliteStats(satImageData);
  assert.ok(satStats && satStats.lp.length === 400 && satStats.texVar.length === 400);

  const { albedoData, normalData, roughData } = synthesizeSurfaceBuffers({
    TEX,
    N,
    field,
    minElev: 1100,
    slopes: g.slopes,
    curvs: g.curvs,
    aspects: g.aspects,
    aos: g.aos,
    flowAccum: g.flowAccum,
    twi: g.twi,
    talus: g.talus,
    fam,
    sub,
    waterProx,
    satImageData,
    satStats,
    satMode: false,
    colorForFn: (f, e, s, o) => TerrainViewer._terrainColorFor(f, e, s, o),
  });

  assert.equal(albedoData.length, TEX * TEX * 4);
  assert.equal(normalData.length, TEX * TEX * 4);
  assert.equal(roughData.length, TEX * TEX * 4);

  // Tangent-space normals must point upward (B > 128) and be unit-length.
  for (let k = 0; k < TEX * TEX; k += 17) {
    const o = k * 4;
    const nx = (normalData[o] - 128) / 127;
    const ny = (normalData[o + 1] - 128) / 127;
    const nz = (normalData[o + 2] - 128) / 127;
    assert.ok(normalData[o + 2] > 128, `normal Z must point up at texel ${k}, got ${normalData[o + 2]}`);
    const len = Math.hypot(nx, ny, nz);
    assert.ok(len > 0.85 && len < 1.15, `normal should be unit length, got ${len}`);
  }

  // Water roughness (bottom rows py ~ TEX-2 -> i=0) must be lower than forest roughness (top rows, west).
  const waterRough = roughData[((TEX - 2) * TEX + 8) * 4];
  const forestRough = roughData[(20 * TEX + 4) * 4];
  assert.ok(waterRough < forestRough, `water rough (${waterRough}) must be < forest rough (${forestRough})`);
}

// 5) OSM classifiers cover all 20 new point landmarks, linear/area features, and building archetypes.
{
  const pointCases = [
    [{ man_made: 'stupa' }, 'pagoda'],
    [{ man_made: 'paifang' }, 'paifang'],
    [{ amenity: 'fountain' }, 'fountain'],
    [{ man_made: 'cairn' }, 'cairn'],
    [{ emergency: 'phone' }, 'emergency_sos'],
    [{ amenity: 'fire_station' }, 'fire_station'],
    [{ amenity: 'police' }, 'police'],
    [{ amenity: 'post_office' }, 'post_office'],
    [{ amenity: 'ferry_terminal' }, 'ferry_terminal'],
    [{ amenity: 'bicycle_rental' }, 'bicycle_station'],
    [{ man_made: 'observatory' }, 'observatory'],
    [{ power: 'substation' }, 'substation'],
    [{ man_made: 'watermill' }, 'watermill'],
    [{ leisure: 'bird_hide' }, 'bird_hide'],
    [{ tourism: 'museum' }, 'cultural_hall'],
    [{ highway: 'traffic_signals' }, 'traffic_signals'],
    [{ railway: 'level_crossing' }, 'level_crossing'],
    [{ man_made: 'crane' }, 'crane'],
    [{ historic: 'tomb' }, 'tomb'],
    [{ amenity: 'recycling' }, 'recycling'],
  ];
  for (const [tags, expected] of pointCases) {
    assert.equal(TerrainViewer._classifyPoint(tags)?.cls, expected, `point ${JSON.stringify(tags)}`);
  }

  assert.equal(TerrainViewer._classifyFeature({ highway: 'steps' })?.cls, 'steps');
  assert.equal(TerrainViewer._classifyFeature({ highway: 'footway', surface: 'wood' })?.cls, 'boardwalk');
  assert.equal(TerrainViewer._classifyFeature({ waterway: 'rapids' })?.cls, 'rapids');
  assert.equal(TerrainViewer._classifyFeature({ natural: 'earth_bank' })?.cls, 'embankment');
  assert.equal(TerrainViewer._classifyFeature({ landuse: 'cemetery' })?.cls, 'cemetery');
  assert.equal(TerrainViewer._classifyFeature({ amenity: 'parking' })?.cls, 'parking_lot');
  assert.equal(TerrainViewer._classifyFeature({ power: 'plant', 'plant:source': 'solar' })?.cls, 'solar_farm');
  assert.equal(TerrainViewer._classifyFeature({ leisure: 'marina' })?.cls, 'marina');

  assert.equal(TerrainViewer._buildingArch({ building: 'pagoda' }), 'pagoda');
  assert.equal(TerrainViewer._buildingArch({ building: 'barn' }), 'barn');
  assert.equal(TerrainViewer._buildingArch({ building: 'commercial' }), 'commercial');
  assert.equal(TerrainViewer._buildingArch({ building: 'stadium' }), 'stadium');
  assert.equal(TerrainViewer._buildingArch({ building: 'school' }), 'school');

  assert.equal(TerrainViewer._landCoverFamily('cemetery')?.sub, 'cemetery');
  assert.equal(TerrainViewer._landCoverFamily('parking_lot')?.family, 'urban');
  assert.equal(TerrainViewer._landCoverFamily('solar_farm')?.family, 'urban');
}

// 6) Clash Royale style kit: geometry merging AO, sculpted instanced geos, grounding skirt & shadow.
{
  const merged = mergeStylizedParts([
    { geo: new THREE.BoxGeometry(1, 2, 1), pos: [0, 1, 0], color: 0xffffff, aoBottom: 0.5, aoTop: 1.0 },
    { geo: new THREE.BoxGeometry(2, 1, 2), pos: [0, 2.5, 0], color: 0xffffff, aoBottom: 0.5, aoTop: 1.0 },
  ]);
  const pos = merged.getAttribute('position');
  const norm = merged.getAttribute('normal');
  const uv = merged.getAttribute('uv');
  const col = merged.getAttribute('color');
  assert.ok(pos && norm && uv && col && pos.count > 0);
  let lowSum = 0, lowN = 0, highSum = 0, highN = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const l = col.getX(i) + col.getY(i) + col.getZ(i);
    if (y < 0.2) { lowSum += l; lowN++; }
    if (y > 2.8) { highSum += l; highN++; }
  }
  assert.ok(lowN > 0 && highN > 0 && (highSum / highN) > (lowSum / lowN), 'baked AO must brighten crown over base');
  merged.dispose();

  const geos = [
    createStylizedBroadleafCrownGeo(1),
    createStylizedConiferCrownGeo(1),
    createStylizedFlaredTrunkGeo(1),
    createStylizedOrchardBushGeo(1),
    createStylizedBoulderClusterGeo(1),
    createStylizedCarGeo(1),
    createStylizedBoatGeo(1),
    createStylizedSolarPanelGeo(1),
    createStylizedReedClusterGeo(1),
    createStylizedTombstoneGeo(1),
  ];
  for (const g of geos) {
    assert.ok(g.getAttribute('position').count > 0);
    assert.ok(g.getAttribute('normal').count === g.getAttribute('position').count);
    assert.ok(g.getAttribute('color').count === g.getAttribute('position').count);
    assert.ok(g.getAttribute('uv').count === g.getAttribute('position').count);
    g.dispose();
  }

  const kit = createClashStyleKit();
  assert.ok(kit.mats.stone.userData.sharedStyle === true);
  assert.ok(kit.contactShadowMat.userData.sharedStyle === true);

  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), new THREE.MeshStandardMaterial({ color: 0xffffff })));
  polishClashLandmark(grp, 'castle', 1, kit);
  const skirt = grp.children.find((c) => c.userData?.dioramaSkirt);
  const shadow = grp.children.find((c) => c.userData?.contactShadow);
  assert.ok(skirt, 'expected anti-float diorama skirt');
  assert.ok(shadow, 'expected soft radial contact shadow disc');
  assert.equal(shadow.raycast(), undefined, 'contact shadow must not intercept raycasts');
  kit.dispose();
}

console.log('terrain-surface-osm check ok');
