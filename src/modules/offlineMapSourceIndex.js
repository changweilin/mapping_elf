/**
 * Native offline map source index.
 *
 * This registry tracks app-imported base map files such as Mapsforge `.map`
 * and MBTiles. The files themselves stay in native app storage; `.melmap`
 * route packs continue to reference only route/state/tile data.
 */

export const OFFLINE_MAP_SOURCE_INDEX_CACHE_NAME = 'mapping-elf-offline-map-sources';
export const OFFLINE_MAP_SOURCE_INDEX_URL = 'https://mapping-elf.local/offline-map-sources.json';

const OFFLINE_MAP_SOURCE_INDEX_VERSION = 1;
const SUPPORTED_FORMATS = new Set(['mapsforge', 'mbtiles']);
const SUPPORTED_THEME_FORMATS = new Set(['xml', 'zip']);

function getCaches() {
  return globalThis.caches || null;
}

function emptyIndex() {
  return {
    version: OFFLINE_MAP_SOURCE_INDEX_VERSION,
    sources: {},
    themes: {},
    activeThemeId: '',
    routingSegments: {},
  };
}

function toNonNegativeNumber(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function safeText(value) {
  return String(value || '').trim();
}

function extensionFromFilename(filename) {
  const match = safeText(filename).toLowerCase().match(/\.([a-z0-9]+)$/);
  return match?.[1] || '';
}

function normalizeFormat(format, filename = '') {
  const candidate = safeText(format).toLowerCase();
  if (SUPPORTED_FORMATS.has(candidate)) return candidate;
  const ext = extensionFromFilename(filename);
  if (ext === 'map') return 'mapsforge';
  if (ext === 'mbtiles') return 'mbtiles';
  return '';
}

function normalizeRendererStatus(format, status, platformName = 'android') {
  const value = safeText(status);
  if (format === 'mapsforge' && platformName !== 'ios' && (!value || value === 'pending-native-renderer')) return 'ready';
  if (format === 'mbtiles' && value === 'unsupported-vector-tiles') return 'ready';
  return value || 'pending-native-renderer';
}

function makeSourceId(format, name) {
  const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const safeFormat = safeText(format || 'map').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
  const safeName = safeText(name || 'source').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase().slice(0, 48);
  return `offline-map-${safeFormat}-${safeName || 'source'}-${random}`;
}

function normalizeSource(record = {}) {
  const file = record.file && typeof record.file === 'object' ? record.file : {};
  const storage = record.storage && typeof record.storage === 'object' ? record.storage : {};
  const filename = safeText(record.filename || file.filename || record.name);
  const format = normalizeFormat(record.format, filename);
  if (!format) return null;

  const platformName = safeText(record.platform) || 'android';
  const name = safeText(record.name || filename || (format === 'mapsforge' ? 'Mapsforge map' : 'MBTiles map'));
  const id = safeText(record.id) || makeSourceId(format, name);
  const sizeBytes = toNonNegativeNumber(record.sizeBytes ?? file.sizeBytes);
  const checksumSha256 = safeText(record.checksumSha256 || file.checksumSha256);
  const mimeType = safeText(record.mimeType || file.mimeType);
  const minZoom = toOptionalInteger(record.minZoom);
  const maxZoom = toOptionalInteger(record.maxZoom);

  return {
    id,
    version: 1,
    createdAt: safeText(record.createdAt) || new Date().toISOString(),
    updatedAt: safeText(record.updatedAt) || record.createdAt || new Date().toISOString(),
    source: safeText(record.source) || 'native-import',
    platform: platformName,
    name,
    format,
    enabled: record.enabled === true,
    bounds: record.bounds || null,
    attribution: record.attribution || null,
    license: record.license || null,
    rendererStatus: normalizeRendererStatus(format, record.rendererStatus, platformName),
    minZoom,
    maxZoom,
    tileMimeType: safeText(record.tileMimeType),
    storage: {
      kind: safeText(storage.kind || record.storageKind) || 'app-private-file',
      storedPath: safeText(storage.storedPath || record.storedPath),
      relativePath: safeText(storage.relativePath || record.relativePath),
      uri: safeText(storage.uri || record.uri),
      originalUri: safeText(storage.originalUri || record.originalUri),
    },
    file: {
      filename,
      extension: safeText(file.extension || extensionFromFilename(filename)),
      mimeType,
      sizeBytes,
      checksumSha256,
    },
  };
}

function normalizeTheme(record = {}) {
  const storage = record.storage && typeof record.storage === 'object' ? record.storage : {};
  const filename = safeText(record.filename || record.name);
  const ext = extensionFromFilename(filename);
  const rawFormat = safeText(record.format).toLowerCase();
  const format = SUPPORTED_THEME_FORMATS.has(rawFormat)
    ? rawFormat
    : (SUPPORTED_THEME_FORMATS.has(ext) ? ext : '');
  const xmlPath = safeText(storage.xmlPath || record.xmlPath);
  const relativeXmlPath = safeText(storage.relativeXmlPath || record.relativeXmlPath);
  if (!format || (!xmlPath && !relativeXmlPath)) return null;

  const name = safeText(record.name || filename || 'Mapsforge Theme');
  const id = safeText(record.id) || makeSourceId(`theme-${format}`, name);
  return {
    id,
    version: 1,
    createdAt: safeText(record.createdAt) || new Date().toISOString(),
    name,
    filename,
    format,
    sizeBytes: toNonNegativeNumber(record.sizeBytes),
    checksumSha256: safeText(record.checksumSha256),
    platform: safeText(record.platform) || 'android',
    storage: {
      xmlPath,
      relativeXmlPath,
      dirPath: safeText(storage.dirPath || record.dirPath),
      relativeDirPath: safeText(storage.relativeDirPath || record.relativeDirPath),
    },
  };
}

function toOptionalInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
}

