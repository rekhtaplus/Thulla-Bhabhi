// Room ki saari game logic. Cloudflare se alag rakhi hai taake Node mein test ho sake.
// R = { room, state }. Har function R ko badalta hai aur profile updates (effects) wapas deta hai.
import * as engine from '../../shared/engine.js';
import * as catalog from '../../shared/catalog.js';

export const TURN_MS = 20_000; // insaan player ki baari ka time
export const BOT_MS = 1_200; // bot ya autoplay ki chaal
export const DEAL_MS = 6_500; // pehle game mein intro + baant
export const MAX_MISSES = 2; // itni baari time khatam ho to bot sambhal leta hai
export const QUICK_MAX = 4;
export const PARTY_MAX = 2; // Classic: apne sath aik dost
export const PRIVATE_MAX = 6;
export const FILL_AFTER_MS = 8_000; // public table itni der mein na bhare to bots aate hain
export const FILL_STEP_MS = 2_500;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, msg) => { throw new HttpError(status, msg); };

export function cleanName(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (n.length < 2) fail(400, 'Name must be at least 2 characters');
  return n;
}
export const cleanAvatar = (a) => {
  const n = Number(a);
  return Number.isInteger(n) && n >= 0 && n < catalog.AVATARS.length ? n : 0;
};

export function newPlayer(uid, name, isBot = false, prof = {}) {
  return {
    uid, name, isBot, autoplay: isBot, left: false, missed: 0,
    avatar: cleanAvatar(prof.avatar),
    cc: catalog.cleanCountry(prof.cc),
    voice: prof.voice === 'f' ? 'f' : 'm',
    xp: prof.xp || 0,
    coins: prof.coins ?? catalog.START.coins,
    games: prof.games || 0,
    wins: prof.wins || 0,
    bhabhiCount: prof.bhabhiCount || 0,
    emotes: isBot ? [] : (prof.owned?.[catalog.KINDS.emote.key] || []).map(String),
    chatBan: isBot ? 0 : prof.chatBanUntil || 0,
  };
}

function botProfile(avatar) {
  const games = 20 + Math.floor(Math.random() * 400);
  const wins = Math.floor(games * (0.15 + Math.random() * 0.2));
  return {
    avatar, xp: games * 30, coins: 500 + Math.floor(Math.random() * 20000), games, wins,
    bhabhiCount: Math.floor(games * (0.1 + Math.random() * 0.15)),
  };
}

export function newRoom({ id, code, type, maxPlayers, host, tableId = null, now = Date.now() }) {
  const table = type === 'public' ? catalog.findTable(tableId) || catalog.BET_TABLES[0] : null;
  return {
    room: {
      id, code, type, hostUid: host.uid, maxPlayers, players: [host], status: 'waiting', round: 0,
      game: null, result: null, turnDeadline: null, reactions: {}, openSeats: maxPlayers - 1,
      createdAt: now, updatedAt: now, fillAt: null, searching: false, movedTo: null,
      tableId: table?.id || null, fee: table?.fee || 0,
    },
    state: null,
  };
}

const openSeats = (room) => room.maxPlayers - room.players.length;
const touch = (R) => { R.room.updatedAt = Date.now(); R.room.openSeats = R.room.status === 'waiting' ? openSeats(R.room) : 0; };
const findP = (R, uid) => R.room.players.find((p) => p.uid === uid);
const needPlayer = (R, uid) => findP(R, uid) || fail(403, 'You are not at this table');
const needHost = (R, uid, msg) => { if (R.room.hostUid !== uid) fail(403, msg); };
const needPlaying = (R) => { if (R.room.status !== 'playing' || !R.state) fail(409, 'No game in progress'); };

function deadlineFor(players, uid) {
  const p = players.find((x) => x.uid === uid);
  return Date.now() + (p?.autoplay ? BOT_MS : TURN_MS);
}
function nextDeadline(players, after) {
  if (after.over) return null;
  const pr = after.pendingRequest;
  if (pr) {
    const t = players.find((x) => x.uid === pr.to);
    return Date.now() + (t?.isBot || t?.autoplay ? BOT_MS : engine.REQUEST_MS);
  }
  return deadlineFor(players, after.turn) + engine.trickPause(after);
}

