const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

// The Trail/Timer switch lives on the first settings page.
const switchMode = async (page, button = '.mode-option[aria-pressed="false"]') => {
  await page.click('#settings-open');
  await page.click(button);
  await page.click('#settings-close');
};

test('one button opens a picture-first buddy menu', async () => {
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

    const open = page.locator('#buddy-menu-open');
    const menu = page.locator('#buddy-dialog');
    const faces = () => page.$$eval('.buddy-face', tiles => tiles.map(tile => tile.dataset.buddy));
    const face = id => page.locator('.buddy-face[data-buddy="' + id + '"]');
    const snapshot = () => page.evaluate(() => BrushBuddies.snapshot());
    const visitor = await page.evaluate(() => BB_BUDDIES.daily());
    assert.equal(await page.locator('#quick-buddies').count(), 0, 'no row of faces on the first screen');

    await open.tap();
    assert.equal(await page.locator('.buddy-view').count(), 0, 'no view switch to read');
    const first = await faces();
    assert.equal(first[0], visitor, "today's visitor leads");
    assert.deepEqual(first.slice(1).sort(), ['bunny', 'cat', 'dog', 'koala'].filter(id => id !== visitor).sort());
    await face('bunny').tap();
    assert.ok(!(await menu.isVisible()), 'a pick closes the menu');
    assert.equal((await snapshot()).buddy, 'bunny');
    assert.match(await page.getAttribute('#buddy-menu-face', 'src'), /bunny/);

    await open.tap();
    const more = page.locator('#buddy-more');
    assert.ok(await page.locator('#buddy-shadows').isHidden(), 'opens small');
    assert.ok(await page.locator('.buddy-paws').first().isHidden(), 'faces only when small');
    const small = (await menu.boundingBox()).height;
    await more.tap();
    assert.equal(await more.getAttribute('aria-expanded'), 'true');
    assert.ok((await menu.boundingBox()).height > small, 'the sheet grows');
    assert.ok(await page.locator('.buddy-paws').first().isVisible());
    await more.tap();
    assert.ok(await page.locator('#buddy-shadows').isHidden(), 'the same handle shrinks it');
    const handle = await more.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y - 60);
    await page.mouse.up();
    assert.equal(await more.getAttribute('aria-expanded'), 'true', 'a swipe up expands');
    const total = await page.evaluate(() => BB_BUDDIES.catalog.length);
    const shadow = page.locator('.buddy-shadow[data-buddy="elephant"]');
    assert.equal((await faces()).length + await page.locator('.buddy-shadow').count(), total, 'every buddy is a face or a shadow');
    assert.equal(await shadow.locator('.buddy-meter').count(), 1, 'a milestone shows as a bar');
    assert.ok(await shadow.locator('.buddy-hint').isHidden(), 'words wait for a tap');
    await shadow.tap();
    assert.match(await shadow.locator('.buddy-hint').textContent(), /Finish 20 brushes/);
    assert.ok(await shadow.locator('.buddy-hint').isVisible());
    assert.ok(await menu.isVisible(), 'a shadow does not switch buddies');
    await face('koala').tap();
    assert.ok(!(await menu.isVisible()));
    assert.equal((await snapshot()).buddy, 'koala');
    await open.tap();
    assert.deepEqual((await faces()).filter(id => id !== visitor).slice(0, 2), ['koala', 'bunny'].filter(id => id !== visitor), 'recent picks lead');
    await page.click('#buddy-close');

    await page.click('#start-button');
    assert.ok(await open.isDisabled(), 'waits while brushing');
    await page.click('#pause-button');
    assert.ok(await open.isDisabled(), 'waits while paused');
    await page.click('#pause-button');
    await page.waitForFunction(() => BrushBuddies.snapshot().phase === 'done', null, { timeout: 15000 });
    assert.ok(await open.isDisabled(), 'waits for the treasure before offering a switch');
    await page.waitForSelector('#treasure-dialog[open], #pick-dialog[open]', { timeout: 15000 });
    if (await page.locator('#pick-dialog[open]').count()) await page.locator('.pick-option').first().click();
    await page.waitForSelector('#treasure-dialog[open]');
    await page.click('#treasure-close');

    await open.tap();
    await face('cat').tap();
    assert.equal((await snapshot()).phase, 'ready', 'the next child starts a fresh brush');
    assert.equal((await snapshot()).buddy, 'cat');

    await switchMode(page, '#mode-simple');
    await open.tap();
    await face('dog').tap();
    assert.equal((await snapshot()).buddy, 'dog');

    // The Journal is a small button now and still opens.
    await page.click('#journal-open');
    assert.ok(await page.locator('#journal-dialog').isVisible());
    await page.click('#journal-close');
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    await page.setViewportSize({ width: 320, height: 640 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320, 'the top bar fits a small phone');
    assert.equal(width, 390);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
