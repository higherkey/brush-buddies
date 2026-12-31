const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const buddies = require('../buddies.js');
const characters = require('../stories/characters.js');
const create = require('../stories/story-library.js');

const root = path.join(__dirname, '..');
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'adventure-data.js'), 'utf8'), context);
const data = context.window.BB_ADVENTURE_DATA;
const stories = create(buddies, data, characters);
// Generated chapters carry their text; written ones are Markdown read the way the app reads them.
function textOf(chapter) {
  if (!chapter.path) return chapter.text;
  const markdown = fs.readFileSync(path.join(root, chapter.path), 'utf8');
  const marker = markdown.indexOf('**Read-aloud time:**');
  return markdown.slice(markdown.indexOf('\n\n', marker)).trim();
}

test('every one of the 75 buddies has a distinct character bible and a first story', () => {
  assert.equal(buddies.catalog.length, 75);
  assert.equal(characters.all.length, 75);
  assert.equal(new Set(characters.all.map(p => p.id)).size, 75);
  for (const animal of buddies.catalog) {
    const profile = characters.get(animal.id);
    assert.ok(profile, animal.id + ' has a profile');
    for (const field of ['personality', 'background', 'environment', 'motivation', 'challenge'])
      assert.ok(profile[field].length >= 20, animal.id + ' has ' + field);
    const chapters = stories.chaptersFor(animal.id);
    assert.equal(chapters[0].unlockAfter, 1);
    assert.equal(chapters[0].kind, 'trail');
    assert.ok(chapters[0].title.includes(buddies.nickname(animal.id)));
    const words = textOf(chapters[0]).split(/\s+/).length;
    assert.ok(words >= 550 && words <= 770, animal.id + ' read-aloud length ' + words);
  }
  assert.deepEqual(stories.chaptersFor('unknown'), []);
});

test('story trails, ordered stops and sticker goals match actual adventure routes', () => {
  for (const animal of buddies.catalog) {
    const trail = stories.destinationFor(animal.id, 0);
    const first = stories.chaptersFor(animal.id)[0];
    assert.equal(first.destination, trail.name);
    assert.equal(first.destinationId, trail.id);
    assert.deepEqual(first.stops, trail.stops.map(stop => stop.name));
    assert.ok(trail.stickers.some(st => st.name === first.goal));
    assert.equal(first.goal, trail.stickers[0].name);
    for (const stop of first.stops) assert.ok(textOf(first).includes(stop), animal.id + ' names ' + stop);
    assert.ok(textOf(first).includes(first.goal), animal.id + ' names ' + first.goal);
    assert.equal(stories.destinationFor(animal.id, 1).id, trail.id);
    const home = stories.destinationFor(animal.id, 3);
    assert.equal(home.id, 'home-' + animal.id);
    const special = data.homes[animal.id];
    if (special) assert.equal(home.name, special.name);
    else assert.equal(home.name, buddies.home(animal.id).name);
  }
});

test('chapters are earned from completed visits only, never by opening a page', () => {
  for (const animal of buddies.catalog) {
    const id = animal.id;
    assert.deepEqual(stories.unlocked(id, 0), []);
    assert.equal(stories.unlockedAt(id, 1).length, 1);
    assert.equal(stories.unlocked(id, 1).length, 1);
    assert.equal(stories.unlocked(id, 2).length, 1);
    assert.equal(stories.unlocked(id, 3).length, 1);
    const fourth = stories.unlockedAt(id, 4);
    assert.equal(fourth.length, ['cat', 'bunny', 'dog', 'fox', 'penguin'].includes(id) ? 1 : 0);
    assert.equal(stories.unlocked(id, 100).length, stories.chaptersFor(id).length);
    assert.equal(stories.rewardFor(id, 1, stories.destinationFor(id, 0)).name,
      stories.chaptersFor(id)[0].goal);
  }
});

