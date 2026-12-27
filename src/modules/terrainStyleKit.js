/**
 * Clash Royale (Supercell) miniature diorama art kit for Mapping Elf's 3D Viewer.
 *
 * Provides:
 *   • CLASH_PALETTE — vibrant, warm-lit royal diorama color palette
 *   • mergeStylizedParts — pure Three.js geometry merger with baked vertical AO
 *   • Sculpted single-draw-call InstancedMesh geometries (trees, bushes, boulders,
 *     cars, boats, solar panels, reeds, tombstones)
 *   • createClashStyleKit — hand-painted stylized PBR CanvasTextures & shared
 *     materials (stone ashlar, timber planks, scalloped shingles, stucco, foliage,
 *     caustic water, royal gold/iron, facades, soft radial contact shadow)
 *   • polishClashLandmark — anti-float foundation skirt, contact shadow disc,
 *     and shading harmonizer applied to placed point landmarks
 */
import * as THREE from 'three';

export const CLASH_PALETTE = {
  stoneWarm:      0xd8cdb8,
  stoneCastle:    0x8e867a,
  stoneDark:      0x5b534a,
  woodCedar:      0x9c6232,
  woodDark:       0x5c371c,
  woodOak:        0xb87c44,
  royalCobalt:    0x2674d6,
  royalCrimson:   0xd9383a,
  goldBurnished:  0xf2be35,
  brassAntique:   0xd49b35,
  roofTerracotta: 0xc45535,
  roofSlate:      0x4b5f7a,
  roofBlue:       0x2d74b8,
  roofGold:       0xe0a82e,
  stuccoCream:    0xf3ead8,
  emeraldSun:     0x3da63c,
  pineDeep:       0x236932,
  waterTurquoise: 0x2bc4e3,
  earthMoss:      0x6f6142,
  ironDark:       0x434c58,
};

function detRand(a, b, c = 0) {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

/**
 * Merge multiple transformed BufferGeometries into one non-indexed BufferGeometry
 * with consistent `position`, `normal`, `uv`, and baked vertical AO `color`
 * attributes (darker warm-shadowed underside → brighter sunlit crown).
 */
export function mergeStylizedParts(parts, { disposeInputs = true } = {}) {
  const converted = [];
  let totalVerts = 0;
  let globalMinY = Infinity;
  let globalMaxY = -Infinity;

  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (const part of parts) {
    if (!part || !part.geo) continue;
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.matrix) {
      g.applyMatrix4(part.matrix);
    } else {
      const p = part.pos || [0, 0, 0];
      const r = part.rot || [0, 0, 0];
      const s = part.scale == null
        ? [1, 1, 1]
        : (typeof part.scale === 'number' ? [part.scale, part.scale, part.scale] : part.scale);
      tmpPos.set(p[0], p[1], p[2]);
      tmpEuler.set(r[0], r[1], r[2]);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(s[0], s[1], s[2]);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      g.applyMatrix4(tmpMat);
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    if (!pos || pos.count === 0) {
      g.dispose();
      continue;
    }
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < globalMinY) globalMinY = y;
      if (y > globalMaxY) globalMaxY = y;
    }
    const baseColor = new THREE.Color(part.color != null ? part.color : 0xffffff);
    converted.push({
      g,
      count: pos.count,
      baseColor,
      aoBottom: part.aoBottom ?? 0.68,
      aoTop: part.aoTop ?? 1.12,
    });
    totalVerts += pos.count;
    if (disposeInputs) part.geo.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const ySpan = Math.max(1e-4, globalMaxY - globalMinY);

  let offset = 0;
  for (const item of converted) {
    const pos = item.g.getAttribute('position');
    const norm = item.g.getAttribute('normal');
    const uv = item.g.getAttribute('uv');
    const { baseColor, aoBottom, aoTop } = item;

    for (let i = 0; i < item.count; i++) {
      const vi = offset + i;
      const p3 = vi * 3;
      const p2 = vi * 2;
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      positions[p3] = px;
      positions[p3 + 1] = py;
      positions[p3 + 2] = pz;

      v.set(norm.getX(i), norm.getY(i), norm.getZ(i)).normalize();
      normals[p3] = v.x;
      normals[p3 + 1] = v.y;
      normals[p3 + 2] = v.z;

      if (uv) {
        uvs[p2] = uv.getX(i);
        uvs[p2 + 1] = uv.getY(i);
      } else {
        uvs[p2] = (px + pz) * 0.25;
        uvs[p2 + 1] = py * 0.25;
      }

      const t = Math.max(0, Math.min(1, (py - globalMinY) / ySpan));
      const ao = aoBottom + (aoTop - aoBottom) * (t * t * (3 - 2 * t));
      // Subtle upward sky-tint lift on upper faces so crowns read warm & vibrant.
      const skyLift = v.y > 0 ? 1 + v.y * 0.08 : 1 + v.y * 0.06;
      const f = ao * skyLift;
      colors[p3]     = Math.min(1, baseColor.r * f);
      colors[p3 + 1] = Math.min(1, baseColor.g * f);
      colors[p3 + 2] = Math.min(1, baseColor.b * f);
    }
    offset += item.count;
    item.g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

// ---------- Sculpted Single-Draw-Call InstancedMesh Geometries ----------

export function createStylizedBroadleafCrownGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.IcosahedronGeometry(1.95 * ms, 1), pos: [0, 0.45 * ms, 0], scale: [1.14, 0.88, 1.1], color: 0xffffff, aoBottom: 0.62, aoTop: 1.16 },
    { geo: new THREE.IcosahedronGeometry(1.38 * ms, 1), pos: [-1.12 * ms, -0.15 * ms, 0.55 * ms], scale: [1.05, 0.82, 1.0], color: 0xeef7e4, aoBottom: 0.6, aoTop: 1.1 },
    { geo: new THREE.IcosahedronGeometry(1.35 * ms, 1), pos: [1.08 * ms, -0.05 * ms, -0.48 * ms], scale: [1.04, 0.84, 1.02], color: 0xf7faeb, aoBottom: 0.62, aoTop: 1.14 },
    { geo: new THREE.IcosahedronGeometry(1.18 * ms, 1), pos: [0.18 * ms, 1.25 * ms, 0.16 * ms], scale: [1.02, 0.78, 1.0], color: 0xffffff, aoBottom: 0.82, aoTop: 1.2 },
  ]);
}

