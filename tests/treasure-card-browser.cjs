const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('tapping a collectible shows who found it, when and how', async () => {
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
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.evaluate(() => {
      localStorage.setItem('brushBuddiesSettingsV2', JSON.stringify({
        experience: 'adventure', musicOn: false, uiSounds: false, animalSounds: false, reducedMotion: true,
        breakSeconds: 0, stages: [{ id: 'a', name: 'Top teeth', icon: 'A', tip: 'Gentle circles.', seconds: 5 }]
      }));
      // A find from before anyone wrote down the time.
      localStorage.setItem('brushBuddiesAdventureV1', JSON.stringify({
        v: 1, stickers: { 'home-cat-0': 2 }, sessions: 2, last: '', kept: { cat: { 'home-cat-0': 1 } }
      }));
    });
    await page.reload();
    const facts = () => page.$$eval('#info-facts div', rows => Object.fromEntries(rows.map(row =>
      [row.querySelector('dt').textContent, row.querySelector('dd').textContent])));
    const open = () => page.locator('#info-dialog').evaluate(dialog => dialog.open);

    await page.click('#start-button');
    await page.waitForSelector('#treasure-dialog[open], #pick-dialog[open]', { timeout: 15000 });
    if (await page.locator('#pick-dialog[open]').count()) await page.locator('.pick-option').first().click();
    await page.waitForSelector('#treasure-dialog[open]');
    await page.click('#treasure-close');
    const [record] = await page.evaluate(() => Object.values(BB_FINDS.load('')));
    const buddy = await page.evaluate(id => BB_BUDDIES.nickname(id), record.b);

    await page.click('#journal-open');
    await page.click('#journal-tab-stickers');
    await page.locator('.sticker.found .sticker-button[aria-label*="found 2 times"]').tap();
    assert.ok(await open());
    let shown = await facts();
    assert.equal(shown['Times found'], '2');
    assert.equal(shown['Collected by'], 'Tobee, unknown ×1');
    assert.equal(shown['First found'], 'Unknown');
    assert.match(await page.textContent('#info-history'), /2 finds with date, place and how unknown/);
    await page.click('#info-close');
    assert.ok(await page.locator('#journal-dialog').evaluate(dialog => dialog.open), 'back to the journal');

    const fresh = record.s === 'home-cat-0' ? null : record.s;
    if (fresh) {
      const name = await page.evaluate(() => [...document.querySelectorAll('.sticker.found .sticker-button')]
        .map(b => b.getAttribute('aria-label')).find(label => !label.includes('found 2 times')));
      await page.locator('.sticker-button[aria-label="' + name + '"]').first().tap();
      shown = await facts();
      assert.equal(shown['Times found'], '1');
      assert.equal(shown['Collected by'], buddy);
      assert.notEqual(shown['First found'], 'Unknown');
      assert.ok((await page.textContent('#info-history')).includes(buddy + (record.h === 'picked' ? ' picked it at ' : ' found it')));
      if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/treasure-card.png' });
      await page.click('#info-close');
    }

    await page.locator('.sticker:not(.found) .sticker-button').first().tap();
    assert.equal(await page.textContent('#info-title'), 'Not found yet');
    assert.ok((await facts())['Where to look']);
    await page.keyboard.press('Escape');
    assert.ok(!(await open()));

    await page.click('#journal-tab-buddies');
    const before = await page.evaluate(() => BrushBuddies.snapshot().buddy);
    await page.locator('.buddy-keepsakes button').first().tap();
    assert.ok(await open());
    assert.equal(await page.evaluate(() => BrushBuddies.snapshot().buddy), before, 'a treasure tap never switches buddy');
    await page.click('#info-close');
    if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/treasure-buddies.png' });

    await page.setViewportSize({ width: 320, height: 640 });
    await page.locator('.buddy-keepsakes button').first().tap();
    assert.ok(await page.locator('#info-dialog').evaluate(d => d.scrollWidth <= d.clientWidth), 'fits a small phone');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('a signed-in trip from before shows when the account saved it', async () => {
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
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const profile = { id: 'p1', owner_id: 'u1', display_name: 'Maya', revision: 0,
      baseline: { collection: { visits: {}, completed: [], credits: {} }, journal: { stickers: {}, sessions: 0, last: '' } } };
    const event = { session_id: 'adventure:old', buddy_id: 'cat', sticker_id: 'home-cat-0', created_at: '2026-11-01T12:00:00+00:00' };
    await context.route(/neon(auth|\.tech|\.)/, route => {
      const url = route.request().url();
      const body = url.includes('get-session') ? { user: { id: 'u1' } } : url.endsWith('/token') ? { token: 't' }
        : url.includes('brush_profiles') ? [profile] : url.includes('brush_events') ? [event] : {};
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body), headers: {
        'access-control-allow-origin': route.request().headers().origin || '*', 'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'authorization,content-type,prefer', 'access-control-allow-methods': 'GET,POST,PATCH' } });
    });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.evaluate(() => document.getElementById('account-open').click());
    await page.waitForSelector('#account-profile option[value="p1"]', { state: 'attached' });
    await page.selectOption('#account-profile', 'p1');
    await page.waitForFunction(() => Object.keys(BB_FINDS.load(window.BB_PROFILE_SCOPE)).length === 1);
    await page.click('#account-close');
    await page.click('#journal-open');
    await page.click('#journal-tab-stickers');
    await page.locator('.sticker.found .sticker-button').tap();
    const facts = await page.textContent('#info-facts');
    assert.match(facts, /Collected byTobee/);
    assert.match(facts, /CollectionMaya/);
    assert.match(facts, /First foundSaved Nov 1, 2026/);
    assert.match(await page.textContent('#info-history'), /Tobee collected itSaved to your account .* place and how unknown/);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
