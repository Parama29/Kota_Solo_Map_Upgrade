import { getMap } from './map-engine.js?v=20261216-1';
import { userIcon } from './map-markers.js?v=20261216-1';
import { getState, setState } from './map-state.js?v=20261216-1';
import { toast, announce, distanceMeters, validateCoords } from './map-utils.js?v=20261216-1';
import { logEvent } from './map-activity-log.js?v=20261216-1';
import { enterNearbyMode, enterNoLocationMode } from './map-nearby.js?v=20261216-1';

let _marker = null;
let _accuracyCircle = null;
let _watchId = null;
let _lastLoggedPos = null;
let _pendingRequest = null;
let _cancelPending = null;
let _activateNearby = false;
let _permissionDenied = false;
let _watchGeneration = 0;
// Desktop browsers often rely on Wi-Fi/network positioning, not a GPS chip.
const LOCATION_ATTEMPTS = [
  { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
  { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
];

export function initLocation() {
  const btn = document.getElementById('btn-locate');
  if (!btn) return;
  btn.addEventListener('click', () => locateUser(btn));
}

export function locateUser(button) {
  return _performGeolocation({ isAutomatic: false, button });
}

/** Called once on map bootstrap after destination data is ready. */
export function autoLocate() {
  return _performGeolocation({ isAutomatic: true });
}

/** Explicit manual reference, not a simulated GPS fix. Ignore late GPS callbacks. */
export function selectNearbyReference(lat, lng) {
  const coords = validateCoords(lat, lng);
  if (!coords) return false;
  if (_cancelPending) _cancelPending();
  _clearLocation();
  setState({ nearbyReference: { lat, lng }, locationError: '' });
  return enterNearbyMode({ recenter: true, log: false });
}

/** Shared flow for both automatic and user-initiated location requests. */
function _performGeolocation({ isAutomatic = false, button } = {}) {
  const btn = isAutomatic ? null : button;
  // Never automatically re-prompt after an explicit denial. Manual requests
  // remain available when the user changes browser site permissions.
  if (_permissionDenied && isAutomatic) {
    toast('Izin lokasi ditolak.');
    announce('Izin lokasi ditolak.');
    return Promise.resolve(false);
  }
  if (window.isSecureContext === false || !navigator.geolocation) {
    const msg = window.isSecureContext === false
      ? 'Lokasi memerlukan HTTPS atau http://localhost / http://127.0.0.1 pada perangkat ini.'
      : 'Perangkat tidak mendukung geolokasi.';
    toast(msg);
    announce(msg);
    logEvent('compatibility_error', {
      description: 'Geolokasi tidak didukung', errorType: 'geolocation_not_supported'
    });
    _clearLocation();
    setState({ locationError: msg });
    return Promise.resolve(false);
  }

  if (btn) {
    btn.classList.add('is-active');
    btn.setAttribute('aria-busy', 'true');
  }
  if (_pendingRequest) {
    if (!isAutomatic) _activateNearby = true;
    return _pendingRequest.finally(() => _clearButtonBusy(btn));
  }

  _activateNearby = !isAutomatic;
  setState({ locating: true, locationError: '', locationAttempt: 1 });
  _pendingRequest = new Promise((resolve) => {
    let finished = false;
    let activeAttempt = -1;
    let timer;
    function finish(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) onError(error);
      resolve(!error);
    }
    _cancelPending = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(false);
    };
    function request(index) {
      activeAttempt = index;
      setState({ locationAttempt: index + 1 });
      const options = { ...LOCATION_ATTEMPTS[index] };
      if (_activateNearby) options.maximumAge = 0;
      const failed = (err) => {
        if (finished || activeAttempt !== index) return;
        clearTimeout(timer);
        const code = Number(err?.code);
        if ((code === 2 || code === 3) && index + 1 < LOCATION_ATTEMPTS.length) request(index + 1);
        else finish(err || { code: 0 });
      };
      // Browser timeouts can exclude permission/provider wait time.
      timer = setTimeout(() => failed({ code: 3 }), options.timeout + 2000);
      try {
        navigator.geolocation.getCurrentPosition((pos) => {
          if (finished || activeAttempt !== index) return;
          try {
            onSuccess(pos);
            finish(null);
          } catch (err) {
            finish({ code: 2, message: String(err) });
          }
        }, failed, options);
      } catch (err) {
        finish({ code: 2, message: String(err) });
      }
    }
    request(0);
  }).finally(() => {
    _pendingRequest = null;
    _cancelPending = null;
    setState({ locating: false, locationAttempt: 0 });
    _clearButtonBusy(btn);
  });
  return _pendingRequest;

  function onSuccess(pos) {
    const { latitude, longitude, accuracy } = pos.coords;
    if (!validateCoords(latitude, longitude)) {
      throw new Error('Koordinat geolokasi tidak valid');
    }

    setState({ userLocation: { lat: latitude, lng: longitude, accuracy }, nearbyReference: null, locationError: '' });
    _permissionDenied = false;

    const map = getMap();
    if (map) {
      if (_marker) map.removeLayer(_marker);
      if (_accuracyCircle) map.removeLayer(_accuracyCircle);
      _marker = L.marker([latitude, longitude], {
        icon: userIcon(), zIndexOffset: 2000, keyboard: false
      }).addTo(map);
      _accuracyCircle = L.circle([latitude, longitude], {
        radius: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : 0,
        color: '#2f9cf4', weight: 1, fillOpacity: 0.08, interactive: false
      }).addTo(map);
    }
    toast('Lokasi ditemukan.');
    announce('Lokasi ditemukan.');

    _lastLoggedPos = { lat: latitude, lng: longitude };
    logEvent('user_location', {
      description: 'Lokasi pengguna diperoleh',
      accuracy
    });

    if (_activateNearby || getState('viewMode') !== 'all') enterNearbyMode({ silent: false });
    // A tracking API failure should not invalidate an already obtained fix.
    try { _startWatching(); } catch (err) { console.warn('[Location] tracking unavailable:', err); }
  }

  function onError(err) {
    const code = Number(err && err.code) || 0;
    if (code === 1) _permissionDenied = true;
    const msg = window.isSecureContext === false
      ? 'Lokasi perlu HTTPS. Buka situs melalui HTTPS, lalu coba lagi.' : ({
      1: 'Izin lokasi ditolak.',
      2: 'Lokasi tidak tersedia.',
      3: 'Waktu permintaan lokasi habis.'
    }[code] || 'Gagal mendapatkan lokasi.');
    const errorType = { 1: 'permission_denied', 2: 'position_unavailable', 3: 'timeout' }[code]
      || 'unknown_error';
    logEvent('location_error', {
      description: msg, code, type: 'geolocation', errorCode: code, errorType
    });
    _clearLocation();
    setState({ locationError: msg });
    toast(msg);
    announce(msg);
  }
}

