/**
 * Mapping Elf — Offline Manager
 * Service Worker registration and cache management
 */

import { translatePhrase } from './i18n.js';
import { haversineDistance, showNotification as rawShowNotification } from './utils.js';
import { platform } from '../platform/index.js';
import {
  OFFLINE_TILE_CACHE_NAME,
  addOfflineTilePack,
  clearOfflineTileIndex,
  deleteOfflineTilePack,
  readOfflineTileIndex,
} from './offlineTileIndex.js';
import {
  addOfflineMapSource,
  addOfflineMapTheme,
  addOfflineRoutingSegment,
  getOfflineMapSource,
  readOfflineMapSourceIndex,
  removeOfflineMapSource,
  removeOfflineMapTheme,
  removeOfflineRoutingSegment,
  setActiveOfflineMapTheme,
} from './offlineMapSourceIndex.js';

// External sources for Mapsforge .map base maps that the user imports via importOfflineMapSource().
// rudymap = Taiwan TOPO (weekly OSM + 20m DEM contours); openandromaps = worldwide hiking maps.
const OFFLINE_MAP_DOWNLOAD_URLS = {
  rudymap: 'https://rudymap.tw/',
  openandromaps: 'https://www.openandromaps.org/en/downloads',
};
const OFFLINE_ROUTING_DOWNLOAD_URLS = {
  brouter: 'https://brouter.de/brouter/segments4/',
};

export class OfflineManager {
  constructor() {
    this.isOnline = platform.getNetworkStatus().connected;
    this.cachedTileCount = 0;
    this._statusDot = document.querySelector('.status-dot');
    this._statusText = document.querySelector('.offline-status span:last-child');
    this._cacheInfo = document.getElementById('cache-info');
    this._packList = document.getElementById('offline-pack-list');
    this._clearCacheBtn = document.getElementById('btn-clear-offline-cache');
    this._offlineMapSourceList = document.getElementById('offline-map-source-list');
    this._importOfflineMapBtn = document.getElementById('btn-import-offline-map-source');
    this._importOfflineMapThemeBtn = document.getElementById('btn-import-offline-map-theme');
    this._offlineMapThemeSelect = document.getElementById('offline-map-theme-select');
    this._deleteOfflineMapThemeBtn = document.getElementById('btn-delete-offline-map-theme');
    this._offlineMapDownloadLinks = document.getElementById('offline-map-download-links');
    this._offlineRoutingList = document.getElementById('offline-routing-segment-list');
    this._importOfflineRoutingBtn = document.getElementById('btn-import-offline-routing-segment');
    this._offlineRoutingDownloadLinks = document.getElementById('offline-routing-download-links');

    // main.js owns the progress readout (it owns all UI state wiring), so it
    // injects beginRouteWeatherBusyTask here. Null until then: the no-op
    // fallback below keeps these handlers working without it.
    this._beginProgressTask = null;
    this._longComputeGuard = null;

    this._unsubscribeNetworkStatus = platform.subscribeNetworkStatus?.((status) => {
      this._updateStatus(status.connected);
    }) || null;
    this._packList?.addEventListener('click', (event) => this._handlePackListClick(event));
    this._clearCacheBtn?.addEventListener('click', () => this._handleClearAllClick());
    this._offlineMapSourceList?.addEventListener('click', (event) => this._handleOfflineMapSourceListClick(event));
    this._importOfflineMapBtn?.addEventListener('click', () => this._handleImportOfflineMapClick());
    this._importOfflineMapThemeBtn?.addEventListener('click', () => this._handleImportOfflineMapThemeClick());
    this._offlineMapThemeSelect?.addEventListener('change', () => this._handleOfflineMapThemeChange());
    this._deleteOfflineMapThemeBtn?.addEventListener('click', () => this._handleDeleteOfflineMapThemeClick());
    this._offlineMapDownloadLinks?.addEventListener('click', (event) => this._handleOfflineMapDownloadClick(event));
    this._offlineRoutingList?.addEventListener('click', (event) => this._handleOfflineRoutingListClick(event));
    this._importOfflineRoutingBtn?.addEventListener('click', () => this._handleImportOfflineRoutingClick());
    this._offlineRoutingDownloadLinks?.addEventListener('click', (event) => this._handleOfflineRoutingDownloadClick(event));

    this._updateStatus(this.isOnline);
  }

