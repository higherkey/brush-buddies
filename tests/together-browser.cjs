/* Two phones brushing together against a local relay.
   Run the relay first (cd sync && npx wrangler dev --port 8787), then
   SYNC_URL=http://127.0.0.1:8787/toothpaws-sync node --test tests/together-browser.cjs */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const SYNC = process.env.SYNC_URL || 'http://127.0.0.1:8787/toothpaws-sync';
const shots = process.env.SHOTS_DIR;

// A static server, a browser and phones with their own storage.
async function world() {
  const root = path.resolve(__dirname, '..');
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : 'text/html');
      res.end(data);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const app = 'http://127.0.0.1:' + server.address().port + '/';
  const errors = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
    async function phone(theme, seconds, extra = {}) {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
      await context.route('**/sync-config.js*', route => route.fulfill({ contentType: 'text/javascript', body: `window.BB_SYNC_CONFIG={url:${JSON.stringify(SYNC)}};` }));
      await context.addInitScript(settings => {
        if (localStorage.getItem('brushBuddiesSettingsV2')) return;
        localStorage.setItem('brushBuddiesSettingsV2', JSON.stringify(settings));
        // Pin today's visitor, so Adventure Mode starts with the same animal every run.
        const now = new Date();
        const date = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
        localStorage.setItem('brushBuddiesCollectionV1Daily', JSON.stringify({ date, buddy: settings.theme }));
      }, {
        theme, experience: 'simple', musicOn: true, breakSeconds: 0,
        stages: [{ id: 'top', name: 'Top teeth', icon: '🌸', tip: 'Gentle circles.', seconds }, { id: 'bottom', name: 'Bottom teeth', icon: '🌷', tip: 'More circles.', seconds }],
        ...extra
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(app);
      await page.waitForSelector('#together-open:not([hidden])');
      return { context, page };
    }
    const shot = (page, label) => shots ? page.screenshot({ path: path.join(shots, label + '.png') }) : null;
    const snap = page => page.evaluate(() => BrushBuddies.snapshot());
    const host = async page => {
      await page.click('#together-open');
      await page.click('#together-host');
      await page.waitForSelector('#together-code li');
      return page.$$eval('#together-code img', images => images.map(image => image.src.split('/').pop().replace('.svg', '')));
    };
    const join = async (page, animals) => {
      await page.click('#together-open');
      await page.click('#together-guest');
      for (const animal of animals) await page.click(`#together-keys button:nth-child(${1 + ['cat', 'dog', 'bunny', 'fox', 'penguin', 'lion', 'frog', 'owl', 'elephant', 'octopus', 'turtle', 'whale'].indexOf(animal)})`);
    };

    const close = async () => {
      await browser.close();
      server.close();
    };
    return { app, errors, phone, shot, snap, host, join, close };
}

test('friends share the main phone’s timer, walk its trail, earn badges and survive drop-outs', { timeout: 120000 }, async () => {
  const { app, errors, phone, shot, snap, host, join, close } = await world();
  try {
    const main = await phone('cat', 8, { experience: 'adventure' });
    const friend = await phone('bunny', 30);
    const code = await host(main.page);
    assert.equal(code.length, 4);
    await shot(main.page, '1-main-code');
    await friend.page.click('#together-open');
    await shot(friend.page, '2-choose');
    await friend.page.click('#together-close');
    await join(friend.page, code);
    await main.page.waitForSelector('#together-joined img');
    await friend.page.waitForSelector('#app.following');
    await shot(main.page, '3-main-friend-joined');
    await main.page.click('#together-go');
    assert.match(await main.page.textContent('#together-status'), /Bubbles/);
    assert.equal(await friend.page.locator('#start-button').isVisible(), false);
    assert.match(await friend.page.textContent('#music-toggle'), /main phone/);
    assert.equal(await friend.page.locator('#settings-open').isDisabled(), true);

    await main.page.click('#start-button');
    await friend.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'running');
    await main.page.waitForTimeout(2500);
    const [a, b] = await Promise.all([snap(main.page), snap(friend.page)]);
    assert.ok(Math.abs(a.sessionElapsed - b.sessionElapsed) <= 1, `clocks ${a.sessionElapsed} and ${b.sessionElapsed}`);
    assert.equal(b.stageSeconds, 8, 'the joined phone borrows the main phone’s stages');
    assert.equal(await main.page.locator('.creek-friend').count(), 1, 'the friend walks the main trail');
    await shot(main.page, '4-main-brushing');
    await shot(friend.page, '5-friend-brushing');
    const stored = await friend.page.evaluate(() => JSON.parse(localStorage.getItem('brushBuddiesSettingsV2')).stages[0].seconds);
    assert.equal(stored, 30, 'the joined phone keeps its own saved stages');

    await main.page.click('#pause-button');
    await friend.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'paused');
    await main.page.click('#pause-button');
    await friend.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'running');

    await friend.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'done', null, { timeout: 30000 });
    for (const { page } of [main, friend]) {
      await page.waitForSelector('#together-cheer:not([hidden])');
      assert.match(await page.textContent('#together-cheer'), /Ribbon Club/);
      const done = await page.evaluate(() => JSON.parse(localStorage.getItem('brushBuddiesCollectionV1')).completed);
      assert.ok(done.includes('achievement:together-pals') && done.includes('achievement:together-ribbon'), done.join());
      assert.ok(done.some(id => id.startsWith('brush:') || id.startsWith('adventure:')) || await page.locator('#pick-dialog[open]').count(), 'each phone keeps its own trip');
    }
    await shot(friend.page, '6-friend-done');
    // A first trip with Tobee unlocks a story, so it hands over that story's treasure.
    await main.page.waitForSelector('#treasure-dialog[open]');
    await main.page.click('#treasure-close');
    await main.page.click('#journal-open');
    await main.page.click('#journal-tab-stickers');
    assert.match(await main.page.textContent('.together-page h3'), /2\/7/);
    await shot(main.page, '7-main-journal');
    await main.page.click('#journal-close');

    // A second round on the same code, then the main phone disappears mid-brush.
    await main.page.click('#start-button');
    await friend.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'running' && BrushBuddies.snapshot().sessionElapsed < 5);
    await main.page.waitForTimeout(1500);
    await main.context.close();
    await friend.page.waitForFunction(() => !document.querySelector('#app').classList.contains('following'), null, { timeout: 15000 });
    const before = (await snap(friend.page)).sessionElapsed;
    await friend.page.waitForTimeout(2500);
    const alone = await snap(friend.page);
    assert.equal(alone.phase, 'running', 'the timer carries on alone');
    assert.ok(alone.sessionElapsed >= before + 2);
    await friend.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'done', null, { timeout: 30000 });
    await friend.page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close()));
    await friend.page.click('#start-button');
    assert.equal((await snap(friend.page)).stageSeconds, 30, 'the next solo brush uses this phone’s own stages');
    assert.equal(await friend.page.textContent('#music-toggle'), '♫ Music on');
    assert.equal(await friend.page.locator('#settings-open').isDisabled(), false);

    // A shared link joins by itself, and a friend who drops out leaves the trail.
    const second = await phone('dog', 40);
    const secondCode = await host(second.page);
    const href = app + '?join=' + secondCode.map(animal => 'abcdefghijkl'[['cat', 'dog', 'bunny', 'fox', 'penguin', 'lion', 'frog', 'owl', 'elephant', 'octopus', 'turtle', 'whale'].indexOf(animal)]).join('');
    const late = await phone('fox', 30);
    await late.page.goto(href);
    await late.page.waitForSelector('#app.following');
    assert.equal(new URL(late.page.url()).search, '');
    await second.page.waitForSelector('#together-joined img');
    await late.context.close();
    await second.page.waitForFunction(() => !document.querySelector('#together-joined img'), null, { timeout: 15000 });

    // A wrong code says so and leaves solo brushing alone.
    const lost = await phone('cat', 30);
    await join(lost.page, secondCode[0] === 'whale' ? ['cat', 'cat', 'cat', 'cat'] : ['whale', 'whale', 'whale', 'whale']);
    await lost.page.waitForFunction(() => /No phone is showing/.test(document.querySelector('#together-note').textContent));
    await lost.page.click('#together-close');
    await lost.page.click('#start-button');
    assert.equal((await snap(lost.page)).phase, 'running');
    // A main phone that claims brushing faster than the clock earns a joined phone nothing.
    const liar = await phone('cat', 30);
    const target = await phone('bunny', 30);
    const room = 'lkji';
    await liar.page.evaluate(async url => {
      const ws = new WebSocket(url);
      window.fake = (phase, elapsed, session) => ws.send(JSON.stringify({ t: 'state', session, phase, pausedFrom: 'running', stage: 0,
        left: [Math.max(0, 8 - elapsed)], brk: 0, elapsed, stages: [{ s: 8, i: '🌸', d: 'top' }], party: ['cat', 'bunny'] }));
      await new Promise(resolve => { ws.onopen = resolve; });
    }, SYNC.replace(/^http/, 'ws') + '/room/' + room + '?role=host&key=' + 'k'.repeat(32));
    await join(target.page, [...room].map(letter => ['cat', 'dog', 'bunny', 'fox', 'penguin', 'lion', 'frog', 'owl', 'elephant', 'octopus', 'turtle', 'whale']['abcdefghijkl'.indexOf(letter)]));
    await target.page.waitForTimeout(800);
    await liar.page.evaluate(async () => {
      for (let i = 0; i < 4; i++) {
        const session = crypto.randomUUID();
        fake('running', 0, session);
        fake('running', 8, session);
        fake('done', 8, session);
        await new Promise(resolve => setTimeout(resolve, 600));
      }
    });
    await target.page.waitForTimeout(500);
    const ledger = await target.page.evaluate(() => JSON.parse(localStorage.getItem('brushBuddiesCollectionV1') || '{}').completed || []);
    assert.deepEqual(ledger.filter(id => !id.startsWith('achievement:together-')), [], 'no brushes from a fake timer');
    await target.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'done');
    await target.page.click('#together-leave');
    assert.equal(await target.page.locator('#settings-open').isDisabled(), false, 'leaving after a brush gives settings back');
    assert.equal(await target.page.textContent('#music-toggle'), '♫ Music on');

    // Half seconds, which settings allow, still share.
    const half = await phone('cat', 12.5);
    const halfFriend = await phone('dog', 30);
    await join(halfFriend.page, await host(half.page));
    await halfFriend.page.waitForSelector('#app.following');
    assert.equal((await snap(halfFriend.page)).stageSeconds, 13);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});

