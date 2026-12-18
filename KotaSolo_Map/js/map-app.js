/**
 * Solo Explorer — Application entry point
 *
 * Prinsip state:
 *   - Semua perubahan (kategori, filter rute, lapisan, pencarian, destinasi terpilih, mode)
 *     masuk lewat setState()/toggleLayer() di map-state.js.
 *   - bindStateToUi() adalah SATU-SATUNYA subscriber yang menerjemahkan state ke tampilan
 *     (checkbox, chip, marker, polyline). Handler UI hanya mengubah state — tidak menyentuh peta.
 *   - Setiap listener global didaftarkan tepat satu kali.
 */

import { CONFIG } from './map-config.js?v=20261216-1';
import { loadPart } from './map-api.js?v=20261216-1';
import { initMap, getMap, flyTo } from './map-engine.js?v=20261216-1';
import {
  setDestinations, setStops, setRoutes, renderRoutes, setKrlLine, openStopPopup,
  applyVisibility, highlightDestination
} from './map-layers.js?v=20261216-1';
import { krlLatLngs } from './map-krl.js?v=20261216-1';
import { initSearch } from './map-search.js?v=20261216-1';
import { initFilters, filterByCategory, syncChips, syncLayerCheckboxes } from './map-filters.js?v=20261216-1';
import { initBottomSheet, openSheet, closeSheet, resetSheetForDesktop } from './map-bottomsheet.js?v=20261216-1';
import { initLocation, autoLocate, locateUser, selectNearbyReference } from './map-location.js?v=20261216-1';
import { getState, setState, toggleLayer, subscribe } from './map-state.js?v=20261216-1';
import {
  toast, announce, escapeHtml, debounce, setBusy, renderIcons, setButtonIcon, safeStorage, distanceMeters
} from './map-utils.js?v=20261216-1';
import {
  initActivityLog, logEvent, getSyncStatus, flushToServer, onSyncStatusChange
} from './map-activity-log.js?v=20261216-1';
import {
  registerSelectHandler, enterNearbyMode, enterNoLocationMode, showAllDestinations, getNearbyOrigin
} from './map-nearby.js?v=20261216-1';
import { initResponsiveLayout, onLayoutChange, isDesktop } from './map-layout.js?v=20261216-1';

const ROUTE_CODES = ['1', '2', '3', '4', '5', '6', 'F7', 'F8', 'F9', 'F10', 'F12', 'S1', 'S2'];

const PANELS = [
  { btn: 'btn-routes', panel: 'route-panel' },
  { btn: 'btn-layers', panel: 'layer-panel' },
  { btn: 'btn-log',    panel: 'log-panel' }
];

const PART_LABEL = { stops: 'halte BST', routes: 'rute BST', krl: 'data KRL' };

let _uiBound = false;
let _failedParts = new Set();
const _partRequests = new Map();
const _loadedParts = new Set();

/* ============================================================
   BOOTSTRAP
   ============================================================ */