function startGame(R) {
  const room = R.room;
  const state = engine.newGame(room.players.map((p) => p.uid));
  R.state = state;
  room.round = (room.round || 0) + 1;
  room.status = 'playing';
  room.fillAt = null;
  room.players = room.players.map((p) => ({ ...p, missed: 0 }));
  room.game = engine.publicView(state);
  room.turnDeadline = deadlineFor(room.players, state.turn) + (room.round === 1 ? DEAL_MS : 3_000);
  room.result = null;
  touch(R);
}

// Chaal ke baad state save karo, game khatam ho to inaam
function applyMove(R, after, players = R.room.players) {
  const room = R.room;
  R.state = after;
  room.players = players;
  room.game = engine.publicView(after);
  room.turnDeadline = nextDeadline(players, after);
  touch(R);
  if (!after.over) return [];

  const rewards = {};
  const xp = {};
  const trophies = {};
  const classic = room.type === 'public';
  const share = classic && after.bhabhi ? catalog.betShare(room.fee, players.length) : 0;
  after.finished.forEach((uid, i) => {
    rewards[uid] = classic ? share + catalog.WIN_BONUS : i === 0 ? 100 : 40;
    xp[uid] = i === 0 ? 50 : 30;
    if (classic) trophies[uid] = catalog.TROPHY_WIN;
  });
  if (after.bhabhi) {
    rewards[after.bhabhi] = classic ? -room.fee : 0;
    xp[after.bhabhi] = 10;
    if (classic) trophies[after.bhabhi] = -catalog.TROPHY_LOSS;
  }
  room.status = 'finished';
  room.result = { finished: after.finished, bhabhi: after.bhabhi, rewards, xp, ...(classic ? { trophies, fee: room.fee } : {}) };
  const effects = [];
  room.players = players.map((p) => {
    const inc = {
      coins: rewards[p.uid] || 0, xp: xp[p.uid] || 0, games: 1,
      wins: after.finished[0] === p.uid ? 1 : 0, bhabhiCount: p.uid === after.bhabhi ? 1 : 0,
      ...(classic ? { trophies: trophies[p.uid] || 0, table: room.tableId, tableWin: p.uid !== after.bhabhi && after.finished.includes(p.uid) ? 1 : 0 } : {}),
    };
    if (!p.isBot && !p.claimed) effects.push({ uid: p.uid, inc });
    return {
      ...p, coins: Math.max(0, (p.coins || 0) + inc.coins), xp: (p.xp || 0) + inc.xp, games: (p.games || 0) + 1,
      wins: (p.wins || 0) + inc.wins, bhabhiCount: (p.bhabhiCount || 0) + inc.bhabhiCount,
    };
  });
  return effects;
}

function wrap(fn) {
  try { return fn(); } catch (e) {
    if (e instanceof engine.GameError) throw new HttpError(409, e.message);
    throw e;
  }
}

// ---------- actions ----------

export function join(R, uid, name, prof) {
  const room = R.room;
  const me = findP(R, uid);
  if (me) {
    // Wapas aa gaya: bot se control wapas
    Object.assign(me, { left: false, autoplay: false, missed: 0, name, avatar: cleanAvatar(prof.avatar), voice: prof.voice === 'f' ? 'f' : 'm' });
    touch(R);
    return true;
  }
  if (room.status !== 'waiting' || room.movedTo) fail(409, 'This game has already started');
  if (openSeats(room) <= 0) fail(409, 'This table is full');
  if (room.type === 'public' && !room.searching && room.players.length >= PARTY_MAX) fail(409, 'Your friend already has a partner');
  if (room.fee && (prof.coins || 0) < room.fee) fail(409, `You need ${room.fee.toLocaleString('en-US')} coins for this table`);
  room.players.push(newPlayer(uid, name, false, prof));
  if (room.type === 'public' && room.searching && room.players.length >= room.maxPlayers) startGame(R);
  touch(R);
  return true;
}