export function createStylizedConiferCrownGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.ConeGeometry(2.35 * ms, 2.55 * ms, 7), pos: [0, -0.45 * ms, 0], rot: [0, 0, 0], color: 0xd8ead8, aoBottom: 0.58, aoTop: 1.02 },
    { geo: new THREE.ConeGeometry(1.85 * ms, 2.35 * ms, 7), pos: [0, 0.95 * ms, 0], rot: [0, Math.PI / 7, 0], color: 0xecf7e8, aoBottom: 0.68, aoTop: 1.08 },
    { geo: new THREE.ConeGeometry(1.22 * ms, 2.05 * ms, 7), pos: [0, 2.25 * ms, 0], rot: [0, 0.25, 0], color: 0xffffff, aoBottom: 0.82, aoTop: 1.18 },
  ]);
}

export function createStylizedFlaredTrunkGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.CylinderGeometry(0.28 * ms, 0.48 * ms, 3.0 * ms, 6), pos: [0, 0, 0], color: 0xffffff, aoBottom: 0.64, aoTop: 1.04 },
    { geo: new THREE.ConeGeometry(0.76 * ms, 1.05 * ms, 6), pos: [0, -0.98 * ms, 0], color: 0xe6d8c8, aoBottom: 0.56, aoTop: 0.9 },
    { geo: new THREE.CylinderGeometry(0.11 * ms, 0.19 * ms, 1.2 * ms, 5), pos: [0.35 * ms, 0.65 * ms, 0.12 * ms], rot: [0.15, 0, -0.68], color: 0xf4eadf, aoBottom: 0.72, aoTop: 1.0 },
  ]);
}

export function createStylizedOrchardBushGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.IcosahedronGeometry(1.22 * ms, 1), pos: [0, 0.25 * ms, 0], scale: [1.18, 0.78, 1.12], color: 0xffffff, aoBottom: 0.62, aoTop: 1.14 },
    { geo: new THREE.IcosahedronGeometry(0.86 * ms, 1), pos: [-0.82 * ms, -0.08 * ms, 0.32 * ms], color: 0xecf5e1, aoBottom: 0.6, aoTop: 1.08 },
    { geo: new THREE.IcosahedronGeometry(0.82 * ms, 1), pos: [0.78 * ms, -0.06 * ms, -0.26 * ms], color: 0xf5faea, aoBottom: 0.6, aoTop: 1.1 },
  ]);
}

export function createStylizedBoulderClusterGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.DodecahedronGeometry(1.25 * ms, 0), pos: [0, 0.18 * ms, 0], scale: [1.15, 0.78, 0.96], rot: [0.2, 0.5, -0.15], color: 0xffffff, aoBottom: 0.58, aoTop: 1.12 },
    { geo: new THREE.DodecahedronGeometry(0.78 * ms, 0), pos: [0.95 * ms, -0.12 * ms, 0.45 * ms], scale: [1.05, 0.68, 1.0], rot: [-0.15, 1.3, 0.2], color: 0xe6e0d5, aoBottom: 0.56, aoTop: 1.06 },
  ]);
}

export function createStylizedCarGeo(ms = 1) {
  return mergeStylizedParts([
    // Chunky toy-style lower body (inherits instanceColor tint).
    { geo: new THREE.BoxGeometry(1.9 * ms, 0.78 * ms, 3.2 * ms), pos: [0, 0.02 * ms, 0], color: 0xffffff, aoBottom: 0.74, aoTop: 1.08 },
    // Rounded-feeling upper cabin.
    { geo: new THREE.BoxGeometry(1.56 * ms, 0.62 * ms, 1.72 * ms), pos: [0, 0.68 * ms, -0.15 * ms], color: 0xe8f4ff, aoBottom: 0.85, aoTop: 1.12 },
    // Bright roof cap.
    { geo: new THREE.BoxGeometry(1.42 * ms, 0.16 * ms, 1.56 * ms), pos: [0, 1.02 * ms, -0.15 * ms], color: 0xffffff, aoBottom: 0.95, aoTop: 1.14 },
    // Four chunky dark wheels protruding slightly from corners.
    { geo: new THREE.CylinderGeometry(0.36 * ms, 0.36 * ms, 0.26 * ms, 8), pos: [-0.92 * ms, -0.32 * ms, 0.95 * ms], rot: [0, 0, Math.PI / 2], color: 0x262d36, aoBottom: 0.7, aoTop: 0.9 },
    { geo: new THREE.CylinderGeometry(0.36 * ms, 0.36 * ms, 0.26 * ms, 8), pos: [0.92 * ms, -0.32 * ms, 0.95 * ms], rot: [0, 0, Math.PI / 2], color: 0x262d36, aoBottom: 0.7, aoTop: 0.9 },
    { geo: new THREE.CylinderGeometry(0.36 * ms, 0.36 * ms, 0.26 * ms, 8), pos: [-0.92 * ms, -0.32 * ms, -0.95 * ms], rot: [0, 0, Math.PI / 2], color: 0x262d36, aoBottom: 0.7, aoTop: 0.9 },
    { geo: new THREE.CylinderGeometry(0.36 * ms, 0.36 * ms, 0.26 * ms, 8), pos: [0.92 * ms, -0.32 * ms, -0.95 * ms], rot: [0, 0, Math.PI / 2], color: 0x262d36, aoBottom: 0.7, aoTop: 0.9 },
  ]);
}

export function createStylizedBoatGeo(ms = 1) {
  return mergeStylizedParts([
    // Flared wooden/white hull.
    { geo: new THREE.CylinderGeometry(0.85 * ms, 0.55 * ms, 0.65 * ms, 6), pos: [0, -0.25 * ms, 0], scale: [0.85, 1.0, 2.05], color: 0xc27a40, aoBottom: 0.65, aoTop: 1.05 },
    // Mast.
    { geo: new THREE.CylinderGeometry(0.08 * ms, 0.1 * ms, 3.0 * ms, 6), pos: [0, 1.25 * ms, -0.1 * ms], color: 0x6b4222, aoBottom: 0.78, aoTop: 1.05 },
    // Crisp billowing triangular sail.
    { geo: new THREE.ConeGeometry(1.05 * ms, 2.55 * ms, 3), pos: [0, 1.48 * ms, 0.38 * ms], rot: [0.16, 0, 0], scale: [0.35, 1.0, 1.05], color: 0xfffaf0, aoBottom: 0.88, aoTop: 1.12 },
    // Tiny royal pennant at mast top.
    { geo: new THREE.ConeGeometry(0.24 * ms, 0.75 * ms, 4), pos: [0.32 * ms, 2.68 * ms, -0.1 * ms], rot: [0, 0, -Math.PI / 2], color: 0xd9383a, aoBottom: 0.9, aoTop: 1.15 },
  ]);
}