const RD5_TILE_PATTERN = /^([EW])(\d{1,3})_([NS])(\d{1,2})(?:\.rd5)?$/i;

function normalizeRoutingSegment(record = {}) {
  const storage = record.storage && typeof record.storage === 'object' ? record.storage : {};
  const rawTile = safeText(record.tileName || record.id || record.filename || record.name);
  const match = rawTile.match(RD5_TILE_PATTERN);
  if (!match) return null;

  let ew = match[1].toUpperCase();
  const lonVal = Number.parseInt(match[2], 10);
  let ns = match[3].toUpperCase();
  const latVal = Number.parseInt(match[4], 10);
  if (!Number.isInteger(lonVal) || !Number.isInteger(latVal) || lonVal % 5 !== 0 || latVal % 5 !== 0) {
    return null;
  }
  if (ew === 'W' && lonVal === 0) ew = 'E';
  if (ns === 'S' && latVal === 0) ns = 'N';
  if ((ew === 'E' && (lonVal < 0 || lonVal > 175)) || (ew === 'W' && (lonVal < 5 || lonVal > 180))) return null;
  if ((ns === 'N' && (latVal < 0 || latVal > 85)) || (ns === 'S' && (latVal < 5 || latVal > 90))) return null;

  const tileName = `${ew}${lonVal}_${ns}${latVal}`;
  const filename = `${tileName}.rd5`;
  return {
    id: tileName,
    tileName,
    name: safeText(record.name) || filename,
    filename,
    format: 'rd5',
    sizeBytes: toNonNegativeNumber(record.sizeBytes),
    checksumSha256: safeText(record.checksumSha256),
    platform: safeText(record.platform) || 'android',
    createdAt: safeText(record.createdAt) || new Date().toISOString(),
    storage: {
      storedPath: safeText(storage.storedPath || record.storedPath),
      relativePath: safeText(storage.relativePath || record.relativePath),
    },
  };
}

function normalizeIndex(value) {
  if (!value || typeof value !== 'object') return emptyIndex();
  const sources = value.sources && typeof value.sources === 'object' ? value.sources : {};
  const rawThemes = value.themes && typeof value.themes === 'object' ? value.themes : {};
  const rawSegments = value.routingSegments && typeof value.routingSegments === 'object' ? value.routingSegments : {};
  const themes = Object.fromEntries(
    Object.entries(rawThemes)
      .map(([id, theme]) => normalizeTheme({ id, ...theme }))
      .filter(Boolean)
      .map((theme) => [theme.id, theme])
  );
  const routingSegments = Object.fromEntries(
    Object.entries(rawSegments)
      .map(([id, seg]) => normalizeRoutingSegment({ id, ...seg }))
      .filter(Boolean)
      .map((seg) => [seg.id, seg])
  );
  const rawActiveThemeId = safeText(value.activeThemeId);
  const activeThemeId = rawActiveThemeId && themes[rawActiveThemeId] ? rawActiveThemeId : '';
  return {
    version: OFFLINE_MAP_SOURCE_INDEX_VERSION,
    sources: Object.fromEntries(
      Object.entries(sources)
        .map(([id, source]) => normalizeSource({ id, ...source }))
        .filter(Boolean)
        .map((source) => [source.id, source])
    ),
    themes,
    activeThemeId,
    routingSegments,
  };
}

