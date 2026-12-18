import { ENDPOINTS, CONFIG } from './map-config.js?v=20261216-1';
import { extractCoords, pickImage, pickId, validateCoords } from './map-utils.js?v=20261216-1';
import { setKrlData } from './map-krl.js?v=20261216-1';

const RETRY_DELAY_MS = 700;

class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status} — ${url}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

async function fetchJsonOnce(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG.requestTimeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new HttpError(res.status, url);
    const text = await res.text();
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error(`Waktu habis (${CONFIG.requestTimeoutMs / 1000} dtk) — ${url}`);
    throw err;
  } finally {
    clearTimeout(timer);   // selalu dilepas
  }
}

/** Satu percobaan ulang otomatis untuk kegagalan sementara (jaringan/timeout/5xx). 404 tidak diulang. */
async function fetchJson(url) {
  try {
    return await fetchJsonOnce(url);
  } catch (err) {
    const permanent = err instanceof HttpError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
    if (permanent || err instanceof SyntaxError) throw err;
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    return fetchJsonOnce(url);
  }
}

function normaliseCategory(val) {
  const s = String(val || '').toLowerCase();
  if (s.includes('religi')) return 'religi';
  if (s.includes('sejarah')) return 'sejarah';
  if (s.includes('belanja')) return 'belanja';
  return 'experience';
}

/**
 * image_url di data/destinations.json ditulis relatif terhadap ROOT situs
 * (mis. "assets/images/belanja/x.webp"), sedangkan halaman peta ada di
 * KotaSolo_Map/. Tanpa awalan, browser mencari KotaSolo_Map/assets/... (404).
 */
function resolveImage(src) {
  if (typeof src !== 'string') return '';
  const s = src.trim();
  if (!s) return '';
  if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(s)) return s; // http(s):, data:, //cdn, /absolut
  return `${CONFIG.api.base}/${encodeURI(s.replace(/^\.?\//, ''))}`;
}

function normaliseDestination(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const coords = validateCoords(raw.latitude ?? raw.lat, raw.longitude ?? raw.lng);
  if (!coords) return null;
  
  return {
    id: pickId(raw, 'dest-'),
    name: raw.name || 'Tanpa Nama',
    category: normaliseCategory(raw.category),
    description: raw.description || raw.desc || '',
    address: raw.address || 'Surakarta, Jawa Tengah',
    image: resolveImage(raw.image_url || raw.image || raw.img || ''),
    lat: coords.lat,
    lng: coords.lng,
    raw
  };
}

function normaliseStop(raw) {
  if (!raw) return null;
  
  // Format dari stops.json: [id, name, lat, lng, routes, is_hub]
  if (Array.isArray(raw)) {
    const coords = validateCoords(raw[2], raw[3]);
    if (!coords) return null;

    // PARSING RUTE YANG SANGAT KUAT
    let routes = [];
    const rData = raw[4];
    if (Array.isArray(rData)) {
      routes = rData.map(r => String(r).trim().toUpperCase());
    } else if (typeof rData === 'string') {
      // Jika format "1, 2", pecah dan bersihkan spasi
      routes = rData.split(',').map(s => s.trim().toUpperCase());
    } else if (rData !== undefined && rData !== null) {
      // Jika hanya angka 1
      routes = [String(rData).trim().toUpperCase()];
    }

    return {
      id: 'stop-' + raw[0],
      name: raw[1],
      mode: 'bst', 
      routes: routes, // Menyimpan kode rute (contoh: ["1", "F7"])
      isHub: raw[5] === 1,
      lat: coords.lat,
      lng: coords.lng
    };
  }
  return null;
}

/* ------------------------------------------------------------------
   Pemuat "ketat": melempar error agar pemanggil bisa menampilkan pesan + tombol coba lagi.
   ------------------------------------------------------------------ */

const ROUTE_CODES = ['1', '2', '3', '4', '5', 'F7', 'F8', 'F9', 'F10', 'F12', 'S1', 'S2'];

async function loadDestinations() {
  const data = await fetchJson(ENDPOINTS.destinations);
  const list = Array.isArray(data) ? data : [];
  return list.map(normaliseDestination).filter(Boolean);
}

async function loadStops() {
  const data = await fetchJson(ENDPOINTS.stops);
  const list = Array.isArray(data) ? data : [];
  return list.map(normaliseStop).filter(Boolean);
}

