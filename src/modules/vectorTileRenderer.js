/**
 * Pure-ESM Mapbox Vector Tile (MVT v2.1) decoder & Canvas 2D renderer.
 * Zero runtime dependencies; intended to be lazy-loaded via dynamic import().
 */

export const MAX_VECTOR_TILE_BYTES = 16 * 1024 * 1024;

const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

export function isVectorTileMimeType(mimeType) {
  const lower = String(mimeType || '').toLowerCase();
  return lower.includes('protobuf') || lower.includes('mvt') || lower.includes('pbf') || lower.includes('mapbox-vector-tile');
}

export function decodeBase64ToUint8Array(input) {
  const raw = String(input || '').trim();
  const base64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
  if (!base64) return new Uint8Array(0);
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  if (typeof globalThis.Buffer === 'function') {
    const buf = globalThis.Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  throw new Error('No base64 decoder available');
}

export async function maybeGunzipBytes(bytes, maxBytes = MAX_VECTOR_TILE_BYTES) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 2) {
    return bytes instanceof Uint8Array ? bytes : new Uint8Array(0);
  }
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    return bytes;
  }
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Gzip decompression is not supported in this runtime');
  }
  const stream = new DecompressionStream('gzip');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();

  const writePromise = writer.write(bytes)
    .then(() => writer.close())
    .catch((err) => {
      try { writer.abort(err); } catch (_) {}
      throw err;
    });

  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Vector tile exceeds maximum decompressed size');
        throw new Error('Vector tile exceeds maximum decompressed size');
      }
      chunks.push(value);
    }
    await writePromise;
  } catch (err) {
    try { await reader.cancel(); } catch (_) {}
    writePromise.catch(() => {});
    throw err;
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

class PbfReader {
  constructor(bytes, start = 0, end = bytes.length) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = start;
    this.end = Math.min(end, bytes.length);
  }

  hasMore() {
    return this.pos < this.end;
  }

  readVarintBigInt() {
    let result = 0n;
    let shift = 0n;
    while (this.pos < this.end && shift < 70n) {
      const b = this.bytes[this.pos++];
      result |= BigInt(b & 0x7f) << shift;
      if ((b & 0x80) === 0) return result;
      shift += 7n;
    }
    throw new Error('Truncated or invalid varint');
  }

  readVarintU32() {
    let result = 0;
    let shift = 0;
    while (this.pos < this.end && shift <= 35) {
      const b = this.bytes[this.pos++];
      if (shift < 28) {
        result |= (b & 0x7f) << shift;
      } else {
        result += (b & 0x7f) * (2 ** shift);
      }
      if ((b & 0x80) === 0) return result >>> 0;
      shift += 7;
    }
    throw new Error('Truncated or invalid u32 varint');
  }

  readVarintS32() {
    const u = this.readVarintU32();
    return (u >>> 1) ^ -(u & 1);
  }

  readVarintNumber() {
    const v = this.readVarintBigInt();
    return Number(BigInt.asIntN(64, v));
  }

  readVarintUintNumber() {
    const v = this.readVarintBigInt();
    return Number(BigInt.asUintN(64, v));
  }

  readVarintSintNumber() {
    const v = this.readVarintBigInt();
    const decoded = (v >> 1n) ^ -(v & 1n);
    return Number(BigInt.asIntN(64, decoded));
  }

  readFloat() {
    if (this.pos + 4 > this.end) throw new Error('Truncated float32');
    const v = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }

  readDouble() {
    if (this.pos + 8 > this.end) throw new Error('Truncated float64');
    const v = this.view.getFloat64(this.pos, true);
    this.pos += 8;
    return v;
  }

  readLengthDelimitedBounds() {
    const len = this.readVarintU32();
    if (this.pos + len > this.end) throw new Error('Truncated length-delimited field');
    const start = this.pos;
    this.pos += len;
    return { start, end: this.pos };
  }

  readString() {
    const { start, end } = this.readLengthDelimitedBounds();
    const slice = this.bytes.subarray(start, end);
    if (utf8Decoder) return utf8Decoder.decode(slice);
    let str = '';
    for (let i = 0; i < slice.length; i++) str += String.fromCharCode(slice[i]);
    return str;
  }

  skipField(wireType) {
    if (wireType === 0) {
      this.readVarintBigInt();
    } else if (wireType === 1) {
      if (this.pos + 8 > this.end) throw new Error('Truncated 64-bit field');
      this.pos += 8;
    } else if (wireType === 2) {
      const len = this.readVarintU32();
      if (this.pos + len > this.end) throw new Error('Truncated bytes field');
      this.pos += len;
    } else if (wireType === 5) {
      if (this.pos + 4 > this.end) throw new Error('Truncated 32-bit field');
      this.pos += 4;
    } else {
      throw new Error(`Unsupported protobuf wire type: ${wireType}`);
    }
  }
}