export function createStylizedSolarPanelGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.CylinderGeometry(0.16 * ms, 0.2 * ms, 1.05 * ms, 6), pos: [0, -0.45 * ms, 0], color: 0x94a3b8, aoBottom: 0.65, aoTop: 1.0 },
    { geo: new THREE.BoxGeometry(2.96 * ms, 0.18 * ms, 1.96 * ms), pos: [0, 0.08 * ms, 0], color: 0xcbd5e1, aoBottom: 0.78, aoTop: 1.08 },
    { geo: new THREE.BoxGeometry(2.72 * ms, 0.2 * ms, 1.72 * ms), pos: [0, 0.12 * ms, 0], color: 0x1d4ed8, aoBottom: 0.86, aoTop: 1.18 },
  ]);
}

export function createStylizedReedClusterGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.CylinderGeometry(0.06 * ms, 0.12 * ms, 1.8 * ms, 5), pos: [0, 0, 0], rot: [0.08, 0, 0.1], color: 0xffffff, aoBottom: 0.58, aoTop: 1.12 },
    { geo: new THREE.CylinderGeometry(0.06 * ms, 0.12 * ms, 1.5 * ms, 5), pos: [-0.22 * ms, -0.15 * ms, 0.12 * ms], rot: [-0.14, 0.5, 0.24], color: 0xebf5d8, aoBottom: 0.58, aoTop: 1.08 },
    { geo: new THREE.CylinderGeometry(0.06 * ms, 0.11 * ms, 1.65 * ms, 5), pos: [0.22 * ms, -0.08 * ms, -0.14 * ms], rot: [0.16, -0.4, -0.22], color: 0xf4fae6, aoBottom: 0.58, aoTop: 1.1 },
    // Warm brown cattail head.
    { geo: new THREE.CylinderGeometry(0.11 * ms, 0.11 * ms, 0.42 * ms, 6), pos: [-0.08 * ms, 0.76 * ms, -0.06 * ms], color: 0x7c4a28, aoBottom: 0.78, aoTop: 1.05 },
  ]);
}

export function createStylizedTombstoneGeo(ms = 1) {
  return mergeStylizedParts([
    { geo: new THREE.BoxGeometry(0.76 * ms, 0.26 * ms, 0.46 * ms), pos: [0, -0.58 * ms, 0], color: 0xbcb6ac, aoBottom: 0.62, aoTop: 0.96 },
    { geo: new THREE.BoxGeometry(0.56 * ms, 1.02 * ms, 0.26 * ms), pos: [0, 0.05 * ms, 0], color: 0xded9d0, aoBottom: 0.78, aoTop: 1.08 },
    { geo: new THREE.CylinderGeometry(0.28 * ms, 0.28 * ms, 0.26 * ms, 8), pos: [0, 0.56 * ms, 0], rot: [Math.PI / 2, 0, 0], color: 0xe6e1d8, aoBottom: 0.92, aoTop: 1.14 },
  ]);
}

// ---------- Hand-Painted Stylized Procedural Textures & Material Kit ----------

function makeCanvas(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return { cv, ctx: cv.getContext('2d') };
}

function finalizeTexture(cv, { srgb = true, repeat = [1, 1] } = {}) {
  const tex = new THREE.CanvasTexture(cv);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.userData = { sharedStyle: true };
  tex.needsUpdate = true;
  return tex;
}

function buildAshlarStoneTexture(baseHex, darkHex, hiHex, mossProb = 0.22) {
  const { cv, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, 128, 128);
  const rows = 4;
  const rh = 128 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 3;
    const cw = 128 / cols;
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + off + 2;
      const by = r * rh + 2;
      const bw = cw - 4;
      const bh = rh - 4;
      const n = detRand(c + 5, r + 9, 17);
      const grad = ctx.createLinearGradient(0, by, 0, by + bh);
      grad.addColorStop(0, hiHex);
      grad.addColorStop(0.26, baseHex);
      grad.addColorStop(0.84, baseHex);
      grad.addColorStop(1, darkHex);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);
      // Hand-painted tonal variation per block.
      ctx.fillStyle = n > 0.5 ? `rgba(255,244,218,${(n - 0.5) * 0.22})` : `rgba(36,28,22,${(0.5 - n) * 0.22})`;
      ctx.fillRect(bx, by, bw, bh);
      // Crisp top highlight bevel.
      ctx.fillStyle = 'rgba(255,248,230,0.34)';
      ctx.fillRect(bx + 1, by + 1, bw - 2, 2);
      // Subtle moss fleck tucked on mortar corners.
      if (n < mossProb) {
        ctx.fillStyle = 'rgba(72,126,52,0.52)';
        ctx.fillRect(bx + 2, by + bh - 5, 7 + (n * 18), 4);
      }
    }
  }
  return finalizeTexture(cv, { srgb: true, repeat: [1, 1] });
}