test('five home manuscripts unlock after first home visit and promise their actual collectible', () => {
  for (const id of ['cat', 'bunny', 'dog', 'fox', 'penguin']) {
    const home = stories.destinationFor(id, 3);
    const chapter = stories.chaptersFor(id)[1];
    assert.equal(chapter.unlockAfter, 4);
    assert.deepEqual(chapter.stops, home.stops.map(stop => stop.name));
    assert.ok(home.stickers.some(st => st.name === chapter.goal));
    assert.equal(stories.rewardFor(id, 1, home), null);
    assert.equal(stories.rewardFor(id, 4, home).name, chapter.goal);
    const manuscript = fs.readFileSync(path.join(root, chapter.path), 'utf8');
    for (const stop of chapter.stops) assert.ok(manuscript.includes(stop), id + ': ' + stop);
    assert.ok(manuscript.includes(chapter.goal), id + ' goal');
  }
});

test('browser creates storybook when dependency scripts load in index order', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const order = ['buddies.js', 'adventure-data.js', 'stories/characters.js', 'stories/story-library.js', 'adventure.js'];
  const offsets = order.map(name => html.indexOf('src="' + name + '?'));
  assert.ok(offsets.every(x => x >= 0));
  assert.deepEqual(offsets, offsets.slice().sort((a, b) => a - b));
  for (const id of ['journal-tab-stories', 'journal-stories', 'story-reader-dialog', 'story-reader-done', 'treasure-story'])
    assert.ok(html.includes('id="' + id + '"'), id);
  const sandbox = { window: {} };
  for (const filename of order.slice(0, -1)) {
    vm.runInNewContext(fs.readFileSync(path.join(root, filename), 'utf8'), sandbox, { filename });
  }
  assert.equal(sandbox.window.BB_STORYBOOK.catalog.length, 75);
  assert.equal(sandbox.window.BB_STORYBOOK.chaptersFor('cat').length, 2);
});

test('every written story exists, reads offline and names its buddy and route in the header', () => {
  const shell = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  for (const animal of buddies.catalog) {
    for (const chapter of stories.chaptersFor(animal.id).filter(ch => ch.path)) {
      const markdown = fs.readFileSync(path.join(root, chapter.path), 'utf8');
      assert.ok(shell.includes('"./' + chapter.path + '"'), chapter.path + ' is cached for offline reading');
      assert.ok(markdown.startsWith('# ' + chapter.title + '\n'), chapter.path + ' title');
      assert.ok(markdown.includes('**Buddy:** ' + animal.name), chapter.path + ' buddy');
      assert.ok(markdown.includes('**Destination:** ' + chapter.destination), chapter.path + ' destination');
      assert.ok(markdown.includes('**Goal item:** ' + chapter.goal), chapter.path + ' goal');
    }
  }
});

// Stories are read back to back, so a line that turns up in story after story starts to sound canned.
test('stories never reuse the same sentence or keep repeating a phrase', () => {
  const ordinary = new Set(['right in the middle of the', 'on the other side of the']);
  // The quest's tag notes are meant to be read again, word for word.
  const quoted = ['the river knows the way', 'please help me home', "i'm still waiting"];
  const words = text => text.toLowerCase().replace(/[‘’]/g, "'").match(/[a-z']+/g) || [];
  const phrases = new Map();
  const sentences = new Map();
  const add = (map, key, file) => { if (!map.has(key)) map.set(key, new Set()); map.get(key).add(file); };
  const files = new Set();
  for (const animal of buddies.catalog)
    for (const chapter of stories.chaptersFor(animal.id))
      if (chapter.path && !files.has(chapter.path)) {
        files.add(chapter.path);
        const text = textOf(chapter);
        const all = words(text);
        for (let i = 0; i + 6 <= all.length; i++) add(phrases, all.slice(i, i + 6).join(' '), chapter.path);
        for (const sentence of text.split(/(?<=[.!?])[”"*]*\s+/)) {
          const key = words(sentence).join(' ');
          if (key.split(' ').length >= 5 && !quoted.some(line => key.includes(line))) add(sentences, key, chapter.path);
        }
      }
  assert.equal(files.size, 80);
  const repeated = [...sentences].filter(([, where]) => where.size > 1).map(([line, where]) => line + ' (' + [...where].join(', ') + ')');
  assert.deepEqual(repeated, [], 'sentences used in more than one story');
  const common = [...phrases].filter(([phrase, where]) => where.size > 2 && !ordinary.has(phrase)).map(([phrase, where]) => phrase + ' (' + [...where].join(', ') + ')');
  assert.deepEqual(common, [], 'phrases used in three or more stories');
});