(async function bootstrap() {
  try {
    initResponsiveLayout();          // pindahkan pencarian/chip/tema ke host yang benar lebih dulu
    initTheme();
    initActivityLog();

    const map = initMap('map');
    setState({ mapReady: true });

    initBottomSheet();
    initLocation();
    const dock = document.querySelector('.nearby-dock');
    const region = document.getElementById('map-region');
    if (dock && region && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => region.style.setProperty('--nearby-dock-height', `${dock.offsetHeight}px`)).observe(dock);
    }
    registerSelectHandler(handleDestinationSelect);
    bindStateToUi();

    initFilters({
      onFilterChange: (cat) => {
        logEvent('category_filter', { description: `Filter kategori: ${cat}`, category: cat });
        closeAllPanels();
      },
      onLayerChange: (key, visible) => {
        if (getState('viewMode') !== 'all') showAllDestinations();
        if (key === 'bst-routes' && visible) loadSupplementary('routes');
        logEvent('layer_toggle', { description: `Layer ${key} ${visible ? 'ditampilkan' : 'disembunyikan'}`, layer: key, visible });
        toast(`${label(key)} ${visible ? 'ditampilkan' : 'disembunyikan'}`);
      }
    });

    initSearch({
      onSelectDestination: (item, kind) => {
        closeAllPanels();
        if (kind === 'stop' && item.mode === 'krl') {
          showKrlStation(item);
        } else if (kind === 'stop') {
          showBstStop(item);
          announce(`Menuju halte ${item.name}.`);
        } else {
          // Hasil pencarian di luar kategori aktif: kembali ke "Semua" agar penandanya tampil.
          const cat = getState('activeCategory');
          if (cat !== 'all' && item.category !== cat) setState({ activeCategory: 'all' });
          handleDestinationSelect(item);
        }
      }
    });

    document.getElementById('btn-zoom-in')?.addEventListener('click', () => map.zoomIn());
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => map.zoomOut());

    // Tombol "Naik di sini" di popup halte: simpan halte sebagai titik awal.
    document.addEventListener('se:set-origin', (e) => {
      const stop = e.detail;
      if (!stop) return;
      setState({ originStop: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng } });
      toast(`Titik awal: ${stop.name}`);
      announce(`Titik awal diatur ke halte ${stop.name}.`);
      logEvent('stop_origin', { description: `Titik awal: ${stop.name}`, stop: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng } });
    });

    document.getElementById('btn-nearby')?.addEventListener('click', () => {
      closeAllPanels();
      closeSheet();
      if (!getNearbyOrigin()) {
        locateUser(document.getElementById('btn-nearby'));
        return;
      }
      if (!getState('layers').destinations) toggleLayer('destinations', true);
      enterNearbyMode({ recenter: true });
    });
    document.getElementById('btn-nearby-reference')?.addEventListener('click', () => {
      closeAllPanels();
      closeSheet();
      const center = map.getCenter();
      selectNearbyReference(center.lat, center.lng);
      announce('Nearby berdasarkan titik tengah peta yang dipilih, bukan lokasi perangkat.');
    });
    document.getElementById('btn-all-destinations')?.addEventListener('click', () => {
      closeAllPanels();
      closeSheet();
      toggleLayer('destinations', true);
      showAllDestinations();
      const list = visibleDestinations();
      if (list.length) map.fitBounds(list.map(d => [d.lat, d.lng]), { padding: [45, 45], maxZoom: 14, animate: false });
    });

    setupPanelToggles();
    setupRoutePanel();
    setupLogPanel();
    setupDataAlert();

    map.on('click', () => { closeAllPanels(); closeSheet(); });

    // Satu listener dokumen untuk klik-luar dan Escape.
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.layer-panel') && !e.target.closest('.map-controls')) closeAllPanels();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.layer-panel.is-open')) { closeAllPanels({ restoreFocus: true }); return; }
      if (getState('bottomsheet') !== 'hidden' && !e.defaultPrevented) closeSheet();
    });

    onLayoutChange(handleLayoutChange);

    await loadAll();
  } catch (err) {
    console.error('[Bootstrap Error]', err);
    showFatal('Terjadi kesalahan sistem', err, () => location.reload(), 'Muat Ulang Peta');
  } finally {
    // Dilepas apa pun hasilnya: sukses, gagal parsial, maupun error tak terduga.
    setBusy(false);
  }
})();

/* ============================================================
   PEMUATAN DATA (aria-busy selalu dilepas di finally)
   ============================================================ */

async function loadAll() {
  setBusy(true);
  showLoading();
  try {
    const data = await loadPart('destinations');
    setState({ destinations: data.destinations });
    if (getState('viewMode') === 'all') showAllDestinations();
    else if (getNearbyOrigin()) enterNearbyMode({ silent: true });
    else enterNoLocationMode();

    hideLoading();
    renderIcons();

    // Kegagalan sebagian: peta tetap dipakai, tampilkan pesan + tombol coba lagi.
    // GPS and the map do not wait for transit downloads or marker construction.
    if (!getNearbyOrigin() && getState('viewMode') !== 'all') autoLocate();
    loadSupplementary('stops');
    loadSupplementary('krl');

    if (data.destinations.length === 0) {
      showSidebarMessage('Tidak ada data destinasi. Periksa endpoint pada js/map-config.js.');
    } else {
      announce(`Peta siap. ${data.destinations.length} destinasi dimuat.`);
    }

    const deepId = new URLSearchParams(location.search).get('dest');
    if (deepId) {
      const d = data.destinations.find((x) => x.id === deepId);
      if (d) setTimeout(() => handleDestinationSelect(d, { focus: false }), 300);
    }
    return true;
  } catch (err) {
    console.error('[map-app] gagal memuat data peta:', err);
    showFatal('Gagal memuat data peta.', err, loadAll, 'Coba lagi');
    return false;
  } finally {
    setBusy(false);
  }
}

