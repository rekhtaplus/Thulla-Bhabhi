// Thulla King game server: Cloudflare Worker + Durable Objects.
// - RoomDO: har table ka apna object. Game ki asli state, WebSocket se live updates, alarm se bot/timer.
// - UserDO: har player ka profile (coins, gems, store, spin).
// - LobbyDO: aik hi object. Quick match ki khali tables, private codes, login ki secret key.
// Saari game logic server pe hai, app sirf "ye card khelna hai" bhejti hai.
import { DurableObject } from 'cloudflare:workers';
import * as L from './logic.js';
import * as P from './profile.js';
import * as catalog from '../../shared/catalog.js';

const ROOM_IDLE_MS = 2 * 60 * 60 * 1000; // itni der koi harkat na ho to table saaf
const CLOSED_KEEP_MS = 60 * 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const errOut = (e) => {
  if (e instanceof L.HttpError) return json({ error: e.message }, e.status);
  console.error(e);
  return json({ error: 'Server error, please try again' }, 500);
};
// RPC ke paar HttpError ka status kho jata hai, is liye objects mein wapas bhejte hain
const safe = (fn) => {
  try {
    const r = fn();
    return r instanceof Promise ? r.catch(toErr) : r;
  } catch (e) { return toErr(e); }
};
const toErr = (e) => {
  if (e instanceof L.HttpError) return { error: e.message, status: e.status };
  console.error(e);
  return { error: 'Server error, please try again', status: 500 };
};
const unwrap = (r) => { if (r && r.error) throw new L.HttpError(r.status || 500, r.error); return r; };

// ---------- login (bina password ke, Firebase anonymous jaisa) ----------
let SECRET = null;
async function secretKey(env) {
  if (!SECRET) {
    const raw = env.AUTH_SECRET || (await lobby(env).getSecret());
    SECRET = await crypto.subtle.importKey('raw', new TextEncoder().encode(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }
  return SECRET;
}
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sign(env, uid) {
  return b64u(await crypto.subtle.sign('HMAC', await secretKey(env), new TextEncoder().encode(uid)));
}
async function makeToken(env, uid) { return `${uid}.${await sign(env, uid)}`; }
async function verify(env, token) {
  const [uid, sig] = String(token || '').split('.');
  if (!uid || !sig || !/^u_[a-z0-9]{12,32}$/.test(uid)) return null;
  const good = await sign(env, uid);
  if (good.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < good.length; i++) diff |= good.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? uid : null;
}
function randomId(n = 16) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => (x % 36).toString(36)).join('');
}

const lobby = (env) => env.LOBBY.get(env.LOBBY.idFromName('main'));
const user = (env, uid) => env.USER.get(env.USER.idFromName(uid));
function room(env, roomId) {
  let id;
  try { id = env.ROOM.idFromString(String(roomId || '')); } catch { throw new L.HttpError(404, 'Table not found'); }
  return env.ROOM.get(id);
}

// ---------- API ----------
const ROOM_ACTIONS = new Set(['addBot', 'removeBot', 'startGame', 'playCard', 'timeoutTurn', 'resumeControl', 'requestCards', 'respondRequest', 'leaveRoom', 'rematch', 'sendReaction', 'startSearch']);

async function joinInfo(env, uid, d) {
  const name = L.cleanName(d.name);
  const prof = unwrap(await user(env, uid).ensure(name, d.avatar, d.voice, d.cc));
  return { name, prof };
}

async function createRoom(env, uid, type, maxPlayers, name, prof, tableId = null) {
  const id = env.ROOM.newUniqueId().toString();
  const code = await lobby(env).newCode(id);
  unwrap(await room(env, id).init({ id, code, type, maxPlayers, tableId, host: L.newPlayer(uid, name, false, prof) }));
  return { roomId: id, code };
}

