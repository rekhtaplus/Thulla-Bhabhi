// Online mode: Thulla King server (Cloudflare). Actions HTTP se, live updates WebSocket se.
import { SERVER_URL } from './server-config.js';

export const isConfigured = () => /^https?:\/\//.test(SERVER_URL);
const base = () => SERVER_URL.replace(/\/+$/, '');
const AUTH_KEY = 'tk_auth_v1';

async function post(path, body, token) {
  let res;
  try {
    res = await fetch(base() + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body || {}),
    });
  } catch {
    throw new Error('No internet connection');
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data.error || 'Server error, please try again');
  return data;
}

// Phone pe aik dafa account banta hai, phir wahi chalta hai (Firebase anonymous jaisa)
async function signIn() {
  try {
    const a = JSON.parse(localStorage.getItem(AUTH_KEY));
    if (a?.uid && a?.token) return a;
  } catch {}
  const a = await post('/api/register');
  try { localStorage.setItem(AUTH_KEY, JSON.stringify(a)); } catch {}
  return a;
}

// WebSocket jo toot jaye to khud dobara judta hai
function liveSocket(path, token, onMsg) {
  let ws = null;
  let closed = false;
  let wait = 800;
  let ping = null;
  let retry = null;
  const url = base().replace(/^http/, 'ws') + path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token);
  const open = () => {
    if (closed) return;
    ws = new WebSocket(url);
    ws.onopen = () => {
      wait = 800;
      clearInterval(ping);
      ping = setInterval(() => { try { ws.send('ping'); } catch {} }, 25_000);
    };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      onMsg(m);
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (closed) return;
      retry = setTimeout(open, wait);
      wait = Math.min(wait * 1.7, 6000);
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  };
  // App wapas saamne aaye to foran dobara jodo
  const onVis = () => { if (!document.hidden && ws && ws.readyState > 1) { clearTimeout(retry); wait = 800; open(); } };
  document.addEventListener('visibilitychange', onVis);
  open();
  return () => {
    closed = true;
    clearTimeout(retry);
    clearInterval(ping);
    document.removeEventListener('visibilitychange', onVis);
    try { ws?.close(1000); } catch {}
  };
}

export async function createOnlineApi() {
  const { uid, token } = await signIn();
  const call = (name) => (data) => post('/api/' + name, data, token);

  // Aik table ke liye aik socket: room aur apne patte dono isi se
  const rooms = new Map();
  function roomSub(roomId, kind, cb) {
    let s = rooms.get(roomId);
    if (!s) {
      s = { room: [], hand: [], last: {} };
      s.close = liveSocket('/ws/room/' + encodeURIComponent(roomId), token, (m) => {
        if (m.t !== 'room' && m.t !== 'hand') return;
        const v = m.t === 'room' ? m.room : m.cards || [];
        s.last[m.t] = v;
        s[m.t].forEach((f) => f(v));
      });
      rooms.set(roomId, s);
    }
    s[kind].push(cb);
    if (kind in s.last) cb(s.last[kind]);
    return () => {
      s[kind] = s[kind].filter((f) => f !== cb);
      if (!s.room.length && !s.hand.length) { s.close(); rooms.delete(roomId); }
    };
  }

  return {
    mode: 'online',
    uid,
    saveProfile: call('saveProfile'),
    quickMatch: call('quickMatch'),
    classicParty: call('classicParty'),
    searchMatch: call('searchMatch'),
    createPrivateRoom: call('createPrivateRoom'),
    joinRoom: call('joinRoom'),
    addBot: call('addBot'),
    removeBot: call('removeBot'),
    startGame: call('startGame'),
    playCard: call('playCard'),
    // Server ka alarm khud bot chaal chalta hai, is liye yahan kuch nahi bhejna
    timeoutTurn: async () => ({ ok: true }),
    resumeControl: call('resumeControl'),
    requestCards: call('requestCards'),
    respondRequest: call('respondRequest'),
    leaveRoom: call('leaveRoom'),
    rematch: call('rematch'),
    sendReaction: call('sendReaction'),
    buyItem: call('buyItem'),
    equipItem: call('equipItem'),
    spinWheel: call('spinWheel'),
    claimReward: call('claimReward'),
    reportPlayer: call('reportPlayer'),
    deleteAccount: call('deleteAccount'),
    watchRoom: (roomId, cb) => roomSub(roomId, 'room', cb),
    watchHand: (roomId, cb) => roomSub(roomId, 'hand', cb),
    watchProfile: (cb) => liveSocket('/ws/user', token, (m) => { if (m.t === 'profile') cb(m.p || null); }),
    forget: () => { try { localStorage.removeItem(AUTH_KEY); } catch {} },
  };
}
