/* Buddy achievements. Rule keys are stable animal IDs used in saved progress. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BB_ACHIEVEMENTS = factory();
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const milestones = [
    ['dog', 2], ['koala', 8], ['elephant', 20], ['lion', 40], ['horse', 60],
    ['giraffe', 85], ['tiger', 110], ['deer', 140], ['zebra', 175],
    ['hippopotamus', 215], ['rhinoceros', 260], ['camel', 310], ['kangaroo', 365],
    ['bison', 425], ['llama', 490], ['whale', 560], ['gorilla', 640], ['unicorn', 730]
  ].map(([id, goal]) => ({ id, metric: 'brushes', goal, hint: 'Finish ' + goal + (goal === 1 ? ' brush' : ' brushes') + ' in either mode.',
    done: 'Finished ' + goal + (goal === 1 ? ' brush' : ' brushes') }));

  const progress = [
    ['bear', 'adventures', 1, 'Finish your first Adventure.', 'Finished a first Adventure'],
    ['wolf', 'adventures', 25, 'Finish 25 Adventures.', 'Finished 25 Adventures'],
    ['moose', 'homes', 5, 'Open 5 home routes. A route opens after 3 trips with its buddy.', 'Opened 5 home routes'],
    ['penguin', 'stickers', 5, 'Find 5 different stickers.', 'Found 5 different stickers'],
    ['leopard', 'trailBuddies', 14, 'Finish Adventures with 14 different buddies.', 'Went on Adventures with 14 buddies'],
    ['cow', 'simple', 5, 'Finish 5 brushes with the Simple timer.', 'Finished 5 Simple brushes'],
    ['sheep', 'simple', 40, 'Finish 40 brushes with the Simple timer.', 'Finished 40 Simple brushes'],
    ['goat', 'modes', 2, 'Finish a brush in both Simple and Adventure.', 'Brushed in both Simple and Adventure']
  ].map(([id, metric, goal, hint, done]) => ({ id, metric, goal, hint, done }));

  const actions = [
    ['owl', 'camera', 'Try Camera Assist.', 'Tried Camera Assist'],
    ['seal', 'calibrate', 'A friend is waiting near the camera’s practice button.', 'Practiced with the camera'],
    ['hamster', 'gentle', 'Look for a gentler way for your buddy to move.', 'Turned on gentle animations'],
    ['lizard', 'dark', 'Someone comes out when the lights go down.', 'Switched to dark mode'],
    ['flamingo', 'story-text', 'Turn on story text to read about each stop.', 'Turned on story text'],
    ['parrot', 'custom-song', 'Can you give the trails a tune of your own?', 'Played a melody of your own'],
    ['donkey', 'long-break', 'Who likes the longest breather between stages?', 'Picked the longest break'],
    ['eagle', 'footer', 'Look beyond the trail map, down by the credits.', 'Found the credits'],
    ['turkey', 'moonlight', 'Someone likes a mellow tune after sunset.', 'Played Moonlight Mellow'],
    ['chicken', 'bubble-song', 'A peep follows the sound of popping bubbles.', 'Played Bubble Pop'],
    ['orangutan', 'electric', 'Which brush makes its own buzz?', 'Picked an electric brush'],
    ['octopus', 'quiet', 'This friend prefers both sound effects turned off.', 'Turned off sound effects']
  ].map(([id, action, hint, done]) => ({ id, action, hint, done, secret: ['lizard', 'seal', 'turkey', 'octopus', 'owl', 'hamster', 'chicken', 'donkey'].includes(id) }));

  // Chance per trip with the host, whether the clue is hidden, and where the buddy came from.
  const ENCOUNTER = {
    frog: [0.225, 0, 'Freddie hopped out of the reeds to say hello while Bubbles walked by.'],
    otter: [0.1, 0, 'Olive swam alongside Freddie’s trail and splashed a hello.'],
    beaver: [0.1, 0, 'Brook was patching a dam by the water when Benny wandered past.'],
    hedgehog: [0.15, 0, 'Hugo rolled out of the low brush and curled up beside Scout.'],
    raccoon: [0.125, 0, 'Rory peeked out late on Tobee’s trail, hoping for a snack.'],
    skunk: [0.175, 0, 'Clover tiptoed out of the undergrowth, very politely, near Finn.'],
    badger: [0.125, 0, 'Bramble poked out a snout near the end of Finn’s walk.'],
    sloth: [0.175, 0, 'Sunny was hanging above Koko’s trail, taking the very slow way home.'],
    bat: [0.05, 1, 'Echo only flies after dark, so Ollie introduced the two of you.'],
    snail: [0.04, 1, 'Sandy crept out when Benny stopped to rest. Slow friends notice quiet moments.'],
    butterfly: [0.25, 0, 'Flutter drifted over from the flowers near the start of Bubbles’ walk.'],
    ladybug: [0.25, 0, 'Ruby was waiting low on the trail, right at the start of Tobee’s walk.'],
    snake: [0.1, 0, 'Sage slid through the grass beside Ellie and stopped to say hi.'],
    squid: [0.075, 0, 'Squiggle left an ink cloud on Ocho’s trail, then waved a tentacle.'],
    dolphin: [0.075, 0, 'Delphi leapt out of the water on Pebble’s trail.'],
    crocodile: [0.04, 1, 'That log on Olive’s trail blinked. Crispin had been there the whole time.'],
    jellyfish: [0.03, 1, 'Jules drifted in late on Delphi’s swim, glowing softly.']
  };

  const encounters = [
    ['frog', 'bunny', .25, 'Bubbles heard a croak partway down the trail.'],
    ['otter', 'frog', .60, 'Watch for another swimmer on Freddie’s trail.'],
    ['beaver', 'bear', .35, 'Benny heard gnawing somewhere near the water.'],
    ['hedgehog', 'dog', .45, 'Keep an eye on the low brush when you walk with Scout.'],
    ['raccoon', 'cat', .60, 'Two bright eyes peek out late on Tobee’s trail.'],
    ['skunk', 'fox', .25, 'Finn noticed a stripe vanish into the undergrowth.'],
    ['badger', 'fox', .65, 'A little snout peeks out near the end of Finn’s walk.'],
    ['sloth', 'koala', .50, 'Look up halfway through Koko’s walk.'],
    ['bat', 'owl', .55, 'Ollie has a neighbor who only comes out after dark.', 'dark'],
    ['snail', 'bear', .75, 'A slow friend peeks out when Benny stops to rest near the end.', 'rest'],
    ['butterfly', 'bunny', .15, 'Something flutters near the start of Bubbles’ walk.'],
    ['ladybug', 'cat', .20, 'Look low on the trail early in Tobee’s walk.'],
    ['snake', 'elephant', .45, 'Ellie can hear something sliding through the grass.'],
    ['squid', 'octopus', .50, 'Look for another ink cloud on Ocho’s trail.'],
    ['dolphin', 'penguin', .50, 'The water on Pebble’s trail holds a playful surprise.'],
    ['crocodile', 'otter', .55, 'What looks like a log halfway down Olive’s trail?'],
    ['jellyfish', 'dolphin', .75, 'A floating glow appears late in Delphi’s swim.']
  ].map(([id, host, at, hint, condition]) => ({ id, host, at, hint, condition,
    odds: ENCOUNTER[id][0], secret: !!ENCOUNTER[id][1], origin: ENCOUNTER[id][2],
    done: 'Met on ' + host + '’s trail' }));

  const collectibles = [
    ['mouse', 'home-cat-yarn', 'Ball of Yarn', 'Tobee’s Yarn Cottage', 'A Blanket for Milo', 'Tobee knitted the blue yarn into a tiny blanket for the mouse who had been shivering under her rosebush since the storm. Milo the Mouse wrapped it around his shoulders, and they watched the stars together from the Sunny Windowsill.'],
    ['duck', 'home-bunny-clover', 'Lucky Clover', 'Bubbles’ Clover Burrow', 'A Clover on the Water', 'Bubbles floated a lucky clover down a trickle of rainwater. Ducky the Duck paddled it back, and they raced clover boats until the hill dried.'],
    ['squirrel', 'home-dog-ball', 'Bouncy Ball', 'Scout’s Backyard Park', 'The Ball in the Branches', 'Scout’s bouncy ball took one enormous hop and stuck in a fork of the oak. Pip the Squirrel nudged it free, then hurried down for a game of catch.'],
    ['boar', 'home-fox-acorn', 'Little Acorn', 'Finn’s Maple Den', 'An Acorn for Tomorrow', 'Finn brought home a little acorn from the old oak the storm had hurt. Boris the Boar showed him a patch of soft earth beside the tree, and they planted it together.'],
    ['lobster', 'home-penguin-ice', 'Sparkly Ice', 'Pebble’s Ice Caves', 'A Lighthouse of Ice', 'A piece of sparkly ice lit up the shallows as Pebble set it in the sun. Lenny the Lobster followed its flicker to the shore and taught Pebble how to wave with both claws.'],
    ['fox', 'whispering-woods-leaf', 'Golden Leaf', 'the woodland sticker page', 'The Leaf with Two Shadows', 'Scout watched a golden leaf make two shadows on the path. One was his, and the other belonged to Finn the Fox, who had followed the leaf from the next hill.'],
    ['panda', 'home-koala-leaf', 'Minty Leaf', 'Koko’s Eucalyptus Grove', 'A Leaf for the Picnic', 'Koko tucked a minty leaf into the picnic basket. Pippa the Panda brought bamboo and taught him how to fold big leaves into bowls.'],
    ['monkey', 'home-tiger-banana', 'Yummy Banana', 'Tilly’s Jungle Gym', 'One Banana, Two Swings', 'Tilly hung a banana from a low branch so she could practice her swing. Mango the Monkey swung down beside her and broke the banana in two.'],
    ['pig', 'whispering-woods-mushroom', 'Red Mushroom', 'the woodland sticker page', 'The Mushroom Umbrella', 'Scout stopped to sketch a red mushroom. Poppy the Pig was sheltering under its cap, so they waited for the drizzle to pass together.'],
    ['goose', 'bubble-creek-duck', 'Rubber Duck', 'the creek sticker page', 'The Duck That Didn’t Quack', 'Tobee fished a rubber duck out of the creek. Gertie the Goose honked a greeting to it and then laughed when Tobee gave it a squeak.'],
    ['swan', 'sunny-shore-sail', 'Tiny Sailboat', 'the shore sticker page', 'A Wind for the Sailboat', 'Bubbles lost the breeze halfway across the pond. Sylvie the Swan stirred up a little wind with her wings and sent the tiny sailboat home.'],
    ['peacock', 'cloud-castle-rainbow', 'Little Rainbow', 'the cloud sticker page', 'All the Colors', 'Finn found a small rainbow in a puddle after the rain. Percy the Peacock opened his tail beside it and they looked for colors they had in common.'],
    ['dove', 'cloud-castle-kite', 'Flying Kite', 'the cloud sticker page', 'The Kite’s New Route', 'Finn’s kite tangled on the highest branch. Dottie the Dove untied its ribbon and flew alongside until Finn had the string again.'],
    ['shark', 'sunny-shore-fish', 'Rainbow Fish', 'the shore sticker page', 'A Rainbow in the Shallows', 'Bubbles watched a rainbow fish dart under a rock. Shelly the Shark surfaced a little way off and pointed out a whole school catching the light.'],
    ['crab', 'sunny-shore-crab', 'Friendly Crab', 'the shore sticker page', 'A Sideways Hello', 'Two tiny claws appeared at the edge of Bubbles’ sandcastle. Coral the Crab stepped sideways around the moat and asked if she could build a tower too.'],
    ['shrimp', 'bubble-creek-shell', 'Shiny Shell', 'the creek sticker page', 'Borrowed Sparkle', 'Tobee lifted a shiny shell to the light. Saffron the Shrimp popped out from its shadow and asked for a lift back to the cool shallows.'],
    ['turtle', 'starlight-hill-moon', 'Crescent Moon', 'the starlight sticker page', 'A Moon on the Pond', 'Benny tried to touch the crescent moon reflected in the pond. Tuck the Turtle showed him how the reflection came back each time the ripples settled.'],
    ['bee', 'home-bear-honey', 'Honey Pot', 'Benny’s Honey Cave', 'The Honey Pot Visit', 'Benny followed a drop of honey back to the pot. Bumble the Bee was buzzing by the lid, so Benny fetched two small spoons and offered to share.']
  ].map(([id, sticker, item, place, title, story]) => ({
    id, sticker, item, place, title, story, hint: 'Find ' + item + ' on ' + place + '.',
    done: 'Found the ' + item + ' on ' + place
  }));

  const rules = [...milestones, ...progress, ...actions, ...encounters, ...collectibles];
  const byId = new Map(rules.map(rule => [rule.id, rule]));
  function earned(metric, stickers) {
    return rules.filter(rule => rule.metric ? metric[rule.metric] >= rule.goal : rule.sticker && stickers[rule.sticker] > 0);
  }
  // Stable 0..1 number for a trip, so a trip always rolls the same way.
  function seeded(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function encounterReady(rule, progress, conditions) {
    return progress >= rule.at && (!rule.condition || conditions[rule.condition]);
  }
  function rollEncounter(host, unlocked, seed) {
    const open = encounters.filter(rule => rule.host === host && !unlocked(rule.id));
    const boost = encounters.filter(rule => unlocked(rule.id)).length < 3 ? 1.6 : 1;
    // Odds add up to a single chance of meeting someone, never more than 50%.
    const total = open.reduce((sum, rule) => sum + rule.odds * boost, 0);
    const scale = total > .5 ? .5 / total : 1;
    let roll = seeded(seed + ':' + host);
    for (const rule of open) {
      const odds = rule.odds * boost * scale;
      if (roll < odds) return rule;
      roll -= odds;
    }
    return undefined;
  }
  // Freeze the roll (including no friend) before distance or conditions can reveal it.
  function createTripEncounter(host, unlocked, seed) {
    const selected = rollEncounter(host, unlocked, seed);
    return (progress, conditions) => selected && !unlocked(selected.id) &&
      encounterReady(selected, progress, conditions) ? selected : undefined;
  }
  function encounter(host, progress, unlocked, conditions, seed) {
    if (seed !== undefined) return createTripEncounter(host, unlocked, seed)(progress, conditions);
    return encounters.find(rule => rule.host === host && !unlocked(rule.id) &&
      encounterReady(rule, progress, conditions));
  }
  return { rules, milestones, get: id => byId.get(id), earned, encounter, createTripEncounter,
    forAction: action => actions.find(rule => rule.action === action) };
}));