async function api(env, fn, uid, d) {
  if (ROOM_ACTIONS.has(fn)) return unwrap(await room(env, d.roomId).act(fn, uid, d));
  switch (fn) {
    case 'saveProfile': {
      const name = L.cleanName(d.name);
      unwrap(await user(env, uid).ensure(name, d.avatar, d.voice, d.cc, d.terms));
      return { ok: true };
    }
    case 'reportPlayer': {
      const target = String(d.uid || '');
      const reason = String(d.reason || '');
      if (!P.REPORT_REASONS.includes(reason)) throw new L.HttpError(400, 'Choose a reason');
      if (!/^u_[a-z0-9]{12,32}$/.test(target) || target === uid) throw new L.HttpError(400, 'This player cannot be reported');
      const res = unwrap(await user(env, target).report(uid, reason));
      // Moderation ke liye record (room, waqt, aakhri chat)
      await lobby(env).logReport({ from: uid, to: target, reason, roomId: String(d.roomId || ''), text: String(d.text || '').slice(0, 60), action: res.action || null, t: Date.now() });
      return { ok: true };
    }
    case 'deleteAccount': {
      // Google Play aur App Store: account aur saara data delete
      if (d.roomId) { try { await room(env, d.roomId).act('leaveRoom', uid, {}); } catch {} }
      unwrap(await user(env, uid).wipe());
      return { ok: true };
    }
    case 'buyItem': case 'equipItem': case 'spinWheel': case 'claimReward':
      return unwrap(await user(env, uid).op(fn, d));
    case 'quickMatch': {
      const { name, prof } = await joinInfo(env, uid, d);
      for (const c of await lobby(env).candidates('lahore')) {
        const r = await room(env, c.roomId).join(uid, name, prof);
        if (r && r.ok) return { roomId: c.roomId, code: r.code };
      }
      return createRoom(env, uid, 'public', L.QUICK_MAX, name, prof, 'lahore');
    }
    case 'classicParty': {
      // Classic: pehle apni table (dost ko bula sakte hain), Start pe online players
      const table = catalog.findTable(String(d.tableId || 'lahore'));
      if (!table) throw new L.HttpError(400, 'Choose a table');
      const { name, prof } = await joinInfo(env, uid, d);
      if (!catalog.tableUnlocked(prof, table.id)) throw new L.HttpError(403, `${table.name} is locked`);
      if ((prof.coins || 0) < table.fee) throw new L.HttpError(409, `You need ${table.fee.toLocaleString('en-US')} coins for ${table.name}`);
      return createRoom(env, uid, 'public', L.QUICK_MAX, name, prof, table.id);
    }
    case 'searchMatch': {
      const own = room(env, d.roomId);
      const { players: party, tableId } = unwrap(await own.party(uid));
      if (party) {
        for (const c of await lobby(env).candidates(tableId)) {
          if (c.roomId === d.roomId || c.openSeats < party.length) continue;
          const r = await room(env, c.roomId).joinMany(party);
          if (r && r.ok) {
            await own.act('moveTo', uid, { to: c.roomId });
            return { roomId: c.roomId };
          }
        }
        unwrap(await own.act('startSearch', uid, {}));
      }
      return { roomId: d.roomId };
    }
    case 'createPrivateRoom': {
      const max = Number(d.maxPlayers) || L.PRIVATE_MAX;
      if (max < 2 || max > L.PRIVATE_MAX) throw new L.HttpError(400, 'Choose 2 to 6 players');
      const { name, prof } = await joinInfo(env, uid, d);
      if (max > catalog.FREE_MAX_PLAYERS && !catalog.owns(prof, 'room', 'premium')) throw new L.HttpError(403, 'Unlock Premium Room to play with 5 or 6 players');
      return createRoom(env, uid, 'private', max, name, prof);
    }
    case 'joinRoom': {
      const code = String(d.code || '').trim().toUpperCase();
      if (code.length !== 6) throw new L.HttpError(400, 'Table code must be 6 characters');
      const { name, prof } = await joinInfo(env, uid, d);
      const roomId = await lobby(env).findCode(code);
      if (!roomId) throw new L.HttpError(404, 'No table found with this code');
      unwrap(await room(env, roomId).join(uid, name, prof));
      return { roomId, code };
    }
    default:
      throw new L.HttpError(404, 'Unknown action');
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      if (path === '/api/health') return json({ ok: true, t: Date.now() });
      // Moderation: reports dekhna (ADMIN_KEY Cloudflare secret se)
      if (path === '/api/admin/reports') {
        if (!env.ADMIN_KEY || url.searchParams.get('key') !== env.ADMIN_KEY) return json({ error: 'Not allowed' }, 403);
        return json({ reports: (await lobby(env).reports()).reverse() });
      }
      if (path === '/api/register' && request.method === 'POST') {
        const uid = 'u_' + randomId(16);
        return json({ uid, token: await makeToken(env, uid) });
      }
      if (path.startsWith('/api/') && request.method === 'POST') {
        const uid = await verify(env, (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
        if (!uid) return json({ error: 'Please sign in again' }, 401);
        let d = {};
        try { d = await request.json(); } catch {}
        return json(await api(env, path.slice(5), uid, d || {}));
      }
      if (path.startsWith('/ws/')) {
        if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'WebSocket expected' }, 426);
        const uid = await verify(env, url.searchParams.get('token'));
        if (!uid) return json({ error: 'Please sign in again' }, 401);
        const fwd = new Request(`https://do/ws?uid=${uid}`, request);
        if (path === '/ws/user') return user(env, uid).fetch(fwd);
        if (path.startsWith('/ws/room/')) return room(env, path.slice(9)).fetch(fwd);
      }
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return errOut(e);
    }
  },
};

