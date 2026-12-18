const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./route-share-fixture.cjs');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup(){const e=fixture();e.setOrigin();e.nodes.get('routeDestination').value='7';e.api.initRoutePlanner();return e;}
function okRoute(distance=5000){return {ok:true,json:async()=>({routes:[{distance,duration:900,geometry:{type:'LineString',coordinates:[[110.826,-7.573],[110.83,-7.574]]}}]})};}
test('reset invalidates an in-flight response',async()=>{
  const e=setup();let finish;e.ctx.fetch=()=>new Promise(resolve=>{finish=resolve;});
  const pending=e.nodes.get('findRoute').click();e.api.resetMap();finish(okRoute());await pending;
  assert.equal(e.ctx.currentRouteData,null);assert.equal(e.ctx.routeLayer,null);assert.equal(e.nodes.get('findRoute').disabled,false);assert.equal(e.nodes.get('originLat').value,'');
});
test('old response does not unlock a newer route request',async()=>{
  const e=setup();let first,second; e.ctx.fetch=()=>new Promise(resolve=>{first=resolve;});
  const a=e.nodes.get('findRoute').click();e.api.resetMap();e.setOrigin();e.nodes.get('routeDestination').value='7';
  e.ctx.fetch=()=>new Promise(resolve=>{second=resolve;});const b=e.nodes.get('findRoute').click();
  first(okRoute());await a;assert.equal(e.ctx.routeCalculating,true);assert.equal(e.nodes.get('findRoute').disabled,true);
  second(okRoute());await b;assert.equal(e.ctx.currentRouteData.destinationId,7);assert.equal(e.ctx.routeCalculating,false);
});
test('missing Leaflet gives specific status and skips network',async()=>{
  const e=setup();e.ctx.window.L=undefined;await e.nodes.get('findRoute').click();assert.equal(e.calls.fetch.length,0);assert.match(e.nodes.get('plannerStatus').textContent,/Peta belum tersedia/);
});
test('HTTP routing failure is handled',async()=>{const e=setup();e.ctx.fetch=async()=>({ok:false,status:503});await e.nodes.get('findRoute').click();assert.equal(e.ctx.currentRouteData,null);assert.match(e.nodes.get('plannerStatus').textContent,/Rute belum tersedia/);});
test('failed transit calculations preserve the road route',async()=>{
  const e=setup();e.ctx.HalteStops.list=[{}];e.ctx.HalteStops.planTrip=()=>{throw Error('Transit unavailable');};
  await e.nodes.get('findRoute').click();assert.ok(e.ctx.currentRouteData);assert.equal(e.ctx.currentRouteData.trip,null);assert.equal(e.calls.routeLayers.length,1);
});
test('missing entry fee is explicit in result and share',async()=>{
  const e=setup();delete e.ctx.ENTRY_FEES[7];await e.nodes.get('findRoute').click();assert.match(e.nodes.get('plannerResult').innerHTML,/total belum mencakup tiket/);assert.match(e.api.buildShareText(e.dest,e.ctx.currentRouteData),/Informasi belum tersedia/);
});
test('mode availability property over all masks and selections',async()=>{
  for(let mask=1;mask<8;mask++)for(const mode of ['bst','krl','ojol']){
    const e=setup();e.dest.options=e.dest.options.filter((_,i)=>mask&(1<<i));e.nodes.get('routeMode').value=mode;
    await e.nodes.get('findRoute').click();const allowed=e.dest.options.some(o=>o[0]===mode);
    assert.equal(e.calls.fetch.length,allowed?1:0);if(allowed)assert.equal(e.ctx.currentRouteData.modes[0].id,mode);
  }
});
test('fare formula and totals over 25 OSRM distances',async()=>{
  for(let i=1;i<=25;i++){
    const e=setup();e.nodes.get('routeMode').value='all';const distance=i*1370;e.ctx.fetch=async()=>okRoute(distance);
    await e.nodes.get('findRoute').click();const r=e.ctx.currentRouteData, modes=r.modes;
    assert.equal(modes.find(m=>m.id==='bst').fare,3700);assert.equal(modes.find(m=>m.id==='krl').fare,8000);
    const km=Number((distance/1000).toFixed(1)),base=Math.round(km*2000/500)*500+2500;
    const ojol=modes.find(m=>m.id==='ojol');assert.equal(ojol.fare,Math.max(7000,Math.round(base*.9/500)*500));assert.equal(ojol.fareMax,Math.max(ojol.fare,Math.round(base*1.15/500)*500));
    assert.equal(r.totalMin,Math.min(...modes.map(m=>m.fare))+r.entryFee);assert.equal(r.totalMax,Math.max(...modes.map(m=>m.fareMax))+r.entryFee);
  }
});
test('manual geolocation unsupported and permission denied are accessible status',()=>{
  const e=setup();e.nodes.get('useLocation').click();assert.match(e.nodes.get('plannerStatus').textContent,/tidak mendukung/);
  e.ctx.navigator.geolocation={getCurrentPosition:(ok,fail)=>fail({code:1})};e.nodes.get('useLocation').click();assert.match(e.nodes.get('plannerStatus').textContent,/Izin lokasi ditolak/);assert.equal(e.nodes.get('useLocation').disabled,false);
});
test('manual geolocation retries timeout and recovers with accuracy',()=>{
  const e=setup();let n=0;e.ctx.navigator.geolocation={getCurrentPosition:(ok,fail)=>{n++;if(n===1)fail({code:3});else ok({coords:{latitude:-7.57,longitude:110.83,accuracy:12}});}};
  e.nodes.get('useLocation').click();assert.equal(n,2);assert.equal(e.nodes.get('originLat').value,'-7.570000');assert.match(e.nodes.get('plannerStatus').textContent,/12 m/);
});
test('manual geolocation double timeout and invalid position fail cleanly',()=>{
  const e=setup();e.ctx.navigator.geolocation={getCurrentPosition:(ok,fail)=>fail({code:3})};e.nodes.get('useLocation').click();assert.match(e.nodes.get('plannerStatus').textContent,/Waktu pencarian lokasi habis/);
  e.ctx.navigator.geolocation={getCurrentPosition:ok=>ok({coords:{latitude:999,longitude:110,accuracy:1}})};e.nodes.get('useLocation').click();assert.match(e.nodes.get('plannerStatus').textContent,/Lokasi tidak tersedia/);
});
test('card delegated click invokes route and share handlers and legacy route fallback',()=>{
  const e=setup();let route,share;
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js/place-info.js'),'utf8'),e.ctx);
  e.ctx.onRouteButtonClick=d=>route=d;e.ctx.shareRoute=d=>share=d;
  function click(action){e.ctx.document.dispatchEvent({type:'click',target:{closest:()=>({getAttribute:k=>k==='data-id'?'7':action})}});}
  click('route');click('share');assert.equal(route,e.dest);assert.equal(share,e.dest);
  e.ctx.onRouteButtonClick=undefined;click('route');assert.equal(e.nodes.get('routeDestination').value,'7');assert.ok(e.calls.scrolls.includes('rencana'));
});
test('clipboard fallback when Web Share and popup unavailable',async()=>{
  const e=fixture();e.ctx.navigator.share=undefined;e.ctx.window.open=()=>null;await e.api.shareRoute(e.dest);assert.equal(e.calls.clipboard.length,1);assert.match(e.body.children[0].children[0].textContent,/disalin ke clipboard/);
});
test('manual share panel closes with Escape and restores focus',async()=>{
  const e=fixture();e.ctx.window.open=()=>null;delete e.ctx.navigator.clipboard;await e.api.shareRoute(e.dest);const panel=e.body.children.find(n=>n.id==='share-manual-copy');assert.ok(panel);panel.dispatchEvent({type:'keydown',key:'Escape'});assert.ok(!e.body.children.includes(panel));assert.ok(e.calls.focused.includes('findRoute'));
});
test('native share receives exact buildShareText payload',async()=>{
  const e=fixture();e.ctx.navigator.share=async payload=>e.calls.shares.push(payload);await e.api.shareRoute(e.dest);assert.equal(e.calls.shares[0].text,e.api.buildShareText(e.dest,null));
});