/** Deduplicate optional data requests. Heavy route geometry is loaded on demand. */
function loadSupplementary(part, force = false) {
  if (_partRequests.has(part)) return _partRequests.get(part);
  if (!force && _loadedParts.has(part)) return Promise.resolve(true);
  const pending = loadPart(part).then(res => {
    _failedParts.delete(part);
    applyPart(part, res);
    // Keep successful partial route data cached; the retry button can refresh it.
    _loadedParts.add(part);
    updateDataAlert(res.failedRoutes || []);
    return !_failedParts.has(part);
  }).catch(err => {
    _failedParts.add(part);
    updateDataAlert();
    console.warn(`[map-app] ${part} belum termuat`, err);
    return false;
  }).finally(() => _partRequests.delete(part));
  _partRequests.set(part, pending);
  return pending;
}

/** Muat ulang hanya bagian yang gagal (halte / rute / KRL). */
async function retryFailedParts() {
  const btn = document.getElementById('data-alert-retry');
  btn?.setAttribute('aria-disabled', 'true');
  setBusy(true);
  try {
    for (const part of [..._failedParts]) {
      await loadSupplementary(part, true);
    }
    updateDataAlert([]);
    if (_failedParts.size === 0) announce('Semua data berhasil dimuat.');
  } finally {
    btn?.removeAttribute('aria-disabled');
    setBusy(false);
  }
}

function applyPart(part, res) {
  const current = getState('stops');
  if (part === 'stops') {
    const stops = [...res.bstStops, ...current.filter((s) => s.mode === 'krl')];
    setState({ stops });
    setStops(stops, handleStopSelect);
  } else if (part === 'krl') {
    const stops = [...current.filter((s) => s.mode !== 'krl'), ...res.krlStops];
    setState({ stops });
    setStops(stops, handleStopSelect);
    setKrlLine(krlLatLngs());
  } else if (part === 'routes') {
    setState({ routes: res.routes });
    setRoutes(res.routes);
    if (res.failedRoutes && res.failedRoutes.length) _failedParts.add('routes');
  }
}

/* ---------- indikator memuat / galat pada overlay ---------- */

function showLoading() {
  const overlay = document.getElementById('loading-overlay');
  if (!overlay) return;
  overlay.hidden = false;
  overlay.classList.remove('is-hidden');
  overlay.innerHTML = `
    <div class="spinner" aria-hidden="true"></div>
    <p>Memuat data peta...</p>`;
}

function hideLoading() {
  const overlay = document.getElementById('loading-overlay');
  if (!overlay) return;
  overlay.classList.add('is-hidden');
  setTimeout(() => { if (overlay.classList.contains('is-hidden')) overlay.hidden = true; }, 350);
}

function showFatal(message, err, onRetry, retryLabel) {
  const overlay = document.getElementById('loading-overlay');
  if (!overlay) return;
  overlay.hidden = false;
  overlay.classList.remove('is-hidden');
  overlay.innerHTML = `
    <div class="error-state" role="alert">
      <i data-lucide="alert-triangle" width="32" class="error-state__icon" aria-hidden="true"></i>
      <strong>${escapeHtml(message)}</strong>
      <p class="error-state__detail">${escapeHtml(err && err.message ? err.message : String(err || ''))}</p>
      <button type="button" class="btn btn--primary error-state__retry">${escapeHtml(retryLabel || 'Coba lagi')}</button>
    </div>`;
  renderIcons(overlay);
  const btn = overlay.querySelector('.error-state__retry');
  btn?.addEventListener('click', () => { btn.setAttribute('aria-disabled', 'true'); onRetry(); }, { once: true });
  btn?.focus();
}

