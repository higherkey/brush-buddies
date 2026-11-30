const test = require('node:test');
const assert = require('node:assert/strict');
const rarity = require('../rarity.js');

const page = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
const tierOf = id => ({ a: 'common', b: 'common', c: 'uncommon', d: 'rare', star: 'legendary' })[id];
const seq = values => { let i = 0; return () => values[i++ % values.length]; };

test('tiers run from common to legendary and pages rise in rarity', () => {
  assert.deepEqual(rarity.TIERS.map(t => t.id), ['common', 'uncommon', 'rare', 'legendary']);
  assert.deepEqual([0, 1, 2, 3, 4].map(rarity.tierAt), ['common', 'common', 'uncommon', 'rare', 'rare']);
});

test('three different treasures, one of them new while the page has new ones', () => {
  for (let run = 0; run < 200; run++) {
    const found = { a: 1, b: 1, c: 1 };
    const offers = rarity.offers(page, found, tierOf, { id: 'star' });
    assert.equal(offers.length, 3);
    assert.equal(new Set(offers.map(o => o.id)).size, 3);
    assert.ok(offers.some(o => o.id === 'd'), 'the last missing sticker is always offered');
  }
});

test('a legendary find is a small chance, not a sure thing', () => {
  const never = rarity.offers(page, {}, tierOf, { id: 'star' }, seq([0.5]));
  assert.ok(!never.some(o => o.id === 'star'));
  const lucky = rarity.offers(page, {}, tierOf, { id: 'star' }, seq([0.1, 0.01, 0.5, 0.9]));
  assert.ok(lucky.some(o => o.id === 'star'));
});

test('common treasures come up more often than rare ones', () => {
  const counts = { a: 0, d: 0 };
  for (let run = 0; run < 2000; run++) {
    for (const o of rarity.offers(page, { a: 1, b: 1, c: 1, d: 1 }, tierOf, null).slice(0, 1)) if (o.id in counts) counts[o.id]++;
  }
  assert.ok(counts.a > counts.d * 2);
});

test('small pages offer what they have without repeats', () => {
  assert.deepEqual(rarity.offers([{ id: 'a' }, { id: 'a' }], {}, tierOf, null).map(o => o.id), ['a']);
});
