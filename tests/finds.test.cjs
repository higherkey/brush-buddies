const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// The module reads the page's storage, so load it the way a browser would.
function open(data = {}) {
  const window = { localStorage: { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../finds.js'), 'utf8'), { window });
  return { finds: window.BB_FINDS, data };
}
const plain = value => JSON.parse(JSON.stringify(value));
const entry = (t, extra = {}) => ({ s: 'sunny-shore-crab', b: 'cat', t, ...extra });

test('finds are kept per profile and the first local record wins', () => {
  const { finds, data } = open();
  finds.record('', 'adventure:1', entry(10, { p: 'Sunny Shore', h: 'picked' }));
  finds.record('', 'adventure:1', entry(99));
  finds.record('user:kid', 'adventure:2', entry(20));
  assert.deepEqual(plain(finds.load('')), { 'adventure:1': entry(10, { p: 'Sunny Shore', h: 'picked' }) });
  assert.deepEqual(Object.keys(finds.load('user:kid')), ['adventure:2']);
  assert.ok(data[finds.KEY + ':user:kid']);
});

test('the account fills gaps with its saved time and never replaces a local record', () => {
  const { finds } = open();
  const events = ['adventure:1', 'adventure:2', 'brush:3', 'achievement:fox'].map(session_id =>
    ({ session_id, buddy_id: 'cat', sticker_id: 'sunny-shore-crab', created_at: '2026-12-01T00:00:00Z' }));
  const saved = finds.fromAccount(events);
  assert.deepEqual(Object.keys(saved), ['adventure:1', 'adventure:2']);
  assert.equal(saved['adventure:2'].saved, true);
  finds.record('', 'adventure:1', entry(10, { h: 'picked' }));
  finds.merge('', saved);
  assert.equal(finds.load('')['adventure:1'].t, 10);
  assert.equal(finds.load('')['adventure:2'].saved, true);
  finds.record('', 'adventure:2', entry(30));
  assert.equal(finds.load('')['adventure:2'].saved, undefined);
  assert.deepEqual(plain(finds.fromAccount([{ session_id: 'x', buddy_id: 'cat', sticker_id: 'a' }])), {});
});

test('the first find is unknown while any find has no record', () => {
  const { finds } = open();
  const log = { a: entry(20), b: entry(10), c: { ...entry(5), s: 'other' } };
  const journal = { stickers: { 'sunny-shore-crab': 3 }, kept: { cat: { 'sunny-shore-crab': 2 } } };
  const some = finds.summarize('sunny-shore-crab', journal, log);
  assert.equal(some.first, null);
  assert.equal(some.undated, 1);
  assert.equal(some.unknownFinder, 1);
  assert.deepEqual(plain(some.history.map(e => e.t)), [20, 10]);
  journal.stickers['sunny-shore-crab'] = 2;
  assert.equal(finds.summarize('sunny-shore-crab', journal, log).first.t, 10);
  assert.equal(finds.summarize('sunny-shore-crab', { stickers: {} }, log).history.length, 0);
});

test('a long log keeps the newest finds and the first of each treasure', () => {
  const { finds } = open();
  const log = { old: { ...entry(1), s: 'rare-star' }, a: entry(2), b: entry(3), c: entry(4), d: entry(5) };
  assert.deepEqual(Object.keys(finds.trim(log, 3)).sort(), ['a', 'd', 'old']);
});

test('damaged records and blocked storage are ignored', () => {
  const { finds } = open({ brushBuddiesFindsV1: 'not json' });
  assert.deepEqual(plain(finds.load('')), {});
  assert.deepEqual(plain(finds.clean({ a: entry(-1), b: { s: '<x>', b: 'cat', t: 1 }, c: null })), {});
  const window = { localStorage: { getItem: () => { throw new Error('blocked'); }, setItem: () => {} } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../finds.js'), 'utf8'), { window });
  window.BB_FINDS.record('', 'adventure:1', entry(1));
});