function _clearButtonBusy(button) {
  if (!button) return;
  if (button.getAttribute('aria-pressed') !== 'true') button.classList.remove('is-active');
  button.removeAttribute('aria-busy');
}

function _clearLocation() {
  _watchGeneration++;
  const map = getMap();
  if (_watchId !== null && navigator.geolocation && navigator.geolocation.clearWatch) {
    navigator.geolocation.clearWatch(_watchId);
  }
  _watchId = null;
  _lastLoggedPos = null;
  if (map && _marker) map.removeLayer(_marker);
  if (map && _accuracyCircle) map.removeLayer(_accuracyCircle);
  _marker = null;
  _accuracyCircle = null;
  setState({ userLocation: null });
  if (getState('nearbyReference') && getState('viewMode') === 'nearby') {
    enterNearbyMode({ silent: true, log: false, recenter: false });
  } else if (getState('viewMode') !== 'all') enterNoLocationMode();
}

function _startWatching() {
  if (_watchId !== null) return;
  if (!navigator.geolocation || typeof navigator.geolocation.watchPosition !== 'function') return;
  const generation = ++_watchGeneration;

  _watchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (generation !== _watchGeneration) return;
      const { latitude, longitude, accuracy } = pos.coords;
      if (!validateCoords(latitude, longitude)) return;

      setState({ userLocation: { lat: latitude, lng: longitude, accuracy } });

      if (_marker) _marker.setLatLng([latitude, longitude]);
      if (_accuracyCircle) {
        _accuracyCircle.setLatLng([latitude, longitude]);
        _accuracyCircle.setRadius(Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : 0);
      }
      if (getState('viewMode') === 'nearby') {
        enterNearbyMode({ silent: true, log: false });
      }

      // Log jika berpindah > 40 m
      if (_lastLoggedPos) {
        const moved = distanceMeters(_lastLoggedPos, { lat: latitude, lng: longitude });
        if (moved > 40) {
          _lastLoggedPos = { lat: latitude, lng: longitude };
          logEvent('user_position', {
            description: 'Posisi pengguna berubah',
            movedMeters: Math.round(moved)
          });
        }
      } else {
        _lastLoggedPos = { lat: latitude, lng: longitude };
      }
    },
    (err) => {
      if (generation !== _watchGeneration) return;
      if (err && err.code === 1) {
        _permissionDenied = true;
        _clearLocation();
        setState({ locationError: 'Izin lokasi ditolak.' });
        toast('Izin lokasi ditolak.');
        announce('Izin lokasi ditolak.');
        logEvent('location_error', { description: 'Izin lokasi ditolak.', code: 1, type: 'geolocation', errorCode: 1, errorType: 'permission_denied' });
      } else {
        console.warn('[Location] watch error:', err);
      }
    },
    { enableHighAccuracy: true, maximumAge: 20000, timeout: 15000 }
  );
}
