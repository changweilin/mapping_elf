import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import {
  decodeAndRenderVectorTile,
  isVectorTileMimeType,
  maybeGunzipBytes,
  parseMvtTile,
} from '../src/modules/vectorTileRenderer.js';

// Minimal MVT v2.1 protobuf encoder for test fixtures.
function encodeVarint(value) {
  let v = BigInt(value);
  if (v < 0n) v = BigInt.asUintN(64, v);
  const out = [];
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
  return out;
}

function encodeZigzag(value) {
  const n = BigInt(value);
  return BigInt.asUintN(64, (n << 1n) ^ (n >> 63n));
}

function encodeTag(field, wireType) {
  return encodeVarint((field << 3) | wireType);
}

function encodeBytes(field, data) {
  return [...encodeTag(field, 2), ...encodeVarint(data.length), ...data];
}

function encodeString(field, str) {
  const buf = Buffer.from(str, 'utf8');
  return encodeBytes(field, [...buf]);
}

function encodePackedU32(field, ints) {
  const body = [];
  for (const n of ints) body.push(...encodeVarint(n >>> 0));
  return encodeBytes(field, body);
}

function encodeValue(val) {
  if (typeof val === 'string') return encodeString(1, val);
  if (typeof val === 'boolean') return [...encodeTag(7, 0), ...encodeVarint(val ? 1 : 0)];
  if (val && typeof val === 'object' && val.type === 'float') {
    const b = Buffer.alloc(4);
    b.writeFloatLE(val.v, 0);
    return [...encodeTag(2, 5), ...b];
  }
  if (val && typeof val === 'object' && val.type === 'double') {
    const b = Buffer.alloc(8);
    b.writeDoubleLE(val.v, 0);
    return [...encodeTag(3, 1), ...b];
  }
  if (val && typeof val === 'object' && val.type === 'uint') {
    return [...encodeTag(5, 0), ...encodeVarint(val.v)];
  }
  if (val && typeof val === 'object' && val.type === 'sint') {
    return [...encodeTag(6, 0), ...encodeVarint(encodeZigzag(val.v))];
  }
  return [...encodeTag(4, 0), ...encodeVarint(val)];
}

function encodeCommand(id, count) {
  return ((count << 3) | (id & 0x07)) >>> 0;
}

function encodePointGeom(points) {
  const cmds = [encodeCommand(1, points.length)];
  let cx = 0;
  let cy = 0;
  for (const [x, y] of points) {
    cmds.push(Number(encodeZigzag(x - cx)), Number(encodeZigzag(y - cy)));
    cx = x;
    cy = y;
  }
  return cmds;
}

function encodeLineGeom(coords) {
  const cmds = [encodeCommand(1, 1)];
  let cx = 0;
  let cy = 0;
  cmds.push(Number(encodeZigzag(coords[0][0] - cx)), Number(encodeZigzag(coords[0][1] - cy)));
  cx = coords[0][0];
  cy = coords[0][1];
  cmds.push(encodeCommand(2, coords.length - 1));
  for (let i = 1; i < coords.length; i++) {
    cmds.push(Number(encodeZigzag(coords[i][0] - cx)), Number(encodeZigzag(coords[i][1] - cy)));
    cx = coords[i][0];
    cy = coords[i][1];
  }
  return cmds;
}

function encodePolygonGeom(rings) {
  const cmds = [];
  let cx = 0;
  let cy = 0;
  for (const ring of rings) {
    cmds.push(encodeCommand(1, 1));
    cmds.push(Number(encodeZigzag(ring[0][0] - cx)), Number(encodeZigzag(ring[0][1] - cy)));
    cx = ring[0][0];
    cy = ring[0][1];
    cmds.push(encodeCommand(2, ring.length - 1));
    for (let i = 1; i < ring.length; i++) {
      cmds.push(Number(encodeZigzag(ring[i][0] - cx)), Number(encodeZigzag(ring[i][1] - cy)));
      cx = ring[i][0];
      cy = ring[i][1];
    }
    cmds.push(encodeCommand(7, 1));
  }
  return cmds;
}

