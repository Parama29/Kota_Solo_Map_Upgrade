/**
 * Solo Explorer — Shared utilities
 */

/**
 * Debounce — trailing-edge, dengan .cancel() dan .flush().
 * cancel() wajib dipanggil saat input dikosongkan / hasil dipilih, supaya panggilan
 * tertunda tidak memunculkan kembali hasil lama.
 */
export function debounce(fn, wait = 200) {
  let timer = null;
  let lastArgs = null;
  let lastThis = null;
  function debounced(...args) {
    lastArgs = args;
    lastThis = this;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const a = lastArgs; lastArgs = null;
      fn.apply(lastThis, a);
    }, wait);
  }
  debounced.cancel = () => { clearTimeout(timer); timer = null; lastArgs = null; };
  debounced.flush = () => {
    if (timer === null) return;
    clearTimeout(timer); timer = null;
    const a = lastArgs; lastArgs = null;
    fn.apply(lastThis, a);
  };
  return debounced;
}

/** Escape HTML for safe innerHTML usage (only when unavoidable). */
  export function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  
  /** Validate a coordinate pair (returns null if invalid). */
  export function validateCoords(lat, lng) {
    if (![lat, lng].every(v => typeof v === 'number' || (typeof v === 'string' && v.trim() !== ''))) return null;
    const la = Number(lat);
    const lo = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    if (la < -90 || la > 90 || lo < -180 || lo > 180) return null;
    if (la === 0 && lo === 0) return null;
    return { lat: la, lng: lo };
  }
  
  /** Haversine distance in metres. */
  export function distanceMeters(a, b) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const x =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(Math.max(0, Math.min(1, x))));
  }
  
  /** Format a distance in metres to friendly text. */
  export function formatDistance(m) {
    if (!Number.isFinite(m)) return '';
    if (m < 1000) return `${Math.round(m)} m`;
    return `${(m / 1000).toFixed(1)} km`;
  }
  
  /** Extract first valid URL string from an object under common keys. */
  export function pickImage(obj) {
    if (!obj) return '';
    const candidates = [obj.image, obj.img, obj.foto, obj.gambar, obj.photo, obj.picture];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim().length > 0) return c.trim();
    }
    return '';
  }
  
  /** Normalise various lat/lng field names into {lat,lng}. */
  export function extractCoords(obj) {
    if (!obj) return null;
    const lat = obj.lat ?? obj.latitude ?? obj.y;
    const lng = obj.lng ?? obj.longitude ?? obj.lon ?? obj.x;
    return validateCoords(lat, lng);
  }
  
  /** Simple DOM helper: create element with attributes and children. */
  export function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v != null) node.setAttribute(k, v);
    }
    for (const child of [].concat(children)) {
      if (child == null) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }
  
  /* ------------------------------------------------------------------
   Aksesibilitas: live region, status sibuk, ikon
   ------------------------------------------------------------------ */

let _announceTimer = null;
let _announceFlip = false;
let _pendingAnnouncements = [];

/**
 * Umumkan pesan status ke pembaca layar lewat #sr-status (role="status", aria-live="polite").
 * Region dikosongkan dulu lalu diisi ulang agar pesan yang sama tetap dibacakan.
 */
export function announce(message) {
  const node = document.getElementById('sr-status');
  if (!node || !message) return;
  if (!_pendingAnnouncements.includes(message)) _pendingAnnouncements.push(message);
  clearTimeout(_announceTimer);
  node.textContent = '';
  _announceTimer = setTimeout(() => {
    const combined = _pendingAnnouncements.join(' ');
    _pendingAnnouncements = [];
    _announceFlip = !_announceFlip;
    node.textContent = _announceFlip ? combined : `${combined}\u00A0`;
  }, 60);
}

/** aria-busy pada wilayah peta (<main id="map-region">). Selalu pasangkan dengan finally. */
export function setBusy(busy) {
  const region = document.getElementById('map-region');
  if (!region) return;
  if (busy) region.setAttribute('aria-busy', 'true');
  else region.removeAttribute('aria-busy');
}

/** Render ikon Lucide; semua ikon dekoratif disembunyikan dari pembaca layar. */
export function renderIcons(root) {
  if (!window.lucide || typeof window.lucide.createIcons !== 'function') return;
  const opts = { attrs: { 'aria-hidden': 'true', focusable: 'false' } };
  if (root) opts.root = root;
  window.lucide.createIcons(opts);
}

/** Ganti ikon pada tombol (tombol harus punya aria-label sendiri). */
export function setButtonIcon(button, name, width = 18) {
  if (!button) return;
  button.innerHTML = `<i data-lucide="${escapeHtml(name)}" width="${width}" aria-hidden="true"></i>`;
  renderIcons(button);
}

/** localStorage yang tidak pernah melempar error (mode privat, kuota penuh, diblokir). */
export const safeStorage = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch (_) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (_) { return false; }
  },
  remove(key) {
    try { localStorage.removeItem(key); return true; } catch (_) { return false; }
  }
};

/** Toast visual (aria-hidden) + pengumuman lewat live region tunggal. */
export function toast(message, ms = 2600) {
  announce(message);
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { node.hidden = true; }, ms);
}

/** Extract a stable "id" from a destination object (several fallbacks). */
  export function pickId(obj, prefix = '') {
    if (!obj) return prefix + Math.random().toString(36).slice(2, 8);
    const id = obj.id ?? obj.ID ?? obj.kode ?? obj.slug;
    if (id != null) return String(id);
    return prefix + Math.random().toString(36).slice(2, 8);
  }
