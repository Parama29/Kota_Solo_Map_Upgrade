const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function loadState(saved) {
  const events=[], values=new Map([['rutesolo_favorites', saved]]);
  const ctx=vm.createContext({
    document:{getElementById:()=>null},
    localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},
    window:{dispatchEvent:e=>events.push(e)},
    CustomEvent:class {constructor(type,opts){this.type=type;this.detail=opts.detail;}}
  });
  vm.runInContext(fs.readFileSync('assets/js/state.js','utf8')+'\nthis.s=state;',ctx);
  return {s:ctx.s,events,values};
}
test('state set/get, defaults and change event',()=>{
  const {s,events}=loadState('[]');
  assert.equal(s.get('filter','all'),'all');
  s.set('filter','bst');assert.equal(s.get('filter'),'bst');
  s.set('hasOwnProperty',1);assert.equal(s.get('hasOwnProperty'),1);
  assert.equal(events[0].type,'state:change');
});
test('favorites handle corrupted data and persist changes',()=>{
  for(const raw of ['{}','null','broken','42']){
    const {s,values,events}=loadState(raw);
    assert.equal(s.getFavorites().length,0);
    assert.equal(s.toggleFavorite(3),true);
    assert.equal(s.isFavorite('3'),true);
    assert.equal(values.get('rutesolo_favorites'),'[3]');
    assert.equal(events[0].type,'favorites:change');
    assert.equal(s.toggleFavorite(3),false);
    assert.equal(s.toggleFavorite(-1),false);
  }
});
test('favorites normalize valid IDs and return a defensive copy',()=>{
  const {s}=loadState('[1,"1",2,-2,"oops",3.5]');
  assert.deepEqual(Array.from(s.getFavorites()),[1,2]);
  s.getFavorites().push(9);assert.equal(s.isFavorite(9),false);
});
