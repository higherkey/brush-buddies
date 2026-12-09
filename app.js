(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const LEGACY_ANIMALS = {
    cat: ["🐱", "Toebean the Cat", "meow"],
    bunny: ["🐰", "Bubbles the Bunny", "squeak"],
    koala: ["🐨", "Koko the Koala", "koala"],
    dog: ["🐶", "Scout the Puppy", "woof"],
    fox: ["🦊", "Finn the Fox", "yip"],
    bear: ["🐻", "Benny the Bear", "growl"],
    panda: ["🐼", "Pippa the Panda", "chirp"],
    penguin: ["🐧", "Pebble the Penguin", "squeak"],
    owl: ["🦉", "Ollie the Owl", "hoot"],
    lion: ["🦁", "Leo the Lion", "roar"],
    frog: ["🐸", "Freddie the Frog", "ribbit"],
    tiger: ["🐯", "Tilly the Tiger", "growl"],
    elephant: ["🐘", "Ellie the Elephant", "trumpet"],
    unicorn: ["🦄", "Star the Unicorn", "magic"]
  };

  const COLLECTION = window.BB_BUDDIES;
  const ANIMALS = COLLECTION ? Object.fromEntries(COLLECTION.catalog.map(a => [a.id, [a.emoji, a.name, a.sound]])) : LEGACY_ANIMALS;

  const DEFAULT_STAGES = [
    { id: "top", name: "Top teeth", icon: "🌸", tip: "Reach those top teeth with gentle little circles.", seconds: 30 },
    { id: "bottom", name: "Bottom teeth", icon: "🌷", tip: "Give those bottom teeth some love.", seconds: 30 },
    { id: "front", name: "Front teeth", icon: "😁", tip: "Brush the front, gently and carefully.", seconds: 30 },
    { id: "tongue", name: "Tongue", icon: "👅", tip: "Give your tongue a gentle brush.", seconds: 30 }
  ];

  const AUDIO = window.BB_AUDIO;
  const parseMelody = AUDIO ? AUDIO.parseMelody : () => ({ error: "Audio unavailable." });
  const songOptions = AUDIO ? AUDIO.songOptions : () => [["", "Use default music"], ["silent", "🔇 No music this stage"]];

  /* A stage may override the default music: "" = default, "silent" = none, or a song key. */
  function stageSongKey() {
    const o = settings.stages[stageIndex]?.sound || "";
    return o && o !== "silent" ? o : settings.song;
  }

  function stageIsSilent() {
    return settings.stages[stageIndex]?.sound === "silent";
  }

  const DEFAULTS = {
    theme: "random",
    song: "sparkle",
    customMelody: "C5 E5 G5 E5 C5 E5 G5 C6",
    customTempo: "normal",
    volume: 0.85,
    breakSeconds: 3,
    animalSounds: true,
    uiSounds: true,
    musicOn: true,
    appearance: "auto",
    animations: true,
    reducedMotion: false,
    motionSensitivity: "medium",
    motionRegion: "center",
    motionTarget: "auto",
    motionTargetX: 0.5,
    motionTargetY: 0.6,
    motionTargetSize: 0.5,
    motionAutoPause: false,
    motionBrushType: "manual",
    experience: "adventure",
    storyText: false,
    stages: DEFAULT_STAGES
  };

  const KEY = "brushBuddiesSettingsV2";
  const ACTIVE_KEY = "brushBuddiesActiveSessionV1";
  const RECOVERY_KEY = "brushBuddiesStoppedBrushV1";
  const CIRC = 2 * Math.PI * 99;
  const GRACE = 3500;
  const CAMERA_WARN_MS = 2000;
  const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

  function scopedKey(base) {
    return base + (window.BB_PROFILE_SCOPE ? ":" + window.BB_PROFILE_SCOPE : "");
  }

  function cloneStages(a) {
    return a.map((s, i) => ({
      id: String(s.id || "stage" + i),
      name: String(s.name || "Stage " + (i + 1)),
      icon: String(s.icon || "✨"),
      tip: String(s.tip || "Keep going!"),
      seconds: Math.max(5, Math.min(180, Number(s.seconds) || 30)),
      sound: String(s.sound || "")
    }));
  }

  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "{}");
      return {
        ...DEFAULTS,
        ...v,
        stages: cloneStages(v.stages || DEFAULT_STAGES)
      };
    } catch {
      return { ...DEFAULTS, stages: cloneStages(DEFAULT_STAGES) };
    }
  }

  let settings = load();
  let selected = settings.experience === "adventure" && COLLECTION ? COLLECTION.daily() : settings.theme === "random" ? randomTheme() : settings.theme;
  if (COLLECTION && settings.experience === "simple" && !COLLECTION.unlocked(selected)) selected = "cat";
  let visitorDate = COLLECTION?.load().daily.date;
  let sessionId = crypto.randomUUID();
  let stageIndex = 0;
  let stageLeft = 0;
  let breakLeft = 0;
  let phase = "ready";
  let pausedFrom = "running";
  let clock = null;
  let audio = null;
  let sessionElapsed = 0;
  const stageProgress = {}; // seconds left per stage id, so switching stages never loses progress
  const skippedStages = {}; // stage id -> true when intentionally skipped or passed partway
  let lastStoppedBrush = null;
  let wakeLock = null;
  let wakeLockPending = null;
  let cameraWarned = false;
  let pokeCount = 0;

  let stream = null;
  let cameraStarting = false;
  let motionOn = false;
  let motionArmed = false;
  let motionActive = false;
  let lastMove = 0;
  let cameraHelper = null;
  let cameraGeneration = 0;
  let replayURL = null;
  let cameraStatus = "";
  let cameraCalibrating = false;
  let cameraAreaPreview = false;
  let pendingAreaPreview = false;
  let lastFaceAt = 0;
  let sawMovement = false;
  const video = $("motion-preview");
  const overlay = $("motion-overlay");

  let hold = null;
  let dragging = false;
  let dragIndex = null;

  function getAudioContext() {
    if (!audio) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audio = new AudioCtx();
    }
    if (audio && audio.state === "suspended") {
      audio.resume().catch(() => {});
    }
    return audio;
  }

  function currentHabitat() {
    const sceneHabitat = $("adv-scene")?.dataset.habitat;
    if (sceneHabitat) return sceneHabitat;
    return COLLECTION?.get(selected)?.habitat || "";
  }

  const soundEngine = AUDIO ? AUDIO.createEngine(getAudioContext, () => ({
    volume: settings.volume,
    musicOn: settings.musicOn,
    uiSounds: settings.uiSounds,
    animalSounds: settings.animalSounds,
    stageSilent: stageIsSilent(),
    phase,
    pausedFrom,
    stageIndex,
    stageLeft,
    songKey: stageSongKey(),
    customMelody: settings.customMelody,
    customTempo: settings.customTempo,
    motionActive,
    habitat: currentHabitat()
  })) : null;

  /* Screen Wake Lock keeps mobile devices awake while brushing so the timer isn't lost to screen sleep. */
  async function syncWakeLock() {
    if (!navigator.wakeLock?.request) return;
    const active = (phase === "running" || phase === "break") && !document.hidden;
    if (active) {
      if (!wakeLock && !wakeLockPending) {
        wakeLockPending = navigator.wakeLock.request("screen").then(sentinel => {
          wakeLockPending = null;
          const stillActive = (phase === "running" || phase === "break") && !document.hidden;
          if (!stillActive) {
            sentinel.release().catch(() => {});
            return;
          }
          wakeLock = sentinel;
          sentinel.addEventListener("release", () => {
            if (wakeLock === sentinel) wakeLock = null;
          }, { once: true });
        }).catch(() => {
          wakeLockPending = null;
        });
        await wakeLockPending;
      }
    } else if (wakeLock) {
      const sentinel = wakeLock;
      wakeLock = null;
      try { await sentinel.release(); } catch {}
    }
  }

  /* Appearance: "auto" follows the device, otherwise force light or dark. */
  const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function applyAppearance() {
    const dark = settings.appearance === "dark" || (settings.appearance !== "light" && Boolean(darkQuery?.matches));
    document.documentElement.dataset.scheme = dark ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#12291f" : "#fffaf0");
  }

  function randomTheme() {
    const a = COLLECTION ? COLLECTION.available() : Object.keys(ANIMALS);
    return a[Math.floor(Math.random() * a.length)];
  }

  function animal() {
    return ANIMALS[selected] || ANIMALS.cat;
  }

  function total() {
    return settings.stages.reduce((n, s) => n + s.seconds, 0);
  }

  /* Seconds left in stage i: its saved progress, or its full time if untouched. */
  function leftOf(i) {
    const s = settings.stages[i];
    const saved = stageProgress[s.id];
    return saved === undefined ? s.seconds : Math.min(saved, s.seconds);
  }

  function saveStageLeft() {
    const s = settings.stages[stageIndex];
    if (!s) return;
    // A finished stage that was revisited but not brushed stays finished.
    if (stageProgress[s.id] === 0 && stageLeft === s.seconds) return;
    stageProgress[s.id] = stageLeft;
  }

  function hasProgress() {
    return sessionElapsed > 0 ||
      Object.keys(skippedStages).length > 0 ||
      settings.stages.some((s, i) => leftOf(i) < s.seconds);
  }

  function captureBrushSnapshot() {
    return {
      v: 1,
      sessionId,
      buddy: selected,
      stageIndex,
      stageLeft,
      breakLeft,
      pausedFrom: phase === "break" ? "break" : pausedFrom,
      sessionElapsed,
      stageProgress: { ...stageProgress },
      skippedStages: { ...skippedStages },
      stages: settings.stages.map(s => ({ id: s.id, seconds: s.seconds })),
      savedAt: Date.now()
    };
  }

  function persistActiveBrush() {
    try {
      const key = scopedKey(ACTIVE_KEY);
      if (phase === "done" || !hasProgress()) {
        localStorage.removeItem(key);
        return;
      }
      localStorage.setItem(key, JSON.stringify(captureBrushSnapshot()));
    } catch {}
  }

  function clearStoppedBrush() {
    lastStoppedBrush = null;
    try { localStorage.removeItem(scopedKey(RECOVERY_KEY)); } catch {}
  }

  function saveStoppedBrush(snap) {
    if (!snap) return;
    lastStoppedBrush = snap;
    try { localStorage.setItem(scopedKey(RECOVERY_KEY), JSON.stringify(snap)); } catch {}
  }

  function loadStoredSnapshot(baseKey) {
    try {
      const raw = JSON.parse(localStorage.getItem(scopedKey(baseKey)) || "null");
      if (!raw || raw.v !== 1 || !Number.isFinite(raw.savedAt)) return null;
      if (Date.now() - raw.savedAt > SESSION_MAX_AGE_MS) return null;
      return raw;
    } catch {
      return null;
    }
  }

  function restoreBrushSnapshot(snap, { announce } = {}) {
    if (!snap || !settings.stages.length) return false;
    stopClock();
    sessionId = typeof snap.sessionId === "string" && snap.sessionId ? snap.sessionId : crypto.randomUUID();
    if (snap.buddy && ANIMALS[snap.buddy]) {
      const allowed = !COLLECTION || COLLECTION.unlocked(snap.buddy) || (settings.experience === "adventure" && COLLECTION.daily() === snap.buddy);
      if (allowed) selected = snap.buddy;
    }
    Object.keys(stageProgress).forEach(k => delete stageProgress[k]);
    Object.keys(skippedStages).forEach(k => delete skippedStages[k]);
    const validIds = new Set(settings.stages.map(s => s.id));
    if (snap.stageProgress && typeof snap.stageProgress === "object") {
      for (const s of settings.stages) {
        const val = Number(snap.stageProgress[s.id]);
        if (Number.isFinite(val) && val >= 0) stageProgress[s.id] = Math.min(s.seconds, Math.round(val));
      }
    }
    if (snap.skippedStages && typeof snap.skippedStages === "object") {
      for (const [id, flag] of Object.entries(snap.skippedStages)) {
        if (flag && validIds.has(id)) skippedStages[id] = true;
      }
    }
    stageIndex = Math.max(0, Math.min(settings.stages.length - 1, Number(snap.stageIndex) || 0));
    const curStage = settings.stages[stageIndex];
    const restoredLeft = Number(snap.stageLeft);
    stageLeft = Number.isFinite(restoredLeft)
      ? Math.max(0, Math.min(curStage.seconds, Math.round(restoredLeft)))
      : leftOf(stageIndex);
    if (stageLeft === 0 && nextPending() >= 0) {
      stageIndex = nextPending();
      stageLeft = leftOf(stageIndex);
    }
    breakLeft = Math.max(0, Math.min(10, Number(snap.breakLeft) || 0));
    pausedFrom = snap.pausedFrom === "break" && breakLeft > 0 ? "break" : "running";
    sessionElapsed = Math.max(0, Number(snap.sessionElapsed) || 0);
    phase = motionOn && cameraPauses() ? "motion-wait" : "paused";
    motionArmed = false;
    dance(false);
    $("buddy-area").classList.remove("celebrate");
    clearStoppedBrush();
    applyTheme();
    renderStages();
    render();
    persistActiveBrush();
    if (announce) say(announce);
    return true;
  }

  /* Next stage, in order and wrapping around, that still has time left (-1 if none). */
  function nextPending() {
    const n = settings.stages.length;
    for (let k = 1; k < n; k++) {
      const i = (stageIndex + k) % n;
      if (leftOf(i) > 0 && !skippedStages[settings.stages[i].id]) return i;
    }
    return -1;
  }

  function remaining() {
    return settings.stages.reduce((n, s, i) => n + (i === stageIndex ? stageLeft : leftOf(i)), 0);
  }

  function fmt(n) {
    return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {}
  }

  function say(t) {
    $("message").textContent = t;
    $("announcer").textContent = t;
  }

  /* The brushing experiences use these events to render and award progress. */
  function emit(name, detail) {
    document.dispatchEvent(new CustomEvent("bb:" + name, { detail }));
  }

  function discoverAction(action) {
    emit("discovery-action", action);
  }

  function snapshot() {
    const duration = total();
    return {
      phase,
      pausedFrom,
      stageIndex,
      stageLeft,
      stageSeconds: settings.stages[stageIndex]?.seconds || 0,
      stageCount: settings.stages.length,
      stage: settings.stages[stageIndex] ? { ...settings.stages[stageIndex] } : null,
      sessionElapsed,
      buddy: selected,
      buddyName: animal()[1],
      buddyEmoji: animal()[0],
      sessionId,
      profileScope: window.BB_PROFILE_SCOPE || '',
      progress: duration ? Math.max(0, Math.min(1, (duration - remaining()) / duration)) : 0,
      experience: settings.experience,
      storyText: settings.storyText,
      calm: !settings.animations || settings.reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      brushing: motionActive
    };
  }

  function renderModeButton() {
    $("mode-toggle").textContent = settings.experience === "adventure" ? "Switch to Timer" : "Switch to Adventure";
  }

  function setExperience(mode) {
    settings.experience = mode === "adventure" ? "adventure" : "simple";
    if (COLLECTION) {
      selected = settings.experience === "adventure" ? COLLECTION.daily() : COLLECTION.unlocked(settings.theme) ? settings.theme : "cat";
      applyTheme();
    }
    save();
    $("app").dataset.mode = settings.experience;
    $("experience-select").value = settings.experience;
    renderModeButton();
    render();
  }

  function tone(f, d = 0.14, type = "sine", v = 0.14) {
    soundEngine?.tone(f, d, type, v);
  }

  function victorySound() {
    soundEngine?.victorySound();
  }

  function renderMusicButton() {
    const b = $("music-toggle");
    if (!b) return;
    b.setAttribute("aria-pressed", String(settings.musicOn));
    b.textContent = settings.musicOn ? "♫ Music on" : "♫ Music off";
    b.classList.toggle("enabled", settings.musicOn);
  }

  function syncMusic() {
    soundEngine?.syncMusic();
  }

  function toggleMusic() {
    settings.musicOn = !settings.musicOn;
    save();
    renderMusicButton();
    syncMusic();
    say(settings.musicOn ? "♪ Music will play while you brush!" : "Music off. Nice and quiet!");
  }

  function animalSound(id = selected, opts = {}) {
    const entry = ANIMALS[id] || animal();
    soundEngine?.animalSound(id, entry[2], opts);
  }

  function applyTheme() {
    const a = animal();
    const art = document.createElement('img');
    art.src = 'animals/' + (ANIMALS[selected] ? selected : 'cat') + '.svg';
    art.alt = '';
    art.width = 120;
    art.height = 120;
    $("buddy-emoji").replaceChildren(art);
    const quickArt = art.cloneNode();
    quickArt.width = 24;
    quickArt.height = 24;
    $("quick-buddy-emoji").replaceChildren(quickArt);
    $("buddy-name").textContent = a[1];
    $("app").dataset.theme = selected;
    $("app").dataset.mode = settings.experience;
    renderModeButton();
    $("buddy").setAttribute("aria-label", a[1]);
    $("app").classList.toggle("animations-on", settings.animations);
    $("app").classList.toggle("reduced-motion", settings.reducedMotion);
    if (!settings.animations || settings.reducedMotion) {
      $("buddy").classList.remove("is-dancing");
    } else if (motionActive) {
      $("buddy").classList.add("is-dancing");
    }
  }

  function dance(on) {
    const next = Boolean(on);
    const visual = next && settings.animations && !settings.reducedMotion;
    const changed = motionActive !== next;
    motionActive = next;
    $("buddy").classList.toggle("is-dancing", visual);
    if (changed) emit("render", snapshot());
  }

  function buddyQuip() {
    const nick = COLLECTION?.nickname(selected) || animal()[1].split(" ")[0];
    const lines = phase === "done"
      ? [nick + " does a victory spin! Sparkling smile!", "High paw from " + nick + "!"]
      : phase === "break"
      ? [nick + " stretches its paws! Ready in a moment.", "Deep breath with " + nick + "!"]
      : phase === "paused" || phase === "motion-paused"
      ? [nick + " is waiting right here! Tap Resume when ready.", "High paw! Ready to keep going with " + nick + "?"]
      : phase === "running"
      ? [nick + " cheers you on! Keep brushing!", "Go, go, go! " + nick + " loves those circles!", "Sparkle power! " + nick + " is cheering!"]
      : ["Hi! " + nick + " is ready to brush with you!", nick + " wags happily! Press Start when ready."];
    return lines[pokeCount++ % lines.length];
  }

  /* Touching or pressing the buddy makes it react visually and vocally in both modes. */
  function pokeBuddy() {
    const buddy = $("buddy");
    if (settings.animations && buddy) {
      buddy.classList.remove("poked");
      void buddy.offsetWidth; // restart the animation on rapid taps
      buddy.classList.add("poked");
    }
    if (settings.experience === "adventure" && settings.animations && !settings.reducedMotion) {
      window.BB_SCENE?.cheer?.();
    }
    animalSound(selected, { excited: true });
    if (settings.uiSounds && (!settings.animalSounds || pokeCount % 2 === 0)) {
      soundEngine?.tapSparkle?.();
    }
    if (!settings.storyText || phase !== "running") {
      say(buddyQuip());
    }
  }

  function renderStages() {
    const host = $("zone-track");
    host.innerHTML = "";
    settings.stages.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "zone" + (i === stageIndex ? " active" : "") + (i < stageIndex ? " done" : "");
      b.dataset.index = i;
      b.innerHTML = '<span class="zone-icon"></span><span class="zone-meta"></span><progress class="zone-progress" max="100" value="0"></progress>';
      b.querySelector(".zone-icon").textContent = s.icon;
      b.querySelector(".zone-meta").textContent = fmt(s.seconds);
      b.setAttribute("aria-label", "Stage " + (i + 1) + ": " + s.name + ", " + fmt(s.seconds) + ". Drag to reorder.");
      b.title = s.name;
      host.appendChild(b);
    });
  }

  function render() {
    const br = phase === "break" || (phase === "paused" && pausedFrom === "break");
    const left = remaining();
    const all = total();
    const s = settings.stages[stageIndex];

    $("time").textContent = fmt(br ? breakLeft : stageLeft);
    $("total-time").textContent = fmt(left) + " left";
    $("status-text").textContent = "Brushing time " + fmt(sessionElapsed);

    // CSS Custom Property update instead of inline style attribute mutation
    const strokeOffset = CIRC * (1 - (all ? Math.max(0, all - left) / all : 0));
    document.documentElement.style.setProperty("--stroke-dashoffset", String(strokeOffset));

    // Adventure's small ring only has room for one short word; the speech line says the rest.
    const compact = settings.experience === "adventure";
    $("time-caption").textContent =
      phase === "done" ? (compact ? "DONE!" : "ALL DONE!") :
      br ? (compact ? "BREAK" : "TINY BREAK") :
      phase === "motion-wait" ? (compact ? "WAITING" : "WAITING TO BRUSH") :
      phase === "motion-paused" ? (compact ? "PAUSED" : "PAUSED — BRUSHING STOPPED") :
      phase === "paused" ? "PAUSED" :
      phase === "ready" ? (compact ? "READY" : "READY TO BRUSH") : (compact ? "BRUSH!" : "THIS STAGE");

    $("zone-title").textContent =
      phase === "done" ? "You did it! Sparkling smile!" :
      br ? "Paws up! A tiny breather…" :
      (s?.name || "Brushing time");

    document.querySelectorAll(".zone").forEach((b, i) => {
      const st = settings.stages[i];
      if (!st) return;
      const isActive = i === stageIndex && phase !== "done";
      const curLeft = isActive ? stageLeft : leftOf(i);
      const skipped = !!skippedStages[st.id];
      const isDone = phase === "done" || (!isActive && !skipped && stageProgress[st.id] === 0);
      const isPartial = !isActive && !isDone && !skipped && curLeft < st.seconds;
      b.classList.toggle("active", isActive);
      b.classList.toggle("done", isDone);
      b.classList.toggle("skipped", skipped && phase !== "done");
      b.classList.toggle("partial", isPartial);
      const meta = b.querySelector(".zone-meta");
      if (meta) {
        meta.textContent = phase === "done" || isDone ? "✓" : skipped ? "⏭" : curLeft + "s";
      }
      const prog = b.querySelector(".zone-progress");
      if (prog) {
        const pct = phase === "done" || isDone || skipped ? 100 : st.seconds ? Math.round(((st.seconds - curLeft) / st.seconds) * 100) : 0;
        prog.value = Math.max(0, Math.min(100, pct));
      }
    });

    const done = phase === "done";
    $("start-button").hidden = !["ready", "done"].includes(phase);
    $("start-button").classList.toggle("again", done);
    $("start-button-icon").textContent = done ? "↻" : "▶";
    $("start-button-label").textContent = done ? "Brush again" : "Start brushing";
    // Once finished, Brush again is the one way forward; Start over would be a second button for the same thing.
    $("reset-button").hidden = done;
    $("pause-button").hidden = !["running", "break", "paused", "motion-wait", "motion-paused"].includes(phase);
    const skipBtn = $("skip-button");
    if (skipBtn) skipBtn.hidden = done || settings.stages.length < 2;

    const scrubber = $("progress-scrubber");
    const scrubberRow = $("scrubber-row");
    const scrubberReadout = $("scrubber-readout");
    if (scrubber && scrubberRow) {
      scrubberRow.hidden = done || all <= 0;
      const elapsedTarget = Math.max(0, all - left);
      scrubber.max = String(Math.max(1, all));
      scrubber.value = String(Math.min(all, elapsedTarget));
      if (scrubberReadout) scrubberReadout.textContent = fmt(elapsedTarget) + " / " + fmt(all);
    }

    const recoverBanner = $("recover-banner");
    if (recoverBanner) {
      recoverBanner.hidden = !lastStoppedBrush || done || sessionElapsed >= 5;
    }

    const waitingForStart = phase === "motion-wait" && !motionArmed;
    const canPause = ["running", "break"].includes(phase) || (phase === "motion-wait" && motionArmed);
    $("pause-button-icon").textContent = canPause ? "Ⅱ" : "▶";
    $("pause-button-label").textContent = waitingForStart ? "Start brushing" : canPause ? "Pause" : "Resume";
    $("timer-ring").setAttribute("aria-label",
      done ? "Brush again" : canPause ? "Pause brushing" : waitingForStart || phase === "ready" ? "Start brushing" : "Resume brushing");
    $("pause-button").setAttribute("aria-label", waitingForStart ? "Start brushing" : canPause ? "Pause brushing" : "Resume brushing");

    $("motion-toggle").classList.toggle("enabled", motionOn);
    $("motion-toggle").setAttribute("aria-pressed", String(motionOn));
    $("motion-toggle-label").textContent = motionOn ? "Camera on" : "Camera off";
    $("camera-view").hidden = !motionOn;
    $("camera-view").dataset.region = settings.motionRegion;
    syncMusic();
    void syncWakeLock();
    persistActiveBrush();
    emit("render", snapshot());
  }

  function stopClock() {
    if (clock !== null) clearInterval(clock);
    clock = null;
  }

  function reset({ recordRecovery = true } = {}) {
    if (recordRecovery && phase !== "done" && hasProgress()) {
      saveStoppedBrush(captureBrushSnapshot());
    } else if (!recordRecovery) {
      clearStoppedBrush();
    }
    sessionId = crypto.randomUUID();
    stopClock();
    sessionElapsed = 0;
    Object.keys(stageProgress).forEach(k => delete stageProgress[k]);
    Object.keys(skippedStages).forEach(k => delete skippedStages[k]);
    stageIndex = 0;
    stageLeft = settings.stages[0].seconds;
    breakLeft = 0;
    phase = motionOn && cameraPauses() ? "motion-wait" : "ready";
    motionArmed = false;
    cameraWarned = false;
    dance(false);
    $("buddy-area").classList.remove("celebrate");
    emit("reset", null);
    render();
    say(motionOn ? "Camera helper is ready. Press Start, then brush to begin." : "Ready for the trail? Grab your toothbrush!");
  }

  function speakStage() {
    const s = settings.stages[stageIndex];
    say(s.tip);
    animalSound();
    soundEngine?.stageStart();
  }

  function finish() {
    stopClock();
    phase = "done";
    stageLeft = 0;
    clearStoppedBrush();
    dance(false);
    render();
    say("Hooray! You finished brushing. High paw, " + (COLLECTION?.nickname(selected) || animal()[1].split(" ")[0]) + "!");
    $("buddy-area").classList.add("celebrate");
    animalSound(selected, { excited: true });
    victorySound();
    emit("finish", snapshot());
  }

  function advance() {
    if (nextPending() < 0) {
      finish();
      return;
    }
    if (settings.breakSeconds) {
      phase = "break";
      breakLeft = settings.breakSeconds;
      soundEngine?.breakStart();
      say("Tiny break! Wiggle your fingers, then let's go again.");
      render();
    } else {
      nextStage();
    }
  }

  function nextStage() {
    const next = nextPending();
    if (next < 0) {
      finish();
      return;
    }
    stageIndex = next;
    stageLeft = leftOf(next);
    phase = "running";
    speakStage();
    render();
  }

  function tick() {
    if (phase === "running" || phase === "break") {
      sessionElapsed++;
      if (sessionElapsed >= 5 && lastStoppedBrush) clearStoppedBrush();
    }
    if (phase === "running") {
      stageLeft--;
      if (stageLeft <= 0) stageLeft = 0;
      saveStageLeft();
      if (stageLeft >= 1 && stageLeft <= 3) soundEngine?.countdownPip(stageLeft);
      if (stageLeft === 0) {
        advance();
      } else {
        render();
      }
    } else if (phase === "break") {
      breakLeft--;
      if (breakLeft <= 0) {
        breakLeft = 0;
        nextStage();
      } else {
        render();
      }
    }
  }

  function start() {
    if (phase === "done") reset({ recordRecovery: false });
    refreshDailyVisitor();
    if (motionOn && phase === "motion-wait" && motionArmed) {
      motionArmed = false;
      pausedFrom = breakLeft > 0 ? "break" : "running";
      phase = "paused";
      stopClock();
      dance(false);
      say("Paused. Press the big button when you're ready!");
      render();
      return;
    }
    if (["ready", "paused", "motion-paused", "motion-wait"].includes(phase)) {
      if (cameraAreaPreview) setAreaPreview(false);
      lastMove = performance.now();
      sawMovement = false;
      if (motionOn) motionArmed = true;
      if (motionOn && cameraPauses()) {
        motionArmed = true;
        phase = "motion-wait";
        say("Ready! Brush back and forth to wake your buddy.");
        render();
      } else {
        if (phase === "ready") {
          phase = "running";
          speakStage();
        } else {
          phase = pausedFrom;
          say("Welcome back! You've got this!");
        }
        render();
        clock = setInterval(tick, 1000);
      }
    } else if (["running", "break"].includes(phase)) {
      pausedFrom = phase;
      motionArmed = false;
      stopClock();
      phase = "paused";
      dance(false);
      say("Taking a tiny break? Press start when you're ready.");
      render();
    }
  }

  function jump(i) {
    if (i < 0 || i >= settings.stages.length) return;
    const wasRunning = phase === "running";
    const wasPaused = phase === "paused" || phase === "motion-paused";
    stopClock();
    saveStageLeft();
    const targetStage = settings.stages[i];
    if (skippedStages[targetStage.id]) {
      delete skippedStages[targetStage.id];
      delete stageProgress[targetStage.id];
    }
    stageIndex = i;
    stageLeft = leftOf(i) > 0 ? leftOf(i) : targetStage.seconds;
    breakLeft = 0;
    pausedFrom = "running";
    phase = motionOn && cameraPauses() ? "motion-wait" : wasRunning ? "running" : wasPaused ? "paused" : "ready";
    if (wasRunning && !(motionOn && cameraPauses())) {
      speakStage();
      clock = setInterval(tick, 1000);
    } else {
      const partial = stageLeft < targetStage.seconds;
      say("Jumped to " + targetStage.name + (partial ? ". " + fmt(stageLeft) + " left to go." : "."));
    }
    render();
  }

  /* Intentionally skip the current stage (or break) and move forward along the trail. */
  function skipStage() {
    if (phase === "done") return;
    if (phase === "break" || (phase === "paused" && pausedFrom === "break")) {
      const wasPausedInBreak = phase === "paused";
      breakLeft = 0;
      pausedFrom = "running";
      soundEngine?.skipSound();
      if (wasPausedInBreak) {
        const next = nextPending();
        if (next < 0) {
          finish();
          return;
        }
        stageIndex = next;
        stageLeft = leftOf(next);
        say("Skipped break. Next up: " + settings.stages[next].name + ".");
        render();
      } else {
        nextStage();
      }
      return;
    }
    const cur = settings.stages[stageIndex];
    if (!cur) return;
    const prevLeft = stageLeft;
    stageLeft = 0;
    stageProgress[cur.id] = 0;
    skippedStages[cur.id] = true;
    const next = nextPending();
    if (next < 0) {
      if (sessionElapsed > 0) {
        finish();
        return;
      }
      // Guard against finishing with zero brushing time if all stages were skipped before starting.
      delete skippedStages[cur.id];
      delete stageProgress[cur.id];
      stageLeft = prevLeft > 0 ? prevLeft : cur.seconds;
      say("Almost there! Press Start to brush this last stop, or Start over.");
      render();
      return;
    }
    const wasRunning = phase === "running";
    stageIndex = next;
    stageLeft = leftOf(next);
    breakLeft = 0;
    soundEngine?.skipSound();
    if (wasRunning) {
      speakStage();
    } else {
      say("Skipped " + cur.name + ". Next up: " + settings.stages[next].name + ".");
    }
    render();
  }

  /* Start or scrub partway through the session, updating stages and the trail animation together. */
  function seekToElapsed(targetSeconds) {
    if (phase === "done" || !settings.stages.length) return;
    const all = total();
    const maxSeek = all > 5 ? all - 5 : Math.max(0, all - 1);
    const clamped = Math.max(0, Math.min(maxSeek, Math.round(targetSeconds)));
    Object.keys(stageProgress).forEach(k => delete stageProgress[k]);
    Object.keys(skippedStages).forEach(k => delete skippedStages[k]);
    let acc = 0;
    for (let i = 0; i < settings.stages.length; i++) {
      const st = settings.stages[i];
      if (clamped >= acc + st.seconds) {
        stageProgress[st.id] = 0;
        skippedStages[st.id] = true;
        acc += st.seconds;
      } else {
        stageIndex = i;
        stageLeft = st.seconds - (clamped - acc);
        stageProgress[st.id] = stageLeft;
        break;
      }
    }
    breakLeft = 0;
    pausedFrom = "running";
    if (phase === "break") phase = "running";
    const cur = settings.stages[stageIndex];
    say(clamped > 0
      ? "Starting partway through at " + cur.name + " (" + fmt(stageLeft) + " left)."
      : "Back to the start of the trail!");
    render();
  }

  function switchTab(id) {
    document.querySelectorAll(".settings-tab").forEach(b => b.classList.toggle("active", b.dataset.panel === id));
    document.querySelectorAll(".settings-panel").forEach(p => p.classList.toggle("active", p.id === id));
  }

  function persistStagePlan() {
    settings.totalSeconds = total();
    save();
    render();
  }

  function renderEditor() {
    const host = $("stage-editor");
    host.innerHTML = "";
    settings.stages.forEach((s, i) => {
      const card = document.createElement("div");
      card.className = "stage-edit-card";
      card.dataset.index = i;
      card.innerHTML =
        '<div class="stage-edit-heading"><span class="stage-drag-handle" role="button" tabindex="0" aria-label="Drag or press up and down arrows to reorder stage">⠿</span><span class="stage-edit-number"></span><button class="text-button remove-stage" type="button">Remove</button></div>' +
        '<div class="stage-fields"><label>Picture<input class="stage-icon-input" maxlength="4"></label><label>Stage name<input class="stage-name-input" maxlength="28"></label><label>Seconds<input class="stage-seconds-input" type="number" min="5" max="180" step="5"></label></div>' +
        '<label class="tip-field">Reminder<textarea class="stage-tip-input" rows="2" maxlength="140"></textarea></label>' +
        '<label class="tip-field">Music for this stage<select class="select-control stage-sound-input"></select></label>';
      card.querySelector(".stage-edit-number").textContent = "Stage " + (i + 1);

      const icon = card.querySelector(".stage-icon-input");
      const name = card.querySelector(".stage-name-input");
      const sec = card.querySelector(".stage-seconds-input");
      const tip = card.querySelector(".stage-tip-input");
      const sound = card.querySelector(".stage-sound-input");
      songOptions().forEach(([value, label]) => sound.appendChild(new Option(label, value)));
      sound.value = songOptions().some(o => o[0] === s.sound) ? s.sound : "";

      icon.value = s.icon;
      name.value = s.name;
      sec.value = s.seconds;
      tip.value = s.tip;

      icon.addEventListener("input", e => {
        s.icon = e.target.value || "✨";
        persistStagePlan();
      });
      name.addEventListener("input", e => {
        s.name = e.target.value || "New stage";
        persistStagePlan();
      });
      sec.addEventListener("change", e => {
        s.seconds = Math.max(5, Math.min(180, Number(e.target.value) || 30));
        delete stageProgress[s.id];
        e.target.value = s.seconds;
        persistStagePlan();
      });
      tip.addEventListener("input", e => {
        s.tip = e.target.value;
        persistStagePlan();
      });
      sound.addEventListener("change", e => {
        s.sound = e.target.value;
        persistStagePlan();
      });
      card.querySelector(".remove-stage").addEventListener("click", () => {
        if (settings.stages.length < 2) return;
        settings.stages.splice(i, 1);
        stageIndex = Math.min(stageIndex, settings.stages.length - 1);
        persistStagePlan();
        renderEditor();
      });
      host.appendChild(card);
    });
  }

  function populate() {
    if (COLLECTION) {
      COLLECTION.load();
      const select = $("theme-select");
      select.replaceChildren(new Option("Surprise me (unlocked buddies)", "random"));
      COLLECTION.catalog.forEach(a => {
        const unlocked = COLLECTION.unlocked(a.id);
        const option = new Option(a.name + (unlocked ? "" : " (locked)"), a.id);
        option.disabled = !unlocked;
        select.add(option);
      });
    }
    $("theme-select").value = settings.theme;
    $("song-select").value = settings.song || "sparkle";
    $("custom-melody").value = settings.customMelody;
    $("custom-tempo").value = settings.customTempo;
    const vol = Math.round((Number.isFinite(Number(settings.volume)) ? Number(settings.volume) : 0.85) * 100);
    if ($("volume-slider")) $("volume-slider").value = String(vol);
    if ($("volume-readout")) $("volume-readout").textContent = vol + "%";
    checkCustomMelody();
    $("appearance-select").value = settings.appearance;
    $("break-select").value = String(settings.breakSeconds);
    $("animal-sounds").checked = settings.animalSounds;
    $("ui-sounds").checked = settings.uiSounds;
    $("animations").checked = settings.animations;
    $("reduced-motion").checked = settings.reducedMotion;
    $("experience-select").value = settings.experience;
    $("story-text").checked = settings.storyText;
    $("motion-sensitivity").value = settings.motionSensitivity;
    $("motion-region").value = settings.motionRegion;
    $("motion-target").value = settings.motionTarget;
    $("motion-target-x").value = String(Math.round((1 - settings.motionTargetX) * 100));
    $("motion-target-y").value = String(Math.round(settings.motionTargetY * 100));
    $("motion-target-size").value = String(Math.round(settings.motionTargetSize * 100));
    $("motion-auto-pause").checked = settings.motionAutoPause;
    $("motion-brush-type").value = settings.motionBrushType;
    $("manual-target-controls").hidden = settings.motionTarget !== "manual";
    $("motion-auto-pause").disabled = settings.motionBrushType === "electric";
    renderEditor();
  }

  function checkCustomMelody() {
    const r = parseMelody($("custom-melody").value);
    const help = $("custom-melody-help");
    help.textContent = r.error || "Looks good! " + r.melody.length + " steps. Pick My Melody as your music or for a stage.";
    help.classList.toggle("error-text", Boolean(r.error));
    return !r.error;
  }

  let stagesBeforeDialog = "";

  function stageSignature(list) {
    return JSON.stringify((list || []).map(s => [s.id, s.seconds]));
  }

  function saveUI() {
    const previous = { ...settings };
    const old = settings.theme;
    settings.theme = $("theme-select").value;
    settings.song = $("song-select").value;
    if (checkCustomMelody()) settings.customMelody = $("custom-melody").value.trim();
    settings.customTempo = $("custom-tempo").value;
    if ($("volume-slider")) settings.volume = Math.max(0.1, Math.min(1.2, Number($("volume-slider").value) / 100));
    soundEngine?.setVolume(settings.volume);
    settings.appearance = $("appearance-select").value;
    settings.breakSeconds = Number($("break-select").value);
    settings.animalSounds = $("animal-sounds").checked;
    settings.uiSounds = $("ui-sounds").checked;
    settings.animations = $("animations").checked;
    settings.reducedMotion = $("reduced-motion").checked;
    settings.experience = $("experience-select").value === "adventure" ? "adventure" : "simple";
    settings.storyText = $("story-text").checked;
    settings.motionSensitivity = $("motion-sensitivity").value;
    settings.motionRegion = $("motion-region").value;
    readCameraSettings();
    settings.stages = cloneStages(settings.stages);
    settings.totalSeconds = total();
    save();
    if (old !== settings.theme) selected = settings.experience === 'adventure' && COLLECTION ? COLLECTION.daily() : settings.theme === "random" ? randomTheme() : COLLECTION && !COLLECTION.unlocked(settings.theme) ? "cat" : settings.theme;
    applyTheme();
    renderStages();
    if (stageSignature(settings.stages) !== stagesBeforeDialog) {
      if (hasProgress() && phase !== "done") {
        // Reconcile matching stages cleanly instead of wiping an active brush.
        stageIndex = Math.min(stageIndex, settings.stages.length - 1);
        stageLeft = leftOf(stageIndex);
        render();
      } else {
        reset({ recordRecovery: false });
      }
    } else {
      render();
    }
    if (!previous.reducedMotion && settings.reducedMotion) discoverAction("gentle");
    if (previous.breakSeconds !== 10 && settings.breakSeconds === 10) discoverAction("long-break");
    if (settings.song === "custom" && settings.customMelody !== DEFAULTS.customMelody &&
        !parseMelody(settings.customMelody).error) discoverAction("custom-song");
    if (previous.song !== settings.song) {
      if (settings.song === "moonlight") discoverAction("moonlight");
      if (settings.song === "bubble") discoverAction("bubble-song");
    }
    if ((previous.animalSounds || previous.uiSounds) && !settings.animalSounds && !settings.uiSounds) discoverAction("quiet");

  }

  function openSettings(tab = "buddy-panel") {
    stagesBeforeDialog = stageSignature(settings.stages);
    populate();
    switchTab(tab);
    $("settings-dialog").showModal();
  }

  function moveStage(from, to) {
    if (from === to || to < 0 || to >= settings.stages.length) return;
    const [s] = settings.stages.splice(from, 1);
    settings.stages.splice(to, 0, s);
    if (stageIndex === from) stageIndex = to;
    else if (from < stageIndex && to >= stageIndex) stageIndex--;
    else if (from > stageIndex && to <= stageIndex) stageIndex++;
    persistStagePlan();
    renderStages();
    renderEditor();
    render();
  }

  function cameraPauses() {
    return settings.motionAutoPause && settings.motionBrushType !== "electric";
  }

  function cameraOptions() {
    return { sensitivity: settings.motionSensitivity, region: settings.motionRegion,
      target: settings.motionTarget, targetX: settings.motionTargetX,
      targetY: settings.motionTargetY, targetSize: settings.motionTargetSize,
      brushType: settings.motionBrushType };
  }

  function readCameraSettings() {
    settings.motionSensitivity = $("motion-sensitivity").value;
    settings.motionRegion = $("motion-region").value;
    settings.motionTarget = $("motion-target").value;
    settings.motionTargetX = 1 - Number($("motion-target-x").value) / 100;
    settings.motionTargetY = Number($("motion-target-y").value) / 100;
    settings.motionTargetSize = Number($("motion-target-size").value) / 100;
    settings.motionAutoPause = $("motion-auto-pause").checked;
    settings.motionBrushType = $("motion-brush-type").value;
    $("manual-target-controls").hidden = settings.motionTarget !== "manual";
    $("motion-auto-pause").disabled = settings.motionBrushType === "electric";
  }

  function stopLoop() {
    cameraHelper?.stop();
    cameraHelper = null;
  }

  const CAMERA_INDICATORS = {
    off: ["Camera off", "●"],
    loading: ["Starting camera…", "…"],
    watching: ["Camera on — watching", "●"],
    brushing: ["Brushing detected!", "✦"],
    stopped: ["Stopped moving", "⏸"],
    "no-face": ["Move into view", "👀"],
    calibrating: ["Calibrating…", "◎"],
    electric: ["Camera on — electric mode", "⚡"],
    error: ["Camera unavailable", "!"]
  };

  function setCameraState(state) {
    const next = CAMERA_INDICATORS[state] ? state : "watching";
    $("camera-view").dataset.cameraState = next;
    $("motion-toggle").dataset.cameraState = next;
    const [title, glyph] = CAMERA_INDICATORS[next];
    $("motion-indicator-title").textContent = title;
    $("motion-indicator-light").textContent = glyph;
  }

  function setAreaPreview(on) {
    cameraAreaPreview = Boolean(on);
    if (cameraAreaPreview) $("camera-view").setAttribute("data-area-preview", "true");
    else $("camera-view").removeAttribute("data-area-preview");
    $("motion-preview-hide").hidden = !cameraAreaPreview;
    $("motion-preview-open").textContent = cameraAreaPreview ? "Hide camera preview" : "Preview camera to adjust area";
    if (!cameraAreaPreview) overlay.getContext("2d").clearRect(0, 0, overlay.width, overlay.height);
  }

  function cameraMessage(key, message) {
    if (key !== cameraStatus) {
      cameraStatus = key;
      $("motion-status").textContent = message;
    }
  }

  function stopCamera(resumeTimer = false) {
    cameraGeneration++;
    const wasWaiting = phase === "motion-wait";
    const wasMotionPaused = phase === "motion-paused";
    stopLoop();
    dance(false);
    pendingAreaPreview = false;
    setAreaPreview(false);
    lastFaceAt = 0;
    sawMovement = false;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    video.pause();
    video.srcObject = null;
    video.removeAttribute("src");
    video.load();
    if (replayURL) URL.revokeObjectURL(replayURL);
    replayURL = null;
    motionOn = false;
    motionArmed = false;
    if (["motion-wait", "motion-paused"].includes(pausedFrom)) pausedFrom = "running";
    cameraStarting = false;
    cameraCalibrating = false;
    $("motion-toggle").disabled = false;
    $("motion-calibrate").disabled = true;
    $("motion-replay").value = "";
    overlay.getContext("2d").clearRect(0, 0, overlay.width, overlay.height);
    setCameraState("off");
    cameraMessage("off", "Camera is off. Nothing is being watched.");
    if (resumeTimer === true && (wasWaiting || wasMotionPaused)) {
      phase = wasMotionPaused ? "running" : "ready";
      if (wasMotionPaused && clock === null) clock = setInterval(tick, 1000);
      say(wasMotionPaused ? "Camera helper off. Your timer is running normally again." : "Camera helper off. Press Start to brush normally.");
    } else if (wasWaiting || wasMotionPaused) {
      stopClock();
      phase = "paused";
    }
    render();
  }

  function pauseNoMotion() {
    if (phase === "running") {
      stopClock();
      phase = "motion-paused";
      dance(false);
      say("I can't see brushing movement. Your timer is paused—let's get brushing again!");
      setCameraState("stopped");
      cameraMessage("stopped", "No movement detected — timer paused.");
      render();
    }
  }

  function resumeMotion() {
    if (motionArmed && ["motion-wait", "motion-paused"].includes(phase)) {
      if (cameraAreaPreview) setAreaPreview(false);
      phase = breakLeft > 0 ? "break" : "running";
      say("There you go! Keep those brushing moves going!");
      if (clock === null) clock = setInterval(tick, 1000);
      render();
    }
  }

  function cameraResult(result) {
    if (!motionOn || document.hidden) return;
    if (cameraAreaPreview) {
      const context = overlay.getContext("2d");
      if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
        overlay.width = video.videoWidth || 640;
        overlay.height = video.videoHeight || 480;
      }
      context.clearRect(0, 0, overlay.width, overlay.height);
      if (result.region) {
        const r = result.region;
        context.strokeStyle = result.active ? "#9df1b5" : "#ffe16b";
        context.lineWidth = Math.max(2, overlay.width / 160);
        if (result.corners) {
          context.beginPath();
          result.corners.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
          context.closePath();
          context.stroke();
        } else context.strokeRect(r.x, r.y, r.width, r.height);
      }
    }
    const threshold = result.threshold || 0.01;
    $("motion-strength").value = Math.min(100, Math.round(((result.score || 0) / (threshold * 2.5)) * 100));
    $("motion-diagnostics").textContent =
      (result.faceFound ? "Face tracked" : settings.motionTarget === "manual" ? "Adjustable target" : "Face not found") +
      " · Motion " + Math.round((result.score || 0) * 100) + "% · " +
      (result.state || "uncertain") + " · " + (result.latency || 0) + " ms processing · Up to 10 samples/sec" +
      (replayURL ? " · Local test video" : "");
    const now = performance.now();
    if (result.faceFound) lastFaceAt = now;
    const calibrationFinished = ["complete", "failed"].includes(result.calibration);
    const calibrating = cameraCalibrating || result.state === "calibrating" || ["quiet", "brushing"].includes(result.calibration);
    if (calibrating) {
      if (cameraPauses() && phase === "running") pauseNoMotion();
      dance(false);
      lastMove = now;
      if (calibrationFinished) {
        cameraCalibrating = false;
        setCameraState(result.calibration === "complete" ? "watching" : "error");
        cameraMessage("calibration-" + result.calibration, result.calibration === "complete"
          ? "Calibration complete. Brush normally to move your buddy."
          : "Calibration could not separate brushing from stillness. Try again with better lighting or a smaller target.");
        return;
      }
      setCameraState("calibrating");
      cameraMessage("calibration-" + result.calibration, result.calibration === "brushing"
        ? "Now brush normally for three seconds. Keep your face in view."
        : "Learning the camera noise. Hold still for two seconds and keep your face in view.");
      return;
    }
    if (result.active) {
      sawMovement = true;
      lastMove = Number.isFinite(result.now) ? result.now : now;
      cameraWarned = false;
      if (cameraPauses()) resumeMotion();
      dance(phase === "running");
      setCameraState("brushing");
      cameraMessage("brushing", "Brushing movement detected. Keep going!");
    } else {
      dance(false);
      const elapsedIdle = now - lastMove;
      const isStopped = elapsedIdle > GRACE && (phase === "running" || phase === "motion-paused" || sawMovement);
      if (cameraPauses() && phase === "running" && elapsedIdle > CAMERA_WARN_MS && !cameraWarned) {
        cameraWarned = true;
        soundEngine?.cameraWarning();
        setCameraState("stopped");
        cameraMessage("warning", "Keep brushing in view — pausing soon if movement stops!");
      }
      if (cameraPauses() && phase === "running" && elapsedIdle > GRACE) pauseNoMotion();
      if (result.calibration === "failed") {
        setCameraState("error");
        cameraMessage("calibration-failed", "Calibration could not separate brushing from stillness. Try again with better lighting or a smaller target.");
      } else if (result.state === "uncertain" && result.reason === "no-face") {
        if (lastFaceAt > 0 && now - lastFaceAt <= 800) return;
        setCameraState("no-face");
        cameraMessage("uncertain", "Bring your face into view, or choose an adjustable target in Camera settings.");
      } else if (settings.motionBrushType === "electric") {
        setCameraState("electric");
        cameraMessage("electric", "Electric brush: the timer keeps running. Tiny vibrations may not be visible to the camera.");
      } else if (cameraWarned && cameraPauses() && phase === "running") {
        setCameraState("stopped");
      } else if (isStopped) {
        setCameraState("stopped");
        cameraMessage("stopped", phase === "motion-paused"
          ? "No movement detected — timer paused."
          : "Stopped moving — keep brushing!");
      } else if (result.state === "uncertain" && (result.reason === "stale-frame" || (result.score || 0) === 0)) {
        setCameraState("watching");
        cameraMessage("uncertain", "Camera is warming up — keep brushing!");
      } else {
        setCameraState("watching");
        cameraMessage("idle-" + result.calibration, result.calibration === "complete"
          ? "Calibration saved for this camera session. Brush normally to move your buddy."
          : cameraPauses() ? "Waiting for brushing movement. Keep the brush near your mouth inside the target."
            : "Camera Assist is watching for movement. Your timer runs normally after Start.");
      }
    }
  }

  async function startCamera(file = null) {
    if (cameraStarting || motionOn) return;
    if (!window.Worker || !window.OffscreenCanvas || !window.createImageBitmap ||
        (!file && !navigator.mediaDevices?.getUserMedia)) {
      $("camera-view").hidden = false;
      cameraMessage("unsupported", "Camera tracking needs a current browser on HTTPS or localhost. The regular timer still works.");
      return;
    }
    const generation = ++cameraGeneration;
    cameraStarting = true;
    $("motion-toggle").disabled = true;
    $("camera-view").hidden = false;
    setAreaPreview(false);
    setCameraState("loading");
    cameraMessage("loading", file ? "Opening your local test video…" : "Opening your camera and loading face tracking…");
    try {
      if (file) {
        replayURL = URL.createObjectURL(file);
        video.src = replayURL;
        video.loop = true;
      } else {
        const opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 20, max: 30 } },
          audio: false
        });
        if (generation !== cameraGeneration) { opened.getTracks().forEach(t => t.stop()); return; }
        stream = opened;
        video.srcObject = stream;
        stream.getVideoTracks()[0].addEventListener("ended", () => {
          if (generation === cameraGeneration) cameraFailure(new Error("The camera disconnected."));
        }, { once: true });
      }
      await video.play();
      if (generation !== cameraGeneration) return;
      cameraHelper = new window.BrushCamera(cameraResult, cameraFailure);
      cameraHelper.configure(cameraOptions());
      await cameraHelper.start(video);
      if (generation !== cameraGeneration) return;
      cameraStarting = false;
      $("motion-toggle").disabled = false;
      $("motion-calibrate").disabled = false;
      motionOn = true;
      motionArmed = phase === "running" || phase === "break";
      lastMove = performance.now();
      lastFaceAt = lastMove;
      sawMovement = false;
      if (cameraPauses() && (phase === "ready" || phase === "paused")) phase = "motion-wait";
      render();
      setCameraState("watching");
      cameraMessage("ready", "Camera is on and watching. Press Start to brush, or Calibrate to learn your movement.");
      if (pendingAreaPreview) {
        pendingAreaPreview = false;
        setAreaPreview(true);
        $("motion-preview-hide").focus();
      }
    } catch (error) {
      if (generation !== cameraGeneration) return;
      cameraFailure(error);
    }
  }

  function cameraFailure(error) {
    const strict = cameraPauses();
    const wasRunning = phase === "running" || phase === "break";
    stopCamera();
    if (strict && wasRunning) {
      stopClock();
      pausedFrom = phase;
      phase = "paused";
      render();
    }
    $("camera-view").hidden = false;
    setCameraState("error");
    cameraMessage("error", error?.name === "NotAllowedError"
      ? "Camera permission was denied. The regular timer still works."
      : "Camera tracking could not start or stopped. Reload and try again; the regular timer still works.");
  }

  function gestures() {
    let activeContainer = null;
    let activeItem = null;
    let activePointer = null;
    let startX = 0;
    let startY = 0;
    let dragStarted = false;
    let suppressClick = false;

    const HOLD_MS = 380; // press and hold this long before a stage can be dragged
    const HOLD_SLOP = 10; // moving further than this (px) before the hold finishes cancels it

    const clearHold = () => {
      if (hold !== null) clearTimeout(hold);
      hold = null;
    };

    // Nothing is captured on a plain tap, so taps and scrolling keep working normally.
    const begin = (e, container, item) => {
      if (e.button !== undefined && e.button !== 0) return;
      clearHold();
      activeContainer = container;
      activeItem = item;
      activePointer = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dragStarted = false;
      dragIndex = Number(item.dataset.index);
      hold = setTimeout(() => {
        hold = null;
        if (!activeContainer) return;
        dragStarted = true;
        dragging = true;
        suppressClick = true;
        activeItem.classList.add("dragging");
        try {
          activeContainer.setPointerCapture(activePointer);
        } catch {}
        if (navigator.vibrate) navigator.vibrate(15);
        say("Picked up " + (settings.stages[dragIndex]?.name || "stage") + ". Drag to move it.");
      }, HOLD_MS);
    };

    const reorderAt = e => {
      if (!activeContainer || activePointer !== e.pointerId) return;
      if (!dragStarted) {
        // Moved before the hold finished: this is a swipe or scroll, not a drag.
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > HOLD_SLOP) {
          clearHold();
          activeContainer = null;
          activeItem = null;
          activePointer = null;
        }
        return;
      }
      const selector = activeContainer.id === "zone-track" ? ".zone" : ".stage-edit-card";
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(selector);
      if (!over || !activeContainer.contains(over)) return;
      const next = Number(over.dataset.index);
      if (Number.isInteger(next) && next !== dragIndex) {
        moveStage(dragIndex, next);
        dragIndex = next;
        activeItem = activeContainer.querySelector(selector + '[data-index="' + next + '"]');
        if (activeItem) activeItem.classList.add("dragging");
      }
    };

    const finish = () => {
      if (!activeContainer) return;
      clearHold();
      document.querySelectorAll(".dragging").forEach(el => el.classList.remove("dragging"));
      if (dragStarted) {
        setTimeout(() => {
          suppressClick = false;
        }, 180);
      }
      activeContainer = null;
      activeItem = null;
      activePointer = null;
      dragStarted = false;
      dragging = false;
      dragIndex = null;
    };

    $("zone-track").addEventListener("click", e => {
      const b = e.target.closest(".zone");
      if (!b) return;
      if (suppressClick) {
        e.preventDefault();
        return;
      }
      jump(Number(b.dataset.index));
    });

    $("zone-track").addEventListener("pointerdown", e => {
      const b = e.target.closest(".zone");
      if (b) begin(e, $("zone-track"), b);
    });

    $("stage-editor").addEventListener("pointerdown", e => {
      const handle = e.target.closest(".stage-drag-handle");
      if (!handle) return;
      const card = handle.closest(".stage-edit-card");
      if (card) begin(e, $("stage-editor"), card);
    });

    $("stage-editor").addEventListener("keydown", e => {
      const handle = e.target.closest(".stage-drag-handle");
      if (!handle) return;
      const card = handle.closest(".stage-edit-card");
      if (!card) return;
      const idx = Number(card.dataset.index);
      const delta = (e.key === "ArrowUp" || e.key === "ArrowLeft") ? -1
        : (e.key === "ArrowDown" || e.key === "ArrowRight") ? 1 : 0;
      if (!delta) return;
      e.preventDefault();
      const next = idx + delta;
      if (next < 0 || next >= settings.stages.length) return;
      const movedName = settings.stages[idx]?.name || "Stage";
      moveStage(idx, next);
      $("stage-editor").querySelector('.stage-edit-card[data-index="' + next + '"] .stage-drag-handle')?.focus();
      say("Moved " + movedName + " to stage " + (next + 1) + ".");
    });

    document.addEventListener("pointermove", reorderAt);
    // Once a drag has started, stop the page from scrolling under the finger.
    document.addEventListener("touchmove", e => {
      if (dragging) e.preventDefault();
    }, { passive: false });
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    $("zone-track").addEventListener("contextmenu", e => e.preventDefault());
    $("stage-editor").addEventListener("contextmenu", e => {
      if (e.target.closest(".stage-drag-handle")) e.preventDefault();
    });
  }

  $("settings-open").addEventListener("click", () => openSettings());
  $("settings-close").addEventListener("click", () => $("settings-dialog").close());
  $("settings-save").addEventListener("click", () => {
    $("settings-dialog").close();
    saveUI();
  });
  document.querySelectorAll(".settings-tab").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.panel)));

  $("settings-reset").addEventListener("click", () => {
    settings = { ...DEFAULTS, stages: cloneStages(DEFAULT_STAGES) };
    selected = randomTheme();
    save();
    populate();
    cameraCalibrating = false;
    cameraHelper?.configure(cameraOptions());
    applyAppearance();
    applyTheme();
    renderStages();
    reset({ recordRecovery: false });
  });

  $("volume-slider")?.addEventListener("input", e => {
    const pct = Math.max(10, Math.min(120, Number(e.target.value) || 85));
    settings.volume = pct / 100;
    if ($("volume-readout")) $("volume-readout").textContent = pct + "%";
    soundEngine?.setVolume(settings.volume);
    save();
  });

  $("custom-melody").addEventListener("input", () => {
    if (checkCustomMelody()) {
      settings.customMelody = $("custom-melody").value.trim();
      save();
    }
  });
  $("custom-tempo").addEventListener("change", () => {
    settings.customTempo = $("custom-tempo").value;
    save();
  });

  $("appearance-select").addEventListener("change", () => {
    settings.appearance = $("appearance-select").value;
    if (settings.appearance === "dark") discoverAction("dark");
    save();
    applyAppearance();
  });
  if (darkQuery) darkQuery.addEventListener("change", applyAppearance);

  // Mode and story text apply at once, without resetting the timer.
  $("experience-select").addEventListener("change", () => setExperience($("experience-select").value));
  $("story-text").addEventListener("change", () => {
    settings.storyText = $("story-text").checked;
    if (settings.storyText) discoverAction("story-text");
    save();
    render();
  });
  $("mode-toggle").addEventListener("click", () => {
    setExperience(settings.experience === "adventure" ? "simple" : "adventure");
    say(settings.experience === "adventure" ? "Adventure mode! Let's explore while we brush." : "Simple timer mode.");
  });

  $("add-stage").addEventListener("click", () => {
    settings.stages.push({
      id: "new-" + Date.now(),
      name: "New stage",
      icon: "✨",
      tip: "You're doing great! Keep going!",
      seconds: 30,
      sound: ""
    });
    persistStagePlan();
    renderEditor();
  });

  $("buddy-quick").addEventListener("click", () => {
    const keys = COLLECTION ? COLLECTION.available() : Object.keys(ANIMALS);
    selected = keys[(keys.indexOf(selected) + 1) % keys.length];
    settings.theme = selected;
    $("theme-select").value = selected;
    save();
    applyTheme();
    say(selected === "cat" ? "Hello! I'm Toebean. You can call me Tobee!" : "Hello! I'm " + animal()[1] + "!");
    render();
  });

  document.addEventListener("bb:choose", event => {
    // Today's visitor can always be picked again, even before it is unlocked.
    const visitor = settings.experience === "adventure" && COLLECTION?.daily() === event.detail;
    if (!COLLECTION?.unlocked(event.detail) && !visitor) return;
    selected = event.detail;
    // A visitor is only here for today, so it never becomes the saved buddy.
    if (COLLECTION.unlocked(selected)) settings.theme = selected;
    save();
    applyTheme();
    render();
  });

  $("start-button").addEventListener("click", start);
  $("pause-button").addEventListener("click", start);
  /* The clock itself is a play/pause control, same as the buttons. */
  $("timer-ring").addEventListener("click", start);
  $("timer-ring").addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      start();
    }
  });
  $("reset-button").addEventListener("click", () => reset());
  $("skip-button")?.addEventListener("click", skipStage);
  $("progress-scrubber")?.addEventListener("input", e => seekToElapsed(Number(e.target.value)));
  $("recover-button")?.addEventListener("click", () => {
    if (lastStoppedBrush) restoreBrushSnapshot(lastStoppedBrush, { announce: "Brush restored! Press Resume to keep going." });
  });
  $("recover-dismiss")?.addEventListener("click", () => {
    clearStoppedBrush();
    render();
  });
  $("music-toggle").addEventListener("click", toggleMusic);
  $("buddy").addEventListener("pointerdown", pokeBuddy);
  $("buddy").addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pokeBuddy();
    }
  });
  $("adv-buddy-tap")?.addEventListener("click", pokeBuddy);
  $("buddy").addEventListener("animationend", e => {
    if (e.target === e.currentTarget) e.currentTarget.classList.remove("poked");
  });
  $("motion-toggle").addEventListener("click", () => {
    if (motionOn) stopCamera(true);
    else {
      discoverAction("camera");
      startCamera();
    }
  });
  $("studio-link").addEventListener("click", () => discoverAction("footer"));
  $("motion-calibrate").addEventListener("click", () => {
    if (!motionOn) return;
    discoverAction("calibrate");
    cameraCalibrating = true;
    if (cameraPauses() && phase === "running") pauseNoMotion();
    cameraHelper?.calibrate();
    cameraMessage("calibration-quiet", "Hold still for two seconds, then brush when prompted. Calibration stays on this device.");
  });
  for (const id of ["motion-sensitivity", "motion-region", "motion-target", "motion-target-x", "motion-target-y", "motion-target-size", "motion-auto-pause", "motion-brush-type"]) {
    $(id).addEventListener("change", () => {
      readCameraSettings();
      if (id === "motion-brush-type" && settings.motionBrushType === "electric") discoverAction("electric");
      save();
      cameraCalibrating = false;
      cameraHelper?.configure(cameraOptions());
      lastMove = performance.now();
      if (cameraPauses() && ["running", "break"].includes(phase)) motionArmed = true;
      if (!cameraPauses() && ["motion-wait", "motion-paused"].includes(phase)) {
        const resume = phase === "motion-paused" || motionArmed;
        phase = resume ? (breakLeft > 0 ? "break" : "running") : "ready";
        if (resume && clock === null) clock = setInterval(tick, 1000);
      }
      render();
    });
  }
  async function toggleAreaPreview(force) {
    const next = typeof force === "boolean" ? force : !cameraAreaPreview;
    if (!next) {
      pendingAreaPreview = false;
      setAreaPreview(false);
      return;
    }
    if (cameraStarting) {
      pendingAreaPreview = true;
      return;
    }
    if (!motionOn) await startCamera();
    if (motionOn) {
      pendingAreaPreview = false;
      setAreaPreview(true);
      $("motion-preview-hide").focus();
    } else {
      setAreaPreview(false);
    }
  }
  $("motion-preview-open").addEventListener("click", () => toggleAreaPreview());
  $("motion-preview-hide").addEventListener("click", () => {
    setAreaPreview(false);
    const details = $("motion-preview-open").closest("details");
    if (details && !details.open) details.querySelector("summary")?.focus();
    else $("motion-preview-open").focus();
  });
  $("motion-settings-preview").addEventListener("click", () => {
    $("settings-dialog").close();
    toggleAreaPreview(true);
  });
  $("motion-replay").addEventListener("change", () => {
    const file = $("motion-replay").files[0];
    if (!file) return;
    stopCamera();
    $("settings-dialog").close();
    startCamera(file);
  });

  $("settings-dialog").addEventListener("click", e => {
    if (e.target === $("settings-dialog")) $("settings-dialog").close();
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshDailyVisitor();
    if (document.hidden && (motionOn || cameraStarting)) stopCamera();
    if (document.hidden && ["running", "break"].includes(phase)) {
      pausedFrom = phase;
      stopClock();
      phase = "paused";
      dance(false);
      render();
      say("Paused while you were away. Ready when you are!");
    }
    persistActiveBrush();
    void syncWakeLock();
  });

  window.addEventListener("pagehide", () => {
    persistActiveBrush();
    stopCamera();
    void syncWakeLock();
  });
  window.addEventListener("beforeunload", persistActiveBrush);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  gestures();
  if (!navigator.mediaDevices?.getUserMedia) $("motion-toggle").disabled = true;

  function refreshCollection() {
    COLLECTION.load();
    selected = settings.experience === 'adventure' ? COLLECTION.daily() : COLLECTION.unlocked(settings.theme) ? settings.theme : 'cat';
    visitorDate = COLLECTION.load().daily.date;
    applyTheme();
    reset({ recordRecovery: false });
  }
  function refreshDailyVisitor() {
    if (!COLLECTION || settings.experience !== 'adventure' || sessionElapsed > 0 || !['ready', 'motion-wait'].includes(phase)) return;
    const visitor = COLLECTION.daily();
    const date = COLLECTION.load().daily.date;
    if (date === visitorDate) return;
    visitorDate = date;
    selected = visitor;
    applyTheme();
    render();
  }
  window.addEventListener('focus', refreshDailyVisitor);
  window.BrushBuddies = Object.freeze({
    snapshot,
    say,
    tone,
    refreshCollection,
    playAnimal: id => animalSound(id, { excited: true }),
    playMilestone: () => {
      soundEngine?.cheerChime?.();
      animalSound(selected);
    },
    skipStage,
    seekToElapsed
  });
  settings.totalSeconds = total();
  applyAppearance();
  applyTheme();
  renderStages();
  stageLeft = settings.stages[0].seconds;
  populate();
  renderMusicButton();
  save();
  lastStoppedBrush = loadStoredSnapshot(RECOVERY_KEY);
  const savedActive = loadStoredSnapshot(ACTIVE_KEY);
  if (savedActive && restoreBrushSnapshot(savedActive, { announce: "Saved your brush! Press Resume to pick up where you left off." })) {
    // Restored interrupted brush cleanly.
  } else {
    render();
    say("Ready for the trail? Grab your toothbrush!");
  }
})();
