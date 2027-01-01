/* Adventure Mode: turns a brushing session into a short trip.
   app.js stays in charge of the timer; this file only listens to its
   bb:render, bb:reset and bb:finish events and draws on top. */
(() => {
  "use strict";

  const DATA = window.BB_ADVENTURE_DATA;
  const COLLECTION = window.BB_BUDDIES;
  const STORIES = window.BB_STORYBOOK;
  const ACHIEVEMENTS = window.BB_ACHIEVEMENTS;
  const RARITY = window.BB_RARITY;
  const FINDS = window.BB_FINDS;
  if (!DATA) return;

  const KEY = "brushBuddiesAdventureV1";
  const storageKey = (scope = window.BB_PROFILE_SCOPE) => KEY + (scope ? ':' + scope : '');
  const HOME_CHANCE = 0.25;
  const RARE_CHANCE = 0.1;
  const RARE = Object.freeze({ id: "rare-star", emoji: "🌟", name: "Shooting Star" });
  const destinations = new Map();
  [...DATA.shared, ...Object.values(DATA.homes), ...(COLLECTION ? COLLECTION.catalog.map(a => COLLECTION.home(a.id)) : [])].forEach(d => {
    const existing = destinations.get(d.id);
    destinations.set(d.id, existing ? { ...existing, stickers: [...existing.stickers, ...d.stickers] } : d); // Preserve named home metadata; keep previously earned legacy stickers.
  });
  const ALL = [...destinations.values()];
  // Every sticker has a rarity tier; the Shooting Star is the one legendary find.
  const stickerInfo = new Map([[RARE.id, { ...RARE, rarity: "legendary" }]]);
  ALL.forEach(d => d.stickers.forEach((st, index) => {
    if (!stickerInfo.has(st.id)) stickerInfo.set(st.id, { ...st, rarity: RARITY ? RARITY.tierAt(index) : "common" });
  }));
  const rarityOf = id => stickerInfo.get(id)?.rarity || "common";
  const FIND_KEY = "brushBuddiesPendingFindV1";
  const findKey = scope => FIND_KEY + (scope ? ':' + scope : '');

  const $ = id => document.getElementById(id);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function emptyStore() {
    return { v: 1, stickers: {}, sessions: 0, last: "", kept: {} };
  }

  // Journal progress lives under its own key so "Reset settings" never wipes it.
  function loadStore(scope = window.BB_PROFILE_SCOPE) {
    try {
      const v = JSON.parse(localStorage.getItem(storageKey(scope)) || "{}");
      const out = emptyStore();
      if (v && typeof v.stickers === "object" && v.stickers) {
        for (const [id, n] of Object.entries(v.stickers)) {
          if (Number.isInteger(n) && n > 0) out.stickers[id] = n;
        }
      }
      if (Number.isInteger(v?.sessions) && v.sessions > 0) out.sessions = v.sessions;
      // kept: the treasures each buddy chose for their own collection, { buddyId: { stickerId: count } }.
      if (v && typeof v.kept === "object" && v.kept && !Array.isArray(v.kept)) {
        for (const [buddy, items] of Object.entries(v.kept)) {
          if (!/^[a-z]+(?:-[a-z]+)*$/.test(buddy) || !items || typeof items !== "object") continue;
          for (const [id, n] of Object.entries(items)) {
            if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && Number.isSafeInteger(n) && n > 0) (out.kept[buddy] ||= {})[id] = n;
          }
        }
      }
      if (typeof v?.last === "string") out.last = v.last;
      return out;
    } catch {
      return emptyStore();
    }
  }

  let store = loadStore();
  let trip = null; // { dest, started, spokenStage, restKey, awarded }
  let treasureTimer = null;
  let pendingTreasure = null; // shown when Adventure Mode is next on screen
  let lastAwardStory = null;
  let lastDiscovery = null;
  let readerTicket = 0;
  const rewardedSessions = new Set();
  let activeEncounter, tripEncounter, displayedScope;
  let pendingPick = null; // the three treasures waiting for a choice

  function loadFind(scope = window.BB_PROFILE_SCOPE || "") {
    try {
      const v = JSON.parse(localStorage.getItem(findKey(scope)) || "null");
      if (v && typeof v.creditId === "string" && v.scope === scope && COLLECTION?.get(v.buddy) && Array.isArray(v.offers) &&
        v.offers.length && v.offers.every(o => o && stickerInfo.has(o.id))) {
        return { ...v, offers: v.offers.map(o => stickerInfo.get(o.id)) };
      }
    } catch {}
    return null;
  }

  function saveFind(scope, find) {
    try {
      if (find) localStorage.setItem(findKey(scope), JSON.stringify({ ...find, offers: find.offers.map(o => ({ id: o.id })) }));
      else localStorage.removeItem(findKey(scope));
    } catch {}
  }

  function persist(scope = window.BB_PROFILE_SCOPE) {
    try {
      localStorage.setItem(storageKey(scope), JSON.stringify(store));
    } catch {}
  }

  function api() {
    return window.BrushBuddies;
  }

  function firstName(s) {
    return COLLECTION?.nickname(s.buddy) || String(s.buddyName || "Buddy").split(" ")[0];
  }

  function fill(line, s) {
    return line.replace(/\{buddy\}/g, firstName(s)).replace(/\{place\}/g, trip.dest.name);
  }

  function chooseDestination(buddy) {
    if (COLLECTION) {
      if (STORIES) return STORIES.destinationFor(buddy, COLLECTION.load().visits[buddy] || 0);
      const animal = COLLECTION.get(buddy);
      const home = { ...COLLECTION.home(buddy), habitat: animal.habitat };
      if (COLLECTION.homeUnlocked(buddy)) return home;
      const routes = { cottage: 'Garden Brook', meadow: 'Clover Creek', eucalyptus: 'Gumtree Gully', forest: 'Woodland Creek', bamboo: 'Bamboo Brook', polar: 'Ice Floe Crossing', savanna: 'Savanna Stream', wetland: 'Lily Lagoon', jungle: 'Rainforest River', rainbow: 'Rainbow Run', cave: 'Moonlit Creek', desert: 'Oasis Trail', mountain: 'Alpine Stream', ocean: 'Coral Crossing', shore: 'Tidepool Trail' };
      const index = COLLECTION.catalog.findIndex(a => a.id === buddy);
      return { ...home, stickers: DATA.shared[index % DATA.shared.length].stickers, id: "trail-" + buddy, name: routes[animal.habitat] };
    }
    const home = DATA.homes[buddy];
    if (home && home.id !== store.last && Math.random() < HOME_CHANCE) return home;
    const pool = DATA.shared.filter(d => d.id !== store.last);
    return pick(pool.length ? pool : DATA.shared);
  }

  function stopFor(index) {
    const stops = trip.dest.stops;
    return stops[index % stops.length];
  }

  function sessionStarted(s) {
    return s.phase === "running" || s.phase === "break" || s.sessionElapsed > 0;
  }

  function renderScene(s) {
    const scene = $("adv-scene");
    scene.dataset.scene = trip.dest.scene;
    scene.classList.toggle("resting", s.phase === "break" || (s.phase === "paused" && s.pausedFrom === "break"));

    const backdrop = $("adv-backdrop");
    if (window.BB_SCENE) window.BB_SCENE.render(s, trip.dest);
    else if (backdrop.dataset.dest !== trip.dest.id) {
      backdrop.dataset.dest = trip.dest.id;
      backdrop.replaceChildren(...trip.dest.backdrop.map((e, i) => {
        const span = document.createElement("span");
        span.className = "adv-deco deco-" + (i + 1);
        span.textContent = e;
        return span;
      }));
    }

    const stop = stopFor(s.stageIndex);
    $("adv-place").textContent = trip.dest.name + (s.storyText ? ' · ' + stop.name : '');
  }

  // Speak once per stage and once per break, keyed on what was already said,
  // so pausing, resuming or the camera helper never repeats a line.
  function narrate(s) {
    const say = s.storyText ? api()?.say : null;
    if (!say) return;
    if (s.phase === "break") {
      if (trip.restKey === s.stageIndex) return;
      trip.restKey = s.stageIndex;
      say(fill(pick(DATA.restLines), s));
    } else if (s.phase === "running" && trip.spokenStage !== s.stageIndex) {
      const first = trip.spokenStage === null && s.sessionElapsed === 0;
      trip.spokenStage = s.stageIndex;
      const stop = stopFor(s.stageIndex);
      const lead = first ? fill(pick(DATA.departLines), s) : stop.icon + " " + stop.name + "!";
      say(lead + (s.stage?.tip ? " " + s.stage.tip : ""));
    }
  }

  function onRender(e) {
    const s = e.detail;
    const on = s.experience === "adventure";
    if (displayedScope !== s.profileScope) {
      displayedScope = s.profileScope;
      $("unlock-status").textContent = "";
    }
    $("adv-scene").hidden = !on;
    $("adv-bar").hidden = !on;
    if (on) {
      if (!trip || trip.buddy !== s.buddy) trip = { dest: chooseDestination(s.buddy), buddy: s.buddy, started: false, spokenStage: null, restKey: null, awarded: false };
      const starting = !trip.started && sessionStarted(s);
      if (starting) {
        trip.started = true;
        $("adv-scene").classList.remove("departing");
        void $("adv-scene").offsetWidth; // restart the arrival animation
        $("adv-scene").classList.add("departing");
      }
      renderScene(s);
      renderEncounter(s);
      if (pendingPick && !treasureTimer) showPick();
      if (COLLECTION) {
        $("buddy-name").textContent = s.buddyName;
        const visiting = s.buddy === COLLECTION.daily();
        $('visitor-label').textContent = visiting ? "Today's visitor" : 'Your adventure buddy';
      }
      document.querySelectorAll(".zone").forEach((button, i) => {
        if (!button.dataset.baseLabel) button.dataset.baseLabel = button.getAttribute("aria-label");
        button.setAttribute("aria-label", button.dataset.baseLabel + (s.storyText ? " Stop: " + stopFor(i).name + "." : ""));
      });
      narrate(s);
      updateJournalBadge();
      if (pendingTreasure && !treasureTimer) showTreasure(pendingTreasure);
    } else {
      activeEncounter = null;
      document.querySelectorAll(".zone[data-base-label]").forEach(button => button.setAttribute("aria-label", button.dataset.baseLabel));
    }
    renderBuddyProgress();
  }

  function onReset() {
    clearTimeout(treasureTimer);
    treasureTimer = null;
    pendingTreasure = null;
    lastAwardStory = null;
    lastDiscovery = null;
    trip = null;
    tripEncounter = null;
    activeEncounter = null;
  }

  function renderBuddyProgress() {
    if (!COLLECTION || !ACHIEVEMENTS) return;
    const collection = COLLECTION.load();
    const total = COLLECTION.metrics(collection, loadStore()).brushes;
    const next = ACHIEVEMENTS.milestones.find(rule => !COLLECTION.unlocked(rule.id, collection));
    $("buddy-status").textContent = next
      ? 'Next buddy: ' + COLLECTION.get(next.id).name + ' · ' + total + '/' + next.goal + (next.goal === 1 ? ' brush' : ' brushes')
      : total + (total === 1 ? ' brush finished' : ' brushes finished');
  }

  function renderEncounter(s) {
    const button = $("trail-encounter");
    let rule;
    if (s.sessionElapsed > 0 && s.phase !== "done" && ACHIEVEMENTS && COLLECTION) {
      if (tripEncounter?.sessionId !== s.sessionId || tripEncounter?.scope !== s.profileScope) {
        tripEncounter = {
          sessionId: s.sessionId,
          scope: s.profileScope,
          buddy: s.buddy,
          visible: ACHIEVEMENTS.createTripEncounter(s.buddy, COLLECTION.unlocked, s.sessionId)
        };
      }
      if (tripEncounter.buddy === s.buddy) {
        rule = tripEncounter.visible(s.progress, {
          dark: document.documentElement.dataset.scheme === "dark",
          rest: s.phase === "paused" || s.phase === "break"
        });
      }
    }
    button.hidden = !rule;
    if (!rule) { activeEncounter = null; return; }
    if (activeEncounter?.rule !== rule) {
      button.querySelector("img").src = COLLECTION.art(rule.id);
      button.dataset.perch = String(ACHIEVEMENTS.rules.indexOf(rule) % 3);
    }
    activeEncounter = { rule, scope: s.profileScope };
  }

  function withRewardLock(work) {
    return navigator.locks ? navigator.locks.request(KEY, work) : Promise.resolve(work());
  }

  function grant(scope, rules) {
    if (!COLLECTION) return [];
    const grants = COLLECTION.grantAchievements(rules.map(rule => rule.id), scope);
    for (const { id, creditId } of grants) saveReward(scope, creditId, id, 'buddy-achievement');
    return grants.map(({ id }) => COLLECTION.get(id).name);
  }

  function earnFromProgress(scope) {
    if (!COLLECTION || !ACHIEVEMENTS) return [];
    const journal = loadStore(scope);
    const candidates = COLLECTION.inScope(scope, () =>
      ACHIEVEMENTS.earned(COLLECTION.metrics(COLLECTION.load(), journal), journal.stickers));
    return grant(scope, candidates);
  }

  function newFriends(names) {
    return names.length > 2 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(', ');
  }

  function celebrate(names, scope) {
    const s = api()?.snapshot();
    if (!s || s.profileScope !== scope) return;
    if (names.length) $("unlock-status").textContent = 'New ' + (names.length === 1 ? 'buddy' : 'buddies') + ' · ' + newFriends(names);
    renderBuddyProgress();
    if (s.experience === "adventure") renderEncounter(s);
    if (names.length && $("journal-dialog").open) openJournal();
  }

  function reconcileProgress() {
    const scope = window.BB_PROFILE_SCOPE || "";
    void withRewardLock(() => earnFromProgress(scope)).then(names => celebrate(names, scope));
  }

  function discover(rule, scope) {
    if (rule) void withRewardLock(() => grant(scope, [rule])).then(names => celebrate(names, scope));
  }

  function saveReward(scope, sessionId, buddyId, stickerId) {
    document.dispatchEvent(new CustomEvent('bb:reward', { detail: { session_id: sessionId, buddy_id: buddyId, sticker_id: stickerId, profile_scope: scope } }));
  }

  function award(dest, s) {
    store = loadStore(s.profileScope); // Profile scope captured before an asynchronous finish.
    // Reward the same item named in the newly unlocked story, then retain the usual sticker pool.
    const creditId = 'adventure:' + s.sessionId;
    if (COLLECTION && RARITY) {
      const visits = COLLECTION.inScope(s.profileScope, () => COLLECTION.load().visits[s.buddy] || 0);
      const story = STORIES?.unlockedAt(s.buddy, visits + 1).find(chapter => chapter.destinationId === dest.id);
      if (!story || !dest.stickers.some(st => st.name === story.goal)) {
        // Any other trip offers three treasures and the child keeps one for this buddy.
        const find = { creditId, buddy: s.buddy, scope: s.profileScope, destId: dest.id, place: dest.name,
          offers: RARITY.offers(dest.stickers.map(st => stickerInfo.get(st.id) || st), store.stickers, rarityOf, stickerInfo.get(RARE.id)) };
        saveFind(s.profileScope, find);
        return { pick: find };
      }
    }
    const progress = COLLECTION?.completeInScope(creditId, s.buddy, s.profileScope);
    if (COLLECTION && !progress) return null;
    const newStory = progress && STORIES?.unlockedAt(s.buddy, progress.visits)
      .find(chapter => chapter.destinationId === dest.id) || null;
    const storySticker = newStory && dest.stickers.find(st => st.name === newStory.goal);
    const missing = dest.stickers.filter(st => !store.stickers[st.id]);
    const sticker = storySticker || (Math.random() < RARE_CHANCE ? RARE : missing.length ? missing[0] : pick(dest.stickers));
    keep(s.buddy, sticker.id, dest.id);
    persist(s.profileScope);
    logFind(s.profileScope, creditId, s.buddy, sticker.id, dest.name, storySticker ? "story" : "found");
    saveReward(s.profileScope, creditId, s.buddy, sticker.id);
    return { sticker, count: store.stickers[sticker.id], newStory, buddyId: s.buddy, profileScope: s.profileScope };
  }

  function keep(buddy, stickerId, destId) {
    store.stickers[stickerId] = (store.stickers[stickerId] || 0) + 1;
    const kept = store.kept[buddy] ||= {};
    kept[stickerId] = (kept[stickerId] || 0) + 1;
    store.sessions += 1;
    store.last = destId;
  }

  // Written before the reward is saved, so the account's later time never replaces ours.
  function logFind(scope, creditId, buddy, stickerId, place, how) {
    FINDS?.record(scope, creditId, { s: stickerId, b: buddy, t: Date.now(), p: place, h: how });
  }

  // The child's choice finishes the trip: the visit, the sticker and the synced event all land together.
  async function choosePick(find, stickerId) {
    const sticker = find.offers.find(o => o.id === stickerId);
    if (!sticker) return;
    const found = await withRewardLock(() => {
      if (loadFind(find.scope)?.creditId !== find.creditId) return null;
      saveFind(find.scope, null);
      const progress = COLLECTION.completeInScope(find.creditId, find.buddy, find.scope);
      if (!progress) return null;
      store = loadStore(find.scope);
      keep(find.buddy, sticker.id, find.destId);
      persist(find.scope);
      logFind(find.scope, find.creditId, find.buddy, sticker.id, find.place || destinations.get(find.destId)?.name, "picked");
      const count = store.stickers[sticker.id];
      saveReward(find.scope, find.creditId, find.buddy, sticker.id);
      const unlocks = earnFromProgress(find.scope);
      store = loadStore();
      return { sticker, count, newStory: null, buddyId: find.buddy, profileScope: find.scope, picked: true, unlocks };
    });
    pendingPick = null;
    if ($("pick-dialog").open) $("pick-dialog").close();
    if (!found) return;
    celebrate(found.unlocks, found.profileScope);
    updateJournalBadge();
    if ($("journal-dialog").open) openJournal();
    showTreasure(found);
  }

  function showPick() {
    const s = api()?.snapshot();
    const find = pendingPick;
    if (!find || !s || s.experience !== "adventure" || find.scope !== (s.profileScope || "") || $("pick-dialog").open ||
      $("treasure-dialog").open || s.phase === "running" || s.phase === "break") return;
    const name = COLLECTION.nickname(find.buddy);
    $("pick-title").textContent = "Pick a treasure for " + name;
    $("pick-intro").textContent = "Choose one to keep in " + name + "’s collection.";
    $("pick-options").replaceChildren(...find.offers.map(item => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "pick-option rarity-" + item.rarity;
      const emoji = document.createElement("span");
      emoji.className = "pick-emoji";
      emoji.setAttribute("aria-hidden", "true");
      emoji.textContent = item.emoji;
      const label = document.createElement("strong");
      label.textContent = item.name;
      const tier = document.createElement("small");
      tier.className = "rarity-chip";
      tier.textContent = RARITY.tier(item.rarity).name;
      button.append(emoji, label, tier);
      if (!store.stickers[item.id]) {
        const fresh = document.createElement("small");
        fresh.className = "new-chip";
        fresh.textContent = "New";
        button.append(fresh);
      }
      button.addEventListener("click", () => void choosePick(find, item.id), { once: true });
      return button;
    }));
    $("pick-dialog").classList.toggle("animate", !s.calm);
    api()?.say(firstName(s) + " found three treasures!");
    $("pick-dialog").showModal();
  }

  function restorePick() {
    store = loadStore();
    pendingPick = loadFind();
    showPick();
  }

  function awardSimple(s) {
    const creditId = COLLECTION?.completeSimpleInScope(s.sessionId, s.buddy, s.profileScope);
    if (creditId) saveReward(s.profileScope, creditId, s.buddy, 'simple-brush');
  }

  // Redoing a stage or switching experiences after finishing can't earn a second reward.
  async function onFinish(e) {
    const s = e.detail;
    const adventure = s.experience === "adventure";
    if (rewardedSessions.has(s.sessionId) || (adventure && (!trip || trip.awarded))) return;
    rewardedSessions.add(s.sessionId);
    const finishedTrip = trip;
    if (adventure) finishedTrip.awarded = true;
    const { found, names } = await withRewardLock(() => {
      const found = adventure ? award(finishedTrip.dest, s) : awardSimple(s);
      return { found, names: earnFromProgress(s.profileScope) };
    });
    celebrate(names, s.profileScope);
    if (!adventure || !found) return;
    if (found.pick) {
      pendingPick = found.pick;
      clearTimeout(treasureTimer);
      treasureTimer = setTimeout(() => {
        treasureTimer = null;
        showPick();
      }, s.calm ? 300 : 1400);
      return;
    }
    found.unlocks = names;
    updateJournalBadge();
    if ($("journal-dialog").open) openJournal();
    if (trip !== finishedTrip) return;
    pendingTreasure = found;
    clearTimeout(treasureTimer);
    treasureTimer = setTimeout(() => {
      treasureTimer = null;
      showTreasure(pendingTreasure);
    }, s.calm ? 300 : 1400);
  }

  function showTreasure(found) {
    const s = api()?.snapshot();
    if (!found || !s || s.experience !== "adventure") return; // waits until Adventure Mode is back
    pendingTreasure = null;
    const { sticker, count } = found;
    lastAwardStory = found.newStory && found.profileScope === (window.BB_PROFILE_SCOPE || "") ? found.newStory : null;
    $("treasure-story").hidden = !lastAwardStory;
    lastDiscovery = found.profileScope === s.profileScope && ACHIEVEMENTS?.rules.find(rule => rule.sticker === sticker.id);
    $("treasure-discovery").hidden = !lastDiscovery;
    $("treasure-dialog").classList.toggle("animate", !s.calm);
    $("treasure-title").textContent = found.picked ? "Added to " + COLLECTION.nickname(found.buddyId) + "’s collection" : "You found a treasure!";
    $("treasure-emoji").textContent = sticker.emoji;
    $("treasure-name").textContent = sticker.name + (count > 1 ? " ×" + count : "");
    if (found.profileScope === s.profileScope && found.unlocks.length) {
      $("treasure-name").textContent += " · New friends: " + newFriends(found.unlocks);
    }
    $("treasure-dialog").classList.toggle("rare", sticker.id === RARE.id);
    api()?.say(found.picked ? firstName(s) + " kept the " + sticker.name + "!" : firstName(s) + " found a " + sticker.name + "!");
    api()?.tone(1318, 0.18, "triangle", 0.04);
    if (!$("treasure-dialog").open) $("treasure-dialog").showModal();
  }

  function stickerSlot(st) {
    const li = document.createElement("li");
    const n = store.stickers[st.id] || 0;
    const rarity = rarityOf(st.id);
    li.className = "sticker rarity-" + rarity + (n ? " found" : "");
    const tierName = RARITY ? RARITY.tier(rarity).name + " " : "";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sticker-button";
    button.textContent = n ? st.emoji : "?";
    button.setAttribute("aria-label", n ? tierName + st.name + (n > 1 ? ", found " + n + " times" : "") : tierName + "sticker, not found yet");
    button.setAttribute("aria-haspopup", "dialog");
    button.addEventListener("click", () => showInfo(st.id));
    li.appendChild(button);
    if (n > 1) {
      const badge = document.createElement("span");
      badge.className = "sticker-count";
      badge.setAttribute("aria-hidden", "true");
      badge.textContent = "×" + n;
      li.appendChild(badge);
    }
    return li;
  }

  // Tapping a collectible opens its card. Only what was recorded is shown; the rest says unknown.
  const dateText = time => new Date(time).toLocaleString(undefined,
    { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const buddyName = id => COLLECTION?.nickname(id) || "A buddy";
  const nameList = names => names.length > 4 ? names.slice(0, 4).join(", ") + " and " + (names.length - 4) + " more" : names.join(", ");

  function el(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  // Buddies this child can brush with now whose current trail has the sticker.
  function lookers(id) {
    if (!COLLECTION || !STORIES) return [];
    const visits = COLLECTION.load().visits, visitor = COLLECTION.daily();
    return COLLECTION.catalog.filter(a => (a.id === visitor || COLLECTION.unlocked(a.id)) &&
      STORIES.destinationFor(a.id, visits[a.id] || 0).stickers.some(st => st.id === id)).map(a => buddyName(a.id));
  }

  function historyItem(entry) {
    const li = document.createElement("li");
    const how = { picked: " picked it", story: " found it and unlocked a story", found: " found it" }[entry.h] || " collected it";
    li.append(el("strong", buddyName(entry.b) + how + (entry.p ? " at " + entry.p : "")),
      el("small", entry.saved ? "Saved to your account " + dateText(entry.t) + " · place and how unknown" : dateText(entry.t)));
    return li;
  }

  function showInfo(id) {
    const sticker = stickerInfo.get(id);
    if (!sticker) return;
    const scope = window.BB_PROFILE_SCOPE || "";
    const info = FINDS ? FINDS.summarize(id, loadStore(scope), FINDS.load(scope))
      : { count: loadStore(scope).stickers[id] || 0, finders: [], history: [], undated: 0, unknownFinder: 0, first: null };
    const found = info.count > 0;
    const pages = ALL.filter(d => d.stickers.some(st => st.id === id)).map(d => d.name);
    const facts = [];
    if (found) {
      facts.push(["Times found", String(info.count)]);
      const by = info.finders.map(f => buddyName(f.buddy) + (f.times > 1 ? " ×" + f.times : ""));
      if (info.unknownFinder) by.push(info.finders.length ? "unknown ×" + info.unknownFinder : "Unknown");
      facts.push(["Collected by", by.join(", ") || "Unknown"]);
      const owner = window.BB_ACCOUNTS?.profileName?.();
      if (owner) facts.push(["Collection", owner]);
      facts.push(["First found", !info.first ? "Unknown"
        : (info.first.saved ? "Saved " : "") + dateText(info.first.t)]);
    }
    facts.push(["Where to look", pages.length ? nameList(pages) : "Any adventure, with a bit of luck"]);
    const names = pages.length ? lookers(id) : [];
    if (names.length) facts.push(["Who can look", nameList(names)]);
    const friend = found && ACHIEVEMENTS?.rules.find(rule => rule.sticker === id);
    if (friend && COLLECTION?.unlocked(friend.id)) facts.push(["New friend", "It led you to " + buddyName(friend.id)]);

    $("info-title").textContent = found ? sticker.name : "Not found yet";
    $("info-emoji").textContent = found ? sticker.emoji : "?";
    const rarity = rarityOf(id);
    $("info-rarity").hidden = !RARITY;
    $("info-rarity").className = "rarity-chip rarity-" + rarity;
    $("info-rarity").textContent = RARITY ? RARITY.tier(rarity).name : "";
    $("info-facts").replaceChildren(...facts.map(([label, value]) => {
      const row = document.createElement("div");
      row.append(el("dt", label), el("dd", value));
      return row;
    }));

    const shown = info.history.slice(0, 5);
    const items = shown.map(historyItem);
    const older = info.history.length - shown.length;
    if (older) items.push(el("li", "And " + older + " more before that"));
    if (info.undated) items.push(el("li", info.undated + (info.undated === 1 ? " find" : " finds") + " with date, place and how unknown"));
    $("info-history").replaceChildren(...items);
    $("info-history-title").hidden = !items.length;
    if (!$("info-dialog").open) $("info-dialog").showModal();
    $("info-dialog").scrollTop = 0;
  }

  function journalPage(title, stickers) {
    const page = document.createElement("section");
    page.className = "journal-page";
    const h = document.createElement("h3");
    h.textContent = title;
    const row = document.createElement("ul");
    row.className = "sticker-row";
    row.replaceChildren(...stickers.map(stickerSlot));
    page.append(h, row);
    return page;
  }

  function stickerTotals() {
    const total = ALL.reduce((n, d) => n + d.stickers.length, 0);
    const found = ALL.reduce((n, d) => n + d.stickers.filter(st => store.stickers[st.id]).length, 0);
    return { found, total };
  }

  // The Journal button shows how many stickers have been found, so it reads as a collection worth opening.
  function updateJournalBadge() {
    const { found } = stickerTotals();
    $("journal-badge").textContent = found ? String(found) : "";
    $("journal-open").setAttribute("aria-label", "Journal, " + found + (found === 1 ? " sticker" : " stickers") + " found");
  }

  function showJournalTab(tab) {
    const buddies = tab === "buddies", stories = tab === "stories" && !!STORIES;
    $("journal-tab-buddies").setAttribute("aria-selected", String(buddies));
    $("journal-tab-stickers").setAttribute("aria-selected", String(!buddies && !stories));
    $("journal-tab-stories").setAttribute("aria-selected", String(stories));
    $("journal-buddies").hidden = !buddies;
    $("journal-list").hidden = buddies || stories;
    $("journal-stories").hidden = !stories;
    $("journal-summary").hidden = buddies || stories;
  }
  function storyParagraphs(text) {
    const parent = $("story-reader-body");
    parent.replaceChildren(...text.split(/\n\s*\n/).filter(Boolean).map(part => {
      const p = document.createElement("p");
      p.textContent = part.replace(/\*\*/g, "").replace(/\*/g, "").replace(/\n/g, " ");
      return p;
    }));
  }
  async function openStory(chapter) {
    const visits = COLLECTION.load().visits[chapter.buddyId] || 0;
    if (visits < chapter.unlockAfter) return;
    const scope = window.BB_PROFILE_SCOPE || "";
    const ticket = ++readerTicket;
    const dialog = $("story-reader-dialog");
    if ($("journal-dialog").open) $("journal-dialog").close();
    $("story-reader-title").textContent = chapter.title;
    $("story-reader-route").textContent = chapter.stops ? chapter.destination + " · " + chapter.stops.join(" → ") + " · " + chapter.goal : chapter.destination;
    storyParagraphs(chapter.text || "Opening this chapter…");
    if (!dialog.open) dialog.showModal();
    if (!chapter.path) return;
    try {
      const response = await fetch(chapter.path, { cache: "no-cache" });
      if (!response.ok) throw new Error("Story unavailable");
      const markdown = await response.text();
      if (ticket !== readerTicket || !dialog.open || scope !== (window.BB_PROFILE_SCOPE || "")) return;
      const marker = markdown.indexOf("**Read-aloud time:**");
      const bodyStart = marker < 0 ? 0 : markdown.indexOf("\n\n", marker);
      storyParagraphs(bodyStart < 0 ? markdown : markdown.slice(bodyStart).trim());
    } catch (_) {
      if (ticket === readerTicket && dialog.open) storyParagraphs("This story is not available offline yet. Connect to the internet, then try opening it again.");
    }
  }
  function openDiscoveryStory(rule) {
    return openStory({
      buddyId: rule.id, unlockAfter: 0, title: rule.title,
      destination: "How we met " + COLLECTION.nickname(rule.id), text: rule.story
    });
  }

  function renderStories() {
    const container = $("journal-stories");
    if (!STORIES) {
      container.textContent = "Stories are not available on this version of Toothpaws.";
      return;
    }
    const counts = COLLECTION.load().visits;
    const intro = document.createElement("p");
    intro.className = "panel-intro";
    intro.textContent = "Finish an adventure with a buddy to earn their first story. Some treasures also tell a short story about meeting a new friend.";
    const current = api()?.snapshot()?.buddy;
    const ordered = COLLECTION.catalog.slice().sort((a, b) => {
      const ax = STORIES.unlocked(a.id, counts[a.id] || 0).length, bx = STORIES.unlocked(b.id, counts[b.id] || 0).length;
      return bx - ax || Number(b.id === current) - Number(a.id === current);
    });
    const entries = ordered.map(animal => {
      const visits = counts[animal.id] || 0, chapters = STORIES.chaptersFor(animal.id);
      const available = chapters.filter(ch => visits >= ch.unlockAfter);
      const section = document.createElement("details");
      section.className = "storybook-buddy";
      section.open = animal.id === current && available.length > 0;
      const summary = document.createElement("summary");
      summary.textContent = animal.emoji + " " + animal.name + " · " + available.length + "/" + chapters.length + " stories";
      section.append(summary);
      const profile = STORIES.characters.get(animal.id);
      const profileText = document.createElement("p");
      profileText.className = "storybook-biography";
      profileText.textContent = profile.personality + " " + profile.background + " " + profile.environment;
      section.append(profileText);
      chapters.forEach(ch => {
        const button = document.createElement("button");
        const earned = visits >= ch.unlockAfter;
        button.type = "button";
        button.className = "quick-button storybook-chapter";
        button.disabled = !earned;
        button.textContent = earned ? "📖 " + ch.title : "🔒 Chapter unlocks after adventure " + ch.unlockAfter;
        if (earned) button.addEventListener("click", () => { void openStory(ch); });
        section.append(button);
      });
      return section;
    });
    const discoveries = (ACHIEVEMENTS?.rules || []).filter(rule => rule.story && store.stickers[rule.sticker] > 0);
    const discoveryButtons = discoveries.map(rule => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "quick-button storybook-chapter";
      button.textContent = "📖 " + rule.title;
      button.addEventListener("click", () => void openDiscoveryStory(rule));
      return button;
    });
    container.replaceChildren(intro, ...discoveryButtons, ...entries);
    $("journal-story-count").textContent = String(ordered.reduce((count, animal) =>
      count + STORIES.unlocked(animal.id, counts[animal.id] || 0).length, discoveries.length));
  }

  function buddyCard(a, current, visitor, inAdventure, metrics) {
    const unlocked = COLLECTION.unlocked(a.id);
    const choosable = unlocked || (inAdventure && a.id === visitor);
    const rule = ACHIEVEMENTS?.get(a.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "buddy-card" + (a.id === current ? " current" : "") + (inAdventure && a.id === visitor ? " visitor" : "") + (choosable ? "" : " locked");
    button.disabled = !choosable;
    button.setAttribute("aria-pressed", String(a.id === current));
    const art = document.createElement("img");
    art.src = COLLECTION.art(a.id);
    art.alt = "";
    art.width = 56;
    art.height = 56;
    const name = document.createElement("strong");
    name.textContent = a.name;
    const note = document.createElement("small");
    note.className = unlocked ? "buddy-card-how" : "";
    note.textContent = unlocked ? COLLECTION.howUnlocked(a.id)
      : choosable ? "Today’s visitor · tap to brush together" : "Locked";
    const text = document.createElement("span");
    text.className = "buddy-card-text";
    text.append(name, note);
    const status = a.id === current ? "Brushing with you" : unlocked && COLLECTION.homeUnlocked(a.id) ? "Home route open" : "";
    if (status) {
      const extra = document.createElement("small");
      extra.className = "buddy-card-status";
      extra.textContent = status;
      text.append(extra);
    }
    if (unlocked && rule?.origin) {
      const origin = document.createElement("small");
      origin.textContent = rule.origin;
      text.append(origin);
    }
    if (!unlocked && rule) {
      const hint = document.createElement("small");
      hint.textContent = rule.secret ? "A secret. Keep exploring." : rule.hint + (rule.metric ? " " + Math.min(metrics[rule.metric], rule.goal) + "/" + rule.goal : "");
      text.append(hint);
    }
    button.append(art, text);
    button.addEventListener("click", () => {
      $("journal-dialog").close();
      document.dispatchEvent(new CustomEvent("bb:choose", { detail: a.id }));
    });
    const cell = document.createElement("div");
    cell.className = "buddy-cell";
    cell.append(button);
    const row = keepsakeRow(a);
    if (row) cell.append(row);
    return cell;
  }

  function keepsakeRow(a) {
    const kept = Object.entries(store.kept[a.id] || {}).filter(([id]) => stickerInfo.has(id))
      .sort(([x], [y]) => RARITY ? RARITY.TIERS.findIndex(t => t.id === rarityOf(y)) - RARITY.TIERS.findIndex(t => t.id === rarityOf(x)) : 0);
    if (!kept.length) return null;
    const row = document.createElement("div");
    row.className = "buddy-keepsakes";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", a.name.split(" ")[0] + "’s treasures");
    const items = kept.map(([id, n]) => {
      const item = el("button", stickerInfo.get(id).emoji, "rarity-" + rarityOf(id));
      item.type = "button";
      item.setAttribute("aria-label", stickerInfo.get(id).name + (n > 1 ? " ×" + n : ""));
      item.setAttribute("aria-haspopup", "dialog");
      item.addEventListener("click", () => showInfo(id));
      return item;
    });
    row.append(...items.slice(0, 6));
    if (items.length > 6) {
      const more = el("button", "+" + (items.length - 6), "keepsake-more");
      more.type = "button";
      more.setAttribute("aria-label", "Show " + (items.length - 6) + " more treasures");
      more.addEventListener("click", () => {
        more.replaceWith(...items.slice(6));
        items[6].focus();
      });
      row.append(more);
    }
    return row;
  }

  // What the buddy menu draws for each buddy: keepsakes and trips for friends, a picture clue for the rest.
  const METRIC_ICONS = { brushes: "🪥", adventures: "🗺️", simple: "⏱️", homes: "🏡", stickers: "⭐", trailBuddies: "🐾", modes: "🔁" };
  if (COLLECTION) window.BB_BUDDY_FACTS = () => {
    store = loadStore();
    const collection = COLLECTION.load();
    const metrics = COLLECTION.metrics(collection, store);
    const rankOf = id => RARITY ? RARITY.TIERS.findIndex(t => t.id === rarityOf(id)) : 0;
    return new Map(COLLECTION.catalog.map(a => {
      const rule = ACHIEVEMENTS?.get(a.id);
      let clue = { icon: "🔍", hint: rule?.hint || "Keep exploring." };
      if (rule?.secret) clue = { icon: "❓", hint: "A secret. Keep exploring." };
      else if (rule?.metric) clue = { icon: METRIC_ICONS[rule.metric] || "🔍", hint: rule.hint, now: Math.min(metrics[rule.metric], rule.goal), goal: rule.goal };
      else if (rule?.host) clue = { host: rule.host, hint: rule.hint };
      else if (rule?.sticker) clue = { icon: stickerInfo.get(rule.sticker)?.emoji || "⭐", hint: rule.hint };
      const keepsakes = Object.keys(store.kept[a.id] || {}).filter(id => stickerInfo.has(id))
        .sort((x, y) => rankOf(y) - rankOf(x))
        .map(id => ({ emoji: stickerInfo.get(id).emoji, name: stickerInfo.get(id).name, rarity: rarityOf(id) }));
      return [a.id, { visits: collection.visits[a.id] || 0, homeOpen: COLLECTION.homeUnlocked(a.id), keepsakes, clue }];
    }));
  };

  function renderBuddies() {
    const { buddy: current, experience } = api().snapshot();
    const visitor = COLLECTION.daily();
    const metrics = COLLECTION.metrics(COLLECTION.load(), store);
    const rank = a => experience === "adventure" && a.id === visitor ? 0 : COLLECTION.unlocked(a.id) ? 1 : 2;
    const ordered = COLLECTION.catalog.slice().sort((x, y) => rank(x) - rank(y));
    const help = document.createElement("p");
    help.className = "panel-intro";
    help.textContent = "Earn buddies by brushing, finding treasures, and following clues. Some friends are hidden on the trail or elsewhere in Toothpaws.";
    const grid = document.createElement("div");
    grid.className = "collection-grid";
    grid.append(...ordered.map(a => buddyCard(a, current, visitor, experience === "adventure", metrics)));
    $("journal-buddies").replaceChildren(help, grid);
    $("journal-buddy-count").textContent = COLLECTION.available().length + "/" + COLLECTION.catalog.length;
  }

  // Badges for brushing together. Secret ones stay hidden until found.
  function togetherPage() {
    const together = window.BB_TOGETHER_CORE;
    const collection = COLLECTION.load();
    const earned = together.BADGES.filter(badge => COLLECTION.hasBadge(badge.id, collection));
    const page = document.createElement("section");
    page.className = "journal-page together-page";
    const h = document.createElement("h3");
    h.textContent = "🤝 Brushing together · " + earned.length + "/" + together.BADGES.length;
    const list = document.createElement("ul");
    list.className = "together-badges";
    list.append(...together.BADGES.map(badge => {
      const found = earned.includes(badge);
      const item = document.createElement("li");
      item.className = "together-badge" + (found ? " found" : "");
      const icon = document.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = found ? badge.emoji : "?";
      const name = document.createElement("strong");
      name.textContent = found || !badge.secret ? badge.name : "A secret";
      const how = document.createElement("small");
      how.textContent = found ? "Found" : badge.secret ? "Try different friends together." : badge.hint;
      item.append(icon, name, how);
      return item;
    }));
    page.append(h, list);
    return page;
  }

  function openJournal(tab) {
    store = loadStore();
    if (COLLECTION) COLLECTION.load();
    const buddy = api()?.snapshot().buddy;
    // Shared places, then homes the child has visited or the current buddy's home.
    const pages = ALL.filter(d => !d.id.startsWith("home-") || d.id === "home-" + buddy || d.stickers.some(st => store.stickers[st.id]));
    const list = pages.map(d => journalPage(d.emoji + " " + d.name, d.stickers));
    if (store.stickers[RARE.id]) list.push(journalPage("✨ Lucky finds", [RARE]));
    if (COLLECTION && window.BB_TOGETHER_CORE) list.unshift(togetherPage());
    $("journal-list").replaceChildren(...list);
    $("journal-tab-buddies").hidden = !COLLECTION;
    if (COLLECTION) renderBuddies();
    renderStories();

    const { found, total } = stickerTotals();
    $("journal-sticker-count").textContent = found + "/" + total;
    $("journal-summary").textContent =
      found + " of " + total + " stickers found · " + store.sessions + (store.sessions === 1 ? " trip" : " trips");
    if (RARITY) {
      const legend = document.createElement("p");
      legend.className = "rarity-legend";
      legend.append(...RARITY.TIERS.map(tier => {
        const chip = document.createElement("span");
        chip.className = "rarity-chip rarity-" + tier.id;
        chip.textContent = tier.name;
        return chip;
      }));
      $("journal-list").prepend(legend);
    }
    // Refreshing an open journal keeps the tab the child is looking at.
    if (!tab && $("journal-dialog").open) tab = ["stories", "buddies", "stickers"].find(name =>
      $("journal-tab-" + name).getAttribute("aria-selected") === "true") || "stickers";
    showJournalTab(tab === "buddies" && COLLECTION ? "buddies" : tab === "stories" ? "stories" : "stickers");
    if (!$("journal-dialog").open) $("journal-dialog").showModal();
  }

  document.addEventListener("bb:render", onRender);
  document.addEventListener("bb:reset", onReset);
  document.addEventListener("bb:finish", onFinish);
  document.addEventListener("bb:progress-loaded", reconcileProgress);
  document.addEventListener("bb:progress-loaded", restorePick);
  // Another profile's card must not stay on screen.
  document.addEventListener("bb:progress-loaded", () => { if ($("info-dialog").open) $("info-dialog").close(); });
  document.addEventListener("bb:discovery-action", event => {
    discover(ACHIEVEMENTS?.forAction(event.detail), window.BB_PROFILE_SCOPE || "");
  });
  window.addEventListener("load", reconcileProgress);
  window.addEventListener("load", restorePick);
  // A treasure must be picked before the trip is finished, so Escape does not skip it.
  $("pick-dialog").addEventListener("cancel", e => e.preventDefault());
  $("trail-encounter").addEventListener("click", () => {
    if (!activeEncounter) return;
    const { rule, scope } = activeEncounter;
    discover(rule, scope);
  });

  // Defer scripts run in order, so the markup exists by now.
  $("journal-open").addEventListener("click", () => openJournal(api()?.snapshot().experience === "simple" ? "buddies" : undefined));
  $("journal-tab-stickers").addEventListener("click", () => showJournalTab("stickers"));
  $("journal-tab-buddies").addEventListener("click", () => showJournalTab("buddies"));
  $("journal-tab-stories").addEventListener("click", () => { renderStories(); showJournalTab("stories"); });
  $("journal-dialog").addEventListener("keydown", e => {
    if (!e.target.classList.contains("journal-tab") || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const tabs = ["stickers", "buddies", "stories"];
    const current = e.target.id.replace("journal-tab-", "");
    const next = tabs[(tabs.indexOf(current) + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    e.preventDefault();
    if (next === "stories") renderStories();
    showJournalTab(next);
    $("journal-tab-" + next).focus();
  });
  $("journal-close").addEventListener("click", () => $("journal-dialog").close());
  $("journal-dialog").addEventListener("close", () =>
    $("journal-open").focus());
  $("treasure-dialog").addEventListener("close", () => {
    if (!$("journal-dialog").open) $("start-button").focus();
  });
  $("treasure-close").addEventListener("click", () => $("treasure-dialog").close());
  $("treasure-story").addEventListener("click", () => {
    const chapter = lastAwardStory;
    $("treasure-dialog").close();
    if (chapter) void openStory(chapter);
  });
  $("story-reader-close").addEventListener("click", () => $("story-reader-dialog").close());
  $("story-reader-done").addEventListener("click", () => $("story-reader-dialog").close());
  $("story-reader-dialog").addEventListener("close", () => {
    readerTicket++;
    openJournal("stories");
  });
  $("story-reader-dialog").addEventListener("click", e => {
    if (e.target === $("story-reader-dialog")) $("story-reader-dialog").close();
  });
  $("treasure-discovery").addEventListener("click", () => {
    const rule = lastDiscovery;
    $("treasure-dialog").close();
    if (rule) void openDiscoveryStory(rule);
  });
  $("treasure-journal").addEventListener("click", () => {
    $("treasure-dialog").close();
    openJournal("stickers");
  });
  $("info-close").addEventListener("click", () => $("info-dialog").close());
  ["journal-dialog", "treasure-dialog", "info-dialog"].forEach(id => {
    $(id).addEventListener("click", e => {
      if (e.target === $(id)) $(id).close();
    });
  });
  $("adv-scene").addEventListener("animationend", () => $("adv-scene").classList.remove("departing"));
})();
