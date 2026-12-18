/**
 * Exercises the actual assets/js/planner.js in a deterministic browser mock.
 * Run: node --test test/test-route-share-live.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const plannerSource = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'planner.js'), 'utf8');

function fixture() {
  const calls = { fetch: [], opens: [], shares: [], clipboard: [], toast: [], routeLayers: [], removed: [], bounds: [], focused: [], scrolls: [] };
  const nodes = new Map();
  const wrap = { classList: makeClassList() };
  function makeClassList() {
    const names = new Set();
    return {
      add: (c) => names.add(c),
      remove: (c) => names.delete(c),
      contains: (c) => names.has(c),
      toggle: (c, force) => {
        if (force === true) names.add(c);
        else if (force === false) names.delete(c);
        else if (names.has(c)) names.delete(c);
        else names.add(c);
      }
    };
  }
  function element(id = '') {
    const listeners = {};
    const node = {
      id, value: '', innerHTML: '', textContent: '', className: '', classList: makeClassList(),
      dataset: {}, style: {}, attributes: {}, children: [], disabled: false, readOnly: false,
      addEventListener(name, callback) { (listeners[name] ||= []).push(callback); },
      dispatchEvent(event) { for (const fn of (listeners[event.type] || [])) fn.call(this, event); },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] || null; },
      removeAttribute(name) { delete this.attributes[name]; },
      appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
      append(...children) { children.forEach((child) => this.appendChild(child)); },
      removeChild(child) { this.children = this.children.filter((c) => c !== child); },
      remove() { if (this.parentNode) this.parentNode.removeChild(this); },
      focus() { calls.focused.push(this.id || this.className); },
      select() { this.selected = true; },
      click() { if (this.onclick) return this.onclick(); this.dispatchEvent({ type: 'click', target: this }); },
      closest(selector) { return selector === '.field-wrap' ? wrap : null; },
      scrollIntoView() { calls.scrolls.push(this.id); }
    };
    return node;
  }
  const ids = ['originLat', 'originLng', 'routeDestination', 'routeMode', 'plannerStatus',
    'plannerResult', 'findRoute', 'useLocation', 'pickOnMap', 'rencana', 'peta'];
  for (const id of ids) nodes.set(id, element(id));
  nodes.get('routeMode').value = 'public';
  nodes.get('plannerResult').innerHTML = '<p>Empty planner</p>';
  const body = element('body');
  const docListeners = {};
  const doc = {
    body, activeElement: nodes.get('findRoute'),
    getElementById: (id) => nodes.get(id) || body.children.find((c) => c.id === id) || null,
    createElement: (tag) => element(tag),
    querySelectorAll: () => [],
    addEventListener: (name, fn) => { (docListeners[name] ||= []).push(fn); },
    dispatchEvent: (event) => { for (const fn of docListeners[event.type] || []) fn(event); }
  };
  const dest = { id: 7, name: 'Museum Batik', category: 'Museum', options: [['bst', 'Bus', 3700], ['krl', 'Rail', 8000], ['ojol', 'Motor', 10000]], coords: [-7.574, 110.83] };
  const map = {
    removeLayer: (layer) => calls.removed.push(layer),
    closePopup: () => {},
    setView: () => {},
    fitBounds: (bounds, opts) => calls.bounds.push({ bounds, opts })
  };
  const L = {
    marker: (coords) => ({ addTo() { return this; }, bindPopup() { return this; }, openPopup() { return this; }, setLatLng() { return this; } }),
    geoJSON: (geom, opts) => {
      const layer = {
        geom, opts, addTo() { return this; },
        getBounds() { return { valid: true }; }
      };
      calls.routeLayers.push(layer);
      return layer;
    },
    latLngBounds: () => ({ extend() {} })
  };
  const ctx = vm.createContext({
    console, Promise,
    document: doc,
    navigator: { clipboard: { writeText: async (text) => calls.clipboard.push(text) } },
    location: { origin: 'http://localhost:8000', pathname: '/index.php' },
    window: {
      L, isSecureContext: true,
      open: (url, target, features) => {
        const call = { initialUrl: url, url, target, features };
        const popup = { opener: {}, location: { replace(next) { call.url = next; call.opener = popup.opener; } }, close() {} };
        calls.opens.push(call);
        return popup;
      }
    },
    L, Event: class Event { constructor(type) { this.type = type; } },
    CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
    setTimeout: (fn, ms) => { if (ms < 500) fn(); return 1; },
    setInterval: () => 1,
    selectingMapOrigin: false,
    routeLayer: null,
    currentRouteData: null,
    routeCalculating: false,
    originMarker: null,
    map,
    MAP_DEFAULT: { center: [-7.57, 110.83] },
    mapDefaultZoom: () => 13,
    HalteStops: { list: [], clearTrip: () => {}, tripHtml: () => '' },
    DEST: [dest],
    ENTRY_FEES: { 7: { free: false, fee: 10000, note: 'Harga indikatif' } },
    formatRp: (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID'),
    escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    getPlaceInfo: () => ({ address: 'Jl. Utama', area: 'Surakarta' }),
    mode: (id) => ({ label: id.toUpperCase() }),
    parseFare: (n) => ({ min: Number(n), max: Number(n) }),
    createIconsSafe: () => {},
    initDestinationSearch: () => {},
    TransitSchedule: { fmt: (s) => String(s), unwatch() {} },
    fetch: async (url) => {
      calls.fetch.push(url);
      return { ok: true, json: async () => ({
        routes: [{ distance: 5000, duration: 900,
          geometry: { type: 'LineString', coordinates: [[110.826, -7.573], [110.83, -7.574]] } }]
      }) };
    }
  });
  vm.runInContext(plannerSource + '\nthis.api = {showToast,buildShareText,shareRoute,copyShareFallback,isValidCoordinates,setDestinationForRoute,onRouteButtonClick,resetMap,initRoutePlanner};', ctx);
  function setOrigin(lat = '-7.573', lng = '110.826') {
    nodes.get('originLat').value = lat; nodes.get('originLng').value = lng;
  }
  return { ctx, dest, calls, nodes, body, wrap, map, setOrigin, api: ctx.api };
}


module.exports = { fixture };
