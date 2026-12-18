/**
 * Real-source behavioral tests: loads the application modules into an isolated
 * VM with mocked browser, Leaflet and data services. Unlike the infrastructure
 * tests, every assertion exercises the source code in js/map-location.js and
 * js/map-nearby.js.
 *
 * Run: node --test test/test-auto-locate-live.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function source(filename) {
  return fs.readFileSync(path.join(__dirname, '..', 'js', filename), 'utf8')
    .replace(/^import .*?;[^\S\r\n]*$/gm, '')
    .replace(/^export /gm, '');
}

function environment() {
  const calls = { requests: [], watches: [], cleared: [], markers: [], circles: [], toasts: [], announcements: [], logs: [], visible: [], fly: [], visibility: [] };
  const state = {
    destinations: [
      { id: 'far', lat: -7.7, lng: 110.9, name: 'Jauh' },
      { id: 'near-2', lat: -7.5740, lng: 110.8260, name: 'Dekat kedua' },
      { id: 'near-1', lat: -7.5731, lng: 110.8260, name: 'Dekat pertama' }
    ],
    userLocation: null, activeCategory: 'all', selectedId: null,
    layers: { destinations: true }, viewMode: 'idle'
  };
  const button = {
    attrs: {}, classes: new Set(),
    classList: { add(v) { button.classes.add(v); }, remove(v) { button.classes.delete(v); }, contains(v) { return button.classes.has(v); } },
    setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(event, callback) { this[event] = callback; }
  };
  const groups = Object.fromEntries(['bst-stops','krl-stops','bst-routes','krl-routes'].map(k=>[k,{key:k}]));
  const map = {
    removed: [],
    layers: new Set(Object.values(groups)),
    removeLayer(layer) { this.removed.push(layer); this.layers.delete(layer); },
    hasLayer(layer) { return this.layers.has(layer); }
  };
  function drawable(kind, coordinates, options) {
    const item = {
      kind, coordinates, options,
      addTo() { map.layers.add(this); return this; },
      setLatLng(next) { this.coordinates = next; return this; },
      setRadius(next) { this.options.radius = next; return this; }
    };
    calls[kind === 'marker' ? 'markers' : 'circles'].push(item);
    return item;
  }
  const geo = {
    getCurrentPosition(success, error, options) { calls.requests.push({ success, error, options }); },
    watchPosition(success, error, options) { calls.watches.push({ success, error, options }); return calls.watches.length; },
    clearWatch(id) { calls.cleared.push(id); }
  };
  const ctx = vm.createContext({
    console, Promise, setTimeout, clearTimeout,
    navigator: { geolocation: geo },
    document: { getElementById: (id) => id === 'btn-locate' ? button : null },
    window: { lucide: null },
    L: {
      marker: (coords, opts) => drawable('marker', coords, opts),
      circle: (coords, opts) => drawable('circle', coords, opts)
    },
    userIcon: () => ({}),
    getMap: () => map,
    focusNearby: (loc, radius) => calls.fly.push({ lat: loc.lat, lng: loc.lng, radius }),
    getState: (key) => key === undefined ? state : state[key],
    setState: (patch) => Object.assign(state, patch),
    toast: (message) => calls.toasts.push(message),
    announce: (message) => calls.announcements.push(message),
    logEvent: (type, data) => calls.logs.push({ type, data }),
    validateCoords: (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) &&
      Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0),
    distanceMeters: (a, b) => {
      const toRad = Math.PI / 180;
      const dLat = (b.lat - a.lat) * toRad;
      const dLng = (b.lng - a.lng) * toRad;
      const sin = Math.sin(dLat / 2) ** 2 +
        Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
      return 12742000 * Math.asin(Math.sqrt(sin));
    },
    filterByCategory: (destinations, category) => destinations.filter((d) => category === 'all' || d.category === category),
    setDestinations: (destinations, handler, selected, opts) => { calls.visible = destinations; calls.visibility.push(opts); },
    GROUPS: groups,
    applyVisibility: (key) => { map.layers.add(groups[key]); }
  });
  vm.runInContext(source('map-nearby.js'), ctx, { filename: path.join(__dirname, '../js/map-nearby.js') });
  vm.runInContext(source('map-location.js') + '\nthis.api = {initLocation, locateUser, autoLocate, selectNearbyReference, _performGeolocation, _startWatching, exitNearbyMode, enterNearbyMode, showAllDestinations};', ctx, { filename: path.join(__dirname, '../js/map-location.js') });
  function position(lat = -7.573, lng = 110.826, accuracy = 35) {
    return { coords: { latitude: lat, longitude: lng, accuracy } };
  }
  return { ctx, api: ctx.api, calls, geo, state, map, button, position, groups };
}


module.exports = { environment };