/* ---------- banner kegagalan sebagian ---------- */

function setupDataAlert() {
  document.getElementById('data-alert-retry')?.addEventListener('click', (e) => {
    if (e.currentTarget.getAttribute('aria-disabled') === 'true') return;
    retryFailedParts();
  });
  document.getElementById('data-alert-close')?.addEventListener('click', () => {
    const box = document.getElementById('data-alert');
    if (box) box.hidden = true;
  });
}

function updateDataAlert(failedRoutes = []) {
  const box = document.getElementById('data-alert');
  const msg = document.getElementById('data-alert-msg');
  if (!box || !msg) return;
  if (_failedParts.size === 0) { box.hidden = true; return; }

  const names = [..._failedParts].map((p) => PART_LABEL[p] || p).join(', ');
  const extra = _failedParts.has('routes') && failedRoutes && failedRoutes.length
    ? ` (rute ${failedRoutes.join(', ')})` : '';
  msg.textContent = `Sebagian data belum termuat: ${names}${extra}.`;
  box.hidden = false;
}

/* ============================================================
   STATE → TAMPILAN (satu subscriber)
   ============================================================ */

function bindStateToUi() {
  if (_uiBound) return;
  _uiBound = true;

  let prevLayers = { ...getState('layers') };

  subscribe((state, patch) => {
    if ('layers' in patch) {
      syncLayerCheckboxes(state.layers);
      for (const key of Object.keys(state.layers)) {
        if (state.layers[key] !== prevLayers[key]) applyVisibility(key);
      }
      prevLayers = { ...state.layers };
    }

    if ('routeFilter' in patch) {
      syncRouteCheckboxes(state.routeFilter);
      renderRoutes(state.routeFilter);
    }

    if ('activeCategory' in patch) {
      syncChips(state.activeCategory);
      if (state.mapReady && state.destinations.length) applyCategory(state.activeCategory);
    }

    if ('selectedId' in patch) highlightDestination(state.selectedId);
    if ('viewMode' in patch && state.viewMode === 'all') {
      renderRoutes(state.routeFilter);
      if (state.layers['bst-routes']) loadSupplementary('routes');
    }
    if ('viewMode' in patch || 'nearbyCount' in patch || 'locating' in patch || 'locationAttempt' in patch || 'userLocation' in patch || 'nearbyReference' in patch || 'locationError' in patch) syncNearbyButton();
  });

  syncChips(getState('activeCategory'));
  syncLayerCheckboxes(getState('layers'));
  syncNearbyButton();
}

/** Daftar destinasi yang seharusnya tampil menurut kategori aktif. */
function visibleDestinations() {
  return filterByCategory(getState('destinations'), getState('activeCategory'));
}

function applyCategory(cat) {
  if (!getNearbyOrigin() && getState('viewMode') !== 'all') {
    enterNoLocationMode();
    announce('Aktifkan lokasi untuk menampilkan destinasi pada peta.');
    return;
  }
  if (getState('viewMode') === 'nearby') {
    enterNearbyMode({ recenter: false });
    if (!getState('selectedId')) closeSheet();
    return;
  }

  const filtered = filterByCategory(getState('destinations'), cat);
  setState({ viewMode: 'all' });
  setDestinations(filtered, handleDestinationSelect, getState('selectedId'));
  renderIcons();

  if (!filtered.some((d) => d.id === getState('selectedId'))) {
    setState({ selectedId: null });
    closeSheet();
  }

  if (filtered.length) {
    try { getMap().fitBounds(filtered.map((d) => [d.lat, d.lng]), { padding: [40, 40], maxZoom: 15 }); } catch (_) { /* abaikan */ }
  }

  const catLabel = CONFIG.categories[cat]?.label || cat;
  announce(filtered.length
    ? `Menampilkan ${filtered.length} destinasi, kategori ${catLabel}.`
    : `Tidak ada destinasi untuk kategori ${catLabel}.`);
}