function buildPlankWoodTexture(baseHex, grainHex, hiHex) {
  const { cv, ctx } = makeCanvas(128, 128);
  const planks = 4;
  const ph = 128 / planks;
  for (let p = 0; p < planks; p++) {
    const y = p * ph;
    const n = detRand(p, 11, 29);
    const grad = ctx.createLinearGradient(0, y, 0, y + ph);
    grad.addColorStop(0, hiHex);
    grad.addColorStop(0.18, baseHex);
    grad.addColorStop(0.85, baseHex);
    grad.addColorStop(1, grainHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 128, ph);
    ctx.fillStyle = n > 0.5 ? 'rgba(255,232,190,0.1)' : 'rgba(42,22,10,0.14)';
    ctx.fillRect(0, y, 128, ph);
    // Painted grain streaks.
    ctx.fillStyle = 'rgba(54,28,12,0.22)';
    for (let s = 0; s < 5; s++) {
      const sy = y + 5 + detRand(p, s, 43) * (ph - 10);
      ctx.fillRect(0, sy, 128, 1.5);
    }
    // Seam line & tiny forged iron nail heads.
    ctx.fillStyle = grainHex;
    ctx.fillRect(0, y + ph - 2, 128, 2);
    ctx.fillStyle = '#382a22';
    ctx.fillRect(10, y + 7, 3, 3);
    ctx.fillRect(10, y + ph - 10, 3, 3);
    ctx.fillRect(114, y + 7, 3, 3);
    ctx.fillRect(114, y + ph - 10, 3, 3);
  }
  return finalizeTexture(cv, { srgb: true, repeat: [1, 1] });
}

function buildShingleRoofTexture(baseHex, darkHex, hiHex) {
  const { cv, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, 128, 128);
  const rows = 5;
  const cols = 4;
  const rh = 128 / rows;
  const cw = 128 / cols;
  for (let r = rows - 1; r >= 0; r--) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const cx = c * cw + off + cw * 0.5;
      const topY = r * rh;
      const botY = topY + rh + 5;
      const n = detRand(c + 3, r + 7, 53);
      // Drop shadow cast below overlapping tile.
      ctx.fillStyle = 'rgba(20,12,8,0.34)';
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.48, topY);
      ctx.lineTo(cx + cw * 0.48, topY);
      ctx.lineTo(cx + cw * 0.48, botY - 2);
      ctx.quadraticCurveTo(cx, botY + 6, cx - cw * 0.48, botY - 2);
      ctx.closePath();
      ctx.fill();

      // Scalloped tile body.
      const grad = ctx.createLinearGradient(0, topY, 0, botY);
      grad.addColorStop(0, hiHex);
      grad.addColorStop(0.32, baseHex);
      grad.addColorStop(1, darkHex);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.46, topY);
      ctx.lineTo(cx + cw * 0.46, topY);
      ctx.lineTo(cx + cw * 0.46, botY - 4);
      ctx.quadraticCurveTo(cx, botY + 3, cx - cw * 0.46, botY - 4);
      ctx.closePath();
      ctx.fill();

      if (n > 0.55) {
        ctx.fillStyle = `rgba(255,244,210,${(n - 0.5) * 0.25})`;
        ctx.fill();
      }
    }
  }
  return finalizeTexture(cv, { srgb: true, repeat: [1, 1] });
}