// ---------- WebSocket helpers ----------
function acceptSocket(ctx, request) {
  const uid = new URL(request.url).searchParams.get('uid');
  const pair = new WebSocketPair();
  ctx.acceptWebSocket(pair[1], [uid]);
  return { uid, client: pair[0], server: pair[1] };
}
const send = (ws, msg) => { try { ws.send(msg); } catch {} };

// ---------- Lobby ----------
export class LobbyDO extends DurableObject {
  async getSecret() {
    let s = await this.ctx.storage.get('secret');
    if (!s) {
      s = randomId(32) + randomId(32);
      await this.ctx.storage.put('secret', s);
    }
    return s;
  }
  async newCode(roomId) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // O/0, I/1 nahi
    for (let i = 0; i < 20; i++) {
      let c = '';
      const b = crypto.getRandomValues(new Uint8Array(6));
      for (const x of b) c += chars[x % chars.length];
      if (!(await this.ctx.storage.get('code:' + c))) {
        await this.ctx.storage.put('code:' + c, roomId);
        return c;
      }
    }
    throw new Error('no free code');
  }
  async logReport(r) {
    const list = (await this.ctx.storage.get('reports')) || [];
    list.push(r);
    await this.ctx.storage.put('reports', list.slice(-500));
  }
  async reports() { return (await this.ctx.storage.get('reports')) || []; }
  async findCode(code) { return (await this.ctx.storage.get('code:' + code)) || null; }
  async dropCode(code) { await this.ctx.storage.delete('code:' + code); }
  async setPublic(roomId, openSeats, createdAt, tableId = null) {
    const pub = (await this.ctx.storage.get('pub')) || {};
    if (openSeats > 0) pub[roomId] = { roomId, openSeats, createdAt, tableId };
    else delete pub[roomId];
    await this.ctx.storage.put('pub', pub);
  }
  // Sab se bhari hui (jaldi shuru hone wali) table pehle
  async candidates(tableId = null) {
    const pub = (await this.ctx.storage.get('pub')) || {};
    const old = Date.now() - 15 * 60 * 1000;
    let dirty = false;
    for (const [k, v] of Object.entries(pub)) if (v.createdAt < old) { delete pub[k]; dirty = true; }
    if (dirty) await this.ctx.storage.put('pub', pub);
    return Object.values(pub).filter((v) => !tableId || v.tableId === tableId).sort((a, b) => a.openSeats - b.openSeats || a.createdAt - b.createdAt).slice(0, 5);
  }
}

