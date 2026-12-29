/**
 * Pure Windy.com deep-link URL builder & layer metadata.
 * Contract source of truth: doc/Windy_API.md.
 */

/** Weather-row key → Windy layer (only those that have a direct Windy counterpart). */
export const ROW_KEY_TO_WINDY_LAYER = Object.freeze({
  temp: 'temp',
  precipitation: 'rain',
  windSpeed: 'wind',
  cloudCover: 'clouds',
});

export const WINDY_LAYER_LABELS = Object.freeze({
  temp: '溫度',
  rain: '降雨',
  wind: '風速',
  clouds: '雲',
});

/** Layers still shown in the dropdown (ones without a direct row counterpart). */
export const REMAINING_WINDY_LAYERS = new Set([
  'radar', 'satellite', 'thunder', 'rainAccu', 'waves',
  'meteogram', 'airgram', 'airq',
]);

/**
 * Format a Windy.com URL for the given coordinates, time, layer, model, and zoom.
 *
 * @param {object} opts
 * @param {number} opts.lat
 * @param {number} opts.lng
 * @param {string} [opts.date]  Local YYYY-MM-DD date string
 * @param {number|null} [opts.hour]  Local hour (0-23)
 * @param {string} [opts.layer='temp']
 * @param {string} [opts.model='ecmwf']
 * @param {number} [opts.zoom=11]
 * @returns {string}
 */
export function formatWindyUrl({
  lat,
  lng,
  date = '',
  hour = null,
  layer = 'temp',
  model = 'ecmwf',
  zoom = 11,
}) {
  const z = Math.round(zoom);
  const latF = lat.toFixed(3);
  const lngF = lng.toFixed(3);
  let ts = '';
  if (date && hour != null) {
    const localDt = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`);
    const utcDate = localDt.getUTCFullYear() + '-' +
      String(localDt.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(localDt.getUTCDate()).padStart(2, '0');
    const utcHour = String(localDt.getUTCHours()).padStart(2, '0');
    ts = `,${utcDate}-${utcHour}`;
  }

  // multimodel: special URL regardless of layer
  if (model === 'multimodel') {
    return `https://www.windy.com/multimodel/${latF}/${lngF}?satellite${ts},${latF},${lngF},${z}`;
  }

  // Layers with fixed paths — model does not change the path, only the view layer
  // meteogram / airgram: always their own path, use model as query if non-ECMWF
  if (layer === 'meteogram') {
    const q = model === 'ecmwf' ? 'satellite' : model;
    return `https://www.windy.com/${latF}/${lngF}/meteogram?${q}${ts},${latF},${lngF},${z}`;
  }
  if (layer === 'airgram') {
    const q = model === 'ecmwf' ? 'satellite' : model;
    return `https://www.windy.com/${latF}/${lngF}/airgram?${q}${ts},${latF},${lngF},${z}`;
  }
  // airq (CAMS): always its own path, model not applicable
  if (layer === 'airq') {
    return `https://www.windy.com/${latF}/${lngF}/cams/airq?satellite${ts},${latF},${lngF},${z}`;
  }

  // For non-ECMWF models: model path + layer as query parameter
  if (model !== 'ecmwf') {
    return `https://www.windy.com/${latF}/${lngF}/${model}?${layer}${ts},${latF},${lngF},${z}`;
  }

  // ECMWF model: wind and clouds use path segments; rest use query-only
  if (layer === 'wind') {
    return `https://www.windy.com/${latF}/${lngF}/wind?satellite${ts},${latF},${lngF},${z}`;
  }
  if (layer === 'clouds') {
    return `https://www.windy.com/${latF}/${lngF}/meteogram?clouds${ts},${latF},${lngF},${z}`;
  }
  return `https://www.windy.com/${latF}/${lngF}?${layer}${ts},${latF},${lngF},${z}`;
}

export function buildRowWindyIconHtml(layer, url, size = 12) {
  const title = `在 Windy 開啟「${WINDY_LAYER_LABELS[layer] || layer}」圖層`;
  return ` <a class="row-windy-link" href="${url}" target="_blank" rel="noopener" title="${title}" data-layer="${layer}" onclick="event.stopPropagation()">` +
    `<img src="https://www.windy.com/favicon.ico" width="${size}" height="${size}" alt="Windy" class="windy-favicon"></a>`;
}