function readTagAndWire(reader) {
  const tag = reader.readVarintU32();
  return { field: tag >>> 3, wireType: tag & 0x07 };
}

function decodeValue(bytes, start, end) {
  const reader = new PbfReader(bytes, start, end);
  let value = null;
  while (reader.hasMore()) {
    const { field, wireType } = readTagAndWire(reader);
    if (field === 1 && wireType === 2) {
      value = reader.readString();
    } else if (field === 2 && wireType === 5) {
      value = reader.readFloat();
    } else if (field === 3 && wireType === 1) {
      value = reader.readDouble();
    } else if (field === 4 && wireType === 0) {
      value = reader.readVarintNumber();
    } else if (field === 5 && wireType === 0) {
      value = reader.readVarintUintNumber();
    } else if (field === 6 && wireType === 0) {
      value = reader.readVarintSintNumber();
    } else if (field === 7 && wireType === 0) {
      value = reader.readVarintBigInt() !== 0n;
    } else {
      reader.skipField(wireType);
    }
  }
  return value;
}

function decodeGeometryCommands(rawCommands) {
  const rings = [];
  let current = null;
  let x = 0;
  let y = 0;
  let i = 0;
  const len = rawCommands.length;

  while (i < len) {
    const cmdInt = rawCommands[i++] >>> 0;
    const cmdId = cmdInt & 0x07;
    const count = cmdInt >>> 3;
    if (cmdId === 1) {
      // MoveTo
      for (let c = 0; c < count; c++) {
        if (i + 1 >= len) return rings;
        const dx = rawCommands[i++];
        const dy = rawCommands[i++];
        x += (dx >>> 1) ^ -(dx & 1);
        y += (dy >>> 1) ^ -(dy & 1);
        if (current && current.length > 0) rings.push(current);
        current = [[x, y]];
      }
    } else if (cmdId === 2) {
      // LineTo
      if (!current) current = [[x, y]];
      for (let c = 0; c < count; c++) {
        if (i + 1 >= len) return rings;
        const dx = rawCommands[i++];
        const dy = rawCommands[i++];
        x += (dx >>> 1) ^ -(dx & 1);
        y += (dy >>> 1) ^ -(dy & 1);
        current.push([x, y]);
      }
    } else if (cmdId === 7) {
      // ClosePath
      for (let c = 0; c < count; c++) {
        if (current && current.length > 0) {
          const first = current[0];
          const last = current[current.length - 1];
          if (last[0] !== first[0] || last[1] !== first[1]) {
            current.push([first[0], first[1]]);
          }
          rings.push(current);
          current = null;
        }
      }
    } else {
      break;
    }
  }
  if (current && current.length > 0) rings.push(current);
  return rings;
}

function decodeFeature(bytes, start, end, keys, values) {
  const reader = new PbfReader(bytes, start, end);
  let id = null;
  let type = 0;
  const tagInts = [];
  const geomInts = [];

  while (reader.hasMore()) {
    const { field, wireType } = readTagAndWire(reader);
    if (field === 1 && wireType === 0) {
      id = reader.readVarintUintNumber();
    } else if (field === 2) {
      if (wireType === 2) {
        const bounds = reader.readLengthDelimitedBounds();
        const sub = new PbfReader(bytes, bounds.start, bounds.end);
        while (sub.hasMore()) tagInts.push(sub.readVarintU32());
      } else if (wireType === 0) {
        tagInts.push(reader.readVarintU32());
      } else {
        reader.skipField(wireType);
      }
    } else if (field === 3 && wireType === 0) {
      type = reader.readVarintU32();
    } else if (field === 4) {
      if (wireType === 2) {
        const bounds = reader.readLengthDelimitedBounds();
        const sub = new PbfReader(bytes, bounds.start, bounds.end);
        while (sub.hasMore()) geomInts.push(sub.readVarintU32());
      } else if (wireType === 0) {
        geomInts.push(reader.readVarintU32());
      } else {
        reader.skipField(wireType);
      }
    } else {
      reader.skipField(wireType);
    }
  }

  const properties = {};
  for (let i = 0; i + 1 < tagInts.length; i += 2) {
    const keyIdx = tagInts[i];
    const valIdx = tagInts[i + 1];
    if (keyIdx < keys.length && valIdx < values.length) {
      properties[keys[keyIdx]] = values[valIdx];
    }
  }

  return {
    id,
    type,
    properties,
    geometry: decodeGeometryCommands(geomInts),
  };
}

