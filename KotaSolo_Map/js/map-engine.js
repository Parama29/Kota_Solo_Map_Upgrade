/**
 * Solo Explorer — Leaflet engine
 */

import { CONFIG } from './map-config.js?v=20261216-1';

let _map = null;

export function initMap(containerId = 'map') {
  if (_map) return _map;

  const container = document.getElementById(containerId);
  if (!container) throw new Error(`Map container #${containerId} not found`);

  const { center, zoom, minZoom, maxZoom, maxBounds, maxBoundsViscosity } = CONFIG.map;
  const mobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;

  _map = L.map(container, {
    center,
    zoom,
    minZoom,
    maxZoom,
    maxBounds,
    maxBoundsViscosity,
    zoomControl: false,               // we render our own controls
    attributionControl: true,
    preferCanvas: true,
    fadeAnimation: !mobile,
    markerZoomAnimation: !mobile
  });

  L.tileLayer(CONFIG.tile.url, {
    maxZoom: CONFIG.tile.maxZoom,
    attribution: CONFIG.tile.attribution,
    keepBuffer: mobile ? 1 : 2,
    updateWhenIdle: mobile,
    detectRetina: false
  }).addTo(_map);

  // Ensure tiles render correctly when layout changes
  window.addEventListener('resize', () => {
    if (_map) _map.invalidateSize({ pan: false });
  });

  // Mobile-safe resize when the visual viewport changes
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => _map && _map.invalidateSize({ pan: false }));
  }

  return _map;
}

export function getMap() {
  return _map;
}

export function flyTo(lat, lng, zoom) {
  if (!_map) return;
  if (window.matchMedia('(max-width: 767px), (prefers-reduced-motion: reduce)').matches) {
    _map.setView([lat, lng], zoom ?? _map.getZoom(), { animate: false });
  } else _map.flyTo([lat, lng], zoom ?? _map.getZoom(), { duration: 0.6 });
}

/** Show the complete 2km circle, even if the real GPS fix is outside Solo. */
export function focusNearby(loc, radius) {
  if (!_map) return;
  const mobile = window.matchMedia('(max-width: 767px)').matches;
  const bounds = L.latLng(loc.lat, loc.lng).toBounds(radius * 2);
  // The original service-area bounds must not force the GPS camera back to Solo.
  _map.setMaxBounds(L.latLngBounds(CONFIG.map.maxBounds).extend(bounds.pad(0.5)));
  _map.stop();
  _map.fitBounds(bounds, {
    paddingTopLeft: mobile ? [16, 170] : [24, 80],
    paddingBottomRight: mobile ? [66, 40] : [70, 36],
    maxZoom: 15, animate: false
  });
}

export function fitBounds(latlngs) {
  if (!_map || !latlngs || !latlngs.length) return;
  _map.fitBounds(latlngs, { padding: CONFIG.markers.maxFitBoundsPadding, maxZoom: 16 });
}
