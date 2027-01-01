/* The relay's limits, against a local copy.
   Run the relay first (cd sync && npx wrangler dev --port 8787), then
   SYNC_URL=http://127.0.0.1:8787/toothpaws-sync node --test tests/together-relay.cjs
   Needs Playwright, like the browser tests: only a browser can set the Origin the relay checks. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const SYNC = (process.env.SYNC_URL || 'http://127.0.0.1:8787/toothpaws-sync').replace(/^http/, 'ws');

test('the relay frees silent places, caps message rates and keeps a room for its main phone', { timeout: 120000 }, async () => {
  const server = http.createServer((req, res) => res.end('<!doctype html>'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(async base => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const code = () => Array.from({ length: 4 }, () => 'abcdefghijkl'[Math.floor(Math.random() * 12)]).join('');
      const open = (room, query) => new Promise(resolve => {
        const ws = new WebSocket(base + '/room/' + room + '?' + query);
        ws.got = [];
        ws.closed = null;
        ws.onmessage = event => ws.got.push(JSON.parse(event.data));
        ws.onclose = event => { ws.closed = event.code; resolve(ws); };
        ws.onopen = () => setTimeout(() => resolve(ws), 300);
      });
      const key = crypto.randomUUID();
      const out = {};

      // Four phones that go quiet don't block a fifth for long.
      const room = code();
      const host = await open(room, 'role=host&key=' + key);
      for (let i = 0; i < 4; i++) await open(room, 'role=guest');
      out.fullAtFirst = (await open(room, 'role=guest')).closed;
      await wait(10500);
      const fifth = await open(room, 'role=guest');
      out.afterSilence = fifth.closed;

      // A flood is mostly dropped, then the sender is cut off.
      for (let i = 0; i < 400; i++) fifth.send(JSON.stringify({ t: 'hello', buddy: i % 2 ? 'cat' : 'dog' }));
      await wait(1500);
      out.relayed = host.got.filter(message => message.t === 'hello').length;
      out.flooder = fifth.closed;

      // Nobody else can take the code just after everyone has left.
      host.close();
      await wait(1000);
      out.stranger = (await open(room, 'role=host&key=' + crypto.randomUUID())).closed;
      const back = await open(room, 'role=host&key=' + key);
      out.owner = back.closed;
      back.close();
      return out;
    }, SYNC);
    assert.equal(result.fullAtFirst, 4003);
    assert.equal(result.afterSilence, null);
    assert.ok(result.relayed > 0 && result.relayed <= 15, 'relayed ' + result.relayed);
    assert.equal(result.flooder, 1008);
    assert.equal(result.stranger, 4001);
    assert.equal(result.owner, null);
  } finally {
    await browser?.close();
    server.close();
  }
});
