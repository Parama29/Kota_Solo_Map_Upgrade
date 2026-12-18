/**
 * Solo Explorer — Filter kategori + toggle lapisan
 *
 * Hanya mengubah state terpusat. Penerapan ke peta, checkbox, dan chip dilakukan oleh
 * subscriber tunggal di map-app.js, sehingga tidak ada listener ganda.
 * Memakai event delegation: satu listener untuk semua chip, satu untuk semua checkbox.
 */

import { getState, setState, toggleLayer } from './map-state.js?v=20261216-1';

let _initialized = false;

export function initFilters({ onFilterChange, onLayerChange }) {
  if (_initialized) return;
  _initialized = true;

  // Chip kategori (delegation pada elemen grup)
  const chipGroup = document.getElementById('category-filter');
  chipGroup?.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip[data-category]');
    if (!btn || !chipGroup.contains(btn)) return;
    const cat = btn.dataset.category;
    if (cat === getState('activeCategory')) return; // klik ulang kategori yang sama: abaikan
    setState({ activeCategory: cat });
    if (onFilterChange) onFilterChange(cat);
  });

  // Checkbox lapisan (delegation pada panel)
  const layerPanel = document.getElementById('layer-panel');
  layerPanel?.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-layer]');
    if (!input) return;
    const key = input.dataset.layer;
    const visible = toggleLayer(key, input.checked);
    if (onLayerChange) onLayerChange(key, visible);
  });
}

/** Tampilkan state ke chip (aria-pressed + kelas) — dipanggil dari subscriber. */
export function syncChips(activeCategory) {
  document.querySelectorAll('#category-filter .chip[data-category]').forEach((btn) => {
    const on = btn.dataset.category === activeCategory;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

/** Tampilkan state ke checkbox lapisan — dipanggil dari subscriber. */
export function syncLayerCheckboxes(layers) {
  document.querySelectorAll('#layer-panel input[data-layer]').forEach((input) => {
    const want = layers[input.dataset.layer] === true;
    if (input.checked !== want) input.checked = want;
  });
}

/** Filter destination data by category key ('all' returns everything). */
export function filterByCategory(destinations, category) {
  if (!category || category === 'all') return destinations;
  return destinations.filter((d) => d.category === category);
}
