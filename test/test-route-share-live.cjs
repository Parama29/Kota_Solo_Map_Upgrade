const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./route-share-fixture.cjs');

test('route button selects destination before reporting missing origin', () => {
  const e = fixture();
  e.api.onRouteButtonClick(e.dest);
  assert.equal(e.nodes.get('routeDestination').value, '7');
  assert.equal(e.calls.fetch.length, 0);
  assert.ok(e.body.children.some((n) => n.className === 'toast'));
  assert.ok(e.wrap.classList.contains('field-wrap--active'));
});

for (const [lat, lng] of [['', '110.826'], ['-7.573', ''], ['999', '110.826'], ['oops', '110.826']]) {
  test('route button refuses incomplete or invalid origin: ' + String(lat) + ',' + String(lng), () => {
    const e = fixture();
    e.setOrigin(lat, lng);
    e.api.onRouteButtonClick(e.dest);
    assert.equal(e.calls.fetch.length, 0);
  });
}

test('route button calculates when origin is ready, keeping form values', async () => {
  const e = fixture();
  e.setOrigin();
  e.api.initRoutePlanner();
  e.api.onRouteButtonClick(e.dest);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(e.calls.fetch.length, 1);
  assert.equal(e.nodes.get('originLat').value, '-7.573');
  assert.equal(e.nodes.get('routeDestination').value, '7');
  assert.ok(e.calls.scrolls.length);
  assert.equal(e.calls.routeLayers[0].opts.style.color, '#7c3aed');
  assert.equal(e.calls.routeLayers[0].opts.style.weight, 5);
  assert.equal(e.calls.bounds[0].opts.padding[0], 30);
});

test('successful route keeps usable share data with fares, entry fee, duration and total', async () => {
  const e = fixture();
  e.setOrigin();
  e.nodes.get('routeDestination').value = '7';
  e.api.initRoutePlanner();
  await e.nodes.get('findRoute').click();
  assert.equal(e.ctx.currentRouteData.destinationId, 7);
  assert.equal(e.ctx.currentRouteData.totalMin, 13700);
  assert.equal(e.ctx.currentRouteData.totalMax, 18000);
  const html = e.nodes.get('plannerResult').innerHTML;
  assert.ok(html.includes('role="list"'));
  assert.ok(html.includes('Bagikan rute'));
  assert.ok(html.includes('Paling hemat'));
  assert.ok(html.includes('Harga indikatif'));
  assert.ok(e.calls.focused.includes('plannerResult'));
});

test('resetMap clears route state, marker, layers and form values', async () => {
  const e = fixture();
  e.setOrigin();
  e.nodes.get('routeDestination').value = '7';
  e.api.initRoutePlanner();
  await e.nodes.get('findRoute').click();
  e.api.resetMap();
  assert.equal(e.ctx.currentRouteData, null);
  assert.equal(e.nodes.get('originLat').value, '');
  assert.equal(e.nodes.get('routeDestination').value, '');
  assert.ok(e.calls.removed.length);
});

test('OSRM network failure removes stale results and reports standard error', async () => {
  const e = fixture();
  e.setOrigin();
  e.nodes.get('routeDestination').value = '7';
  e.ctx.fetch = async () => { throw new Error('Offline'); };
  e.api.initRoutePlanner();
  await e.nodes.get('findRoute').click();
  assert.equal(e.ctx.currentRouteData, null);
  assert.equal(e.ctx.routeLayer, null);
  assert.ok(e.nodes.get('plannerStatus').textContent.includes('Periksa koneksi'));
  assert.ok(e.nodes.get('plannerResult').innerHTML.includes('Empty planner'));
});

test('OSRM with empty route list is rejected without partial result', async () => {
  const e = fixture();
  e.setOrigin();
  e.nodes.get('routeDestination').value = '7';
  e.ctx.fetch = async () => ({ ok: true, json: async () => ({ routes: [] }) });
  e.api.initRoutePlanner();
  await e.nodes.get('findRoute').click();
  assert.equal(e.ctx.currentRouteData, null);
  assert.ok(e.nodes.get('plannerStatus').textContent.includes('Rute belum tersedia'));
});

