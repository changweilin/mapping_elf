/**
 * Map Pack (.melmap) export/import helper controller.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import L from 'leaflet';
import { estimateMapPackTiles } from '../modules/tileEstimator.js';
import { formatDistance } from '../modules/utils.js';
import { translatePhrase } from '../modules/i18n.js';
import { platform } from '../platform/index.js';

export function createMapPackController(ctx) {
  // =========== Map Pack (.melmap) helpers ===========

  const OFFLINE_TILE_EXPORT_UNAVAILABLE_MESSAGE = '此圖層暫不支援離線圖磚匯出';
  let mapPackTilePreviewRun = 0;

  function getOfflineTileExportPolicy(layerInfo = ctx.mapManager.getCurrentLayerInfo()) {
    const policy = layerInfo?.provider?.offlineTileExport;
    if (policy?.allowed === false) {
      return {
        allowed: false,
        reason: policy.reason || OFFLINE_TILE_EXPORT_UNAVAILABLE_MESSAGE,
      };
    }
    return { allowed: true, reason: '' };
  }

  function _estimateTileCountForMapPack(layerInfo = ctx.mapManager.getCurrentLayerInfo()) {
    if (ctx.currentRouteCoords.length < 2) return { count: 0, layer: null };
    if (!layerInfo) return { count: 0, layer: null };
    const bounds = L.latLngBounds(ctx.currentRouteCoords).pad(0.05);
    const estimate = estimateMapPackTiles(bounds, layerInfo);
    return { count: estimate.tileCount, layer: ctx.mapManager.currentLayerName };
  }

  function formatMapPackTileEstimate(est, bytePreview = null) {
    if (!est?.count) return '';
    const parts = [`約 ${est.count} 張`];
    if (est.layer) parts.push(est.layer);
    if (bytePreview?.estimatedBytes > 0) {
      parts.push(`${translatePhrase('預估')} ${formatByteSize(bytePreview.estimatedBytes)}`);
    }
    return `(${parts.join(',')})`;
  }

  async function updateMapPackTileBytePreview(runId, info, est, layerInfo) {
    if (!info || !est?.count) return;
    try {
      const { estimateOfflineTilePackBytes } = await ctx.ensureOfflineTileIndexModule();
      const bytePreview = await estimateOfflineTilePackBytes({
        layer: est.layer,
        providerId: layerInfo?.provider?.id,
        tileCount: est.count,
      });
      if (runId !== mapPackTilePreviewRun || !bytePreview?.estimatedBytes) return;
      if (!info.isConnected || info.dataset.i18n) return;
      info.textContent = formatMapPackTileEstimate(est, bytePreview);
    } catch (err) {
      console.warn('Map pack byte preview failed:', err);
    }
  }

  function updateMapPackTileOptionState() {
    const checkbox = document.getElementById('mappack-inc-tiles');
    const info = document.getElementById('mappack-tiles-info');
    const option = checkbox?.closest('.export-option');
    const layerInfo = ctx.mapManager.getCurrentLayerInfo();
    const policy = getOfflineTileExportPolicy(layerInfo);
    const previewRun = ++mapPackTilePreviewRun;

    if (!checkbox) return policy;

    if (!policy.allowed) {
      const reason = policy.reason || OFFLINE_TILE_EXPORT_UNAVAILABLE_MESSAGE;
      if (checkbox.dataset.providerDisabled !== '1') {
        checkbox.dataset.providerPrevChecked = checkbox.checked ? '1' : '0';
      }
      checkbox.checked = false;
      checkbox.disabled = true;
      checkbox.dataset.providerDisabled = '1';
      checkbox.title = translatePhrase(reason);
      option?.classList.add('is-disabled');
      if (info) {
        info.textContent = translatePhrase(reason);
        info.dataset.i18n = reason;
      }
      return policy;
    }

    checkbox.disabled = false;
    checkbox.removeAttribute('title');
    option?.classList.remove('is-disabled');
    if (checkbox.dataset.providerDisabled === '1') {
      checkbox.checked = checkbox.dataset.providerPrevChecked !== '0';
    }
    delete checkbox.dataset.providerDisabled;
    delete checkbox.dataset.providerPrevChecked;

    if (info) {
      delete info.dataset.i18n;
      const est = _estimateTileCountForMapPack(layerInfo);
      info.textContent = formatMapPackTileEstimate(est);
      updateMapPackTileBytePreview(previewRun, info, est, layerInfo);
    }
    return policy;
  }

  function formatByteSize(bytes) {
    const value = Number(bytes || 0);
    if (!Number.isFinite(value) || value <= 0) return '0 B';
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

  async function doExportMapPack(filenameBase, routeName = 'Mapping Elf Track', plan = ctx.readExportPlan()) {
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    const includeRoute = plan.includeRoute;
    const includeWeather = plan.includeWeather;
    const includeTiles = plan.includeTiles;
    const includeState = plan.includeState;
    if (includeTiles) {
      const tilePolicy = getOfflineTileExportPolicy();
      if (!tilePolicy.allowed) {
        ctx.showNotification(tilePolicy.reason || OFFLINE_TILE_EXPORT_UNAVAILABLE_MESSAGE, 'warning');
        updateMapPackTileOptionState();
        return;
      }
    }
    if (!includeRoute && !includeTiles && !includeState) {
      ctx.showNotification('請至少勾選一項離線地圖包內容', 'warning');
      return;
    }

    const layerInfo = ctx.mapManager.getCurrentLayerInfo();
    const bounds = includeTiles && ctx.currentRouteCoords.length >= 2
      ? L.latLngBounds(ctx.currentRouteCoords).pad(0.05)
      : null;

    const { exportCoords, exportElevations } = ctx.getExportRouteData();

    const gpxXml = includeRoute
      ? (await ctx.ensureRouteExporters()).GpxExporter.generate(
        ctx.collectExportData(),
        exportCoords,
        exportElevations,
        routeName,
        { includeWeather }
      )
      : null;
    const routeMeta = includeRoute ? ctx.buildExportRouteMeta(routeName, exportCoords) : null;

    // Display-only progress: exporting snapshots the data up front, so the user
    // may keep editing while tiles download/zip.
    const busyTask = ctx.beginRouteWeatherBusyTask({ title: '匯出分享包', detail: '準備資料...', lockScope: 'none' });

    try {
      const { MapPackExporter } = await ctx.ensureMapPackModules();
      const {
        blob,
        filename,
        tileCount,
        downloadedTileCount,
        downloadedTileBytes,
        zipBytes,
      } = await MapPackExporter.export({
        bounds,
        routeCoords: ctx.currentRouteCoords,
        layerInfo: layerInfo && { ...layerInfo, name: ctx.mapManager.currentLayerName },
        includeRoute,
        includeWeather,
        includeTiles,
        includeState,
        sharePreset: plan.preset,
        routeMeta,
        gpxXml,
        filenameBase,
        onProgress: (cur, total, phase) => {
          const pct = Math.round((cur / Math.max(total, 1)) * 100);
          busyTask.set({
            detail: phase === 'zip' ? '打包中...' : `圖磚 ${cur}/${total}`,
            progress: pct,
          });
        },
      });
      await platform.shareFile({
        filename,
        mimeType: 'application/vnd.mappingelf.melmap+zip',
        content: blob,
      });
      const parts = [];
      if (includeRoute) parts.push('路線');
      if (includeRoute && includeWeather) parts.push('天氣');
      if (includeTiles) {
        const tilePart = downloadedTileCount === tileCount
          ? `${tileCount} 張圖磚`
          : `${downloadedTileCount}/${tileCount} 張圖磚`;
        const tileSize = downloadedTileBytes > 0 ? `圖磚 ${formatByteSize(downloadedTileBytes)}` : '';
        parts.push(tileSize ? `${tilePart} · ${tileSize}` : tilePart);
      }
      if (includeState) parts.push('設定');
      const zipSize = zipBytes > 0 ? `，檔案 ${formatByteSize(zipBytes)}` : '';
      ctx.showNotification(`分享包已建立 (${parts.join('、')}${zipSize})`, 'success');
    } catch (err) {
      ctx.showNotification(err.message || '匯出失敗', 'error');
      console.error(err);
    } finally {
      busyTask.end();
    }
  }

  let _pendingMappack = null;

  function _closeMappackImportModal() {
    document.body.classList.remove('modal-open');
    ctx.mappackImportModal?.classList.add('hidden');
    _pendingMappack = null;
  }

  // Accidental backdrop click-to-close removed to "lock" UI.
  // mappackImportModal?.addEventListener('click', (e) => {
  //   if (e.target === mappackImportModal) _closeMappackImportModal();
  // });
  document.getElementById('btn-mappack-import-cancel')?.addEventListener('click', _closeMappackImportModal);

  function exportPresetLabel(preset) {
    return ctx.EXPORT_PRESET_CONFIG[preset]?.label || preset || '自訂內容';
  }

  function formatManifestTileSummary(manifest = {}) {
    const providerName = manifest.tileProvider?.name || manifest.resources?.tiles?.provider?.name || manifest.layer || '未知圖層';
    const expected = Number(manifest.tileCount || manifest.resources?.tiles?.expectedTileCount || 0);
    const cached = Number(manifest.downloadedTileCount || manifest.resources?.tiles?.cachedTileCount || expected || 0);
    const bytes = Number(manifest.downloadedTileBytes || manifest.resources?.tiles?.tileBytes || 0);
    const size = bytes > 0 ? `，${formatByteSize(bytes)}` : '';
    return `${providerName}，${cached}/${expected} 張${size}`;
  }

  function formatMappackImportMeta(parsed) {
    const manifest = parsed?.manifest || {};
    const createdAt = manifest.createdAt ? new Date(manifest.createdAt).toLocaleString() : '—';
    const parts = [
      `來源:${manifest.generator || '—'}`,
      `建立:${createdAt}`,
    ];
    if (manifest.sharePreset) parts.push(`Preset:${exportPresetLabel(manifest.sharePreset)}`);
    if (parsed.hasGpx) {
      const routeBits = [manifest.route?.name || '路線'];
      if (manifest.route?.distanceM) routeBits.push(formatDistance(manifest.route.distanceM));
      if (manifest.includes?.weather) routeBits.push('含天氣');
      parts.push(`路線:${routeBits.join(' / ')}`);
    }
    if (parsed.hasTiles) parts.push(`離線包:${formatManifestTileSummary(manifest)}`);
    if (parsed.hasState) {
      const keyCount = manifest.resources?.state?.keyCount;
      parts.push(`設定:${Number.isFinite(Number(keyCount)) ? `${keyCount} 項` : '可還原'}`);
    }
    return parts.join(' · ');
  }

  async function openMappackImportModal(file) {
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    // Unzipping a tile-bearing .melmap takes seconds before the modal can open;
    // display-only ('none') because nothing is applied until the user confirms.
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: '讀取離線地圖包', detail: '解壓縮檔案...', lockScope: 'none',
    });
    try {
      const { MapPackImporter } = await ctx.ensureMapPackModules();
      const parsed = await MapPackImporter.parse(file);
      _pendingMappack = parsed;

      const restoreRoute = document.getElementById('mappack-restore-route');
      const restoreTiles = document.getElementById('mappack-restore-tiles');
      const restoreState = document.getElementById('mappack-restore-state');
      restoreRoute.checked = parsed.hasGpx;
      restoreRoute.disabled = !parsed.hasGpx;
      restoreRoute.parentElement.style.opacity = parsed.hasGpx ? '1' : '0.4';
      restoreTiles.checked = parsed.hasTiles;
      restoreTiles.disabled = !parsed.hasTiles;
      restoreTiles.parentElement.style.opacity = parsed.hasTiles ? '1' : '0.4';
      restoreState.checked = parsed.hasState;
      restoreState.disabled = !parsed.hasState;
      restoreState.parentElement.style.opacity = parsed.hasState ? '1' : '0.4';

      const tilesInfo = document.getElementById('mappack-import-tiles-info');
      if (tilesInfo) tilesInfo.textContent = parsed.hasTiles
        ? `（${formatManifestTileSummary(parsed.manifest)}）`
        : '';

      const meta = document.getElementById('mappack-import-meta');
      if (meta) {
        meta.textContent = formatMappackImportMeta(parsed);
      }

      document.body.classList.add('modal-open');
      ctx.mappackImportModal.classList.remove('hidden');
    } catch (err) {
      ctx.showNotification(err.message || '檔案解析失敗', 'error');
      console.error(err);
    } finally {
      busyTask.end();
    }
  }

  document.getElementById('btn-mappack-import-confirm')?.addEventListener('click', async () => {
    if (!_pendingMappack) return;
    if (ctx.hasActiveLongComputeTask()) { ctx.showLongComputeBusyNotice(); return; }
    const restoreRoute = document.getElementById('mappack-restore-route').checked;
    const restoreTiles = document.getElementById('mappack-restore-tiles').checked;
    const restoreState = document.getElementById('mappack-restore-state').checked;

    if (!restoreRoute && !restoreTiles && !restoreState) {
      ctx.showNotification('至少需勾選一項', 'warning');
      return;
    }

    const parsed = _pendingMappack;
    _closeMappackImportModal(); // Centralized close path handles body class removal

    // A route/state restore overwrites waypoints under the user's hands, so it
    // takes the route lock while it applies. A tiles-only restore touches nothing
    // the user can edit, so it stays display-only and leaves editing free. Like a
    // GPX import this supersedes rather than refuses: the route apply below runs
    // through applyImportedResult, which cancels any in-flight plan.
    const busyTask = ctx.beginRouteWeatherBusyTask({
      title: '匯入離線地圖包',
      detail: '準備還原...',
      lockScope: (restoreRoute || restoreState) ? 'route' : 'none',
    });

    try {
      const { MapPackImporter } = await ctx.ensureMapPackModules();
      const applied = await MapPackImporter.apply(parsed, {
        restoreRoute,
        restoreTiles,
        restoreState,
        onProgress: (cur, total, phase) => {
          const pct = Math.round((cur / Math.max(total, 1)) * 100);
          busyTask.set({
            detail: phase === 'tiles' ? `還原圖磚 ${cur}/${total}` : '還原中...',
            progress: pct,
          });
        },
      });

      if (applied.layer) {
        ctx.mapManager.switchLayer(applied.layer);
        localStorage.setItem(ctx.LS_MAP_LAYER_KEY, applied.layer);
        ctx.layerBtns.forEach((b) => b.classList.toggle('active', b.dataset.layer === applied.layer));
        ctx.offlineManager.updateCacheInfo();
        ctx.setRouteLibraryTab('offline');
      }

      if (applied.stateApplied) {
        ctx.applySettingsFromStorage();
      }

      if (applied.gpxXml) {
        try {
          const { GpxExporter } = await ctx.ensureRouteExporters();
          const result = GpxExporter.parse(applied.gpxXml);
          await ctx.applyImportedResult(result);
        } catch (err) {
          ctx.showNotification('路線還原失敗', 'error');
          console.error('GPX parse failed during mappack import:', err);
        }
      }

      const parts = [];
      if (applied.gpxXml) parts.push('路線');
      if (applied.tileCount) {
        const tileSize = applied.tileBytes ? `，${formatByteSize(applied.tileBytes)}` : '';
        parts.push(`${applied.layer || '離線包'} ${applied.tileCount} 張圖磚${tileSize}`);
      }
      if (applied.stateApplied) parts.push('設定');
      ctx.showNotification(`離線地圖包匯入完成 (${parts.join('、') || '無'})`, 'success');
    } catch (err) {
      ctx.showNotification(err.message || '匯入失敗', 'error');
      console.error('Mappack apply failed:', err);
    } finally {
      busyTask.end();
      _pendingMappack = null;
    }
  });

  const LAYER_CYCLE_ORDER = ['streets', 'topo', 'satellite'];
  const isMobileLayerMode = () => window.matchMedia('(max-width: 768px)').matches;

  function isOfflineLayerName(name) {
    return typeof name === 'string' && name.startsWith('offline:') && name.length > 'offline:'.length;
  }

  function normalizeMapLayerName(name) {
    return LAYER_CYCLE_ORDER.includes(name) ? name : 'topo';
  }

  function getPersistedMapLayer() {
    const raw = localStorage.getItem(ctx.LS_MAP_LAYER_KEY) || 'topo';
    if (isOfflineLayerName(raw)) {
      return ctx.mapManager.tileLayers?.[raw] ? raw : 'topo';
    }
    const normalized = normalizeMapLayerName(raw);
    if (raw !== normalized) {
      localStorage.setItem(ctx.LS_MAP_LAYER_KEY, normalized);
    }
    return normalized;
  }

  function syncLayerSwitcherActiveState() {
    const cur = ctx.mapManager.currentLayerName;
    document.querySelectorAll('#layer-switcher .layer-btn').forEach((b) => {
      const isActive = b.dataset.offlineLayerName
        ? b.dataset.offlineLayerName === cur
        : b.dataset.layer === cur;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function applyLayerSelection(name) {
    const layerName = normalizeMapLayerName(name);
    ctx.mapManager.switchLayer(layerName);
    localStorage.setItem(ctx.LS_MAP_LAYER_KEY, layerName);
    syncLayerSwitcherActiveState();
    ctx.updateMapOfflineBadge();
    const modal = document.getElementById('export-modal');
    if (modal && !modal.classList.contains('hidden')) updateMapPackTileOptionState();
  }

  document.addEventListener('mapping-elf:offline-map-source-activate', (event) => {
    const source = event.detail?.source;
    if (!source) return;
    const activated = ctx.mapManager.activateOfflineMapSource(source);
    if (!activated) {
      ctx.showNotification('此離線底圖尚未支援顯示', 'warning');
      return;
    }
    localStorage.setItem(ctx.LS_MAP_LAYER_KEY, ctx.mapManager.currentLayerName);
    syncLayerSwitcherActiveState();
    ctx.updateMapOfflineBadge();
    ctx.showNotification(`已切換離線底圖：${source.name || 'MBTiles'}`, 'success');
    const modal = document.getElementById('export-modal');
    if (modal && !modal.classList.contains('hidden')) updateMapPackTileOptionState();
  });

  document.addEventListener('mapping-elf:offline-map-source-delete', (event) => {
    const sourceId = event.detail?.sourceId;
    if (!sourceId) return;
    ctx.mapManager.removeOfflineMapSource(sourceId);
    if (localStorage.getItem(ctx.LS_MAP_LAYER_KEY) === `offline:${sourceId}`) {
      localStorage.setItem(ctx.LS_MAP_LAYER_KEY, ctx.mapManager.currentLayerName || 'topo');
    }
    syncLayerSwitcherActiveState();
    ctx.updateMapOfflineBadge();
  });

  const layerSwitcherEl = document.getElementById('layer-switcher');

  document.addEventListener('mapping-elf:offline-map-theme-changed', (event) => {
    ctx.mapManager.setOfflineMapTheme(event.detail?.theme || null);
  });

  ctx.routeEngine.setOfflineRouter({
    isOnline: () => platform.getNetworkStatus().connected !== false,
    calculateRoute: (payload) => platform.calculateOfflineRoute(payload),
    cancelRoute: (payload) => platform.cancelOfflineRoute(payload),
  });
  document.addEventListener('mapping-elf:offline-routing-segments-changed', (event) => {
    const { segments = [], supported = false } = event.detail || {};
    ctx.routeEngine.setOfflineRoutingAvailable(supported && segments.length > 0);
  });

  document.addEventListener('mapping-elf:offline-map-sources-changed', (event) => {
    if (!layerSwitcherEl) return;
    layerSwitcherEl.querySelectorAll('.layer-btn--offline').forEach((el) => el.remove());
    const sources = Array.isArray(event.detail?.sources) ? event.detail.sources : [];
    if (Object.prototype.hasOwnProperty.call(event.detail || {}, 'activeTheme')) {
      ctx.mapManager.setOfflineMapTheme(event.detail?.activeTheme || null);
    }
    ctx.mapManager.registerOfflineMapSources(sources);
    const persistedLayer = localStorage.getItem(ctx.LS_MAP_LAYER_KEY);
    if (isOfflineLayerName(persistedLayer)) {
      if (ctx.mapManager.tileLayers?.[persistedLayer]) {
        if (ctx.mapManager.currentLayerName !== persistedLayer) {
          ctx.mapManager.switchLayer(persistedLayer);
          ctx.updateMapOfflineBadge();
        }
      } else {
        localStorage.setItem(ctx.LS_MAP_LAYER_KEY, ctx.mapManager.currentLayerName || 'topo');
      }
    }
    sources.forEach((source) => {
      if (!source || !source.id) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layer-btn layer-btn--offline';
      btn.dataset.offlineSourceId = source.id;
      btn.dataset.offlineLayerName = `offline:${source.id}`;
      const labelText = source.name || translatePhrase('離線底圖');
      btn.title = labelText;
      btn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 2L4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3zm0 2.18L18 6.4v4.6c0 4.3-2.9 8.3-6 9.8-3.1-1.5-6-5.5-6-9.8V6.4l6-2.22z" fill="currentColor" opacity="0.9"/></svg><span class="layer-btn-label"></span>`;
      btn.querySelector('.layer-btn-label').textContent = labelText;
      btn.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('mapping-elf:offline-map-source-activate', {
          detail: { source },
        }));
      });
      layerSwitcherEl.appendChild(btn);
    });
    syncLayerSwitcherActiveState();
  });

  ctx.layerBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyLayerSelection(btn.dataset.layer);
    });
  });

  ctx.routeModeRadios.forEach((radio) => {
    radio.addEventListener('change', (e) => {
      ctx.runOrDeferBusySetting('route-mode', () => {
        ctx.applyRouteMode(e.target.value);
        if (ctx.mapManager.waypoints.length >= 2) {
          ctx.onWaypointsChanged(ctx.mapManager.waypoints);
        } else {
          ctx.updateTimeStat();
          ctx.updateIntermediateMarkers();
          ctx.renderWeatherPanel();
        }
      });
    });
  });




  return {
    OFFLINE_TILE_EXPORT_UNAVAILABLE_MESSAGE,
    _closeMappackImportModal,
    doExportMapPack,
    getOfflineTileExportPolicy,
    getPersistedMapLayer,
    openMappackImportModal,
    updateMapPackTileOptionState,
  };
}
