/**
 * Extended procedural OSM 3D models, building facade textures, linear trail/power
 * structures, and GPU-instanced biome/area scatter — upgraded to the Clash Royale
 * miniature diorama art standard via `terrainStyleKit.js`.
 */
import * as THREE from 'three';
import {
  CLASH_PALETTE,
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
} from './terrainStyleKit.js';

export const EXTENDED_LANDMARK_META = {
  pagoda:          { fallbackName: '寶塔',       category: '寶塔 / 佛塔',       icon: '🏯', priority: 2, labelColor: 0xfca5a5 },
  paifang:         { fallbackName: '牌樓',       category: '牌樓 / 山門',       icon: '⛩️', priority: 3, labelColor: 0xfca5a5 },
  fountain:        { fallbackName: '噴泉',       category: '噴泉 / 湧池',       icon: '⛲', priority: 4, labelColor: 0x9fd8ff },
  cairn:           { fallbackName: '疊石路標',   category: '疊石 / 瑪尼堆',     icon: '🪨', priority: 4, labelColor: 0xd9d2c7 },
  fire_station:    { fallbackName: '消防隊',     category: '消防站',           icon: '🚒', priority: 3, labelColor: 0xfca5a5 },
  police:          { fallbackName: '派出所',     category: '警政 / 派出所',     icon: '🚓', priority: 3, labelColor: 0x93c5fd },
  post_office:     { fallbackName: '郵局',       category: '郵政 / 郵筒',       icon: '📮', priority: 5, labelColor: 0xa7f3d0 },
  ferry_terminal:  { fallbackName: '渡輪碼頭',   category: '渡輪 / 船運',       icon: '⛴️', priority: 3, labelColor: 0x9fd8ff },
  bicycle_station: { fallbackName: '單車站',     category: '自行車租借 / 維修', icon: '🚲', priority: 5, labelColor: 0xfde68a },
  emergency_sos:   { fallbackName: '緊急救援樁', category: '緊急救援電話',     icon: '🆘', priority: 2, labelColor: 0xfca5a5 },
  observatory:     { fallbackName: '天文台',     category: '天文台 / 雷達',     icon: '🔭', priority: 3, labelColor: 0xe2e8f0 },
  substation:      { fallbackName: '變電所',     category: '電力變電站',       icon: '⚡', priority: 5, labelColor: 0xfde68a },
  watermill:       { fallbackName: '水車磨坊',   category: '水車 / 古井',       icon: '⚙️', priority: 4, labelColor: 0xd6c7b2 },
  bird_hide:       { fallbackName: '賞鳥亭',     category: '賞鳥 / 生態觀察屋', icon: '🦆', priority: 4, labelColor: 0xa7f3d0 },
  cultural_hall:   { fallbackName: '文化館',     category: '圖書館 / 博物館',   icon: '🏛️', priority: 4, labelColor: 0xfde68a },
  traffic_signals: { fallbackName: '紅綠燈',     category: '交通號誌',         icon: '🚦', priority: 6, labelColor: 0xfdba74 },
  level_crossing:  { fallbackName: '平交道',     category: '鐵路平交道',       icon: '🚧', priority: 4, labelColor: 0xfde68a },
  crane:           { fallbackName: '塔式吊車',   category: '工程吊車',         icon: '🏗️', priority: 5, labelColor: 0xfde68a },
  tomb:            { fallbackName: '墓園古蹟',   category: '墓碑 / 紀念墓',     icon: '🪦', priority: 5, labelColor: 0xd9d2c7 },
  recycling:       { fallbackName: '資源回收站', category: '垃圾 / 回收站',     icon: '♻️', priority: 6, labelColor: 0xa7f3d0 },
};

