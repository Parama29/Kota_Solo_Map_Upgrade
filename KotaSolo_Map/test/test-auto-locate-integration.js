const test=require('node:test');
const assert=require('node:assert/strict');
const { environment }=require('./auto-locate-fixture.cjs');
async function start(e, pos=e.position()) {const p=e.api.autoLocate();e.calls.requests.at(-1).success(pos);assert.equal(await p,true);}
test('nearby integration: 2km filter, ordering, dots, overlay, and hidden transit layers',async()=>{
 const e=environment();
 e.state.destinations=[{id:'far',lat:-7.60,lng:110.826},{id:'near2',lat:-7.5865,lng:110.826},{id:'near1',lat:-7.582,lng:110.826},{id:'far2',lat:-7.5955,lng:110.826}];
 await start(e);
 assert.deepEqual(Array.from(e.calls.visible,d=>d.id),['near1','near2']);assert.equal(e.calls.visibility.at(-1).simple,true);
 assert.ok(e.calls.circles.some(c=>c.options.radius===2000));assert.ok(e.calls.toasts.includes('2 destinasi dalam radius 2km'));
 for(const g of Object.values(e.groups))assert.equal(e.map.hasLayer(g),false);
 assert.equal(e.calls.logs.find(l=>l.type==='nearby_mode').data.nearbyCount,2);
});
test('zero destinations still shows radius and nearby count',async()=>{
 const e=environment();e.state.destinations=[];await start(e);
 assert.equal(e.state.viewMode,'nearby');assert.ok(e.calls.toasts.includes('0 destinasi dalam radius 2km'));assert.ok(e.calls.circles.some(c=>c.options.radius===2000));
});
for(const code of [1,2,3])test('auto error '+code+' then manual recovery',async()=>{
 const e=environment();e.api.initLocation();const p=e.api.autoLocate();e.calls.requests[0].error({code});if(code!==1)e.calls.requests[1].error({code});assert.equal(await p,false);
 assert.equal(e.calls.visible.length,0);assert.equal(e.map.layers.size,0);
 e.button.click();assert.equal(e.calls.requests.length,code===1?2:3);e.calls.requests.at(-1).success(e.position());await Promise.resolve();await Promise.resolve();
 assert.equal(e.state.viewMode,'nearby');assert.equal(e.button.getAttribute('aria-busy'),undefined);
});
test('exit nearby then manual locate re-centers and replaces old layers',async()=>{
 const e=environment();await start(e);const oldMarker=e.calls.markers[0],oldCircle=e.calls.circles[0];
 e.api.exitNearbyMode();assert.equal(e.state.viewMode,'all');assert.equal(e.calls.visible.length,3);
 const p=e.api.locateUser(e.button);e.calls.requests[1].success(e.position(-7.7,110.9));await p;
 assert.equal(e.state.viewMode,'nearby');assert.deepEqual(Array.from(e.calls.visible,d=>d.id),['far']);
 assert.ok(e.map.removed.includes(oldMarker));assert.ok(e.map.removed.includes(oldCircle));assert.equal(e.calls.watches.length,1);
});
test('tracking updates radius filtering and marker without re-announcement',async()=>{
 const e=environment();await start(e);const count=e.calls.announcements.length;
 e.calls.watches[0].success(e.position(-7.7,110.9,150));
 assert.deepEqual(Array.from(e.calls.visible,d=>d.id),['far']);assert.equal(e.calls.markers[0].coordinates[0],-7.7);
 assert.equal(e.calls.circles[0].options.radius,150);assert.equal(e.calls.announcements.length,count);
});
test('unsupported manual and automatic flows never create layers',async()=>{
 const e=environment();delete e.ctx.navigator.geolocation;await e.api.autoLocate();await e.api.locateUser(e.button);
 assert.equal(e.map.layers.size,0);assert.equal(e.calls.visible.length,0);
});

test('repeated Nearby activation keeps mode and restores a hidden destination layer', async()=>{
 const e=environment();const p=e.api.autoLocate();e.calls.requests[0].success(e.position());await p;
 const builds=e.calls.visibility.length, circles=e.calls.circles.length;
 e.state.layers.destinations=false;
 assert.equal(e.api.enterNearbyMode({recenter:true}),true);
 assert.equal(e.state.viewMode,'nearby');assert.equal(e.state.layers.destinations,true);
 assert.equal(e.state.nearbyCount,2);assert.equal(e.calls.visibility.length,builds);
 assert.equal(e.calls.circles.length,circles);assert.equal(e.calls.fly.length,2);
});
test('GPS update without changing nearby results does not recreate markers or radius',async()=>{
 const e=environment();const p=e.api.autoLocate();e.calls.requests[0].success(e.position());await p;
 const builds=e.calls.visibility.length,circles=e.calls.circles.length;
 e.calls.watches[0].success(e.position(-7.57301,110.826,35));
 assert.equal(e.calls.visibility.length,builds);assert.equal(e.calls.circles.length,circles);
 assert.equal(e.calls.circles.at(-1).coordinates[0],-7.57301);
});
test('explicit All browsing works after location failure, without inventing location',async()=>{
 const e=environment();const p=e.api.autoLocate();e.calls.requests[0].error({code:1});await p;
 assert.equal(e.calls.visible.length,0);
 e.api.showAllDestinations();assert.equal(e.state.viewMode,'all');assert.equal(e.state.userLocation,null);
 assert.equal(e.calls.visible.length,3);
});