// ---------- Player profile ----------
export class UserDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.p = (await ctx.storage.get('p')) || null; });
  }
  async save() {
    await this.ctx.storage.put('p', this.p);
    const msg = JSON.stringify({ t: 'profile', p: this.view() });
    for (const ws of this.ctx.getWebSockets()) send(ws, msg);
  }
  // Player ko apna profile bhejo, lekin kis ne report kiya woh nahi
  view() {
    if (!this.p) return null;
    const { reports, ...rest } = this.p;
    return rest;
  }
  async ensure(name, avatar, voice, cc, terms) {
    return safe(async () => {
      if (!this.p) this.p = P.freshProfile(name);
      const before = JSON.stringify(this.p);
      // Naam report hone ke baad reset hua ho to purana naam wapas nahi lagta jab tak player khud na badle
      P.update(this.p, { name, avatar, voice, cc });
      if (terms && !this.p.termsAt) this.p.termsAt = Date.now();
      if (JSON.stringify(this.p) !== before || !(await this.ctx.storage.get('p'))) await this.save();
      return this.p;
    });
  }
  async op(fn, d) {
    return safe(async () => {
      if (!this.p) throw new L.HttpError(409, 'Please create your profile first');
      let res;
      if (fn === 'buyItem') res = P.buy(this.p, String(d.kind || ''), d.id);
      else if (fn === 'equipItem') res = P.equip(this.p, String(d.kind || ''), d.id);
      else if (fn === 'spinWheel') res = P.spin(this.p);
      else if (fn === 'claimReward') res = P.claim(this.p, d.id);
      if (!res?.already) await this.save();
      return res;
    });
  }
  async report(fromUid, reason) {
    return safe(async () => {
      if (!this.p) throw new L.HttpError(404, 'Player not found');
      const res = P.addReport(this.p, fromUid, reason);
      await this.save();
      return res;
    });
  }
  async wipe() {
    return safe(async () => {
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(JSON.stringify({ t: 'profile', p: null, deleted: true })); ws.close(1000, 'deleted'); } catch {} }
      this.p = null;
      await this.ctx.storage.deleteAll();
      return { ok: true };
    });
  }
  async addStats(inc) {
    if (!this.p) return false; // account delete ho chuka
    P.addStats(this.p, inc);
    await this.save();
    return true;
  }
  async fetch(request) {
    const { client, server } = acceptSocket(this.ctx, request);
    send(server, JSON.stringify({ t: 'profile', p: this.view() }));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage() {}
  async webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch {} }
}