function encodeLayer({ name, extent = 4096, version = 2, features }) {
  const keys = [];
  const keyMap = new Map();
  const values = [];
  const encodedFeatures = [];

  for (const feat of features) {
    const tagInts = [];
    for (const [k, v] of Object.entries(feat.properties || {})) {
      if (!keyMap.has(k)) {
        keyMap.set(k, keys.length);
        keys.push(k);
      }
      tagInts.push(keyMap.get(k), values.length);
      values.push(v);
    }
    const fBytes = [
      ...(feat.id != null ? [...encodeTag(1, 0), ...encodeVarint(feat.id)] : []),
      ...(tagInts.length ? encodePackedU32(2, tagInts) : []),
      ...encodeTag(3, 0), ...encodeVarint(feat.type),
      ...encodePackedU32(4, feat.geometry),
    ];
    encodedFeatures.push(...encodeBytes(2, fBytes));
  }

  const layerBytes = [
    ...encodeString(1, name),
    ...encodedFeatures,
    ...keys.flatMap((k) => encodeString(3, k)),
    ...values.flatMap((v) => encodeBytes(4, encodeValue(v))),
    ...encodeTag(5, 0), ...encodeVarint(extent),
    ...encodeTag(15, 0), ...encodeVarint(version),
  ];
  return encodeBytes(3, layerBytes);
}

function buildSampleTile() {
  const bytes = [
    ...encodeLayer({
      name: 'water',
      features: [{
        id: 1,
        type: 3,
        properties: { class: 'lake' },
        geometry: encodePolygonGeom([
          // Outer ring CW
          [[200, 200], [1800, 200], [1800, 1800], [200, 1800]],
          // Inner hole ring CCW
          [[700, 700], [700, 1300], [1300, 1300], [1300, 700]],
        ]),
      }],
    }),
    ...encodeLayer({
      name: 'contour',
      features: [{
        id: 2,
        type: 2,
        properties: { ele: 3200, nth_line: 5 },
        geometry: encodeLineGeom([[0, 2200], [1500, 2400], [4096, 2100]]),
      }],
    }),
    ...encodeLayer({
      name: 'transportation',
      features: [{
        id: 3,
        type: 2,
        properties: { class: 'path', name: '雪山主峰步道' },
        geometry: encodeLineGeom([[400, 3600], [2000, 2000], [3200, 1200]]),
      }],
    }),
    ...encodeLayer({
      name: 'mountain_peak',
      features: [{
        id: 4,
        type: 1,
        properties: {
          name: '雪山主峰',
          ele: 3886,
          score_f: { type: 'float', v: 1.5 },
          score_d: { type: 'double', v: 2.25 },
          u_id: { type: 'uint', v: 99 },
          s_delta: { type: 'sint', v: -42 },
          major: true,
        },
        geometry: encodePointGeom([[3200, 1200]]),
      }],
    }),
    ...encodeLayer({
      name: 'custom_unknown',
      features: [{
        id: 5,
        type: 2,
        properties: { tag: 'custom' },
        geometry: encodeLineGeom([[100, 100], [500, 500]]),
      }],
    }),
  ];
  return new Uint8Array(bytes);
}

function makeMockCanvas() {
  const ops = [];
  const fills = [];
  const dashes = [];
  const texts = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    lineJoin: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    setTransform(...args) { ops.push(['setTransform', ...args]); },
    fillRect(...args) {
      fills.push(this.fillStyle);
      ops.push(['fillRect', ...args, this.fillStyle]);
    },
    beginPath() { ops.push(['beginPath']); },
    moveTo(x, y) { ops.push(['moveTo', x, y]); },
    lineTo(x, y) { ops.push(['lineTo', x, y]); },
    closePath() { ops.push(['closePath']); },
    arc(...args) { ops.push(['arc', ...args]); },
    fill(rule) { ops.push(['fill', rule, this.fillStyle]); },
    stroke() { ops.push(['stroke', this.strokeStyle, this.lineWidth]); },
    setLineDash(d) { dashes.push([...d]); },
    save() { ops.push(['save']); },
    restore() { ops.push(['restore']); },
    measureText(text) { return { width: String(text).length * 6 }; },
    strokeText(text, x, y) { ops.push(['strokeText', text, x, y]); },
    fillText(text, x, y) {
      texts.push(text);
      ops.push(['fillText', text, x, y]);
    },
  };
  return {
    width: 0,
    height: 0,
    style: {},
    ops,
    fills,
    dashes,
    texts,
    getContext(kind) {
      return kind === '2d' ? ctx : null;
    },
  };
}

