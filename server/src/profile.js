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
  addPending(p, 'spin', 'Lucky Spin', prize.coins || 0, prize.gems || 0);
  return { index, prize: { coins: prize.coins || 0, gems: prize.gems || 0 }, nextAt: now + catalog.SPIN_COOLDOWN_MS };
}

// Inaam seedha balance mein nahi jata: pehle "pending", player Claim dabaye to milta hai
const MAX_PENDING = 20;
export function addPending(p, kind, title, coins = 0, gems = 0) {
  if (!coins && !gems) return;
  p.pseq = (p.pseq || 0) + 1;
  p.pending = [...(p.pending || []), { id: p.pseq, kind, title, coins, gems, t: Date.now() }];
  // Bohat zyada jama ho jayen to purane khud mil jate hain
  while (p.pending.length > MAX_PENDING) {
    const old = p.pending.shift();
    p.coins = (p.coins || 0) + old.coins;
    p.gems = (p.gems || 0) + old.gems;
  }
}

export function claim(p, id) {
  const list = p.pending || [];
  const pick = id === 'all' ? list : list.filter((r) => r.id === Number(id));
  if (!pick.length) return { ok: true, coins: 0, gems: 0 };
  let coins = 0;
  let gems = 0;
  for (const r of pick) { coins += r.coins || 0; gems += r.gems || 0; }
  p.coins = (p.coins || 0) + coins;
  p.gems = (p.gems || 0) + gems;
  p.pending = list.filter((r) => !pick.includes(r));
  return { ok: true, coins, gems };
}

// Game ka nateeja: XP, trophies, table ki jeet, win streak. Coins/gems ka inaam pending mein.
export function addStats(p, inc) {
  const lvBefore = levelFromXp(p.xp || 0);
  for (const k of ['xp', 'games', 'wins', 'bhabhiCount']) p[k] = (p[k] || 0) + (inc[k] || 0);
  if ((inc.coins || 0) < 0) p.coins = Math.max(0, (p.coins || 0) + inc.coins);
  else if (inc.coins > 0) addPending(p, 'game', inc.tableWin || inc.wins ? 'You won!' : 'Game reward', inc.coins, 0);
  const lvAfter = levelFromXp(p.xp);
  for (let lv = lvBefore + 1; lv <= lvAfter; lv++) addPending(p, 'level', `Level ${lv}!`, catalog.LEVEL_UP_COINS, 0);
  if (inc.trophies) {
    p.trophies = Math.max(0, (p.trophies || 0) + inc.trophies);
    // Roadmap ki nayi manzil: inaam pending (sirf pehli dafa)
    const reached = catalog.ROAD.filter((m) => p.trophies >= m.at).length - 1;
    for (let i = (p.road ?? -1) + 1; i <= reached; i++) {
      const m = catalog.ROAD[i];
      addPending(p, 'road', `${catalog.STAGES[m.stage].name}: ${m.at} trophies`, m.coins, m.gems);
      p.pending.at(-1).road = i;
    }
    if (reached > (p.road ?? -1)) p.road = reached;
    p.stageMax = Math.max(p.stageMax || 0, catalog.stageIndex(p.trophies));
  }
  if (inc.table) {
    if (inc.tableWin) p.tw = { ...(p.tw || {}), [inc.table]: (p.tw?.[inc.table] || 0) + 1 };
    // Win streak: Classic mein lagataar Bhabhi na banna
    p.streak = inc.tableWin ? (p.streak || 0) + 1 : 0;
    p.bestStreak = Math.max(p.bestStreak || 0, p.streak);
  }
  return p;
}

// ---------- Report (Google Play UGC policy) ----------
// 3 alag players report karein to: chat 24 ghante band, aur naam ki report pe naam reset
export const REPORT_LIMIT = 3;
export const REPORT_REASONS = ['chat', 'name', 'cheating', 'other'];
export function addReport(p, fromUid, reason, now = Date.now()) {
  const list = (p.reports || []).filter((r) => now - r.t < 30 * 864e5); // 30 din purani reports hata do
  if (list.some((r) => r.from === fromUid && r.reason === reason)) return { ok: true, already: true };
  list.push({ from: fromUid, reason, t: now });
  p.reports = list.slice(-50);
  const count = (why) => new Set(list.filter((r) => why.includes(r.reason)).map((r) => r.from)).size;
  let action = null;
  if (count(['chat', 'other']) >= REPORT_LIMIT && (p.chatBanUntil || 0) < now) {
    p.chatBanUntil = now + 864e5;
    action = 'chat-paused';
  }
  if (reason === 'name' && count(['name']) >= REPORT_LIMIT) {
    p.name = 'Player' + String(1000 + Math.floor(Math.random() * 9000));
    p.reports = p.reports.filter((r) => r.reason !== 'name');
    action = 'name-reset';
  }
  return { ok: true, action };
}