function detHash(a, b, c = 0) {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

/**
 * Build a chunky, hand-painted Clash Royale–style diorama 3D model for any of
 * the 20 extended OSM point-landmark classes. Returns null for classes handled
 * elsewhere.
 */
export function buildExtendedPointModel(cls, ms, realH = NaN, lat = 0, lon = 0, styleKit = null, animProps = null) {
  if (!Object.prototype.hasOwnProperty.call(EXTENDED_LANDMARK_META, cls)) return null;

  const M = styleKit?.mats || {};
  const stoneMat = M.stone || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.stoneCastle, roughness: 0.86 });
  const stoneDark = M.stoneDark || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.stoneDark, roughness: 0.9 });
  const woodMat = M.wood || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodCedar, roughness: 0.8 });
  const woodDark = M.woodDark || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodDark, roughness: 0.85 });
  const stuccoMat = M.stucco || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.stuccoCream, roughness: 0.78 });
  const roofTerra = M.roofTerracotta || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.roofTerracotta, roughness: 0.7 });
  const roofBlue = M.roofBlue || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.roofBlue, roughness: 0.65 });
  const roofGold = M.roofGold || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.roofGold, roughness: 0.44, metalness: 0.34 });
  const roofSlate = M.roofSlate || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.roofSlate, roughness: 0.7 });
  const goldMat = M.gold || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.goldBurnished, roughness: 0.3, metalness: 0.62 });
  const brassMat = M.brass || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.brassAntique, roughness: 0.36, metalness: 0.56 });
  const ironMat = M.iron || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.ironDark, roughness: 0.42, metalness: 0.52 });
  const crimsonMat = M.crimson || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.royalCrimson, roughness: 0.52 });
  const cobaltMat = M.cobalt || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.royalCobalt, roughness: 0.48 });
  const waterMat = M.water || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.waterTurquoise, roughness: 0.16, transparent: true, opacity: 0.86 });
  const glowWarm = M.glowWarm || new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffa822, emissiveIntensity: 0.9 });
  const glowCyan = M.glowCyan || new THREE.MeshStandardMaterial({ color: 0xc2f0ff, emissive: 0x38bdf8, emissiveIntensity: 0.65 });

  const g = new THREE.Group();
  const add = (mesh, x = 0, y = 0, z = 0) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const hScale = Number.isFinite(realH) && realH > 2 ? Math.min(1.6, Math.max(0.85, realH / 12)) : 1;

  if (cls === 'pagoda') {
    add(new THREE.Mesh(new THREE.CylinderGeometry(4.0 * ms, 4.6 * ms, 1.45 * ms, 8), stoneDark), 0, 0.72 * ms, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(3.4 * ms, 3.8 * ms, 0.5 * ms, 8), goldMat), 0, 1.55 * ms, 0);
    let y = 1.75 * ms;
    const tiers = [
      { r: 2.95 * ms, h: 3.1 * ms, rr: 4.8 * ms },
      { r: 2.28 * ms, h: 2.65 * ms, rr: 3.85 * ms },
      { r: 1.62 * ms, h: 2.25 * ms, rr: 2.98 * ms },
    ];
    for (const t of tiers) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r * 1.07, t.h * hScale, 8), crimsonMat), 0, y + (t.h * hScale) / 2, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(t.r * 1.08, t.r * 1.08, 0.28 * ms, 8), goldMat), 0, y + 0.14 * ms, 0);
      y += t.h * hScale;
      add(new THREE.Mesh(new THREE.ConeGeometry(t.rr, 1.75 * ms, 8), roofGold), 0, y + 0.62 * ms, 0);
      // Four golden upturned eave finials.
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        add(new THREE.Mesh(new THREE.SphereGeometry(0.24 * ms, 6, 5), goldMat), Math.cos(a) * t.rr * 0.88, y + 0.08 * ms, Math.sin(a) * t.rr * 0.88);
      }
      y += 1.08 * ms;
    }
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ms, 0.3 * ms, 3.0 * ms, 6), goldMat), 0, y + 1.55 * ms, 0);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.48 * ms, 10, 8), goldMat), 0, y + 3.1 * ms, 0);
    return g;
  }

  if (cls === 'paifang') {
    const xs = [-4.3, -1.85, 1.85, 4.3];
    for (const x of xs) {
      const tall = Math.abs(x) < 2.5 ? 7.8 * ms : 5.8 * ms;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.68 * ms, 0.84 * ms, 1.25 * ms, 8), stoneMat), x * ms, 0.62 * ms, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.36 * ms, 0.44 * ms, tall, 8), crimsonMat), x * ms, 1.2 * ms + tall / 2, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.48 * ms, 0.48 * ms, 0.34 * ms, 8), goldMat), x * ms, 1.35 * ms, 0);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(9.8 * ms, 0.72 * ms, 0.85 * ms), crimsonMat), 0, 6.25 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(4.8 * ms, 0.88 * ms, 0.92 * ms), crimsonMat), 0, 8.3 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.8 * ms, 1.25 * ms, 0.48 * ms), ironMat), 0, 7.28 * ms, 0.36 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.4 * ms, 0.85 * ms, 0.54 * ms), goldMat), 0, 7.28 * ms, 0.38 * ms);
    // Hanging glowing red lanterns.
    for (const lx of [-2.95, 2.95]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.06 * ms, 0.06 * ms, 0.8 * ms, 5), ironMat), lx * ms, 5.65 * ms, 0.45 * ms);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.42 * ms, 8, 6), glowWarm), lx * ms, 5.15 * ms, 0.45 * ms);
    }
    const topRoof = add(new THREE.Mesh(new THREE.ConeGeometry(3.55 * ms, 1.65 * ms, 4), roofGold), 0, 9.45 * ms, 0);
    topRoof.rotation.y = Math.PI / 4;
    topRoof.scale.set(1.55, 1, 0.62);
    for (const sx of [-1, 1]) {
      const sideRoof = add(new THREE.Mesh(new THREE.ConeGeometry(2.05 * ms, 1.25 * ms, 4), roofGold), sx * 3.15 * ms, 7.1 * ms, 0);
      sideRoof.rotation.y = Math.PI / 4;
      sideRoof.scale.set(1.36, 1, 0.6);
    }
    return g;
  }

  if (cls === 'fountain') {
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xe8fbff, emissive: 0x7dd3fc, emissiveIntensity: 0.35, transparent: true, opacity: 0.84, roughness: 0.14 });
    add(new THREE.Mesh(new THREE.CylinderGeometry(4.0 * ms, 4.35 * ms, 1.05 * ms, 12), stoneMat), 0, 0.52 * ms, 0);
    add(new THREE.Mesh(new THREE.TorusGeometry(3.65 * ms, 0.34 * ms, 8, 18), stoneDark), 0, 1.05 * ms, 0).rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.CylinderGeometry(3.4 * ms, 3.4 * ms, 0.32 * ms, 12), waterMat), 0, 0.96 * ms, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.68 * ms, 0.98 * ms, 2.35 * ms, 8), stoneMat), 0, 2.0 * ms, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(1.95 * ms, 0.8 * ms, 0.6 * ms, 10), stoneMat), 0, 3.05 * ms, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(1.62 * ms, 1.62 * ms, 0.2 * ms, 10), waterMat), 0, 3.3 * ms, 0);
    const jet = add(new THREE.Mesh(new THREE.ConeGeometry(0.55 * ms, 2.55 * ms, 8), foamMat), 0, 4.5 * ms, 0);
    if (animProps) animProps.push({ obj: jet, type: 'pulseScaleY', base: 1, amp: 0.16, speed: 4.2, phase: lat * 7 });
    return g;
  }

  if (cls === 'cairn') {
    const mossMat = new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.emeraldSun, roughness: 0.86 });
    let y = 0;
    const layers = [2.3, 1.82, 1.38, 0.98, 0.68];
    layers.forEach((r, idx) => {
      const h = (0.98 - idx * 0.08) * ms;
      const rock = add(new THREE.Mesh(new THREE.DodecahedronGeometry(r * ms, 0), idx % 2 ? stoneMat : stoneDark), (idx % 2 ? 0.12 : -0.1) * ms, y + h * 0.5, 0);
      rock.scale.set(1.08, h / (r * ms), 0.94);
      rock.rotation.y = idx * 1.3 + lat;
      y += h * 0.92;
    });
    add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 * ms, 1), mossMat), -1.4 * ms, 0.55 * ms, 0.85 * ms).scale.set(1.2, 0.5, 1.0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.98 * ms, 0.28 * ms, 1.05 * ms), crimsonMat), 0, 2.35 * ms, 0.56 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.98 * ms, 0.28 * ms, 1.05 * ms), stuccoMat), 0, 2.08 * ms, 0.56 * ms);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.12 * ms, 0.15 * ms, 3.2 * ms, 6), woodMat), 1.65 * ms, 1.6 * ms, 0.6 * ms);
    return g;
  }

  if (cls === 'fire_station') {
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff1f1f, emissiveIntensity: 1.0, roughness: 0.2 });
    add(new THREE.Mesh(new THREE.BoxGeometry(7.6 * ms, 0.7 * ms, 5.6 * ms), stoneDark), 0, 0.35 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(7.3 * ms, 4.3 * ms, 5.3 * ms), stuccoMat), 0, 2.8 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(7.9 * ms, 0.8 * ms, 5.9 * ms), crimsonMat), 0, 5.2 * ms, 0);
    for (const sx of [-1.75, 1.75]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(2.5 * ms, 2.9 * ms, 0.28 * ms), ironMat), sx * ms, 1.85 * ms, 2.68 * ms);
      add(new THREE.Mesh(new THREE.BoxGeometry(2.2 * ms, 0.38 * ms, 0.34 * ms), glowWarm), sx * ms, 2.85 * ms, 2.7 * ms);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(1.95 * ms, 6.4 * ms, 1.95 * ms), stuccoMat), -2.6 * ms, 3.6 * ms, -1.65 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.2 * ms, 0.55 * ms, 2.2 * ms), crimsonMat), -2.6 * ms, 6.95 * ms, -1.65 * ms);
    const beacon = add(new THREE.Mesh(new THREE.SphereGeometry(0.52 * ms, 10, 8), beaconMat), -2.6 * ms, 7.65 * ms, -1.65 * ms);
    if (animProps) animProps.push({ obj: beacon, type: 'pulseEmissive', base: 1.0, amp: 0.55, speed: 5.0, phase: 0 });
    return g;
  }

  if (cls === 'police') {
    const redLamp = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xef4444, emissiveIntensity: 0.95 });
    const blueLamp = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x2563eb, emissiveIntensity: 0.95 });
    add(new THREE.Mesh(new THREE.BoxGeometry(7.0 * ms, 0.65 * ms, 5.2 * ms), stoneDark), 0, 0.32 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(6.7 * ms, 4.1 * ms, 4.9 * ms), stuccoMat), 0, 2.65 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(7.3 * ms, 0.85 * ms, 5.5 * ms), cobaltMat), 0, 4.95 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.8 * ms, 1.2 * ms, 0.24 * ms), glowCyan), 0, 2.75 * ms, 2.48 * ms);
    const rl = add(new THREE.Mesh(new THREE.BoxGeometry(1.0 * ms, 0.6 * ms, 0.62 * ms), redLamp), -0.58 * ms, 5.65 * ms, 1.6 * ms);
    const bl = add(new THREE.Mesh(new THREE.BoxGeometry(1.0 * ms, 0.6 * ms, 0.62 * ms), blueLamp), 0.58 * ms, 5.65 * ms, 1.6 * ms);
    if (animProps) {
      animProps.push({ obj: rl, type: 'pulseEmissive', base: 0.9, amp: 0.65, speed: 6.0, phase: 0 });
      animProps.push({ obj: bl, type: 'pulseEmissive', base: 0.9, amp: 0.65, speed: 6.0, phase: Math.PI });
    }
    return g;
  }

  if (cls === 'post_office') {
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x1e8e46, roughness: 0.58 });
    add(new THREE.Mesh(new THREE.BoxGeometry(6.0 * ms, 0.55 * ms, 4.6 * ms), stoneDark), 0, 0.28 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(5.6 * ms, 3.7 * ms, 4.2 * ms), stuccoMat), 0, 2.35 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(6.2 * ms, 0.78 * ms, 4.8 * ms), greenMat), 0, 4.45 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.4 * ms, 1.3 * ms, 0.22 * ms), glowWarm), 0, 2.25 * ms, 2.12 * ms);
    // Iconic Taiwanese twin green + red chunky mailboxes out front.
    add(new THREE.Mesh(new THREE.BoxGeometry(0.86 * ms, 2.0 * ms, 0.72 * ms), greenMat), -1.15 * ms, 1.0 * ms, 2.8 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.86 * ms, 2.0 * ms, 0.72 * ms), crimsonMat), 0.1 * ms, 1.0 * ms, 2.8 * ms);
    return g;
  }

  if (cls === 'ferry_terminal') {
    add(new THREE.Mesh(new THREE.BoxGeometry(7.0 * ms, 0.72 * ms, 3.6 * ms), woodMat), 0, 0.95 * ms, -1.0 * ms);
    const roof = add(new THREE.Mesh(new THREE.ConeGeometry(3.6 * ms, 1.45 * ms, 4), roofBlue), -0.6 * ms, 4.2 * ms, -1.0 * ms);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.35, 1, 0.95);
    for (const sx of [-2.5, 1.3]) {
      for (const sz of [-2.25, 0.25]) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * ms, 0.26 * ms, 3.0 * ms, 6), woodDark), sx * ms, 2.15 * ms, sz * ms);
        add(new THREE.Mesh(new THREE.SphereGeometry(0.24 * ms, 6, 5), goldMat), sx * ms, 1.35 * ms, sz * ms);
      }
    }
    // Docked stylized miniature ferry boat beside pier.
    add(new THREE.Mesh(new THREE.BoxGeometry(5.0 * ms, 0.95 * ms, 2.05 * ms), stuccoMat), 0.6 * ms, 0.48 * ms, 2.15 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(5.1 * ms, 0.28 * ms, 2.12 * ms), cobaltMat), 0.6 * ms, 0.68 * ms, 2.15 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.7 * ms, 1.2 * ms, 1.48 * ms), stuccoMat), 0.2 * ms, 1.45 * ms, 2.15 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.2 * ms, 0.52 * ms, 1.54 * ms), glowWarm), 0.2 * ms, 1.55 * ms, 2.15 * ms);
    return g;
  }

  if (cls === 'bicycle_station') {
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.42 });
    add(new THREE.Mesh(new THREE.BoxGeometry(6.2 * ms, 0.34 * ms, 3.0 * ms), stoneMat), 0, 0.17 * ms, 0);
    for (const sx of [-2.6, 2.6]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ms, 0.17 * ms, 3.1 * ms, 6), ironMat), sx * ms, 1.65 * ms, -1.0 * ms);
    }
    const canopy = add(new THREE.Mesh(new THREE.BoxGeometry(6.5 * ms, 0.32 * ms, 3.2 * ms), roofGold), 0, 3.25 * ms, -0.05 * ms);
    canopy.rotation.x = 0.14;
    for (const bx of [-1.65, 0, 1.65]) {
      for (const wz of [-0.65, 0.65]) {
        const w = add(new THREE.Mesh(new THREE.TorusGeometry(0.55 * ms, 0.11 * ms, 6, 12), wheelMat), bx * ms, 0.78 * ms, wz * ms);
        w.rotation.y = Math.PI / 2;
      }
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16 * ms, 0.55 * ms, 1.25 * ms), frameMat), bx * ms, 1.12 * ms, 0);
    }
    return g;
  }

  if (cls === 'emergency_sos') {
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, emissiveIntensity: 0.28, roughness: 0.42 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2222, emissiveIntensity: 1.0, roughness: 0.18 });
    add(new THREE.Mesh(new THREE.CylinderGeometry(1.2 * ms, 1.5 * ms, 0.78 * ms, 8), stoneDark), 0, 0.39 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.38 * ms, 4.7 * ms, 1.0 * ms), orangeMat), 0, 3.05 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.48 * ms, 0.68 * ms, 1.08 * ms), stuccoMat), 0, 3.72 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.56 * ms, 0.24 * ms, 1.16 * ms), ironMat), 0, 5.42 * ms, 0);
    const beacon = add(new THREE.Mesh(new THREE.SphereGeometry(0.52 * ms, 10, 8), beaconMat), 0, 5.9 * ms, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.06 * ms, 0.09 * ms, 2.5 * ms, 6), ironMat), 0.38 * ms, 6.65 * ms, 0);
    if (animProps) animProps.push({ obj: beacon, type: 'pulseEmissive', base: 1.0, amp: 0.65, speed: 4.5, phase: lon * 5 });
    return g;
  }

  if (cls === 'observatory') {
    add(new THREE.Mesh(new THREE.CylinderGeometry(3.1 * ms, 3.45 * ms, 0.75 * ms, 12), stoneDark), 0, 0.38 * ms, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(2.9 * ms, 3.2 * ms, 3.4 * ms, 12), stuccoMat), 0, 2.4 * ms, 0);
    add(new THREE.Mesh(new THREE.TorusGeometry(2.95 * ms, 0.24 * ms, 8, 18), goldMat), 0, 4.05 * ms, 0).rotation.x = Math.PI / 2;
    const domeGrp = new THREE.Group();
    domeGrp.position.y = 4.05 * ms;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.05 * ms, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), stuccoMat);
    dome.castShadow = true;
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.96 * ms, 2.4 * ms, 2.2 * ms), ironMat);
    slit.position.set(0, 1.35 * ms, 1.55 * ms);
    slit.rotation.x = -0.38;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * ms, 0.4 * ms, 2.4 * ms, 8), brassMat);
    tube.position.set(0, 1.55 * ms, 2.35 * ms);
    tube.rotation.x = Math.PI / 3;
    domeGrp.add(dome, slit, tube);
    g.add(domeGrp);
    if (animProps) animProps.push({ obj: domeGrp, type: 'spinY', speed: 0.22 });
    return g;
  }

  if (cls === 'substation') {
    add(new THREE.Mesh(new THREE.BoxGeometry(7.0 * ms, 0.58 * ms, 5.4 * ms), stoneDark), 0, 0.29 * ms, 0);
    for (const sx of [-1.75, 1.75]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(2.2 * ms, 2.55 * ms, 2.4 * ms), ironMat), sx * ms, 1.8 * ms, -0.4 * ms);
      add(new THREE.Mesh(new THREE.BoxGeometry(2.3 * ms, 0.22 * ms, 2.5 * ms), cobaltMat), sx * ms, 3.1 * ms, -0.4 * ms);
      for (const ix of [-0.58, 0, 0.58]) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.16 * ms, 0.22 * ms, 1.55 * ms, 8), glowCyan), (sx + ix) * ms, 3.85 * ms, -0.4 * ms);
      }
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(5.8 * ms, 0.16 * ms, 0.16 * ms), brassMat), 0, 4.65 * ms, -0.4 * ms);
    add(new THREE.Mesh(new THREE.BoxGeometry(6.8 * ms, 1.2 * ms, 0.2 * ms), stoneMat), 0, 1.05 * ms, 2.52 * ms);
    return g;
  }

  if (cls === 'watermill') {
    add(new THREE.Mesh(new THREE.BoxGeometry(5.2 * ms, 0.65 * ms, 4.6 * ms), stoneDark), -0.6 * ms, 0.32 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(4.8 * ms, 3.7 * ms, 4.2 * ms), stoneMat), -0.6 * ms, 2.4 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.4 * ms, 1.3 * ms, 0.2 * ms), glowWarm), -0.6 * ms, 2.4 * ms, 2.12 * ms);
    const roof = add(new THREE.Mesh(new THREE.ConeGeometry(4.45 * ms, 2.55 * ms, 4), roofTerra), -0.6 * ms, 5.4 * ms, 0);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.08, 1, 0.98);
    // Spinning wooden spoked waterwheel.
    const wheelGrp = new THREE.Group();
    wheelGrp.position.set(2.2 * ms, 2.1 * ms, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.05 * ms, 0.32 * ms, 8, 16), woodDark);
    rim.rotation.y = Math.PI / 2;
    rim.castShadow = true;
    wheelGrp.add(rim);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.24 * ms, 4.0 * ms, 0.26 * ms), woodMat);
      spoke.rotation.x = (i * Math.PI) / 4;
      spoke.castShadow = true;
      wheelGrp.add(spoke);
    }
    g.add(wheelGrp);
    if (animProps) animProps.push({ obj: wheelGrp, type: 'spinX', speed: 1.15 });
    return g;
  }

  if (cls === 'bird_hide') {
    for (const sx of [-1.75, 1.75]) {
      for (const sz of [-1.35, 1.35]) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * ms, 0.26 * ms, 2.5 * ms, 6), woodDark), sx * ms, 1.25 * ms, sz * ms);
      }
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(4.6 * ms, 2.6 * ms, 3.6 * ms), woodMat), 0, 3.6 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(4.0 * ms, 0.62 * ms, 0.18 * ms), ironMat), 0, 3.92 * ms, 1.82 * ms);
    const roof = add(new THREE.Mesh(new THREE.BoxGeometry(5.5 * ms, 0.44 * ms, 4.5 * ms), roofSlate), 0, 5.15 * ms, 0);
    roof.rotation.x = 0.15;
    return g;
  }

  if (cls === 'cultural_hall') {
    add(new THREE.Mesh(new THREE.BoxGeometry(8.2 * ms, 0.85 * ms, 5.6 * ms), stoneDark), 0, 0.42 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(7.0 * ms, 4.2 * ms, 4.3 * ms), stuccoMat), 0, 2.9 * ms, -0.2 * ms);
    for (const cx of [-2.45, -0.82, 0.82, 2.45]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.3 * ms, 0.36 * ms, 3.9 * ms, 8), stoneMat), cx * ms, 2.75 * ms, 2.32 * ms);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(7.6 * ms, 0.45 * ms, 4.8 * ms), goldMat), 0, 5.05 * ms, 0.1 * ms);
    const ped = add(new THREE.Mesh(new THREE.ConeGeometry(5.2 * ms, 2.1 * ms, 4), roofBlue), 0, 6.25 * ms, 0);
    ped.rotation.y = Math.PI / 4;
    ped.scale.set(1.28, 1, 0.9);
    return g;
  }

  if (cls === 'traffic_signals') {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.18 * ms, 0.24 * ms, 6.3 * ms, 8), ironMat), -1.6 * ms, 3.15 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(3.9 * ms, 0.24 * ms, 0.24 * ms), ironMat), 0.25 * ms, 5.85 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.05 * ms, 2.25 * ms, 0.78 * ms), ironMat), 1.48 * ms, 4.8 * ms, 0);
    const lamps = [
      { y: 5.48, c: 0xef4444, e: 0xdc2626 },
      { y: 4.80, c: 0xfacc15, e: 0xca8a04 },
      { y: 4.12, c: 0x22c55e, e: 0x16a34a },
    ];
    lamps.forEach((lp, idx) => {
      const m = new THREE.MeshStandardMaterial({ color: lp.c, emissive: lp.e, emissiveIntensity: 0.95 });
      const orb = add(new THREE.Mesh(new THREE.SphereGeometry(0.28 * ms, 8, 6), m), 1.48 * ms, lp.y * ms, 0.36 * ms);
      if (animProps && idx === 0) animProps.push({ obj: orb, type: 'pulseEmissive', base: 0.85, amp: 0.45, speed: 2.0, phase: 0 });
    });
    return g;
  }

  if (cls === 'level_crossing') {
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.48 });
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.19 * ms, 0.24 * ms, 4.7 * ms, 8), ironMat), -1.8 * ms, 2.35 * ms, 0);
    const b1 = add(new THREE.Mesh(new THREE.BoxGeometry(2.2 * ms, 0.32 * ms, 0.16 * ms), stuccoMat), -1.8 * ms, 4.15 * ms, 0.2 * ms);
    b1.rotation.z = 0.72;
    const b2 = add(new THREE.Mesh(new THREE.BoxGeometry(2.2 * ms, 0.32 * ms, 0.16 * ms), stuccoMat), -1.8 * ms, 4.15 * ms, 0.2 * ms);
    b2.rotation.z = -0.72;
    add(new THREE.Mesh(new THREE.SphereGeometry(0.3 * ms, 8, 6), crimsonMat), -2.25 * ms, 3.05 * ms, 0.22 * ms);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.3 * ms, 8, 6), crimsonMat), -1.35 * ms, 3.05 * ms, 0.22 * ms);
    for (let i = 0; i < 4; i++) {
      add(new THREE.Mesh(new THREE.BoxGeometry(1.2 * ms, 0.24 * ms, 0.2 * ms), i % 2 === 0 ? yellowMat : ironMat), (-0.9 + i * 1.2) * ms, 1.55 * ms, 0);
    }
    return g;
  }

  if (cls === 'crane') {
    const yellowMat = new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.goldBurnished, roughness: 0.46, metalness: 0.28 });
    const mastH = 12.6 * ms * hScale;
    add(new THREE.Mesh(new THREE.BoxGeometry(2.5 * ms, 1.0 * ms, 2.5 * ms), stoneDark), 0, 0.5 * ms, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.15 * ms, mastH, 1.15 * ms), yellowMat), 0, mastH / 2 + 0.65 * ms, 0);
    const jibGrp = new THREE.Group();
    jibGrp.position.y = mastH + 0.45 * ms;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.65 * ms, 1.4 * ms, 1.5 * ms), stuccoMat);
    cab.position.set(0.7 * ms, 0, 0);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(11.8 * ms, 0.8 * ms, 0.8 * ms), yellowMat);
    boom.position.set(2.8 * ms, 0.82 * ms, 0);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.75 * ms, 1.15 * ms, 1.2 * ms), stoneDark);
    counter.position.set(-2.5 * ms, 0.72 * ms, 0);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * ms, 0.07 * ms, 4.6 * ms, 4), ironMat);
    line.position.set(7.3 * ms, -1.55 * ms, 0);
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.9 * ms, 0.68 * ms, 0.9 * ms), crimsonMat);
    hook.position.set(7.3 * ms, -4.0 * ms, 0);
    jibGrp.add(cab, boom, counter, line, hook);
    jibGrp.rotation.y = detHash(Math.round(lat * 1000), Math.round(lon * 1000), 3) * Math.PI * 2;
    g.add(jibGrp);
    if (animProps) animProps.push({ obj: jibGrp, type: 'swayY', base: jibGrp.rotation.y, amp: 0.28, speed: 0.42, phase: lat * 3 });
    return g;
  }

  if (cls === 'tomb') {
    const moundMat = new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.emeraldSun, roughness: 0.88 });
    add(new THREE.Mesh(new THREE.BoxGeometry(4.6 * ms, 0.52 * ms, 3.8 * ms), stoneDark), 0, 0.26 * ms, 0);
    const mound = add(new THREE.Mesh(new THREE.SphereGeometry(1.65 * ms, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), moundMat), 0, 0.48 * ms, -0.4 * ms);
    mound.scale.set(1.18, 0.8, 1.0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.4 * ms, 2.0 * ms, 0.4 * ms), stoneMat), 0, 1.45 * ms, 0.98 * ms);
    for (const sx of [-1.9, 1.9]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.5 * ms, 1.05 * ms, 2.6 * ms), stoneMat), sx * ms, 0.78 * ms, -0.2 * ms);
    }
    return g;
  }

  // cls === 'recycling'
  const greenRoof = new THREE.MeshStandardMaterial({ color: 0x22994a, roughness: 0.58 });
  const binColors = [CLASH_PALETTE.royalCobalt, 0x22a34a, CLASH_PALETTE.goldBurnished];
  add(new THREE.Mesh(new THREE.BoxGeometry(4.8 * ms, 0.34 * ms, 2.3 * ms), stoneDark), 0, 0.17 * ms, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(5.1 * ms, 0.32 * ms, 2.6 * ms), greenRoof), 0, 2.65 * ms, 0);
  for (const sx of [-2.15, 2.15]) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.12 * ms, 0.14 * ms, 2.5 * ms, 6), ironMat), sx * ms, 1.38 * ms, -0.82 * ms);
  }
  binColors.forEach((c, idx) => {
    const mat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.48 });
    add(new THREE.Mesh(new THREE.BoxGeometry(1.1 * ms, 1.42 * ms, 1.1 * ms), mat), (-1.28 + idx * 1.28) * ms, 0.92 * ms, 0);
  });
  return g;
}

