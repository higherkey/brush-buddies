/* When, who and how each treasure was collected. Kept apart from the journal so
   saved accounts and older copies of the app read the journal unchanged.
   { creditId: { s: sticker, b: buddy, t: time, p?: place, h?: how, saved?: true } }
   "saved" means the time is when the account stored the trip, not a time this
   device saw. Anything not recorded here is unknown; nothing is guessed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => root.localStorage);
  else root.BB_FINDS = factory(() => root.localStorage);
}(typeof window !== 'undefined' ? window : globalThis, function (storage) {
  'use strict';

  const KEY = 'brushBuddiesFindsV1';
  const LIMIT = 2000;
  const HOW = ['picked', 'story', 'found'];
  const key = scope => KEY + (scope ? ':' + scope : '');

  function clean(value) {
    const log = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return log;
    for (const [id, e] of Object.entries(value)) {
      if (!id || id.length > 200 || id === '__proto__' || !e || typeof e !== 'object') continue;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.s) || !/^[a-z]+(?:-[a-z]+)*$/.test(e.b)) continue;
      if (!Number.isSafeInteger(e.t) || e.t <= 0 || e.t > 8640000000000000) continue;
      log[id] = { s: e.s, b: e.b, t: e.t };
      if (typeof e.p === 'string' && e.p && e.p.length <= 80) log[id].p = e.p;
      if (HOW.includes(e.h)) log[id].h = e.h;
      if (e.saved === true) log[id].saved = true;
    }
    return log;
  }

  // A time this device saw always beats the account's saved time.
  function combine(log, extra) {
    const out = { ...log };
    for (const [id, e] of Object.entries(clean(extra))) {
      if (!out[id] || (out[id].saved && !e.saved)) out[id] = e;
    }
    return out;
  }

  // Keeps the newest finds, and always the first of each treasure.
  function trim(log, limit = LIMIT) {
    const entries = Object.entries(log).sort((a, b) => a[1].t - b[1].t);
    if (entries.length <= limit) return log;
    const seen = new Set(), extra = [];
    for (const [id, e] of entries) {
      if (seen.has(e.s)) extra.push(id);
      else seen.add(e.s);
    }
    const out = { ...log };
    extra.slice(0, entries.length - limit).forEach(id => { delete out[id]; });
    return out;
  }

  function load(scope) {
    try { return clean(JSON.parse(storage().getItem(key(scope)) || '{}')); } catch (_) { return {}; }
  }

  // History is a bonus: a full or blocked storage never stops a reward.
  function merge(scope, extra) {
    try {
      const log = load(scope), next = trim(combine(log, extra));
      if (JSON.stringify(next) !== JSON.stringify(log)) storage().setItem(key(scope), JSON.stringify(next));
    } catch (_) {}
  }

  const record = (scope, creditId, entry) => merge(scope, { [creditId]: entry });

  // Trips the account already holds: who and which treasure, plus when it was saved.
  function fromAccount(events) {
    const log = {};
    for (const event of Array.isArray(events) ? events : []) {
      const id = event?.session_id;
      if (typeof id !== 'string' || /^(?:simple|brush|achievement):/.test(id)) continue;
      log[id] = { s: event.sticker_id, b: event.buddy_id, t: Date.parse(event.created_at), saved: true };
    }
    return clean(log);
  }

  /* One treasure's story. count and kept come from the journal, which also
     counts finds made before anyone wrote down the time. */
  function summarize(stickerId, journal, log) {
    const count = journal?.stickers?.[stickerId] || 0;
    const finders = Object.entries(journal?.kept || {})
      .map(([buddy, items]) => ({ buddy, times: items?.[stickerId] || 0 }))
      .filter(f => f.times > 0).sort((a, b) => b.times - a.times);
    const history = count ? Object.values(log || {}).filter(e => e.s === stickerId).sort((a, b) => b.t - a.t) : [];
    const undated = Math.max(0, count - history.length);
    return {
      count, finders, history, undated,
      unknownFinder: Math.max(0, count - finders.reduce((sum, f) => sum + f.times, 0)),
      // With any undated find, the oldest dated one may not be the first.
      first: history.length && !undated ? history[history.length - 1] : null
    };
  }

  return { KEY, LIMIT, clean, combine, trim, load, merge, record, fromAccount, summarize };
}));
