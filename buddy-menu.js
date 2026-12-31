/* One button on the first screen opens the buddies menu: Simple faces, or Expanded details. */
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
  const details = $("buddy-details");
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

  // Today's visitor first (Adventure only), then recent picks, then the rest.
  function renderFaces() {
    const s = app.snapshot();
    const available = buddies.available();
    const visitor = s.experience === "adventure" ? buddies.daily() : "";
    const ids = [...new Set([visitor, ...readRecent(), ...available])]
      .filter(id => id && (id === visitor || available.includes(id)));

    faces.replaceChildren(...ids.map(id => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "buddy-face" + (id === visitor ? " visitor" : "");
      tile.dataset.buddy = id;
      tile.setAttribute("aria-pressed", String(id === s.buddy));
      tile.setAttribute("aria-label", "Brush with " + buddies.nickname(id) + (id === visitor ? ", today’s visitor" : ""));
      const art = document.createElement("img");
      art.src = buddies.art(id);
      art.alt = "";
      art.width = 72;
      art.height = 72;
      art.draggable = false;
      const name = document.createElement("span");
      name.textContent = buddies.nickname(id);
      tile.append(art, name);
      if (id === visitor) {
        const tag = document.createElement("small");
        tag.textContent = "Today";
        tile.append(tag);
      }
      return tile;
    }));
  }

  function showView(view) {
    const expanded = view === "expanded" && Boolean(window.BB_BUDDY_CARDS);
    $("buddy-view-simple").setAttribute("aria-pressed", String(!expanded));
    $("buddy-view-expanded").setAttribute("aria-pressed", String(expanded));
    faces.hidden = expanded;
    details.hidden = !expanded;
    if (expanded) {
      const grid = document.createElement("div");
      grid.className = "collection-grid";
      grid.append(...window.BB_BUDDY_CARDS());
      details.replaceChildren(grid);
    } else {
      details.replaceChildren();
      renderFaces();
    }
    dialog.scrollTop = 0;
  }

  button.addEventListener("click", () => {
    buddies.load();
    // Always opens on Simple, so a child sees the same thing every time.
    showView("simple");
    dialog.showModal();
  });
  $("buddy-view-simple").addEventListener("click", () => showView("simple"));
  $("buddy-view-expanded").addEventListener("click", () => showView("expanded"));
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
