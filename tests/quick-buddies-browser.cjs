const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('buddies switch with one tap from the first screen', async () => {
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
      BB_BUDDIES.grantAchievements(['dog', 'koala'], '');
      localStorage.setItem('brushBuddiesSettingsV2', JSON.stringify({
        experience: 'adventure', musicOn: false, uiSounds: false, animalSounds: false, reducedMotion: true,
        breakSeconds: 0, stages: [{ id: 'a', name: 'Top teeth', icon: 'A', tip: 'Gentle circles.', seconds: 5 }]
      }));
    });
    await page.reload();

    const bar = page.locator('#quick-buddies');
    const faces = () => page.$$eval('.quick-buddy', buttons => buttons.map(button => button.dataset.buddy));
    const face = id => page.locator('.quick-buddy[data-buddy="' + id + '"]');
    const snapshot = () => page.evaluate(() => BrushBuddies.snapshot());
    const visitor = await page.evaluate(() => BB_BUDDIES.daily());
    const first = await faces();
    assert.equal(first[0], visitor, "today's visitor leads");
    assert.deepEqual(first.slice(1).sort(), ['bunny', 'cat', 'dog', 'koala'].filter(id => id !== visitor).sort());

    await face('bunny').tap();
    assert.equal((await snapshot()).buddy, 'bunny');
    assert.equal(await face('bunny').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await faces(), first, 'faces stay put after a tap');

    await page.click('#start-button');
    assert.ok(!(await bar.isVisible()), 'hidden while brushing');
    await page.click('#pause-button');
    assert.ok(!(await bar.isVisible()), 'hidden while paused');
    await page.click('#pause-button');
    await page.waitForFunction(() => BrushBuddies.snapshot().phase === 'done', null, { timeout: 15000 });
    assert.ok(!(await bar.isVisible()), 'waits for the treasure before offering a switch');
    await page.waitForSelector('#treasure-dialog[open], #pick-dialog[open]', { timeout: 15000 });
    if (await page.locator('#pick-dialog[open]').count()) await page.locator('.pick-option').first().click();
    await page.waitForSelector('#treasure-dialog[open]');
    await page.click('#treasure-close');

    await face('cat').tap();
    assert.equal((await snapshot()).phase, 'ready', 'the next child starts a fresh brush');
    assert.equal((await snapshot()).buddy, 'cat');

    await page.reload();
    assert.deepEqual((await faces()).filter(id => id !== visitor).slice(0, 2), ['cat', 'bunny'].filter(id => id !== visitor), 'recent picks lead next time');

    await page.click('#mode-simple');
    assert.ok(await bar.isVisible());
    await face('koala').tap();
    assert.equal((await snapshot()).buddy, 'koala');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
