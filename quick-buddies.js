/* One-tap buddy switching on the first screen, shown before a brush starts. */
(() => {
  "use strict";

  const buddies = window.BB_BUDDIES;
  const app = window.BrushBuddies;
  const scene = document.getElementById("adv-scene");
  const area = document.getElementById("buddy-area");
  if (!buddies || !app || !scene || !area) return;

  const bar = document.createElement("div");
  bar.className = "quick-buddies";
  bar.id = "quick-buddies";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Switch buddy");
  const track = document.createElement("div");
  track.className = "quick-buddies-track";
  bar.append(track);

  const recentKey = () => "brushBuddiesRecentV1" + (window.BB_PROFILE_SCOPE ? ":" + window.BB_PROFILE_SCOPE : "");

  function readRecent() {
    try {
      const list = JSON.parse(localStorage.getItem(recentKey()));
      return Array.isArray(list) ? list.filter(id => buddies.get(id)) : [];
    } catch {
      return [];
    }
  }

  // Order is fixed while the app is open, so a face never jumps away after a tap.
  let order = [];
  let orderScope = null;
  let shown = "";
  // The row waits while a finished trip's treasure is on its way: switching would skip it.
  const REVEAL_MS = 2000;
  let revealing = 0;

  function update() {
    const s = app.snapshot();
    const adventure = s.experience === "adventure";
    const idle = !revealing && (s.phase === "done" || (s.sessionElapsed === 0 && ["ready", "motion-wait"].includes(s.phase)));

    if (orderScope !== s.profileScope) {
      orderScope = s.profileScope;
      order = readRecent();
      shown = "";
    }

    const available = buddies.available();
    const visitor = adventure ? buddies.daily() : "";
    const ids = [...new Set([visitor, ...order, ...available])]
      .filter(id => id && (id === visitor || available.includes(id)));

    // Over the trail in Adventure so nothing moves when brushing starts; under the name otherwise.
    const host = adventure ? scene : area;
    if (bar.parentElement !== host) host.append(bar);
    bar.classList.toggle("on-trail", adventure);
    bar.classList.toggle("resting", !idle);

    const key = visitor + "|" + ids.join(",");
    const rebuilt = key !== shown;
    if (rebuilt) {
      shown = key;
      track.replaceChildren(...ids.map(id => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "quick-buddy" + (id === visitor ? " visitor" : "");
        button.dataset.buddy = id;
        button.setAttribute("aria-label", "Brush with " + buddies.nickname(id) + (id === visitor ? ", today’s visitor" : ""));
        const art = document.createElement("img");
        art.src = buddies.art(id);
        art.alt = "";
        art.width = 48;
        art.height = 48;
        art.draggable = false;
        button.append(art);
        return button;
      }));
    }

    let current = null;
    for (const button of track.children) {
      const on = button.dataset.buddy === s.buddy;
      if (on && button.getAttribute("aria-pressed") !== "true") current = button;
      button.setAttribute("aria-pressed", String(on));
    }
    // Bring a newly chosen face into view without scrolling the page.
    current ||= rebuilt ? track.querySelector('[aria-pressed="true"]') : null;
    if (current) {
      const face = current.getBoundingClientRect(), view = bar.getBoundingClientRect();
      if (face.left < view.left) bar.scrollLeft -= view.left - face.left + 8;
      else if (face.right > view.right) bar.scrollLeft += face.right - view.right + 8;
    }
  }

  track.addEventListener("click", event => {
    const button = event.target.closest(".quick-buddy");
    if (!button) return;
    document.dispatchEvent(new CustomEvent("bb:choose", { detail: button.dataset.buddy }));
    document.dispatchEvent(new CustomEvent("bb:greet"));
  });

  // Picks from the Journal count as recent too.
  document.addEventListener("bb:choose", event => {
    if (!buddies.get(event.detail)) return;
    try {
      const list = [event.detail, ...readRecent().filter(id => id !== event.detail)].slice(0, 12);
      localStorage.setItem(recentKey(), JSON.stringify(list));
    } catch {}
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
  // A buddy can join after the last render of a brush.
  document.addEventListener("bb:reward", update);
  new MutationObserver(update).observe(document.getElementById("unlock-status"), { childList: true });
  update();
})();