function decodeLayer(bytes, start, end) {
  const reader = new PbfReader(bytes, start, end);
  let name = '';
  let extent = 4096;
  let version = 1;
  const keys = [];
  const values = [];
  const rawFeatures = [];

  while (reader.hasMore()) {
    const { field, wireType } = readTagAndWire(reader);
    if (field === 1 && wireType === 2) {
      name = reader.readString();
    } else if (field === 2 && wireType === 2) {
      rawFeatures.push(reader.readLengthDelimitedBounds());
    } else if (field === 3 && wireType === 2) {
      keys.push(reader.readString());
    } else if (field === 4 && wireType === 2) {
      const bounds = reader.readLengthDelimitedBounds();
      values.push(decodeValue(bytes, bounds.start, bounds.end));
    } else if (field === 5 && wireType === 0) {
      const parsedExtent = reader.readVarintU32();
      if (parsedExtent > 0) extent = parsedExtent;
    } else if (field === 15 && wireType === 0) {
      version = reader.readVarintU32();
    } else {
      reader.skipField(wireType);
    }
  }

  const features = rawFeatures.map((bounds) => decodeFeature(bytes, bounds.start, bounds.end, keys, values));
  return { name, extent, version, features };
}

export function parseMvtTile(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : (input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(0));
  const layers = [];
  const byName = Object.create(null);
  if (bytes.length === 0) return { layers, byName };

  const reader = new PbfReader(bytes, 0, bytes.length);
  while (reader.hasMore()) {
    const prevPos = reader.pos;
    try {
      const { field, wireType } = readTagAndWire(reader);
      if (field === 3 && wireType === 2) {
        const bounds = reader.readLengthDelimitedBounds();
        const layer = decodeLayer(bytes, bounds.start, bounds.end);
        if (layer.name) {
          layers.push(layer);
          if (!byName[layer.name]) byName[layer.name] = layer;
        }
      } else {
        reader.skipField(wireType);
      }
    } catch (_) {
      break;
    }
    if (reader.pos <= prevPos) break;
  }

  return { layers, byName };
}

const PALETTES = {
  dark: {
    background: '#171c22',
    landcoverForest: '#1e2c24',
    landcoverGrass: '#222f24',
    landcoverRock: '#2a2e33',
    landcoverDefault: '#1e252c',
    park: '#1e3026',
    aeroway: '#282d35',
    water: '#16354f',
    waterStroke: '#214d70',
    waterway: '#2a6f9e',
    contourMinor: 'rgba(176, 152, 120, 0.24)',
    contourIndex: 'rgba(196, 168, 130, 0.48)',
    building: '#262d36',
    buildingStroke: '#343e4a',
    boundary: 'rgba(180, 150, 200, 0.45)',
    roadPath: '#c69967',
    roadTrack: '#9d8263',
    roadMinor: '#3e4752',
    roadSecondary: '#5b6673',
    roadPrimary: '#8d7a5a',
    roadTrunk: '#a87d4f',
    roadMotorway: '#c4834b',
    roadRail: '#6e7681',
    roadCasing: '#12161b',
    unknownFill: 'rgba(110, 150, 190, 0.16)',
    unknownStroke: 'rgba(130, 175, 215, 0.55)',
    peakMarker: '#e6b87a',
    labelText: '#e6ecf2',
    labelPeak: '#f2d399',
    labelWater: '#7ec4f2',
    labelContour: '#bfa682',
    labelHalo: 'rgba(14, 18, 22, 0.9)',
  },
  light: {
    background: '#f2efe9',
    landcoverForest: '#cfe0c3',
    landcoverGrass: '#dce8ce',
    landcoverRock: '#dedbd5',
    landcoverDefault: '#e4e2da',
    park: '#cbe2c0',
    aeroway: '#dcdad4',
    water: '#a5cfe8',
    waterStroke: '#7bb2d6',
    waterway: '#5d9ec9',
    contourMinor: 'rgba(145, 112, 74, 0.26)',
    contourIndex: 'rgba(132, 96, 56, 0.52)',
    building: '#d9d3c9',
    buildingStroke: '#bfb6a8',
    boundary: 'rgba(128, 86, 138, 0.45)',
    roadPath: '#b85c38',
    roadTrack: '#996b45',
    roadMinor: '#ffffff',
    roadSecondary: '#f9e7a2',
    roadPrimary: '#f5cb78',
    roadTrunk: '#f0a76a',
    roadMotorway: '#e88b5a',
    roadRail: '#6b7280',
    roadCasing: '#b0aba2',
    unknownFill: 'rgba(80, 125, 170, 0.14)',
    unknownStroke: 'rgba(60, 105, 150, 0.55)',
    peakMarker: '#8a4b1f',
    labelText: '#222831',
    labelPeak: '#6e3a16',
    labelWater: '#25638c',
    labelContour: '#7d5b37',
    labelHalo: 'rgba(255, 255, 255, 0.9)',
  },
};

