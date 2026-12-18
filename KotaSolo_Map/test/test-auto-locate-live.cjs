const test = require('node:test');
const assert = require('node:assert/strict');
const { environment } = require('./auto-locate-fixture.cjs');

test('autoLocate requests exactly configured browser geolocation', async () => {
  const e = environment();
  const result = e.api.autoLocate();
  assert.equal(e.calls.requests.length, 1);
  assert.deepEqual({ ...e.calls.requests[0].options }, {
    enableHighAccuracy: false, timeout: 8000, maximumAge: 60000
  });
  assert.equal(e.button.getAttribute('aria-busy'), undefined);
  e.calls.requests[0].success(e.position());
  assert.equal(await result, true);
  assert.equal(e.state.viewMode, 'nearby');
  assert.deepEqual(Array.from(e.calls.visible, (d) => d.id), ['near-1', 'near-2']);
  assert.equal(e.calls.watches.length, 1);
  assert.equal(e.calls.markers[0].options.zIndexOffset, 2000);
  assert.deepEqual(e.calls.fly[0], { lat: -7.573, lng: 110.826, radius: 2000 });
  assert.ok(e.calls.logs.some((l) => l.type === 'user_location' && l.data.accuracy === 35));
  assert.ok(e.calls.logs.some((l) => l.type === 'nearby_mode' && l.data.radiusMeters === 2000));
  assert.ok(e.calls.announcements.some((s) => s.includes('Lokasi ditemukan')));
});

test('manual locate button delegates to shared geolocation and clears busy state', async () => {
  const e = environment();
  e.api.initLocation();
  assert.equal(typeof e.button.click, 'function');
  e.button.click();
  assert.equal(e.button.getAttribute('aria-busy'), 'true');
  assert.ok(e.button.classes.has('is-active'));
  e.calls.requests[0].success(e.position());
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(e.button.getAttribute('aria-busy'), undefined);
  assert.ok(!e.button.classes.has('is-active'));
});

test('permission denied clears destinations, logs error, and permits manual permission recovery', async () => {
  const e = environment();
  const pending = e.api.autoLocate();
  e.calls.requests[0].error({ code: 1 });
  assert.equal(await pending, false);
  assert.equal(e.calls.visible.length, 0);
  assert.equal(e.state.userLocation, null);
  assert.ok(e.calls.toasts.includes('Izin lokasi ditolak.'));
  assert.ok(e.calls.logs.some((l) => l.type === 'location_error' && l.data.code === 1));
  await e.api.autoLocate();
  assert.equal(e.calls.requests.length, 1);
  const retry = e.api.locateUser(e.button);
  assert.equal(e.calls.requests.length, 2);
  e.calls.requests[1].success(e.position());
  assert.equal(await retry, true);
  assert.equal(e.state.viewMode, 'nearby');
  assert.equal(e.calls.requests.length, 2);
});

for (const [code, message] of [[2, 'Lokasi tidak tersedia.'], [3, 'Waktu permintaan lokasi habis.']]) {
  test('geolocation error code ' + code + ' leaves a blank map and allows manual retry', async () => {
    const e = environment();
    const pending = e.api.autoLocate();
    e.calls.requests[0].error({ code });
    assert.equal(e.state.locationAttempt,2);
    e.calls.requests[1].error({ code });
    assert.equal(await pending, false);
    assert.equal(e.calls.visible.length, 0);
    assert.ok(e.calls.toasts.includes(message));
    const retry = e.api.locateUser(e.button);
    assert.equal(e.calls.requests.length, 3);
    e.calls.requests[2].success(e.position());
    assert.equal(await retry, true);
  });
}

test('unsupported geolocation never triggers a request or shows a loading marker', async () => {
  const e = environment();
  delete e.ctx.navigator.geolocation;
  assert.equal(await e.api.autoLocate(), false);
  assert.equal(e.calls.visible.length, 0);
  assert.ok(e.calls.toasts.includes('Perangkat tidak mendukung geolokasi.'));
  assert.ok(e.calls.logs.some((l) => l.type === 'compatibility_error'));
});

test('watchPosition updates marker, accuracy and nearby filtering without repeat announcements', async () => {
  const e = environment();
  const pending = e.api.autoLocate();
  e.calls.requests[0].success(e.position());
  await pending;
  const before = e.calls.logs.filter((l) => l.type === 'nearby_mode').length;
  e.calls.watches[0].success(e.position(-7.574, 110.826, 500));
  assert.equal(e.state.userLocation.lat, -7.574);
  assert.equal(e.calls.markers[0].coordinates[0], -7.574);
  assert.equal(e.calls.circles[0].options.radius, 500);
  assert.ok(e.calls.logs.some((l) => l.type === 'user_position'));
  assert.equal(e.calls.logs.filter((l) => l.type === 'nearby_mode').length, before);
});

test('watchPosition does not force nearby mode after visitor explicitly exits it', async () => {
  const e = environment();
  const pending = e.api.autoLocate();
  e.calls.requests[0].success(e.position());
  await pending;
  e.state.viewMode = 'all';
  e.calls.watches[0].success(e.position(-7.574, 110.826));
  assert.equal(e.state.viewMode, 'all');
});

test('concurrent manual and automatic calls do not duplicate browser permissions', async () => {
  const e = environment();
  const auto = e.api.autoLocate();
  const manual = e.api.locateUser(e.button);
  assert.equal(e.calls.requests.length, 1);
  e.calls.requests[0].success(e.position());
  await Promise.all([auto, manual]);
  assert.equal(e.button.getAttribute('aria-busy'), undefined);
});

test('invalid geolocation coordinates do not create destination markers', async () => {
  const e = environment();
  const pending = e.api.autoLocate();
  e.calls.requests[0].success(e.position(999, 999));
  assert.equal(await pending, false);
  assert.equal(e.calls.visible.length, 0);
  assert.equal(e.state.userLocation, null);
});

test('failed manual refresh clears stale markers and active watch', async () => {
  const e = environment();
  let p = e.api.autoLocate();
  e.calls.requests[0].success(e.position());
  await p;
  p = e.api.locateUser(e.button);
  e.calls.requests[1].error({ code: 3 });
  e.calls.requests[2].error({ code: 3 });
  await p;
  assert.equal(e.calls.visible.length, 0);
  assert.ok(e.map.removed.includes(e.calls.markers[0]));
  assert.ok(e.calls.cleared.includes(1));
});
