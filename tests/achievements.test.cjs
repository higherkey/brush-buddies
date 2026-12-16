const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const achievements = require('../achievements.js');
const buddies = require('../buddies.js');

test('every non-starter has one distinct discovery and all treasure rules point to in-game stickers', () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../adventure-data.js'), 'utf8'), context);
  const { shared, homes } = context.window.BB_ADVENTURE_DATA;
  const stickers = new Set([...shared, ...Object.values(homes)].flatMap(place => place.stickers.map(sticker => sticker.id)));
  assert.deepEqual(achievements.rules.map(rule => rule.id).sort(), buddies.catalog
    .filter(buddy => !buddies.starters.includes(buddy.id)).map(buddy => buddy.id).sort());
  const hooks = new Set();
  for (const rule of achievements.rules) {
    assert.ok(rule.hint);
    if (rule.host) assert.ok(buddies.get(rule.host));
    if (rule.action) {
      assert.equal(hooks.has(rule.action), false);
      hooks.add(rule.action);
    }
    if (rule.sticker) {
      assert.ok(stickers.has(rule.sticker), rule.sticker);
      assert.ok(rule.story.includes(buddies.nickname(rule.id)), rule.id);
    }
  }
});

test('milestones and collectibles require their own evidence', () => {
  for (const [brushes, count] of [[0, 0], [1, 0], [2, 1], [7, 1], [8, 2], [19, 2], [20, 3], [40, 4]]) {
    const result = achievements.earned({ brushes }, { 'home-cat-yarn': 1 });
    assert.equal(result.filter(rule => rule.metric === 'brushes').length, count);
    assert.ok(result.some(rule => rule.id === 'mouse'));
    assert.equal(result.some(rule => rule.id === 'duck'), false);
  }
});

test('trail encounters require the right host, distance, and special conditions', () => {
  const unlocked = id => id === 'butterfly';
  assert.equal(achievements.encounter('bunny', .24, unlocked, {}), undefined);
  assert.equal(achievements.encounter('bunny', .25, unlocked, {}).id, 'frog');
  assert.equal(achievements.encounter('cat', .60, unlocked, {}).id, 'raccoon');
  assert.equal(achievements.encounter('owl', .55, unlocked, { dark: false }), undefined);
  assert.equal(achievements.encounter('owl', .55, unlocked, { dark: true }).id, 'bat');
  assert.equal(achievements.encounter('bear', .80, id => id === 'beaver', { rest: true }).id, 'snail');
});

test('a trip hides at most one friend, and no host has more than two', () => {
  const hosts = {};
  for (const rule of achievements.rules.filter(rule => rule.host)) hosts[rule.host] = (hosts[rule.host] || 0) + 1;
  assert.ok(Object.values(hosts).every(count => count <= 2));
  let found = 0;
  for (let i = 0; i < 400; i++) {
    const seen = new Set();
    for (const at of [.1, .3, .5, .7, .9]) {
      const rule = achievements.encounter('bunny', at, () => false, {}, 'trip' + i);
      if (rule) seen.add(rule.id);
    }
    assert.ok(seen.size <= 1);
    found += seen.size;
  }
  assert.ok(found > 0 && found < 400);
  assert.ok(achievements.rules.some(rule => rule.secret) && achievements.rules.some(rule => !rule.secret));
  assert.ok(achievements.get('crocodile').origin);
});


test('collecting Freddie cannot reveal Flutter until a new trip', () => {
  const found = new Set();
  const unlocked = id => found.has(id);
  const encounter = achievements.createTripEncounter('bunny', unlocked, 'trip1');
  assert.equal(encounter(.15, {}), undefined);
  assert.equal(encounter(.25, {}).id, 'frog');
  found.add('frog');
  assert.equal(encounter(.25, {}), undefined);
  assert.equal(encounter(.9, {}), undefined);
  // A later trip can choose from the updated collection.
  const nextEncounter = achievements.createTripEncounter('bunny', unlocked, 'trip2');
  assert.equal(nextEncounter(.25, {}).id, 'butterfly');
});

test('a gated friend stays selected while the trip waits for its condition', () => {
  const found = new Set();
  const unlocked = id => found.has(id);
  const encounter = achievements.createTripEncounter('owl', unlocked, 'trip3');
  assert.equal(encounter(.8, { dark: false }), undefined);
  assert.equal(encounter(.8, { dark: true }).id, 'bat');
  assert.equal(encounter(.8, { dark: false }), undefined);
  assert.equal(encounter(.8, { dark: true }).id, 'bat');
});