/** Stasiun KRL -> bentuk 'stop' yang sama dengan halte, tapi mode 'krl'. */
function normaliseKrlStation(raw) {
  const coords = validateCoords(raw && raw.lat, raw && raw.lng);
  if (!coords) return null;
  return {
    id: 'krl-' + raw.id,
    krlId: raw.id,
    name: raw.name,
    mode: 'krl',
    routes: ['KRL'],
    isHub: false,
    order: raw.urutan,
    lat: coords.lat,
    lng: coords.lng
  };
}

async function loadKrl() {
  const [stations, schedule] = await Promise.all([
    fetchJson(ENDPOINTS.krlStations),
    fetchJson(ENDPOINTS.krlSchedule)
  ]);
  const list = Array.isArray(stations) ? stations : [];
  setKrlData({ stations: list, schedule });
  return { stations: list, stops: list.map(normaliseKrlStation).filter(Boolean) };
}

async function loadRoutes() {
  const results = [];
  const failed = [];
  await Promise.all(ROUTE_CODES.map(async (code) => {
    try {
      const data = await fetchJson(`../data/routes/${code}.json`);
      if (data && data.segments) results.push({ code, data });
    } catch (e) {
      failed.push(code);
    }
  }));
  // Urutan hasil mengikuti daftar kode, bukan urutan jaringan selesai.
  results.sort((a, b) => ROUTE_CODES.indexOf(a.code) - ROUTE_CODES.indexOf(b.code));
  // Semua gagal = kegagalan; sebagian gagal = dilaporkan tetapi peta tetap jalan.
  if (failed.length === ROUTE_CODES.length) throw new Error('Semua file rute BST gagal dimuat.');
  return { routes: results, failed };
}

/* ---- API lama (tetap ada; gagal -> daftar kosong, tidak melempar) ---- */

export async function fetchDestinations() {
  try { return await loadDestinations(); }
  catch (err) { console.error('[map-api] fetchDestinations failed:', err.message); return []; }
}

export async function fetchStops() {
  try { return await loadStops(); }
  catch (err) { console.error('[map-api] fetchStops failed:', err.message); return []; }
}

/** Gagal memuat KRL tidak boleh merusak peta: kembalikan kosong. */
export async function fetchKrl() {
  try { return await loadKrl(); }
  catch (err) { console.error('[map-api] fetchKrl failed:', err.message); return { stations: [], stops: [] }; }
}

export async function fetchRoutes() {
  try { return (await loadRoutes()).routes; }
  catch (err) { console.error('[map-api] fetchRoutes failed:', err.message); return []; }
}

/** Nama bagian data yang bisa dimuat ulang satu per satu. */
export const DATA_PARTS = ['destinations', 'stops', 'routes', 'krl'];

/**
 * Muat ulang satu bagian (untuk tombol "Coba lagi"). Melempar error bila gagal.
 * Mengembalikan data pada bentuk yang sama dengan fetchInitialData.
 */
export async function loadPart(part) {
  switch (part) {
    case 'destinations': return { destinations: await loadDestinations() };
    case 'stops': return { bstStops: await loadStops() };
    case 'routes': { const r = await loadRoutes(); return { routes: r.routes, failedRoutes: r.failed }; }
    case 'krl': { const k = await loadKrl(); return { krlStops: k.stops, krlStations: k.stations }; }
    default: throw new Error(`Bagian data tidak dikenal: ${part}`);
  }
}

/**
 * Muat semua data sekaligus. Satu bagian yang gagal TIDAK menggagalkan yang lain.
 * `errors` berisi { destinations?, stops?, routes?, krl? } → Error untuk bagian yang gagal.
 * `failedRoutes` berisi kode rute yang file-nya gagal dimuat (kegagalan sebagian).
 */
export async function fetchInitialData() {
  const settled = await Promise.allSettled(DATA_PARTS.map((part) => loadPart(part)));
  const errors = {};
  const merged = { destinations: [], bstStops: [], routes: [], krlStops: [], krlStations: [], failedRoutes: [] };

  settled.forEach((res, i) => {
    const part = DATA_PARTS[i];
    if (res.status === 'fulfilled') Object.assign(merged, res.value);
    else {
      errors[part] = res.reason instanceof Error ? res.reason : new Error(String(res.reason));
      console.error(`[map-api] gagal memuat "${part}":`, errors[part].message);
    }
  });

  // Halte BST dan stasiun KRL digabung; dibedakan lewat field `mode`.
  return {
    destinations: merged.destinations,
    stops: [...merged.bstStops, ...merged.krlStops],
    routes: merged.routes,
    krlStations: merged.krlStations,
    failedRoutes: merged.failedRoutes,
    errors
  };
}