  async register() {
    if ('serviceWorker' in navigator) {
      try {
        await navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { scope: import.meta.env.BASE_URL });
      } catch (err) {
        console.warn('SW registration failed:', err.message);
      }
    }
  }

  _emitOfflineStatus() {
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-status-changed', {
      detail: {
        isOnline: this.isOnline,
        cachedTileCount: this.cachedTileCount,
      },
    }));
  }

  _updateStatus(online) {
    this.isOnline = online;
    if (this._statusDot) {
      this._statusDot.className = `status-dot ${online ? 'online' : 'offline'}`;
    }
    if (this._statusText) {
      this._statusText.textContent = translatePhrase(online ? '線上模式' : '離線模式');
    }
    this._emitOfflineStatus();
    this.updateCacheInfo();
  }

  async updateCacheInfo() {
    if (!('caches' in window)) {
      this.cachedTileCount = 0;
      this._setCacheInfo('快取瓦片：不支援');
      this._renderTilePacks([], { unsupported: true, cachedTileEntries: 0 });
      this._emitOfflineStatus();
      await this.updateOfflineMapSourceInfo();
      return;
    }
    try {
      const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
      const keys = await cache.keys();
      this.cachedTileCount = keys.length;
      this._setCacheInfo(`快取瓦片：${keys.length} 個`);
      const index = await readOfflineTileIndex();
      const cachedUrls = new Set(keys.map((request) => request.url));
      this._renderTilePacks(Object.values(index.packs || {}), { cachedTileEntries: keys.length, cachedUrls });
    } catch {
      this.cachedTileCount = 0;
      this._setCacheInfo('快取瓦片：0 個');
      this._renderTilePacks([], { cachedTileEntries: 0 });
    }
    this._emitOfflineStatus();
    await this.updateOfflineMapSourceInfo();
  }

  async clearCache() {
    if ('caches' in window) {
      await caches.delete(OFFLINE_TILE_CACHE_NAME);
      await clearOfflineTileIndex();
      await this.updateCacheInfo();
    }
  }

  _setCacheInfo(text) {
    const span = this._cacheInfo?.querySelector('span');
    if (span) span.textContent = translatePhrase(text);
  }

  _notify(message, type = 'info', duration = 3000) {
    rawShowNotification(translatePhrase(message), type, duration);
  }

  /** main.js hands over its beginRouteWeatherBusyTask so offline work shows in
   *  the same progress readout as everything else. */
  setProgressTaskFactory(fn) {
    this._beginProgressTask = typeof fn === 'function' ? fn : null;
  }

  setLongComputeGuard(fn) {
    this._longComputeGuard = typeof fn === 'function' ? fn : null;
  }

  _canStartProgress() {
    return !this._longComputeGuard || this._longComputeGuard() !== false;
  }

  _beginProgress(options) {
    return this._beginProgressTask?.(options) || { set() {}, end() {} };
  }

  destroy() {
    this._unsubscribeNetworkStatus?.();
    this._unsubscribeNetworkStatus = null;
  }

  async _handlePackListClick(event) {
    const button = event.target.closest?.('[data-delete-pack-id]');
    if (!button) return;
    const packId = button.dataset.deletePackId;
    if (!this._canStartProgress()) return;
    if (!packId) return;
    button.disabled = true;
    const task = this._beginProgress({
      title: '刪除圖磚包', detail: '刪除圖磚快取...', lockScope: 'none',
    });
    try {
      const result = await deleteOfflineTilePack(packId);
      await this.updateCacheInfo();
      this._notify(`已刪除 ${result.deleted || 0} 張圖磚`, 'success');
    } catch (err) {
      console.error('Offline tile pack delete failed:', err);
      this._notify('刪除圖磚包失敗', 'error');
      button.disabled = false;
    } finally {
      task.end();
    }
  }

  async _handleClearAllClick() {
    if (!('caches' in window)) return;
    if (!this._canStartProgress()) return;
    if (this._clearCacheBtn) this._clearCacheBtn.disabled = true;
    // Dropping a cache holding tens of thousands of tiles takes a while, and a
    // greyed-out button was the only sign of it. Display-only ('none'): tiles
    // are independent of the route, so editing stays free.
    const task = this._beginProgress({
      title: '清除離線圖磚', detail: '刪除圖磚快取...', lockScope: 'none',
    });
    try {
      await this.clearCache();
      this._notify('已清除全部離線圖磚', 'success');
    } catch (err) {
      console.error('Offline tile cache clear failed:', err);
      this._notify('清除全部圖磚失敗', 'error');
    } finally {
      task.end();
      await this.updateCacheInfo();
    }
  }

  async updateOfflineMapSourceInfo() {
    if (!this._offlineMapSourceList && !this._importOfflineMapBtn && !this._offlineRoutingList) return;

    const capabilities = await this._getOfflineMapImportCapabilities();
    this._syncOfflineMapImportButton(capabilities);

    try {
      const index = await readOfflineMapSourceIndex();
      const themes = index.themes || {};
      const activeTheme = index.activeThemeId ? (themes[index.activeThemeId] || null) : null;
      this._renderOfflineMapThemes(Object.values(themes), index.activeThemeId || '', capabilities);
      this._renderOfflineMapSources(Object.values(index.sources || {}), capabilities, activeTheme);
      this._renderOfflineRoutingSegments(Object.values(index.routingSegments || {}), capabilities);
    } catch (err) {
      console.error('Offline map source index render failed:', err);
      this._renderOfflineMapThemes([], '', capabilities);
      this._renderOfflineMapSources([], capabilities, null);
      this._renderOfflineRoutingSegments([], capabilities);
    }
  }

  async _getOfflineMapImportCapabilities() {
    const fallback = {
      supported: platform.supportsOfflineMapImport?.() === true,
      platform: platform.getPlatform?.() || platform.name || 'web',
      formats: ['mapsforge', 'mbtiles'],
      renderFormats: [],
      renderThemes: false,
      offlineRouting: false,
      routingFormats: [],
    };
    try {
      return {
        ...fallback,
        ...(await platform.getOfflineMapImportCapabilities?.()),
      };
    } catch {
      return fallback;
    }
  }

  _syncOfflineMapImportButton(capabilities = {}) {
    const supported = capabilities.supported === true;
    if (this._importOfflineMapBtn) {
      this._importOfflineMapBtn.disabled = !supported;
      this._importOfflineMapBtn.title = translatePhrase(
        supported ? '匯入離線底圖來源' : '離線底圖匯入僅支援 App 版'
      );
    }
    if (this._importOfflineMapThemeBtn) {
      const themeSupported = supported && capabilities.renderThemes !== false;
      this._importOfflineMapThemeBtn.disabled = !themeSupported;
      this._importOfflineMapThemeBtn.title = translatePhrase(
        themeSupported
          ? '匯入魯地圖主題風格 (.xml / .zip)'
          : (supported ? '離線底圖主題僅支援 Android App' : '離線底圖匯入僅支援 App 版')
      );
    }
    if (this._importOfflineRoutingBtn) {
      const routingSupported = supported && capabilities.offlineRouting === true;
      this._importOfflineRoutingBtn.disabled = !routingSupported;
      this._importOfflineRoutingBtn.title = translatePhrase(
        routingSupported ? '匯入 BRouter .rd5 離線路網' : '離線導航路網僅支援 Android App'
      );
    }
  }

  _renderOfflineMapThemes(themes = [], activeThemeId = '', capabilities = {}) {
    if (!this._offlineMapThemeSelect) return;
    const sorted = [...themes].sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
    this._offlineMapThemeSelect.textContent = '';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = translatePhrase('預設風格 (OSMARENDER)');
    this._offlineMapThemeSelect.appendChild(defaultOpt);

    sorted.forEach((theme) => {
      if (!theme?.id) return;
      const opt = document.createElement('option');
      opt.value = theme.id;
      opt.textContent = theme.name || theme.filename || theme.id;
      this._offlineMapThemeSelect.appendChild(opt);
    });

    this._offlineMapThemeSelect.value = activeThemeId && sorted.some((t) => t.id === activeThemeId) ? activeThemeId : '';
    this._offlineMapThemeSelect.disabled = !capabilities.supported && sorted.length === 0;
    if (this._deleteOfflineMapThemeBtn) {
      this._deleteOfflineMapThemeBtn.hidden = !this._offlineMapThemeSelect.value;
    }
  }

  async _handleImportOfflineMapThemeClick() {
    if (!platform.supportsOfflineMapImport?.()) {
      this._notify('離線底圖匯入僅支援 App 版', 'warning');
      return;
    }
    if (this._importOfflineMapThemeBtn) {
      if (!this._canStartProgress()) return;
      this._importOfflineMapThemeBtn.disabled = true;
    } else if (!this._canStartProgress()) return;
    let task = null;
    try {
      const nativeTheme = await platform.importOfflineMapTheme();
      if (nativeTheme?.cancelled) return;
      task = this._beginProgress({
        title: '匯入主題風格', detail: '註冊主題風格...', lockScope: 'none',
      });
      const theme = await addOfflineMapTheme({
        ...nativeTheme,
        platform: nativeTheme?.platform || platform.getPlatform?.() || platform.name,
      });
      if (!theme) throw new Error('不支援的主題風格格式');
      await setActiveOfflineMapTheme(theme.id);
      document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-theme-changed', {
        detail: { theme },
      }));
      this._notify(`${translatePhrase('已匯入主題風格')}：${theme.name}`, 'success');
    } catch (err) {
      console.error('Offline map theme import failed:', err);
      this._notify(err.message || '離線底圖主題匯入失敗', 'error');
    } finally {
      task?.end();
      await this.updateOfflineMapSourceInfo();
    }
  }

  async _handleOfflineMapThemeChange() {
    const themeId = this._offlineMapThemeSelect?.value || '';
    const activeTheme = await setActiveOfflineMapTheme(themeId);
    if (this._deleteOfflineMapThemeBtn) {
      this._deleteOfflineMapThemeBtn.hidden = !activeTheme;
    }
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-theme-changed', {
      detail: { theme: activeTheme || null },
    }));
  }

  async _handleDeleteOfflineMapThemeClick() {
    const themeId = this._offlineMapThemeSelect?.value || '';
    if (!themeId) return;
    if (this._deleteOfflineMapThemeBtn) this._deleteOfflineMapThemeBtn.disabled = true;
    try {
      const index = await readOfflineMapSourceIndex();
      const theme = index.themes?.[themeId];
      if (theme?.storage?.dirPath || theme?.storage?.relativeDirPath) {
        await platform.deleteOfflineMapTheme?.(theme.storage);
      }
      await removeOfflineMapTheme(themeId);
      document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-theme-changed', {
        detail: { theme: null },
      }));
      await this.updateOfflineMapSourceInfo();
      this._notify(translatePhrase('已移除主題風格'), 'success');
    } catch (err) {
      console.error('Offline map theme delete failed:', err);
      this._notify(err.message || '移除主題風格失敗', 'error');
    } finally {
      if (this._deleteOfflineMapThemeBtn) this._deleteOfflineMapThemeBtn.disabled = false;
    }
  }

  _handleOfflineMapDownloadClick(event) {
    const button = event.target.closest?.('[data-offline-map-download]');
    if (!button) return;
    const url = OFFLINE_MAP_DOWNLOAD_URLS[button.dataset.offlineMapDownload];
    if (!url) return;
    try {
      // Capacitor opens the native browser; web falls back to window.open.
      platform.openExternalUrl(url);
    } catch (err) {
      console.warn('Offline map download link open failed:', err);
      this._notify('開啟下載頁面失敗', 'error');
    }
  }

  _handleOfflineRoutingDownloadClick(event) {
    const button = event.target.closest?.('[data-offline-routing-download]');
    if (!button) return;
    const url = OFFLINE_ROUTING_DOWNLOAD_URLS[button.dataset.offlineRoutingDownload];
    if (!url) return;
    try {
      platform.openExternalUrl(url);
    } catch (err) {
      console.warn('Offline routing download link open failed:', err);
      this._notify('開啟下載頁面失敗', 'error');
    }
  }

  async _handleImportOfflineRoutingClick() {
    if (!platform.supportsOfflineRouting?.()) {
      this._notify('離線導航路網僅支援 Android App', 'warning');
      return;
    }
    if (!this._canStartProgress()) return;
    if (this._importOfflineRoutingBtn) this._importOfflineRoutingBtn.disabled = true;
    let task = null;
    try {
      const nativeSeg = await platform.importOfflineRoutingSegment();
      if (nativeSeg?.cancelled) return;
      task = this._beginProgress({
        title: '匯入路網', detail: '註冊離線路網...', lockScope: 'none',
      });
      const segment = await addOfflineRoutingSegment({
        ...nativeSeg,
        platform: nativeSeg?.platform || platform.getPlatform?.() || platform.name,
      });
      if (!segment) throw new Error('離線路網匯入失敗');
      this._notify(`${translatePhrase('已匯入離線路網')}：${segment.filename}`, 'success');
    } catch (err) {
      console.error('Offline routing segment import failed:', err);
      this._notify(err.message || '離線路網匯入失敗', 'error');
    } finally {
      task?.end();
      await this.updateOfflineMapSourceInfo();
    }
  }

  async _handleOfflineRoutingListClick(event) {
    const button = event.target.closest?.('[data-delete-offline-routing-id]');
    if (!button) return;
    const segId = button.dataset.deleteOfflineRoutingId;
    if (!segId) return;
    button.disabled = true;
    try {
      const index = await readOfflineMapSourceIndex();
      const seg = index.routingSegments?.[segId];
      if (seg?.storage?.storedPath || seg?.storage?.relativePath) {
        await platform.deleteOfflineRoutingSegment?.(seg.storage);
      }
      await removeOfflineRoutingSegment(segId);
      await this.updateOfflineMapSourceInfo();
      this._notify('已移除離線路網', 'success');
    } catch (err) {
      console.error('Offline routing segment delete failed:', err);
      this._notify('移除離線路網失敗', 'error');
      button.disabled = false;
    }
  }

  _renderOfflineRoutingSegments(segments = [], capabilities = {}) {
    const routingSupported = capabilities.supported === true && capabilities.offlineRouting === true;
    const sorted = [...segments].sort((a, b) => String(a.tileName || '').localeCompare(String(b.tileName || '')));
    if (this._offlineRoutingList) {
      this._offlineRoutingList.textContent = '';
      if (sorted.length === 0) {
        this._offlineRoutingList.appendChild(this._createEmptyPackMessage(
          routingSupported ? '尚無離線導航路網' : '離線導航路網僅支援 Android App'
        ));
      } else {
        sorted.forEach((seg) => {
          const item = document.createElement('div');
          item.className = 'offline-pack-item offline-routing-segment-item';
          item.dataset.offlineRoutingId = seg.id || '';
          const content = document.createElement('div');
          content.className = 'offline-pack-content';
          const title = document.createElement('div');
          title.className = 'offline-pack-title';
          title.textContent = seg.filename || seg.tileName || seg.id;
          const meta = document.createElement('div');
          meta.className = 'offline-pack-meta';
          const parts = ['BRouter .rd5', this._formatByteSize(seg.sizeBytes), this._formatPackDate(seg.createdAt)].filter(Boolean);
          meta.textContent = parts.join(' · ');
          content.append(title, meta);
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'icon-btn offline-pack-delete';
          delBtn.dataset.deleteOfflineRoutingId = seg.id || '';
          delBtn.title = translatePhrase('移除此離線路網');
          delBtn.setAttribute('aria-label', translatePhrase('移除此離線路網'));
          delBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4h-3.5z" fill="currentColor"/></svg>';
          item.append(content, delBtn);
          this._offlineRoutingList.appendChild(item);
        });
      }
    }
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-routing-segments-changed', {
      detail: { segments: sorted, supported: routingSupported },
    }));
  }

  async _handleImportOfflineMapClick() {
    if (!platform.supportsOfflineMapImport?.()) {
      this._notify('離線底圖匯入僅支援 App 版', 'warning');
      return;
    }

    if (!this._canStartProgress()) return;
    if (this._importOfflineMapBtn) this._importOfflineMapBtn.disabled = true;
    // Copying a Mapsforge .map base map out of the picker runs to hundreds of
    // megabytes. The task is raised only after the picker returns, so the
    // progress readout never covers the native file chooser.
    let task = null;
    try {
      const nativeSource = await platform.importOfflineMapSource();
      if (nativeSource?.cancelled) return;
      task = this._beginProgress({
        title: '匯入離線底圖', detail: '註冊底圖來源...', lockScope: 'none',
      });
      const source = await addOfflineMapSource({
        ...nativeSource,
        source: 'native-import',
        platform: nativeSource?.platform || platform.getPlatform?.() || platform.name,
      });
      if (!source) throw new Error('不支援的離線底圖格式');
      await this.updateOfflineMapSourceInfo();
      this._notify(`已匯入離線底圖：${source.name}`, 'success');
    } catch (err) {
      console.error('Offline map source import failed:', err);
      this._notify(err.message || '離線底圖匯入失敗', 'error');
    } finally {
      task?.end();
      await this.updateOfflineMapSourceInfo();
    }
  }

  async _handleOfflineMapSourceListClick(event) {
    const activateButton = event.target.closest?.('[data-activate-offline-map-id]');
    if (activateButton) {
      const sourceId = activateButton.dataset.activateOfflineMapId;
      if (!sourceId) return;
      activateButton.disabled = true;
      try {
        const source = await getOfflineMapSource(sourceId);
        if (!source) throw new Error('找不到離線底圖來源');
        document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-source-activate', {
          detail: { source },
        }));
      } finally {
        activateButton.disabled = false;
      }
      return;
    }

    const button = event.target.closest?.('[data-delete-offline-map-id]');
    if (!button) return;
    const sourceId = button.dataset.deleteOfflineMapId;
    if (!sourceId) return;
    button.disabled = true;
    try {
      const source = await getOfflineMapSource(sourceId);
      if (source?.storage?.storedPath || source?.storage?.relativePath) {
        await platform.deleteOfflineMapSource?.(source.storage);
      }
      await removeOfflineMapSource(sourceId);
      document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-source-delete', {
        detail: { sourceId },
      }));
      await this.updateOfflineMapSourceInfo();
      this._notify('已移除離線底圖來源', 'success');
    } catch (err) {
      console.error('Offline map source delete failed:', err);
      this._notify('移除離線底圖來源失敗', 'error');
      button.disabled = false;
    }
  }

  _renderTilePacks(packs, { unsupported = false, cachedTileEntries = 0, cachedUrls = null } = {}) {
    if (!this._packList) return;
    this._packList.textContent = '';
    const sortedPacks = [...packs].sort((a, b) => {
      const at = Date.parse(a.createdAt || '') || 0;
      const bt = Date.parse(b.createdAt || '') || 0;
      return bt - at;
    });

    if (this._clearCacheBtn) {
      this._clearCacheBtn.disabled = unsupported || (cachedTileEntries === 0 && sortedPacks.length === 0);
    }

    if (unsupported) {
      this._packList.appendChild(this._createEmptyPackMessage('離線快取不支援'));
      return;
    }

    if (sortedPacks.length === 0) {
      this._packList.appendChild(this._createEmptyPackMessage('尚無離線圖磚包'));
      return;
    }

    sortedPacks.forEach((pack) => this._packList.appendChild(this._createPackItem(pack, cachedUrls)));
  }

  _renderOfflineMapSources(sources, capabilities = {}, activeTheme = null) {
    if (!this._offlineMapSourceList) return;
    this._offlineMapSourceList.textContent = '';
    const sortedSources = [...sources].sort((a, b) => {
      const at = Date.parse(a.createdAt || '') || 0;
      const bt = Date.parse(b.createdAt || '') || 0;
      return bt - at;
    });

    if (sortedSources.length === 0) {
      const message = capabilities.supported
        ? '尚無離線底圖來源'
        : 'Web 版不支援魯地圖離線底圖匯入';
      this._offlineMapSourceList.appendChild(this._createEmptyPackMessage(message));
    } else {
      sortedSources.forEach((source) => {
        this._offlineMapSourceList.appendChild(this._createOfflineMapSourceItem(source, capabilities));
      });
    }

    const renderableSources = sortedSources.filter((s) => this._isOfflineMapSourceRenderable(s, capabilities));
    document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-sources-changed', {
      detail: { sources: renderableSources, activeTheme },
    }));
  }

  _createEmptyPackMessage(message) {
    const empty = document.createElement('div');
    empty.className = 'offline-pack-empty';
    empty.textContent = translatePhrase(message);
    return empty;
  }

  _createPackItem(pack, cachedUrls = null) {
    const item = document.createElement('div');
    item.className = 'offline-pack-item';
    item.dataset.packId = pack.id || '';

    const content = document.createElement('div');
    content.className = 'offline-pack-content';

    const title = document.createElement('div');
    title.className = 'offline-pack-title';
    title.textContent = this._formatPackTitle(pack);

    const meta = document.createElement('div');
    meta.className = 'offline-pack-meta';
    meta.textContent = this._formatPackMeta(pack, cachedUrls);

    content.append(title, meta);
    item.append(content, this._createDeleteButton(pack));
    return item;
  }

  _createDeleteButton(pack) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-btn offline-pack-delete';
    button.dataset.deletePackId = pack.id || '';
    button.title = translatePhrase('刪除此圖磚包');
    button.setAttribute('aria-label', translatePhrase('刪除此圖磚包'));
    button.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4h-3.5z" fill="currentColor"/></svg>';
    return button;
  }

  _createOfflineMapSourceItem(source, capabilities = {}) {
    const item = document.createElement('div');
    item.className = 'offline-pack-item offline-map-source-item';
    item.dataset.offlineMapSourceId = source.id || '';

    const content = document.createElement('div');
    content.className = 'offline-pack-content';

    const title = document.createElement('div');
    title.className = 'offline-pack-title';
    title.textContent = source.name || translatePhrase('離線底圖來源');

    const meta = document.createElement('div');
    meta.className = 'offline-pack-meta';
    meta.textContent = this._formatOfflineMapSourceMeta(source);

    const actions = document.createElement('div');
    actions.className = 'offline-pack-inline-actions';
    actions.append(
      this._createOfflineMapSourceUseButton(source, capabilities),
      this._createOfflineMapSourceDeleteButton(source)
    );

    content.append(title, meta);
    item.append(content, actions);
    return item;
  }

  _createOfflineMapSourceUseButton(source, capabilities = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-btn offline-map-source-use';
    button.dataset.activateOfflineMapId = source.id || '';
    const renderable = this._isOfflineMapSourceRenderable(source, capabilities);
    button.disabled = !renderable;
    button.title = translatePhrase(renderable ? '使用此離線底圖' : this._offlineMapRendererStatusLabel(source.rendererStatus));
    button.setAttribute('aria-label', translatePhrase('使用此離線底圖'));
    button.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 2 4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3zm-1 14.6-3.3-3.3 1.4-1.4 1.9 1.9 4.9-4.9 1.4 1.4-6.3 6.3z" fill="currentColor"/></svg>';
    return button;
  }

  _createOfflineMapSourceDeleteButton(source) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-btn offline-pack-delete';
    button.dataset.deleteOfflineMapId = source.id || '';
    button.title = translatePhrase('移除此離線底圖來源');
    button.setAttribute('aria-label', translatePhrase('移除此離線底圖來源'));
    button.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4h-3.5z" fill="currentColor"/></svg>';
    return button;
  }

  _formatPackTitle(pack) {
    const routeName = pack.route?.name;
    if (routeName) return `${routeName} · ${this._sourceLabel(pack.source)}`;
    const providerName = pack.provider?.name || pack.layer || translatePhrase('未知圖層');
    return `${providerName} · ${this._sourceLabel(pack.source)}`;
  }

  _formatPackMeta(pack, cachedUrls = null) {
    const expected = Number(pack.expectedTileCount || 0);
    const cached = Number(pack.cachedTileCount || 0);
    const urlCount = Number(pack.tileUrlCount || pack.tileUrls?.length || 0);
    const tileSize = this._formatByteSize(pack.tileBytes);
    const createdAt = this._formatPackDate(pack.createdAt);
    const providerName = pack.provider?.name || pack.layer || translatePhrase('未知圖層');
    const routeDistance = this._formatDistance(pack.route?.distanceM);
    const waypointCount = Number(pack.route?.waypointCount || 0);
    const routeParts = [
      routeDistance,
      waypointCount > 0 ? `${waypointCount} ${translatePhrase('航點')}` : '',
    ].filter(Boolean);
    const parts = [
      providerName,
      ...(routeParts.length ? [routeParts.join(' / ')] : []),
      `${cached}/${expected} ${translatePhrase('張圖磚')}`,
      ...(tileSize ? [tileSize] : []),
      `${urlCount} URL`,
      createdAt,
      this._packAvailabilityLabel(pack, cachedUrls),
    ];
    return parts.join(' · ');
  }

  _formatPackDate(value) {
    if (!value) return translatePhrase('未知時間');
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return translatePhrase('未知時間');
    return date.toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  _packAvailabilityLabel(pack, cachedUrls = null) {
    if (!cachedUrls || !Array.isArray(pack.tileUrls) || pack.tileUrls.length === 0) {
      return translatePhrase(pack.status === 'incomplete' ? '部分可用' : '可用');
    }
    const total = pack.tileUrls.length;
    const available = pack.tileUrls.filter((url) => cachedUrls.has(url)).length;
    if (available <= 0) return translatePhrase('已遺失');
    if (available < total || pack.status === 'incomplete') return translatePhrase('部分可用');
    return translatePhrase('可用');
  }

  _formatDistance(meters) {
    const value = Number(meters || 0);
    if (!Number.isFinite(value) || value <= 0) return '';
    if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)} km`;
    return `${Math.round(value)} m`;
  }

  _formatOfflineMapSourceMeta(source) {
    const parts = [
      this._offlineMapFormatLabel(source.format, source),
      this._formatByteSize(source.file?.sizeBytes),
      this._formatPackDate(source.createdAt),
      this._offlineMapRendererStatusLabel(source.rendererStatus),
    ].filter(Boolean);
    const checksum = source.file?.checksumSha256;
    if (checksum) parts.push(`SHA-256 ${String(checksum).slice(0, 12)}`);
    return parts.join(' · ');
  }

  _offlineMapFormatLabel(format, source = null) {
    if (format === 'mbtiles' && String(source?.tileMimeType || '').toLowerCase().includes('protobuf')) {
      return 'MBTiles (MVT)';
    }
    const labels = {
      mapsforge: 'Mapsforge .map',
      mbtiles: 'MBTiles',
    };
    return labels[format] || translatePhrase('離線底圖');
  }

  _offlineMapRendererStatusLabel(status) {
    const labels = {
      'pending-native-renderer': '待接原生渲染',
      'unsupported-vector-tiles': '向量 MBTiles 尚未支援',
      ready: '可用',
      disabled: '停用',
    };
    return translatePhrase(labels[status] || '已匯入');
  }

  _isOfflineMapSourceRenderable(source, capabilities = {}) {
    const renderFormats = new Set(capabilities.renderFormats || []);
    return source?.rendererStatus === 'ready'
      && source?.format
      && renderFormats.has(source.format)
      && platform.supportsOfflineMapRendering?.();
  }

  _sourceLabel(source) {
    const labels = {
      import: '匯入',
      export: '匯出',
      'route-cache': '路線快取',
      'area-cache': '範圍快取',
    };
    return translatePhrase(labels[source] || '離線圖磚包');
  }

  _formatByteSize(bytes) {
    const value = Number(bytes || 0);
    if (!Number.isFinite(value) || value <= 0) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = value;
    let unitIndex = 0;
    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }
    const digits = unitIndex === 0 || size >= 10 ? 0 : 1;
    return `${size.toFixed(digits)} ${units[unitIndex]}`;
  }

  lng2tile(lon, zoom) {
    return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
  }

  lat2tile(lat, zoom) {
    return Math.floor(
      ((1 -
        Math.log(
          Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)
        ) /
          Math.PI) /
        2) *
        Math.pow(2, zoom)
    );
  }

  buildTileUrl(urlTemplate, z, x, y, subdomain = 'a') {
    return urlTemplate
      .replace('{z}', z)
      .replace('{x}', x)
      .replace('{y}', y)
      .replace('{s}', subdomain)
      .replace('{r}', '');
  }

  async downloadArea(bounds, layerInfo, onProgress) {
    if (!('caches' in window)) throw new Error('不支援離線快取');

    // Download zooms 12 to 15 (reasonable balance for hiking)
    const minZ = 12;
    const maxZ = Math.min(15, layerInfo.maxZoom);
    const urlsToCache = [];

    for (let z = minZ; z <= maxZ; z++) {
      let xMin = this.lng2tile(bounds.getWest(), z);
      let xMax = this.lng2tile(bounds.getEast(), z);
      let yMin = this.lat2tile(bounds.getNorth(), z);
      let yMax = this.lat2tile(bounds.getSouth(), z);

      if (xMin > xMax) [xMin, xMax] = [xMax, xMin];
      if (yMin > yMax) [yMin, yMax] = [yMax, yMin];

      for (let x = xMin; x <= xMax; x++) {
        for (let y = yMin; y <= yMax; y++) {
          const url = this.buildTileUrl(layerInfo.urlTemplate, z, x, y);
          urlsToCache.push(url);
        }
      }
    }

    if (urlsToCache.length > 2000) {
      throw new Error(`範圍過大 (${urlsToCache.length} 張瓦片)，限制為 2000 張。請拉近畫面。`);
    }

    if (urlsToCache.length === 0) return;

    const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
    const cachedTileUrls = new Set();
    let count = 0;
    onProgress(0, urlsToCache.length);

    // Fetch concurrently in chunks
    const chunkSize = 10;
    for (let i = 0; i < urlsToCache.length; i += chunkSize) {
      const chunk = urlsToCache.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (url) => {
          try {
            const resp = await fetch(url, { mode: 'no-cors' });
            await cache.put(url, resp);
            cachedTileUrls.add(url);
          } catch (e) {
            // Silently ignore individual tile failures
          }
          count++;
        })
      );
      onProgress(count, urlsToCache.length);
    }
    await addOfflineTilePack({
      source: 'area-cache',
      status: cachedTileUrls.size === urlsToCache.length ? 'complete' : 'incomplete',
      layer: layerInfo.name || null,
      bounds: {
        north: bounds.getNorth(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        west: bounds.getWest(),
      },
      minZoom: minZ,
      maxZoom: maxZ,
      expectedTileCount: urlsToCache.length,
      cachedTileCount: cachedTileUrls.size,
      provider: layerInfo.provider || null,
      tileUrls: [...cachedTileUrls],
    });
    this.updateCacheInfo();
  }

  /**
   * Download tiles covering the route corridor (±2 tiles buffer around each route point)
   * @param {Array} routeCoords - [[lat, lng], ...]
   * @param {Object} layerInfo - { urlTemplate, maxZoom }
   * @param {Function} onProgress - (current, total) callback
   */
  async downloadRoute(routeCoords, layerInfo, onProgress) {
    if (!routeCoords || routeCoords.length < 2) throw new Error('尚無路線資料');
    if (!('caches' in window)) throw new Error('不支援離線快取');

    const minZ = 12;
    const maxZ = Math.min(15, layerInfo.maxZoom);
    const bufferTiles = 2;
    const tileSet = new Set();

    // Sample route to ~500m intervals to avoid redundant tile calculations
    const sampled = this._sampleRoute(routeCoords, 500);

    for (const [lat, lng] of sampled) {
      for (let z = minZ; z <= maxZ; z++) {
        const tx = this.lng2tile(lng, z);
        const ty = this.lat2tile(lat, z);
        for (let dx = -bufferTiles; dx <= bufferTiles; dx++) {
          for (let dy = -bufferTiles; dy <= bufferTiles; dy++) {
            tileSet.add(`${z}/${tx + dx}/${ty + dy}`);
          }
        }
      }
    }

    const urlsToCache = [...tileSet].map(key => {
      const [z, x, y] = key.split('/').map(Number);
      return this.buildTileUrl(layerInfo.urlTemplate, z, x, y);
    });
    const routeBounds = this._boundsForCoords(routeCoords);

    if (urlsToCache.length > 5000) {
      throw new Error(`路線範圍過大 (${urlsToCache.length} 張瓦片)，請縮短路線後再試。`);
    }

    if (urlsToCache.length === 0) return;

    const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
    const cachedTileUrls = new Set();
    let count = 0;
    onProgress(0, urlsToCache.length);

    const chunkSize = 10;
    for (let i = 0; i < urlsToCache.length; i += chunkSize) {
      const chunk = urlsToCache.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (url) => {
          try {
            const resp = await fetch(url, { mode: 'no-cors' });
            await cache.put(url, resp);
            cachedTileUrls.add(url);
          } catch (e) {
            // Silently ignore individual tile failures
          }
          count++;
        })
      );
      onProgress(count, urlsToCache.length);
    }
    await addOfflineTilePack({
      source: 'route-cache',
      status: cachedTileUrls.size === urlsToCache.length ? 'complete' : 'incomplete',
      layer: layerInfo.name || null,
      bounds: routeBounds,
      minZoom: minZ,
      maxZoom: maxZ,
      expectedTileCount: urlsToCache.length,
      cachedTileCount: cachedTileUrls.size,
      provider: layerInfo.provider || null,
      tileUrls: [...cachedTileUrls],
    });
    this.updateCacheInfo();
  }

  /**
   * Sample route coordinates at a given interval (meters)
   */
  _boundsForCoords(coords) {
    if (!coords?.length) return null;
    const lats = coords.map(([lat]) => lat);
    const lngs = coords.map(([, lng]) => lng);
    return {
      north: Math.max(...lats),
      south: Math.min(...lats),
      east: Math.max(...lngs),
      west: Math.min(...lngs),
    };
  }

  _sampleRoute(coords, intervalMeters) {
    if (coords.length === 0) return [];
    const result = [coords[0]];
    let accDist = 0;
    for (let i = 1; i < coords.length; i++) {
      accDist += haversineDistance(coords[i - 1], coords[i]);
      if (accDist >= intervalMeters) {
        result.push(coords[i]);
        accDist = 0;
      }
    }
    const last = coords[coords.length - 1];
    if (result[result.length - 1] !== last) result.push(last);
    return result;
  }

  _haversine([lat1, lng1], [lat2, lng2]) {
    const R = 6371000;
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lng2 - lng1) * Math.PI) / 180;
    const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}
