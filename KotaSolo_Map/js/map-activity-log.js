/**
 * Solo Explorer — Activity Logger (antrean aman, tersinkron ke server)
 *
 * Alur:
 *   logEvent()  →  buffer localStorage  →  flushToServer()  →  api/log.php
 *
 * Jaminan:
 *   - At-least-once: entri hanya dihapus dari buffer SETELAH server mengonfirmasi (ok:true).
 *     Server membuang entri berid sama, jadi pengiriman ulang aman (tidak ada duplikat).
 *   - sendBeacon (pagehide/visibilitychange) hanya "mendorong" data; kembalian true berarti
 *     antrean browser, BUKAN terkirim. Buffer tidak dihapus — pengiriman normal berikutnya
 *     yang mengonfirmasi.
 *   - Kegagalan sementara (offline, timeout, 429, 5xx): backoff eksponensial + jitter,
 *     menghormati Retry-After, dan berhenti sepenuhnya saat browser offline.
 *   - Kegagalan permanen: 401/403 menghentikan pengiriman otomatis (token salah); entri yang
 *     ditolak 400/413/422 dipecah per entri lalu entri bermasalah dibuang agar tidak terjadi loop.
 *   - Pengiriman dipecah per paket (≤ 50 entri / ≤ 48 KB) dan dikunci antar-tab (Web Locks).
 *   - Penyimpanan error (mode privat, kuota penuh) tidak pernah melempar; fallback ke memori.
 */

import { CONFIG } from './map-config.js?v=20261216-1';
import { getState } from './map-state.js?v=20261216-1';
import { safeStorage } from './map-utils.js?v=20261216-1';

const STORAGE_KEY = 'solo-explorer:activity-log';
const SYNC_KEY    = 'solo-explorer:last-sync-at';
const MAX_LOCAL   = CONFIG.log?.maxLocalBuffer ?? 500;

const CHUNK_MAX_ENTRIES = 50;
const CHUNK_MAX_BYTES   = 48 * 1024;      // di bawah batas 64 KB untuk keepalive/sendBeacon
const REQUEST_TIMEOUT_MS = 10000;
const BACKOFF_BASE_MS   = 15000;
const BACKOFF_MAX_MS    = 5 * 60 * 1000;
const LOCK_NAME         = 'solo-explorer-log-flush';

let _sessionId = null;
let _lastPosLogAt = 0;
let _lastSyncAt = 0;
let _flushTimer = null;
let _isFlushing = false;
let _dirtyCount = 0;
let _initialized = false;

// Antrean cadangan bila localStorage tidak bisa dipakai.
let _memBuffer = [];
let _storageOk = true;

// Status pengiriman
let _failures = 0;
let _nextRetryAt = 0;
let _blocked = false;      // 401/403: jangan ulangi otomatis
let _blockedReason = '';
let _lastError = '';
let _dropped = 0;          // entri dibuang (buffer penuh / ditolak server)

const _statusListeners = new Set();

function syncConfigured() {
  const token = CONFIG.log?.token;
  return CONFIG.log?.syncEnabled === true && typeof token === 'string' &&
    token.trim().length >= 32 && !/GANTI-DENGAN|CHANGE.?ME|PLACEHOLDER/i.test(token);
}

/* ============================================================
   STATUS (dibaca panel "Status Log")
   ============================================================ */

export function getSyncStatus() {
  const online = navigator.onLine !== false;
  let state = 'idle';
  if (!syncConfigured()) state = 'local-only';
  else if (_isFlushing) state = 'syncing';
  else if (_blocked) state = 'blocked';
  else if (!online) state = 'offline';
  else if (_failures > 0 && _nextRetryAt > Date.now()) state = 'retrying';

  return {
    localCount: getLogCount(),
    lastSyncAt: _lastSyncAt,
    sessionId: _sessionId,
    online,
    state,
    nextRetryAt: _nextRetryAt,
    lastError: _lastError,
    dropped: _dropped
  };
}

export function onSyncStatusChange(fn) {
  _statusListeners.add(fn);
  return () => _statusListeners.delete(fn);
}

function emitStatus() {
  if (!_statusListeners.size) return;
  const s = getSyncStatus();
  for (const fn of _statusListeners) { try { fn(s); } catch (_) { /* abaikan */ } }
}

/* ============================================================
   INIT
   ============================================================ */

export function initActivityLog() {
  if (_initialized) return;
  _initialized = true;

  _sessionId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  _lastSyncAt = Number(safeStorage.get(SYNC_KEY, '0')) || 0;

  logEvent('session_start', {
    description: 'Pengguna membuka Solo Explorer',
    userAgent: navigator.userAgent,
    viewport: { w: window.innerWidth, h: window.innerHeight }
  });

  if (syncConfigured()) {
    _flushTimer = setInterval(() => { flushToServer().catch(() => {}); },
      CONFIG.log?.flushIntervalMs ?? 60000);
  }

  // Koneksi kembali: hapus penundaan lalu kirim. Tidak menghapus status "blocked".
  window.addEventListener('online', () => {
    _nextRetryAt = 0;
    emitStatus();
    flushToServer().catch(() => {});
  });
  window.addEventListener('offline', emitStatus);
}