function pushBot(R) {
  const room = R.room;
  const usedNames = new Set(room.players.map((p) => p.name));
  const usedAv = new Set(room.players.map((p) => p.avatar));
  const free = catalog.AVATARS.filter((a) => !usedAv.has(a.id) && !usedNames.has(a.name));
  const pick = free[Math.floor(Math.random() * free.length)] || catalog.AVATARS[0];
  const botUid = 'bot_' + Math.random().toString(36).slice(2, 10);
  room.players.push(newPlayer(botUid, pick.name, true, { ...botProfile(pick.id), voice: pick.g }));
}

export function addBot(R, uid) {
  needHost(R, uid, 'Only the host can add bots');
  if (R.room.status !== 'waiting') fail(409, 'A game is in progress');
  if (openSeats(R.room) <= 0) fail(409, 'This table is full');
  pushBot(R);
  touch(R);
}

export function removeBot(R, uid, botUid) {
  needHost(R, uid, 'Only the host can do this');
  if (R.room.status !== 'waiting') fail(409, 'A game is in progress');
  R.room.players = R.room.players.filter((p) => !(p.isBot && p.uid === botUid));
  touch(R);
}

export function start(R, uid) {
  needHost(R, uid, 'Only the host can start the game');
  if (R.room.status !== 'waiting') fail(409, 'The game is already running');
  if (R.room.players.length < 2) fail(409, 'At least 2 players are needed');
  startGame(R);
}

// Public table: koi na aaye to aik aik kar ke bots, bhar jaye to game shuru
export function fillTick(R, now = Date.now()) {
  const room = R.room;
  if (room.type !== 'public' || room.status !== 'waiting' || !room.searching || !room.fillAt || now < room.fillAt - 50) return false;
  if (!room.players.some((p) => !p.isBot && !p.left)) return false;
  pushBot(R);
  if (room.players.length >= room.maxPlayers) startGame(R);
  else room.fillAt = now + FILL_STEP_MS;
  touch(R);
  return true;
}

// Classic: host ne Start dabaya. Players jo is table pe hain (party) unhein bhejo
export function partyFor(R, uid) {
  const room = R.room;
  needHost(R, uid, 'Only the host can start');
  if (room.type !== 'public' || room.status !== 'waiting' || room.movedTo) fail(409, 'The game has already started');
  if (room.searching) return null;
  return room.players.filter((p) => !p.isBot);
}

// Koi aur table nahi mili: yahi table online players ke liye khul jati hai
export function startSearch(R, uid, now = Date.now()) {
  const room = R.room;
  if (partyFor(R, uid) === null) return;
  room.searching = true;
  room.fillAt = now + FILL_AFTER_MS;
  touch(R);
}

// Doosri table ki party (1-2 log) is table pe aa jaye
export function joinMany(R, players) {
  const room = R.room;
  if (room.type !== 'public' || room.status !== 'waiting' || !room.searching || room.movedTo) fail(409, 'Table not available');
  if (openSeats(room) < players.length) fail(409, 'This table is full');
  for (const p of players) if (!findP(R, p.uid)) room.players.push({ ...p, missed: 0, left: false });
  if (room.players.length >= room.maxPlayers) startGame(R);
  touch(R);
}

// Party doosri table pe chali gayi: apps khud wahan chali jayengi
export function moveTo(R, roomId) {
  R.room.movedTo = roomId;
  R.room.status = 'closed';
  touch(R);
}

export function play(R, uid, card) {
  needPlaying(R);
  const after = wrap(() => engine.playCard(R.state, uid, String(card || '')));
  const players = R.room.players.map((p) => (p.uid === uid ? { ...p, missed: 0, autoplay: p.isBot, left: false } : p));
  return applyMove(R, after, players);
}

export function requestCards(R, uid) {
  needPlaying(R);
  return applyMove(R, wrap(() => engine.requestCards(R.state, uid)));
}

export function respondRequest(R, uid, accept) {
  needPlaying(R);
  return applyMove(R, wrap(() => engine.respondRequest(R.state, uid, accept === true)));
}

