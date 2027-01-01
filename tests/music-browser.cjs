/* The music keeps an even beat for a whole brush, even when the page is busy. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const LEAD = 0.155; // how long a melody note runs, which tells it apart from bass and harmony

async function withApp(settings, run) {
  const root = path.resolve(__dirname, '..');
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html' };
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
      res.end(data);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
      args: ['--autoplay-policy=no-user-gesture-required']
    });
    const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(saved => {
      localStorage.setItem('brushBuddiesSettingsV2', JSON.stringify(saved));
      // Log every note, and listen in on what reaches the speaker.
      window.notes = [];
      const start = OscillatorNode.prototype.start;
      const stop = OscillatorNode.prototype.stop;
      const connect = AudioNode.prototype.connect;
      OscillatorNode.prototype.start = function (at) {
        window.notes.push(this.note = { at, now: this.context.currentTime, phase: window.BrushBuddies.snapshot().phase });
        return start.call(this, at);
      };
      OscillatorNode.prototype.stop = function (at) {
        this.note.seconds ??= at - this.note.at;
        return stop.call(this, at);
      };
      AudioNode.prototype.connect = function (to, ...rest) {
        if (to === this.context.destination) {
          window.ear ||= this.context.createAnalyser();
          connect.call(this, window.ear);
        }
        return connect.call(this, to, ...rest);
      };
      window.loudness = () => {
        const samples = new Float32Array(window.ear.fftSize);
        window.ear.getFloatTimeDomainData(samples);
        return Math.max(...samples.map(Math.abs));
      };
    }, { experience: 'adventure', uiSounds: false, animalSounds: false, breakSeconds: 3, ...settings });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
}

const stage = (id, seconds, sound = '') => ({ id, name: id, icon: 'A', tip: 'Gentle circles.', seconds, sound });
const finished = page => page.waitForFunction(() => BrushBuddies.snapshot().phase === 'done', null, { timeout: 60000 });
const beats = notes => [...new Set(notes.filter(n => Math.abs(n.seconds - LEAD) < 1e-4).map(n => Math.max(n.at, n.now)))].sort((a, b) => a - b);
const gaps = times => times.slice(1).map((t, i) => (t - times[i]) * 1000);

test('beats stay even on a busy page, and breaks slow down evenly from bar to bar', { timeout: 90000 }, () =>
  withApp({ stages: [stage('a', 6), stage('b', 6), stage('c', 6)] }, async page => {
    await page.evaluate(() => {
      const hog = () => {
        const until = performance.now() + 300;
        while (performance.now() < until);
        setTimeout(hog, 700);
      };
      hog();
    });
    await page.click('#start-button');
    await finished(page);
    const notes = await page.evaluate(() => window.notes);
    assert.ok(notes.some(n => n.phase === 'break'), 'music plays through the break');
    const lengths = gaps(beats(notes));
    assert.ok(lengths.length > 110);
    assert.deepEqual(lengths.filter(ms => Math.abs(ms - 175) > 1 && Math.abs(ms - 225) > 1), []);
    // Runs of one tempo: brush, break, brush, break, brush. Each ends on a whole bar.
    const runs = [];
    lengths.forEach(ms => {
      const tempo = Math.round(ms);
      if (runs.at(-1)?.tempo === tempo) runs.at(-1).beats++;
      else runs.push({ tempo, beats: 1 });
    });
    assert.deepEqual(runs.map(run => run.tempo), [175, 225, 175, 225, 175]);
    runs.slice(0, -1).forEach(run => assert.equal(run.beats % 4, 0, run.beats + ' beats'));
  }));

test('bass keeps its bar when a melody of an odd length loops', { timeout: 60000 }, () =>
  withApp({ song: 'custom', customMelody: 'C5 E5 G5 E5 D5', breakSeconds: 0, stages: [stage('a', 6)] }, async page => {
    await page.click('#start-button');
    await finished(page);
    const bass = await page.evaluate(() => window.notes.filter(n => Math.abs(n.seconds - 0.26) < 1e-4).map(n => n.at));
    assert.ok(bass.length > 5);
    gaps(bass).forEach(ms => assert.ok(Math.abs(ms - 700) < 1 || Math.abs(ms - 350) < 1, ms + ' ms'));
  }));

test('pausing silences the beats already queued', { timeout: 60000 }, () =>
  withApp({ stages: [stage('a', 30)] }, async page => {
    await page.click('#start-button');
    await page.waitForFunction(() => window.ear && window.loudness() > 0.005);
    await page.click('#pause-button');
    await page.waitForTimeout(200);
    for (let i = 0; i < 8; i++) {
      assert.ok(await page.evaluate(() => window.loudness()) < 0.001, 'silent while paused');
      await page.waitForTimeout(60);
    }
    await page.click('#pause-button');
    await page.waitForFunction(() => window.loudness() > 0.005);
  }));
