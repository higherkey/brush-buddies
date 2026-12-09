const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('dynamic audio, buddy interaction, skip tracking, brush recovery, and start partway animation follow', async () => {
  const root = path.resolve(__dirname, '..');
  const mime = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2'
  };
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
      res.end(data);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.addInitScript(() => {
      window.__audioStats = { oscillators: 0, buffers: 0, compressors: 0, maxGain: 0 };
      const OrigAudio = window.AudioContext || window.webkitAudioContext;
      if (OrigAudio) {
        window.AudioContext = class extends OrigAudio {
          createOscillator() {
            window.__audioStats.oscillators++;
            return super.createOscillator();
          }
          createBufferSource() {
            window.__audioStats.buffers++;
            return super.createBufferSource();
          }
          createDynamicsCompressor() {
            window.__audioStats.compressors++;
            return super.createDynamicsCompressor();
          }
          createGain() {
            const g = super.createGain();
            const origRamp = g.gain.exponentialRampToValueAtTime.bind(g.gain);
            g.gain.exponentialRampToValueAtTime = (v, t) => {
              if (v > window.__audioStats.maxGain) window.__audioStats.maxGain = v;
              return origRamp(v, t);
            };
            return g;
          }
        };
      }
    });

    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.evaluate(() => localStorage.setItem('brushBuddiesSettingsV2', JSON.stringify({
      theme: 'cat', experience: 'adventure', storyText: false, musicOn: true, uiSounds: true,
      animalSounds: true, reducedMotion: false, animations: true, breakSeconds: 2, volume: 0.9,
      stages: [
        { id: 's1', name: 'Top', icon: '🌸', tip: 'Brush top.', seconds: 20 },
        { id: 's2', name: 'Bottom', icon: '🌷', tip: 'Brush bottom.', seconds: 20 },
        { id: 's3', name: 'Front', icon: '😁', tip: 'Brush front.', seconds: 20 },
        { id: 's4', name: 'Tongue', icon: '👅', tip: 'Brush tongue.', seconds: 20 }
      ]
    })));
    await page.reload();

    // 1. Buddy interaction in Adventure mode: tap buddy on trail (deterministic observer avoids parallel CPU timing flakiness)
    const beforeStats = await page.evaluate(() => {
      window.__cheerSeen = false;
      window.__reactionsSeen = 0;
      const svg = document.querySelector('.creek-scene');
      const obs = new MutationObserver(() => {
        if (svg.dataset.cheer === 'true') window.__cheerSeen = true;
        const count = svg.querySelectorAll('.creek-reaction-glyph').length;
        if (count > window.__reactionsSeen) window.__reactionsSeen = count;
      });
      obs.observe(svg, { attributes: true, attributeFilter: ['data-cheer'], childList: true, subtree: true });
      return { ...window.__audioStats };
    });
    await page.click('#adv-buddy-tap');
    await page.waitForFunction(() => window.__cheerSeen && window.__reactionsSeen >= 3);
    const afterTap = await page.evaluate(() => ({
      stats: { ...window.__audioStats },
      cheerSeen: window.__cheerSeen,
      reactionsSeen: window.__reactionsSeen,
      msg: document.querySelector('#message')?.textContent
    }));
    assert.ok(afterTap.stats.oscillators > beforeStats.oscillators, 'tapping buddy in adventure mode plays sound');
    assert.ok(afterTap.stats.maxGain >= 0.09, 'audio levels are boosted well above old whisper levels');
    assert.equal(afterTap.stats.compressors, 1, 'master DynamicsCompressor is active');
    assert.equal(afterTap.cheerSeen, true, 'adventure buddy cheers when tapped');
    assert.equal(afterTap.reactionsSeen, 3, 'reaction glyphs appear above trail buddy');
    assert.ok(afterTap.msg.length > 0, 'buddy gives a playful text reaction');

    // 2. Start partway through before pressing Start, and verify animation follows
    const startTransform = await page.getAttribute('.creek-avatar', 'transform');
    await page.locator('#progress-scrubber').fill('45');
    await page.locator('#progress-scrubber').dispatchEvent('input');
    const seekState = await page.evaluate(() => ({
      snap: window.BrushBuddies.snapshot(),
      transform: document.querySelector('.creek-avatar').getAttribute('transform'),
      reached: document.querySelectorAll('.goal-marker.reached').length,
      z0Skipped: document.querySelectorAll('.zone')[0].classList.contains('skipped'),
      z1Skipped: document.querySelectorAll('.zone')[1].classList.contains('skipped')
    }));
    assert.equal(seekState.snap.stageIndex, 2, 'scrubbing to 45s of 80s moves to stage 3');
    assert.equal(seekState.snap.stageLeft, 15, 'stage 3 starts with 15s left');
    assert.ok(seekState.snap.progress > 0.5, 'progress reflects partway start');
    assert.notEqual(seekState.transform, startTransform, 'adventure avatar moved along the trail');
    assert.equal(seekState.reached, 2, 'first two goal markers light up when starting at stage 3');
    assert.equal(seekState.z0Skipped, true);
    assert.equal(seekState.z1Skipped, true);

    // 3. Start brushing from partway through, check dynamic music + reload persistence
    await page.click('#start-button');
    await page.waitForTimeout(2300);
    const runningSnap = await page.evaluate(() => window.BrushBuddies.snapshot());
    assert.equal(runningSnap.phase, 'running');
    assert.ok(runningSnap.sessionElapsed >= 2, 'timer counts up from partway start');
    assert.ok((await page.evaluate(() => window.__audioStats.buffers)) > 0, 'dynamic music plays percussion buffers');

    // 4. Changing audio/volume settings mid-brush must NOT wipe the active brush
    await page.click('#settings-open');
    await page.click('[data-panel="timer-panel"]');
    await page.locator('#volume-slider').fill('100');
    await page.locator('#volume-slider').dispatchEvent('input');
    await page.selectOption('#song-select', 'bubble');
    await page.click('#settings-save');
    const afterSettingsSnap = await page.evaluate(() => window.BrushBuddies.snapshot());
    assert.ok(afterSettingsSnap.sessionElapsed >= 2, 'saving audio settings preserves active brush');

    // 5. Skip stage mid-brush advances cleanly and moves animation forward
    const beforeSkipX = await page.getAttribute('.creek-avatar', 'transform');
    await page.click('#skip-button');
    await page.waitForTimeout(900);
    const afterSkip = await page.evaluate(() => ({
      snap: window.BrushBuddies.snapshot(),
      z2Skipped: document.querySelectorAll('.zone')[2].classList.contains('skipped'),
      transform: document.querySelector('.creek-avatar').getAttribute('transform')
    }));
    assert.equal(afterSkip.snap.stageIndex, 3, 'skip advances to stage 4');
    assert.equal(afterSkip.z2Skipped, true, 'skipped stage chip shows skipped state');
    assert.notEqual(afterSkip.transform, beforeSkipX, 'trail avatar followed the skip');

    // 6. Reload restores the interrupted brush (paused) with animation in place
    const preReloadSnap = await page.evaluate(() => window.BrushBuddies.snapshot());
    await page.reload();
    const restoredSnap = await page.evaluate(() => window.BrushBuddies.snapshot());
    assert.equal(restoredSnap.phase, 'paused', 'reloaded brush restores paused safely');
    assert.equal(restoredSnap.stageIndex, preReloadSnap.stageIndex, 'reloaded brush keeps stage');
    assert.ok(restoredSnap.sessionElapsed >= preReloadSnap.sessionElapsed, 'reloaded brush keeps elapsed time');
    assert.notEqual(await page.getAttribute('.creek-avatar', 'transform'), startTransform, 'restored brush keeps animation position');

    // 7. Accidental Start Over can be restored via Recover banner
    await page.click('#reset-button');
    assert.equal(await page.evaluate(() => window.BrushBuddies.snapshot().phase), 'ready');
    assert.ok(await page.locator('#recover-banner').isVisible(), 'recovery banner offers to restore stopped brush');
    await page.click('#recover-button');
    const recoveredSnap = await page.evaluate(() => window.BrushBuddies.snapshot());
    assert.equal(recoveredSnap.phase, 'paused');
    assert.equal(recoveredSnap.stageIndex, preReloadSnap.stageIndex);

    // 8. Simple mode keyboard interaction + keyboard stage reorder + no horizontal overflow on narrow mobile
    await page.click('#mode-toggle');
    await page.locator('#buddy').focus();
    const preKeyOsc = await page.evaluate(() => window.__audioStats.oscillators);
    await page.keyboard.press('Enter');
    assert.ok((await page.evaluate(() => window.__audioStats.oscillators)) > preKeyOsc, 'Enter on buddy triggers sound in Simple mode');

    await page.click('#settings-open');
    await page.click('[data-panel="stages-panel"]');
    const firstStageName = await page.locator('#stage-editor .stage-edit-card').nth(0).locator('.stage-name-input').inputValue();
    await page.locator('#stage-editor .stage-edit-card').nth(0).locator('.stage-drag-handle').focus();
    await page.keyboard.press('ArrowDown');
    const secondStageName = await page.locator('#stage-editor .stage-edit-card').nth(1).locator('.stage-name-input').inputValue();
    assert.equal(secondStageName, firstStageName, 'ArrowDown reorders stage card');
    assert.equal(await page.evaluate(() => document.activeElement?.closest('.stage-edit-card')?.dataset.index), '1', 'focus stays on moved drag handle');
    await page.click('#settings-close');

    // 9. Pausing in break then skipping break advances cleanly out of break state
    await page.click('#reset-button');
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('brushBuddiesSettingsV2'));
      s.stages = [
        { id: 'b1', name: 'One', icon: '🌸', tip: 'Brush one.', seconds: 5 },
        { id: 'b2', name: 'Two', icon: '🌷', tip: 'Brush two.', seconds: 5 }
      ];
      s.breakSeconds = 5;
      localStorage.setItem('brushBuddiesSettingsV2', JSON.stringify(s));
      localStorage.removeItem('brushBuddiesStoppedBrushV1');
    });
    await page.reload();
    await page.click('#start-button');
    await page.waitForFunction(() => window.BrushBuddies.snapshot().phase === 'break', null, { timeout: 8000 });
    await page.click('#pause-button');
    assert.equal(await page.evaluate(() => window.BrushBuddies.snapshot().pausedFrom), 'break');
    await page.click('#skip-button');
    const afterPausedBreakSkip = await page.evaluate(() => window.BrushBuddies.snapshot());
    assert.equal(afterPausedBreakSkip.phase, 'paused');
    assert.equal(afterPausedBreakSkip.pausedFrom, 'running', 'skipping while paused in break clears pausedFrom');
    assert.equal(afterPausedBreakSkip.stageIndex, 1, 'skipping paused break advances to next stage');
    assert.equal(await page.textContent('#time'), '0:05');

    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow at ' + width);
    }

    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
