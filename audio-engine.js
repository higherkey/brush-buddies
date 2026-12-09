/* Dynamic Web Audio music, sound effects, and animal voice engine for Toothpaws. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BB_AUDIO = factory();
}(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const SONGS = {
    sparkle: {
      name: "Sparkle March",
      tempo: 165,
      groove: "march",
      bassRoot: [131, 147, 165, 196], // C3, D3, E3, G3
      melody: [
        659, 784, 988, 784, 523, 659, 784, 659,
        587, 740, 880, 740, 494, 587, 740, 587,
        523, 659, 784, 1047, 988, 784, 659, 523,
        587, 740, 880, 1175, 1047, 880, 740, 587
      ]
    },
    adventure: {
      name: "Adventure Stomp",
      tempo: 155,
      groove: "stomp",
      bassRoot: [110, 131, 147, 165], // A2, C3, D3, E3
      melody: [
        440, 523, 659, 523, 440, 659, 587, 523,
        494, 587, 740, 587, 494, 740, 659, 587,
        523, 659, 784, 880, 784, 659, 587, 523,
        659, 587, 523, 494, 440, 523, 659, 880
      ]
    },
    bubble: {
      name: "Bubble Pop",
      tempo: 180,
      groove: "bounce",
      bassRoot: [147, 165, 175, 196], // D3, E3, F3, G3
      melody: [
        587, 880, 784, 659, 698, 880, 988, 880,
        784, 1047, 988, 880, 698, 784, 880, 698,
        587, 740, 880, 740, 587, 880, 1047, 880,
        784, 698, 659, 587, 659, 784, 880, 1047
      ]
    },
    moonlight: {
      name: "Moonlight Mellow",
      tempo: 205,
      groove: "lullaby",
      bassRoot: [110, 87, 131, 98], // A2, F2, C3, G2
      melody: [
        659, 0, 784, 659, 523, 0, 659, 523,
        698, 0, 880, 698, 587, 0, 698, 587,
        784, 0, 988, 784, 659, 0, 784, 659,
        587, 659, 698, 659, 587, 523, 494, 523
      ]
    },
    robot: {
      name: "Robo Groove",
      tempo: 142,
      groove: "electro",
      bassRoot: [82, 82, 98, 110], // E2, E2, G2, A2
      melody: [
        330, 330, 659, 330, 494, 330, 659, 494,
        330, 330, 659, 330, 587, 330, 659, 587,
        392, 392, 784, 392, 587, 392, 784, 587,
        440, 440, 880, 440, 659, 494, 440, 330
      ]
    }
  };

  const CUSTOM_TEMPOS = { slow: 215, normal: 170, fast: 138 };
  const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const MUSIC_CEILING = 940;

  // Habitat flavor controls subtle decorative ear-candy notes during music.
  const HABITAT_FLAVOR = {
    ocean: "bubble",
    wetland: "bubble",
    polar: "bell",
    rainbow: "bell",
    cave: "bell",
    mountain: "bell",
    forest: "wood",
    jungle: "wood",
    bamboo: "wood",
    eucalyptus: "wood",
    cottage: "pluck",
    meadow: "pluck",
    savanna: "wood",
    desert: "pluck",
    shore: "bubble"
  };

  function parseMelody(text) {
    const tokens = String(text || "").trim().split(/[\s,]+/).filter(Boolean);
    if (tokens.length < 4) return { error: "Add at least 4 notes, like C5 E5 G5 E5." };
    if (tokens.length > 64) return { error: "Use 64 notes or fewer." };
    const melody = [];
    for (const t of tokens) {
      if (t === "-" || t === "_") {
        melody.push(0);
        continue;
      }
      const m = /^([A-Ga-g])([#b]?)([1-7])$/.exec(t);
      if (!m) return { error: "'" + t.slice(0, 8) + "' isn't a note. Try C5, F#4, Bb3 or - for a rest." };
      const midi = 12 * (Number(m[3]) + 1) + SEMITONES[m[1].toUpperCase()] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
      melody.push(Math.round(440 * Math.pow(2, (midi - 69) / 12) * 100) / 100);
    }
    if (!melody.some(Boolean)) return { error: "Add at least one note, not only rests." };
    return { melody };
  }

  function customSong(melodyText, tempoKey) {
    const parsed = parseMelody(melodyText);
    if (parsed.error) return null;
    const roots = [];
    for (let i = 0; i < parsed.melody.length; i += 8) {
      const f = parsed.melody.slice(i, i + 8).find(Boolean);
      if (f) roots.push(Math.max(55, f / 4));
    }
    return {
      name: "My Melody",
      tempo: CUSTOM_TEMPOS[tempoKey] || CUSTOM_TEMPOS.normal,
      groove: "march",
      bassRoot: roots.length ? roots : [131],
      melody: parsed.melody
    };
  }

  function getSong(key, customText, customTempo) {
    if (key === "custom") return customSong(customText, customTempo) || SONGS.sparkle;
    return SONGS[key] || SONGS.sparkle;
  }

  function songOptions() {
    const list = [["", "Use default music"], ["silent", "🔇 No music this stage"]];
    Object.keys(SONGS).forEach(k => list.push([k, SONGS[k].name]));
    list.push(["custom", "🎹 My Melody"]);
    return list;
  }

  function foldFreq(f) {
    let x = f;
    while (x > MUSIC_CEILING) x /= 2;
    return x;
  }

  function createEngine(getContext, getState) {
    let masterGain = null;
    let compressor = null;
    let musicFilter = null;
    let noiseBuffer = null;
    let musicTimer = null;
    let musicStep = 0;

    function ensureMaster(ctx) {
      if (!ctx) return null;
      if (!masterGain || masterGain.context !== ctx) {
        masterGain = ctx.createGain();
        const vol = clampVolume(getState().volume);
        masterGain.gain.value = vol;
        if (typeof ctx.createDynamicsCompressor === "function") {
          compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -12;
          compressor.knee.value = 12;
          compressor.ratio.value = 6;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.16;
          masterGain.connect(compressor);
          compressor.connect(ctx.destination);
        } else {
          masterGain.connect(ctx.destination);
        }
        musicFilter = null;
        noiseBuffer = null;
      }
      return masterGain;
    }

    function ensureMusicBus(ctx) {
      const master = ensureMaster(ctx);
      if (!master) return null;
      if (!musicFilter || musicFilter.context !== ctx) {
        musicFilter = ctx.createBiquadFilter();
        musicFilter.type = "lowpass";
        musicFilter.frequency.value = 2600;
        musicFilter.Q.value = 0.6;
        musicFilter.connect(master);
      }
      return musicFilter;
    }

    function ensureNoise(ctx) {
      if (!noiseBuffer || noiseBuffer.context !== ctx) {
        const len = Math.floor(ctx.sampleRate * 0.5);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      return noiseBuffer;
    }

    function clampVolume(v) {
      const n = Number(v);
      if (!Number.isFinite(n)) return 0.85;
      return Math.max(0, Math.min(1.2, n));
    }

    function setVolume(v) {
      const ctx = getContext();
      if (!ctx) return;
      const master = ensureMaster(ctx);
      if (master) {
        master.gain.setTargetAtTime(clampVolume(v), ctx.currentTime, 0.03);
      }
    }

    function playOsc(dest, start, duration, freqFrom, freqTo, wave, volume, filterFreq) {
      const ctx = dest.context;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      const f1 = Math.max(32, freqFrom);
      const f2 = Math.max(32, freqTo ?? freqFrom);
      osc.frequency.setValueAtTime(f1, start);
      if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(f2, start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), start + Math.min(0.018, duration * 0.25));
      gain.gain.setValueAtTime(Math.max(0.001, volume * 0.72), start + duration * 0.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      if (filterFreq) {
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(filterFreq, start);
        filter.frequency.exponentialRampToValueAtTime(Math.max(180, filterFreq * 0.55), start + duration);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }

    function playNoise(dest, start, duration, volume, filterType, cutoff, q = 0.8) {
      const ctx = dest.context;
      const src = ctx.createBufferSource();
      src.buffer = ensureNoise(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(cutoff, start);
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), start + Math.min(0.015, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(start);
      src.stop(start + duration + 0.015);
    }

    // Percussion voices for the chiptune engine.
    function drumKick(dest, at, vol = 0.16) {
      playOsc(dest, at, 0.11, 145, 44, "sine", vol);
    }

    function drumSnare(dest, at, vol = 0.08) {
      playNoise(dest, at, 0.09, vol, "bandpass", 1800, 0.7);
      playOsc(dest, at, 0.06, 210, 120, "triangle", vol * 0.75);
    }

    function drumHat(dest, at, open = false, vol = 0.04) {
      playNoise(dest, at, open ? 0.09 : 0.032, vol, "highpass", 5200, 0.7);
    }

    function tone(f, d = 0.14, type = "sine", v = 0.14) {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        // Scale up legacy tiny gains (e.g. 0.04) cleanly while keeping intentional relative dynamics.
        const scaled = v < 0.08 ? v * 3.2 : v;
        playOsc(master, ctx.currentTime, d, f, f, type, scaled);
      } catch {}
    }

    function stageStart() {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, i) => {
          playOsc(master, now + i * 0.065, 0.14, freq, freq, i < 2 ? "triangle" : "sine", 0.14);
        });
      } catch {}
    }

    function breakStart() {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const now = ctx.currentTime;
        playOsc(master, now, 0.18, 784, 784, "sine", 0.13);
        playOsc(master, now + 0.11, 0.24, 587.3, 587.3, "triangle", 0.14);
      } catch {}
    }

    function countdownPip(secondsLeft) {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const freq = secondsLeft === 1 ? 880 : secondsLeft === 2 ? 740 : 659;
        playOsc(master, ctx.currentTime, 0.09, freq, freq, "triangle", 0.1);
      } catch {}
    }

    function skipSound() {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const now = ctx.currentTime;
        playOsc(master, now, 0.09, 440, 660, "triangle", 0.12);
        playOsc(master, now + 0.06, 0.11, 660, 880, "sine", 0.11);
      } catch {}
    }

    function tapSparkle() {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const now = ctx.currentTime;
        const base = 780 + Math.random() * 240;
        playOsc(master, now, 0.09, base, base * 1.25, "sine", 0.1);
        playOsc(master, now + 0.055, 0.11, base * 1.5, base * 1.8, "triangle", 0.08);
      } catch {}
    }

    function cheerChime() {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const now = ctx.currentTime;
        [659.25, 880, 1174.66].forEach((f, i) => {
          playOsc(master, now + i * 0.055, 0.14, f, f, "triangle", 0.11);
        });
      } catch {}
    }

    function cameraWarning() {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const now = ctx.currentTime;
        playOsc(master, now, 0.1, 440, 392, "sine", 0.11);
        playOsc(master, now + 0.12, 0.11, 392, 349, "sine", 0.1);
      } catch {}
    }

    function victorySound() {
      const st = getState();
      if (!st.uiSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;
      try {
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093];
        notes.forEach((f, i) => {
          const t = now + i * 0.095;
          playOsc(master, t, 0.36, f, f, i < 4 ? "triangle" : "sine", i < 4 ? 0.22 : 0.16);
          if (i % 2 === 0) playOsc(master, t, 0.26, f * 0.5, f * 0.5, "triangle", 0.12);
        });
        playOsc(master, now + 0.45, 0.45, 1760, 2640, "sine", 0.15);
        playOsc(master, now + 0.62, 0.35, 1046.5, 1046.5, "triangle", 0.18);
      } catch {}
    }

    function animalSound(animalId, fallbackKind, opts = {}) {
      const st = getState();
      if (!st.animalSounds) return;
      const ctx = getContext();
      const master = ensureMaster(ctx);
      if (!master) return;

      try {
        const now = ctx.currentTime;
        const shift = opts.exact ? 1 : 0.94 + Math.random() * 0.13;
        const boost = opts.excited ? 1.2 : 1;

        const v = (delay, dur, f1, f2, wave = "triangle", vol = 0.2, filter = 2600) =>
          playOsc(master, now + delay, dur, f1 * shift, (f2 ?? f1) * shift, wave, vol * boost, filter);
        const n = (delay, dur, vol = 0.1, cutoff = 1200, type = "bandpass") =>
          playNoise(master, now + delay, dur, vol * boost, type, cutoff * shift, 0.85);

        // Species-specific expressive voices first, then fallback to generic sound kind.
        switch (animalId) {
          case "duck":
          case "goose":
            v(0, 0.11, 370, 280, "sawtooth", 0.16, 1300);
            v(0.14, 0.14, 340, 250, "sawtooth", 0.15, 1250);
            if (animalId === "goose") v(0.3, 0.16, 410, 310, "sawtooth", 0.14, 1400);
            return;
          case "cow":
          case "bison":
          case "moose":
            v(0, 0.42, 135, 108, "sawtooth", 0.18, 520);
            v(0.06, 0.36, 202, 162, "triangle", 0.11, 680);
            return;
          case "pig":
          case "boar":
            v(0, 0.09, 240, 320, "sawtooth", 0.16, 950);
            v(0.12, 0.1, 220, 290, "sawtooth", 0.15, 900);
            n(0.01, 0.08, 0.08, 700);
            return;
          case "sheep":
          case "goat":
            for (let k = 0; k < 4; k++) v(k * 0.075, 0.065, k % 2 ? 320 : 355, k % 2 ? 305 : 340, "sawtooth", 0.14, 1350);
            return;
          case "bee":
            v(0, 0.34, 215, 238, "sawtooth", 0.14, 1100);
            v(0.03, 0.28, 430, 476, "triangle", 0.09, 1400);
            return;
          case "snake":
            n(0, 0.38, 0.15, 4200, "highpass");
            v(0.04, 0.18, 380, 260, "sine", 0.05);
            return;
          case "dolphin":
            v(0, 0.06, 1600, 2400, "sine", 0.15);
            v(0.08, 0.07, 1900, 1350, "sine", 0.14);
            v(0.18, 0.14, 1300, 2100, "sine", 0.16);
            return;
          case "whale":
            v(0, 0.5, 190, 125, "sine", 0.22, 700);
            v(0.24, 0.42, 150, 240, "sine", 0.18, 800);
            return;
          case "horse":
          case "donkey":
          case "zebra":
            v(0, 0.12, 560, 820, "sawtooth", 0.15, 1700);
            v(0.13, 0.12, 740, 420, "sawtooth", 0.14, 1500);
            v(0.26, 0.16, 460, 280, "triangle", 0.14, 1200);
            return;
          case "monkey":
            v(0, 0.09, 620, 980, "triangle", 0.18);
            v(0.11, 0.09, 760, 1140, "triangle", 0.18);
            v(0.22, 0.12, 920, 620, "triangle", 0.16);
            return;
          case "chicken":
          case "turkey":
            v(0, 0.07, 520, 740, "triangle", 0.16);
            v(0.09, 0.07, 560, 780, "triangle", 0.16);
            v(0.18, 0.11, 640, 440, "triangle", 0.15);
            return;
          case "wolf":
            v(0, 0.48, 280, 460, "triangle", 0.19, 1200);
            v(0.32, 0.34, 460, 310, "sine", 0.16, 1000);
            return;
          case "seal":
            n(0, 0.09, 0.11, 700);
            v(0, 0.11, 310, 430, "sawtooth", 0.16, 1300);
            v(0.15, 0.11, 330, 460, "sawtooth", 0.15, 1300);
            return;
          case "crab":
          case "lobster":
          case "shrimp":
            v(0, 0.045, 980, 1400, "square", 0.11, 1800);
            v(0.09, 0.045, 1180, 1580, "square", 0.11, 1800);
            return;
          case "butterfly":
          case "jellyfish":
          case "unicorn":
            v(0, 0.16, 660, 990, "sine", 0.17);
            v(0.1, 0.16, 990, 1320, "triangle", 0.16);
            v(0.2, 0.22, 1320, 1760, "sine", 0.17);
            return;
        }

        switch (fallbackKind) {
          case "meow":
            v(0, 0.28, 760, 420, "sawtooth", 0.15, 1600);
            v(0.08, 0.24, 1020, 540, "triangle", 0.11, 2100);
            break;
          case "squeak":
            v(0, 0.09, 1120, 1680, "triangle", 0.16);
            v(0.1, 0.11, 1420, 980, "triangle", 0.15);
            v(0.23, 0.08, 1040, 1480, "sine", 0.14);
            break;
          case "koala":
            v(0, 0.36, 210, 145, "sawtooth", 0.15, 700);
            v(0.18, 0.24, 170, 235, "triangle", 0.13, 900);
            break;
          case "woof":
            n(0, 0.11, 0.14, 580);
            v(0.01, 0.13, 210, 115, "sawtooth", 0.17, 900);
            n(0.17, 0.09, 0.12, 480);
            v(0.18, 0.11, 240, 130, "sawtooth", 0.15, 950);
            break;
          case "yip":
            v(0, 0.09, 540, 980, "triangle", 0.17);
            v(0.12, 0.09, 760, 1180, "triangle", 0.17);
            v(0.25, 0.12, 640, 860, "triangle", 0.15);
            break;
          case "growl":
            v(0, 0.32, 145, 76, "sawtooth", 0.18, 480);
            v(0.16, 0.26, 110, 72, "square", 0.09, 360);
            break;
          case "chirp":
            v(0, 0.08, 920, 1460, "triangle", 0.16);
            v(0.1, 0.07, 1260, 1760, "triangle", 0.16);
            v(0.2, 0.1, 1020, 1560, "sine", 0.15);
            break;
          case "hoot":
            v(0, 0.26, 440, 310, "sine", 0.2, 950);
            v(0.23, 0.3, 360, 250, "sine", 0.19, 850);
            break;
          case "roar":
            n(0, 0.32, 0.16, 420);
            v(0, 0.38, 160, 78, "sawtooth", 0.19, 560);
            n(0.26, 0.2, 0.11, 560);
            break;
          case "ribbit":
            v(0, 0.11, 195, 320, "square", 0.14, 950);
            v(0.14, 0.1, 265, 175, "square", 0.13, 900);
            v(0.28, 0.12, 195, 295, "square", 0.14, 950);
            break;
          case "trumpet":
            v(0, 0.18, 270, 530, "sawtooth", 0.17, 1300);
            v(0.15, 0.24, 420, 690, "sawtooth", 0.16, 1600);
            n(0.02, 0.24, 0.07, 1700);
            break;
          default:
            v(0, 0.16, 660, 990, "sine", 0.16);
            v(0.12, 0.16, 990, 1320, "triangle", 0.15);
            v(0.24, 0.2, 1320, 1760, "sine", 0.15);
            break;
        }
      } catch {}
    }

    function shouldPlayMusic() {
      const st = getState();
      return st.musicOn && !st.stageSilent && (st.phase === "running" || st.phase === "break");
    }

    function stopMusic() {
      if (musicTimer !== null) {
        clearTimeout(musicTimer);
        musicTimer = null;
      }
    }

    function musicTick() {
      if (!shouldPlayMusic()) {
        musicTimer = null;
        return;
      }
      const st = getState();
      const ctx = getContext();
      const bus = ensureMusicBus(ctx);
      if (!ctx || !bus) return;

      const isBreak = st.phase === "break" || (st.phase === "paused" && st.pausedFrom === "break");
      const activeSong = getSong(st.songKey, st.customMelody, st.customTempo);

      try {
        const len = activeSong.melody.length;
        const step = musicStep % len;
        const now = ctx.currentTime;
        const stageIdx = Math.max(0, st.stageIndex || 0);
        const finishingStage = !isBreak && Number.isFinite(st.stageLeft) && st.stageLeft <= 6;

        // Key shifts gently up per stage, drops on breaks for contrast.
        const semitoneShift = isBreak ? -2 : [0, 0, 2, 4, 5, 7][stageIdx % 6];
        const keyRatio = Math.pow(2, semitoneShift / 12);

        const loop = Math.floor(musicStep / len);
        const variation = loop % 4;
        const phraseEnd = step >= len - 4;

        // Dynamic filter brightness: warmer on breaks, brighter as brushing advances or nears stage finish.
        const targetCutoff = isBreak ? 1300 : finishingStage ? 3400 : 2100 + Math.min(900, stageIdx * 240);
        bus.frequency.setTargetAtTime(targetCutoff, now, 0.08);

        const baseMelody = activeSong.melody[step];
        const rest = !baseMelody;
        const melodyFreq = foldFreq(baseMelody * keyRatio * (isBreak ? 0.5 : 1));
        const bassRoots = activeSong.bassRoot;
        const bassBase = bassRoots[Math.floor(step / 8) % bassRoots.length] * keyRatio;
        const bassFreq = variation % 2 === 1 ? bassBase * 2 : bassBase;

        if (isBreak) {
          // Relaxed marimba/bell break groove.
          if (!rest && step % 2 === 0) {
            playOsc(bus, now, 0.22, melodyFreq, melodyFreq, "sine", 0.09);
          }
          if (step % 4 === 0) {
            playOsc(bus, now, 0.34, bassBase, bassBase, "triangle", 0.11);
          }
          if (step % 8 === 4) {
            playOsc(bus, now, 0.18, bassBase * 3, bassBase * 3, "sine", 0.055);
          }
        } else {
          // Dynamic lead voice.
          const leadWave = variation === 1 ? "triangle" : variation === 2 ? "square" : "square";
          const leadVol = variation === 1 ? 0.12 : variation === 3 ? 0.09 : 0.095;
          if (!rest) {
            playOsc(bus, now, 0.14, melodyFreq, melodyFreq, leadWave, leadVol);
            // Chorus richness on variation 3 or final stretch.
            if (variation === 3 || finishingStage) {
              playOsc(bus, now, 0.15, melodyFreq * 0.5, melodyFreq * 0.5, "triangle", 0.085);
            }
          }

          // Chord arpeggio / fifth sparkle on even beats or active camera motion.
          if (!rest && (step % 2 === 0 || st.motionActive)) {
            const interval = step % 4 === 0 ? 1.5 : 2;
            const arpVol = st.motionActive ? 0.065 : 0.048;
            playOsc(bus, now + 0.018, 0.085, foldFreq(melodyFreq * interval), foldFreq(melodyFreq * interval), "triangle", arpVol);
          }

          // Driving bassline: octave bounce on variation 2 or stage 2+.
          const bassEvery = variation === 2 || stageIdx >= 2 ? 2 : 4;
          if (step % bassEvery === 0) {
            const octaveBounce = (step % 4 === 2 && (variation === 2 || stageIdx >= 2)) ? 2 : 1;
            playOsc(bus, now, 0.22, bassFreq * octaveBounce, bassFreq * octaveBounce, "triangle", 0.14);
          }

          // Procedural chiptune drums tailored by song groove.
          const groove = activeSong.groove || "march";
          const kickHit = groove === "electro"
            ? (step % 4 === 0 || step % 16 === 10)
            : (step % 8 === 0 || (groove !== "lullaby" && step % 8 === 3 && variation >= 1));
          const snareHit = groove !== "lullaby" && (step % 8 === 4 || (phraseEnd && step % 2 === 1));
          const hatHit = groove === "lullaby" ? (step % 4 === 2) : (step % 2 === 1 || finishingStage);

          if (kickHit) drumKick(bus, now, 0.14);
          if (snareHit) drumSnare(bus, now, phraseEnd ? 0.085 : 0.065);
          if (hatHit) drumHat(bus, now, step % 8 === 6, finishingStage ? 0.045 : 0.032);

          // Habitat-flavored decorative accent every 8 steps.
          const flavor = HABITAT_FLAVOR[st.habitat];
          if (step % 8 === 6 && flavor && !rest) {
            const decoFreq = foldFreq(melodyFreq * 1.5);
            if (flavor === "bubble") playOsc(bus, now + 0.02, 0.09, decoFreq * 0.85, decoFreq * 1.35, "sine", 0.055);
            else if (flavor === "bell") playOsc(bus, now + 0.02, 0.16, decoFreq, decoFreq, "sine", 0.05);
            else if (flavor === "wood") playOsc(bus, now + 0.01, 0.055, decoFreq * 0.75, decoFreq * 0.65, "triangle", 0.065);
            else playOsc(bus, now + 0.015, 0.08, decoFreq, decoFreq, "triangle", 0.05);
          }
        }
      } catch {}

      musicStep++;
      const baseTempo = activeSong.tempo || 165;
      const stageBoost = !isBreak && st.stageLeft <= 6 ? -12 : 0;
      const currentTempo = Math.max(115, (isBreak ? baseTempo + 55 : baseTempo) + stageBoost);
      musicTimer = setTimeout(musicTick, currentTempo);
    }

    function syncMusic() {
      if (shouldPlayMusic()) {
        if (musicTimer === null) {
          musicStep = 0;
          musicTick();
        }
      } else {
        stopMusic();
      }
    }

    return {
      setVolume,
      tone,
      stageStart,
      breakStart,
      countdownPip,
      skipSound,
      tapSparkle,
      cheerChime,
      cameraWarning,
      victorySound,
      animalSound,
      syncMusic,
      stopMusic
    };
  }

  return {
    SONGS,
    CUSTOM_TEMPOS,
    HABITAT_FLAVOR,
    parseMelody,
    customSong,
    getSong,
    songOptions,
    createEngine
  };
}));