// ---------- Table ----------
export class RoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.R = (await ctx.storage.get('R')) || null;
      this.lob = (await ctx.storage.get('lob')) || null; // lobby ko aakhri baar kya bataya
    });
  }

  async init({ id, code, type, maxPlayers, host, tableId }) {
    return safe(async () => {
      if (this.R) throw new L.HttpError(409, 'Table already exists');
      this.R = L.newRoom({ id, code, type, maxPlayers, host, tableId });
      await this.commit([]);
      return { ok: true };
    });
  }

  async join(uid, name, prof) {
    return safe(async () => {
      if (!this.R || this.R.room.status === 'closed') throw new L.HttpError(404, 'Table not found');
      L.join(this.R, uid, name, prof);
      await this.commit([]);
      return { ok: true, code: this.R.room.code };
    });
  }

  async party(uid) {
    return safe(() => {
      if (!this.R) throw new L.HttpError(404, 'Table not found');
      return { players: L.partyFor(this.R, uid), tableId: this.R.room.tableId };
    });
  }

  async joinMany(players) {
    return safe(async () => {
      if (!this.R || this.R.room.status === 'closed') throw new L.HttpError(404, 'Table not found');
      L.joinMany(this.R, players);
      await this.commit([]);
      return { ok: true };
    });
  }

  async act(fn, uid, d) {
    return safe(async () => {
      if (!this.R) throw new L.HttpError(404, 'Table not found');
      const R = this.R;
      let effects = [];
      let out = { ok: true };
      switch (fn) {
        case 'addBot': L.addBot(R, uid); break;
        case 'removeBot': L.removeBot(R, uid, String(d.botUid || '')); break;
        case 'startGame': L.start(R, uid); break;
        case 'playCard': effects = L.play(R, uid, d.card); break;
        case 'requestCards': effects = L.requestCards(R, uid); break;
        case 'respondRequest': effects = L.respondRequest(R, uid, d.accept === true); break;
        case 'resumeControl': if (!R.room.players.some((p) => p.uid === uid)) return { ok: true }; L.resume(R, uid); break;
        case 'leaveRoom': effects = L.leave(R, uid); break;
        case 'rematch': L.rematch(R, uid); break;
        case 'sendReaction': L.reaction(R, uid, d.r); break;
        case 'startSearch': L.startSearch(R, uid); break;
        case 'moveTo': L.partyFor(R, uid); L.moveTo(R, String(d.to || '')); break;
        case 'timeoutTurn': {
          // Asal mein alarm ye kaam karta hai, ye sirf backup hai
          if (R.room.game?.moveNo !== Number(d.moveNo)) return { ok: false, reason: 'stale' };
          const e = L.timeoutTurn(R);
          if (!e) return { ok: false, reason: 'early' };
          effects = e;
          break;
        }
        default: throw new L.HttpError(404, 'Unknown action');
      }
      await this.commit(effects);
      return out;
    });
  }

  // Save, sab ko bhejo, inaam do, lobby ko batao, agla alarm
  async commit(effects) {
    const R = this.R;
    await this.ctx.storage.put('R', R);
    this.broadcast();
    for (const e of effects) {
      try { await user(this.env, e.uid).addStats(e.inc); } catch (err) { console.error('addStats', err); }
    }
    if (R.room.type === 'public') {
      const open = R.room.status === 'waiting' && R.room.searching ? R.room.openSeats : 0;
      if (!this.lob || this.lob.open !== open) {
        await lobby(this.env).setPublic(R.room.id, open, R.room.createdAt, R.room.tableId);
        this.lob = { open };
        await this.ctx.storage.put('lob', this.lob);
      }
    }
    await this.schedule();
  }

  broadcast() {
    const room = this.R ? L.publicRoom(this.R.room) : null;
    const roomMsg = JSON.stringify({ t: 'room', room });
    for (const ws of this.ctx.getWebSockets()) {
      send(ws, roomMsg);
      const [uid] = this.ctx.getTags(ws);
      send(ws, JSON.stringify({ t: 'hand', cards: this.R?.state?.hands?.[uid] || [] }));
    }
  }

  async schedule() {
    const r = this.R?.room;
    if (!r) return;
    const times = [];
    if (r.status === 'closed') times.push(r.updatedAt + CLOSED_KEEP_MS);
    else times.push(r.updatedAt + ROOM_IDLE_MS);
    if (r.status === 'waiting' && r.fillAt) times.push(r.fillAt);
    if (r.status === 'playing' && r.turnDeadline) times.push(r.turnDeadline);
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 50, Math.min(...times)));
  }

  async alarm() {
    const R = this.R;
    if (!R) return;
    const r = R.room;
    const now = Date.now();
    if (r.status === 'closed' ? now >= r.updatedAt + CLOSED_KEEP_MS - 100 : now >= r.updatedAt + ROOM_IDLE_MS - 100) {
      // Table khatam: sab saaf
      try { await lobby(this.env).dropCode(r.code); } catch {}
      if (r.type === 'public') { try { await lobby(this.env).setPublic(r.id, 0, r.createdAt); } catch {} }
      for (const ws of this.ctx.getWebSockets()) { send(ws, JSON.stringify({ t: 'room', room: null })); try { ws.close(1000, 'closed'); } catch {} }
      this.R = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    if (L.fillTick(R, now)) { await this.commit([]); return; }
    const effects = L.timeoutTurn(R, now);
    if (effects) { await this.commit(effects); return; }
    await this.schedule();
  }

  async fetch(request) {
    const { uid, client, server } = acceptSocket(this.ctx, request);
    const room = this.R ? L.publicRoom(this.R.room) : null;
    send(server, JSON.stringify({ t: 'room', room }));
    send(server, JSON.stringify({ t: 'hand', cards: this.R?.state?.hands?.[uid] || [] }));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage() {}
  async webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch {} }
}
