/* Whole-body animals for Adventure Mode.
   Animals whose Twemoji art is only a face sit facing you on a small drawn
   body and walk the trail on a big-headed one. The rest move as whole
   sprites, so a penguin waddles and an owl flaps.
   Local coordinates: facing right, feet on y = 0. */
(() => {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  function el(parent, tag, attributes) {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent.appendChild(node);
    return node;
  }
  const g = (parent, cls) => el(parent, "g", cls ? { class: cls } : {});
  const set = (node, transform) => node.setAttribute("transform", transform);

  /* id: [plan, body colour, accent colour, scale, extra]
     Plans: quad, heavy, tall, neck, small, low, hop, waddle, wader, fly, flutter,
     swim, ceph, jelly, crab, turtle, snail, snake, ape, seal. */
  const ANIMALS = {
    cat: ["quad", "#f2a541", "#fbd9a0", 1, "tail-up"], dog: ["quad", "#c98b4e", "#f1d7b5", 1, "tail-up"],
    fox: ["quad", "#e8742c", "#fff3e6", 1, "bushy"], wolf: ["quad", "#8e959e", "#e3e6ea", 1.05, "bushy"],
    lion: ["quad", "#e0a540", "#f6d690", 1.1, "tuft"], tiger: ["quad", "#ef8a2e", "#2b2b2b", 1.1, "stripes"],
    leopard: ["quad", "#e7b45a", "#5a4126", 1.05, "spots"], raccoon: ["quad", "#8b8f96", "#3b3d42", 0.95, "ringed"],
    skunk: ["quad", "#2f2f35", "#f4f4f4", 0.9, "skunk"], boar: ["quad", "#6e5545", "#4a382c", 1, "thin"],
    pig: ["quad", "#f4a7b9", "#f8c6d2", 0.95, "curly"], sheep: ["quad", "#f4f1ea", "#3a3a3a", 1, "wool"],
    goat: ["quad", "#e9e2d6", "#8a7a66", 1, "thin"], koala: ["heavy", "#9aa3ad", "#d8dde2", 0.75, "none"],
    unicorn: ["tall", "#f6f0ff", "#f5a6d6", 1, "mane"], horse: ["tall", "#9a5f3a", "#3a2416", 1.05, "mane"],
    donkey: ["tall", "#9b9aa0", "#5a5a60", 1, "thin"], deer: ["tall", "#b8794a", "#f4e6d4", 1, "short"],
    zebra: ["tall", "#f4f4f4", "#2b2b2b", 1.05, "stripes"], llama: ["neck", "#efe3cf", "#c9b79a", 1, "short"],
    camel: ["neck", "#d4a464", "#b88848", 1.1, "hump"], giraffe: ["neck", "#e9b04e", "#9a5a28", 1.15, "spots"],
    bear: ["heavy", "#8a5a3c", "#6b432c", 1.15, "none"], panda: ["heavy", "#f4f4f4", "#2b2b2b", 1.1, "panda"],
    elephant: ["heavy", "#9ea7b3", "#8a939f", 1.3, "thin"], rhinoceros: ["heavy", "#a3a3a8", "#8a8a90", 1.25, "thin"],
    hippopotamus: ["heavy", "#a68aa8", "#c7aec8", 1.25, "thin"], bison: ["heavy", "#6b4a32", "#4a3222", 1.2, "hump"],
    moose: ["heavy", "#6e4b33", "#4e3423", 1.2, "short"], cow: ["heavy", "#f4f4f4", "#2b2b2b", 1.15, "spots"],
    mouse: ["small", "#a9a9b3", "#f2b6c4", 0.75, "long"], hamster: ["small", "#e8b070", "#fbe7cc", 0.75, "none"],
    hedgehog: ["small", "#8a6a4e", "#d9c2a5", 0.8, "spikes"], squirrel: ["small", "#b9653a", "#e9b88a", 0.8, "squirrel"],
    beaver: ["small", "#8a5a35", "#5e3c22", 0.95, "paddle"], badger: ["low", "#6f6f73", "#e8e8e8", 0.95, "short"],
    otter: ["low", "#7a5235", "#c9a27a", 0.95, "long"], crocodile: ["low", "#5c8a4a", "#8fbf6a", 1.2, "croc"],
    lizard: ["low", "#8fbf4a", "#c8e08a", 0.8, "long"],
    bunny: ["hop", "#b8bcc8", "#f1f2f6", 0.9, "puff"], kangaroo: ["hop", "#c08050", "#e6c09a", 1.15, "roo"],
    frog: ["hop", "#6dbb4a", "#c8e88a", 0.8, "none"],
    penguin: ["waddle", "#2b2f3a", "#f4f4f4", 0.95, "none"], duck: ["waddle", "#b08a5a", "#f2a23a", 0.85, "none"],
    goose: ["waddle", "#e3e3e3", "#f2a23a", 0.95, "none"], swan: ["waddle", "#f7f7f7", "#f2a23a", 1, "none"],
    chicken: ["waddle", "#f4f4f4", "#f2a23a", 0.85, "none"], turkey: ["waddle", "#7a5235", "#e2a64b", 1, "fan"],
    peacock: ["waddle", "#2a7fa8", "#3fa66a", 1, "peacock"], flamingo: ["wader", "#f49ac1", "#f7c3da", 1, "none"],
    owl: ["fly", "#9a6a45", "#e8cfa8", 0.9, "none"], eagle: ["fly", "#6b4a32", "#f4f4f4", 1.05, "none"],
    parrot: ["fly", "#e94b3c", "#3c7be9", 0.9, "none"], dove: ["fly", "#e8eef4", "#c9d3dd", 0.85, "none"],
    bat: ["fly", "#5b4a6e", "#3a2e48", 0.9, "bat"],
    butterfly: ["flutter", "#f39c3c", "#6b3c1e", 0.85, "none"], bee: ["flutter", "#f2c230", "#2b2b2b", 0.75, "bee"],
    dolphin: ["swim", "#6d9fc6", "#dce9f4", 1.1, "none"], whale: ["swim", "#4f7aa8", "#c9dbea", 1.4, "none"],
    shark: ["swim", "#8aa0b2", "#eef2f5", 1.2, "fin"], shrimp: ["swim", "#f49b7a", "#fbd1bf", 0.7, "none"],
    octopus: ["ceph", "#e5677d", "#f6a7b5", 1, "none"], squid: ["ceph", "#f2a07b", "#fbd1bf", 1, "none"],
    jellyfish: ["jelly", "#c9a3e8", "#efe1fa", 1, "none"], crab: ["crab", "#e45a3c", "#f3a08a", 0.9, "none"],
    lobster: ["crab", "#d2452e", "#ef8a74", 1, "none"], ladybug: ["crab", "#e0402f", "#2b2b2b", 0.75, "dots"],
    turtle: ["turtle", "#6aa564", "#8a6a3c", 1, "none"], snail: ["snail", "#d7a35a", "#e8c79a", 0.85, "none"],
    snake: ["snake", "#6bb04a", "#b6dd8a", 1, "none"], seal: ["seal", "#8e9aa6", "#c3ccd5", 1.05, "none"],
    monkey: ["ape", "#9a6a45", "#e8c9a6", 0.95, "curl"], gorilla: ["ape", "#3b3b40", "#5b5b62", 1.2, "none"],
    orangutan: ["ape", "#c8642a", "#e8975e", 1.1, "none"], sloth: ["ape", "#a08a6e", "#d4c3a8", 1, "slow"]
  };

  // Gait cycles per second while walking. Brushing moves the animal only a few
  // units a second, so the gait runs on time rather than distance.
  const CADENCE = { quad: 1.7, heavy: 0.9, tall: 1.4, neck: 1.1, small: 2.6, low: 1.8, hop: 1.1, waddle: 2.2, wader: 1.2,
    fly: 1.4, flutter: 2.6, swim: 0.9, ceph: 0.8, jelly: 0.6, crab: 2.4, turtle: 0.9, snail: 0.6, snake: 1.2, ape: 1.3, seal: 1.2 };

  /* Animals whose Twemoji art is only a face get a drawn body in two poses:
     "plush" sits facing you, "walker" is a big-headed side body for the trail.
     Both share the same head, and the feet are on y = 0. */
  /* id: [body, belly, tail] */
  const CHIBI = {
    cat: ["#f2a541", "#fbd9a0", "tail"], dog: ["#c98b4e", "#f4c7b5", "tail"], fox: ["#e8742c", "#fff3e6", "bushy"],
    wolf: ["#66757f", "#ccd6dd", "bushy"], bear: ["#8a5a3c", "#c9976f", "nub"], panda: ["#f7f7f7", "#ffffff", "panda"],
    lion: ["#e0a540", "#f8dfa0", "tuft"], tiger: ["#ef8a2e", "#ffe3c2", "stripes"], frog: ["#6dbb4a", "#dcefa8", "frog"],
    bunny: ["#b8bcc8", "#f6f7fb", "puff"], koala: ["#9aa3ad", "#e4e9ee", "nub"], unicorn: ["#f6f0ff", "#ffffff", "rainbow"],
    horse: ["#b5603f", "#d99e82", "mane"], cow: ["#f4f4f4", "#ffd9e0", "spots"], pig: ["#f4a7b9", "#fbd0da", "curly"],
    boar: ["#a8553f", "#c1694f", "thin"], raccoon: ["#8b8f96", "#e1e8ed", "ringed"], mouse: ["#9aaab4", "#e1e8ed", "long"],
    hamster: ["#e8b070", "#fff0d8", "nub"], moose: ["#8a4632", "#c1694f", "nub"], deer: ["#c1694f", "#f4d9c6", "fawn"],
    gorilla: ["#3b4048", "#66757f", "none"], orangutan: ["#d8620f", "#e9a66a", "none"]
  };
  // Hooves: [colour] for the animals that stand on them.
  const HOOF = { cow: "#5a4334", moose: "#3b2418", deer: "#5a2a1c", horse: "#292f33", boar: "#5a2a1c", pig: "#d9607a", unicorn: "#f5a6d6" };
  // Faces whose emoji art is a side view or already has arms, so they use a drawn head.
  const OWN_HEADS = new Set(["unicorn", "horse", "orangutan"]);

  const oval = (parent, cx, cy, rx, ry, fill, extra) => el(parent, "ellipse", { cx, cy, rx, ry, fill, ...extra });
  const shape = (parent, d, fill, extra) => el(parent, "path", { d, fill, ...extra });
  const line = (parent, d, color, width, extra) => el(parent, "path", { d, fill: "none", stroke: color, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round", ...extra });

  function tail(parent, kind, x, y, color, accent) {
    const place = g(parent);
    set(place, `translate(${x} ${y})`);
    const t = g(place);
    if (kind === "tail") line(t, "M0 0C18 4 26-8 20-22", color, 8);
    else if (kind === "stripes") { line(t, "M0 0C18 4 26-8 20-22", color, 8); line(t, "M0 0C18 4 26-8 20-22", "#3a2416", 8, { "stroke-dasharray": "3 9" }); }
    else if (kind === "bushy") { shape(t, "M-2 6C26 14 38-8 22-30C20-14 8-6-4-4Z", color); shape(t, "M22-30C30-20 31-10 27-6C22-14 21-22 22-30Z", accent); }
    else if (kind === "ringed") { line(t, "M0 0C18 4 26-8 20-22", color, 11); line(t, "M0 0C18 4 26-8 20-22", shade(color, .55), 11, { "stroke-dasharray": "5 9" }); }
    else if (kind === "tuft") { line(t, "M0 0C18 6 28-6 24-18", color, 5); oval(t, 24, -21, 6, 7, "#9a5a28"); }
    else if (kind === "puff") oval(t, 4, 0, 9, 9, accent);
    else if (kind === "curly") line(t, "M0 0c12 2 12-12 4-10s-2 10 10 4", shade(color), 3.5);
    else if (kind === "long") line(t, "M0 0C16 10 30 0 28-16", "#f4abba", 3.5);
    else if (kind === "thin") { line(t, "M0 0C10 0 16 6 18 14", color, 4); oval(t, 18, 16, 3, 5, shade(color, .6)); }
    else if (kind === "fawn") oval(t, 3, -4, 6, 9, "#fff3e6", { transform: "rotate(35 3 -4)" });
    else if (kind === "rainbow") { shape(t, "M-2-6C22-12 30 10 20 22C18 8 10 6-4 6Z", "#f5a6d6"); line(t, "M2-2C16-4 22 6 19 15", "#b9a7f0", 3); }
    else if (kind === "mane") { shape(t, "M-2-6C22-12 30 10 20 24C18 8 10 6-4 6Z", "#292f33"); }
    else if (kind === "spots") { line(t, "M0 0C14 2 20 8 20 18", color, 4); oval(t, 20, 20, 4, 6, "#333333"); }
    else if (kind !== "none" && kind !== "frog") oval(t, 0, 0, 5, 5, shade(color, .9));
    return t;
  }

  function plush(parent, id) {
    const [c, a, k] = CHIBI[id];
    const limb = k === "panda" ? "#2b2b2b" : shade(c, .86);
    const wag = tail(parent, k, 70, 94, k === "panda" ? "#2b2b2b" : c, a);
    oval(parent, 35, 105, 11, 7, limb);
    oval(parent, 65, 105, 11, 7, limb);
    shape(parent, "M50 58C72 58 78 82 76 92C74 106 64 108 50 108C36 108 26 106 24 92C22 82 28 58 50 58Z", c);
    oval(parent, 50, 89, 15, 16, a);
    if (k === "stripes") line(parent, "M27 84l8 2M26 94l8 0M73 84l-8 2M74 94l-8 0", "#3a2416", 3.5);
    if (k === "spots") { oval(parent, 32, 82, 7, 9, "#333333"); oval(parent, 69, 97, 6, 6, "#333333"); oval(parent, 50, 94, 11, 9, a); }
    oval(parent, 31, 80, 6, 11, limb, { transform: "rotate(24 31 80)" });
    oval(parent, 69, 80, 6, 11, limb, { transform: "rotate(-24 69 80)" });
    if (HOOF[id]) { oval(parent, 35, 109, 8, 3.5, HOOF[id]); oval(parent, 65, 109, 8, 3.5, HOOF[id]); }
    else if (k === "frog") { oval(parent, 27, 108, 6, 3.5, limb); oval(parent, 73, 108, 6, 3.5, limb); }
    else { oval(parent, 35, 106, 5, 3, a, { opacity: .85 }); oval(parent, 65, 106, 5, 3, a, { opacity: .85 }); }
    return wag;
  }

  function walker(parent, id) {
    const [c, a, k] = CHIBI[id];
    const limb = k === "panda" ? "#2b2b2b" : shade(c, .86), far = shade(limb, .85);
    const flip = g(parent);
    set(flip, "translate(20 78) scale(-1 1)");
    const wag = tail(flip, k, 0, 0, k === "panda" ? "#2b2b2b" : c, a);
    const leg = (x, fill) => {
      const pivot = g(parent);
      el(pivot, "rect", { x: -6.5, y: -2, width: 13, height: 23, rx: 6.5, fill });
      if (HOOF[id]) el(pivot, "rect", { x: -6.5, y: 15, width: 13, height: 6, rx: 3, fill: HOOF[id] });
      return [pivot, x];
    };
    const legs = [leg(30.5, far), leg(60.5, far)];
    shape(parent, "M16 82C16 66 30 62 48 62C70 62 84 68 84 84C84 100 68 102 48 102C28 102 16 98 16 82Z", c);
    oval(parent, 52, 94, 22, 8, a, { opacity: .9 });
    if (k === "stripes") line(parent, "M30 66l2 12M42 63l2 13", "#3a2416", 4);
    if (k === "spots") { oval(parent, 32, 77, 9, 7, "#333333"); oval(parent, 50, 70, 6, 5, "#333333"); }
    legs.push(leg(36.5, limb), leg(68.5, limb));
    const swing = (angles) => legs.forEach(([pivot, x], i) => set(pivot, `translate(${x} 90) rotate(${angles[i].toFixed(1)})`));
    swing([10, -8, -8, 10]);
    return { wag, swing };
  }

  /* The two bodies and their shared head, scaled so the head stays about 64px. */
  function chibi(rig, id, head, size) {
    const holder = g(rig);
    set(holder, `scale(${size.toFixed(3)})`);
    const sit = g(holder, "avatar-sit");
    const walk = g(holder, "avatar-walk");
    const fit = 64 / 72, stride = 64 / 70;
    const sitting = g(sit), walking = g(walk);
    set(sitting, `scale(${fit.toFixed(4)}) translate(-50 -111)`);
    set(walking, `scale(${stride.toFixed(4)}) translate(-58 -111)`);
    plush(sitting, id);
    const legs = walker(walking, id);
    let face = head;
    if (OWN_HEADS.has(id)) {
      face = el(holder, "image", { width: 64, height: 64, class: "creek-buddy", href: "animals/heads/" + id + ".svg" });
    } else holder.appendChild(face);
    const show = moving => {
      sit.setAttribute("display", moving ? "none" : "inline");
      walk.setAttribute("display", moving ? "inline" : "none");
      face.setAttribute("x", ((moving ? (44 - 58) * stride : (14 - 50) * fit)).toFixed(1));
      face.setAttribute("y", ((moving ? (20 - 111) * stride : (4 - 111) * fit)).toFixed(1));
    };
    return { show, legs };
  }

  // A darker version of a hex colour for legs and far-side parts.
  function shade(hex, k = 0.78) {
    const n = parseInt(String(hex).slice(1), 16);
    if (!Number.isFinite(n)) return hex;
    const f = v => Math.round(v * k).toString(16).padStart(2, "0");
    return "#" + f(n >> 16 & 255) + f(n >> 8 & 255) + f(n & 255);
  }

  /* Build an animal into `group` (cleared first). The head image keeps the
     existing class and 64px size. Returns { pose(distance, moving), hover }. */
  /* Animals whose Twemoji art is only a face get a drawn body (above). The rest
     are already whole animals, with direction set in the shared SVG artwork. */
  const FACES = new Set(["cat", "bunny", "koala", "dog", "fox", "bear", "panda", "lion", "frog", "tiger", "unicorn", "mouse",
    "hamster", "wolf", "raccoon", "deer", "moose", "gorilla", "orangutan", "boar", "cow", "pig", "horse"]);
  // How a whole-animal sprite moves, by body plan.
  const SPRITE_MOTION = { hop: "hop", waddle: "waddle", wader: "waddle", fly: "fly", flutter: "fly", swim: "swim",
    ceph: "pulse", jelly: "pulse", crab: "shuffle", snake: "slither", snail: "slither", turtle: "walk", seal: "walk" };
  const SPRITE_HOVER = { fly: 40, swim: 26, pulse: 30 };

  function spriteMotion(motion, p) {
    const s = Math.sin(p);
    switch (motion) {
      case "hop": {
        // Crouch, launch, airborne arc, land with a squash, settle.
        const t = ((p / (Math.PI * 2)) % 1 + 1) % 1;
        if (t < 0.15) return { y: 0, rotate: 0, sx: 1.1, sy: 0.88 };
        if (t < 0.25) return { y: -4, rotate: -10, sx: 0.92, sy: 1.12 };
        if (t < 0.75) return { y: -24 * Math.sin(Math.PI * (t - 0.25) / 0.5), rotate: -8 + 16 * (t - 0.25) / 0.5, sx: 1, sy: 1 };
        if (t < 0.85) return { y: 0, rotate: 0, sx: 1.1, sy: 0.9 };
        return { y: 0, rotate: 0, sx: 1, sy: 1 };
      }
      case "waddle": return { y: -Math.abs(s) * 3, rotate: s * 9, sx: 1, sy: 1, pivot: s > 0 ? 8 : -8 };
      case "fly": return { y: Math.sin(p * 0.7) * 7, rotate: Math.sin(p * 0.7) * 3, sx: 1, sy: 1 + Math.sin(p * 2) * 0.06 };
      case "swim": return { y: s * 6, rotate: s * 6, sx: 1, sy: 1 };
      case "pulse": return { y: -Math.abs(s) * 10, rotate: 0, sx: 1 + Math.sin(p * 2) * 0.05, sy: 1 - Math.sin(p * 2) * 0.07 };
      case "shuffle": return { y: -Math.abs(Math.sin(p * 2)) * 2, rotate: Math.sin(p * 2) * 3, sx: 1, sy: 1, dx: Math.sin(p * 2) * 3 };
      case "slither": return { y: 0, rotate: 0, sx: 1 + s * 0.06, sy: 1 - s * 0.03, skew: s * 6 };
      default: return { y: -Math.abs(s) * 4, rotate: s * 3, sx: 1, sy: 1 - Math.abs(Math.cos(p)) * 0.035 };
    }
  }

  /* Build an animal into `group` (cleared first). The head image keeps its
     class and 64px size; whole animals are scaled by a wrapper instead.
     Returns { pose(distance, moving), hover, sprite }. */
  function build(group, id, head) {
    group.replaceChildren();
    const [plan, color, accent, scale, extra] = ANIMALS[id] || ANIMALS.cat;
    const mover = el(group, "g", { class: "avatar-mover" });
    const breathe = el(mover, "g", { class: "avatar-breathe" });
    const cadence = CADENCE[plan] || 1.5;
    let phase = 0;
    let clock = null;
    const advance = moving => {
      const now = typeof performance !== "undefined" ? performance.now() : 0;
      if (moving && clock !== null) phase += Math.min(0.1, (now - clock) / 1000) * cadence * Math.PI * 2;
      clock = moving ? now : null;
    };

    if (!FACES.has(id)) {
      const size = Math.max(0.85, Math.min(1.5, scale * 1.15));
      const motion = SPRITE_MOTION[plan] || "walk";
      const hover = (SPRITE_HOVER[motion] || 0) * size;
      const holder = el(breathe, "g", { class: "avatar-sprite", transform: `scale(${size})` });
      head.setAttribute("x", -32);
      head.setAttribute("y", -62);
      holder.appendChild(head);
      return {
        plan, hover, sprite: true,
        pose(distance, moving) {
          advance(moving);
          const m = spriteMotion(motion, moving || hover ? phase : 0);
          const pivot = (m.pivot || 0) * size;
          set(mover, `translate(${((m.dx || 0) * size).toFixed(1)} ${(-hover + m.y * size).toFixed(1)}) translate(${pivot} 0) rotate(${m.rotate.toFixed(1)}) translate(${-pivot} 0) skewX(${(m.skew || 0).toFixed(1)}) scale(${m.sx.toFixed(3)} ${m.sy.toFixed(3)})`);
        }
      };
    }

    const rig = g(breathe, "avatar-rig");
    // A small range of sizes: a mouse is still smaller than a bear, but both read on a phone.
    const parts = chibi(rig, CHIBI[id] ? id : "cat", head, Math.max(0.9, Math.min(1.15, 0.5 + scale / 2)));
    parts.show(false);
    return {
      plan, hover: 0, sprite: false,
      pose(distance, moving) {
        advance(moving);
        parts.show(Boolean(moving));
        const s = Math.sin(moving ? phase : 0);
        if (!moving) { set(mover, "translate(0 0)"); return; }
        set(parts.legs.wag, `rotate(${(s * 10).toFixed(1)})`);
        if (plan === "hop") {
          const m = spriteMotion("hop", phase);
          parts.legs.swing([10, -8, -8, 10]);
          set(mover, `translate(0 ${m.y.toFixed(1)}) rotate(${m.rotate.toFixed(1)}) scale(${m.sx.toFixed(3)} ${m.sy.toFixed(3)})`);
        } else {
          parts.legs.swing([-26 * s, 26 * s, 26 * s, -26 * s]);
          set(mover, `translate(0 ${(-Math.abs(Math.cos(phase)) * 3).toFixed(1)}) rotate(2)`);
        }
      }
    };
  }

  window.BB_AVATAR = { build, plan: id => (ANIMALS[id] || ANIMALS.cat)[0], ids: Object.keys(ANIMALS), faces: [...FACES] };
})();