/* ============================================================
   PANEL (rute / lapisan / log)
   ============================================================ */

function openerOf(panelEl) {
  const entry = PANELS.find((p) => p.panel === panelEl.id);
  return entry ? document.getElementById(entry.btn) : null;
}

function closeAllPanels({ restoreFocus = false } = {}) {
  let opener = null;
  document.querySelectorAll('.layer-panel.is-open').forEach((p) => {
    opener = openerOf(p);
    p.classList.remove('is-open');
  });
  PANELS.forEach(({ btn }) => document.getElementById(btn)?.setAttribute('aria-expanded', 'false'));
  if (restoreFocus && opener) opener.focus({ preventScroll: true });
}

function setupPanelToggles() {
  for (const { btn: btnId, panel: panelId } of PANELS) {
    const btn = document.getElementById(btnId);
    const panel = document.getElementById(panelId);
    if (!btn || !panel) continue;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = panel.classList.contains('is-open');
      closeAllPanels();
      if (wasOpen) return;

      closeSheet();                      // panel dan sheet detail tidak boleh tampil bersamaan
      panel.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
      if (panelId === 'log-panel') updateLogStatus();
      if (panelId === 'route-panel') loadSupplementary('routes');

      // Pindahkan fokus ke dalam panel (dialog non-modal).
      requestAnimationFrame(() => {
        panel.querySelector('input, button:not(.panel-close)')?.focus({ preventScroll: true });
      });
    });
  }

  document.querySelectorAll('.panel-close').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllPanels({ restoreFocus: true });
    });
  });
}

function setupRoutePanel() {
  const list = document.getElementById('route-list');
  if (!list) return;

  list.replaceChildren();
  ROUTE_CODES.forEach((code) => {
    if (!CONFIG.routeColors[code]) return;
    const lbl = document.createElement('label');
    lbl.className = 'layer-item route-item';
    lbl.innerHTML = `
      <input type="checkbox" value="${escapeHtml(code)}" data-route="${escapeHtml(code)}" checked>
      <span class="route-color-swatch" style="background-color: ${escapeHtml(CONFIG.routeColors[code])}" aria-hidden="true"></span>
      <span>Rute ${escapeHtml(code)}</span>`;
    list.appendChild(lbl);
  });

  const available = () => Array.from(list.querySelectorAll('input[type="checkbox"]')).map((i) => i.value);

  // Toggle beruntun cukup diproses sekali: tunggu jeda singkat, lalu tulis ke state.
  const commit = debounce(() => {
    const all = available();
    const checked = Array.from(list.querySelectorAll('input:checked')).map((i) => i.value);
    const filter = checked.length === all.length ? [] : checked;

    if (getState('viewMode') !== 'all') showAllDestinations();
    setState({ routeFilter: filter });

    logEvent('route_filter', {
      description: `Filter rute: ${checked.join(', ') || 'Tidak ada'}`,
      routes: checked
    });
    announce(filter.length === 0
      ? 'Menampilkan semua rute BST.'
      : `Menampilkan ${filter.length} dari ${all.length} rute BST.`);
  }, 140);

  list.addEventListener('change', (e) => {
    if (e.target.matches('input[type="checkbox"]')) commit();
  });
}

/** Cerminkan state routeFilter ke checkbox ([] = semua tercentang). */
function syncRouteCheckboxes(filter) {
  const list = document.getElementById('route-list');
  if (!list) return;
  const all = filter.length === 0;
  list.querySelectorAll('input[type="checkbox"]').forEach((i) => {
    const want = all || filter.includes(i.value);
    if (i.checked !== want) i.checked = want;
  });
}

/* ============================================================
   PANEL LOG (antrean lokal + sinkron terakhir + status)
   ============================================================ */