export async function readOfflineMapSourceIndex() {
  const caches = getCaches();
  if (!caches) return emptyIndex();
  try {
    const cache = await caches.open(OFFLINE_MAP_SOURCE_INDEX_CACHE_NAME);
    const response = await cache.match(OFFLINE_MAP_SOURCE_INDEX_URL);
    if (!response) return emptyIndex();
    return normalizeIndex(await response.json());
  } catch (err) {
    console.warn('Offline map source index read failed:', err);
    return emptyIndex();
  }
}

export async function writeOfflineMapSourceIndex(index) {
  const caches = getCaches();
  if (!caches) return null;
  const normalized = normalizeIndex(index);
  try {
    const cache = await caches.open(OFFLINE_MAP_SOURCE_INDEX_CACHE_NAME);
    await cache.put(OFFLINE_MAP_SOURCE_INDEX_URL, new Response(JSON.stringify(normalized, null, 2), {
      headers: { 'Content-Type': 'application/json' },
    }));
    return normalized;
  } catch (err) {
    console.warn('Offline map source index write failed:', err);
    return null;
  }
}

export async function addOfflineMapSource(record = {}) {
  const source = normalizeSource(record);
  if (!source) return null;

  const index = await readOfflineMapSourceIndex();
  index.sources[source.id] = source;
  const saved = await writeOfflineMapSourceIndex(index);
  return saved ? source : null;
}

export async function getOfflineMapSource(sourceId) {
  const id = safeText(sourceId);
  if (!id) return null;
  const index = await readOfflineMapSourceIndex();
  return index.sources[id] || null;
}

export async function removeOfflineMapSource(sourceId) {
  const id = safeText(sourceId);
  if (!id) return null;
  const index = await readOfflineMapSourceIndex();
  const source = index.sources[id] || null;
  if (!source) return null;
  delete index.sources[id];
  await writeOfflineMapSourceIndex(index);
  return source;
}

export async function addOfflineMapTheme(record = {}) {
  const theme = normalizeTheme(record);
  if (!theme) return null;

  const index = await readOfflineMapSourceIndex();
  index.themes[theme.id] = theme;
  const saved = await writeOfflineMapSourceIndex(index);
  return saved ? theme : null;
}

export async function removeOfflineMapTheme(themeId) {
  const id = safeText(themeId);
  if (!id) return null;
  const index = await readOfflineMapSourceIndex();
  const theme = index.themes[id] || null;
  if (!theme) return null;
  delete index.themes[id];
  if (index.activeThemeId === id) index.activeThemeId = '';
  await writeOfflineMapSourceIndex(index);
  return theme;
}

export async function setActiveOfflineMapTheme(themeId) {
  const id = safeText(themeId);
  const index = await readOfflineMapSourceIndex();
  index.activeThemeId = id && index.themes[id] ? id : '';
  const saved = await writeOfflineMapSourceIndex(index);
  if (!saved) return null;
  return saved.activeThemeId ? saved.themes[saved.activeThemeId] : null;
}

export async function getActiveOfflineMapTheme() {
  const index = await readOfflineMapSourceIndex();
  return index.activeThemeId ? (index.themes[index.activeThemeId] || null) : null;
}

export async function addOfflineRoutingSegment(record = {}) {
  const segment = normalizeRoutingSegment(record);
  if (!segment) return null;

  const index = await readOfflineMapSourceIndex();
  index.routingSegments[segment.id] = segment;
  const saved = await writeOfflineMapSourceIndex(index);
  return saved ? segment : null;
}

export async function removeOfflineRoutingSegment(segmentId) {
  const id = safeText(segmentId);
  if (!id) return null;
  const index = await readOfflineMapSourceIndex();
  const segment = index.routingSegments[id] || null;
  if (!segment) return null;
  delete index.routingSegments[id];
  await writeOfflineMapSourceIndex(index);
  return segment;
}

export {
  normalizeIndex as normalizeOfflineMapSourceIndex,
  normalizeTheme as normalizeOfflineMapTheme,
  normalizeRoutingSegment,
};

export async function clearOfflineMapSourceIndex() {
  const caches = getCaches();
  if (!caches) return false;
  try {
    return await caches.delete(OFFLINE_MAP_SOURCE_INDEX_CACHE_NAME);
  } catch (err) {
    console.warn('Offline map source index clear failed:', err);
    return false;
  }
}
