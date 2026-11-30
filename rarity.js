/* Collectible rarity and the three treasures offered at the end of a trip. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BB_RARITY = factory();
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const TIERS = Object.freeze([
    Object.freeze({ id: 'common', name: 'Common', weight: 6 }),
    Object.freeze({ id: 'uncommon', name: 'Uncommon', weight: 3 }),
    Object.freeze({ id: 'rare', name: 'Rare', weight: 1 }),
    Object.freeze({ id: 'legendary', name: 'Legendary', weight: 0 })
  ]);
  const byId = new Map(TIERS.map(tier => [tier.id, tier]));
  const LEGENDARY_CHANCE = 0.08;
  const OFFER_SIZE = 3;

  // Each page lists its stickers from everyday finds to special ones.
  function tierAt(index) {
    return index < 2 ? 'common' : index === 2 ? 'uncommon' : 'rare';
  }

  function weighted(list, rarityOf, rand) {
    const total = list.reduce((sum, item) => sum + byId.get(rarityOf(item.id)).weight, 0);
    if (total <= 0) return list[Math.floor(rand() * list.length)];
    let roll = rand() * total;
    for (const item of list) {
      roll -= byId.get(rarityOf(item.id)).weight;
      if (roll < 0) return item;
    }
    return list[list.length - 1];
  }

  // Three different treasures. One is always new while the page still has
  // something to find, so every collectible stays reachable.
  function offers(stickers, found, rarityOf, legendary, rand = Math.random) {
    const pool = stickers.filter((item, index) => stickers.findIndex(other => other.id === item.id) === index);
    const chosen = [];
    const take = list => {
      const left = list.filter(item => !chosen.some(other => other.id === item.id));
      if (left.length) chosen.push(weighted(left, rarityOf, rand));
    };
    const missing = pool.filter(item => !found[item.id]);
    if (missing.length) take(missing);
    if (legendary && rand() < LEGENDARY_CHANCE) chosen.push(legendary);
    for (let tries = 0; chosen.length < OFFER_SIZE && tries < OFFER_SIZE; tries++) take(pool);
    return chosen;
  }

  return { TIERS, tier: id => byId.get(id), tierAt, offers, LEGENDARY_CHANCE, OFFER_SIZE };
}));