test('every phone shows the whole group, and a reload carries the brush on', { timeout: 120000 }, async () => {
  const { errors, phone, shot, snap, host, join, close } = await world();
  const trail = page => page.locator('.creek-friend image').evaluateAll(images =>
    images.map(image => image.getAttribute('href').split('/').pop().replace('.svg', '')).sort().join());
  try {
    const stages = { experience: 'adventure' };
    const main = await phone('cat', 30, stages);
    const one = await phone('bunny', 30, stages);
    const two = await phone('dog', 30, stages);
    const code = await host(main.page);
    await join(one.page, code);
    await join(two.page, code);
    await main.page.waitForFunction(() => document.querySelectorAll('#together-joined img').length === 2);
    await main.page.click('#together-go');
    await main.page.click('#start-button');
    for (const [{ page }, others] of [[main, 'bunny,dog'], [one, 'cat,dog'], [two, 'bunny,cat']]) {
      await page.waitForFunction(() => BrushBuddies.snapshot().phase === 'running');
      await page.waitForFunction(() => document.querySelectorAll('.creek-friend').length === 2);
      assert.equal(await trail(page), others, 'the other two walk this phone’s trail');
      assert.equal(await page.locator('#together-faces img').count(), 2);
    }
    assert.match(await one.page.textContent('#together-status'), /Tobee, Scout|Scout, Tobee/);
    await main.page.waitForTimeout(3000);
    await shot(one.page, '8-joined-sees-group');

    // The main phone reloads by accident: same code, same brush, paused until someone taps.
    const before = await snap(main.page);
    await main.page.reload();
    await main.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'paused');
    const kept = await snap(main.page);
    assert.equal(kept.sessionId, before.sessionId);
    assert.ok(kept.sessionElapsed >= before.sessionElapsed, `${kept.sessionElapsed} after ${before.sessionElapsed}`);
    assert.match(await main.page.textContent('#message'), /Welcome back/);
    await shot(main.page, '9-main-back');
    for (const { page } of [one, two]) {
      await page.waitForFunction(() => document.querySelector('#app').classList.contains('following') && BrushBuddies.snapshot().phase === 'paused', null, { timeout: 40000 });
    }
    await main.page.waitForFunction(() => document.querySelectorAll('.creek-friend').length === 2, null, { timeout: 15000 });
    await main.page.click('#pause-button');
    await one.page.waitForFunction(() => BrushBuddies.snapshot().phase === 'running');

    // A joined phone reloads: it finds its way back and keeps its own saved stages.
    await main.page.waitForTimeout(2000);
    await one.page.reload();
    await one.page.waitForFunction(() => document.querySelector('#app').classList.contains('following'), null, { timeout: 20000 });
    await one.page.waitForFunction(() => document.querySelectorAll('.creek-friend').length === 2);
    const [a, b] = await Promise.all([snap(main.page), snap(one.page)]);
    assert.ok(Math.abs(a.sessionElapsed - b.sessionElapsed) <= 1, `clocks ${a.sessionElapsed} and ${b.sessionElapsed}`);
    assert.equal(await one.page.evaluate(() => JSON.parse(localStorage.getItem('brushBuddiesSettingsV2')).stages.map(s => s.name).join()), 'Top teeth,Bottom teeth');

    // Leaving on purpose is remembered too.
    await two.page.click('#together-leave');
    await two.page.reload();
    await two.page.waitForSelector('#together-open:not([hidden])');
    assert.equal(await two.page.locator('#together-bar').isHidden(), true);
    await one.page.waitForFunction(() => document.querySelectorAll('.creek-friend').length === 1, null, { timeout: 15000 });
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
