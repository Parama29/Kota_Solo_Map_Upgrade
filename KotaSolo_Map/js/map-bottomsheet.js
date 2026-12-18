/**
 * Solo Explorer — Bottom Sheet detail destinasi (khusus mobile)
 *
 * Status: hidden | collapsed | half | full
 *   hidden    : tertutup penuh — tidak terlihat, `inert`, aria-hidden="true"
 *   collapsed : hanya pegangan + judul mengintip (konten `inert`, pegangan tetap bisa difokus)
 *   half/full : terbuka
 *
 * Semua atribut yang menyangkut visibilitas (data-state, aria-hidden, inert, aria-expanded,
 * --sheet-offset) diubah di SATU fungsi: applyState(). Tidak ada tempat lain yang menyentuhnya.
 *
 * Gestur:
 *   - Hanya pegangan (#bottomsheet-handle) yang memakai touch-action: none dan mengikuti jari.
 *   - Area konten memakai touch-action: pan-y + overscroll-behavior: contain, jadi bisa di-scroll
 *     tanpa menggeser sheet maupun halaman.
 *   - Papan ketik: Enter/Spasi = ganti ukuran, panah atas/bawah, Escape = tutup.
 */

import { escapeHtml, pickImage, toast, renderIcons, safeStorage } from './map-utils.js?v=20261216-1';
import { logEvent } from './map-activity-log.js?v=20261216-1';
import { setState as setAppState } from './map-state.js?v=20261216-1';

const SNAPS = ['collapsed', 'half', 'full'];
const MOBILE_BREAKPOINT = 768;
const DRAG_THRESHOLD_PX = 6;
const FAVORITES_KEY = 'solo-explorer:favorites';

let _sheet = null;
let _grip = null;
let _content = null;
let _app = null;

let _current = 'hidden';
let _initialized = false;
let _returnFocus = null;

// Drag
let _drag = null;               // { id, startY, startTranslate, moved, samples[] }
let _suppressClickUntil = 0;

/* ============================================================
   INIT
   ============================================================ */

export function initBottomSheet() {
  if (_initialized) return;

  _sheet = document.getElementById('bottomsheet');
  _grip = document.getElementById('bottomsheet-handle');
  _content = document.getElementById('bottomsheet-content');
  _app = document.getElementById('app');

  if (!_sheet || !_grip || !_content) {
    console.warn('[BottomSheet] Required elements not found.');
    return;
  }
  _initialized = true;

  applyState('hidden');

  _grip.addEventListener('click', onGripClick);
  _grip.addEventListener('keydown', onGripKeydown);
  _grip.addEventListener('pointerdown', onPointerDown);
  _grip.addEventListener('pointermove', onPointerMove);
  _grip.addEventListener('pointerup', onPointerUp);
  _grip.addEventListener('pointercancel', onPointerCancel);
  _grip.addEventListener('lostpointercapture', onPointerCancel);

  _sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && _current !== 'hidden') {
      e.stopPropagation();
      closeSheet();
    }
  });
}

/* ============================================================
   PUBLIC API
   ============================================================ */

export function getSheetState() {
  return _current;
}

/** Buka sheet dan tampilkan detail destinasi. */
export function openSheet(destination, mapContext, { focus = true } = {}) {
  if (!_sheet) return;

  const active = document.activeElement;
  if (active && !_sheet.contains(active) && active !== document.body) _returnFocus = active;

  if (destination) renderContent(destination, mapContext);
  applyState('half');

  if (focus) {
    const title = _content.querySelector('#bottomsheet-title');
    title?.focus({ preventScroll: true });
  }
}

/** Tutup sheet sepenuhnya. */
export function closeSheet() {
  if (!_sheet || _current === 'hidden') return;

  const hadFocus = _sheet.contains(document.activeElement);
  applyState('hidden');

  if (hadFocus) {
    const target = _returnFocus && document.contains(_returnFocus)
      ? _returnFocus
      : document.getElementById('map');
    target?.focus?.({ preventScroll: true });
  }
  _returnFocus = null;
}

