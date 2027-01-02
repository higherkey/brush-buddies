/* Brush together: nearby phones share the main phone's timer, and their animals
   walk its trail. app.js runs the timer; this file connects the phones through
   the small relay in sync/ and tells app.js what the main phone is doing. */
(() => {
  "use strict";

  const core = window.BB_TOGETHER_CORE;
  const COLLECTION = window.BB_BUDDIES;
  const app = window.BrushBuddies;
  const config = window.BB_SYNC_CONFIG;
  if (!core || !COLLECTION || !app || !config?.url || !window.WebSocket || !window.fetch) return;

  const $ = id => document.getElementById(id);
  const relay = new URL(config.url.replace(/\/$/, ""), location.href).href;
  const BEAT = 2000; // how often each phone says it is still there
  const SILENT = 7000; // a phone quiet for this long has dropped out
  const RETRY = 3000;
  const TRIES = 20; // about two minutes of looking before giving up
  const SAVED = "brushBuddiesTogetherV1";
  const REJOIN_MS = 10 * 60000; // how long a closed app still remembers who it was brushing with

  let role = null; // "host" (main phone) or "guest" (joined phone)
  let code = "";
  let key = "";
  let socket = null;
  let beat = null;
  let retry = null;
  let tries = 0;
  let wakeLock = null;
  const guests = new Map(); // main phone: id -> { buddy, seen }
  let party = []; // joined phone: everyone brushing, main phone first
  let others = []; // joined phone: everyone but this phone's own animal
  let linked = false; // joined phone: mirroring right now
  let joined = false; // joined phone: has ever reached this main phone
  let heard = 0;
  let lastBeat = 0;
  let sent = ""; // main phone: the last update sent, and when
  let sentAt = 0;
  let picks = [];
  const celebrated = new Set();

  const name = id => COLLECTION.nickname(id) || "A friend";
  const word = id => id.charAt(0).toUpperCase() + id.slice(1);
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  const friends = () => [...guests.values()].map(guest => guest.buddy);

  // Closing or reloading the app by accident shouldn't end the brush together.
  function remember() {
    try {
      localStorage.setItem(SAVED, JSON.stringify({ role, code, key: role === "host" ? key : undefined, at: Date.now() }));
    } catch {}
  }

  function forget() {
    try { localStorage.removeItem(SAVED); } catch {}
  }

  function recall() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVED) || "null");
      if (!saved || !(Date.now() - saved.at < REJOIN_MS) || !core.isCode(saved.code)) return null;
      if (saved.role === "guest" || (saved.role === "host" && typeof saved.key === "string")) return saved;
    } catch {}
    return null;
  }

  function picture(id, size = 40) {
    const img = document.createElement("img");
    img.src = COLLECTION.art(id);
    img.alt = name(id);
    img.width = size;
    img.height = size;
    return img;
  }

  function send(message) {
    if (socket?.readyState !== 1) return;
    try { socket.send(JSON.stringify(message)); } catch {}
  }

  // The relay only takes whole seconds, and settings allow 12.5.
  const whole = (value, least = 0) => Math.max(least, Math.min(180, Math.round(value)));

  function sendState(now) {
    if (role !== "host") return;
    const s = app.snapshot();
    const message = {
      t: "state", session: s.sessionId, phase: s.phase, pausedFrom: s.pausedFrom, stage: s.stageIndex,
      left: s.left.map(value => whole(value)), brk: whole(s.breakLeft), elapsed: Math.round(s.sessionElapsed),
      stages: s.stages.map(stage => ({ s: whole(stage.seconds, 5), i: stage.icon, d: core.DEFAULT_STAGE_IDS.includes(stage.id) ? stage.id : "" })),
      party: [s.buddy, ...friends()]
    };
    // The app redraws often; only send what changed, plus a sign of life.
    const text = JSON.stringify(message);
    if (now !== true && text === sent && Date.now() - sentAt < 1500) return;
    sent = text;
    sentAt = Date.now();
    send(message);
  }

  function connect() {
    clearTimeout(retry);
    const url = relay.replace(/^http/, "ws") + "/room/" + code + "?role=" + role + (role === "host" ? "&key=" + key : "");
    const ws = new WebSocket(url);
    socket = ws;
    heard = Date.now();
    ws.onopen = () => {
      if (socket !== ws) return;
      if (role === "host") { tries = 0; sendState(true); }
      else send({ t: "hello", buddy: app.snapshot().buddy });
      draw();
    };
    ws.onmessage = event => {
      if (socket !== ws) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (role === "host") fromGuest(message);
      else fromHost(message);
    };
    ws.onclose = event => {
      if (socket !== ws) return;
      socket = null;
      closed(event.code);
    };
  }

  function drop() {
    if (!socket) return;
    socket.onclose = null;
    try { socket.close(1000); } catch {}
    socket = null;
  }

  function again() {
    clearTimeout(retry);
    if (++tries > TRIES) {
      leave(role === "host" ? "Couldn't reach Brush together. You can still brush here." : "Couldn't find the main phone. You can still brush here.");
      return;
    }
    // Slower after the first few, so a family's phones stay under the relay's limit on joins.
    // The jitter stops them all retrying at once.
    retry = setTimeout(connect, (tries > 5 ? RETRY * 2 : RETRY) + random() * 1000);
    draw();
  }

  function closed(reason) {
    if (role === "host") {
      if (reason === 4001) { code = core.randomCode(random); remember(); showCode(); connect(); }
      else if (reason === 4002) leave("Brush together moved to another window.", true);
      else if (reason === 4005) leave("That was a long session. Start Brush together again.");
      else again();
      return;
    }
    // A phone that was here before may be waiting for its own old place to free up.
    if (reason === 4003 && !joined) { leave("That brush is full. Four friends can join one phone."); return; }
    if (!joined) {
      leave(reason === 4004 ? "No phone is showing those pictures. Check them and try again." : "Couldn't connect. Check the internet and try again.");
      return;
    }
    lost();
    again();
  }

  // Main phone: who has joined.
  function fromGuest(message) {
    if (message.t === "joined") { sendState(true); return; }
    if (message.t === "left") {
      if (guests.delete(message.from)) showFriends();
      return;
    }
    const clean = core.cleanGuest(message);
    if (!clean || !COLLECTION.get(clean.buddy)) return;
    const before = guests.get(message.from);
    guests.set(message.from, { buddy: clean.buddy, seen: Date.now() });
    if (before?.buddy === clean.buddy) return;
    if (!before) {
      app.say(name(clean.buddy) + " joined the adventure!");
      app.tone(880, 0.16, "triangle", 0.05);
    }
    showFriends();
  }

  // Every phone shows the whole group: its own animal leads and the others follow.
  function showGroup(everyone) {
    const next = [...everyone];
    const mine = next.indexOf(app.snapshot().buddy, 1); // the first is the main phone's
    if (mine > 0) next.splice(mine, 1);
    window.BB_SCENE?.setFriends(next);
    if (next.join() === others.join()) return;
    others = next;
    draw();
  }

  function showFriends() {
    window.BB_SCENE?.setFriends(friends());
    draw();
    sendState();
  }

  // Joined phone: mirror the main phone.
  function fromHost(message) {
    if (message.t === "host-left") {
      drop();
      lost();
      again();
      return;
    }
    const state = core.cleanState(message);
    if (!state) return;
    heard = Date.now();
    tries = 0;
    party = state.party;
    const fresh = !linked;
    linked = true;
    joined = true;
    $("app").classList.add("following");
    // Settings would edit the borrowed stages, so they close while following.
    if ($("settings-dialog").open) $("settings-dialog").close();
    app.follow(state);
    showGroup(party);
    if (fresh) {
      if ($("together-dialog").open) $("together-dialog").close();
      if (state.phase !== "done") app.say("You're in! The whole group is on your trail.");
      draw();
    }
  }

  function release() {
    linked = false;
    others = [];
    window.BB_SCENE?.setFriends([]);
    $("app").classList.remove("following");
    app.unfollow();
  }

  function lost() {
    if (!linked) return;
    release();
    app.say("Lost the main phone. Keep brushing, your timer carries on!");
    draw();
  }

  function pulse() {
    remember();
    const now = Date.now();
    const slept = now - lastBeat > SILENT; // this phone was asleep, so give everyone a moment
    lastBeat = now;
    if (role === "host") {
      let changed = false;
      for (const [id, guest] of guests) {
        if (slept) guest.seen = now;
        else if (now - guest.seen > SILENT) { guests.delete(id); changed = true; }
      }
      if (changed) showFriends();
      else sendState();
      return;
    }
    send({ t: "hello", buddy: app.snapshot().buddy });
    if (slept) heard = now;
    else if (socket && now - heard > SILENT) {
      drop();
      lost();
      again();
    }
  }

  // A sleeping screen would pause the brush, so keep it on while phones are linked.
  async function keepAwake() {
    try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
  }

  function begin(as) {
    role = as;
    tries = 0;
    joined = false;
    lastBeat = Date.now();
    beat = setInterval(pulse, BEAT);
    keepAwake();
  }

  function host() {
    leave();
    code = core.randomCode(random);
    key = crypto.randomUUID();
    begin("host");
    remember();
    connect();
    showCode();
  }

  function join(wanted) {
    leave();
    code = wanted;
    begin("guest");
    remember();
    connect();
    status("Looking for the main phone…");
  }

  // Back after a close or reload: the same code, and the same part in it.
  function resume(saved) {
    code = saved.code;
    key = saved.key || "";
    begin(saved.role);
    joined = saved.role === "guest"; // keep looking if the main phone isn't back yet
    connect();
    $("together-open").hidden = false;
    draw();
  }

  function leave(message, elsewhere) {
    if (role && !elsewhere) forget();
    const was = role;
    role = null;
    clearInterval(beat);
    clearTimeout(retry);
    drop();
    guests.clear();
    window.BB_SCENE?.setFriends([]);
    wakeLock?.release?.().catch(() => {});
    wakeLock = null;
    if (was === "guest") release();
    draw();
    if (message) {
      app.say(message);
      status(message);
      if ($("together-dialog").open) { picks = []; view("join"); }
    }
  }

  // Badges and their little parties, on every phone that finished together.
  async function cheer(buddies, buddy, scope) {
    const earned = core.earnedBadges(buddies, id => COLLECTION.get(id)?.habitat);
    if (!earned.length) return;
    const work = () => {
      const grants = COLLECTION.grantBadges(earned.map(badge => badge.id), buddy, scope);
      for (const grant of grants) {
        document.dispatchEvent(new CustomEvent("bb:reward", { detail: { session_id: grant.creditId, buddy_id: buddy, sticker_id: grant.id, profile_scope: scope } }));
      }
      return grants.map(grant => grant.id);
    };
    const fresh = navigator.locks ? await navigator.locks.request("brushBuddiesAdventureV1", work) : work();
    const best = earned.find(badge => badge.secret && fresh.includes(badge.id)) || earned.find(badge => fresh.includes(badge.id)) || earned.at(-1);
    $("together-cheer").textContent = (fresh.includes(best.id) ? "New badge! " : "") + best.emoji + " " + best.cheer;
    $("together-cheer").hidden = false;
    app.say(best.cheer);
    shower(earned.map(badge => badge.emoji));
  }

  function shower(emoji) {
    if (app.snapshot().calm) return;
    const rain = document.createElement("div");
    rain.className = "together-shower";
    rain.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 28; i++) {
      const drop = document.createElement("span");
      drop.textContent = emoji[i % emoji.length];
      rain.append(drop);
    }
    document.body.append(rain);
    setTimeout(() => rain.remove(), 3600);
  }

  document.addEventListener("bb:render", () => sendState());
  document.addEventListener("bb:reset", () => { $("together-cheer").hidden = true; });
  document.addEventListener("bb:finish", event => {
    const s = event.detail;
    if (!role || celebrated.has(s.sessionId) || (role === "guest" && !linked)) return;
    celebrated.add(s.sessionId);
    void cheer(role === "host" ? [s.buddy, ...friends()] : party, s.buddy, s.profileScope);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !role) return;
    keepAwake();
    lastBeat = 0; // count this as waking up
    if (!socket) connect();
  });

  /* The dialog: choose, show the code, or tap a friend's code. */
  function view(which) {
    for (const [id, panel] of [["choose", "choose"], ["code-panel", "host"], ["join", "join"]]) $("together-" + id).hidden = panel !== which;
    if (which === "join") drawPicks();
  }

  function status(text) {
    $("together-note").textContent = text;
  }

  function link() {
    return location.origin + location.pathname + "?join=" + code;
  }

  function drawQr(text) {
    const holder = $("together-qr");
    holder.replaceChildren();
    if (!window.qrcode) return;
    const qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const size = qr.getModuleCount();
    let d = "";
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) if (qr.isDark(row, col)) d += "M" + col + " " + row + "h1v1h-1z";
    }
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `-3 -3 ${size + 6} ${size + 6}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "QR code to join this brush");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
    holder.append(svg);
  }

  function showCode() {
    view("host");
    $("together-code").replaceChildren(...core.picturesFor(code).map(id => {
      const item = document.createElement("li");
      item.append(picture(id, 56));
      return item;
    }));
    drawQr(link());
    status("");
    draw();
  }

  function drawPicks() {
    $("together-picks").replaceChildren(...Array.from({ length: core.CODE_LENGTH }, (_, i) => {
      const item = document.createElement("li");
      if (picks[i]) item.append(picture(picks[i], 44));
      return item;
    }));
    $("together-erase").disabled = !picks.length;
  }

  function pick(id) {
    if (picks.length >= core.CODE_LENGTH) picks = [];
    picks.push(id);
    status("");
    drawPicks();
    if (picks.length === core.CODE_LENGTH) join(picks.map(core.letterFor).join(""));
  }

  // The strip under the buddy: who is here, and the way out.
  function draw() {
    const bar = $("together-bar");
    bar.hidden = !role;
    if (!role) return;
    const here = role === "host" ? friends() : others;
    $("together-faces").replaceChildren(...here.map(id => picture(id, 36)));
    const count = guests.size;
    const names = "Brushing together: " + here.map(name).join(", ");
    $("together-status").textContent =
      role === "host" ? (!socket ? "Reconnecting…" : count ? names : "Waiting for friends to join") :
      linked ? names : "Looking for the main phone…";
    $("together-show").hidden = role !== "host";
    $("together-leave").textContent = role === "host" ? "Stop" : "Leave";
    if (role === "host" && $("together-dialog").open) {
      $("together-joined").replaceChildren(...friends().map(id => picture(id, 44)));
      $("together-joined-note").textContent = count ? count + (count === 1 ? " friend is here" : " friends are here") : "Friends will pop up here";
    }
  }

  $("together-keys").replaceChildren(...core.CODE_ANIMALS.map(id => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "together-key";
    const art = picture(id, 44);
    art.alt = word(id);
    button.append(art);
    button.addEventListener("click", () => pick(id));
    return button;
  }));
  $("together-open").addEventListener("click", () => {
    status("");
    if (role === "host") showCode();
    else view("choose");
    $("together-dialog").showModal();
    draw();
  });
  $("together-show").addEventListener("click", () => { showCode(); $("together-dialog").showModal(); draw(); });
  $("together-host").addEventListener("click", () => { host(); });
  $("together-guest").addEventListener("click", () => { leave(); picks = []; status(""); view("join"); });
  $("together-erase").addEventListener("click", () => { picks.pop(); drawPicks(); });
  $("together-share").addEventListener("click", async () => {
    const url = link();
    try {
      if (navigator.share) await navigator.share({ title: "Brush together on Toothpaws", url });
      else {
        await navigator.clipboard.writeText(url);
        status("Link copied. Send it to the other phone.");
      }
    } catch (error) {
      if (error?.name !== "AbortError") status("Couldn't share the link. Use the pictures instead.");
    }
  });
  $("together-go").addEventListener("click", () => $("together-dialog").close());
  $("together-close").addEventListener("click", () => $("together-dialog").close());
  $("together-leave").addEventListener("click", () => {
    leave();
    app.say("Brushing on your own now.");
  });

  const saved = core.joinCode(location.search) ? null : recall();
  if (saved) resume(saved);

  // The button only appears once the relay answers, so nothing shows before it is set up.
  fetch(relay + "/health", { cache: "no-store" })
    .then(response => response.ok ? response.json() : null)
    .then(health => {
      if (!health?.ok) return;
      $("together-open").hidden = false;
      // A scanned or shared link joins straight away.
      const wanted = core.joinCode(location.search);
      if (!wanted) return;
      history.replaceState(null, "", location.pathname);
      join(wanted);
    })
    .catch(() => {});
})();