function describeSync(s) {
  switch (s.state) {
    case 'local-only': return 'Lokal saja — sinkronisasi server belum dikonfigurasi';
    case 'syncing': return 'Mengirim…';
    case 'offline': return 'Offline — data aman di perangkat, dikirim saat online';
    case 'blocked': return `Sinkronisasi dihentikan: ${s.lastError || 'server menolak pengiriman'}`;
    case 'retrying': {
      const sec = Math.max(1, Math.round((s.nextRetryAt - Date.now()) / 1000));
      return `Gagal${s.lastError ? ` (${s.lastError})` : ''} — mencoba lagi ±${sec} dtk`;
    }
    default: return s.localCount > 0 ? 'Menunggu pengiriman berikutnya' : 'Semua data terkirim';
  }
}

function updateLogStatus() {
  const status = getSyncStatus();
  const countEl = document.getElementById('log-count');
  const syncEl = document.getElementById('log-last-sync');
  const stateEl = document.getElementById('log-state');
  if (countEl) countEl.textContent = String(status.localCount);
  if (syncEl) syncEl.textContent = status.lastSyncAt > 0 ? new Date(status.lastSyncAt).toLocaleTimeString('id-ID') : '—';
  if (stateEl) stateEl.textContent = describeSync(status);
  const syncBtn = document.getElementById('log-sync-now');
  if (syncBtn) syncBtn.disabled = status.state === 'local-only';
}

function setupLogPanel() {
  onSyncStatusChange(() => {
    if (document.getElementById('log-panel')?.classList.contains('is-open')) updateLogStatus();
  });

  const syncBtn = document.getElementById('log-sync-now');
  syncBtn?.addEventListener('click', async () => {
    if (syncBtn.getAttribute('aria-disabled') === 'true') return;
    syncBtn.setAttribute('aria-disabled', 'true');
    syncBtn.setAttribute('aria-busy', 'true');
    try {
      const r = await flushToServer({ force: true });
      updateLogStatus();
      if (r.ok) toast(r.sent ? `Tersinkron: ${r.sent} entri.` : 'Tidak ada entri yang perlu disinkronkan.');
      else toast(`Sinkron gagal: ${syncErrorText(r.error)}`);
    } finally {
      syncBtn.removeAttribute('aria-disabled');
      syncBtn.removeAttribute('aria-busy');
    }
  });
}

function syncErrorText(code) {
  return {
    'local-only': 'sinkronisasi server belum dikonfigurasi.',
    'endpoint-unavailable': 'endpoint log tidak tersedia.',
    offline: 'perangkat sedang offline.',
    unauthorized: 'token ditolak server.',
    'in-progress': 'sinkron sedang berjalan.',
    'other-tab': 'tab lain sedang mengirim.',
    backoff: 'menunggu jeda sebelum mencoba lagi.',
    throttled: 'terlalu sering, coba sebentar lagi.'
  }[code] || code || 'tidak diketahui.';
}

/* ============================================================
   HANDLER DESTINASI / HALTE
   ============================================================ */

function handleDestinationSelect(dest, { focus = true } = {}) {
  closeAllPanels();

  if (getState('viewMode') !== 'all') {
    const loc = getNearbyOrigin();
    const within = loc && getState('viewMode') === 'nearby' && distanceMeters(loc, dest) <= 2000;
    if (!within) showAllDestinations();
  }

  setState({ selectedId: dest.id });     // subscriber memperbarui penanda tanpa membangun ulang lapisan
  flyTo(dest.lat, dest.lng, Math.max(getMap().getZoom(), 16));

  logEvent('destination_view', {
    description: `Membuka destinasi: ${dest.name}`,
    destination: { id: dest.id, name: dest.name, category: dest.category, lat: dest.lat, lng: dest.lng }
  });

  showDetail(dest, { focus });
}

function showDetail(dest, { focus = true } = {}) {
  if (isDesktop()) {
    renderSidebarCard(dest);
    announce(`Detail ditampilkan: ${dest.name}.`);
  } else {
    openSheet(dest, { map: getMap() }, { focus });
    announce(`Detail ditampilkan: ${dest.name}.`);
  }
}

function handleLayoutChange(desktop) {
  closeAllPanels();
  getMap()?.invalidateSize({ pan: false });
  if (desktop) resetSheetForDesktop();

  const id = getState('selectedId');
  const dest = id && getState('destinations').find((d) => d.id === id);
  if (dest) showDetail(dest, { focus: false });
}

