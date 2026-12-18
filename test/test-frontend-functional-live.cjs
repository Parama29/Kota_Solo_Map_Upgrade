/* Regression tests over actual assets/js/utils.js and assets/js/ai.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function source(file) {
  return fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', file), 'utf8');
}
function harness() {
  const ids = new Map();
  function element(id) {
    const classes = new Set(), attrs = {};
    return {
      id, value: '', innerHTML: '', textContent: '', disabled: false,
      children: [], scrollHeight: 0, scrollTop: 0,
      classList: {
        add: (k) => classes.add(k), remove: (k) => classes.delete(k),
        contains: (k) => classes.has(k),
        toggle(k) { if (classes.has(k)) classes.delete(k); else classes.add(k); }
      },
      setAttribute: (k, v) => { attrs[k] = v; },
      removeAttribute: (k) => { delete attrs[k]; },
      appendChild(child) { this.children.push(child); },
      addEventListener() {},
      focus() { this.focused = true; }
    };
  }
  for (const id of ['aiFab', 'aiChatContainer', 'aiChatClose', 'aiChatMessages', 'aiChatInput', 'aiChatSend']) ids.set(id, element(id));
  const doc = { getElementById: id => ids.get(id) || null, createElement: () => element('') };
  const requests = [];
  const DEST = [
    { id: 1, name: 'Museum Batik', category: 'Museum', desc: 'Batik tradisional', tags: ['batik'] },
    { id: 2, name: 'Pasar Gede', category: 'Kuliner', desc: 'Pasar kuliner Solo', tags: ['makanan'] },
    { id: 3, name: 'Taman Balekambang', category: 'Taman', desc: 'Ruang hijau', tags: [] },
    { id: 4, name: 'Keraton Kasunanan', category: 'Budaya', desc: 'Sejarah Surakarta', tags: ['heritage'] }
  ];
  const ctx = vm.createContext({
    console, Promise, document: doc, window: { lucide: null },
    API_BASE: '/api', DEST,
    ENTRY_FEES: { 1: { fee: 12000, free: false }, 2: { free: true, fee: 0 } },
    TRANSPORT_FARES: {
      bst: { type: 'flat', amount: 3700, note: 'Flat' },
      ojol: { type: 'per_km', minFare: 7000, perKm: 2000, bookingFee: 2500, note: 'On demand' }
    },
    MODES: [{ id: 'all', label: 'Semua Moda' }, { id: 'bst', label: 'BST' }],
    setTimeout: fn => { fn(); return 1; },
    fetch: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => ({ reply: 'Halo <script>alert(1)</script>\nKe Solo' }) };
    }
  });
  vm.runInContext(source('utils.js') + '\nthis.utils={escapeHtml,formatRp,isValidCoordinate,isValidLatitude,isValidLongitude,haversine,calcTransportFare};', ctx);
  vm.runInContext(source('ai.js') + '\nthis.ai={generateAiReply,handleSend,toggleChat};', ctx);
  return { ctx, requests, ids, ai: ctx.ai, utils: ctx.utils };
}

test('escapeHtml always encodes markup characters', () => {
  const h = harness();
  const result = h.utils.escapeHtml('<script a="1">&</script>');
  assert.equal(result, '&lt;script a=&quot;1&quot;&gt;&amp;&lt;/script&gt;');
  let seed = 41;
  const chars = ['<', '>', '&', '"', "'", 'a', 'Z', '7', ' '];
  for (let i = 0; i < 500; i++) {
    let text = '';
    for (let j = 0; j < 25; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      text += chars[seed % chars.length];
    }
    const safe = h.utils.escapeHtml(text);
    for (const c of ['<', '>', '"', "'"]) assert.ok(!safe.includes(c), safe);
  }
});
test('rupiah and coordinates helpers handle normal and edge cases', () => {
  const h = harness();
  assert.equal(h.utils.formatRp(3700), 'Rp 3.700');
  assert.equal(h.utils.formatRp(1200000), 'Rp 1.200.000');
  assert.equal(h.utils.isValidCoordinate(-7.57, 110.82), true);
  for (const v of [NaN, Infinity, -Infinity, null, undefined, '10', 999]) {
    assert.equal(h.utils.isValidCoordinate(v, 110), false);
  }
  assert.equal(h.utils.isValidLongitude(181), false);
});
test('flat and per-km transport fare calculations are consistent', () => {
  const h = harness();
  assert.equal(h.utils.calcTransportFare('bst').min, 3700);
  const result = h.utils.calcTransportFare('ojol', [-7.5, 110.8], [-7.6, 110.8]);
  assert.ok(result.min > 0 && result.max >= result.min);
  assert.equal(h.utils.calcTransportFare('missing'), null);
});
test('chat template has greeting, transport, categories and no-match fallbacks', () => {
  const h = harness();
  for (const pair of [
    ['halo', 'Halo'], ['bst', '3.700'], ['krl', '8.000'], ['ojol', '2.000'],
    ['wisata kuliner', 'Pasar Gede'], ['rekomendasi wisata', 'Museum'],
    ['arsitektur quantum vacuum', 'Maaf']
  ]) assert.ok(h.ai.generateAiReply(pair[0]).includes(pair[1]), pair[0]);
});
test('fallback escapes untrusted destination names', () => {
  const h = harness();
  h.ctx.DEST.push({ id: 5, name: '<img src=x>', desc: 'kuliner', category: 'Kuliner', tags: [] });
  assert.ok(!h.ai.generateAiReply('kuliner').includes('<img src='));
});
test('fallback does not invent free entry fees', () => {
  const h = harness();
  assert.ok(h.ai.generateAiReply('keraton kasunanan').includes('Belum tersedia'));
});
test('chat calls API and sanitizes untrusted reply HTML', async () => {
  const h = harness();
  h.ids.get('aiChatInput').value = '<script>danger</script>';
  await h.ai.handleSend();
  assert.equal(h.requests.length, 1);
  assert.ok(h.ids.get('aiChatMessages').children[0].innerHTML.includes('&lt;script&gt;'));
  assert.ok(h.ids.get('aiChatMessages').children[1].innerHTML.includes('&lt;script&gt;'));
  assert.equal(vm.runInContext('aiHistory.length', h.ctx), 2);
  assert.equal(h.ids.get('aiChatSend').disabled, false);
});
test('chat truncates request and local history to 12 messages', async () => {
  const h = harness();
  for (let i = 0; i < 15; i++) {
    h.ids.get('aiChatInput').value = 'pesan ' + i;
    await h.ai.handleSend();
  }
  assert.equal(vm.runInContext('aiHistory.length', h.ctx), 12);
  const final = JSON.parse(h.requests[h.requests.length-1].options.body);
  assert.equal(final.history.length, 12);
  assert.equal(final.message, 'pesan 14');
});
test('offline chat falls back locally and restores send button', async () => {
  const h = harness();
  h.ctx.fetch = async () => { throw new Error('offline'); };
  h.ids.get('aiChatInput').value = 'ada bst?';
  await h.ai.handleSend();
  assert.ok(h.ids.get('aiChatMessages').children[1].innerHTML.includes('3.700'));
  assert.equal(h.ids.get('aiChatSend').disabled, false);
});
test('concurrent chat send does not duplicate pending request', async () => {
  const h = harness();
  let finish;
  h.ctx.fetch = async (url, options) => {
    h.requests.push({ url, options });
    return new Promise(resolve => { finish = resolve; });
  };
  h.ids.get('aiChatInput').value = 'Halo';
  const first = h.ai.handleSend();
  assert.equal(h.ids.get('aiChatSend').disabled, true);
  h.ids.get('aiChatInput').value = 'Another';
  await h.ai.handleSend();
  assert.equal(h.requests.length, 1);
  finish({ ok: true, json: async () => ({ reply: 'Halo balik' }) });
  await first;
  assert.equal(h.ids.get('aiChatSend').disabled, false);
});

test('chat opens, focuses input and toggles closed',()=>{
  const h=harness();
  h.ai.toggleChat();
  assert.equal(h.ids.get('aiChatContainer').classList.contains('active'),true);
  assert.equal(h.ids.get('aiChatInput').focused,true);
  assert.equal(h.ids.get('aiChatMessages').children.length,2);
  h.ai.toggleChat();
  assert.equal(h.ids.get('aiChatContainer').classList.contains('active'),false);
});
test('history boundary remains <=12 for arbitrary numbers of turns',async()=>{
  for(const count of [1,2,5,6,7,12,20]){
    const h=harness();
    for(let i=0;i<count;i++){
      h.ids.get('aiChatInput').value='Turn '+i;
      await h.ai.handleSend();
      const payload=JSON.parse(h.requests.at(-1).options.body);
      assert.ok(payload.history.length<=12);
      assert.equal(h.ids.get('aiChatInput').value,'');
    }
  }
});

test('fallback coverage across repeated transport, greeting and category queries',()=>{
  const h=harness();
  for(let i=0;i<100;i++){
    for(const [q,expected] of [['halo','Halo'],['bst','3.700'],['krl','8.000'],['wisata kuliner','Pasar Gede']]){
      assert.ok(h.ai.generateAiReply(q+' '.repeat(i%5)).includes(expected));
    }
  }
});
