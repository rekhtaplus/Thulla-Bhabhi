// Offline mode: phone pe hi bots ke saath practice. Internet ki zaroorat nahi.
// Room ka shape bilkul online server jaisa hai, is liye UI dono ke liye same hai.
import * as engine from '@engine';
import * as catalog from '@catalog';

const TURN_MS = 20_000;
const BOT_MS = 1_200;
const DEAL_MS = 6_500; // matchmaking intro + baant

const KEY = 'bt_profile_v2';
const listeners = new Set();
export function readOfflineProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY)); } catch {}
  return {
    coins: catalog.START.coins, gems: catalog.START.gems, xp: 0, games: 0, wins: 0, bhabhiCount: 0,
    owned: {}, equip: { ...catalog.DEFAULT_EQUIP }, lastSpin: 0, avatar: 0, voice: 'm', ...(p || {}),
  };
}
function writeOfflineProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
  listeners.forEach((cb) => cb({ ...p }));
}

// Inaam pehle pending, "Claim" dabane pe milta hai (server jaisa)
function addPending(p, kind, title, coins = 0, gems = 0) {
  if (!coins && !gems) return;
  p.pseq = (p.pseq || 0) + 1;
  p.pending = [...(p.pending || []), { id: p.pseq, kind, title, coins, gems, t: Date.now() }].slice(-20);
}

// Phone pe hi chalne wala account (jab tak online server nahi).
export const offlineAccount = {
  mode: 'offline',
  watchProfile(cb) { listeners.add(cb); cb(readOfflineProfile()); return () => listeners.delete(cb); },
  async saveProfile({ name, avatar, voice, cc }) {
    const p = readOfflineProfile();
    if (catalog.cleanCountry(cc)) p.cc = cc;
    if (name) p.name = name;
    if (voice === 'm' || voice === 'f') p.voice = voice;
    if (avatar !== undefined && catalog.owns(p, 'avatar', avatar)) p.avatar = Number(avatar);
    writeOfflineProfile(p);
    return { ok: true };
  },
  async buyItem({ kind, id }) {
    const p = readOfflineProfile();
    const item = catalog.findItem(kind, id);
    if (!item) throw new Error('Item not found in the store');
    if (catalog.owns(p, kind, id)) return { ok: true };
    const cur = item.price.gems ? 'gems' : 'coins';
    const amt = item.price.gems || item.price.coins;
    if ((p[cur] || 0) < amt) throw new Error(cur === 'gems' ? 'Not enough gems' : 'Not enough coins');
    p[cur] -= amt;
    const key = catalog.KINDS[kind].key;
    p.owned = { ...p.owned, [key]: [...(p.owned[key] || []), String(id)] };
    writeOfflineProfile(p);
    return { ok: true };
  },
  async claimReward({ id }) {
    const p = readOfflineProfile();
    const list = p.pending || [];
    const pick = id === 'all' ? list : list.filter((r) => r.id === Number(id));
    for (const r of pick) { p.coins += r.coins || 0; p.gems += r.gems || 0; }
    p.pending = list.filter((r) => !pick.includes(r));
    writeOfflineProfile(p);
    return { ok: true };
  },
  async equipItem({ kind, id }) {
    const p = readOfflineProfile();
    if (!catalog.owns(p, kind, id)) throw new Error('Buy this item first');
    if (kind === 'avatar') p.avatar = Number(id);
    else p.equip = { ...p.equip, [kind]: String(id) };
    writeOfflineProfile(p);
    return { ok: true };
  },
  async spinWheel() {
    const p = readOfflineProfile();
    const next = (p.lastSpin || 0) + catalog.SPIN_COOLDOWN_MS;
    if (Date.now() < next) throw new Error('Your next spin is not ready yet');
    const index = catalog.pickSpin();
    const prize = catalog.SPIN[index];
    p.lastSpin = Date.now();
    addPending(p, 'spin', 'Lucky Spin', prize.coins || 0, prize.gems || 0);
    writeOfflineProfile(p);
    return { index, prize: { coins: prize.coins || 0, gems: prize.gems || 0 }, nextAt: p.lastSpin + catalog.SPIN_COOLDOWN_MS };
  },
};

function botProfile(avatar) {
  const games = 30 + Math.floor(Math.random() * 300);
  const wins = Math.floor(games * (0.15 + Math.random() * 0.2));
  return {
    avatar,
    xp: games * 30, coins: 500 + Math.floor(Math.random() * 15000), games, wins,
    bhabhiCount: Math.floor(games * (0.1 + Math.random() * 0.15)),
  };
}

