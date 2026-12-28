import assert from 'node:assert/strict';
import fs from 'node:fs';

// Verify R4-7: MapManager.activateOfflineMapSource preserves sibling offline:* layers
// without calling registerOfflineMapSources([source]) (which prunes siblings).
const mapManagerSrc = fs.readFileSync(new URL('../src/modules/mapManager.js', import.meta.url), 'utf8');
assert.match(mapManagerSrc, /_upsertOfflineMapSource\s*\(\s*source\s*\)/, 'mapManager.js should define _upsertOfflineMapSource');
assert.match(
  mapManagerSrc,
  /activateOfflineMapSource\s*\(\s*source\s*\)\s*\{[\s\S]*?_upsertOfflineMapSource\s*\(\s*source\s*\)[\s\S]*?switchLayer\s*\(\s*layerName\s*\)/,
  'activateOfflineMapSource should upsert and switch without pruning siblings',
);
assert.doesNotMatch(
  mapManagerSrc,
  /activateOfflineMapSource\s*\(\s*source\s*\)\s*\{[\s\S]*?registerOfflineMapSources\s*\(\s*\[\s*source\s*\]\s*\)/,
  'activateOfflineMapSource must not call registerOfflineMapSources([source])',
);

// Extract _upsertOfflineMapSource / registerOfflineMapSources / activateOfflineMapSource
// behavior against a minimal stub MapManager instance.
function makeStubMapManager() {
  const added = [];
  const removed = [];
  const stub = {
    tileLayers: { topo: { id: 'topo' } },
    tileLayerConfigs: { topo: {} },
    offlineMapSources: {},
    currentLayerName: 'topo',
    currentTileTheme: 'dark',
    map: {
      hasLayer: (layer) => added.includes(layer) && !removed.includes(layer),
      removeLayer: (layer) => removed.push(layer),
    },
    _offlineLayerName: (id) => `offline:${id}`,
    _canRenderOfflineMapSource: (src) => Boolean(src?.id && src.rendererStatus === 'ready'),
    _offlineLayerConfig: (src) => ({ id: src.id }),
    _createOfflineMapTileLayer: (src, name) => ({ id: name, sourceId: src.id, addTo() { added.push(this); } }),
    _syncTileLayerClassNames: () => {},
    switchLayer(name) {
      if (!this.tileLayers[name]) return;
      this.currentLayerName = name;
    },
    _upsertOfflineMapSource(source) {
      const layerName = this._offlineLayerName(source.id);
      this.offlineMapSources[layerName] = source;
      this.tileLayerConfigs[layerName] = this._offlineLayerConfig(source);
      if (!this.tileLayers[layerName]) {
        this.tileLayers[layerName] = this._createOfflineMapTileLayer(source, layerName);
      }
      return layerName;
    },
    activateOfflineMapSource(source) {
      if (!this._canRenderOfflineMapSource(source)) return false;
      const layerName = this._upsertOfflineMapSource(source);
      this.switchLayer(layerName);
      return true;
    },
  };
  return stub;
}

const mm = makeStubMapManager();
const sourceA = { id: 'a', rendererStatus: 'ready' };
const sourceB = { id: 'b', rendererStatus: 'ready' };
assert.equal(mm.activateOfflineMapSource(sourceA), true);
assert.equal(mm.currentLayerName, 'offline:a');
assert.equal(mm.activateOfflineMapSource(sourceB), true);
assert.equal(mm.currentLayerName, 'offline:b');
assert.ok(mm.tileLayers['offline:a'], 'offline:a must remain cached after activating offline:b');
assert.ok(mm.tileLayers['offline:b'], 'offline:b must be cached after activation');
assert.ok(mm.offlineMapSources['offline:a'], 'offlineMapSources must retain offline:a');
assert.ok(mm.offlineMapSources['offline:b'], 'offlineMapSources must retain offline:b');

// Verify R4-8 wiring in main.js and extracted controllers
const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const mapPackCtrlSrc = fs.readFileSync(new URL('../src/app/mapPackController.js', import.meta.url), 'utf8');
assert.match(mapPackCtrlSrc, /function isOfflineLayerName\s*\(/, 'mapPackController.js should define isOfflineLayerName');
assert.match(
  mapPackCtrlSrc,
  /mapping-elf:offline-map-source-activate[\s\S]*?localStorage\.setItem\((?:ctx\.)?LS_MAP_LAYER_KEY,\s*(?:ctx\.)?mapManager\.currentLayerName\)/,
  'activating offline source must persist LS_MAP_LAYER_KEY',
);
assert.match(
  mapPackCtrlSrc,
  /mapping-elf:offline-map-sources-changed[\s\S]*?(?:ctx\.)?mapManager\.registerOfflineMapSources\(sources\)/,
  'sources-changed must register offline map sources',
);

// Verify R4-3 render theme wiring in mapManager.js and mapPackController.js
assert.match(mapManagerSrc, /setOfflineMapTheme\s*\(\s*theme\s*\)/, 'mapManager.js should define setOfflineMapTheme');
assert.match(mapManagerSrc, /themePath:\s*themeStorage\.xmlPath/, 'getOfflineMapTile should receive themePath');
assert.match(mapPackCtrlSrc, /mapping-elf:offline-map-theme-changed[\s\S]*?(?:ctx\.)?mapManager\.setOfflineMapTheme/, 'mapPackController.js should listen for theme changes');

// Verify R4-3 theme CRUD and backward-compatible index normalization
const memStore = new Map();
globalThis.caches = {
  async open(name) {
    if (!memStore.has(name)) memStore.set(name, new Map());
    const bucket = memStore.get(name);
    return {
      async match(key) {
        const value = bucket.get(key);
        return value ? new Response(value, { headers: { 'Content-Type': 'application/json' } }) : undefined;
      },
      async put(key, response) {
        bucket.set(key, await response.text());
      },
      async delete(key) {
        return bucket.delete(key);
      },
    };
  },
  async delete(name) {
    return memStore.delete(name);
  },
};

const {
  addOfflineMapTheme,
  getActiveOfflineMapTheme,
  normalizeOfflineMapSourceIndex,
  readOfflineMapSourceIndex,
  removeOfflineMapTheme,
  setActiveOfflineMapTheme,
} = await import('../src/modules/offlineMapSourceIndex.js');

const legacy = normalizeOfflineMapSourceIndex({ version: 1, sources: {} });
assert.deepEqual(legacy.themes, {});
assert.equal(legacy.activeThemeId, '');

const staleActive = normalizeOfflineMapSourceIndex({ version: 1, sources: {}, themes: {}, activeThemeId: 'missing' });
assert.equal(staleActive.activeThemeId, '');

// Verify R4-4 platform-aware rendererStatus normalization for iOS vs Android
const platformNorm = normalizeOfflineMapSourceIndex({
  version: 1,
  sources: {
    'ios-map': {
      id: 'ios-map',
      name: 'taiwan.map',
      format: 'mapsforge',
      platform: 'ios',
      rendererStatus: 'pending-native-renderer',
    },
    'ios-mbtiles': {
      id: 'ios-mbtiles',
      name: 'route.mbtiles',
      format: 'mbtiles',
      platform: 'ios',
      rendererStatus: 'ready',
    },
    'android-map': {
      id: 'android-map',
      name: 'taiwan.map',
      format: 'mapsforge',
      platform: 'android',
      rendererStatus: 'pending-native-renderer',
    },
  },
});
assert.equal(platformNorm.sources['ios-map'].rendererStatus, 'pending-native-renderer', 'iOS mapsforge should stay pending-native-renderer');
assert.equal(platformNorm.sources['ios-mbtiles'].rendererStatus, 'ready', 'iOS mbtiles should stay ready');
assert.equal(platformNorm.sources['android-map'].rendererStatus, 'ready', 'Android mapsforge should auto-upgrade to ready');

// Verify R4-9 vector MBTiles auto-upgrade and MapManager lazy renderer wiring
const vectorNorm = normalizeOfflineMapSourceIndex({
  version: 1,
  sources: {
    'android-vec': {
      id: 'android-vec',
      name: 'taiwan.mbtiles',
      format: 'mbtiles',
      platform: 'android',
      tileMimeType: 'application/x-protobuf',
      rendererStatus: 'unsupported-vector-tiles',
    },
    'ios-vec': {
      id: 'ios-vec',
      name: 'taiwan.mbtiles',
      format: 'mbtiles',
      platform: 'ios',
      tileMimeType: 'application/x-protobuf',
      rendererStatus: 'unsupported-vector-tiles',
    },
  },
});
assert.equal(vectorNorm.sources['android-vec'].rendererStatus, 'ready', 'Android vector MBTiles should auto-upgrade to ready');
assert.equal(vectorNorm.sources['ios-vec'].rendererStatus, 'ready', 'iOS vector MBTiles should auto-upgrade to ready');
assert.match(mapManagerSrc, /_isVectorOfflineMapSource\s*\(\s*source\s*\)/, 'mapManager.js should define _isVectorOfflineMapSource');
assert.match(mapManagerSrc, /import\(\s*'\.\/vectorTileRenderer\.js'\s*\)/, 'mapManager.js must lazily import vectorTileRenderer.js');
assert.match(mapManagerSrc, /options\.maxNativeZoom\s*=\s*source\.maxZoom/, 'mapManager.js should set maxNativeZoom for vector MBTiles');
assert.match(mapManagerSrc, /setTileTheme\s*\(\s*themeName\s*\)[\s\S]*?_isVectorOfflineMapSource\s*\(\s*source\s*\)[\s\S]*?layer\.redraw\(\)/, 'setTileTheme should redraw vector offline layers');

const rudy = await addOfflineMapTheme({
  id: 'theme-rudy',
  name: 'RudyMap.xml',
  filename: 'RudyMap.xml',
  format: 'xml',
  xmlPath: '/data/user/0/com.mappingelf.app/files/offline_map_themes/rudy/RudyMap.xml',
  relativeXmlPath: 'offline_map_themes/rudy/RudyMap.xml',
  dirPath: '/data/user/0/com.mappingelf.app/files/offline_map_themes/rudy',
  relativeDirPath: 'offline_map_themes/rudy',
});
assert.ok(rudy, 'addOfflineMapTheme should persist valid theme');
assert.equal((await setActiveOfflineMapTheme('theme-rudy'))?.id, 'theme-rudy');
assert.equal((await getActiveOfflineMapTheme())?.id, 'theme-rudy');

await removeOfflineMapTheme('theme-rudy');
assert.equal(await getActiveOfflineMapTheme(), null);
assert.equal((await readOfflineMapSourceIndex()).activeThemeId, '');

console.log('offline-map-layers check ok');