function buildStuccoTexture() {
  const { cv, ctx } = makeCanvas(128, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#f8f2e4');
  grad.addColorStop(0.7, '#eee3cc');
  grad.addColorStop(1, '#d6c6a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 160; i++) {
    const x = detRand(i, 1, 71) * 128;
    const y = detRand(i, 2, 73) * 128;
    const s = 4 + detRand(i, 3, 79) * 12;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,238,0.16)' : 'rgba(130,108,78,0.08)';
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(cv, { srgb: true, repeat: [1, 1] });
}

function buildFoliageTexture() {
  const { cv, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = '#cfdec2';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 95; i++) {
    const x = detRand(i, 3, 83) * 128;
    const y = detRand(i, 5, 89) * 128;
    const r = 6 + detRand(i, 7, 97) * 12;
    ctx.fillStyle = i % 3 === 0
      ? 'rgba(255,255,220,0.42)'
      : (i % 3 === 1 ? 'rgba(92,138,72,0.28)' : 'rgba(195,226,162,0.38)');
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(cv, { srgb: true, repeat: [1.5, 1.5] });
}

function buildWaterCausticTexture() {
  const { cv, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = '#25b8db';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(198,248,255,0.45)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 18; i++) {
    const x = detRand(i, 2, 101) * 128;
    const y = detRand(i, 4, 103) * 128;
    const r = 10 + detRand(i, 6, 107) * 18;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.55, detRand(i, 8, 109) * Math.PI, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finalizeTexture(cv, { srgb: true, repeat: [1, 1] });
}

function buildContactShadowTexture() {
  const { cv, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(18,14,10,0.58)');
  g.addColorStop(0.55, 'rgba(18,14,10,0.28)');
  g.addColorStop(1, 'rgba(18,14,10,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.userData = { sharedStyle: true };
  tex.needsUpdate = true;
  return tex;
}

function buildFacadeTexture(kind) {
  const { cv, ctx } = makeCanvas(128, 128);
  if (kind === 'commercial') {
    ctx.fillStyle = '#c8d6e6';
    ctx.fillRect(0, 0, 128, 128);
    const cols = 6;
    const rows = 5;
    const cw = 128 / cols;
    const rh = 128 / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#8fa4bc';
      ctx.fillRect(0, r * rh, 128, 4);
      for (let c = 0; c < cols; c++) {
        const lit = detRand(c + 2, r + 5, 131) > 0.68;
        const g = ctx.createLinearGradient(0, r * rh + 5, 0, (r + 1) * rh - 2);
        g.addColorStop(0, lit ? '#fef08a' : '#7dd3fc');
        g.addColorStop(1, lit ? '#f59e0b' : '#1d4ed8');
        ctx.fillStyle = g;
        ctx.fillRect(c * cw + 2.5, r * rh + 5, cw - 5, rh - 8);
      }
    }
  } else if (kind === 'school') {
    ctx.fillStyle = '#f2e4c8';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#d4b48a';
    ctx.fillRect(0, 108, 128, 20);
    for (let r = 0; r < 3; r++) {
      const y = r * 36 + 6;
      ctx.fillStyle = '#c86f4c';
      ctx.fillRect(0, y - 4, 128, 3);
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = '#5c3d22';
        ctx.fillRect(c * 32 + 4, y + 3, 24, 22);
        ctx.fillStyle = detRand(c, r, 137) > 0.6 ? '#fde68a' : '#7dd3fc';
        ctx.fillRect(c * 32 + 6, y + 5, 20, 18);
      }
    }
  } else if (kind === 'industrial') {
    ctx.fillStyle = '#8d9cae';
    ctx.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? '#768598' : '#a4b2c2';
      ctx.fillRect(x, 0, 4, 128);
    }
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 24, 128, 16);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(0, 27, 128, 10);
    ctx.fillStyle = '#eab308';
    for (let x = 0; x < 128; x += 16) ctx.fillRect(x, 118, 8, 10);
  } else if (kind === 'hut') {
    // Cozy timber log-cabin walls with glowing lantern windows.
    for (let y = 0; y < 128; y += 16) {
      const g = ctx.createLinearGradient(0, y, 0, y + 16);
      g.addColorStop(0, '#be8448');
      g.addColorStop(0.5, '#925d2e');
      g.addColorStop(1, '#583418');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, 128, 16);
    }
    for (const wx of [22, 78]) {
      ctx.fillStyle = '#472811';
      ctx.fillRect(wx, 44, 28, 30);
      ctx.fillStyle = '#fcd34d';
      ctx.fillRect(wx + 3, 47, 22, 24);
      ctx.fillStyle = '#472811';
      ctx.fillRect(wx + 13, 47, 2, 24);
      ctx.fillRect(wx + 3, 58, 22, 2);
    }
  } else if (kind === 'temple') {
    ctx.fillStyle = '#b92b27';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, 128, 12);
    ctx.fillRect(0, 104, 128, 6);
    ctx.fillStyle = '#d8cdb8';
    ctx.fillRect(0, 110, 128, 18);
    for (let x = 0; x < 128; x += 32) {
      ctx.fillStyle = '#8b1a18';
      ctx.fillRect(x, 12, 8, 92);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 12, 34, 16, 44);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(x + 15, 38, 10, 36);
    }
  } else {
    // standard: warm cream stucco + chunky wooden framed glowing windows + stone base band
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#f5ecd9');
    g.addColorStop(0.84, '#e6d7ba');
    g.addColorStop(1, '#c5b496');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#8c8376';
    ctx.fillRect(0, 112, 128, 16);
    const cols = 4;
    const rows = 3;
    const cw = 128 / cols;
    const rh = 108 / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#cbb795';
      ctx.fillRect(0, r * rh, 128, 3);
      for (let c = 0; c < cols; c++) {
        const lit = detRand(c + 4, r + 9, 149) > 0.62;
        const wx = c * cw + 6;
        const wy = r * rh + 8;
        ctx.fillStyle = '#5c3c22';
        ctx.fillRect(wx, wy, cw - 12, rh - 14);
        ctx.fillStyle = lit ? '#fde047' : '#5885af';
        ctx.fillRect(wx + 2.5, wy + 2.5, cw - 17, rh - 19);
      }
    }
  }
  return finalizeTexture(cv, { srgb: true, repeat: [0.075, 0.075] });
}

