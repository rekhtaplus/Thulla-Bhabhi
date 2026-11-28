// Player ka profile: coins, gems, store, spin. Har player ka apna Durable Object hai.
import * as catalog from '../../shared/catalog.js';
import { HttpError, cleanAvatar } from './logic.js';
import { levelFromXp } from '../../shared/engine.js';

export function freshProfile(name) {
  return {
    name: name || '', avatar: 0, voice: 'm', cc: null,
    coins: catalog.START.coins, gems: catalog.START.gems, xp: 0, games: 0, wins: 0, bhabhiCount: 0,
    owned: {}, equip: { ...catalog.DEFAULT_EQUIP }, lastSpin: 0, createdAt: Date.now(),
  };
}

// Naam, avatar, voice, mulk. Sirf khareeda hua (ya muft) avatar lagta hai.
export function update(p, { name, avatar, voice, cc } = {}) {
  if (name) p.name = name;
  if (avatar !== undefined && avatar !== null && catalog.owns(p, 'avatar', cleanAvatar(avatar))) p.avatar = cleanAvatar(avatar);
  if (voice === 'm' || voice === 'f') p.voice = voice;
  if (catalog.cleanCountry(cc)) p.cc = cc;
  return p;
}

export function buy(p, kind, id) {
  const item = catalog.findItem(kind, id);
  if (!item) throw new HttpError(404, 'Item not found in the store');
  if (catalog.owns(p, kind, id)) return { ok: true, already: true };
  const cur = item.price.gems ? 'gems' : 'coins';
  const amount = item.price.gems || item.price.coins;
  if ((p[cur] || 0) < amount) throw new HttpError(409, cur === 'gems' ? 'Not enough gems' : 'Not enough coins');
  p[cur] -= amount;
  const key = catalog.KINDS[kind].key;
  p.owned = { ...p.owned, [key]: [...new Set([...(p.owned?.[key] || []), String(id)])] };
  return { ok: true };
}

export function equip(p, kind, id) {
  if (!['avatar', 'theme', 'deck'].includes(kind)) throw new HttpError(400, 'This item cannot be equipped');
  if (!catalog.owns(p, kind, id)) throw new HttpError(403, 'Buy this item first');
  if (kind === 'avatar') p.avatar = Number(id);
  else p.equip = { ...p.equip, [kind]: String(id) };
  return { ok: true };
}

export function spin(p, now = Date.now()) {
  const next = (p.lastSpin || 0) + catalog.SPIN_COOLDOWN_MS;
  if (now < next) throw new HttpError(409, 'Your next spin is not ready yet');
  const index = catalog.pickSpin();
  const prize = catalog.SPIN[index];
  p.lastSpin = now;
  p.coins += prize.coins || 0;
  p.gems += prize.gems || 0;
  return { index, prize: { coins: prize.coins || 0, gems: prize.gems || 0 }, nextAt: now + catalog.SPIN_COOLDOWN_MS };
}

// Game ka nateeja: coins (minus bhi), XP, trophies, table ki jeet. Level aur stage ke inaam yahin milte hain.
export function addStats(p, inc) {
  const lvBefore = levelFromXp(p.xp || 0);
  for (const k of ['xp', 'games', 'wins', 'bhabhiCount']) p[k] = (p[k] || 0) + (inc[k] || 0);
  p.coins = Math.max(0, (p.coins || 0) + (inc.coins || 0));
  const gained = levelFromXp(p.xp) - lvBefore;
  if (gained > 0) p.coins += gained * catalog.LEVEL_UP_COINS;
  if (inc.trophies) {
    p.trophies = Math.max(0, (p.trophies || 0) + inc.trophies);
    const best = catalog.stageIndex(p.trophies);
    const done = p.stageMax || 0;
    // Har stage ka inaam sirf pehli dafa
    for (let i = done + 1; i <= best; i++) {
      const r = catalog.STAGES[i].reward || {};
      p.coins += r.coins || 0;
      p.gems = (p.gems || 0) + (r.gems || 0);
    }
    if (best > done) p.stageMax = best;
  }
  if (inc.table && inc.tableWin) p.tw = { ...(p.tw || {}), [inc.table]: (p.tw?.[inc.table] || 0) + 1 };
  return p;
}
