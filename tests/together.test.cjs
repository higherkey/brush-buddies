const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../together-core.js');
const buddies = require('../buddies.js');
const { materialize } = require('../account-progress.js');

const state = () => ({ t: 'state', session: '3f2b8c1a-9d4e-4b7a-8f10-2a6c5e9d0b13', phase: 'running', pausedFrom: 'running', stage: 1, left: [0, 12], brk: 0, elapsed: 48,
  stages: [{ s: 30, i: '🌸', d: 'top' }, { s: 30, i: '👅', d: '' }], party: ['cat', 'bunny'] });

test('join codes are four of the twelve pictures', () => {
  assert.equal(core.CODE_ANIMALS.length, 12);
  assert.ok(core.CODE_ANIMALS.every(id => buddies.get(id)));
  for (let i = 0; i < 200; i++) assert.ok(core.isCode(core.randomCode()));
  assert.deepEqual(core.picturesFor('abcl'), ['cat', 'dog', 'bunny', 'whale']);
  assert.equal(['cat', 'dog', 'bunny', 'whale'].map(core.letterFor).join(''), 'abcl');
  assert.equal(core.joinCode('?join=abcl'), 'abcl');
  for (const bad of ['', '?join=abc', '?join=abcz', '?join=abcde', '?join=ab%2Fc']) assert.equal(core.joinCode(bad), null);
});

test('only timer fields and animal names are relayed, never words a parent typed', () => {
  const message = state();
  message.childName = 'Sam';
  message.stages[1] = { s: 30, i: 'Sam', d: 'Sam’s teeth', name: 'Sam’s teeth', tip: 'Hi Sam' };
  const clean = core.cleanState(message);
  assert.doesNotMatch(JSON.stringify(clean), /Sam/);
  assert.deepEqual(clean.stages[1], { s: 30, i: '✨', d: '' });
  assert.equal(core.cleanState(state()).stages[0].i, '🌸');
  for (const broken of [{ phase: 'hacked' }, { left: [1] }, { stage: 2 }, { session: '<x>' }, { session: 'a-typed-name' }, { party: ['../x'] }, { stages: [] }, { elapsed: -1 }]) {
    assert.equal(core.cleanState({ ...state(), ...broken }), null, JSON.stringify(broken));
  }
  assert.deepEqual(core.cleanGuest({ t: 'hello', buddy: 'fox', name: 'Sam' }), { t: 'hello', buddy: 'fox' });
  assert.equal(core.cleanGuest({ t: 'hello', buddy: 'Sam Smith' }), null);
  assert.equal(core.cleanGuest(state()), null, 'a joined phone cannot drive the timer');
});

test('badges need company, and the secret ones need particular friends', () => {
  const habitat = id => buddies.get(id).habitat;
  const earned = party => core.earnedBadges(party, habitat).map(badge => badge.id.replace('together-', ''));
  assert.deepEqual(earned(['cat']), []);
  assert.deepEqual(earned(['lion', 'tiger']), ['pals']);
  assert.deepEqual(earned(['cat', 'bunny']), ['pals', 'ribbon']);
  assert.deepEqual(earned(['fox', 'dog']), ['pals', 'shadows']);
  assert.deepEqual(earned(['mouse', 'cat']), ['pals', 'blanket']);
  assert.deepEqual(earned(['lion', 'lion']), ['pals', 'mirror']);
  assert.deepEqual(earned(['penguin', 'whale']), ['pals', 'splash']);
  assert.deepEqual(earned(['lion', 'tiger', 'panda']), ['pals', 'parade']);
});

test('badges are granted once, sync with the profile and never count as brushes or visits', () => {
  const store = new Map();
  global.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  try {
    const grants = buddies.grantBadges(['together-pals', 'together-pals', 'nope'], 'cat', '');
    assert.deepEqual(grants, [{ id: 'together-pals', creditId: 'achievement:together-pals' }]);
    assert.deepEqual(buddies.grantBadges(['together-pals'], 'cat', ''), []);
    const collection = buddies.load();
    assert.ok(buddies.hasBadge('together-pals', collection));
    assert.equal(buddies.metrics(collection, {}).brushes, 0);
    const synced = materialize({ collection: { visits: {}, completed: [], credits: {} }, journal: { stickers: {}, sessions: 0, last: '' } },
      [{ session_id: grants[0].creditId, buddy_id: 'cat', sticker_id: grants[0].id }]);
    assert.ok(buddies.hasBadge('together-pals', synced.collection));
    assert.deepEqual(synced.collection.visits, {});
    assert.deepEqual(synced.journal.stickers, {});
  } finally {
    delete global.localStorage;
  }
});