function tagShared(mat) {
  mat.userData = { ...(mat.userData || {}), sharedStyle: true };
  return mat;
}

/**
 * Create a reusable Clash Royale stylized material & texture kit.
 * Safe in headless Node environments (`document === undefined`).
 */
export function createClashStyleKit() {
  const hasDom = typeof document !== 'undefined';
  const textures = {};
  const facades = {};

  if (hasDom) {
    textures.stone          = buildAshlarStoneTexture('#a89e90', '#5e564c', '#c8beb0', 0.2);
    textures.stoneDark      = buildAshlarStoneTexture('#7d756b', '#474038', '#9e968b', 0.3);
    textures.wood           = buildPlankWoodTexture('#a86c39', '#5a3519', '#c98d52');
    textures.woodDark       = buildPlankWoodTexture('#6b4122', '#38200f', '#895831');
    textures.roofTerracotta = buildShingleRoofTexture('#c85234', '#7a2b18', '#e27452');
    textures.roofBlue       = buildShingleRoofTexture('#2f78bf', '#174270', '#55a0e3');
    textures.roofGold       = buildShingleRoofTexture('#dea328', '#8a5d10', '#f7cb56');
    textures.roofSlate      = buildShingleRoofTexture('#536884', '#2e3c50', '#758da8');
    textures.stucco         = buildStuccoTexture();
    textures.foliage        = buildFoliageTexture();
    textures.water          = buildWaterCausticTexture();
    textures.contactShadow  = buildContactShadowTexture();

    facades.standard   = buildFacadeTexture('standard');
    facades.commercial = buildFacadeTexture('commercial');
    facades.school     = buildFacadeTexture('school');
    facades.industrial = buildFacadeTexture('industrial');
    facades.hut        = buildFacadeTexture('hut');
    facades.temple     = buildFacadeTexture('temple');
  }

  const mats = {
    stone:          tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.stone || null, roughness: 0.82, metalness: 0.04, side: THREE.DoubleSide })),
    stoneDark:      tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.stoneDark || null, roughness: 0.88, metalness: 0.04, side: THREE.DoubleSide })),
    plinthStone:    tagShared(new THREE.MeshStandardMaterial({ color: 0xd8cfc2, map: textures.stoneDark || null, roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide })),
    plinthEarth:    tagShared(new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.earthMoss, roughness: 0.94, metalness: 0.0, flatShading: true })),
    wood:           tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.wood || null, roughness: 0.78, metalness: 0.03 })),
    woodDark:       tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.woodDark || null, roughness: 0.84, metalness: 0.03 })),
    stucco:         tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.stucco || null, roughness: 0.76, metalness: 0.02 })),
    roofTerracotta: tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.roofTerracotta || null, roughness: 0.68, metalness: 0.06, side: THREE.DoubleSide })),
    roofBlue:       tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.roofBlue || null, roughness: 0.62, metalness: 0.12, side: THREE.DoubleSide })),
    roofGold:       tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.roofGold || null, roughness: 0.42, metalness: 0.36, side: THREE.DoubleSide })),
    roofSlate:      tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.roofSlate || null, roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide })),
    foliage:        tagShared(new THREE.MeshStandardMaterial({ color: 0x3f9c3e, map: textures.foliage || null, roughness: 0.82, metalness: 0.02 })),
    foliageDark:    tagShared(new THREE.MeshStandardMaterial({ color: 0x266b33, map: textures.foliage || null, roughness: 0.84, metalness: 0.02 })),
    water:          tagShared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.water || null, roughness: 0.16, metalness: 0.18, transparent: true, opacity: 0.88 })),
    gold:           tagShared(new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.goldBurnished, roughness: 0.28, metalness: 0.64, emissive: 0x5c3c00, emissiveIntensity: 0.2 })),
    brass:          tagShared(new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.brassAntique, roughness: 0.34, metalness: 0.58 })),
    iron:           tagShared(new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.ironDark, roughness: 0.4, metalness: 0.56 })),
    crimson:        tagShared(new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.royalCrimson, roughness: 0.52, metalness: 0.08 })),
    cobalt:         tagShared(new THREE.MeshStandardMaterial({ color: CLASH_PALETTE.royalCobalt, roughness: 0.48, metalness: 0.12 })),
    glowWarm:       tagShared(new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffa822, emissiveIntensity: 0.92, roughness: 0.28 })),
    glowCyan:       tagShared(new THREE.MeshStandardMaterial({ color: 0xc2f0ff, emissive: 0x38bdf8, emissiveIntensity: 0.65, roughness: 0.22 })),
  };

  const contactShadowMat = tagShared(new THREE.MeshBasicMaterial({
    map: textures.contactShadow || null,
    color: 0x16120c,
    transparent: true,
    opacity: textures.contactShadow ? 0.85 : 0.28,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }));

  return {
    textures,
    facades,
    mats,
    contactShadowMat,
    dispose() {
      for (const m of Object.values(mats)) m.dispose?.();
      contactShadowMat.dispose?.();
      for (const t of Object.values(textures)) t.dispose?.();
      for (const t of Object.values(facades)) t.dispose?.();
    },
  };
}