export function getSessionId() {
  return _sessionId;
}

/* ============================================================
   BUFFER (localStorage dengan fallback memori)
   ============================================================ */

function readBuffer() {
  if (!_storageOk) return _memBuffer.slice();
  const raw = safeStorage.get(STORAGE_KEY, null);
  if (raw === null) return _memBuffer.length ? _memBuffer.slice() : [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    safeStorage.remove(STORAGE_KEY);   // JSON rusak: buang agar tidak merusak setiap pembacaan
    return [];
  }
}

function writeBuffer(list) {
  _memBuffer = list.slice();
  if (safeStorage.set(STORAGE_KEY, JSON.stringify(list))) { _storageOk = true; return true; }

  // Kuota penuh? Buang separuh entri tertua lalu coba sekali lagi.
  const half = list.slice(Math.floor(list.length / 2));
  if (half.length && safeStorage.set(STORAGE_KEY, JSON.stringify(half))) {
    _dropped += list.length - half.length;
    _memBuffer = half.slice();
    return true;
  }
  _storageOk = false;  // tidak bisa menyimpan: pakai memori selama sesi ini
  return false;
}

export function getLog() {
  return readBuffer();
}

export function getLogCount() {
  return readBuffer().length;
}

/* ============================================================
   LOG WRITER
   ============================================================ */

export function logEvent(type, data = {}) {
  const entry = {
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    sessionId: _sessionId,
    type,
    time: new Date().toISOString(),
    url: location.href,
    ...data,
    userPoint: null
  };

  const log = readBuffer();
  log.push(entry);
  if (log.length > MAX_LOCAL) {
    _dropped += log.length - MAX_LOCAL;
    log.splice(0, log.length - MAX_LOCAL);
  }
  writeBuffer(log);

  _dirtyCount++;
  if (syncConfigured() && _dirtyCount >= (CONFIG.log?.flushOnCount ?? 20)) {
    _dirtyCount = 0;  // direset pada setiap percobaan, bukan hanya saat sukses → tidak memicu loop
    flushToServer().catch(() => {});
  }

  return entry;
}

/* ============================================================
   POSITION LOGGER (throttled)
   ============================================================ */

export function logPosition(force = false) {
  const now = Date.now();
  if (!force && now - _lastPosLogAt < 25000) return;
  if (!getState('userLocation')) return;
  _lastPosLogAt = now;
  logEvent('user_position', { description: 'Posisi pengguna diperbarui' });
}

/* ============================================================
   SERVER SYNC
   ============================================================ */

function backoffDelay(retryAfterMs) {
  const exp = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, _failures - 1));
  const jittered = exp * (0.75 + Math.random() * 0.5);
  return Math.min(BACKOFF_MAX_MS, Math.max(jittered, retryAfterMs || 0));
}

/** Ambil entri tertua sebanyak muat dalam batas jumlah & ukuran. */
function takeChunk(entries) {
  const chunk = [];
  let bytes = 20;
  for (const e of entries) {
    const size = JSON.stringify(e).length + 1;
    if (chunk.length && (chunk.length >= CHUNK_MAX_ENTRIES || bytes + size > CHUNK_MAX_BYTES)) break;
    chunk.push(e);
    bytes += size;
  }
  return chunk;
}

function removeFromBuffer(ids) {
  const set = new Set(ids);
  writeBuffer(readBuffer().filter((e) => !set.has(e.id)));
}

/**
 * Kirim satu paket. Hasil:
 *   { kind: 'ok' } | { kind: 'transient', retryAfterMs } | { kind: 'auth' } | { kind: 'rejected', status }
 */