const KNOWN_GROUPS = {
  landcover: 'landcover',
  landuse: 'landcover',
  park: 'park',
  earth: 'landcover',
  aeroway: 'aeroway',
  water: 'water',
  ocean: 'water',
  lake: 'water',
  waterway: 'waterway',
  river: 'waterway',
  stream: 'waterway',
  contour: 'contour',
  contours: 'contour',
  elevation: 'contour',
  building: 'building',
  buildings: 'building',
  boundary: 'boundary',
  admin: 'boundary',
  roads: 'road',
  transportation: 'road',
  road: 'road',
  trail: 'road',
  trails: 'road',
  mountain_peak: 'peak',
  peak: 'peak',
  peaks: 'peak',
  place: 'label',
  places: 'label',
  poi: 'label',
  transportation_name: 'road_label',
  water_name: 'water_label',
};

function classifyLayer(name) {
  const lower = String(name || '').toLowerCase();
  return KNOWN_GROUPS[lower] || 'unknown';
}

function pickFeatureLabel(props, allowElevation = false) {
  if (!props || typeof props !== 'object') return '';
  const candidate = props['name:zh-Hant']
    ?? props['name:zh']
    ?? props.name
    ?? props['name:en']
    ?? (allowElevation ? (props.ele ?? props.elevation) : null);
  if (candidate === null || candidate === undefined) return '';
  return String(candidate).trim();
}

function getRoadStyle(props, palette, zoom) {
  const cls = String(props.class || props.subclass || props.highway || props.kind || '').toLowerCase();
  const zoomBoost = zoom >= 15 ? 1.25 : (zoom <= 11 ? 0.8 : 1);
  if (cls === 'motorway' || cls === 'motorway_link') {
    return { order: 6, color: palette.roadMotorway, width: 3.4 * zoomBoost, casing: true, dash: null };
  }
  if (cls === 'trunk' || cls === 'trunk_link') {
    return { order: 5, color: palette.roadTrunk, width: 2.8 * zoomBoost, casing: true, dash: null };
  }
  if (cls === 'primary' || cls === 'primary_link') {
    return { order: 4, color: palette.roadPrimary, width: 2.4 * zoomBoost, casing: true, dash: null };
  }
  if (cls === 'secondary' || cls === 'secondary_link' || cls === 'tertiary' || cls === 'tertiary_link') {
    return { order: 3, color: palette.roadSecondary, width: 1.9 * zoomBoost, casing: true, dash: null };
  }
  if (cls === 'rail' || cls === 'railway' || cls === 'transit') {
    return { order: 2, color: palette.roadRail, width: 1.3 * zoomBoost, casing: false, dash: [4, 4] };
  }
  if (cls === 'path' || cls === 'footway' || cls === 'track' || cls === 'trail' || cls === 'steps' || cls === 'bridleway') {
    const color = cls === 'track' ? palette.roadTrack : palette.roadPath;
    return { order: 1, color, width: (cls === 'track' ? 1.4 : 1.35) * zoomBoost, casing: false, dash: cls === 'track' ? [5, 3] : [3, 3] };
  }
  return { order: 1, color: palette.roadMinor, width: 1.2 * zoomBoost, casing: false, dash: null };
}