/**
 * Reuse Clash Royale stylized facade textures from `styleKit` when provided,
 * otherwise synthesize lightweight fallbacks.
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

/**
 * Render `steps` (dressed stone stair treads) or `boardwalk` (plank deck with
 * chunky handrails) along a draped polyline `w`.
 */
export function buildLinearBoardwalkOrSteps(w, cls, ms, parentGroup, lineVertsOut, shared = {}, styleKit = null) {
  if (!w || w.length < 2) return;
  const maxProps = 140;
  if (cls === 'steps') {
    const treadMat = shared.stepMat || (shared.stepMat = styleKit?.mats?.stone || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.stoneWarm, roughness: 0.88 }));
    const treadGeo = shared.stepGeo || (shared.stepGeo = new THREE.BoxGeometry(1.85 * ms, 0.28 * ms, 0.72 * ms));
    shared.stepCount = shared.stepCount || 0;
    let acc = 0;
    const stepSpacing = 2.0 * ms;
    for (let i = 0; i < w.length - 1; i++) {
      const a = w[i];
      const b = w[i + 1];
      const len = a.distanceTo(b);
      if (len < 0.05) continue;
      lineVertsOut.push(a.x, a.y, a.z, b.x, b.y, b.z);
      acc += len;
      if (acc >= stepSpacing && shared.stepCount < maxProps) {
        acc = 0;
        shared.stepCount++;
        const mesh = new THREE.Mesh(treadGeo, treadMat);
        mesh.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + 0.16 * ms, (a.z + b.z) * 0.5);
        mesh.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        mesh.receiveShadow = true;
        parentGroup.add(mesh);
      }
    }
    return;
  }

  const woodMat = shared.bwMat || (shared.bwMat = styleKit?.mats?.wood || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodCedar, roughness: 0.8 }));
  const postMat = shared.bwPostMat || (shared.bwPostMat = styleKit?.mats?.woodDark || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodDark, roughness: 0.85 }));
  const plankGeo = shared.bwGeo || (shared.bwGeo = new THREE.BoxGeometry(2.2 * ms, 0.24 * ms, 1.0 * ms));
  const postGeo = shared.bwPostGeo || (shared.bwPostGeo = new THREE.BoxGeometry(0.2 * ms, 1.25 * ms, 0.2 * ms));
  shared.bwCount = shared.bwCount || 0;
  let acc = 0;
  const plankSpacing = 2.1 * ms;
  const halfW = 1.0 * ms;
  for (let i = 0; i < w.length - 1; i++) {
    const a = w[i];
    const b = w[i + 1];
    const len = a.distanceTo(b);
    if (len < 0.05) continue;
    const dx = (b.x - a.x) / len;
    const dz = (b.z - a.z) / len;
    const nx = -dz * halfW;
    const nz = dx * halfW;
    lineVertsOut.push(a.x - nx, a.y + 1.02 * ms, a.z - nz, b.x - nx, b.y + 1.02 * ms, b.z - nz);
    lineVertsOut.push(a.x + nx, a.y + 1.02 * ms, a.z + nz, b.x + nx, b.y + 1.02 * ms, b.z + nz);
    acc += len;
    if (acc >= plankSpacing && shared.bwCount < maxProps) {
      acc = 0;
      shared.bwCount++;
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const yaw = Math.atan2(dx, dz);
      const plank = new THREE.Mesh(plankGeo, woodMat);
      plank.position.set(mx, my + 0.16 * ms, mz);
      plank.rotation.y = yaw;
      plank.receiveShadow = true;
      parentGroup.add(plank);
      if (shared.bwCount % 3 === 0) {
        const pl = new THREE.Mesh(postGeo, postMat);
        pl.position.set(mx - nx, my + 0.58 * ms, mz - nz);
        const pr = new THREE.Mesh(postGeo, postMat);
        pr.position.set(mx + nx, my + 0.58 * ms, mz + nz);
        parentGroup.add(pl, pr);
      }
    }
  }
}