// 1. MIME helper
assert.equal(isVectorTileMimeType('application/x-protobuf'), true);
assert.equal(isVectorTileMimeType('application/vnd.mapbox-vector-tile'), true);
assert.equal(isVectorTileMimeType('image/png'), false);

// 2. Parse raw MVT v2.1 fixture
const rawPbf = buildSampleTile();
const parsed = parseMvtTile(rawPbf);
assert.equal(parsed.layers.length, 5);
assert.deepEqual(
  parsed.layers.map((l) => l.name),
  ['water', 'contour', 'transportation', 'mountain_peak', 'custom_unknown'],
);
assert.equal(parsed.byName.water.extent, 4096);
assert.equal(parsed.byName.water.features[0].type, 3);
assert.equal(parsed.byName.water.features[0].geometry.length, 2, 'water polygon should preserve outer + hole ring');
assert.equal(parsed.byName.water.features[0].properties.class, 'lake');

const peakProps = parsed.byName.mountain_peak.features[0].properties;
assert.equal(peakProps.name, '雪山主峰');
assert.equal(peakProps.ele, 3886);
assert.equal(peakProps.score_f, 1.5);
assert.equal(peakProps.score_d, 2.25);
assert.equal(peakProps.u_id, 99);
assert.equal(peakProps.s_delta, -42);
assert.equal(peakProps.major, true);
assert.deepEqual(parsed.byName.mountain_peak.features[0].geometry, [[[3200, 1200]]]);

// 3. Robustness on truncated / malformed bytes (must not throw or hang)
const truncated = parseMvtTile(rawPbf.subarray(0, 13));
assert.ok(Array.isArray(truncated.layers));
const garbage = parseMvtTile(new Uint8Array([0xff, 0xff, 0x07, 0x0f, 0x99]));
assert.deepEqual(garbage.layers, []);

// 4. Render raw base64 (dark) and gzipped dataUrl (light)
const rawBase64 = Buffer.from(rawPbf).toString('base64');
const darkCanvas = makeMockCanvas();
const darkStats = await decodeAndRenderVectorTile(rawBase64, darkCanvas, {
  size: 256,
  pixelRatio: 2,
  theme: 'dark',
  zoom: 14,
});
assert.equal(darkCanvas.width, 512);
assert.equal(darkCanvas.height, 512);
assert.equal(darkStats.layerCount, 5);
assert.equal(darkStats.featureCount, 5);
assert.equal(darkStats.drawnFeatures, 5);
assert.ok(darkCanvas.dashes.some((d) => d.length === 2 && d[0] === 3 && d[1] === 3), 'path road should draw dashed line');
assert.ok(darkCanvas.texts.some((t) => t.includes('雪山主峰')), 'peak label should render');
assert.ok(darkCanvas.texts.some((t) => t.includes('雪山主峰步道')), 'trail label should render');
assert.ok(darkCanvas.texts.some((t) => t === '3200'), 'index contour elevation label should render');

const gzipped = zlib.gzipSync(Buffer.from(rawPbf));
const gzippedDataUrl = `data:application/x-protobuf;base64,${gzipped.toString('base64')}`;
const lightCanvas = makeMockCanvas();
const lightStats = await decodeAndRenderVectorTile(gzippedDataUrl, lightCanvas, {
  size: 256,
  pixelRatio: 1,
  theme: 'light',
  zoom: 14,
});
assert.equal(lightStats.drawnFeatures, 5);
assert.notEqual(darkCanvas.fills[0], lightCanvas.fills[0], 'dark and light background palettes must differ');

// 5. Gzip bomb / max-size enforcement
const oversizedGzip = zlib.gzipSync(Buffer.alloc(1024));
await assert.rejects(
  () => maybeGunzipBytes(new Uint8Array(oversizedGzip), 256),
  /maximum decompressed size/,
);

console.log('vector-tile-renderer check ok');