test('WhatsApp round-trips punctuation and Unicode exactly once',async()=>{
 const e=fixture();e.dest.name='Museum A & B / Solo?';await e.api.shareRoute(e.dest);
 const text=new URL(e.calls.opens[0].url).searchParams.get('text');
 assert.ok(text.includes(e.dest.name));assert.equal(text,e.api.buildShareText(e.dest,null));
});
test('result exposes mode list and preserves purple OSRM layer',async()=>{
 const e=setup();await e.nodes.get('findRoute').click();
 const html=e.nodes.get('plannerResult').innerHTML;
 assert.match(html,/role="list"/);assert.match(html,/role="listitem"/);
 assert.equal(e.ctx.routeLayer.opts.style.color,'#7c3aed');assert.equal(e.ctx.routeLayer.opts.style.weight,5);
 assert.ok(e.calls.bounds.length);assert.ok(e.calls.focused.includes('plannerResult'));
});

test('transit rendering failure does not remove usable road route',async()=>{
 const e=setup();e.ctx.HalteStops.list=[{}];e.ctx.HalteStops.planTrip=()=>null;
 e.ctx.HalteStops.tripHtml=()=>{throw Error('failed to render')};
 await e.nodes.get('findRoute').click();assert.ok(e.ctx.currentRouteData);assert.ok(e.ctx.routeLayer);
});
