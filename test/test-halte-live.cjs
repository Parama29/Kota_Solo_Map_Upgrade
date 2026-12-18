const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
function setup(){
  const removed=[], added=[];
  const layer=()=>({bindPopup(){return this;},getBounds(){return {};},addTo(){added.push(this);return this;}});
  const ctx=vm.createContext({console,DEST:[],routeColor:()=> '#123456',map:{removeLayer:l=>removed.push(l)},L:{latLngBounds:()=>({extend(){return this;}}),polyline:layer,marker:layer,divIcon:o=>o,layerGroup:layer},TransitGeometry:{'1':[[[110.8,-7.57],[110.815,-7.57],[110.83,-7.57]]]}});
  vm.runInContext(fs.readFileSync('assets/js/utils.js','utf8')+'\n'+fs.readFileSync('assets/js/stops.js','utf8')+'\nthis.stops=HalteStops;',ctx);
  ctx.stops.setRows([[1,'Halte A',-7.57,110.8,['1'],0],[2,'Halte B',-7.57,110.83,['1'],0]]);
  return {s:ctx.stops,removed,added};
}
test('HalteStops filters malformed and out-of-range coordinates',()=>{
 const {s}=setup();s.setRows([null,[1,'A',null,0], [2,'B',91,110],[3,'C','-7.57','110.8',[]]]);
 assert.equal(s.list.length,1);assert.equal(s.list[0].id,3);
});
test('HalteStops plans a direct journey and builds transit geometry',()=>{
 const {s}=setup();const trip=s.planTrip([-7.57,110.8],[-7.57,110.83]);assert.ok(trip);assert.equal(trip.legs[0].from.name,'Halte A');assert.equal(trip.legs.at(-1).to.name,'Halte B');assert.equal(trip.legs[0].route,'1');
 const path=s.transitPath(trip);assert.ok(path.legs[0].latlngs.length>=2);
});
test('HalteStops draws and clears transit and generates directions',()=>{
 const {s,removed,added}=setup();const trip=s.planTrip([-7.57,110.8],[-7.57,110.83]);trip.path=s.transitPath(trip);
 assert.ok(s.drawTrip(trip));assert.ok(added.length);assert.match(s.tripHtml(trip),/Halte A/);assert.match(s.tripHtml(trip),/Halte B/);
 const previous=s.tripLayer;s.clearTrip();assert.equal(s.tripLayer,null);assert.ok(removed.includes(previous));
});
test('HalteStops reports no connection for a remote endpoint',()=>{const {s}=setup();assert.equal(s.planTrip([-7.57,110.8],[-7.57,111]),null);});