test('route requests are single-flight while OSRM is still pending', async () => {
  const e = fixture();
  e.setOrigin();
  e.nodes.get('routeDestination').value = '7';
  let finish;
  e.ctx.fetch = async (url) => {
    e.calls.fetch.push(url);
    return new Promise((resolve) => { finish = resolve; });
  };
  e.api.initRoutePlanner();
  const first = e.nodes.get('findRoute').click();
  assert.equal(e.ctx.routeCalculating, true);
  assert.equal(e.nodes.get('findRoute').disabled, true);
  await e.nodes.get('findRoute').click();
  assert.equal(e.calls.fetch.length, 1);
  finish({ ok: true, json: async () => ({ routes: [{ distance: 5000, duration: 900, geometry: {} }] }) });
  await first;
  assert.equal(e.ctx.routeCalculating, false);
  assert.equal(e.nodes.get('findRoute').disabled, false);
});

test('share uses Web Share API when supported, including last route', async () => {
  const e = fixture();
  e.ctx.currentRouteData = { destinationId: 7, duration: 900, modes: [{ label: 'BST', fareStr: 'Rp 3.700' }], totalMin: 13700, totalMax: 13700 };
  e.ctx.navigator.share = async (payload) => e.calls.shares.push(payload);
  assert.equal(await e.api.shareRoute(e.dest), true);
  assert.equal(e.calls.shares.length, 1);
  assert.ok(e.calls.shares[0].text.includes('Durasi'));
  assert.ok(e.calls.shares[0].text.includes('Total estimasi'));
  assert.equal(e.calls.opens.length, 0);
});

test('native share rejection falls back to encoded WhatsApp', async () => {
  const e = fixture();
  e.ctx.navigator.share = async () => { throw new Error('not supported'); };
  assert.equal(await e.api.shareRoute(e.dest), true);
  assert.equal(e.calls.opens.length, 1);
  assert.equal(e.calls.opens[0].target, '_blank');
  assert.equal(e.calls.opens[0].initialUrl, 'about:blank');
  assert.equal(e.calls.opens[0].opener, null);
  assert.ok(e.calls.opens[0].url.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(e.calls.opens[0].url.split('?text=')[1]).includes('Museum Batik'));
});

test('user canceling Web Share API does not unexpectedly open WhatsApp', async () => {
  const e = fixture();
  e.ctx.navigator.share = async () => { const err = new Error('cancel'); err.name = 'AbortError'; throw err; };
  assert.equal(await e.api.shareRoute(e.dest), false);
  assert.equal(e.calls.opens.length, 0);
});

test('blocked WhatsApp window falls back to clipboard and success toast', async () => {
  const e = fixture();
  e.ctx.window.open = () => null;
  assert.equal(await e.api.shareRoute(e.dest), true);
  assert.equal(e.calls.clipboard.length, 1);
  assert.ok(e.body.children.some((n) => n.className === 'toast'));
});

test('clipboard failure opens keyboard-accessible manual copy panel', async () => {
  const e = fixture();
  e.ctx.window.open = () => null;
  e.ctx.navigator.clipboard.writeText = async () => { throw new Error('clipboard permission denied'); };
  assert.equal(await e.api.shareRoute(e.dest), false);
  const panel = e.body.children.find((n) => n.id === 'share-manual-copy');
  assert.ok(panel);
  assert.equal(panel.getAttribute('role'), 'dialog');
  assert.ok(panel.children[1].value.includes('Museum Batik'));
  assert.ok(panel.children[1].selected);
});

test('share ignores stale route data from a different destination', async () => {
  const e = fixture();
  e.ctx.currentRouteData = { destinationId: 99, duration: 999999, totalMin: 999999 };
  await e.api.shareRoute(e.dest);
  assert.ok(!decodeURIComponent(e.calls.opens[0].url).includes('999.999'));
});
