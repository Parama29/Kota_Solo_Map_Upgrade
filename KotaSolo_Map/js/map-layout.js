/**
 * Solo Explorer — Layout responsif tanpa komponen ganda
 *
 * Kotak pencarian, chip kategori, dan tombol tema hanya ADA SATU di DOM. Modul ini memindahkan
 * node yang sama antara sidebar (desktop ≥768px) dan top bar peta (mobile), sehingga:
 *   - tidak ada ID / landmark / listener ganda,
 *   - sidebar yang berada di luar layar pada mobile dijadikan `inert` (tak bisa difokus).
 */

const DESKTOP_QUERY = '(min-width: 768px)';

const MOVES = [
  { id: 'search-box',      desktop: 'search-slot-desktop', mobile: 'search-slot-mobile' },
  { id: 'category-filter', desktop: 'chips-slot-desktop',  mobile: 'chips-slot-mobile' },
  { id: 'theme-toggle',    desktop: 'theme-slot-desktop',  mobile: 'theme-slot-mobile' }
];

let _mq = null;
const _listeners = new Set();

export function isDesktop() {
  return (_mq || window.matchMedia(DESKTOP_QUERY)).matches;
}

/** Daftarkan callback saat layout berpindah mobile <-> desktop. */
export function onLayoutChange(fn) {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

function place(desktop) {
  for (const m of MOVES) {
    const node = document.getElementById(m.id);
    const host = document.getElementById(desktop ? m.desktop : m.mobile);
    if (node && host && node.parentElement !== host) host.appendChild(node);
  }

  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    // Mobile: sidebar berada di luar layar → tidak boleh bisa difokus / dibaca pembaca layar.
    sidebar.inert = !desktop;
    if (desktop) sidebar.removeAttribute('aria-hidden');
    else sidebar.setAttribute('aria-hidden', 'true');
  }

  const topBar = document.getElementById('mobile-top-bar');
  const chipsBar = document.getElementById('chips-slot-mobile');
  for (const el of [topBar, chipsBar]) {
    if (!el) continue;
    el.inert = desktop;
    if (desktop) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute('aria-hidden');
  }
}

export function initResponsiveLayout() {
  if (_mq) return;
  _mq = window.matchMedia(DESKTOP_QUERY);
  place(_mq.matches);

  _mq.addEventListener('change', (e) => {
    place(e.matches);
    for (const fn of _listeners) { try { fn(e.matches); } catch (err) { console.error(err); } }
  });
}