/**
 * Place miniature steel lattice transmission pylons along `power=line` ways
 * wherever no explicit `power=tower` node exists nearby.
 */
export function buildPowerLinePylons(w, runLL, ms, parentGroup, existingPowerCells, counterObj, shared = {}, styleKit = null) {
  if (!w || w.length < 2 || counterObj.count >= 50) return;
  const mat = shared.pylonMat || (shared.pylonMat = styleKit?.mats?.iron || new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.ironDark, roughness: 0.48, metalness: 0.45 }));
  const mastGeo = shared.pylonMastGeo || (shared.pylonMastGeo = new THREE.CylinderGeometry(0.32 * ms, 0.9 * ms, 16 * ms, 4));
  const armGeo = shared.pylonArmGeo || (shared.pylonArmGeo = new THREE.BoxGeometry(5.8 * ms, 0.4 * ms, 0.4 * ms));
  const armTopGeo = shared.pylonArmTopGeo || (shared.pylonArmTopGeo = new THREE.BoxGeometry(4.2 * ms, 0.34 * ms, 0.34 * ms));
  const pylonH = 16 * ms;
  let acc = 0;

  for (let i = 0; i < w.length - 1; i++) {
    const segLen = w[i].distanceTo(w[i + 1]);
    acc += segLen;
    if ((i === 0 || acc >= 38 * ms) && counterObj.count < 50) {
      acc = 0;
      const frac = runLL.length > 1 ? Math.min(runLL.length - 1, Math.round((i / Math.max(1, w.length - 1)) * (runLL.length - 1))) : 0;
      const ll = runLL[frac];
      if (ll) {
        const key = `${Math.round(ll[0] * 3000)},${Math.round(ll[1] * 3000)}`;
        if (existingPowerCells.has(key)) continue;
        existingPowerCells.add(key);
      }
      counterObj.count++;
      const pylon = new THREE.Group();
      pylon.position.set(w[i].x, w[i].y - pylonH, w[i].z);
      pylon.rotation.y = Math.atan2(w[i + 1].x - w[i].x, w[i + 1].z - w[i].z);
      const mast = new THREE.Mesh(mastGeo, mat);
      mast.position.y = pylonH * 0.5;
      mast.castShadow = true;
      const arm1 = new THREE.Mesh(armGeo, mat);
      arm1.position.y = pylonH * 0.78;
      const arm2 = new THREE.Mesh(armTopGeo, mat);
      arm2.position.y = pylonH * 0.96;
      pylon.add(mast, arm1, arm2);
      parentGroup.add(pylon);
    }
  }
}