test('timeout retries with a fresh high-accuracy request, then activates Nearby',async()=>{
 const e=environment();const pending=e.api.autoLocate();
 e.calls.requests[0].error({code:3});
 assert.equal(e.calls.requests.length,2);assert.equal(e.state.locating,true);assert.equal(e.state.locationAttempt,2);
 assert.deepEqual({...e.calls.requests[1].options},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
 e.calls.requests[0].success(e.position(-7.7,110.9));assert.equal(e.state.userLocation,null);
 e.calls.requests[1].success(e.position());assert.equal(await pending,true);
 assert.equal(e.state.viewMode,'nearby');assert.equal(e.state.locating,false);assert.equal(e.calls.watches.length,1);
});
test('first unavailable error retries, but retry permission denial never re-prompts',async()=>{
 const e=environment();const p=e.api.autoLocate();e.calls.requests[0].error({code:2});
 e.calls.requests[1].error({code:1});assert.equal(await p,false);
 assert.equal(e.calls.requests.length,2);assert.equal(e.state.locationError,'Izin lokasi ditolak.');
 assert.equal(await e.api.autoLocate(),false);assert.equal(e.calls.requests.length,2);
});
test('manual map reference remains distinct from GPS and is replaced by a real fix',async()=>{
 const e=environment();const p=e.api.autoLocate();e.calls.requests[0].error({code:3});e.calls.requests[1].error({code:3});await p;
 e.state.nearbyReference={lat:-7.573,lng:110.826};
 assert.equal(e.api.enterNearbyMode(),true);assert.equal(e.state.userLocation,null);
 assert.equal(e.state.nearbyCount,2);assert.equal(e.calls.markers.length,0);assert.equal(e.calls.watches.length,0);
 const retry=e.api.locateUser(e.button);e.calls.requests[2].success(e.position());assert.equal(await retry,true);
 assert.equal(e.state.nearbyReference,null);assert.equal(e.state.userLocation.lat,-7.573);assert.equal(e.calls.watches.length,1);
});

test('manual reference immediately cancels pending GPS and ignores late callbacks', async()=>{
 const e=environment();const p=e.api.autoLocate();
 assert.equal(e.api.selectNearbyReference(-7.573,110.826),true);
 assert.equal(await p,false);assert.equal(e.state.locating,false);
 e.calls.requests[0].success(e.position(-7.7,110.9));
 assert.equal(e.state.userLocation,null);assert.equal(e.state.nearbyCount,2);
 assert.equal(e.calls.watches.length,0);
 const retry=e.api.locateUser(e.button);e.calls.requests[1].success(e.position());
 assert.equal(await retry,true);assert.equal(e.state.nearbyReference,null);
});

test('automatic GPS success respects explicit All browsing', async()=>{
 const e=environment();const p=e.api.autoLocate();e.api.showAllDestinations();
 e.calls.requests[0].success(e.position());assert.equal(await p,true);
 assert.equal(e.state.viewMode,'all');assert.equal(e.calls.visible.length,3);
});

test('insecure origin skips geolocation but still supports manual nearby', async()=>{
 const e=environment();e.ctx.window.isSecureContext=false;
 assert.equal(await e.api.autoLocate(),false);assert.equal(e.calls.requests.length,0);
 assert.match(e.state.locationError,/localhost/);
 assert.equal(e.api.selectNearbyReference(-7.573,110.826),true);
 assert.equal(e.state.nearbyCount,2);assert.equal(e.state.userLocation,null);
});

test('watchdog releases busy state even when browser never calls back', async()=>{
 const e=environment();const timers=[];
 e.ctx.setTimeout=fn=>{timers.push(fn);return timers.length;};e.ctx.clearTimeout=()=>{};
 const p=e.api.locateUser(e.button);timers[0]();timers[1]();
 assert.equal(await p,false);assert.equal(e.state.locating,false);
 assert.equal(e.button.getAttribute('aria-busy'),undefined);
 e.calls.requests[1].success(e.position());assert.equal(e.state.userLocation,null);
});