/** Nyalakan satu lapisan lewat state resmi; checkbox dan peta menyusul lewat subscriber. */
function ensureLayerOn(key) {
  toggleLayer(key, true);
}

/** Dari hasil pencarian: nyalakan lapisan KRL, terbang ke stasiun, lalu buka popup jadwalnya. */
function showKrlStation(stop) {
  if (getState('viewMode') !== 'all') showAllDestinations();
  ensureLayerOn('krl-stops');
  ensureLayerOn('krl-routes');

  let opened = false;
  const open = () => { if (!opened) { opened = true; openStopPopup(stop.id); } };
  const map = getMap();
  if (map) map.once('moveend', open);
  flyTo(stop.lat, stop.lng, 14);
  setTimeout(open, 900); // jaga-jaga bila peta sudah di lokasi itu (moveend tidak terpicu)

  announce(`Menampilkan jadwal stasiun ${stop.name}.`);
  logEvent('stop_view', {
    description: `Melihat stasiun KRL: ${stop.name}`,
    stop: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng }
  });
}

/** Dari hasil pencarian: terbang ke halte BST lalu buka popup-nya. */
function showBstStop(stop) {
  if (getState('viewMode') !== 'all') showAllDestinations();
  ensureLayerOn('bst-stops');
  let opened = false;
  const open = () => { if (!opened) { opened = true; openStopPopup(stop.id); } };
  const map = getMap();
  if (map) map.once('moveend', open);
  flyTo(stop.lat, stop.lng, 16);
  setTimeout(open, 900);
  logEvent('stop_view', { description: `Melihat halte: ${stop.name}`, stop: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng } });
}

function handleStopSelect(stop) {
  closeAllPanels();
  if (stop.mode === 'krl') {
    // Popup jadwal dibuka oleh marker-nya sendiri; peta tidak perlu digeser.
    logEvent('stop_view', {
      description: `Melihat stasiun KRL: ${stop.name}`,
      stop: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng }
    });
    return;
  }
  // Popup halte dibuka oleh marker-nya; geser peta hanya bila masih terlalu jauh.
  if ((getMap()?.getZoom() ?? 0) < 15) flyTo(stop.lat, stop.lng, 16);
  logEvent('stop_view', {
    description: `Melihat halte: ${stop.name}`,
    stop: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng }
  });
}

/* ============================================================
   HELPERS TAMPILAN
   ============================================================ */