/** Dipanggil saat layout berpindah ke desktop: pastikan sheet benar-benar tertutup. */
export function resetSheetForDesktop() {
  if (!_sheet) return;
  _sheet.style.transform = '';
  applyState('hidden');
}

/* ============================================================
   SATU-SATUNYA TEMPAT STATE VISUAL + ARIA DISINKRONKAN
   ============================================================ */

function applyState(state) {
  if (state !== 'hidden' && !SNAPS.includes(state)) {
    console.warn(`[BottomSheet] Invalid state: ${state}`);
    return;
  }
  _current = state;

  const hidden = state === 'hidden';
  const collapsed = state === 'collapsed';

  _sheet.dataset.state = state;
  _sheet.setAttribute('aria-hidden', hidden ? 'true' : 'false');
  _sheet.inert = hidden;

  // Saat hanya "mengintip", isi tidak boleh bisa difokus (tombolnya berada di luar layar).
  _content.inert = hidden || collapsed;
  if (collapsed || hidden) _content.setAttribute('aria-hidden', 'true');
  else _content.removeAttribute('aria-hidden');

  _grip.setAttribute('aria-expanded', hidden || collapsed ? 'false' : 'true');
  _grip.tabIndex = hidden ? -1 : 0;
  _grip.setAttribute(
    'aria-label',
    collapsed ? 'Buka detail destinasi' : 'Ubah tinggi panel detail destinasi'
  );

  // Tombol peta (zoom, dll.) mengikuti tinggi sheet agar tidak tertutup.
  syncMapOffset(state);

  setAppState({ bottomsheet: state });
}

function syncMapOffset(state) {
  const root = document.documentElement;
  if (_app) _app.dataset.sheet = state;

  if (state === 'hidden') {
    root.style.setProperty('--sheet-offset', '0px');
    return;
  }
  const visible = _sheet.offsetHeight - snapY(state);
  root.style.setProperty('--sheet-offset', `${Math.max(0, Math.round(visible))}px`);
}

/* ============================================================
   GEOMETRI SNAP (px terhadap posisi "terbuka penuh" bawah layar)
   Nilai berasal dari custom property CSS supaya tidak ada angka ganda.
   ============================================================ */

function cssNumber(name, fallback) {
  const raw = getComputedStyle(_sheet).getPropertyValue(name).trim();
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function snapY(state) {
  const h = _sheet.offsetHeight;
  switch (state) {
    case 'full': return h * cssNumber('--sheet-full', 0.06);
    case 'half': return h * cssNumber('--sheet-half', 0.5);
    case 'collapsed': return Math.max(0, h - cssNumber('--sheet-peek', 100));
    default: return h; // hidden
  }
}

function currentTranslateY() {
  const t = getComputedStyle(_sheet).transform;
  if (!t || t === 'none') return snapY(_current);
  try { return new DOMMatrixReadOnly(t).m42; } catch (_) { return snapY(_current); }
}

/* ============================================================
   KLIK & PAPAN KETIK PADA PEGANGAN
   ============================================================ */

function onGripClick() {
  if (performance.now() < _suppressClickUntil) return; // klik sintetis setelah drag
  if (_drag && _drag.moved) return;

  const next = { collapsed: 'half', half: 'full', full: 'half' }[_current];
  if (next) applyState(next);
}

function onGripKeydown(e) {
  const idx = SNAPS.indexOf(_current);
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    applyState(SNAPS[Math.min(idx + 1, SNAPS.length - 1)]);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (idx <= 0) closeSheet(); else applyState(SNAPS[idx - 1]);
  } else if (e.key === 'Home') {
    e.preventDefault();
    applyState('full');
  } else if (e.key === 'End') {
    e.preventDefault();
    applyState('collapsed');
  }
}

/* ============================================================
   DRAG (sheet mengikuti jari, lalu snap ke posisi terdekat)
   ============================================================ */

function onPointerDown(e) {
  if (window.innerWidth >= MOBILE_BREAKPOINT) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (_current === 'hidden') return;

  _drag = {
    id: e.pointerId,
    startY: e.clientY,
    startTranslate: currentTranslateY(),
    moved: false,
    samples: [{ t: performance.now(), y: e.clientY }]
  };
  try { _grip.setPointerCapture(e.pointerId); } catch (_) { /* tidak fatal */ }
}

