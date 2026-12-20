/* Storybook progression. Depends on buddies.js, adventure-data.js and stories/characters.js.
   Unlocks are derived from per-buddy completed visits, never separately stored. */
(function (root, factory) {
  const create = factory();
  if (typeof module === 'object' && module.exports) module.exports = create;
  else root.BB_STORYBOOK = create(root.BB_BUDDIES, root.BB_ADVENTURE_DATA, root.BB_CHARACTERS);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const routes = Object.freeze({
    cottage: 'Garden Brook', meadow: 'Clover Creek', eucalyptus: 'Gumtree Gully',
    forest: 'Woodland Creek', bamboo: 'Bamboo Brook', polar: 'Ice Floe Crossing',
    savanna: 'Savanna Stream', wetland: 'Lily Lagoon', jungle: 'Rainforest River',
    rainbow: 'Rainbow Run', cave: 'Moonlit Creek', desert: 'Oasis Trail',
    mountain: 'Alpine Stream', ocean: 'Coral Crossing', shore: 'Tidepool Trail'
  });
  // Add future chapters here with unlockAfter: 2, 3, 5, etc. A chapter becomes
  // available after that buddy's Nth completed adventure, never before.
  // 'trail' chapters must match a trail route; 'home' chapters start on visit 4+.
  // Every buddy's first story is written by hand in stories/trail/<buddy>.md. Together they
  // carry the main quest, The Lost Rainbow Ribbon, through the brush-milestone buddies.
  const trailChapters = Object.freeze({
    cat: 'Tobee and the Grey Ribbon',
    bunny: 'Bubbles and the Crab Who Came Upstream',
    bear: 'Benny Holds Something Small',
    dog: 'Scout and the Ribbon Chase',
    koala: "Koko's Oldest Story",
    elephant: "Ellie's Big Steps",
    lion: 'Leo Leads from the Back',
    giraffe: 'What Gemma Saw',
    horse: 'Honey and the Ribbon Wagon',
    tiger: 'Tilly and the Careful Crossing',
    deer: 'Daisy and the First Step',
    zebra: "Ziggy's Striped Signs",
    hippopotamus: "Holly's Raft",
    rhinoceros: "Rocky's Gentle Horn",
    camel: 'Coco Shares the Load',
    kangaroo: 'Kiki and the Halfway Picnic',
    bison: 'Beau and the Long Way Round',
    llama: 'Lola Admits It',
    whale: "Wally's Song Up the River",
    gorilla: 'Gus After the Second Storm',
    unicorn: 'Star and the Rainbow That Holds',
    penguin: 'Pebble and the Crab on the Ice',
    goat: "Gilly's Two Ways Up",
    cow: "Maisie's Welcome Song",
    owl: 'Ollie Charts the Sky',
    hamster: "Hazel's Tea Party Plan",
    fox: "Finn's Lost and Found",
    mouse: "Milo's Little Bridge",
    ladybug: 'Ruby Saves the Rose Garden',
    butterfly: 'Flutter Waits for the Flowers',
    raccoon: 'Rory Asks First',
    hedgehog: "Hugo's Hidden Lanterns",
    donkey: 'Doodle Takes a Break',
    pig: "Poppy's Mud Masterpiece",
    sheep: 'Woolly Keeps Practicing',
    chicken: 'Chickpea Says What She Means',
    bee: "Bumble's Busy Garden",
    snail: "Sandy's Slow Journal",
    duck: "Ducky's Boat Parade",
    squirrel: 'Pip Finishes the Map',
    badger: "Bramble's New Markers",
    skunk: "Clover's Gentle Tune",
    boar: 'Boris and the Time Capsule',
    wolf: 'Willow Follows for Once',
    moose: "Maple's Bridge of Homes",
    dove: 'Dottie Delivers the Hard Note',
    turkey: 'Gobbles Shares the Jobs',
    frog: "Freddie's First Concert",
    otter: "Olive's Search Game",
    crocodile: 'Crispin Keeps Watch',
    beaver: "Brook Takes a Helper's Idea",
    goose: 'Gertie Plans the Parade',
    swan: 'Sylvie and the Wobbly Glide',
    flamingo: "Flora's Word Banners",
    dolphin: "Delphi's Welcome Song",
    jellyfish: 'Jules Lights the Dark Reef',
    octopus: "Ocho's Quiet Treasure Hunt",
    squid: 'Squiggle Changes the Picture',
    seal: 'Splash Practices the Stroke',
    shark: 'Shelly Says Hello First',
    crab: 'Coral Asks for Directions',
    lobster: 'Lenny Checks One Time',
    shrimp: 'Saffron Takes the Safe Way',
    panda: "Pippa's Half-Built Rest Stop",
    monkey: "Mango's Game for Everyone",
    sloth: 'Sunny Saves the Blossom',
    orangutan: 'Orla Shares Her Weaving',
    parrot: 'Polly Learns the Words',
    peacock: "Percy's Show Without Applause",
    snake: 'Sage Stays to Talk',
    bat: 'Echo Says It Plainly',
    lizard: 'Lizzy and the Shadow Puzzle',
    turtle: 'Tuck Keeps Watch Slowly',
    leopard: 'Luna Shares the Secret Spot',
    eagle: 'Ember Draws the Map'
  });
  const homeChapters = Object.freeze({
    cat: [{ path: '01-kitty-yarn-cottage.md', title: 'Tobee and the Runaway Yarn', goal: 'Ball of Yarn', kind: 'home', unlockAfter: 4 }],
    bunny: [{ path: '02-bubbles-clover-burrow.md', title: 'Bubbles and the Lucky Clover', goal: 'Lucky Clover', kind: 'home', unlockAfter: 4 }],
    dog: [{ path: '03-scout-backyard-park.md', title: "Scout's Great Big Bounce-Off", goal: 'Bouncy Ball', kind: 'home', unlockAfter: 4 }],
    fox: [{ path: '04-finn-maple-den.md', title: 'Finn and the Little Acorn', goal: 'Little Acorn', kind: 'home', unlockAfter: 4 }],
    penguin: [{ path: '05-pebble-ice-caves.md', title: "Pebble's Lantern", goal: 'Sparkly Ice', kind: 'home', unlockAfter: 4 }]
  });
  function make(COLLECTION, DATA, CHARACTERS) {
    if (!COLLECTION || !DATA || !CHARACTERS) throw new TypeError('Storybook needs buddy, destination and character data');
    const catalog = COLLECTION.catalog;
    const byId = new Map(catalog.map(a => [a.id, a]));
    if (catalog.length !== CHARACTERS.all.length || catalog.some(a => !CHARACTERS.get(a.id)))
      throw new TypeError('Storybook character profiles must match the buddy catalog');
    function homeFor(id) {
      const animal = byId.get(id);
      if (!animal) return null;
      const base = DATA.homes[id] || COLLECTION.home(id);
      return { ...base, habitat: animal.habitat };
    }
    function destinationFor(id, visits) {
      const animal = byId.get(id);
      if (!animal) return null;
      const home = homeFor(id);
      if (visits >= 3) return home;
      const index = catalog.findIndex(a => a.id === id);
      const shared = DATA.shared[index % DATA.shared.length];
      return { ...home, id: 'trail-' + id, name: routes[animal.habitat],
        stickers: shared.stickers };
    }
    const chapterCache = new Map();
    function chaptersFor(id) {
      if (!byId.has(id)) return [];
      if (chapterCache.has(id)) return chapterCache.get(id);
      const trail = destinationFor(id, 0);
      if (!trailChapters[id]) throw new Error('Every buddy needs a written first story: ' + id);
      const written = [{ path: 'trail/' + id + '.md', title: trailChapters[id],
        goal: trail.stickers[0].name, kind: 'trail', unlockAfter: 1, number: 1 }];
      const authored = [...written, ...(homeChapters[id] || []).map((entry, index) => ({ ...entry, number: index + 1 }))].map(entry => {
        const destination = entry.kind === 'home' ? homeFor(id) : destinationFor(id, 0);
        if (!Number.isSafeInteger(entry.unlockAfter) || entry.unlockAfter < 1)
          throw new Error('Chapter milestone must be a positive visit count: ' + id);
        if (!destination.stickers.some(st => st.name === entry.goal))
          throw new Error('Chapter goal does not exist on route: ' + id + ' / ' + entry.title);
        if (entry.kind === 'home' && entry.unlockAfter < 4)
          throw new Error('Home story cannot unlock before first home adventure: ' + id);
        return { id: entry.kind + '-' + id + '-' + entry.number, buddyId: id, title: entry.title,
          unlockAfter: entry.unlockAfter, destination: destination.name, destinationId: destination.id,
          stops: destination.stops.map(st => st.name), goal: entry.goal,
          path: 'stories/' + entry.path, kind: entry.kind };
      });
      const all = authored.slice().sort((a, b) => a.unlockAfter - b.unlockAfter);
      if (new Set(all.map(ch => ch.unlockAfter)).size !== all.length)
        throw new Error('Only one story can unlock at each visit count for ' + id);
      chapterCache.set(id, all);
      return all;
    }
    function unlockedAt(id, visits) {
      return chaptersFor(id).filter(ch => ch.unlockAfter === visits);
    }
    function unlocked(id, visits) {
      return chaptersFor(id).filter(ch => visits >= ch.unlockAfter);
    }
    function rewardFor(id, newVisits, destination) {
      const chapter = unlockedAt(id, newVisits).find(ch => ch.destinationId === destination?.id);
      return chapter && destination.stickers.find(st => st.name === chapter.goal) || null;
    }
    return Object.freeze({ characters: CHARACTERS, catalog, destinationFor, homeFor, chaptersFor,
      unlockedAt, unlocked, rewardFor });
  }
  return make;
});
