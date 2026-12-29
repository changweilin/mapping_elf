/**
 * Pure 2D map measurement geometry helpers.
 * Extracted from src/main.js for unit testability and modularity.
 */

const EARTH_RADIUS_M = 6371000.785;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Latitude-corrected planar polygon area (shoelace) in m².
 * Accurate to <0.5% for city-scale polygons measured on the 2D map.
 *
 * @param {Array<[number, number]>} pts  Array of [lat, lng] coordinates
 * @returns {number} Area in square meters (0 if fewer than 3 vertices)
 */
export function polygonAreaM2(pts) {
  if (!Array.isArray(pts) || pts.length < 3) return 0;
  const lat0 = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cosLat0 = Math.cos(lat0 * DEG_TO_RAD);
  const xy = pts.map(([la, ln]) => [ln * DEG_TO_RAD * EARTH_RADIUS_M * cosLat0, la * DEG_TO_RAD * EARTH_RADIUS_M]);
  let a = 0;
  for (let i = 0; i < xy.length; i++) {
    const j = (i + 1) % xy.length;
    a += xy[i][0] * xy[j][1] - xy[j][0] * xy[i][1];
  }
  return Math.abs(a) / 2;
}

/**
 * Format an area in square meters using m², ha, or km².
 *
 * @param {number} m2
 * @returns {string}
 */
export function formatArea(m2) {
  if (m2 >= 1e6) return `${(m2 / 1e6).toFixed(2)} km²`;
  if (m2 >= 1e4) return `${(m2 / 1e4).toFixed(2)} ha`;
  return `${Math.round(m2)} m²`;
}

/**
 * Interpolate [lat, lng] along a track at cumulative distance `m` (meters).
 *
 * @param {Array<[number, number]>} track  Array of [lat, lng] vertices
 * @param {Array<number>} dists  Monotonic cumulative distances in meters (same length as track)
 * @param {number} m  Target mileage in meters
 * @returns {[number, number]}
 */
export function latLngAtMileage(track, dists, m) {
  if (m <= 0) return track[0];
  const last = dists[dists.length - 1];
  if (m >= last) return track[track.length - 1];
  for (let i = 1; i < track.length; i++) {
    if (dists[i] >= m) {
      const segLen = dists[i] - dists[i - 1] || 1;
      const t = (m - dists[i - 1]) / segLen;
      const a = track[i - 1], b = track[i];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
  }
  return track[track.length - 1];
}