function onPointerMove(e) {
  if (!_drag || e.pointerId !== _drag.id) return;

  const dy = e.clientY - _drag.startY;
  if (!_drag.moved) {
    if (Math.abs(dy) < DRAG_THRESHOLD_PX) return;
    _drag.moved = true;
    _sheet.classList.add('is-dragging');
  }

  const minY = snapY('full');
  const maxY = snapY('hidden');
  const y = Math.min(maxY, Math.max(minY, _drag.startTranslate + dy));
  _sheet.style.transform = `translateY(${y}px)`;

  const now = performance.now();
  _drag.samples.push({ t: now, y: e.clientY });
  while (_drag.samples.length > 2 && now - _drag.samples[0].t > 120) _drag.samples.shift();

  e.preventDefault();
}

function onPointerUp(e) {
  if (!_drag || e.pointerId !== _drag.id) return;
  finishDrag(true);
}

function onPointerCancel(e) {
  if (!_drag || (e && e.pointerId !== _drag.id)) return;
  finishDrag(false);
}

function finishDrag(commit) {
  const drag = _drag;
  _drag = null;
  if (!drag) return;

  const wasMoved = drag.moved;
  _sheet.classList.remove('is-dragging');

  if (!wasMoved) return; // tap biasa: biarkan event click yang menangani

  _suppressClickUntil = performance.now() + 350;

  const y = currentTranslateY();
  _sheet.style.transform = ''; // kembalikan kendali ke CSS

  if (!commit) { applyState(_current); return; }

  // Proyeksikan posisi akhir dengan kecepatan jari (flick), lalu ambil snap terdekat.
  const first = drag.samples[0];
  const last = drag.samples[drag.samples.length - 1];
  const dt = Math.max(1, last.t - first.t);
  const velocity = (last.y - first.y) / dt;        // px/ms, positif = ke bawah
  const projected = y + velocity * 140;

  let best = 'collapsed';
  let bestDist = Infinity;
  for (const s of [...SNAPS, 'hidden']) {
    const d = Math.abs(snapY(s) - projected);
    if (d < bestDist) { best = s; bestDist = d; }
  }

  if (best === 'hidden') closeSheet(); else applyState(best);
}

/* ============================================================
   KONTEN DESTINASI
   ============================================================ */

