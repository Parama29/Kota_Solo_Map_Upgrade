import { getMap } from './map-engine.js?v=20261216-1';
import { buildDestinationLayer, buildStopLayer, destinationIcon } from './map-markers.js?v=20261216-1';
import { CONFIG } from './map-config.js?v=20261216-1';
import { getState } from './map-state.js?v=20261216-1';

/*
 * PENTING: modul ini harus diimpor dengan URL yang SAMA (termasuk ?v=...) di semua file
 * (map-app, map-filters, map-nearby). URL berbeda = dua salinan modul dengan state terpisah,
 * dan toggle lapisan berhenti bekerja. Kalau mengubah file ini, naikkan versinya di ketiganya.
 */
const groups = {
  destinations: null,
  'bst-stops': null,
  'krl-stops': null,
  'bst-routes': null,
  'krl-routes': null
};

const stopMeta = {
  'bst-stops': { stops: [], mode: 'bst' },
  'krl-stops': { stops: [], mode: 'krl' }
};

let _zoomListenerAttached = false;
let _allRoutes = [];
let _allStops = [];
let _stopSelectHandler = null;

export function setDestinations(destinations, onSelect, selectedId = null, options = {}) {
  const map = getMap();
  if (!map) return;

  if (groups.destinations) map.removeLayer(groups.destinations);
  groups.destinations = buildDestinationLayer(destinations, (dest) => onSelect(dest), selectedId, options);
  groups.destinations._seSimple = options.simple === true;

  const byId = new Map(destinations.map(d => [d.id, d]));
  groups.destinations.eachLayer((m) => {
    const id = m._seDestId;
    m._seDestData = byId.get(id);
  });

  groups.destinations.addTo(map);
  applyVisibility('destinations');

  // Marker icons already contain inline SVG, no global icon rescan needed.
}

/** Ganti penanda destinasi terpilih tanpa membangun ulang seluruh lapisan. */
export function highlightDestination(selectedId) {
  const group = groups.destinations;
  if (!group) return;
  const simple = group._seSimple === true;
  group.eachLayer((m) => {
    const d = m._seDestData;
    if (!d) return;
    m.setIcon(destinationIcon(d, d.id === selectedId, simple));
    m.setZIndexOffset(d.id === selectedId ? 1000 : 0);
  });
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons({ attrs: { 'aria-hidden': 'true', focusable: 'false' } });
  }
}

export function setStops(stops, onSelect) {
  _allStops = stops;
  _stopSelectHandler = onSelect;
  if (getState('viewMode') === 'all') renderStops(getState('routeFilter'));
}

export function setRoutes(routesData) {
  _allRoutes = routesData;
  if (getState('viewMode') === 'all') renderRoutes(getState('routeFilter'));
}

/** Garis jalur KRL: menghubungkan stasiun berurutan (garis lurus, bukan geometri rel asli). */
export function setKrlLine(latLngs) {
  const map = getMap();
  if (!map) return;
  if (groups['krl-routes']) map.removeLayer(groups['krl-routes']);
  if (!latLngs || latLngs.length < 2) { groups['krl-routes'] = null; return; }

  const base = L.polyline(latLngs, { color: CONFIG.krl.color, weight: 6, opacity: 0.9 });
  const rail = L.polyline(latLngs, { color: '#ffffff', weight: 2, opacity: 0.95, dashArray: CONFIG.krl.dash, interactive: false });
  base.bindPopup('<strong>Jalur KRL Yogyakarta – Palur</strong><br><small>Digambar sebagai garis lurus antar stasiun, bukan jalur rel sebenarnya.</small>');

  groups['krl-routes'] = L.layerGroup([base, rail]);
  applyVisibility('krl-routes');
}

/** Buka popup halte/stasiun tertentu (butuh lapisannya sedang tampil). */
export function openStopPopup(stopId) {
  let found = false;
  for (const key of ['krl-stops', 'bst-stops']) {
    const group = groups[key];
    if (!group) continue;
    group.eachLayer((m) => {
      if (m._seStopId === stopId) { m.openPopup(); found = true; }
    });
  }
  return found;
}

export function renderRoutes(activeCodes = []) {
  const map = getMap();
  if (!map) return;
  if (groups['bst-routes']) map.removeLayer(groups['bst-routes']);

  const group = L.layerGroup();
  const isFiltering = activeCodes.length > 0;
  
  for (const route of _allRoutes) {
    if (isFiltering && !activeCodes.includes(route.code)) continue;
    if (!route || !route.data || !route.data.segments) continue;
    
    const latLngs = route.data.segments.map(segment => 
      segment.map(coord => [coord[1], coord[0]])
    );

    const polyline = L.polyline(latLngs, {
      color: CONFIG.routeColors[route.code] || '#a84b36',
      weight: 4,
      opacity: 0.8
    });
    
    polyline.bindPopup(`Rute ${route.code}`);
    group.addLayer(polyline);
  }
  
  groups['bst-routes'] = group;
  applyVisibility('bst-routes');

  // Sinkronisasi titik halte dengan filter rute
  renderStops(activeCodes);
}

export function renderStops(activeCodes = []) {
  const map = getMap();
  if (!map) return;
  const isFiltering = activeCodes.length > 0;

  for (const [key, mode] of [['bst-stops', 'bst'], ['krl-stops', 'krl']]) {
    if (groups[key]) map.removeLayer(groups[key]);
    
    let stopsToRender = _allStops.filter(s => s.mode === mode);
    
    if (isFiltering && mode === 'bst') {
      const activeUpper = activeCodes.map(c => String(c).trim().toUpperCase());
      stopsToRender = stopsToRender.filter(s => {
        if (!s.routes || !Array.isArray(s.routes)) return false;
        return s.routes.some(r =>
          activeUpper.includes(String(r).trim().toUpperCase())
        );
      });
    }

    const { group, stops: filtered } = buildStopLayer(stopsToRender, mode, _stopSelectHandler, activeCodes);
    groups[key] = group;
    stopMeta[key].stops = filtered;
    applyVisibility(key);
  }

  attachZoomVisibility();
}

export function applyVisibility(key) {
  const map = getMap();
  if (!map) return;
  const group = groups[key];
  if (!group) return;

  const wantsVisible = getState('layers')[key] === true && (key === 'destinations' || getState('viewMode') === 'all')
    && (!key.endsWith('-stops') || map.getZoom() >= minZoomFor(key));
  const inMap = map.hasLayer(group);

  if (wantsVisible && !inMap) group.addTo(map);
  if (!wantsVisible && inMap) map.removeLayer(group);

}

function minZoomFor(key) {
  return key === 'krl-stops' ? CONFIG.markers.krlStopMinZoom : CONFIG.markers.stopMinZoom;
}

function attachZoomVisibility() {
  const map = getMap();
  if (!map || _zoomListenerAttached) return;
  _zoomListenerAttached = true;
  map.on('zoomend', () => {
    for (const key of ['bst-stops', 'krl-stops']) {
      applyVisibility(key);
    }
  });
}

export const GROUPS = groups;
