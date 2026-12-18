import { getState, setState } from './map-state.js?v=20261216-1';
import { setDestinations, GROUPS, applyVisibility } from './map-layers.js?v=20261216-1';
import { getMap, focusNearby } from './map-engine.js?v=20261216-1';
import { distanceMeters, toast, announce } from './map-utils.js?v=20261216-1';
import { logEvent } from './map-activity-log.js?v=20261216-1';
import { filterByCategory } from './map-filters.js?v=20261216-1';

export const NEARBY_RADIUS_M = 2000;

let _circle = null;
let _selectHandler = null;
let _lastNearby = null;

export function registerSelectHandler(fn) {
  _selectHandler = fn;
}

/** Apakah user location sudah diketahui. */
export function hasLocation() {
  return Boolean(getNearbyOrigin());
}

export function getNearbyOrigin() {
  return getState('userLocation') || getState('nearbyReference');
}

/**
 * Masuk ke mode nearby — filter destinasi dalam 2km, tampilkan sebagai dot.
 * @returns {boolean} berhasil atau tidak
 */
export function enterNearbyMode({ silent = false, log = true, recenter = !silent } = {}) {
  const userLoc = getNearbyOrigin();
  const all = filterByCategory(getState('destinations'), getState('activeCategory'));

  if (!userLoc) {
    if (!silent) toast('Aktifkan lokasi untuk mode nearby.');
    return false;
  }
  const nearby = all
    .map((d) => ({ destination: d, distance: distanceMeters(userLoc, { lat: d.lat, lng: d.lng }) }))
    .filter((item) => Number.isFinite(item.distance) && item.distance <= NEARBY_RADIUS_M)
    .sort((a, b) => a.distance - b.distance)
    .map((item) => item.destination);

  const wasNearby = getState('viewMode') === 'nearby';
  const selectedId = getState('selectedId');
  if (recenter && !getState('layers').destinations) {
    setState({ layers: { ...getState('layers'), destinations: true } });
  }
  setState({ viewMode: 'nearby', nearbyCount: nearby.length,
    selectedId: nearby.some(d => d.id === selectedId) ? selectedId : null });

  const handler = _selectHandler || (() => {});
  // GPS jitter should not reconstruct every marker on every watch callback.
  if (!wasNearby || !_lastNearby || _lastNearby.length !== nearby.length ||
      nearby.some((d, i) => d !== _lastNearby[i])) {
    setDestinations(nearby, handler, getState('selectedId'), { simple: true });
    _lastNearby = nearby;
  }

  _drawCircle(userLoc);
  _hideTransitLayers();
  if (recenter) focusNearby(userLoc, NEARBY_RADIUS_M);

  if (log && getState('userLocation')) {
    logEvent('nearby_mode', {
      description: `Mode nearby aktif (${nearby.length} destinasi dalam 2km)`,
      nearbyCount: nearby.length,
      radiusMeters: NEARBY_RADIUS_M
    });
  }

  if (!silent) {
    toast(`${nearby.length} destinasi dalam radius 2km`);
    announce(`${nearby.length} destinasi dalam radius 2km.`);
  }
  return true;
}

/** Keluar dari nearby — semua destinasi (dot jika belum 'called'). */
export function exitNearbyMode() {
  // Geolocation failure must never become an implicit "show all" fallback.
  if (!hasLocation()) {
    enterNoLocationMode();
    return;
  }
  showAllDestinations();
}

/** Explicit user-selected browsing; never called as a geolocation error fallback. */
export function showAllDestinations() {
  _removeCircle();
  _lastNearby = null;

  const all = filterByCategory(getState('destinations'), getState('activeCategory'));
  const handler = _selectHandler || (() => {});
  setState({ viewMode: 'all' });
  setDestinations(all, handler, getState('selectedId'));

  // Kembalikan transit layer sesuai state toggle
  for (const key of ['bst-stops', 'krl-stops', 'bst-routes', 'krl-routes']) {
    applyVisibility(key);
  }
}

/** Keep the base map usable without guessing a user's position. */
export function enterNoLocationMode() {
  _removeCircle();
  _lastNearby = null;
  setState({ viewMode: 'idle', nearbyCount: 0, selectedId: null });
  setDestinations([], _selectHandler || (() => {}), null, { simple: true });
  _hideTransitLayers();
}

/**
 * Mode fallback saat belum ada lokasi: tampilkan semua destinasi sebagai dot
 * agar peta tidak kosong, disertai prompt.
 */
export function enterIdleMode({ silent = false } = {}) {
  _removeCircle();

  const all = filterByCategory(getState('destinations'), getState('activeCategory'));
  const handler = _selectHandler || (() => {});
  setState({ viewMode: 'idle' });
  setDestinations(all, handler, getState('selectedId'), { simple: true });

  _hideTransitLayers();

  if (!silent) {
    toast('Aktifkan lokasi (tombol Lokasi saya) untuk melihat destinasi dalam 2km.');
  }
}

/* ---------- helpers ---------- */

function _drawCircle(loc) {
  const map = getMap();
  if (!map) return;
  if (_circle) { _circle.setLatLng([loc.lat, loc.lng]); return; }
  _circle = L.circle([loc.lat, loc.lng], {
    radius: NEARBY_RADIUS_M,
    color: '#2f9cf4',
    weight: 1.5,
    fillColor: '#2f9cf4',
    fillOpacity: 0.06,
    dashArray: '6 6',
    interactive: false
  }).addTo(map);
}

function _removeCircle() {
  const map = getMap();
  if (map && _circle) {
    map.removeLayer(_circle);
    _circle = null;
  }
}

function _hideTransitLayers() {
  const map = getMap();
  if (!map) return;
  for (const key of ['bst-stops', 'krl-stops', 'bst-routes', 'krl-routes']) {
    const g = GROUPS[key];
    if (g && map.hasLayer(g)) map.removeLayer(g);
  }
}
