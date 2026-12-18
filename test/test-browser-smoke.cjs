/* Chrome headless smoke checks for the real PHP pages at desktop/mobile sizes.
 * Uses only built-in Node APIs, temporary browser profile and local PHP server.
 * Runs no real OSRM or Gemini requests and doesn't touch personal Chrome data.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const subfolder = process.env.TFS_TEST_SUBDIR === '1';
const prefix = subfolder ? '/' + path.basename(ROOT) : '';
const PHP = 'C:\\xampp\\php\\php.exe';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const usePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => {
    const port = s.address().port;
    s.close(() => resolve(port));
  });
});

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    let counter = 0;
    const instance = {
      call(method, params = {}) {
        return new Promise((ok, fail) => {
          const id = ++counter;
          pending.set(id, { ok, fail });
          ws.send(JSON.stringify({ id, method, params }));
          const timeout = setTimeout(() => {
            if (!pending.has(id)) return;
            pending.delete(id);
            fail(new Error('CDP timeout: ' + method));
          }, 15000);
          timeout.unref();
        });
      },
      close: () => ws.close()
    };
    ws.onopen = () => resolve(instance);
    ws.onerror = reject;
    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.fail(new Error(msg.error.message));
        else p.ok(msg.result);
      }
    };
  });
}

async function evaluate(cdp, expression) {
  const data = await cdp.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (data.exceptionDetails) throw new Error(data.exceptionDetails.text);
  return data.result.value;
}

async function load(cdp, url) {
  await cdp.call('Page.navigate', { url });
  for (let n = 0; n < 100; n++) {
    if (await evaluate(cdp, 'document.readyState === "complete"')) {
      await pause(700);
      return;
    }
    await pause(120);
  }
  throw new Error('Page timed out: ' + url);
}

test('real Chrome desktop/mobile smoke for RuteSolo pages', { timeout: 90000 }, async t => {
  if (!fs.existsSync(PHP) || !fs.existsSync(CHROME)) {
    t.skip('PHP or Chrome unavailable');
    return;
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rutesolo-headless-'));
  let php, chrome, cdp;
  try {
    const serverPort = await usePort();
    php = spawn(PHP, ['-S', '127.0.0.1:' + serverPort, '-t', subfolder ? path.dirname(ROOT) : ROOT], {
      cwd: ROOT, stdio: 'ignore', windowsHide: true
    });
    for (let i = 0; i < 80; i++) {
      try {
        const r = await fetch('http://127.0.0.1:' + serverPort + prefix + '/index.php');
        if (r.status === 200) break;
      } catch {}
      await pause(80);
    }
    chrome = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--disable-extensions',
      '--no-first-run', '--no-default-browser-check',
      '--remote-allow-origins=*', '--remote-debugging-port=0',
      '--user-data-dir=' + profile, 'about:blank'
    ], { stdio: 'ignore', windowsHide: true });
    const debugFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 120 && !fs.existsSync(debugFile); i++) await pause(100);
    if (!fs.existsSync(debugFile)) throw new Error('Chrome debugging endpoint not ready');
    const debugPort = Number(fs.readFileSync(debugFile, 'utf8').split(/\r?\n/)[0]);
    const targets = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
    const page = targets.find(p => p.type === 'page');
    if (!page) throw new Error('Chrome page missing');
    cdp = await connect(page.webSocketDebuggerUrl);
    await cdp.call('Page.enable');
    await cdp.call('Runtime.enable');
    await cdp.call('Page.addScriptToEvaluateOnNewDocument', {
      source: [
        'window.__smokeErrors=[];',
        'window.__smokeConsoleErrors=[];',
        'const __originalConsoleError=console.error.bind(console);',
        'console.error=(...args)=>{window.__smokeConsoleErrors.push(args.map(String).join(" "));__originalConsoleError(...args);};',
        'window.addEventListener("error",e=>window.__smokeErrors.push(e.message));',
        'window.addEventListener("unhandledrejection",e=>window.__smokeErrors.push(String(e.reason)));',
        'window.__geoCalls={get:0,watch:0,clear:0};',
        'const __geoMode=new URL(location.href).searchParams.get("testGeo");',
        'const __pos={coords:__geoMode==="outside"?{latitude:-6.2,longitude:106.8,accuracy:35}:{latitude:-7.573,longitude:110.826,accuracy:35}};',
        'window.__routeFetches=0;window.__logRequests=0;',
        'let __deny=__geoMode==="deny", __fail=__geoMode==="timeout"?1:__geoMode==="unavailable"?2:0;',
        'if(__geoMode!=="native")Object.defineProperty(navigator,"geolocation",{configurable:true,value:{',
        'getCurrentPosition(ok,fail,opts){window.__geoCalls.get++;window.__geoCalls.options=opts;if(__geoMode==="hang"){window.__geoCalls.late=ok;return;}setTimeout(()=>{if(__deny){__deny=false;fail({code:1});}else if(__fail>0){__fail--;fail({code:3});}else ok(__pos);},0);},',
        'watchPosition(ok,fail,opts){window.__geoCalls.watch++;window.__geoCalls.update=ok;return 1;},clearWatch(){window.__geoCalls.clear++;}}});',
        'const __beacon=navigator.sendBeacon?.bind(navigator);navigator.sendBeacon=(url,data)=>String(url).includes("/api/log.php")?(window.__logRequests++,true):(__beacon?.(url,data)??false);',
        'const __realFetch=window.fetch.bind(window);',
        'window.fetch=function(input,options){',
        'if(String(input).includes("/data/routes/"))window.__routeFetches++;',
        'if(String(input).includes("/api/log.php")){window.__logRequests++;return Promise.resolve(new Response(JSON.stringify({ok:true}),{status:200}));}',
        'if(String(input).includes("router.project-osrm.org/route/v1/")) {',
        'const route={routes:[{distance:5000,duration:900,geometry:{type:"LineString",',
        'coordinates:[[110.826,-7.573],[110.83,-7.574]]}}]};',
        'return Promise.resolve(new Response(JSON.stringify(route),{status:200,',
        'headers:{"Content-Type":"application/json"}}));}',
        'return __realFetch(input,options);};'
      ].join('\n')
    });
    const origin = 'http://127.0.0.1:' + serverPort;
    const base = origin + prefix;

    for (const size of [{ width: 1280, height: 800, mobile: false },
                        { width: 375, height: 812, mobile: true }]) {
      await cdp.call('Emulation.setDeviceMetricsOverride', {
        width: size.width, height: size.height,
        mobile: size.mobile, deviceScaleFactor: 1
      });
      await load(cdp, base + '/index.php');
      const info = await evaluate(cdp,
        '(function(){const r=document.getElementById("plannerResult"); const b=document.querySelector(".place-btn");' +
        'return {title:document.title,region:r && r.getAttribute("role"),width:innerWidth,' +
        'resultRight:r && Math.round(r.getBoundingClientRect().right),' +
        'resultLeft:r && Math.round(r.getBoundingClientRect().left),' +
        'destinationCount:window.__DEST__ && window.__DEST__.length, bodyWidth:document.body.scrollWidth,' +
        'hasRouteForm:!!document.getElementById("findRoute"),hasLeaflet:!!window.L,' +
        'plannerReady:typeof initRoutePlanner==="function" && !!document.getElementById("findRoute").onclick,' +
        'errors:window.__smokeErrors};})()'
      );
      assert.ok(info.title && info.hasRouteForm, JSON.stringify(info));
      assert.equal(info.region, 'region');
      assert.ok(info.destinationCount >= 30);
      assert.ok(info.resultRight <= size.width + 2, JSON.stringify(info));
      assert.ok(info.resultLeft >= -2, JSON.stringify(info));
      assert.equal(info.plannerReady, true, JSON.stringify(info));
      assert.equal(info.hasLeaflet, true, 'Leaflet must be available for the real-browser test');
      assert.deepEqual(info.errors, [], JSON.stringify(info));

      // Exercise the complete frontend route handler against a deterministic
      // GeoJSON response without contacting OSRM.
      if (info.hasLeaflet) {
        const route = await evaluate(cdp,
          '(async function(){document.getElementById("originLat").value="-7.573";' +
          'document.getElementById("originLng").value="110.826";' +
          'const dest=document.getElementById("routeDestination");dest.value=String(DEST[0].id);' +
          'document.getElementById("routeMode").value="public";' +
          'document.getElementById("findRoute").click();' +
          'for(let i=0;i<30;i++){if(currentRouteData)break;await new Promise(r=>setTimeout(r,100));}' +
          'const panel=document.getElementById("plannerResult"); const share=panel.querySelector("[data-share-route]");' +
          'return {hasRoute:!!currentRouteData,share:!!panel.querySelector("[data-share-route]"),' +
          'role:panel.getAttribute("role"),right:Math.round(panel.getBoundingClientRect().right),' +
          'shareHeight:share?.getBoundingClientRect().height,shareWidth:share?.getBoundingClientRect().width,' +
          'shareLabel:share?.getAttribute("aria-label"),focused:document.activeElement===panel,' +
          'columns:getComputedStyle(document.querySelector(".planner")).gridTemplateColumns.split(" ").length,' +
          'mapReady:!!map&&!!routeLayer,bodyWidth:document.documentElement.scrollWidth,' +
          'status:document.getElementById("plannerStatus").textContent,errors:window.__smokeErrors,' +
          'consoleErrors:window.__smokeConsoleErrors};})()'
        );
        assert.equal(route.hasRoute, true, JSON.stringify(route));
        assert.equal(route.share, true, JSON.stringify(route));
        assert.equal(route.mapReady,true,JSON.stringify(route));
        assert.equal(route.focused,true,JSON.stringify(route));
        assert.match(route.shareLabel,/Bagikan rute ke/);
        assert.ok(route.right <= size.width + 2, JSON.stringify(route));
        if(size.mobile){
          assert.equal(route.columns,1,JSON.stringify(route));
          assert.ok(route.shareHeight>=48&&route.shareWidth>=48,JSON.stringify(route));
          assert.ok(route.bodyWidth<=size.width+2,JSON.stringify(route));
        }
        assert.deepEqual(route.errors, [], JSON.stringify(route));
        const reset=await evaluate(cdp,'(function(){document.querySelector("[data-reset-map]").click();return {route:currentRouteData,layer:!!routeLayer,lat:document.getElementById("originLat").value};})()');
        assert.deepEqual(reset,{route:null,layer:false,lat:''});
      }
    }

    await cdp.call('Emulation.setDeviceMetricsOverride', {
      width: 375, height: 812, mobile: true, deviceScaleFactor: 1
    });
    await load(cdp, base + '/KotaSolo_Map/index.php?testGeo=success');
    const mapInfo = await evaluate(cdp,
      '(function(){return {title:document.title,button:!!document.getElementById("btn-locate"),' +
      'map:!!document.getElementById("map"),width:innerWidth};})()');
    assert.ok(mapInfo.button && mapInfo.map, JSON.stringify(mapInfo));
    const stateScript = `(async()=>{const app=await import('./js/map-state.js?v=20261216-1');const state=app.getState();return {view:state.viewMode,user:state.userLocation,ready:state.mapReady,get:window.__geoCalls.get,watch:window.__geoCalls.watch,errors:window.__smokeErrors,announce:document.getElementById('sr-status')?.textContent};})()`;
    async function waitState(predicate){for(let n=0;n<80;n++){const state=await evaluate(cdp,stateScript);if(predicate(state))return state;await pause(100);}throw Error('Map state timeout: '+JSON.stringify(await evaluate(cdp,stateScript)));}
    const success=await waitState(s=>s.view==='nearby'&&s.watch===1);
    const logCheck=await evaluate(cdp,`(async()=>{const logger=await import('./js/map-activity-log.js?v=20261216-1');const config=await import('./js/map-config.js?v=20261216-1');logger.logEvent('diagnostic_test');const forced=await logger.flushToServer({force:true});const beacon=await logger.flushToServer({beacon:true});window.dispatchEvent(new Event('pagehide'));return {forced,beacon,state:logger.getSyncStatus().state,requests:window.__logRequests,endpoint:new URL(config.CONFIG.log.endpoint,location.href).pathname,lastPoint:logger.getLog().at(-1).userPoint};})()`);
    assert.equal(logCheck.state,'local-only');assert.equal(logCheck.forced.error,'local-only');assert.equal(logCheck.beacon.error,'local-only');assert.equal(logCheck.requests,0);assert.equal(logCheck.endpoint,prefix+'/KotaSolo_Map/api/log.php');assert.equal(logCheck.lastPoint,null);
    const endpointCheck=await fetch(base+'/KotaSolo_Map/api/log.php');
    assert.equal(endpointCheck.status,405,'Actual endpoint should exist and reject GET');
    assert.equal(success.get,1);assert.equal(success.user.accuracy,35);assert.deepEqual(success.errors,[]);
    assert.equal(await evaluate(cdp,'window.__routeFetches'),0,'Nearby must not download BST geometry');
    const nearbyScript = `(async()=>{const {getState}=await import('./js/map-state.js?v=20261216-1');const {getMap}=await import('./js/map-engine.js?v=20261216-1');const {GROUPS}=await import('./js/map-layers.js?v=20261216-1');const s=getState(),map=getMap(),b=document.getElementById('btn-nearby');const r=b.getBoundingClientRect();return {mode:s.viewMode,count:s.nearbyCount,markerCount:GROUPS.destinations.getLayers().length,active:b.getAttribute('aria-pressed'),status:document.getElementById('nearby-status').textContent,buttonW:r.width,buttonH:r.height,bodyWidth:document.documentElement.scrollWidth,center:map.getCenter(),userVisible:s.userLocation?map.getBounds().contains([s.userLocation.lat,s.userLocation.lng]):false,transitVisible:['bst-stops','bst-routes','krl-stops','krl-routes'].some(k=>GROUPS[k]&&map.hasLayer(GROUPS[k]))};})()`;
    // A real click on the already-active Nearby button must not switch to all mode.
    await evaluate(cdp,'document.getElementById("btn-nearby").click()');
    let near=await evaluate(cdp,nearbyScript);
    assert.equal(near.mode,'nearby');assert.equal(near.active,'true');assert.equal(near.markerCount,near.count);assert.ok(near.userVisible);assert.equal(near.transitVisible,false);
    assert.ok(near.buttonH>=48&&near.buttonW>=48);assert.ok(near.bodyWidth<=377);
    await evaluate(cdp,'document.querySelector("[data-category=sejarah]").click()');
    near=await evaluate(cdp,nearbyScript);assert.equal(near.mode,'nearby');assert.equal(near.markerCount,near.count);
    await evaluate(cdp,'document.querySelector("[data-category=all]").click();document.getElementById("btn-all-destinations").click()');
    await waitState(s=>s.view==='all');
    await evaluate(cdp,'document.getElementById("btn-nearby").click()');
    near=await evaluate(cdp,nearbyScript);assert.equal(near.mode,'nearby');assert.equal(near.transitVisible,false);
    await evaluate(cdp,'window.__geoCalls.update({coords:{latitude:-7.5731,longitude:110.826,accuracy:35}})');
    near=await evaluate(cdp,nearbyScript);assert.equal(near.mode,'nearby');assert.equal(near.transitVisible,false);
    await load(cdp,base+'/KotaSolo_Map/index.php?testGeo=deny');
    const denied=await waitState(s=>s.get===1&&s.user===null&&s.announce?.includes('Izin lokasi ditolak.'));
    assert.equal(denied.view,'idle');assert.equal(denied.watch,0);
    await evaluate(cdp,'document.getElementById("btn-nearby").click()');
    const retry=await waitState(s=>s.view==='nearby'&&s.watch===1);
    assert.equal(retry.get,2);assert.deepEqual(retry.errors,[]);
    await load(cdp,base+'/KotaSolo_Map/index.php?testGeo=timeout');
    const recovered=await waitState(s=>s.view==='nearby'&&s.watch===1);
    assert.equal(recovered.get,2);assert.deepEqual(recovered.errors,[]);
    await load(cdp,base+'/KotaSolo_Map/index.php?testGeo=unavailable');
    await waitState(s=>s.get===2&&s.user===null&&s.announce?.includes('Waktu permintaan lokasi habis.'));
    assert.equal(await evaluate(cdp,'document.getElementById("btn-nearby-reference").hidden'),false);
    await evaluate(cdp,'document.getElementById("btn-nearby-reference").click()');
    const reference=await waitState(s=>s.view==='nearby');
    assert.equal(reference.user,null);assert.equal(reference.watch,0);
    assert.match((await evaluate(cdp,nearbyScript)).status,/Acuan manual, bukan GPS/);
    await evaluate(cdp,'document.getElementById("btn-locate").click()');
    const acquired=await waitState(s=>s.view==='nearby'&&s.watch===1);
    assert.equal(acquired.get,3);assert.ok(acquired.user);
    await cdp.call('Emulation.setDeviceMetricsOverride',{width:320,height:568,mobile:true,deviceScaleFactor:1});
    await load(cdp,base+'/KotaSolo_Map/index.php?testGeo=outside');
    await waitState(s=>s.view==='nearby'&&s.watch===1);
    near=await evaluate(cdp,nearbyScript);assert.equal(near.count,0);assert.equal(near.markerCount,0);assert.ok(near.userVisible);assert.match(near.status,/Tidak ada destinasi/);assert.ok(near.bodyWidth<=322);assert.ok(near.buttonH>=48);
    await evaluate(cdp,'document.getElementById("btn-all-destinations").click()');
    await waitState(s=>s.view==='all');
    // A nonresponsive browser must not lock out the explicitly chosen map reference.
    await load(cdp,base+'/KotaSolo_Map/index.php?testGeo=hang');
    await waitState(s=>s.get===1);
    assert.equal(await evaluate(cdp,'document.getElementById("btn-nearby-reference").hidden'),false);
    await evaluate(cdp,'document.getElementById("btn-nearby-reference").click();window.__geoCalls.late({coords:{latitude:-6.2,longitude:106.8,accuracy:35}})');
    const manual=await waitState(s=>s.view==='nearby');
    assert.equal(manual.user,null);assert.equal(manual.watch,0);
    assert.ok((await evaluate(cdp,nearbyScript)).count>0);
    // Exercise the actual native browser geolocation API using CDP coordinates,
    // rather than replacing navigator.geolocation with a JavaScript stub.
    await cdp.call('Browser.grantPermissions',{origin,permissions:['geolocation']});
    await cdp.call('Emulation.setGeolocationOverride',{latitude:-7.573,longitude:110.826,accuracy:35});
    await load(cdp,base+'/KotaSolo_Map/index.php?testGeo=native');
    const native=await waitState(s=>s.view==='nearby'&&!!s.user);
    assert.equal(native.user.lat,-7.573);assert.equal(native.user.lng,110.826);
    assert.ok((await evaluate(cdp,nearbyScript)).count>0);
    assert.equal(await evaluate(cdp,'window.isSecureContext'),true);
    await load(cdp,base+'/index.php?testGeo=native');
    const plannerGPS=await evaluate(cdp,`(async()=>{document.getElementById('useLocation').click();for(let i=0;i<60;i++){if(!document.getElementById('useLocation').disabled)break;await new Promise(r=>setTimeout(r,100));}return {lat:Number(document.getElementById('originLat').value),lng:Number(document.getElementById('originLng').value),status:document.getElementById('plannerStatus').textContent};})()`);
    assert.ok(Math.abs(plannerGPS.lat+7.573)<0.00001,JSON.stringify(plannerGPS));
    assert.ok(Math.abs(plannerGPS.lng-110.826)<0.00001,JSON.stringify(plannerGPS));
  } finally {
    if (cdp) cdp.close();
    if (chrome) chrome.kill();
    if (php) php.kill();
    // Cleanup may race with a terminating Chrome process on Windows.
    for (let i = 0; i < 20; i++) {
      try {
        fs.rmSync(profile, { recursive: true, force: true });
        break;
      } catch {
        await pause(100);
      }
    }
  }
});
