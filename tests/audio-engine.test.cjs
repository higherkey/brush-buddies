const { test } = require('node:test');
const assert = require('node:assert/strict');
const audio = require('../audio-engine.js');

function createMockAudioContext() {
  const created = { oscillators: [], gains: [], filters: [], compressors: [], buffers: [] };
  const makeParam = (initial = 0) => ({
    value: initial,
    events: [],
    setValueAtTime(v, t) { this.value = v; this.events.push(['set', v, t]); },
    exponentialRampToValueAtTime(v, t) { this.value = v; this.events.push(['exp', v, t]); },
    setTargetAtTime(v, t) { this.value = v; this.events.push(['target', v, t]); }
  });
  const ctx = {
    currentTime: 1,
    sampleRate: 44100,
    destination: { kind: 'destination' },
    createGain() {
      const node = { context: ctx, gain: makeParam(1), connected: [], connect(d) { this.connected.push(d); } };
      created.gains.push(node);
      return node;
    },
    createOscillator() {
      const node = {
        context: ctx, type: 'sine', frequency: makeParam(440), connected: [],
        connect(d) { this.connected.push(d); },
        start() { this.started = true; },
        stop() { this.stopped = true; }
      };
      created.oscillators.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = {
        context: ctx, type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1), connected: [],
        connect(d) { this.connected.push(d); }
      };
      created.filters.push(node);
      return node;
    },
    createDynamicsCompressor() {
      const node = {
        context: ctx, threshold: makeParam(-12), knee: makeParam(12), ratio: makeParam(6),
        attack: makeParam(0.004), release: makeParam(0.16), connected: [],
        connect(d) { this.connected.push(d); }
      };
      created.compressors.push(node);
      return node;
    },
    createBuffer(channels, length, sampleRate) {
      const arr = new Float32Array(length);
      return { channels, length, sampleRate, getChannelData: () => arr };
    },
    createBufferSource() {
      const node = {
        context: ctx, buffer: null, connected: [],
        connect(d) { this.connected.push(d); },
        start() { this.started = true; },
        stop() { this.stopped = true; }
      };
      created.buffers.push(node);
      return node;
    }
  };
  return { ctx, created };
}

test('parseMelody and customSong validate and convert note names', () => {
  assert.match(audio.parseMelody('C5 E5').error, /at least 4/);
  assert.match(audio.parseMelody('X5 E5 G5 C6').error, /isn't a note/);
  assert.match(audio.parseMelody('- - - -').error, /not only rests/);
  const parsed = audio.parseMelody('C5 - E5 G5 Bb4');
  assert.equal(parsed.melody.length, 5);
  assert.equal(parsed.melody[1], 0);
  assert.ok(Math.abs(parsed.melody[0] - 523.25) < 0.1);
  const song = audio.customSong('C5 E5 G5 C6', 'fast');
  assert.equal(song.tempo, audio.CUSTOM_TEMPOS.fast);
  assert.ok(song.bassRoot[0] >= 55);
});

test('audio engine boosts output through master compressor and respects volume and toggles', () => {
  const { ctx, created } = createMockAudioContext();
  const state = {
    volume: 0.85,
    musicOn: true,
    uiSounds: true,
    animalSounds: true,
    stageSilent: false,
    phase: 'running',
    pausedFrom: 'running',
    stageIndex: 2,
    stageLeft: 5,
    songKey: 'sparkle',
    customMelody: 'C5 E5 G5 C6',
    customTempo: 'normal',
    motionActive: true,
    habitat: 'ocean'
  };
  const engine = audio.createEngine(() => ctx, () => state);
  engine.syncMusic();
  engine.stopMusic();

  assert.equal(created.compressors.length, 1, 'uses a DynamicsCompressor limiter');
  assert.ok(created.oscillators.length >= 3, 'plays multi-voice music step');
  assert.ok(created.buffers.length >= 1, 'includes chiptune percussion');
  const masterGain = created.gains[0];
  assert.equal(masterGain.gain.value, 0.85);
  engine.setVolume(0.5);
  assert.equal(masterGain.gain.value, 0.5);

  const beforeMuted = created.oscillators.length;
  state.uiSounds = false;
  state.animalSounds = false;
  engine.stageStart();
  engine.victorySound();
  engine.animalSound('duck', 'chirp');
  assert.equal(created.oscillators.length, beforeMuted, 'muted toggles produce zero oscillators');
});

test('animalSound plays distinct voices for species IDs and fallback kinds', () => {
  const { ctx, created } = createMockAudioContext();
  const state = { volume: 0.9, animalSounds: true, uiSounds: true };
  const engine = audio.createEngine(() => ctx, () => state);

  for (const [id, kind] of [['duck', 'chirp'], ['cow', 'growl'], ['bee', 'squeak'], ['dolphin', 'squeak'], ['snake', 'squeak'], ['cat', 'meow']]) {
    const startOsc = created.oscillators.length;
    const startBuf = created.buffers.length;
    engine.animalSound(id, kind, { exact: true });
    assert.ok(created.oscillators.length > startOsc || created.buffers.length > startBuf, id + ' produces sound');
  }
});