function syncNearbyButton() {
  const btn = document.getElementById('btn-nearby');
  if (!btn) return;
  const on = getState('viewMode') === 'nearby';
  btn.classList.toggle('is-active', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  const all = document.getElementById('btn-all-destinations');
  const allOn = getState('viewMode') === 'all';
  all?.classList.toggle('is-active', allOn);
  all?.setAttribute('aria-pressed', String(allOn));
  const status = document.getElementById('nearby-status');
  const referenceBtn = document.getElementById('btn-nearby-reference');
  if (referenceBtn) referenceBtn.hidden = false;
  if (status) {
    const count = getState('nearbyCount');
    const loc = getState('userLocation');
    status.textContent = getState('locating') ? (getState('locationAttempt') > 1 ? 'Mencoba ulang pencarian lokasi (2/2)…' : 'Mencari lokasi perangkat (1/2)…') : on
      ? (count ? `${count} destinasi dalam radius 2 km` : 'Tidak ada destinasi dalam radius 2 km. Pilih Semua untuk menjelajah Solo.')
      : allOn ? 'Menampilkan semua destinasi sesuai kategori' : (getState('locationError') || 'Aktifkan lokasi untuk mencari destinasi.');
    if (!getState('locating')) {
      if (on && !loc && getState('nearbyReference')) status.textContent += ' Acuan manual, bukan GPS.';
      else if (on && Number.isFinite(loc?.accuracy)) status.textContent += ` Akurasi ±${Math.round(loc.accuracy)} m.${loc.accuracy > 500 ? ' Perkiraan kurang akurat; gunakan titik tengah peta bila perlu.' : ''}`;
      else if (!allOn && getState('locationError')) status.textContent += ' Geser peta untuk memilih acuan, atau coba lagi.';
    }
  }
}

function showSidebarMessage(message) {
  const container = document.getElementById('sidebar-content');
  if (!container) return;
  container.innerHTML = `<div class="hint"><p>${escapeHtml(message)}</p></div>`;
}

function renderSidebarCard(dest) {
  const container = document.getElementById('sidebar-content');
  if (!container) return;
  const catLabel = CONFIG.categories[dest.category]?.label || dest.category;

  container.innerHTML = `
    <div class="card">
      <div class="card__media${dest.image ? '' : ' card__media--empty'}">
        ${dest.image ? `<img src="${escapeHtml(dest.image)}" alt="" loading="lazy" onerror="this.parentElement.classList.add('card__media--empty');this.remove()">` : ''}
      </div>
      <div class="card__body">
        <div class="card__cat">${escapeHtml(catLabel)}</div>
        <h3 class="card__title">${escapeHtml(dest.name)}</h3>
        <p class="card__desc">${escapeHtml(dest.description || 'Tidak ada deskripsi.')}</p>
        <div class="card__meta">
          ${dest.address ? `<span><i data-lucide="map-pin" width="14" aria-hidden="true"></i><span class="sr-only">Alamat: </span>${escapeHtml(dest.address)}</span>` : ''}
          <span><i data-lucide="crosshair" width="14" aria-hidden="true"></i><span class="sr-only">Koordinat: </span>${dest.lat.toFixed(4)}, ${dest.lng.toFixed(4)}</span>
        </div>
        <div class="card__actions">
          <button class="btn btn--primary" data-action="route" type="button"><i data-lucide="navigation" width="16" aria-hidden="true"></i> Rute</button>
          <button class="btn btn--ghost" data-action="share" type="button"><i data-lucide="share-2" width="16" aria-hidden="true"></i> Bagikan</button>
        </div>
      </div>
    </div>
  `;
  renderIcons(container);

  container.querySelector('[data-action="route"]')?.addEventListener('click', () => {
    const routeUrl = `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}`;
    logEvent('route_open', { description: `Membuka rute ke: ${dest.name}`, destination: { id: dest.id, name: dest.name, category: dest.category, lat: dest.lat, lng: dest.lng }, route: 'google-maps', routeUrl });
    window.open(routeUrl, '_blank', 'noopener,noreferrer');
  });

  container.querySelector('[data-action="share"]')?.addEventListener('click', async () => {
    const url = new URL(location.href);
    url.searchParams.set('dest', dest.id);
    logEvent('share', { description: `Membagikan destinasi: ${dest.name}`, destination: { id: dest.id, name: dest.name, category: dest.category }, url: url.toString() });
    if (navigator.share) {
      try { await navigator.share({ title: dest.name, url: url.toString() }); } catch (_) { /* dibatalkan */ }
    } else {
      try { await navigator.clipboard.writeText(url.toString()); toast('Tautan disalin.'); } catch (_) { prompt('Salin tautan:', url.toString()); }
    }
  });
}

/* ============================================================
   TEMA
   ============================================================ */

function initTheme() {
  const saved = safeStorage.get(CONFIG.storage.theme, 'dark');
  applyTheme(saved === 'light' ? 'light' : 'dark');

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    safeStorage.set(CONFIG.storage.theme, next);
    logEvent('theme_change', { theme: next, description: `Tema diubah ke ${next}` });
    announce(next === 'dark' ? 'Tema gelap aktif.' : 'Tema terang aktif.');
  });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  setState({ theme });

  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.setAttribute('aria-label', theme === 'dark' ? 'Ganti ke tema terang' : 'Ganti ke tema gelap');
    setButtonIcon(btn, theme === 'dark' ? 'moon' : 'sun', 18);
  }
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#241916' : '#f2eadb');
}

function label(key) {
  return { destinations: 'Destinasi', 'bst-stops': 'Halte BST', 'krl-stops': 'Stasiun KRL', 'bst-routes': 'Rute BST', 'krl-routes': 'Jalur KRL' }[key] || key;
}
