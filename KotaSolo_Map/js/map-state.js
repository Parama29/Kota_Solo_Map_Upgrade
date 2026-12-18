/**
 * Solo Explorer — Centralised application state
 *
 * Satu-satunya sumber kebenaran untuk: kategori aktif, filter rute BST, lapisan,
 * kata kunci pencarian, destinasi terpilih, mode tampilan, dan lokasi pengguna.
 * Tampilan (checkbox, chip, marker, polyline) hanya bereaksi lewat subscribe().
 */

const _state = {
  destinations: [],
  stops: [],
  routes: [],
  activeCategory: 'all',
  routeFilter: [],        // kode rute BST yang dipilih; [] = semua rute
  searchQuery: '',
  selectedId: null,
  viewMode: 'idle',       // 'idle' | 'nearby' | 'all'
  layers: {
    destinations: true,
    'bst-stops': true,
    'krl-stops': false,
    'bst-routes': true,
    'krl-routes': false
  },
  bottomsheet: 'hidden',  // 'hidden' | 'collapsed' | 'half' | 'full'
  theme: 'dark',
  userLocation: null,
  nearbyReference: null, // explicit map point, never treated as actual GPS location
  nearbyCount: 0,
  locating: false,
  locationAttempt: 0,
  locationError: '',
  originStop: null,       // halte yang dipilih lewat "Naik di sini"
  mapReady: false,
  loading: false,
  error: null
};

const _listeners = new Set();

/** Daftarkan pendengar perubahan state. Mengembalikan fungsi untuk berhenti mendengar. */
export function subscribe(fn) {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

function _emit(patch) {
  for (const fn of _listeners) {
    try { fn(_state, patch); } catch (e) { console.error('state listener error', e); }
  }
}

function _sameArray(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Terapkan patch; hanya kunci yang benar-benar berubah yang diteruskan ke pendengar. */
export function setState(patch) {
  const changed = {};
  for (const [key, value] of Object.entries(patch)) {
    if (Object.is(_state[key], value)) continue;
    if (_sameArray(_state[key], value)) continue;
    changed[key] = value;
  }
  if (!Object.keys(changed).length) return;
  Object.assign(_state, changed);
  _emit(changed);
}

export function getState(key) {
  return key === undefined ? { ..._state } : _state[key];
}

/** Ubah satu lapisan. Tidak memancarkan apa pun bila nilainya tidak berubah. */
export function toggleLayer(layerKey, value) {
  const next = value ?? !_state.layers[layerKey];
  if (_state.layers[layerKey] === next) return next;
  setState({ layers: { ..._state.layers, [layerKey]: next } });
  return next;
}

export function resetTransient() {
  setState({ searchQuery: '', selectedId: null });
}
