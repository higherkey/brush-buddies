/* One button on the first screen opens the buddies menu: friends' faces, pulled up to see the rest. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const buddies = window.BB_BUDDIES;
  const app = window.BrushBuddies;
  const button = $("buddy-menu-open");
  const dialog = $("buddy-dialog");
  if (!button || !dialog) return;
  if (!buddies || !app) {
    button.hidden = true;
    return;
  }

  const faces = $("buddy-faces");
  const shadows = $("buddy-shadows");
  const more = $("buddy-more");
  const recentKey = () => "brushBuddiesRecentV1" + (window.BB_PROFILE_SCOPE ? ":" + window.BB_PROFILE_SCOPE : "");

  function readRecent() {
    try {
      const list = JSON.parse(localStorage.getItem(recentKey()));
      return Array.isArray(list) ? list.filter(id => buddies.get(id)) : [];
    } catch {
      return [];
    }
  }

  // The button waits while a finished trip's treasure is on its way: switching would skip it.
  const REVEAL_MS = 2000;
  let revealing = 0;

  function update() {
    const s = app.snapshot();
    button.disabled = Boolean(revealing) ||
      !(s.phase === "done" || (s.sessionElapsed === 0 && ["ready", "motion-wait"].includes(s.phase)));
    const art = buddies.art(s.buddy);
    const face = $("buddy-menu-face");
    if (face.getAttribute("src") !== art) face.src = art;
    button.setAttribute("aria-label", "Switch buddy. " + (buddies.nickname(s.buddy) || "Your buddy") + " is brushing with you.");
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function picture(src, size) {
    const art = el("img");
    art.src = src;
    art.alt = "";
    art.width = size;
    art.height = size;
    art.loading = "lazy";
    art.draggable = false;
    return art;
  }

  // Three paws fill as trips add up, then turn into the buddy's open home.
  function trips(fact) {
    if (fact.homeOpen) return el("span", "buddy-trips-home", "🏡");
    const row = el("span", "buddy-paws");
    for (let n = 0; n < 3; n++) row.append(el("i", n < fact.visits ? "on" : "", "🐾"));
    return row;
  }

  function friendTile(id, fact, current, visitor) {
    const tile = el("button", "buddy-face" + (id === visitor ? " visitor" : ""));
    tile.type = "button";
    tile.dataset.buddy = id;
    tile.setAttribute("aria-pressed", String(id === current));
    const kept = fact.keepsakes.map(k => k.name);
    tile.setAttribute("aria-label", "Brush with " + buddies.nickname(id) +
      (id === visitor ? ", today’s visitor" : "") +
      (fact.homeOpen ? ", home open" : ", " + Math.min(fact.visits, 3) + " of 3 trips") +
      (kept.length ? ", kept " + kept.join(", ") : ""));
    tile.append(picture(buddies.art(id), 72), el("span", "buddy-name-tag", buddies.nickname(id)), trips(fact));
    const row = el("span", "buddy-kept");
    fact.keepsakes.slice(0, 3).forEach(k => row.append(el("i", "rarity-" + k.rarity, k.emoji)));
    if (fact.keepsakes.length > 3) row.append(el("small", "", "+" + (fact.keepsakes.length - 3)));
    tile.append(row);
    if (id === visitor) tile.append(el("b", "buddy-sun", "☀️"));
    return tile;
  }

  // A buddy still to meet: a shadow and a picture of the way to them. A tap says it in words.
  function shadowTile(id, clue) {
    const tile = el("button", "buddy-shadow");
    tile.type = "button";
    tile.dataset.buddy = id;
    tile.setAttribute("aria-expanded", "false");
    tile.setAttribute("aria-label", "Not met yet. " + clue.hint + (clue.goal ? " " + clue.now + " of " + clue.goal + "." : ""));
    const badge = el("span", "buddy-clue", clue.icon || "");
    if (clue.host) badge.append(picture(buddies.art(clue.host), 28));
    tile.append(picture(buddies.art(id), 56), badge);
    if (clue.goal) {
      const bar = el("span", "buddy-meter");
      const fill = el("i");
      fill.style.inlineSize = Math.round(100 * clue.now / clue.goal) + "%";
      bar.append(fill);
      tile.append(bar);
    }
    const words = el("span", "buddy-hint", clue.hint);
    words.hidden = true;
    tile.append(words);
    return tile;
  }

  // Today's visitor first (Adventure only), then recent picks, then the rest.
  function render() {
    const s = app.snapshot();
    const available = buddies.available();
    const visitor = s.experience === "adventure" ? buddies.daily() : "";
    const ids = [...new Set([visitor, ...readRecent(), ...available])]
      .filter(id => id && (id === visitor || available.includes(id)));
    const facts = window.BB_BUDDY_FACTS?.() || new Map();
    const factFor = id => facts.get(id) || { visits: 0, homeOpen: false, keepsakes: [], clue: { icon: "🔍", hint: "Keep exploring." } };

    faces.replaceChildren(...ids.map(id => friendTile(id, factFor(id), s.buddy, visitor)));

    // Closest to joining first, so the next friend is the first shadow.
    const near = id => {
      const clue = factFor(id).clue;
      // Share done first, then the fewest still to go.
      return clue.goal ? clue.now / clue.goal + 1 / (10000 * (clue.goal - clue.now + 1)) : -1;
    };
    const locked = buddies.catalog.map(a => a.id).filter(id => !ids.includes(id))
      .sort((a, b) => near(b) - near(a));
    shadows.replaceChildren(...locked.map(id => shadowTile(id, factFor(id).clue)));

    // A few shadows peek from the bottom edge: what pulling up will show.
    $("buddy-peek").replaceChildren(...locked.slice(0, 5).map(id => picture(buddies.art(id), 40)));

    $("buddy-count").textContent = available.length + "/" + buddies.catalog.length;
    $("buddy-count-fill").style.inlineSize = (100 * available.length / buddies.catalog.length) + "%";
  }

  // Small shows faces only; pulled up adds trips, treasures and the buddies still to meet.
  function setExpanded(expanded) {
    dialog.classList.toggle("expanded", expanded);
    more.setAttribute("aria-expanded", String(expanded));
    more.setAttribute("aria-label", expanded ? "Show less" : "Show more");
    if (!expanded) dialog.scrollTop = 0;
  }

  // Tap the handle, or swipe it up or down.
  let dragFrom = null;
  let swiped = false;
  more.addEventListener("pointerdown", event => {
    dragFrom = event.clientY;
    swiped = false;
    // Keeps the swipe even when the finger or mouse leaves the handle.
    more.setPointerCapture(event.pointerId);
  });
  more.addEventListener("pointerup", event => {
    const moved = dragFrom === null ? 0 : event.clientY - dragFrom;
    dragFrom = null;
    if (Math.abs(moved) < 24) return;
    swiped = true;
    setExpanded(moved < 0);
  });
  more.addEventListener("click", event => {
    // event.detail is 0 for keyboard clicks, which are never the end of a swipe.
    if (swiped && event.detail) {
      swiped = false;
      return;
    }
    setExpanded(!dialog.classList.contains("expanded"));
  });

  button.addEventListener("click", () => {
    buddies.load();
    render();
    // Always opens small, so a child sees the same thing every time.
    setExpanded(false);
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  shadows.addEventListener("click", event => {
    const tile = event.target.closest(".buddy-shadow");
    if (!tile) return;
    const open = tile.getAttribute("aria-expanded") !== "true";
    for (const other of shadows.children) {
      const on = open && other === tile;
      other.setAttribute("aria-expanded", String(on));
      other.querySelector(".buddy-hint").hidden = !on;
    }
  });
  $("buddy-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  faces.addEventListener("click", event => {
    const tile = event.target.closest(".buddy-face");
    if (tile) document.dispatchEvent(new CustomEvent("bb:choose", { detail: tile.dataset.buddy }));
  });

  // Runs after app.js has switched buddies. Journal picks count as recent too.
  document.addEventListener("bb:choose", event => {
    if (!buddies.get(event.detail)) return;
    try {
      const list = [event.detail, ...readRecent().filter(id => id !== event.detail)].slice(0, 12);
      localStorage.setItem(recentKey(), JSON.stringify(list));
    } catch {}
    if (dialog.open) {
      dialog.close();
      document.dispatchEvent(new CustomEvent("bb:greet"));
    }
    update();
  });

  document.addEventListener("bb:render", update);
  document.addEventListener("bb:finish", event => {
    if (event.detail.experience !== "adventure") return;
    clearTimeout(revealing);
    revealing = setTimeout(() => {
      revealing = 0;
      update();
    }, REVEAL_MS);
    update();
  });
  document.addEventListener("bb:reset", () => {
    clearTimeout(revealing);
    revealing = 0;
  });
  update();
})();