async function postChunk(chunk, endpoint, token) {
  // Older local buffers may contain exact coordinates. Do not upload them.
  const payload = JSON.stringify({ entries: chunk.map(entry => ({ ...entry, userPoint: null })) });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-Log-Token': token },
      body: payload,
      keepalive: payload.length < 60000,
      credentials: 'same-origin',
      signal: controller.signal
    });

    if (res.ok) {
      const json = await res.json().catch(() => ({}));
      if (json && json.ok === true) return { kind: 'ok' };
      return { kind: 'transient', retryAfterMs: 0 };   // 200 tapi bukan JSON kita (mis. halaman captive portal)
    }
    if (res.status === 401 || res.status === 403) return { kind: 'auth' };
    if (res.status === 404 || res.status === 405 || res.status === 410) return { kind: 'endpoint', status: res.status };
    if (res.status === 400 || res.status === 413 || res.status === 422) return { kind: 'rejected', status: res.status };

    const ra = Number(res.headers.get('Retry-After'));
    return { kind: 'transient', retryAfterMs: Number.isFinite(ra) && ra > 0 ? ra * 1000 : 0 };
  } catch (err) {
    _lastError = err && err.name === 'AbortError' ? 'timeout' : 'jaringan';
    return { kind: 'transient', retryAfterMs: 0 };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Paket ditolak server (400/413/422): pecah dua; entri tunggal yang tetap ditolak dibuang
 * supaya satu entri rusak tidak menyandera seluruh antrean selamanya.
 */
async function sendRejected(chunk, endpoint, token) {
  if (chunk.length === 1) {
    removeFromBuffer([chunk[0].id]);
    _dropped++;
    _lastError = 'entri ditolak server';
    return { kind: 'ok' };
  }
  const mid = Math.ceil(chunk.length / 2);
  for (const part of [chunk.slice(0, mid), chunk.slice(mid)]) {
    const r = await postChunk(part, endpoint, token);
    if (r.kind === 'ok') { removeFromBuffer(part.map((e) => e.id)); continue; }
    if (r.kind === 'rejected') {
      const rr = await sendRejected(part, endpoint, token);
      if (rr.kind !== 'ok') return rr;
      continue;
    }
    return r;
  }
  return { kind: 'ok' };
}

async function flushLoop(endpoint, token) {
  let sent = 0;

  for (;;) {
    const entries = readBuffer();
    if (!entries.length) break;

    const chunk = takeChunk(entries);
    let result = await postChunk(chunk, endpoint, token);
    if (result.kind === 'rejected') result = await sendRejected(chunk, endpoint, token);
    else if (result.kind === 'ok') removeFromBuffer(chunk.map((e) => e.id));

    if (result.kind === 'ok') { sent += chunk.length; continue; }

    if (result.kind === 'auth' || result.kind === 'endpoint') {
      _blocked = true;
      _blockedReason = result.kind === 'auth' ? 'unauthorized' : 'endpoint-unavailable';
      _lastError = result.kind === 'auth' ? 'token ditolak server' : `endpoint log tidak tersedia (${result.status})`;
      return { ok: false, sent, error: _blockedReason };
    }
    // transient
    _failures++;
    _nextRetryAt = Date.now() + backoffDelay(result.retryAfterMs);
    return { ok: false, sent, error: _lastError || 'server-error' };
  }

  _failures = 0;
  _nextRetryAt = 0;
  _lastError = '';
  _lastSyncAt = Date.now();
  safeStorage.set(SYNC_KEY, String(_lastSyncAt));
  return { ok: true, sent };
}

/** sendBeacon: dorong paket pertama lalu LEPAS — buffer tidak dihapus (menunggu konfirmasi nanti). */

/**
 * @param {{beacon?: boolean, force?: boolean}} opts
 *   beacon: dipakai saat halaman ditutup; force: dari tombol "Sinkron Sekarang" (abaikan throttle/backoff).
 */
export async function flushToServer({ beacon = false, force = false } = {}) {
  if (!syncConfigured()) return { ok: false, sent: 0, error: 'local-only' };
  if (_isFlushing) return { ok: false, sent: 0, error: 'in-progress' };

  const endpoint = CONFIG.log?.endpoint || './api/log.php';
  const token = CONFIG.log?.token || '';

  if (force) { _blocked = false; _blockedReason = ''; _nextRetryAt = 0; }
  if (_blocked) return { ok: false, sent: 0, error: _blockedReason || 'unauthorized' };

  if (navigator.onLine === false) {
    emitStatus();
    return { ok: false, sent: 0, error: 'offline' };
  }

  // Do not expose a token in query strings. Keep queued logs for the next normal sync.
  if (beacon) return { ok: false, sent: 0, error: 'deferred' };

  if (!force) {
    const minInterval = CONFIG.log?.minSyncIntervalMs ?? 15000;
    if (Date.now() - _lastSyncAt < minInterval) return { ok: false, sent: 0, error: 'throttled' };
    if (Date.now() < _nextRetryAt) return { ok: false, sent: 0, error: 'backoff' };
  }

  if (!readBuffer().length) return { ok: true, sent: 0 };

  _dirtyCount = 0;
  _isFlushing = true;
  emitStatus();

  const run = () => flushLoop(endpoint, token);
  try {
    // Kunci antar-tab: hanya satu tab yang mengirim pada satu waktu.
    if (navigator.locks && typeof navigator.locks.request === 'function') {
      const out = await navigator.locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
        if (!lock) return { ok: false, sent: 0, error: 'other-tab' };
        return run();
      });
      return out;
    }
    return await run();
  } catch (err) {
    _failures++;
    _nextRetryAt = Date.now() + backoffDelay(0);
    _lastError = String(err?.message || err);
    return { ok: false, sent: 0, error: _lastError };
  } finally {
    _isFlushing = false;      // selalu dilepas, apa pun hasilnya
    emitStatus();
  }
}