function getLandcoverFill(props, palette, group) {
  if (group === 'park') return palette.park;
  if (group === 'aeroway') return palette.aeroway;
  const cls = String(props.class || props.subclass || props.kind || '').toLowerCase();
  if (cls.includes('wood') || cls.includes('forest') || cls.includes('tree')) return palette.landcoverForest;
  if (cls.includes('grass') || cls.includes('meadow') || cls.includes('farmland') || cls.includes('park')) return palette.landcoverGrass;
  if (cls.includes('rock') || cls.includes('scree') || cls.includes('sand') || cls.includes('bare')) return palette.landcoverRock;
  return palette.landcoverDefault;
}

function traceRings(ctx, rings, scale, close = false) {
  ctx.beginPath();
  let moved = false;
  for (const ring of rings) {
    if (!ring || ring.length === 0) continue;
    ctx.moveTo(ring[0][0] * scale, ring[0][1] * scale);
    moved = true;
    for (let i = 1; i < ring.length; i++) {
      ctx.lineTo(ring[i][0] * scale, ring[i][1] * scale);
    }
    if (close) ctx.closePath();
  }
  return moved;
}

function boxesOverlap(a, b) {
  return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

function placeLabel(ctx, placedBoxes, text, x, y, { color, halo, font, size, padding = 2 }) {
  if (!text) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  ctx.font = font;
  const measured = ctx.measureText?.(text);
  const w = measured && Number.isFinite(measured.width) ? measured.width : text.length * 7;
  const h = 11;
  const halfW = w / 2;
  const box = {
    x1: x - halfW - padding,
    y1: y - h / 2 - padding,
    x2: x + halfW + padding,
    y2: y + h / 2 + padding,
  };
  if (box.x2 < 0 || box.x1 > size || box.y2 < 0 || box.y1 > size) return false;
  for (const existing of placedBoxes) {
    if (boxesOverlap(box, existing)) return false;
  }
  placedBoxes.push(box);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = halo;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  return true;
}

function midpointOfRing(ring, scale) {
  if (!ring || ring.length === 0) return null;
  const mid = ring[Math.floor(ring.length / 2)];
  return mid ? [mid[0] * scale, mid[1] * scale] : null;
}

export function renderMvtTileToCanvas(tile, canvas, { size = 256, pixelRatio = 1, theme = 'dark', zoom = 14 } = {}) {
  const safeSize = Math.max(1, Number(size) || 256);
  const dpr = Math.max(1, Math.min(2, Number(pixelRatio) || 1));
  const palette = theme === 'light' ? PALETTES.light : PALETTES.dark;

  canvas.width = Math.round(safeSize * dpr);
  canvas.height = Math.round(safeSize * dpr);
  if (canvas.style) {
    canvas.style.width = `${safeSize}px`;
    canvas.style.height = `${safeSize}px`;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { layerCount: 0, featureCount: 0, drawnFeatures: 0 };
  }

  ctx.setTransform?.(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, safeSize, safeSize);

  const layers = Array.isArray(tile?.layers) ? tile.layers : [];
  let featureCount = 0;
  let drawnFeatures = 0;

  const buckets = {
    landcover: [],
    water: [],
    waterway: [],
    contour: [],
    building: [],
    boundary: [],
    road: [],
    unknown: [],
    peak: [],
    labels: [],
  };

  for (const layer of layers) {
    const group = classifyLayer(layer.name);
    const scale = safeSize / (layer.extent > 0 ? layer.extent : 4096);
    for (const feature of layer.features || []) {
      featureCount++;
      const entry = { feature, scale, layerName: layer.name, group };
      if (group === 'landcover' || group === 'park' || group === 'aeroway') {
        buckets.landcover.push(entry);
      } else if (group === 'water') {
        buckets.water.push(entry);
      } else if (group === 'waterway') {
        buckets.waterway.push(entry);
      } else if (group === 'contour') {
        buckets.contour.push(entry);
      } else if (group === 'building') {
        buckets.building.push(entry);
      } else if (group === 'boundary') {
        buckets.boundary.push(entry);
      } else if (group === 'road') {
        buckets.road.push(entry);
      } else if (group === 'peak') {
        buckets.peak.push(entry);
      } else if (group === 'label' || group === 'road_label' || group === 'water_label') {
        buckets.labels.push(entry);
      } else {
        buckets.unknown.push(entry);
      }
    }
  }

  // 2. Landcover / landuse / park / earth / aeroway polygons
  for (const { feature, scale, group } of buckets.landcover) {
    if (feature.type !== 3 || !traceRings(ctx, feature.geometry, scale, true)) continue;
    ctx.fillStyle = getLandcoverFill(feature.properties, palette, group);
    ctx.fill('nonzero');
    drawnFeatures++;
  }

  // 3. Water polygons (single path per feature so holes cut out via nonzero winding)
  for (const { feature, scale } of buckets.water) {
    if (feature.type !== 3 || !traceRings(ctx, feature.geometry, scale, true)) continue;
    ctx.fillStyle = palette.water;
    ctx.fill('nonzero');
    ctx.strokeStyle = palette.waterStroke;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    drawnFeatures++;
  }

  // 4. Waterways
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash?.([]);
  for (const { feature, scale } of buckets.waterway) {
    if (feature.type !== 2 || !traceRings(ctx, feature.geometry, scale, false)) continue;
    const cls = String(feature.properties.class || '').toLowerCase();
    ctx.strokeStyle = palette.waterway;
    ctx.lineWidth = cls === 'river' ? 2.2 : 1.1;
    ctx.stroke();
    drawnFeatures++;
  }

  // 5. Contours
  const contourLabels = [];
  for (const { feature, scale } of buckets.contour) {
    if (feature.type !== 2 || !traceRings(ctx, feature.geometry, scale, false)) continue;
    const props = feature.properties || {};
    const ele = Number(props.ele ?? props.elevation);
    const nthLine = Number(props.nth_line);
    const isIndex = (Number.isFinite(nthLine) && nthLine >= 5)
      || (Number.isFinite(ele) && ele !== 0 && ele % 100 === 0);
    ctx.strokeStyle = isIndex ? palette.contourIndex : palette.contourMinor;
    ctx.lineWidth = isIndex ? 1.2 : 0.65;
    ctx.stroke();
    if (isIndex && Number.isFinite(ele) && zoom >= 12 && feature.geometry[0]) {
      const pt = midpointOfRing(feature.geometry[0], scale);
      if (pt) contourLabels.push({ text: String(Math.round(ele)), x: pt[0], y: pt[1] });
    }
    drawnFeatures++;
  }

  // 6. Buildings
  for (const { feature, scale } of buckets.building) {
    if (feature.type !== 3 || !traceRings(ctx, feature.geometry, scale, true)) continue;
    ctx.fillStyle = palette.building;
    ctx.fill('nonzero');
    ctx.strokeStyle = palette.buildingStroke;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    drawnFeatures++;
  }

  // 7. Admin boundaries
  if (buckets.boundary.length > 0) {
    ctx.save?.();
    ctx.setLineDash?.([5, 4]);
    ctx.strokeStyle = palette.boundary;
    ctx.lineWidth = 1.2;
    for (const { feature, scale } of buckets.boundary) {
      if (feature.type !== 2 || !traceRings(ctx, feature.geometry, scale, false)) continue;
      ctx.stroke();
      drawnFeatures++;
    }
    ctx.restore?.();
  }

  // 8. Roads & trails (sorted minor/path -> motorway)
  const styledRoads = buckets.road
    .filter(({ feature }) => feature.type === 2)
    .map((item) => ({ ...item, style: getRoadStyle(item.feature.properties || {}, palette, zoom) }))
    .sort((a, b) => a.style.order - b.style.order);

  const roadLabels = [];
  for (const { feature, scale, style } of styledRoads) {
    if (!traceRings(ctx, feature.geometry, scale, false)) continue;
    if (style.casing) {
      ctx.setLineDash?.([]);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = style.width + 1.4;
      ctx.stroke();
    }
    ctx.setLineDash?.(style.dash || []);
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.stroke();
    drawnFeatures++;

    const label = pickFeatureLabel(feature.properties, false);
    if (label && zoom >= 13 && feature.geometry[0]) {
      const pt = midpointOfRing(feature.geometry[0], scale);
      if (pt) roadLabels.push({ text: label, x: pt[0], y: pt[1] });
    }
  }
  ctx.setLineDash?.([]);

  // 9. Unknown/custom fallback layers so non-standard schemas remain visible
  for (const { feature, scale } of buckets.unknown) {
    if (feature.type === 3) {
      if (!traceRings(ctx, feature.geometry, scale, true)) continue;
      ctx.fillStyle = palette.unknownFill;
      ctx.fill('nonzero');
      ctx.strokeStyle = palette.unknownStroke;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      drawnFeatures++;
    } else if (feature.type === 2) {
      if (!traceRings(ctx, feature.geometry, scale, false)) continue;
      ctx.strokeStyle = palette.unknownStroke;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      drawnFeatures++;
    } else if (feature.type === 1) {
      for (const ring of feature.geometry) {
        for (const pt of ring) {
          ctx.beginPath();
          ctx.arc(pt[0] * scale, pt[1] * scale, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = palette.unknownStroke;
          ctx.fill();
          drawnFeatures++;
        }
      }
    }
  }

  // 10. Peak markers & text labels with AABB collision avoidance
  const placedBoxes = [];
  for (const { feature, scale } of buckets.peak) {
    if (feature.type !== 1) continue;
    for (const ring of feature.geometry) {
      for (const pt of ring) {
        const px = pt[0] * scale;
        const py = pt[1] * scale;
        ctx.beginPath();
        ctx.moveTo(px, py - 4);
        ctx.lineTo(px - 3.5, py + 3);
        ctx.lineTo(px + 3.5, py + 3);
        ctx.closePath();
        ctx.fillStyle = palette.peakMarker;
        ctx.fill();
        drawnFeatures++;

        const name = pickFeatureLabel(feature.properties, false);
        const ele = feature.properties?.ele;
        const text = name && ele != null && String(ele).trim() !== ''
          ? `${name} ${Math.round(Number(ele))}m`
          : (name || (ele != null ? `${Math.round(Number(ele))}m` : ''));
        if (text) {
          placeLabel(ctx, placedBoxes, text, px, py - 11, {
            color: palette.labelPeak,
            halo: palette.labelHalo,
            font: '600 10px sans-serif',
            size: safeSize,
          });
        }
      }
    }
  }

  for (const { feature, scale, group } of buckets.labels) {
    const label = pickFeatureLabel(feature.properties, false);
    if (!label || !feature.geometry[0]) continue;
    const pt = feature.type === 1 ? feature.geometry[0][0] : feature.geometry[0][Math.floor(feature.geometry[0].length / 2)];
    if (!pt) continue;
    placeLabel(ctx, placedBoxes, label, pt[0] * scale, pt[1] * scale, {
      color: group === 'water_label' ? palette.labelWater : palette.labelText,
      halo: palette.labelHalo,
      font: '500 10px sans-serif',
      size: safeSize,
    });
  }

  for (const item of roadLabels) {
    placeLabel(ctx, placedBoxes, item.text, item.x, item.y, {
      color: palette.labelText,
      halo: palette.labelHalo,
      font: '500 9.5px sans-serif',
      size: safeSize,
    });
  }

  for (const item of contourLabels) {
    placeLabel(ctx, placedBoxes, item.text, item.x, item.y, {
      color: palette.labelContour,
      halo: palette.labelHalo,
      font: '500 9px sans-serif',
      size: safeSize,
    });
  }

  return {
    layerCount: layers.length,
    featureCount,
    drawnFeatures,
  };
}

export async function decodeAndRenderVectorTile(rawData, canvas, options = {}) {
  let bytes;
  if (typeof rawData === 'string') {
    bytes = decodeBase64ToUint8Array(rawData);
  } else if (rawData instanceof Uint8Array) {
    bytes = rawData;
  } else if (rawData instanceof ArrayBuffer) {
    bytes = new Uint8Array(rawData);
  } else {
    throw new Error('Unsupported vector tile payload');
  }

  const uncompressed = await maybeGunzipBytes(bytes);
  const tile = parseMvtTile(uncompressed);
  return renderMvtTileToCanvas(tile, canvas, options);
}
