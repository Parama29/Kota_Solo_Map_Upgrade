const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./route-share-fixture.cjs');

const cases = [
  ['invalid destination', null, null, ''],
  ['missing name', {id: 7}, null, ''],
  ['destination only', {id: 7, name: 'Museum Batik'}, null, 'Museum Batik'],
  ['paid entrance', {id: 7, name: 'Museum Batik'}, null, 'Rp 10.000'],
  ['unknown entrance', {id: 99, name: 'Museum'}, null, 'Informasi belum tersedia'],
  ['duration', {id: 7, name: 'Museum'}, {duration: 900}, '15 menit'],
  ['mode fares', {id: 7, name: 'Museum'}, {modes: [{label:'BST',fareStr:'Rp 3.700'}]}, 'BST: Rp 3.700'],
  ['range total', {id: 7, name: 'Museum'}, {totalMin:13700,totalMax:18000}, 'Rp 13.700 - Rp 18.000']
];
for (const [name, dest, route, expected] of cases) test('buildShareText: '+name, () => {
  const text = fixture().api.buildShareText(dest, route);
  if (!expected) assert.equal(text, ''); else assert.ok(text.includes(expected), text);
});

for (const [name, lat, lng, valid] of [
  ['normal', -7.57, 110.83, true], ['boundary', -90, 180, true], ['zero',0,0,true],
  ['nonfinite',Infinity,0,false], ['out of bounds',91,-181,false], ['string','-7.57',110.83,false]
]) test('isValidCoordinates: '+name, () => assert.equal(fixture().api.isValidCoordinates(lat,lng),valid));

test('coordinate property: 1000 deterministic pairs match finite bounds', () => {
  const { api } = fixture();
  let seed=193;
  function next(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;}
  for(let i=0;i<1000;i++){
    const lat=next()*240-120,lng=next()*480-240;
    assert.equal(api.isValidCoordinates(lat,lng),Math.abs(lat)<=90&&Math.abs(lng)<=180);
  }
});

test('toast text and semantics', () => {
  const e=fixture(); const toast=e.api.showToast('<b>Safe</b>',{duration:0});
  assert.equal(toast.getAttribute('role'),'alert'); assert.equal(toast.getAttribute('aria-live'),'polite');
  assert.equal(toast.children[0].textContent,'<b>Safe</b>');
  assert.equal(e.calls.focused.length,0);
});
test('toast dismiss button is labeled and removes toast',()=>{
  const e=fixture(); const toast=e.api.showToast('Test',{duration:0});
  assert.equal(toast.children[1].getAttribute('aria-label'),'Tutup notifikasi');
  toast.children[1].click(); assert.ok(!e.body.children.includes(toast));
});
test('toast action callback runs once and dismisses',()=>{
  const e=fixture(); let n=0; const toast=e.api.showToast('Test',{duration:0,action:'Copy',onAction:()=>n++});
  toast.children[2].click(); assert.equal(n,1); assert.ok(!e.body.children.includes(toast));
});
test('toast has atomic announcement',()=>{
  const toast=fixture().api.showToast('Test',{duration:0}); assert.equal(toast.getAttribute('aria-atomic'),'true');
});

for(const name of ['valid selection','invalid null','missing id','missing field','preserved origin','active wrapper']) test('setDestinationForRoute: '+name,()=>{
  const e=fixture(); e.setOrigin();
  if(name==='invalid null') return assert.equal(e.api.setDestinationForRoute(null),false);
  if(name==='missing id') return assert.equal(e.api.setDestinationForRoute({name:'Museum'}),false);
  if(name==='missing field'){e.nodes.delete('routeDestination');return assert.equal(e.api.setDestinationForRoute(e.dest),false);}
  assert.equal(e.api.setDestinationForRoute(e.dest),true);
  if(name==='valid selection'){assert.equal(e.nodes.get('routeDestination').value,'7');assert.equal(e.nodes.get('routeMode').value,'public');}
  if(name==='preserved origin')assert.equal(e.nodes.get('originLat').value,'-7.573');
  if(name==='active wrapper')assert.ok(e.wrap.classList.contains('field-wrap--active'));
});

test('onRouteButtonClick handles null without throwing',()=>assert.doesNotThrow(()=>fixture().api.onRouteButtonClick(null)));
test('onRouteButtonClick delegates to legacy handler if form absent',()=>{
  const e=fixture();let got;e.ctx.routeToPlace=d=>{got=d;};e.nodes.delete('routeDestination');e.api.onRouteButtonClick(e.dest);assert.equal(got,e.dest);
});
test('onRouteButtonClick handles both missing origin fields',()=>{
  const e=fixture();e.nodes.delete('originLat');e.nodes.delete('originLng');e.api.onRouteButtonClick(e.dest);assert.equal(e.calls.fetch.length,0);
});
test('onRouteButtonClick scrolls map with valid origin',()=>{
  const e=fixture();e.setOrigin();e.api.onRouteButtonClick(e.dest);assert.ok(e.calls.scrolls.includes('peta'));
});
test('onRouteButtonClick does not overwrite coordinates',()=>{
  const e=fixture();e.setOrigin();e.api.onRouteButtonClick(e.dest);assert.equal(e.nodes.get('originLng').value,'110.826');
});