const NATURAL_CLASSES = new Set(['tree', 'sacred_tree', 'rock', 'cave', 'cairn', 'peak', 'saddle', 'tomb']);
const FLUSH_WATER_CLASSES = new Set(['ford', 'waterfall', 'spring', 'heliport', 'parking', 'playground']);

/**
 * Ground and harmonize a placed point landmark with Clash Royale miniature
 * diorama polish:
 *   1) Anti-float tapered foundation skirt plunging below y=0 into steep slopes
 *   2) Non-pickable soft radial contact shadow disc hugging the base
 *   3) Soften harsh flatShading on organic/spherical parts while keeping rocks crisp
 */
export function polishClashLandmark(group, cls, ms = 1, styleKit = null) {
  if (!group || !styleKit) return group;

  // Harmonize shading on child meshes.
  group.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const gType = child.geometry?.type || '';
    if (child.material && !child.material.userData?.sharedStyle) {
      if (gType === 'SphereGeometry' || gType === 'IcosahedronGeometry' || gType === 'TorusGeometry') {
        if (child.material.flatShading) {
          child.material.flatShading = false;
          child.material.needsUpdate = true;
        }
      }
    }
  });

  if (FLUSH_WATER_CLASSES.has(cls)) return group;

  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return group;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rx = Math.max(1.2 * ms, Math.min(7.5 * ms, size.x * 0.56));
  const rz = Math.max(1.2 * ms, Math.min(7.5 * ms, size.z * 0.56));
  const rBase = Math.max(rx, rz);

  // Tapered octagonal diorama skirt plunging down below local y=0 so nothing floats on slopes.
  const skirtH = 2.0 * ms;
  const skirtMat = NATURAL_CLASSES.has(cls) ? styleKit.mats.plinthEarth : styleKit.mats.plinthStone;
  const skirtGeo = new THREE.CylinderGeometry(rBase * 0.94, rBase * 1.12, skirtH, 8);
  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  skirt.position.set(center.x, 0.2 * ms - skirtH * 0.5, center.z);
  skirt.scale.set(rx / rBase, 1, rz / rBase);
  skirt.receiveShadow = true;
  skirt.castShadow = false;
  skirt.userData.dioramaSkirt = true;
  group.add(skirt);

  // Soft radial contact shadow disc (non-pickable).
  if (styleKit.contactShadowMat) {
    const shGeo = new THREE.PlaneGeometry(rx * 2.55, rz * 2.55);
    const sh = new THREE.Mesh(shGeo, styleKit.contactShadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(center.x, 0.16 * ms, center.z);
    sh.renderOrder = 2;
    sh.raycast = () => {};
    sh.userData.contactShadow = true;
    group.add(sh);
  }

  return group;
}
