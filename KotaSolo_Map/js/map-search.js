/**
 * Solo Explorer — Pencarian lokal + autocomplete
 *
 * Satu kotak pencarian (dipindah antara sidebar dan top bar oleh map-layout.js),
 * jadi tidak ada ID, listener, atau landmark ganda.
 *
 * ARIA: pola combobox + listbox. aria-expanded, `hidden` pada daftar, dan
 * aria-activedescendant selalu diubah bersamaan lewat open()/close().
 */

import { debounce, escapeHtml, announce } from './map-utils.js?v=20261216-1';
import { CONFIG } from './map-config.js?v=20261216-1';
import { getState, setState } from './map-state.js?v=20261216-1';

const MIN_CHARS = 2;
const MAX_DEST = 6;
const MAX_STOPS = 4;

let _onSelect = () => {};
let _initialized = false;

/* Indeks huruf kecil dibuat sekali per set data, bukan di setiap ketukan. */
let _indexSource = null;
let _index = { dest: [], stops: [] };

function norm(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function ensureIndex() {
  const { destinations, stops } = getState();
  if (_indexSource && _indexSource.d === destinations && _indexSource.s === stops) return _index;
  _indexSource = { d: destinations, s: stops };
  _index = {
    dest: destinations.map((item) => ({ item, key: norm(item.name) })),
    stops: stops.map((item) => ({ item, key: norm(item.name) }))
  };
  return _index;
}

/** Cocokkan: awalan kata diutamakan di atas kecocokan di tengah. */
function search(list, needle, limit) {
  const starts = [];
  const contains = [];
  for (const entry of list) {
    const at = entry.key.indexOf(needle);
    if (at < 0) continue;
    const wordStart = at === 0 || entry.key[at - 1] === ' ';
    (wordStart ? starts : contains).push(entry.item);
    if (starts.length >= limit) break;
  }
  return starts.concat(contains).slice(0, limit);
}

export function initSearch({ onSelectDestination }) {
  _onSelect = onSelectDestination;
  if (_initialized) return;

  const input = document.getElementById('search-input');
  const list = document.getElementById('search-suggestions');
  const clear = document.getElementById('search-clear');
  const box = document.getElementById('search-box');
  if (!input || !list) return;

  _initialized = true;

  let results = [];
  let activeIndex = -1;
  let composing = false;
  let lastQuery = '';

  /* ---------- buka / tutup: satu-satunya tempat yang mengubah hidden + ARIA ---------- */

  function open() {
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function close() {
    debounced.cancel();            // batalkan query tertunda agar daftar tidak muncul lagi
    list.hidden = true;
    list.replaceChildren();
    results = [];
    activeIndex = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function setActive(i) {
    activeIndex = i;
    list.querySelectorAll('[role="option"]').forEach((el, idx) => {
      const on = idx === i;
      el.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) {
        input.setAttribute('aria-activedescendant', el.id);
        el.scrollIntoView({ block: 'nearest' });
      }
    });
    if (i < 0) input.removeAttribute('aria-activedescendant');
  }

  /* ---------- pencarian ---------- */

  function runQuery(raw) {
    const q = raw.trim();
    if (q === lastQuery && !list.hidden) return;   // ketukan yang tidak mengubah hasil
    lastQuery = q;
    setState({ searchQuery: q });

    if (q.length < MIN_CHARS) { close(); return; }

    const needle = norm(q);
    const idx = ensureIndex();
    const dest = search(idx.dest, needle, MAX_DEST).map((item) => ({ kind: 'destinasi', item }));
    const stops = search(idx.stops, needle, MAX_STOPS)
      .map((item) => ({ kind: item.mode === 'krl' ? 'stasiun' : 'halte', item }));

    render([...dest, ...stops]);
  }

  function render(found) {
    results = found;
    activeIndex = -1;
    input.removeAttribute('aria-activedescendant');
    list.replaceChildren();

    if (!found.length) {
      const li = document.createElement('li');
      li.className = 'suggestions__empty';
      li.setAttribute('role', 'option');
      li.setAttribute('aria-disabled', 'true');
      li.textContent = 'Tidak ada hasil';
      list.appendChild(li);
      open();
      announce('Tidak ada hasil pencarian.');
      return;
    }

    found.forEach((r, i) => {
      const li = document.createElement('li');
      li.className = 'suggestions__item';
      li.id = `search-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.dataset.index = String(i);
      li.innerHTML =
        `<span class="suggestions__kind">${escapeHtml(r.kind)}</span>` +
        `<span class="suggestions__name">${escapeHtml(r.item.name)}</span>`;
      list.appendChild(li);
    });

    open();
    announce(`${found.length} hasil ditemukan. Gunakan tombol panah atas dan bawah untuk memilih.`);
  }

  function choose(i) {
    const r = results[i];
    if (!r) return;
    close();
    lastQuery = r.item.name;
    input.value = r.item.name;
    setState({ searchQuery: r.item.name });
    if (clear) clear.hidden = false;
    _onSelect(r.item, r.kind === 'destinasi' ? 'destination' : 'stop');
  }

  const debounced = debounce(runQuery, CONFIG.searchDebounceMs);

  /* ---------- listener (masing-masing didaftarkan tepat satu kali) ---------- */

  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; debounced(input.value); });

  input.addEventListener('input', () => {
    if (clear) clear.hidden = input.value.length === 0;
    if (composing) return;                       // jangan memproses saat IME belum selesai
    if (!input.value.trim()) { lastQuery = ''; setState({ searchQuery: '' }); close(); return; }
    debounced(input.value);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!list.hidden) { e.preventDefault(); close(); }
      return;
    }
    if (list.hidden || !results.length) {
      if (e.key === 'ArrowDown' && input.value.trim().length >= MIN_CHARS) {
        e.preventDefault();
        debounced.cancel();
        lastQuery = '';
        runQuery(input.value);
      }
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(activeIndex + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(activeIndex - 1, 0)); }
    else if (e.key === 'Home' && activeIndex >= 0) { e.preventDefault(); setActive(0); }
    else if (e.key === 'End' && activeIndex >= 0) { e.preventDefault(); setActive(results.length - 1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      debounced.flush();                         // pastikan hasil sesuai teks terakhir
      choose(activeIndex >= 0 ? activeIndex : 0);
    }
  });

  // mousedown dicegah supaya fokus tetap di input; pilihan diproses di click.
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const li = e.target.closest('[role="option"][data-index]');
    if (li) choose(Number(li.dataset.index));
  });

  clear?.addEventListener('click', () => {
    input.value = '';
    clear.hidden = true;
    lastQuery = '';
    setState({ searchQuery: '' });
    close();
    announce('Pencarian dihapus.');
    input.focus();
  });

  // Satu listener dokumen untuk menutup daftar saat klik di luar kotak pencarian.
  document.addEventListener('click', (e) => {
    if (!box || !box.contains(e.target)) { if (!list.hidden) close(); }
  });

  // Fokus keluar dari kotak (Tab): tutup daftar.
  box?.addEventListener('focusout', (e) => {
    if (!box.contains(e.relatedTarget) && !list.hidden) close();
  });
}
