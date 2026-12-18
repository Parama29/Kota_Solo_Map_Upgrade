const test = require('node:test');
const assert = require('node:assert/strict');
const { environment } = require('./auto-locate-fixture.cjs');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

for (const accuracy of [10,50,150,300,0]) test('success: accuracy '+accuracy, async () => {
  const e=environment(); const pending=e.api._performGeolocation({isAutomatic:true});
  assert.equal(e.button.getAttribute('aria-busy'),undefined);
  e.calls.requests[0].success(e.position(-7.573,110.826,accuracy));
  assert.equal(await pending,true);
  assert.deepEqual({...e.state.userLocation},{lat:-7.573,lng:110.826,accuracy});
  assert.equal(e.calls.markers[0].options.zIndexOffset,2000);
  assert.deepEqual(Array.from(e.calls.markers[0].coordinates),[-7.573,110.826]);
  assert.equal(e.calls.circles[0].options.radius,accuracy);
  assert.equal(e.calls.toasts.filter(x=>x==='Lokasi ditemukan.').length,1);
  assert.equal(e.calls.announcements.filter(x=>x==='Lokasi ditemukan.').length,1);
  assert.equal(e.calls.logs.find(x=>x.type==='user_location').data.accuracy,accuracy);
  assert.equal(e.calls.watches.length,1);
});

for (const [code,msg,type] of [[1,'Izin lokasi ditolak.','permission_denied'],[2,'Lokasi tidak tersedia.','position_unavailable'],[3,'Waktu permintaan lokasi habis.','timeout'],[0,'Gagal mendapatkan lokasi.','unknown_error']]) test('error: '+type,async()=>{
  const e=environment();const pending=e.api.locateUser(e.button);
  assert.equal(e.button.getAttribute('aria-busy'),'true');
  e.calls.requests[0].error({code});
  if(code===2||code===3)e.calls.requests[1].error({code});
  assert.equal(await pending,false);
  assert.equal(e.button.getAttribute('aria-busy'),undefined);
  assert.equal(e.button.classes.has('is-active'),false);
  assert.equal(e.state.userLocation,null);assert.equal(e.calls.markers.length,0);assert.equal(e.calls.circles.length,0);
  assert.equal(e.calls.visible.length,0);assert.ok(e.calls.toasts.includes(msg));assert.ok(e.calls.announcements.includes(msg));
  assert.equal(e.calls.logs.find(x=>x.type==='location_error').data.errorType,type);
});

test('unsupported API announces error on both auto and manual requests',async()=>{
  const e=environment();delete e.ctx.navigator.geolocation;
  assert.equal(await e.api.autoLocate(),false);assert.equal(await e.api.locateUser(e.button),false);
  assert.equal(e.calls.requests.length,0);assert.ok(e.calls.announcements.includes('Perangkat tidak mendukung geolokasi.'));
  assert.equal(e.calls.logs[0].data.errorType,'geolocation_not_supported');assert.equal(e.button.getAttribute('aria-busy'),undefined);
});
test('manual call without button is supported',async()=>{
  const e=environment();const p=e.api.locateUser();assert.equal(e.button.getAttribute('aria-busy'),undefined);
  e.calls.requests[0].success(e.position());assert.equal(await p,true);
});
test('synchronous geolocation API failure releases loading',async()=>{
  const e=environment();e.geo.getCurrentPosition=()=>{throw Error('unavailable');};
  assert.equal(await e.api.locateUser(e.button),false);assert.equal(e.button.getAttribute('aria-busy'),undefined);
});
test('watch options, small movement and duplicate watch prevention',async()=>{
  const e=environment();const p=e.api.autoLocate();e.calls.requests[0].success(e.position());await p;
  assert.deepEqual({...e.calls.watches[0].options},{enableHighAccuracy:true,maximumAge:20000,timeout:15000});
  e.api._startWatching();assert.equal(e.calls.watches.length,1);
  e.calls.watches[0].success(e.position(-7.5732,110.826,150));
  assert.equal(e.calls.markers[0].coordinates[0],-7.5732);assert.equal(e.calls.circles[0].options.radius,150);
  assert.equal(e.calls.logs.filter(l=>l.type==='user_position').length,0);
  e.calls.watches[0].success(e.position(-7.5735,110.826,35));assert.equal(e.calls.logs.filter(l=>l.type==='user_position').length,1);
});
test('watch permission revocation clears state and ignores stale callbacks',async()=>{
  const e=environment();const p=e.api.autoLocate();e.calls.requests[0].success(e.position());await p;
  const w=e.calls.watches[0];w.error({code:1});assert.equal(e.state.userLocation,null);assert.equal(e.calls.visible.length,0);assert.deepEqual(e.calls.cleared,[1]);
  w.success(e.position());assert.equal(e.state.userLocation,null);
});
test('watch invalid position and temporary failure do not clear valid state',async()=>{
  const e=environment();const p=e.api.autoLocate();e.calls.requests[0].success(e.position());await p;
  const w=e.calls.watches[0];w.success(e.position(999,0));w.error({code:2});
  assert.equal(e.state.userLocation.lat,-7.573);
});
test('actual map utility coordinate validation rejects coercion of null and blanks',()=>{
  const c=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/map-utils.js'),'utf8').replace(/\bexport /g,''),c);
  for(const v of [null,undefined,'',false,NaN,Infinity,91])assert.equal(c.validateCoords(v,110),null);
  assert.deepEqual({...c.validateCoords('-7.57','110.83')},{lat:-7.57,lng:110.83});
  assert.ok(Number.isFinite(c.distanceMeters({lat:0,lng:0},{lat:0,lng:180})));
});
test('actual ARIA live region coalesces consecutive announcements without losing either',()=>{
  const node={textContent:''}; let cb;
  const c=vm.createContext({document:{getElementById:()=>node},setTimeout:fn=>{cb=fn;return 1;},clearTimeout:()=>{}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/map-utils.js'),'utf8').replace(/\bexport /g,''),c);
  c.announce('Lokasi ditemukan.');c.announce('2 destinasi dalam radius 2km.');cb();
  assert.match(node.textContent,/Lokasi ditemukan\. 2 destinasi/);
});