function finalizeInstancedMesh(geo, mat, matrices, colors, parentGroup, castShadow = true) {
  if (!matrices.length) {
    geo.dispose();
    mat.dispose();
    return;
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
}

/**
 * Populate sculpted, vertex-AO-shaded GPU-instanced procedural scatter across
 * OSM areas and high-confidence satellite canopy zones while keeping roads,
 * buildings, water and the route corridor unobstructed.
 */
export function buildProceduralAreaScatter({
  data,
  bbox,
  fieldSize,
  subBiomeField,
  waterDistField,
  flatMask,
  talusField,
  slopeField,
  satImageData,
  routePoints,
  ms,
  worldFn,
  isOverHoleFn,
  sampleElevFn,
  pointInRingFn,
  targetGroup,
  styleKit = null,
}) {
  if (!data || !bbox || !targetGroup) return;

  const latSpan = bbox.maxLat - bbox.minLat || 1;
  const lngSpan = bbox.maxLng - bbox.minLng || 1;
  const N = fieldSize;

  const routeGrid = new Set();
  if (Array.isArray(routePoints)) {
    const rScaleLat = (N - 1) / latSpan;
    const rScaleLng = (N - 1) / lngSpan;
    for (let i = 0; i < routePoints.length; i += Math.max(1, Math.floor(routePoints.length / 260))) {
      const [la, lo] = routePoints[i];
      const gi = Math.round((la - bbox.minLat) * rScaleLat);
      const gj = Math.round((lo - bbox.minLng) * rScaleLng);
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) routeGrid.add(((gi + di) << 10) | ((gj + dj) & 1023));
      }
    }
  }
  const nearRoute = (lat, lng) => {
    if (!routeGrid.size) return false;
    const gi = Math.round(((lat - bbox.minLat) / latSpan) * (N - 1));
    const gj = Math.round(((lng - bbox.minLng) / lngSpan) * (N - 1));
    return routeGrid.has((gi << 10) | (gj & 1023));
  };

  const gridIdx = (lat, lng) => {
    const i = Math.max(0, Math.min(N - 1, Math.round(((lat - bbox.minLat) / latSpan) * (N - 1))));
    const j = Math.max(0, Math.min(N - 1, Math.round(((lng - bbox.minLng) / lngSpan) * (N - 1))));
    return [i, j];
  };

  const dummy = new THREE.Object3D();
  const broadleafTrunkMats = [];
  const broadleafCrownMats = [];
  const broadleafCrownCols = [];
  const coniferTrunkMats = [];
  const coniferCrownMats = [];
  const coniferCrownCols = [];
  const MAX_TREES = 650;

  const pushTree = (lat, lng, seed) => {
    if (broadleafCrownMats.length + coniferCrownMats.length >= MAX_TREES) return;
    if (lat < bbox.minLat || lat > bbox.maxLat || lng < bbox.minLng || lng > bbox.maxLng) return;
    if (isOverHoleFn(lat, lng) || nearRoute(lat, lng)) return;
    const [gi, gj] = gridIdx(lat, lng);
    if (flatMask && flatMask[gi][gj] > 0.25) return;
    if (waterDistField && waterDistField[gi][gj] > 0.35) return;
    const elev = sampleElevFn(lat, lng);
    if (!Number.isFinite(elev) || elev > 3450) return;

    const p = worldFn(lat, lng, 0);
    const isConifer = elev > 2200 || (elev > 1400 && seed > 0.48);
    const zoneScale = elev > 3100 ? 0.62 : (elev > 2500 ? 0.86 : 1.04);
    const sc = (0.76 + seed * 0.62) * zoneScale;

    dummy.rotation.set(0, seed * Math.PI * 2, 0);
    if (isConifer) {
      dummy.position.set(p.x, p.y + 1.35 * ms * sc, p.z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      coniferTrunkMats.push(dummy.matrix.clone());

      dummy.position.set(p.x, p.y + 3.85 * ms * sc, p.z);
      dummy.scale.set(sc * 0.98, sc * 1.12, sc * 0.98);
      dummy.updateMatrix();
      coniferCrownMats.push(dummy.matrix.clone());
      const shade = 0.88 + seed * 0.28;
      coniferCrownCols.push(new THREE.Color(0.18 * shade, 0.46 * shade, 0.22 * shade));
    } else {
      dummy.position.set(p.x, p.y + 1.45 * ms * sc, p.z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      broadleafTrunkMats.push(dummy.matrix.clone());

      dummy.position.set(p.x, p.y + 4.15 * ms * sc, p.z);
      dummy.scale.set(sc * 1.08, sc * 0.96, sc * 1.04);
      dummy.updateMatrix();
      broadleafCrownMats.push(dummy.matrix.clone());
      const shade = 0.88 + seed * 0.3;
      // Vibrant sunlit Clash Royale emerald-lime broadleaf hues.
      broadleafCrownCols.push(new THREE.Color(0.28 * shade, 0.64 * shade, 0.24 * shade));
    }
  };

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

  const orchardMats = [];
  const orchardCols = [];
  const boulderMats = [];
  const boulderCols = [];
  const reedMats = [];
  const reedCols = [];
  const solarMats = [];
  const carMats = [];
  const carCols = [];
  const tombMats = [];
  const boatMats = [];

  const areas = data.areas || [];
  const placedTreeCells = new Set();

  for (let ai = 0; ai < areas.length; ai++) {
    const ar = areas[ai];
    const outer = ar.rings && ar.rings[0];
    if (!outer || outer.length < 3) continue;

    if (ar.cls === 'forest') {
      sampleAreaPoints(outer, 90, 46, ai + 11, (la, lo, seed) => {
        const ck = `${Math.round(la * 2200)},${Math.round(lo * 2200)}`;
        if (placedTreeCells.has(ck)) return;
        placedTreeCells.add(ck);
        pushTree(la, lo, seed);
      });
    } else if (ar.cls === 'orchard' && orchardMats.length < 240) {
      sampleAreaPoints(outer, 45, 58, ai + 31, (la, lo, seed) => {
        if (orchardMats.length >= 240 || isOverHoleFn(la, lo) || nearRoute(la, lo)) return;
        const p = worldFn(la, lo, 0);
        const sc = 0.8 + seed * 0.34;
        dummy.position.set(p.x, p.y + 0.9 * ms * sc, p.z);
        dummy.rotation.set(0, seed * Math.PI * 2, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        orchardMats.push(dummy.matrix.clone());
        orchardCols.push(new THREE.Color(0.32 + seed * 0.1, 0.6 + seed * 0.1, 0.22));
      });
    } else if (ar.cls === 'rock' && boulderMats.length < 200) {
      sampleAreaPoints(outer, 40, 52, ai + 53, (la, lo, seed) => {
        if (boulderMats.length >= 200 || isOverHoleFn(la, lo) || nearRoute(la, lo)) return;
        const p = worldFn(la, lo, 0);
        const sc = 0.7 + seed * 0.9;
        dummy.position.set(p.x, p.y + 0.6 * ms * sc, p.z);
        dummy.rotation.set(0, seed * Math.PI * 2, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        boulderMats.push(dummy.matrix.clone());
        const g = 0.62 + seed * 0.2;
        boulderCols.push(new THREE.Color(g, g * 0.96, g * 0.9));
      });
    } else if (ar.cls === 'wetland' && reedMats.length < 180) {
      sampleAreaPoints(outer, 40, 62, ai + 71, (la, lo, seed) => {
        if (reedMats.length >= 180 || isOverHoleFn(la, lo) || nearRoute(la, lo)) return;
        const p = worldFn(la, lo, 0);
        const sc = 0.8 + seed * 0.55;
        dummy.position.set(p.x, p.y + 0.78 * ms * sc, p.z);
        dummy.rotation.set(0, seed * Math.PI * 2, 0);
        dummy.scale.set(sc, sc * 1.15, sc);
        dummy.updateMatrix();
        reedMats.push(dummy.matrix.clone());
        reedCols.push(new THREE.Color(0.38 + seed * 0.12, 0.58 + seed * 0.1, 0.24));
      });
    } else if (ar.cls === 'solar_farm' && solarMats.length < 160) {
      sampleAreaPoints(outer, 50, 62, ai + 97, (la, lo) => {
        if (solarMats.length >= 160 || isOverHoleFn(la, lo)) return;
        const p = worldFn(la, lo, 0.2);
        dummy.position.set(p.x, p.y + 0.85 * ms, p.z);
        dummy.rotation.set(-0.36, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        solarMats.push(dummy.matrix.clone());
      });
    } else if (ar.cls === 'parking_lot' && carMats.length < 60) {
      const palette = [CLASH_PALETTE.royalCrimson, 0xf8fafc, CLASH_PALETTE.royalCobalt, CLASH_PALETTE.goldBurnished, 0x38bdf8, 0x22c55e];
      sampleAreaPoints(outer, 16, 68, ai + 113, (la, lo, seed) => {
        if (carMats.length >= 60 || isOverHoleFn(la, lo) || seed > 0.72) return;
        const p = worldFn(la, lo, 0.25);
        dummy.position.set(p.x, p.y + 0.65 * ms, p.z);
        dummy.rotation.set(0, seed > 0.36 ? 0 : Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        carMats.push(dummy.matrix.clone());
        carCols.push(new THREE.Color(palette[Math.floor(seed * 100) % palette.length]));
      });
    } else if (ar.cls === 'cemetery' && tombMats.length < 120) {
      sampleAreaPoints(outer, 36, 68, ai + 131, (la, lo, seed) => {
        if (tombMats.length >= 120 || isOverHoleFn(la, lo) || nearRoute(la, lo)) return;
        const p = worldFn(la, lo, 0);
        dummy.position.set(p.x, p.y + 0.68 * ms, p.z);
        dummy.rotation.set(0, (seed - 0.5) * 0.22, 0);
        dummy.scale.set(0.9 + seed * 0.28, 0.85 + seed * 0.35, 1);
        dummy.updateMatrix();
        tombMats.push(dummy.matrix.clone());
      });
    } else if ((ar.cls === 'water' || ar.cls === 'marina') && boatMats.length < 20) {
      let cla = 0, clo = 0;
      for (const [la, lo] of outer) { cla += la; clo += lo; }
      cla /= outer.length; clo /= outer.length;
      const elev = sampleElevFn(cla, clo);
      const maxBoats = ar.cls === 'marina' ? 8 : 3;
      if (Number.isFinite(elev) && elev < 2500) {
        sampleAreaPoints(outer, maxBoats, 26, ai + 151, (la, lo, seed) => {
          if (boatMats.length >= 20 || isOverHoleFn(la, lo)) return;
          const p = worldFn(la, lo, 0.55);
          dummy.position.set(p.x, p.y + 0.55 * ms, p.z);
          dummy.rotation.set(0, seed * Math.PI * 2, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          boatMats.push(dummy.matrix.clone());
        });
      }
    }
  }

  // Satellite canopy + talus fallback scatter where OSM polygons are sparse.
  const remainingTreeBudget = MAX_TREES - (broadleafCrownMats.length + coniferCrownMats.length);
  if (remainingTreeBudget > 40 && subBiomeField) {
    const stride = 5;
    for (let i = 2; i < N - 2 && broadleafCrownMats.length + coniferCrownMats.length < MAX_TREES; i += stride) {
      const v = i / (N - 1);
      for (let j = 2; j < N - 2 && broadleafCrownMats.length + coniferCrownMats.length < MAX_TREES; j += stride) {
        const u = j / (N - 1);
        const h = detHash(i, j, 711);
        const sb = subBiomeField[i][j];
        const slope = slopeField ? slopeField[i][j] : 0;
        let wantTree = sb === 'forest' && h > 0.35 && slope < 0.78;
        if (!wantTree && sb == null && satImageData && slope < 0.72 && h > 0.42) {
          const sx = Math.max(0, Math.min(satImageData.width - 1, Math.round(u * (satImageData.width - 1))));
          const sy = Math.max(0, Math.min(satImageData.height - 1, Math.round((1 - v) * (satImageData.height - 1))));
          const si = (sy * satImageData.width + sx) * 4;
          const d = satImageData.data;
          if (d[si + 3] >= 32) {
            const r = d[si] / 255, g = d[si + 1] / 255, b = d[si + 2] / 255;
            const exg = (2 * g - r - b) * 1.8;
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            if (exg > 0.16 && luma < 0.45) wantTree = true;
          }
        }
        if (wantTree) {
          const lat = bbox.minLat + latSpan * (i + (h - 0.5) * 2.2) / (N - 1);
          const lng = bbox.minLng + lngSpan * (j + (detHash(i, j, 719) - 0.5) * 2.2) / (N - 1);
          const ck = `${Math.round(lat * 2200)},${Math.round(lng * 2200)}`;
          if (!placedTreeCells.has(ck)) {
            placedTreeCells.add(ck);
            pushTree(lat, lng, h);
          }
        } else if (talusField && talusField[i][j] > 0.45 && boulderMats.length < 200 && h > 0.55) {
          const lat = bbox.minLat + latSpan * i / (N - 1);
          const lng = bbox.minLng + lngSpan * j / (N - 1);
          if (!isOverHoleFn(lat, lng) && !nearRoute(lat, lng)) {
            const p = worldFn(lat, lng, 0);
            const sc = 0.7 + h * 0.85;
            dummy.position.set(p.x, p.y + 0.55 * ms * sc, p.z);
            dummy.rotation.set(0, h * Math.PI * 2, 0);
            dummy.scale.set(sc, sc, sc);
            dummy.updateMatrix();
            boulderMats.push(dummy.matrix.clone());
            const gCol = 0.62 + h * 0.18;
            boulderCols.push(new THREE.Color(gCol, gCol * 0.96, gCol * 0.9));
          }
        }
      }
    }
  }

  // Note: materials using shared styleKit textures are tagged so disposeGroup won't free them;
  // here we create per-scatter instances WITHOUT sharedStyle tag so disposeGroup cleans them cleanly.
  const foliageTex = styleKit?.textures?.foliage || null;
  const stoneTex = styleKit?.textures?.stone || null;

  finalizeInstancedMesh(
    createStylizedFlaredTrunkGeo(ms),
    new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodCedar, roughness: 0.86, vertexColors: true }),
    broadleafTrunkMats, null, targetGroup, false
  );
  finalizeInstancedMesh(
    createStylizedBroadleafCrownGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.8, vertexColors: true }),
    broadleafCrownMats, broadleafCrownCols, targetGroup, true
  );

  finalizeInstancedMesh(
    createStylizedFlaredTrunkGeo(ms),
    new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.woodDark, roughness: 0.88, vertexColors: true }),
    coniferTrunkMats, null, targetGroup, false
  );
  finalizeInstancedMesh(
    createStylizedConiferCrownGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.82, vertexColors: true }),
    coniferCrownMats, coniferCrownCols, targetGroup, true
  );

  finalizeInstancedMesh(
    createStylizedOrchardBushGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.8, vertexColors: true }),
    orchardMats, orchardCols, targetGroup, true
  );
  finalizeInstancedMesh(
    createStylizedBoulderClusterGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneTex, roughness: 0.9, vertexColors: true, flatShading: true }),
    boulderMats, boulderCols, targetGroup, true
  );
  finalizeInstancedMesh(
    createStylizedReedClusterGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, vertexColors: true }),
    reedMats, reedCols, targetGroup, false
  );
  finalizeInstancedMesh(
    createStylizedSolarPanelGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.52, vertexColors: true }),
    solarMats, null, targetGroup, true
  );
  finalizeInstancedMesh(
    createStylizedCarGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.24, vertexColors: true }),
    carMats, carCols, targetGroup, true
  );
  finalizeInstancedMesh(
    createStylizedTombstoneGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneTex, roughness: 0.84, vertexColors: true }),
    tombMats, null, targetGroup, false
  );
  finalizeInstancedMesh(
    createStylizedBoatGeo(ms),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, vertexColors: true }),
    boatMats, null, targetGroup, true
  );
}
