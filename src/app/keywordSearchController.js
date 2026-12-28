/**
 * Keyword search (forward geocoding) and reset-to-defaults controller.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */
import L from 'leaflet';
import { RESET_STATE_KEYS } from '../modules/stateKeys.js';
import { getLanguage, t } from '../modules/i18n.js';
import { haversineDistance } from '../modules/utils.js';

export function createKeywordSearchController(ctx) {
  // =========== Keyword Search (forward geocoding) ===========
  /**
   * Parse "lat,lng" style input (also supports "N 24.5 E 121.5" loosely).
   * Returns [lat, lng] when both in valid ranges, otherwise null.
   */
  function parseLatLngInput(q) {
    const m = q.match(/(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)/);
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lng = parseFloat(m[2]);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return [lat, lng];
  }

  function detectSearchInputLanguage(query) {
    const text = (query || '').trim();
    if (!text) return null;
    if (/[\u3040-\u30ff]/.test(text)) return 'ja';
    if (/[\uac00-\ud7af]/.test(text)) return 'ko';
    if (/[\u4e00-\u9fff]/.test(text)) return 'zh-TW';
    if (/[ßäö]/i.test(text)) return 'de';
    if (/[ñ¿¡]/i.test(text)) return 'es';
    if (/[âæçêëîïôœûÿ]/i.test(text)) return 'fr';
    if (/[ìò]/i.test(text)) return 'it';
    return null;
  }

  function countryLanguages(countryCode) {
    return ctx.COUNTRY_SEARCH_LANGUAGES[String(countryCode || '').toLowerCase()] || [];
  }

  async function getLanguagesForLatLng(latlng) {
    if (!latlng) return [];
    const [lat, lng] = latlng;
    const cc = await fetchViewCountryCode(lat, lng);
    return countryLanguages(cc);
  }

  async function getSearchAcceptLanguage(query, bounds) {
    const languages = [];
    const add = (value) => {
      if (!value || languages.includes(value)) return;
      languages.push(value);
    };
    const addMany = (values) => values.forEach(add);

    const inputLanguage = detectSearchInputLanguage(query);
    add(inputLanguage);
    add(getLanguage());

    if (bounds) {
      const center = bounds.getCenter();
      addMany(await getLanguagesForLatLng([center.lat, center.lng]));
    }

    addMany(await getLanguagesForLatLng(ctx.lastGpsLatLng || ctx.mapManager._mapCursorLatLng));
    if (!inputLanguage) add('en');

    return languages.join(',');
  }

  /**
   * Resolve the ISO country code at (lat, lng) via Nominatim reverse-geocoding.
   * Cached on a ~11 km grid so a panning user doesn't trigger repeated lookups.
   */
  const _viewCountryCache = new Map();
  async function fetchViewCountryCode(lat, lng) {
    const k = `${lat.toFixed(1)},${lng.toFixed(1)}`;
    if (_viewCountryCache.has(k)) return _viewCountryCache.get(k);
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=3`,
        {
          headers: { 'Accept-Language': 'en', 'User-Agent': 'MappingElf/1.0' },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!r.ok) { _viewCountryCache.set(k, null); return null; }
      const data = await r.json();
      const cc = data?.address?.country_code || null;
      _viewCountryCache.set(k, cc);
      return cc;
    } catch {
      _viewCountryCache.set(k, null);
      return null;
    }
  }

  /**
   * Two-tier keyword search, sorted by category priority, then distance from center:
   * Priority: 自然景觀 (natural/waterway) > 景點 (tourism/historic) > 地標 (place/boundary/man_made)
   *          > 建築 (building) > 店家 (shop/amenity) > 其他
   */
  async function searchByKeyword(query, bounds) {
    const dedup = [];
    const searchAcceptLanguage = await getSearchAcceptLanguage(query, bounds);

    const getSearchPriority = (it) => {
      const c = it.class || '';
      if (c === 'natural' || c === 'waterway') return 1;
      if (c === 'tourism' || c === 'historic') return 2;
      if (c === 'man_made') return 3; // Landmarks
      if (c === 'building') return 4;
      if (c === 'shop' || c === 'amenity') return 5;
      if (c === 'place' || c === 'boundary') return 7; // Administrative regions
      return 6; // Others
    };


    const pushNomItems = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const it of arr) {
        const lat = parseFloat(it.lat);
        const lon = parseFloat(it.lon);
        const name = it.name || (it.display_name?.split(',')[0]) || '';
        const head = name.split(',')[0];
        if (!head) continue;

        const dup = dedup.find(d =>
          d.name.split(',')[0] === head &&
          haversineDistance([d.lat, d.lon], [lat, lon]) < 30
        );
        if (!dup) {
          dedup.push({
            lat, lon, name,
            display_name: it.display_name,
            class: it.class,
            type: it.type,
            _priority: getSearchPriority(it)
          });
        }
      }
    };

    const fetchNom = async (url) => {
      const r = await fetch(url, {
        headers: { 'Accept-Language': searchAcceptLanguage, 'User-Agent': 'MappingElf/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      return r.ok ? r.json() : null;
    };

    // Tier 1: same-country (preference layer based on view center)
    const center = bounds.getCenter();
    const cc = await fetchViewCountryCode(center.lat, center.lng);
    if (cc) {
      try {
        const items = await fetchNom(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=25&addressdetails=1&countrycodes=${cc}`
        );
        pushNomItems(items);
      } catch (err) {
        console.warn('Country-scoped search failed:', err);
      }
    }

    // Tier 2: global fallback
    if (dedup.length === 0) {
      try {
        const items = await fetchNom(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=25&addressdetails=1`
        );
        pushNomItems(items);
      } catch (err) {
        console.warn('Global search failed:', err);
      }
    }

    // Sort by priority, then distance from view center
    const c = [center.lat, center.lng];
    for (const it of dedup) it._dist = haversineDistance(c, [it.lat, it.lon]);
    dedup.sort((a, b) => {
      if (a._priority !== b._priority) return a._priority - b._priority;
      return a._dist - b._dist;
    });

    return dedup;
  }



  function expandSearchSection() {
    const body = document.getElementById('search-body');
    const header = document.getElementById('search-toggle-header');
    if (body?.classList.contains('collapsed')) {
      body.classList.remove('collapsed');
      header?.classList.remove('collapsed');
    }
  }

  function isMapSearchBarOpen() {
    const bar = document.getElementById('map-search-bar');
    return !!bar && !bar.classList.contains('hidden');
  }

  function openMapSearchBar() {
    const bar = document.getElementById('map-search-bar');
    const trigger = document.getElementById('btn-map-search');
    if (!bar) return;
    bar.classList.remove('hidden');
    trigger?.setAttribute('aria-expanded', 'true');
    trigger?.setAttribute('aria-pressed', 'true');
    const input = document.getElementById('map-search-input');
    input?.focus();
    input?.select();
  }

  function closeMapSearchBar() {
    const bar = document.getElementById('map-search-bar');
    const trigger = document.getElementById('btn-map-search');
    if (!bar) return;
    bar.classList.add('hidden');
    trigger?.setAttribute('aria-expanded', 'false');
    trigger?.setAttribute('aria-pressed', 'false');
  }

  function renderSearchResults(items, resultsEl, { expandSideSection = true } = {}) {
    const frozen = !!ctx.importedTrackMode;
    resultsEl.innerHTML = '';
    if (expandSideSection) expandSearchSection();
    if (!items.length) {
      resultsEl.innerHTML = '<div class="search-result-empty">查無結果</div>';
      resultsEl.style.display = '';
      return;
    }
    items.forEach(it => {
      const row = document.createElement('div');
      row.className = 'search-result-item';
      const lat = parseFloat(it.lat), lng = parseFloat(it.lon);
      const name = it.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      const distLabel = Number.isFinite(it._dist)
        ? (it._dist < 1000 ? `${Math.round(it._dist)} m` : `${(it._dist / 1000).toFixed(1)} km`)
        : '';
      const coordLine = distLabel
        ? `${lat.toFixed(5)}, ${lng.toFixed(5)} · ${distLabel}`
        : `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      const safeName = ctx._escapeHtml(name);
      const safeCoordLine = ctx._escapeHtml(coordLine);
      row.innerHTML = `
        <div class="search-result-text">
          <div class="search-result-name" title="${safeName}">${safeName}</div>
          <div class="search-result-coord clickable-coords" data-coords="${lat.toFixed(5)}, ${lng.toFixed(5)}" title="點擊複製座標">${safeCoordLine}</div>
        </div>
        <button class="search-result-add" title="加入為航點" ${frozen ? 'disabled' : ''}>+ 航點</button>
      `;
      row.addEventListener('click', (e) => {
        if (e.target.classList.contains('search-result-add')) return;
        ctx.detachGpsFollowIfActive();
        ctx.mapManager.map.setView([lat, lng], Math.max(ctx.mapManager.map.getZoom(), 14));
      });
      row.querySelector('.search-result-add').addEventListener('click', (e) => {
        e.stopPropagation();
        if (frozen) {
          ctx.showImportedTrackEditNotice();
          return;
        }
        // Store the search result name as a custom name before adding to avoid redundant geocoding
        // and ensure the specific place name found during search is preserved.
        if (it.name || it.display_name) {
          ctx.saveCustomName(lat, lng, it.name || it.display_name.split(',')[0], { recordHistory: false });
        }
        ctx.mapManager.addWaypoint(lat, lng);
        ctx.mapManager.map.setView([lat, lng], Math.max(ctx.mapManager.map.getZoom(), 14));
        ctx.showNotification('已加入航點', 'success');
      });
      resultsEl.appendChild(row);
    });
    resultsEl.style.display = '';
  }

  function initKeywordSearch() {
    const input = document.getElementById('search-input');
    const btn = document.getElementById('btn-search');
    const resultsEl = document.getElementById('search-results');
    if (!input || !btn || !resultsEl) return;

    const runSearchInto = async (targetInput, targetResultsEl, expandSideSection) => {
      const q = targetInput.value.trim();
      if (!q) { targetResultsEl.style.display = 'none'; return; }
      if (expandSideSection) expandSearchSection();

      // Direct coord input — skip network
      const coords = parseLatLngInput(q);
      if (coords) {
        renderSearchResults([{
          lat: coords[0], lon: coords[1],
          display_name: `座標: ${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}`,
        }], targetResultsEl, { expandSideSection });
        return;
      }

      targetResultsEl.innerHTML = '<div class="search-result-loading progress-inline">搜尋中…</div>';
      targetResultsEl.style.display = '';
      try {
        const items = await searchByKeyword(q, ctx.mapManager.map.getBounds());
        renderSearchResults(items, targetResultsEl, { expandSideSection });
      } catch (err) {
        console.error('Keyword search failed:', err);
        targetResultsEl.innerHTML = '<div class="search-result-empty">搜尋失敗,請稍後再試</div>';
      }
    };

    const doSearch = () => runSearchInto(input, resultsEl, true);

    btn.addEventListener('click', doSearch);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doSearch(); }
      else if (e.key === 'Escape') { resultsEl.style.display = 'none'; }
    });

    const mapInput = document.getElementById('map-search-input');
    const mapGoBtn = document.getElementById('btn-map-search-go');
    const mapCloseBtn = document.getElementById('btn-map-search-close');
    const mapResultsEl = document.getElementById('map-search-results');
    const doMapSearch = (mapInput && mapResultsEl)
      ? () => runSearchInto(mapInput, mapResultsEl, false)
      : null;

    if (doMapSearch) {
      mapGoBtn?.addEventListener('click', doMapSearch);
      mapCloseBtn?.addEventListener('click', closeMapSearchBar);
      mapInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); doMapSearch(); }
        else if (e.key === 'Escape') { e.preventDefault(); closeMapSearchBar(); }
      });
    }

    ctx.refreshKeywordSearchResults = () => {
      const hasVisibleResults = resultsEl.style.display !== 'none';
      if (hasVisibleResults && input.value.trim()) doSearch();
      if (doMapSearch && mapResultsEl.style.display !== 'none' && mapInput.value.trim()) doMapSearch();
    };

    const gmapsLink = document.getElementById('search-gmaps-link');
    if (gmapsLink) {
      const updateGmapsHref = () => {
        const q = input.value.trim();
        if (q) {
          gmapsLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
        } else {
          const c = ctx.mapManager.map.getCenter();
          gmapsLink.href = `https://www.google.com/maps/search/?api=1&query=${c.lat.toFixed(6)},${c.lng.toFixed(6)}`;
        }
      };
      updateGmapsHref();
      input.addEventListener('input', updateGmapsHref);
      ctx.mapManager.map.on('moveend zoomend', updateGmapsHref);
    }
  }

  function resetToDefaults() {
    RESET_STATE_KEYS.forEach(key => localStorage.removeItem(key));
    window.location.reload();
  }

  ctx.init();


  return {
    closeMapSearchBar,
    initKeywordSearch,
    isMapSearchBarOpen,
    openMapSearchBar,
    resetToDefaults,
  };
}