function readFavorites() {
  try {
    const parsed = JSON.parse(safeStorage.get(FAVORITES_KEY, '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) { return []; }
}

function renderContent(destination, mapContext) {
  if (!_content || !destination || typeof destination !== 'object') return;

  const img = pickImage(destination);
  const lat = destination.lat !== null && destination.lat !== undefined && destination.lat !== ''
    ? Number(destination.lat) : NaN;
  const lng = destination.lng !== null && destination.lng !== undefined && destination.lng !== ''
    ? Number(destination.lng) : NaN;
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  const name = String(destination.name || '');
  const catLabel = cap(destination.category);
  const desc = destination.description || 'Tidak ada deskripsi.';
  const address = destination.address || '';
  const coordsText = hasCoords ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : '';
  const saved = destination.id != null && readFavorites().includes(destination.id);

  _sheet.setAttribute('aria-label', name ? `Detail destinasi: ${name}` : 'Detail destinasi');

  _content.innerHTML = `
    <article class="card">
      <div class="card__media${img ? '' : ' card__media--empty'}">
        ${img ? `<img src="${escapeHtml(String(img))}" alt="" loading="lazy" onerror="this.parentElement.classList.add('card__media--empty');this.remove()">` : ''}
      </div>
      <div class="card__body">
        <div class="card__cat">${escapeHtml(catLabel)}</div>
        <h2 class="card__title" id="bottomsheet-title" tabindex="-1">${escapeHtml(name)}</h2>
        <p class="card__desc">${escapeHtml(String(desc))}</p>
        <div class="card__meta">
          ${address ? `<span><i data-lucide="map-pin" width="14" aria-hidden="true"></i><span class="sr-only">Alamat: </span>${escapeHtml(String(address))}</span>` : ''}
          ${coordsText ? `<span><i data-lucide="crosshair" width="14" aria-hidden="true"></i><span class="sr-only">Koordinat: </span>${coordsText}</span>` : ''}
        </div>
        <div class="card__actions">
          <button class="btn btn--primary" data-action="route" type="button">
            <i data-lucide="navigation" width="16" aria-hidden="true"></i> Lihat rute
          </button>
          <button class="btn btn--ghost${saved ? ' is-active' : ''}" data-action="save" type="button" aria-pressed="${saved ? 'true' : 'false'}">
            <i data-lucide="star" width="16" aria-hidden="true"></i> <span data-save-label>${saved ? 'Tersimpan' : 'Simpan'}</span>
          </button>
          <button class="btn btn--ghost" data-action="share" type="button">
            <i data-lucide="share-2" width="16" aria-hidden="true"></i> Bagikan
          </button>
        </div>
      </div>
    </article>
  `;
  renderIcons(_content);

  const destInfo = {
    id: destination.id ?? null,
    name: destination.name ?? null,
    category: destination.category ?? null,
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null
  };

  /* ---- Rute ---- */
  _content.querySelector('[data-action="route"]')?.addEventListener('click', () => {
    if (!hasCoords) { toast('Koordinat destinasi tidak tersedia.'); return; }
    const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
    try {
      logEvent('route_open', {
        description: `Membuka rute ke: ${destination.name || 'destinasi'}`,
        destination: destInfo,
        route: 'google-maps',
        routeUrl: mapsUrl
      });
    } catch (err) { console.warn('[BottomSheet] Failed to log route:', err); }
    window.open(mapsUrl, '_blank', 'noopener,noreferrer');
  });

  /* ---- Simpan (toggle, aria-pressed) ---- */
  _content.querySelector('[data-action="save"]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (destination.id === null || destination.id === undefined) return;

    const list = readFavorites();
    const idx = list.indexOf(destination.id);
    const nowSaved = idx < 0;
    if (nowSaved) list.push(destination.id); else list.splice(idx, 1);

    if (!safeStorage.set(FAVORITES_KEY, JSON.stringify(list))) {
      toast('Tidak dapat menyimpan: penyimpanan browser tidak tersedia.');
      return;
    }

    btn.classList.toggle('is-active', nowSaved);
    btn.setAttribute('aria-pressed', nowSaved ? 'true' : 'false');
    const label = btn.querySelector('[data-save-label]');
    if (label) label.textContent = nowSaved ? 'Tersimpan' : 'Simpan';
    toast(nowSaved ? `${name} disimpan.` : `${name} dihapus dari simpanan.`);

    if (nowSaved) {
      try {
        logEvent('destination_save', {
          description: `Menyimpan destinasi: ${destination.name || 'destinasi'}`,
          destination: destInfo
        });
      } catch (err) { console.warn('[BottomSheet] Failed to log save:', err); }
    }
  });

  /* ---- Bagikan ---- */
  _content.querySelector('[data-action="share"]')?.addEventListener('click', async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('dest', destination.id);

    try {
      logEvent('share', {
        description: `Membagikan destinasi: ${destination.name || 'destinasi'}`,
        destination: destInfo,
        url: url.toString()
      });
    } catch (err) { console.warn('[BottomSheet] Failed to log share:', err); }

    if (navigator.share) {
      try {
        await navigator.share({ title: destination.name || 'Solo Explorer', url: url.toString() });
      } catch (err) {
        if (err.name !== 'AbortError') console.warn('[BottomSheet] Share failed:', err);
      }
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url.toString());
        toast('Tautan disalin.');
      } else {
        window.prompt('Salin tautan:', url.toString());
      }
    } catch (_) {
      window.prompt('Salin tautan:', url.toString());
    }
  });
}

function cap(s) {
  const value = String(s || '');
  return value.charAt(0).toUpperCase() + value.slice(1);
}
