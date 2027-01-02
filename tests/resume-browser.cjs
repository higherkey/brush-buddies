/* A half-done brush survives a reload, also with no internet once the app is installed.
   node --test tests/resume-browser.cjs */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('the service worker keeps the app opening offline, and the brush carries on', { timeout: 60000 }, async () => {
  const root = path.resolve(__dirname, '..');
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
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
  const app = 'http://127.0.0.1:' + server.address().port + '/';
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const snap = () => page.evaluate(() => BrushBuddies.snapshot());
    await page.goto(app);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.click('#start-button');
    await page.waitForTimeout(3500);
    const before = await snap();

    await context.setOffline(true);
    await page.reload();
    const kept = await snap();
    assert.equal(kept.phase, 'paused');
    assert.equal(kept.sessionId, before.sessionId);
    assert.equal(kept.buddy, before.buddy);
    assert.equal(kept.stageLeft, before.stageLeft);
    await page.waitForTimeout(1500);
    assert.equal((await snap()).stageLeft, kept.stageLeft, 'nothing counts down before a tap');
    await page.click('#pause-button');
    await page.waitForTimeout(1500);
    assert.ok((await snap()).stageLeft < kept.stageLeft);

    // A stage jumped to, and an app closed altogether, come back too.
    await page.click('.zone >> nth=2');
    await page.waitForTimeout(1500);
    await page.close();
    const again = await context.newPage();
    again.on('pageerror', error => errors.push(error.message));
    await again.goto(app);
    assert.equal((await again.evaluate(() => BrushBuddies.snapshot())).stageIndex, 2);

    // Starting over on purpose forgets it, and so does ten minutes away.
    await again.click('#reset-button');
    await again.reload();
    assert.equal((await again.evaluate(() => BrushBuddies.snapshot())).phase, 'ready');
    await again.click('#start-button');
    await again.waitForTimeout(1500);
    await again.addInitScript(() => { const now = Date.now; Date.now = () => now() + 11 * 60000; });
    await again.reload();
    assert.equal((await again.evaluate(() => BrushBuddies.snapshot())).phase, 'ready');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
});