// Baari ka time khatam: server khud bot chaal chalta hai. null = abhi kuch nahi karna
export function timeoutTurn(R, now = Date.now()) {
  const room = R.room;
  if (room.status !== 'playing' || !R.state || !room.turnDeadline) return null;
  if (now < room.turnDeadline - 250) return null;
  const before = R.state;
  if (before.pendingRequest) {
    const to = before.pendingRequest.to;
    const t = findP(R, to);
    return applyMove(R, engine.respondRequest(before, to, !!(t?.isBot || t?.autoplay)));
  }
  const turnUid = before.turn;
  const after = engine.playCard(before, turnUid, engine.botChoose(before, turnUid));
  const players = room.players.map((p) => {
    if (p.uid !== turnUid || p.autoplay) return p;
    const missed = (p.missed || 0) + 1;
    return { ...p, missed, autoplay: missed >= MAX_MISSES };
  });
  return applyMove(R, after, players);
}

export function resume(R, uid) {
  R.room.players = R.room.players.map((p) => (p.uid === uid && !p.isBot ? { ...p, autoplay: false, missed: 0, left: false } : p));
  touch(R);
}

// Room chhoro. Safe ho chuka player (claim & exit) ko inaam abhi milta hai.
export function leave(R, uid) {
  const room = R.room;
  const me = findP(R, uid);
  if (!me) return [];
  const effects = [];
  if (room.status === 'playing') {
    const done = room.game?.finished?.includes(uid);
    if (done && !me.claimed) {
      const rw = engine.rewardFor(room.game.finished, null, uid);
      const classic = room.type === 'public';
      effects.push({ uid, inc: {
        coins: classic ? catalog.betShare(room.fee, room.players.length) + catalog.WIN_BONUS : rw.coins, xp: rw.xp, games: 1,
        wins: room.game.finished[0] === uid ? 1 : 0, bhabhiCount: 0,
        ...(classic ? { trophies: catalog.TROPHY_WIN, table: room.tableId, tableWin: 1 } : {}),
      } });
    }
    // Beech mein chhora: bot us ki jagah khelega
    room.players = room.players.map((p) => (p.uid === uid ? { ...p, left: true, autoplay: true, claimed: p.claimed || !!done } : p));
    if (R.state && R.state.turn === uid && !R.state.pendingRequest) room.turnDeadline = Math.min(room.turnDeadline || Infinity, Date.now() + BOT_MS);
  } else {
    room.players = room.players.filter((p) => p.uid !== uid);
  }
  const humans = room.players.filter((p) => !p.isBot && !p.left);
  if (!humans.length) room.status = 'closed';
  else if (room.hostUid === uid) room.hostUid = humans[0].uid;
  touch(R);
  return effects;
}

export function rematch(R, uid) {
  needHost(R, uid, 'Only the host can start a rematch');
  if (R.room.type === 'public') fail(409, 'Start a new Classic game');
  if (R.room.status !== 'finished') fail(409, 'The game is not over yet');
  R.room.players = R.room.players.filter((p) => !p.left);
  if (R.room.players.length < 2) {
    Object.assign(R.room, { status: 'waiting', game: null, result: null, turnDeadline: null });
    R.state = null;
    touch(R);
    return;
  }
  startGame(R);
}

export function reaction(R, uid, r) {
  r = String(r || '');
  const me = needPlayer(R, uid);
  if (!catalog.validReaction(r)) fail(400, 'This reaction is not allowed');
  if (r.startsWith('t:') && (me.chatBan || 0) > Date.now()) fail(403, 'Your chat is paused because other players reported it. You can still use quick chat and emotes.');
  if (r[0] === 'e' && !catalog.owns({ owned: { emotes: me.emotes || [] } }, 'emote', Number(r.slice(1)))) fail(403, 'This emote is locked');
  const last = R.room.reactions[uid]?.t || 0;
  if (Date.now() - last < 1200) fail(429, 'Slow down a little');
  R.room.reactions[uid] = { r, t: Date.now() };
  R.room.updatedAt = Date.now();
}

// Client ko jane wala room (players ki emote list nahi)
export function publicRoom(room) {
  const { fillAt, ...rest } = room;
  return { ...rest, players: room.players.map(({ emotes, chatBan, ...p }) => p) };
}