export function createOfflineApi() {
  const uid = 'me';
  let room = null;
  let state = null;
  const roomCbs = new Set();
  const handCbs = new Set();

  const emit = () => {
    const r = room ? structuredClone(room) : null;
    roomCbs.forEach((cb) => cb(r));
    handCbs.forEach((cb) => cb(state ? [...state.hands[uid]] : []));
  };
  const deadline = (u) => Date.now() + (room.players.find((p) => p.uid === u)?.autoplay ? BOT_MS : TURN_MS);

  function start() {
    state = engine.newGame(room.players.map((p) => p.uid));
    room.status = 'playing';
    room.round += 1;
    room.result = null;
    room.game = engine.publicView(state);
    room.turnDeadline = deadline(state.turn) + (room.round === 1 ? DEAL_MS : 3_000);
  }

  function apply(next) {
    state = next;
    room.game = engine.publicView(state);
    const pr = state.pendingRequest;
    if (state.over) room.turnDeadline = null;
    else if (pr) {
      const t = room.players.find((p) => p.uid === pr.to);
      room.turnDeadline = Date.now() + (t?.isBot || t?.autoplay ? BOT_MS : engine.REQUEST_MS);
    } else room.turnDeadline = deadline(state.turn) + engine.trickPause(state);
    if (state.over) {
      const rewards = {};
      const xp = {};
      state.finished.forEach((u, i) => { rewards[u] = i === 0 ? 100 : 40; xp[u] = i === 0 ? 50 : 30; });
      if (state.bhabhi) { rewards[state.bhabhi] = 0; xp[state.bhabhi] = 10; }
      room.status = 'finished';
      room.result = { finished: state.finished, bhabhi: state.bhabhi, rewards, xp };
      room.players = room.players.map((p) => ({
        ...p,
        coins: p.coins + (rewards[p.uid] || 0), xp: p.xp + (xp[p.uid] || 0), games: p.games + 1,
        wins: p.wins + (state.finished[0] === p.uid ? 1 : 0), bhabhiCount: p.bhabhiCount + (state.bhabhi === p.uid ? 1 : 0),
      }));
      const p = readOfflineProfile();
      addPending(p, 'game', state.bhabhi === uid ? 'Game reward' : 'You won!', rewards[uid] || 0, 0);
      p.xp += xp[uid] || 0; p.games += 1;
      if (state.finished[0] === uid) p.wins += 1;
      if (state.bhabhi === uid) p.bhabhiCount += 1;
      writeOfflineProfile(p);
    }
    emit();
  }

  const fail = (msg) => { throw new Error(msg); };

  return {
    mode: 'offline',
    uid,
    async createOffline({ name, avatar, bots }) {
      const n = Math.min(5, Math.max(1, bots));
      const profile = readOfflineProfile();
      room = {
        id: 'offline', code: 'OFFLINE', type: 'offline', hostUid: uid, maxPlayers: n + 1, round: 0,
        players: [{ uid, isBot: false, autoplay: false, left: false, missed: 0, ...profile, name, avatar, voice: profile.voice || 'm' }],
        status: 'waiting', game: null, result: null, turnDeadline: null, reactions: {},
      };
      const picks = catalog.AVATARS.filter((a) => a.id !== Number(avatar) && a.name !== name).sort(() => Math.random() - 0.5);
      for (let i = 0; i < n; i++) {
        const a = picks[i];
        room.players.push({ uid: 'bot' + i, name: a.name, voice: a.g, isBot: true, autoplay: true, left: false, missed: 0, ...botProfile(a.id) });
      }
      start();
      setTimeout(emit, 0);
      return { roomId: 'offline' };
    },
    async playCard({ card }) {
      if (!state || room.status !== 'playing') fail('No game in progress');
      apply(engine.playCard(state, uid, card));
      return { ok: true };
    },
    async timeoutTurn({ moveNo }) {
      if (!state || room.status !== 'playing' || state.moveNo !== moveNo) return { ok: false, reason: 'stale' };
      if (Date.now() < room.turnDeadline - 250) return { ok: false, reason: 'early' };
      if (state.pendingRequest) {
        const to = state.pendingRequest.to;
        const tp = room.players.find((x) => x.uid === to);
        apply(engine.respondRequest(state, to, !!(tp?.isBot || tp?.autoplay)));
        return { ok: true };
      }
      const t = state.turn;
      const p = room.players.find((x) => x.uid === t);
      if (!p.autoplay) { p.missed += 1; if (p.missed >= 2) p.autoplay = true; }
      apply(engine.playCard(state, t, engine.botChoose(state, t)));
      return { ok: true };
    },
    async requestCards() {
      if (!state || room.status !== 'playing') fail('No game in progress');
      apply(engine.requestCards(state, uid));
      return { ok: true };
    },
    async respondRequest({ accept }) {
      if (!state || room.status !== 'playing') fail('No game in progress');
      apply(engine.respondRequest(state, uid, accept === true));
      return { ok: true };
    },
    async resumeControl() {
      const me = room.players.find((p) => p.uid === uid);
      me.autoplay = false; me.missed = 0;
      emit();
      return { ok: true };
    },
    async rematch() { start(); emit(); return { ok: true }; },
    async leaveRoom() {
      // Safe ho chuka player beech mein nikle to inaam abhi milta hai
      if (state && !state.over && state.finished.includes(uid)) {
        const rw = engine.rewardFor(state.finished, null, uid);
        const p = readOfflineProfile();
        addPending(p, 'game', 'You won!', rw.coins, 0);
        p.xp += rw.xp; p.games += 1;
        if (state.finished[0] === uid) p.wins += 1;
        writeOfflineProfile(p);
      }
      room = null; state = null; return { ok: true };
    },
    async sendReaction({ r }) {
      if (!catalog.validReaction(r)) fail('This reaction is not allowed');
      if (r[0] === 'e' && !catalog.owns(readOfflineProfile(), 'emote', Number(r.slice(1)))) fail('This emote is locked');
      room.reactions[uid] = { r, t: Date.now() };
      emit();
      // Bots bhi kabhi kabhi jawab dete hain
      const bots = room.players.filter((p) => p.isBot);
      const bot = bots[Math.floor(Math.random() * bots.length)];
      if (bot && Math.random() < 0.7) {
        const pick = Math.random() < 0.6 ? 'e' + Math.floor(Math.random() * 4) : 'c' + [1, 4, 6, 2][Math.floor(Math.random() * 4)];
        setTimeout(() => { if (room) { room.reactions[bot.uid] = { r: pick, t: Date.now() }; emit(); } }, 1100);
      }
      return { ok: true };
    },
    watchRoom(_id, cb) { roomCbs.add(cb); if (room) cb(structuredClone(room)); return () => roomCbs.delete(cb); },
    watchHand(_id, cb) { handCbs.add(cb); if (state) cb([...state.hands[uid]]); return () => handCbs.delete(cb); },
    watchProfile: offlineAccount.watchProfile,
  };
}
