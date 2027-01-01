/* Brushing together: the join code, the messages phones exchange, and the badges.
   Pure functions, shared by the app, the sync relay (sync/worker.js) and the tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BB_TOGETHER_CORE = factory();
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // The join code is four pictures out of twelve, sent as the letters a to l.
  const CODE_ANIMALS = Object.freeze(['cat', 'dog', 'bunny', 'fox', 'penguin', 'lion',
    'frog', 'owl', 'elephant', 'octopus', 'turtle', 'whale']);
  const LETTERS = 'abcdefghijkl';
  const CODE_LENGTH = 4;
  const MAX_FRIENDS = 4;
  const PHASES = Object.freeze(['ready', 'running', 'break', 'paused', 'motion-wait', 'motion-paused', 'done']);
  const DEFAULT_STAGE_IDS = Object.freeze(['top', 'bottom', 'front', 'tongue']);

  const isCode = value => typeof value === 'string' && /^[a-l]{4}$/.test(value);
  const randomCode = (rand = Math.random) =>
    Array.from({ length: CODE_LENGTH }, () => LETTERS[Math.floor(rand() * LETTERS.length)]).join('');
  const picturesFor = code => isCode(code) ? [...code].map(letter => CODE_ANIMALS[LETTERS.indexOf(letter)]) : [];
  const letterFor = animal => LETTERS[CODE_ANIMALS.indexOf(animal)] || '';
  function joinCode(search) {
    const code = new URLSearchParams(search || '').get('join');
    return isCode(code) ? code : null;
  }

  const whole = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
  const buddyId = value => typeof value === 'string' && /^[a-z-]{1,32}$/.test(value) ? value : null;
  // Stage icons can be typed by a parent, so only emoji are passed on; no words ever leave the phone.
  const icon = value => typeof value === 'string' && value.length <= 16 &&
    /^(?:\p{Extended_Pictographic}|[\uFE0F\u200D]|\p{Emoji_Modifier})+$/u.test(value) ? value : '✨';

  // What the main phone tells the others. Rebuilt field by field so nothing extra is relayed.
  function cleanState(message) {
    if (!message || message.t !== 'state') return null;
    const { session, phase, pausedFrom, stage, left, brk, elapsed, stages, party } = message;
    // The app's session ids are random UUIDs; anything else could carry typed words.
    if (typeof session !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(session)) return null;
    if (!PHASES.includes(phase)) return null;
    if (!Array.isArray(stages) || !stages.length || stages.length > 40) return null;
    if (!Array.isArray(left) || left.length !== stages.length || !left.every(n => whole(n, 180))) return null;
    if (!whole(stage, stages.length - 1) || !whole(brk, 180) || !whole(elapsed, 36000)) return null;
    if (!stages.every(s => s && whole(s.s, 180) && s.s >= 5)) return null;
    if (!Array.isArray(party) || party.length > MAX_FRIENDS + 1 || !party.every(buddyId)) return null;
    return {
      t: 'state', session, phase, pausedFrom: pausedFrom === 'break' ? 'break' : 'running', stage,
      left: [...left], brk, elapsed,
      stages: stages.map(s => ({ s: s.s, i: icon(s.i), d: DEFAULT_STAGE_IDS.includes(s.d) ? s.d : '' })),
      party: [...party]
    };
  }

  // All a joining phone may say: which animal it is. It repeats this as its sign of life.
  function cleanGuest(message) {
    if (message?.t === 'hello' && buddyId(message.buddy)) return { t: 'hello', buddy: message.buddy };
    return null;
  }

  // Badges are kept with the profile's other achievements. Secret ones are Easter eggs.
  const WATER = ['ocean', 'shore', 'wetland', 'polar'];
  const has = (...ids) => party => ids.every(id => party.includes(id));
  const BADGES = Object.freeze([
    { id: 'together-pals', emoji: '🤝', name: 'Paw Pals', hint: 'Brush with a friend on another phone.', cheer: 'Paw Pals! You brushed together.', test: party => party.length >= 2 },
    { id: 'together-parade', emoji: '🎉', name: 'Paw Parade', hint: 'Three or more friends brushing at once.', cheer: 'Paw Parade! What a crowd of clean teeth.', test: party => party.length >= 3 },
    { id: 'together-ribbon', emoji: '🎀', name: 'Ribbon Club', secret: true, cheer: 'Secret found: Tobee and Bubbles start a Ribbon Club!', test: has('cat', 'bunny') },
    { id: 'together-shadows', emoji: '🍂', name: 'Two Shadows', secret: true, cheer: 'Secret found: Scout and Finn make two shadows!', test: has('dog', 'fox') },
    { id: 'together-blanket', emoji: '🧶', name: 'Blanket Buddies', secret: true, cheer: 'Secret found: Tobee and Milo share the little blanket!', test: has('cat', 'mouse') },
    { id: 'together-mirror', emoji: '🪞', name: 'Mirror Match', secret: true, cheer: 'Secret found: two of the same buddy! Mirror, mirror!', test: party => new Set(party).size < party.length },
    { id: 'together-splash', emoji: '🫧', name: 'Splash Party', secret: true, cheer: 'Secret found: a splash party of water friends!', test: (party, habitatOf) => party.filter(id => WATER.includes(habitatOf(id))).length >= 2 }
  ].map(Object.freeze));
  const earnedBadges = (party, habitatOf = () => '') =>
    party.length < 2 ? [] : BADGES.filter(badge => badge.test(party, habitatOf));

  return { CODE_ANIMALS, CODE_LENGTH, MAX_FRIENDS, DEFAULT_STAGE_IDS, BADGES, isCode, randomCode, picturesFor, letterFor, joinCode,
    buddyId, cleanState, cleanGuest, earnedBadges };
}));
