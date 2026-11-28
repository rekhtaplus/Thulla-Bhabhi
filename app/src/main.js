import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/lilita-one/latin-400.css';
import './style.css';
import { legalCards, levelFromXp, xpForLevel, suitOf, rankValue, rewardFor } from '@engine';
import * as catalog from '@catalog';
import { cardFace, cardBack, CARD_W, CARD_H, SUIT_SYMBOL, deckCSS, preloadCards } from './art/cards.js';
preloadCards();
import { avatarHTML as avatarArt, tileHTML, flagEmoji, avatarInfo } from './art/avatars.js';
const tileOf = (p, size, o = {}) => tileHTML(p?.avatar || 0, size, { ...o, cc: p?.cc || null });
import { emoteSVG } from './art/emotes.js';
import { I } from './art/icons.js';
import { sfx, unlockAudio, soundOn, setSound, thullaVoice, playMusic, musicEnabled, setMusic } from './sound.js';
import { createOfflineApi, offlineAccount, readOfflineProfile } from './offline.js';
import { createOnlineApi, isConfigured } from './online.js';
import { SERVER_URL } from './server-config.js';
import { App as CapApp } from '@capacitor/app';

// ---------- storage ----------
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};

const $app = document.getElementById('app');
// ---------- badal (clouds): screen badalte waqt upar-neeche se band, load hone pe khulte hain ----------
const $clouds = document.getElementById('clouds');
const CLOSE_MS = 380;
let shownScreen = null;
let cloudBusy = false;
let cloudsOpenWaiters = [];
function cloudsOpen() { return (cloudBusy || $clouds.classList.contains('closed') ? new Promise((r) => cloudsOpenWaiters.push(r)) : Promise.resolve()); }
function waitImages(root, max = 1800) {
  const imgs = [...root.querySelectorAll('img')].filter((i) => !i.complete);
  const bgs = [...root.querySelectorAll('.scene')].map((d) => (d.style.backgroundImage.match(/url\("?([^")]+)"?\)/) || [])[1]).filter(Boolean);
  const ps = imgs.map((i) => new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); }))
    .concat(bgs.map((src) => new Promise((r) => { const im = new Image(); im.onload = im.onerror = r; im.src = src; })));
  return Promise.race([Promise.all(ps), new Promise((r) => setTimeout(r, max))]);
}
async function openClouds() {
  await waitImages($view);
  await new Promise((r) => setTimeout(r, 120));
  $clouds.classList.remove('closed');
  setTimeout(() => { cloudsOpenWaiters.splice(0).forEach((r) => r()); }, 420);
}
const $stage = document.getElementById('stage');
const $view = document.getElementById('view');
const $fx = document.getElementById('fx');
const $top = document.getElementById('top');
const $toast = document.getElementById('toast');
const deckStyle = document.createElement('style');
deckStyle.textContent = deckCSS();
document.head.appendChild(deckStyle);

const TURN_MS = 20_000;
const ME_ID = () => ui.api?.uid;

// ---------- 800x400 stage, har phone pe fit, portrait mein khud ghoom jata hai ----------
function fitStage() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const portrait = H > W;
  const w = portrait ? H : W;
  const h = portrait ? W : H;
  $app.style.width = w + 'px';
  $app.style.height = h + 'px';
  $app.style.transform = portrait ? `translateX(${W}px) rotate(90deg)` : 'none';
  const s = Math.min(w / 800, h / 400);
  $stage.style.transform = `translate(${(w - 800 * s) / 2}px, ${(h - 400 * s) / 2}px) scale(${s})`;
}
window.addEventListener('resize', fitStage);
window.addEventListener('orientationchange', () => setTimeout(fitStage, 200));
// Haath ke patte stage se neeche nikalte hain; browser kabhi scroll na kare
['scroll'].forEach((ev) => document.getElementById('app').addEventListener(ev, (e) => { e.target.scrollTop = 0; e.target.scrollLeft = 0; }));
fitStage();
// Phone ke browser mein: pehle tap pe full screen + landscape lock, taake keyboard bhi landscape mein khule.
// (Android app mein manifest pehle hi landscape lock karta hai.)
function lockLandscape() {
  if (window.Capacitor?.isNativePlatform?.() || document.fullscreenElement) return;
  if (!matchMedia('(pointer: coarse)').matches || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => screen.orientation?.lock?.('landscape'))
    .then(() => setTimeout(fitStage, 300))
    .catch(() => {});
}
document.addEventListener('pointerup', lockLandscape);

// ---------- table layout ----------
const CENTER = { x: 400, y: 198 }; // table ke kapre ka beech
const SEATS = { L: { x: 124, y: 178 }, TL: { x: 248, y: 64 }, T: { x: 400, y: 62 }, TR: { x: 552, y: 64 }, R: { x: 676, y: 178 } };
const LAYOUT = { 1: ['T'], 2: ['TL', 'TR'], 3: ['L', 'T', 'R'], 4: ['L', 'TL', 'TR', 'R'], 5: ['L', 'TL', 'T', 'TR', 'R'] };
const ME_SEAT = { x: 64, y: 300 };
const HAND = { x: 400, y: 368, w: 470, scale: 1.15 }; // haath: bare patte, kaman (arc) mein, neeche se thore kate hue
const DISCARD = { x: 224, y: 152 }; // table ke upar baayen kone mein // table ke baayen, farsh pe
const TRICK_SCALE = 0.62; // table pe gire patte haath se chhote, poore lakdi ke upar // table pe phenke gaye patte haath se chhote
// Table ke kapre pe har seat ke patte ki jagah
// Har player ka patta table pe usi ki taraf (plus/cross shape). 5-6 players mein L/R thore bahar.
const SLOTS = { TL: { x: 340, y: 157 }, T: { x: 400, y: 157 }, TR: { x: 460, y: 157 }, L: { x: 284, y: 205 }, R: { x: 516, y: 205 }, ME: { x: 400, y: 240 } };
const SLOTS_NARROW = { L: { x: 330, y: 204 }, R: { x: 470, y: 204 } };
const themeInfo = (id) => catalog.THEMES.find((t) => t.id === id) || catalog.THEMES[0];

const ui = {
  screen: 'home',
  tab: 'profile',
  name: store.get('bt_name') || '',
  privateSize: 4,
  offlineBots: 3,
  online: null,
  account: offlineAccount,
  profile: readOfflineProfile(),
  api: null,
  roomId: null,
  room: null,
  serverHand: [],
  pending: null,
  selected: null,
  busy: false,
  modal: null,
  menu: false,
  react: false, // 'e' | 'c' | false
  dealing: false,
  fanIn: false,
  seenRound: null,
  escapes: {},
  spin: { rot: 0, spinning: false, prize: null },
  subs: [],
  timers: { turn: null },
};
const fx = { trick: new Map(), swept: new Set(), gone: new Set(), z: 10 }; // gone: trick jo table se poori tarah uth gaya

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (n) => { n = n || 0; return n >= 100000 ? Math.round(n / 1000) + 'K' : n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : String(n); };
const voiceOf = (p) => (p?.voice === 'f' ? 'f' : 'm');
const prof = () => ui.profile || readOfflineProfile();
const myName = () => (prof().name || ui.name || '').trim();
const equipped = () => {
  const e = { ...catalog.DEFAULT_EQUIP, ...(prof().equip || {}) };
  // purane version ke themes/decks jo ab catalog mein nahi, default pe wapas
  if (!catalog.THEMES.some((t) => t.id === e.theme)) e.theme = catalog.DEFAULT_EQUIP.theme;
  if (!catalog.DECKS.some((d) => d.id === e.deck)) e.deck = catalog.DEFAULT_EQUIP.deck;
  return e;
};
const owns = (kind, id) => catalog.owns(prof(), kind, id);

function toast(msg, ms = 2600) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $toast.classList.remove('show'), ms);
}

const playerOf = (uid) => ui.room?.players.find((p) => p.uid === uid);
const me = () => playerOf(ME_ID());

const avatarHTML = (avatar, name, size, opts) => avatarArt(avatar, name, size, opts);
function levelInfo(xp) {
  const lvl = levelFromXp(xp);
  const a = xpForLevel(lvl);
  const b = xpForLevel(lvl + 1);
  return { lvl, pct: Math.round(((xp - a) / (b - a)) * 100), cur: xp - a, need: b - a };
}
const priceHTML = (price) => price ? `<span class="price">${price.gems ? I.gem : I.coin}${price.gems || fmt(price.coins)}</span>` : '';
const currency = () => `<div class="cur"><span class="pill">${I.coin}<b>${(prof().coins || 0).toLocaleString('en-US')}</b></span><span class="pill">${I.gem}<b>${prof().gems || 0}</b></span></div>`;

async function act(fn) {
  if (ui.busy) return;
  ui.busy = true;
  render();
  try { return await fn(); } catch (e) { toast(e.message || 'Something went wrong'); } finally { ui.busy = false; render(); }
}

function requireName() {
  const n = myName();
  if (n.length < 2) { ui.modal = 'name'; render(); setTimeout(() => document.getElementById('name')?.focus(), 80); return null; }
  return n;
}

function applyDeck() {
  const e = equipped();
  document.body.className = document.body.className.replace(/\b(deck|theme)-\S+/g, '').trim() + ' deck-' + e.deck + ' theme-' + e.theme;
}

function setProfile(p) {
  if (!p) return;
  ui.profile = p;
  if (p.name && !ui.name) ui.name = p.name;
  applyDeck();
  render();
}

// Aik hi dafa judna: app khulte hi tap karne pe do account na banen
let onlineP = null;
async function getOnline() {
  if (ui.online) return ui.online;
  if (!isConfigured()) throw new Error('Online play needs the server to be set up first');
  onlineP ||= createOnlineApi().then((api) => {
    ui.online = api;
    ui.account = api;
    api.watchProfile(setProfile);
    return api;
  }).catch((e) => { onlineP = null; throw e; });
  return onlineP;
}

// ---------- room ----------
function leaveSubs() { ui.subs.forEach((off) => off()); ui.subs = []; clearTimeout(ui.timers.turn); }
function clearFx() { fx.trick.forEach(({ el }) => el.remove()); fx.trick.clear(); $fx.innerHTML = ''; }

function enterRoom(api, roomId) {
  leaveSubs();
  clearFx();
  Object.assign(ui, { api, roomId, room: null, serverHand: [], pending: null, selected: null, seenRound: null, modal: null, dealing: false, menu: false, react: false });
  if (api.mode === 'online') store.set('bt_room', roomId);
  ui.subs.push(api.watchRoom(roomId, onRoom));
  ui.subs.push(api.watchHand(roomId, (cards) => {
    ui.serverHand = cards;
    if (ui.pending && !cards.includes(ui.pending)) ui.pending = null;
    if (!cards.includes(ui.selected)) ui.selected = null;
    render();
  }));
}

function exitRoom() {
  leaveSubs();
  clearFx();
  store.del('bt_room');
  Object.assign(ui, { roomId: null, room: null, serverHand: [], screen: 'home', api: null, modal: null, menu: false, react: false, dealing: false });
  render();
}

// Haath ki tarteeb: baante waqt ulti-seedhi (jaise asli game), uthaye hue patte aakhir mein.
// "Sort" dabane pe: Hukam, Paan, Chiri, Eent, har suit mein chhote se bare.
const SORT_SUITS = ['S', 'H', 'C', 'D'];
const bySuit = (a, b) => SORT_SUITS.indexOf(suitOf(a)) - SORT_SUITS.indexOf(suitOf(b)) || rankValue(a) - rankValue(b);
function myHand() {
  const have = ui.serverHand;
  const round = ui.room?.round;
  if (ui.handRound !== round) {
    ui.handRound = round;
    ui.handOrder = [...have].sort(() => Math.random() - 0.5);
    ui.marked = new Set();
  }
  const set = new Set(have);
  const order = (ui.handOrder || []).filter((c) => set.has(c));
  const known = new Set(order);
  const fresh = have.filter((c) => !known.has(c));
  if (!order.length) order.push(...fresh.sort(() => Math.random() - 0.5)); // pehli baar patte aaye (baant)
  else for (const c of fresh) { order.push(c); (ui.marked ||= new Set()).add(c); } // baad mein aaye (thulla) = peele
  ui.handOrder = order;
  return order.filter((c) => c !== ui.pending);
}
function sortHandNow() {
  ui.handOrder = [...ui.serverHand].sort(bySuit);
  ui.marked = new Set();
}

function onRoom(room) {
  const prev = ui.room;
  // Party kisi aur table pe chali gayi (Classic matchmaking)
  if (room?.movedTo && room.players.some((p) => p.uid === ME_ID())) { enterRoom(ui.api, room.movedTo); return; }
  if (!room || room.status === 'closed' || !room.players.some((p) => p.uid === ME_ID())) {
    if (prev && ui.api?.mode === 'online') toast('The table was closed');
    exitRoom();
    return;
  }
  ui.room = room;
  ui.screen = room.status === 'waiting' ? 'lobby' : 'table';
  const g = room.game;
  if (g) {
    if (room.round !== ui.seenRound) {
      ui.seenRound = room.round;
      clearFx();
      fx.swept.clear();
      fx.gone.clear();
      ui.escapes = {};
      if (g.moveNo === 0) startDeal(room);
    }
    if (!ui.dealing) syncTrick(room);
    if (prev?.game && prev.round === room.round) requestEvents(prev.game, g);
    const before = prev?.game && prev.round === room.round ? prev.game.finished : g.finished;
    for (const uid of g.finished) {
      if (!before.includes(uid)) {
        ui.escapes[uid] = Date.now() + 2200;
        setTimeout(render, 2300);
        sfx(uid === ME_ID() ? 'win' : 'escape');
      }
    }
    if (prev?.game?.turn !== ME_ID() && g.turn === ME_ID() && !me()?.autoplay && !ui.dealing) sfx('turn');
    if (prev?.status === 'playing' && room.status === 'finished') {
      ui.resultAt = Date.now();
      setTimeout(render, 3000);
      setTimeout(() => sfx(room.result?.bhabhi === ME_ID() ? 'bhabhi' : 'win'), 900);
      setTimeout(() => {
        document.querySelectorAll('.countup').forEach((el) => {
          const to = Number(el.dataset.to) || 0; const t0 = performance.now();
          const tick = (t) => { const k = Math.min(1, (t - t0) / 900); el.textContent = '+' + Math.round(to * k); if (k < 1) requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
        });
        if (document.querySelector('.countup')) sfx('coins');
      }, 1300);
    }
  }
  const last = Math.max(0, ...Object.values(room.reactions || {}).map((x) => x.t));
  if (Date.now() - last < 3500) setTimeout(render, 3600 - (Date.now() - last));
  scheduleTimeout();
  render();
}

// Patte maangne ke bol (bubble) aur patte jaane ki animation
const SAY_MS = 2800;
function say(uid, text, kind = '') {
  ui.says ||= {};
  ui.says[uid] = { text, kind, t: Date.now() };
  setTimeout(render, SAY_MS + 50);
}
function requestEvents(pg, g) {
  const was = pg.pendingRequest, now = g.pendingRequest;
  if (!was && now) { say(now.from, 'I need your cards!', 'ask'); sfx('request'); }
  if (was && !now) {
    const gave = (g.transfer?.n || 0) > (pg.transfer?.n || 0);
    say(was.to, gave ? 'Yeah sure!' : 'No, sorry!', gave ? 'yes' : 'no');
    if (gave) flyBacks(was.to, was.from, g.transfer.count);
  }
}
function flyBacks(fromUid, toUid, count) {
  const a = fromUid === ME_ID() ? { x: HAND.x, y: HAND.y } : stackPos(fromUid);
  const b = toUid === ME_ID() ? { x: HAND.x, y: HAND.y } : stackPos(toUid);
  sfx('deal');
  for (let i = 0; i < Math.min(8, count); i++) {
    const el = document.createElement('div');
    el.className = 'fxcard';
    el.innerHTML = cardBack();
    place(el, a);
    el.style.zIndex = 70;
    $fx.appendChild(el);
    const an = el.animate([
      { transform: 'scale(.4) rotate(-10deg)', opacity: 0 },
      { transform: `translate(${(b.x - a.x) / 2}px, ${(b.y - a.y) / 2 - 40}px) scale(.6) rotate(8deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(.45) rotate(0deg)`, opacity: 0.2 },
    ], { duration: 520, delay: i * 70, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' });
    an.onfinish = () => { el.remove(); if (i % 2 === 0) sfx('deal'); };
  }
}
function sayHTML(uid, now) {
  const s0 = ui.says?.[uid];
  if (!s0 || now - s0.t > SAY_MS) return '';
  return `<span class="rbubble chat say ${s0.kind || ''}">${esc(s0.text)}</span>`;
}

function scheduleTimeout(retry = 0) {
  clearTimeout(ui.timers.turn);
  const r = ui.room;
  if (!r || r.status !== 'playing' || !r.turnDeadline) return;
  const callers = r.players.filter((p) => !p.isBot && !p.left);
  const primary = callers[0]?.uid === ME_ID();
  const delay = Math.max(0, r.turnDeadline - Date.now()) + (primary ? 150 : 3000) + retry * 800;
  const moveNo = r.game.moveNo;
  ui.timers.turn = setTimeout(async () => {
    if (ui.room?.game?.moveNo !== moveNo) return;
    try {
      const res = await ui.api.timeoutTurn({ roomId: ui.roomId, moveNo });
      if (res?.reason === 'early' && retry < 5) scheduleTimeout(retry + 1);
    } catch { if (retry < 3) scheduleTimeout(retry + 1); }
  }, delay);
}

// ---------- positions ----------
function seatMap() {
  if (!ui.room?.game) return { others: [], map: {}, slot: {} }; // room chhor diya, purane timers
  const order = ui.room.game.order;
  const i = Math.max(0, order.indexOf(ME_ID()));
  const others = [...order.slice(i + 1), ...order.slice(0, i)];
  const names = LAYOUT[others.length] || [];
  const map = {};
  const slot = {};
  const wide = names.includes('TL') && names.includes('L');
  others.forEach((u, k) => { map[u] = SEATS[names[k]]; slot[u] = (!wide && SLOTS_NARROW[names[k]]) || SLOTS[names[k]]; });
  return { others, map, slot };
}
const seatPos = (uid) => (uid === ME_ID() ? { x: HAND.x, y: HAND.y } : seatMap().map[uid] || CENTER);
function slotPos(uid) {
  if (uid === ME_ID()) return SLOTS.ME;
  return seatMap().slot[uid] || CENTER;
}
// Haath ke patte ek kaman mein: sab ek hi jagah, neeche door ek pivot ke gird ghoomte hain
const HAND_R = CARD_H * 7; // pivot ka faasla (transform-origin 50% 750%)
function handAngle(i, n) {
  const step = n > 1 ? Math.min(36, (HAND.w - CARD_W) / (n - 1)) : 0;
  return ((i - (n - 1) / 2) * step) / HAND_R; // radian
}
function handPos(i, n) {
  const a = handAngle(i, n);
  return { x: HAND.x + Math.sin(a) * HAND_R * HAND.scale, y: HAND.y + (1 - Math.cos(a)) * HAND_R * HAND.scale };
}
const rotFor = (key) => ((key.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 7) - 3);

// ---------- animations ----------
function place(el, p, w = CARD_W, h = CARD_H) { el.style.left = p.x - w / 2 + 'px'; el.style.top = p.y - h / 2 + 'px'; }

// Doosre player ke haath ke patton (chhoti dheri) ki jagah, wahan se patta ulta nikalta hai
function stackPos(uid) {
  const p = seatPos(uid);
  return { x: p.x + (p.x < 300 && p.y > 120 ? -64 : 64), y: p.y - 10 };
}

function addTrickCard(e, from, slam = false) {
  const to = slotPos(e.uid);
  const rot = rotFor(e.key);
  const mine = e.uid === ME_ID();
  const wrap = document.createElement('div');
  wrap.className = 'fxcard';
  wrap.innerHTML = `<div class="flip3d"><div class="fr">${cardFace(e.card)}</div><div class="bk">${cardBack()}</div></div>`;
  place(wrap, to);
  wrap.style.zIndex = ++fx.z;
  wrap.style.transform = `rotate(${rot}deg) scale(${TRICK_SCALE})`;
  $fx.appendChild(wrap);
  const item = { el: wrap, flip: wrap.firstChild, uid: e.uid, to, rot, slammed: slam };
  fx.trick.set(e.key, item);
  const dx = from.x - to.x, dy = from.y - to.y;
  if (!mine) item.flip.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: 0.12 }, { transform: 'rotateY(0deg)', offset: 0.6 }, { transform: 'rotateY(0deg)' }], { duration: slam ? 520 : 460, easing: 'ease-in-out' });
  if (slam) { slamCard(item, dx, dy); return; }
  // Haath se uchal ke aata hai, hawa mein seedha hota hai, table pe "thap" se girta hai
  const S = TRICK_SCALE;
  const s0 = mine ? 1 : 0.32;
  wrap.animate([
    { transform: `translate(${dx}px, ${dy}px) rotate(${rot - (mine ? 10 : 25)}deg) scale(${s0})` },
    { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 26}px) rotate(${rot - 4}deg) scale(${S * 1.45})`, offset: 0.62 },
    { transform: `translate(0,0) rotate(${rot}deg) scale(${S * 0.95})`, offset: 0.88 },
    { transform: `translate(0,0) rotate(${rot}deg) scale(${S})` },
  ], { duration: 460, easing: 'cubic-bezier(.3,.6,.4,1)' });
  setTimeout(() => sfx('play'), 400);
}

// Thulla: patta oonchi hawa mein jata hai, ruk kar zor se table pe aata hai
function slamCard(item, dx = 0, dy = 0) {
  const { el, rot, to } = item;
  const S = TRICK_SCALE;
  el.style.zIndex = 80;
  const ux = CENTER.x - to.x, uy = 70 - to.y; // table ke upar, screen ke oopri hisse mein
  el.animate([
    { transform: `translate(${dx}px, ${dy}px) rotate(${rot - 25}deg) scale(${item.slammed === 'mine' ? 1 : 0.4})`, easing: 'cubic-bezier(.2,.7,.3,1)' },
    { transform: `translate(${ux}px, ${uy}px) rotate(${rot - 12}deg) scale(1.5)`, offset: 0.5, easing: 'linear' },
    { transform: `translate(${ux}px, ${uy - 6}px) rotate(${rot - 8}deg) scale(1.62)`, offset: 0.66, easing: 'cubic-bezier(.75,0,1,.7)' },
    { transform: `translate(0,0) rotate(${rot}deg) scale(${S * 0.84})`, offset: 0.9 },
    { transform: `translate(0,0) rotate(${rot}deg) scale(${S * 1.08})`, offset: 0.95 },
    { transform: `translate(0,0) rotate(${rot}deg) scale(${S})` },
  ], { duration: 1000 });
  sfx('whoosh');
  setTimeout(() => thullaImpact(to), 900);
}

function thullaImpact(at) {
  // safed roshni ka dhamaka, dhuen ke baadal, chingariyan, camera jhatka, awaz
  const boom = document.createElement('div');
  boom.className = 'impact';
  boom.style.left = at.x + 'px'; boom.style.top = at.y + 'px';
  const puffs = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
    const d = 70 + Math.random() * 50;
    return `<s style="--x:${Math.cos(a) * d * 1.5}px;--y:${Math.sin(a) * d * 0.8}px;--z:${0.8 + Math.random() * 0.7};animation-delay:${Math.random() * 60}ms"></s>`;
  }).join('');
  boom.innerHTML = `<em></em><i></i>${puffs}${Array.from({ length: 8 }, (_, i) => `<b style="--a:${i * 45}deg"></b>`).join('')}`;
  $fx.appendChild(boom);
  setTimeout(() => boom.remove(), 1100);
  // camera jhatka: sirf translate (GPU pe sasta), layer sirf jhatke ke dauran alag
  const cam = [
    { transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(-7px,4px,0)', offset: 0.12 }, { transform: 'translate3d(6px,-3px,0)', offset: 0.26 },
    { transform: 'translate3d(-4px,2px,0)', offset: 0.42 }, { transform: 'translate3d(2px,-1px,0)', offset: 0.6 }, { transform: 'translate3d(0,0,0)' },
  ];
  // Sirf table aur table ke patte hilao (poori screen hilane se phone har dafa poori screen dobara banata tha = atkan)
  const shakeEls = [$view.querySelector('.tableimg'), ...[...fx.trick.values()].map((t) => t.el.firstElementChild)].filter(Boolean);
  shakeEls.forEach((el) => el.animate(cam, { duration: 420, easing: 'ease-out', composite: 'add' }));
  sfx('thulla');
}

function syncTrick(room) {
  const g = room.game;
  const entries = g.trick.map((t, i) => ({ ...t, key: `${room.round}:${g.moveNo - (g.trick.length - 1 - i)}` }));
  let resolved = null;
  // Jo trick pehle hi table se uth chuka (swept), us ke patte dobara na dikhao
  if (g.lastTrick && g.lastTrick.moveNo === g.moveNo && g.trick.length === 0 && !fx.gone.has(`${room.round}:${g.lastTrick.moveNo}`)) {
    const lt = g.lastTrick;
    lt.cards.forEach((t, i) => entries.push({ ...t, key: `${room.round}:${lt.moveNo - (lt.cards.length - 1 - i)}` }));
    resolved = lt;
  }
  const thullaKey = resolved?.type === 'thulla' ? `${room.round}:${resolved.moveNo}` : null;
  for (const e of entries) {
    if (fx.trick.has(e.key)) continue;
    addTrickCard(e, e.uid === ME_ID() ? { x: HAND.x, y: HAND.y + 10 } : stackPos(e.uid), e.key === thullaKey && (e.uid === ME_ID() ? 'mine' : true));
  }
  // Apna patta pehle se table pe tha (optimistic) magar thulla nikla: ab uchalo
  if (thullaKey && !fx.swept.has(thullaKey)) {
    const it = fx.trick.get(thullaKey);
    if (it && !it.slammed) { it.slammed = 'mine'; slamCard(it); }
  }
  const keep = new Set(entries.map((e) => e.key));
  for (const [k, v] of fx.trick) if (!keep.has(k) && !v.sweeping) { v.el.remove(); fx.trick.delete(k); }
  if (resolved) {
    const id = `${room.round}:${resolved.moveNo}`;
    if (!fx.swept.has(id)) {
      fx.swept.add(id);
      const keys = resolved.cards.map((t, i) => `${room.round}:${resolved.moveNo - (resolved.cards.length - 1 - i)}`);
      fx.lockUntil = Date.now() + (resolved.type === 'thulla' ? 3400 : 1900);
      setTimeout(render, (resolved.type === 'thulla' ? 3400 : 1900) + 60); // 'Ask for cards' button dikhane ke liye
      setTimeout(render, (resolved.type === 'thulla' ? 3400 : 1900) + 60);
      if (resolved.type === 'thulla') setTimeout(() => thullaBanner(resolved), 920);
      setTimeout(() => sweep(keys, resolved), resolved.type === 'thulla' ? 2300 : 850);
    }
  }
}

// Trick khatam: patte beech mein ikatthe, ulte hote hain, phir dheri ki taraf (ya thulla mein uthane wale ki taraf)
function sweep(keys, lt) {
  fx.gone.add(keys[keys.length - 1]);
  const thulla = lt.type === 'thulla';
  const target = thulla ? stackPos(lt.winner) : DISCARD;
  const items = keys.map((k) => [k, fx.trick.get(k)]).filter(([, it]) => it);
  const S = TRICK_SCALE;
  items.forEach(([, it], i) => {
    it.sweeping = true;
    it.el.style.zIndex = 30 + i;
    const gx = CENTER.x - it.to.x + i * 0.8, gy = CENTER.y - it.to.y - i * 1.2;
    it.el.animate([
      { transform: getComputedStyle(it.el).transform },
      { transform: `translate(${gx}px, ${gy}px) rotate(0deg) scale(${S})` },
    ], { duration: 300, delay: i * 30, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    it.flip.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], { duration: 260, delay: 300 + i * 20, easing: 'ease-in-out', fill: 'forwards' });
  });
  setTimeout(() => {
    sfx('sweep');
    items.forEach(([k, it], i) => {
      const gx = CENTER.x - it.to.x + i * 0.8, gy = CENTER.y - it.to.y - i * 1.2;
      const a = it.el.animate([
        { transform: `translate(${gx}px, ${gy}px) rotate(0deg) scale(${S})` },
        { transform: `translate(${gx}px, ${gy - 10}px) rotate(0deg) scale(${S * 1.08})`, offset: 0.25 },
        { transform: `translate(${target.x - it.to.x}px, ${target.y - it.to.y}px) rotate(${thulla ? 0 : -8}deg) scale(${thulla ? 0.3 : 0.42})`, opacity: thulla ? 0 : 1 },
      ], { duration: 480, delay: i * 25, easing: 'cubic-bezier(.5,0,.5,1)', fill: 'forwards' });
      a.onfinish = () => { it.el.remove(); fx.trick.delete(k); };
    });
  }, 640 + items.length * 20);
}

function thullaBanner(lt) {
  const by = playerOf(lt.by);
  thullaVoice(voiceOf(by));
  navigator.vibrate?.(lt.winner === ME_ID() ? [60, 40, 140] : 40);
  const el = document.createElement('div');
  el.className = 'thulla-banner';
  el.innerHTML = '<div class="tb-word">THULLA!</div>';
  $fx.appendChild(el);
  setTimeout(() => el.classList.add('out'), 1250);
  setTimeout(() => el.remove(), 1600);
}

// Pehle game se pehle: "Finding players" — har seat pe avatar ghoomte hain phir asli player pe ruk jate hain
async function matchIntro(room) {
  const order = room.game.order;
  const i0 = Math.max(0, order.indexOf(ME_ID()));
  const seq = [...order.slice(i0), ...order.slice(0, i0)]; // pehle main
  const el = document.createElement('div');
  el.className = 'mmatch';
  el.innerHTML = `<div class="mm-box"><div class="mm-title">Finding players<span class="dots"><i>.</i><i>.</i><i>.</i></span></div>
    <div class="mm-row">${seq.map((u, k) => `<div class="mm-seat ${k === 0 ? 'on' : ''}" data-k="${k}"><div class="mm-tile">${tileOf(playerOf(u), 70, { flag: k === 0 })}</div><b>${k === 0 ? esc(playerOf(u)?.name || '') : '???'}</b></div>`).join('')}</div></div>`;
  $fx.appendChild(el);
  const seats = [...el.querySelectorAll('.mm-seat')];
  const spinners = seats.slice(1).map((seat) => {
    const img = seat.querySelector('.ptile img');
    let n = Math.floor(Math.random() * 12);
    return setInterval(() => { n = (n + 1) % catalog.AVATARS.length; img.src = `img/avatars/${catalog.AVATARS[n].file}.webp`; seat.querySelector('.ptile').style.setProperty('--bg', catalog.AVATARS[n].bg); }, 90);
  });
  await wait(700);
  for (let k = 1; k < seats.length; k++) {
    clearInterval(spinners[k - 1]);
    const u = seq[k];
    seats[k].querySelector('.mm-tile').innerHTML = tileOf(playerOf(u), 70, {});
    seats[k].querySelector('b').textContent = playerOf(u)?.name || '';
    seats[k].classList.add('on');
    sfx('pop');
    await wait(380);
  }
  el.querySelector('.mm-title').innerHTML = "Let's play!";
  el.classList.add('done');
  sfx('escape');
  await wait(650);
  el.classList.add('out');
  await wait(300);
  el.remove();
}

async function startDeal(room) {
  ui.dealing = true;
  render();
  await cloudsOpen();
  if (room.round === 1 && !ui.introDone?.[room.id]) {
    (ui.introDone ||= {})[room.id] = true;
    await matchIntro(room);
  }
  const order = room.game.order;
  const deck = document.createElement('div');
  deck.className = 'deck';
  deck.innerHTML = Array.from({ length: 8 }, (_, i) => cardBack('', `style="--i:${i}"`)).join('');
  place(deck, CENTER);
  $fx.appendChild(deck);
  sfx('shuffle');
  deck.classList.add('shuffling');
  await wait(760);
  deck.classList.remove('shuffling');
  const N = 52;
  const step = 28;
  for (let i = 0; i < N; i++) {
    setTimeout(() => {
      const uid = order[i % order.length];
      const to = uid === ME_ID() ? { x: HAND.x, y: HAND.y } : seatPos(uid);
      const c = document.createElement('div');
      c.className = 'fxcard';
      c.innerHTML = cardBack();
      place(c, CENTER);
      c.style.zIndex = 5;
      $fx.appendChild(c);
      const a = c.animate([
        { transform: 'translate(0,0) rotate(0) scale(1)' },
        { transform: `translate(${to.x - CENTER.x}px, ${to.y - CENTER.y}px) rotate(${uid === ME_ID() ? 0 : 200}deg) scale(${uid === ME_ID() ? 1 : 0.45})`, opacity: 0.85 },
      ], { duration: 300, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' });
      a.onfinish = () => c.remove();
      sfx('deal');
      if (i === N - 1) deck.remove();
    }, i * step);
  }
  await wait(N * step + 320);
  ui.dealing = false;
  ui.fanIn = true;
  render();
  setTimeout(() => { ui.fanIn = false; }, 900);
  if (ui.room) syncTrick(ui.room);
  if (ui.room?.game?.turn === ME_ID()) sfx('turn');
}

// ---------- game actions ----------
function tapCard(card) {
  const r = ui.room;
  if (!r || r.status !== 'playing' || ui.dealing || ui.pending) return;
  if (Date.now() < (fx.lockUntil || 0)) return; // pichla trick abhi table se uth raha hai
  if (r.game.pendingRequest) return toast('Waiting for an answer to the card request', 1400);
  const g = r.game;
  if (g.turn !== ME_ID()) { ui.selected = ui.selected === card ? null : card; return render(); }
  const legal = legalCards({ ...g, hands: { [ME_ID()]: ui.serverHand } }, ME_ID());
  if (!legal.includes(card)) { toast(g.ledSuit ? `You must follow ${SUIT_SYMBOL[g.ledSuit]}` : 'The first lead must be the ♠A', 1600); return; }
  if (ui.selected !== card) { ui.selected = card; sfx('pop'); return render(); }
  playMine(card);
}

function playMine(card) {
  const r = ui.room;
  const hand = myHand();
  const from = handPos(hand.indexOf(card), hand.length);
  const key = `${r.round}:${r.game.moveNo + 1}`;
  ui.selected = null;
  ui.pending = card;
  const g0 = r.game;
  const willThulla = !g0.firstTrick && g0.trick.length > 0 && g0.ledSuit && suitOf(card) !== g0.ledSuit;
  addTrickCard({ uid: ME_ID(), card, key }, { x: from.x, y: from.y - 24 }, willThulla && 'mine');
  render();
  ui.api.playCard({ roomId: ui.roomId, card }).catch((e) => {
    const item = fx.trick.get(key);
    if (item) { item.el.remove(); fx.trick.delete(key); }
    ui.pending = null;
    toast(e.message || 'That move did not go through');
    render();
  });
}

const joinPayload = (extra = {}) => ({ name: myName(), avatar: prof().avatar || 0, voice: prof().voice || 'm', ...extra });
// Classic: pehle apni table (dost ko + se bulao), Start pe online players dhoonde jate hain
async function quickMatch(tableId, autoSearch = false) {
  if (!requireName()) return;
  const t = catalog.findTable(tableId);
  if (!t) return;
  if (!catalog.tableUnlocked(prof(), t.id)) { sfx('pop'); return toast(lockText(t)); }
  if ((prof().coins || 0) < t.fee) { sfx('pop'); return toast(`You need ${fmt(t.fee)} coins for ${t.name}. Try the Lucky Spin or a smaller table.`); }
  ui.lastTable = t.id;
  await act(async () => {
    const api = await getOnline();
    const { roomId } = await api.classicParty(joinPayload({ tableId: t.id }));
    enterRoom(api, roomId);
    if (autoSearch) { const r = await api.searchMatch({ roomId }); if (r.roomId && r.roomId !== roomId) enterRoom(api, r.roomId); }
  });
}
function lockText(t) {
  const i = catalog.BET_TABLES.indexOf(t);
  const prev = catalog.BET_TABLES[i - 1];
  const have = prof().tw?.[prev.id] || 0;
  return `Win ${t.unlockWins} games on ${prev.name} to unlock ${t.name} (${Math.min(have, t.unlockWins)}/${t.unlockWins})`;
}
async function searchMatch() {
  await act(async () => {
    const { roomId } = await ui.api.searchMatch({ roomId: ui.roomId });
    if (roomId && roomId !== ui.roomId) enterRoom(ui.api, roomId);
  });
}
async function createPrivate() { if (!requireName()) return; await act(async () => { const api = await getOnline(); const { roomId } = await api.createPrivateRoom(joinPayload({ maxPlayers: ui.privateSize })); enterRoom(api, roomId); }); }
async function joinByCode() {
  if (!requireName()) return;
  const code = (document.getElementById('code')?.value || '').trim().toUpperCase();
  if (code.length !== 6) return toast('Table code must be 6 characters');
  await act(async () => { const api = await getOnline(); const { roomId } = await api.joinRoom(joinPayload({ code })); ui.modal = null; enterRoom(api, roomId); });
}
async function playOffline() {
  if (!requireName()) return;
  const api = createOfflineApi();
  const { roomId } = await api.createOffline({ name: myName(), avatar: readOfflineProfile().avatar || 0, bots: ui.offlineBots });
  enterRoom(api, roomId);
}

async function saveName() {
  const v = (document.getElementById('name')?.value || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (v.length < 2) return toast('Name must be at least 2 characters');
  ui.name = v;
  store.set('bt_name', v);
  ui.profile = { ...prof(), name: v };
  await ui.account.saveProfile({ name: v, terms: termsOk() }).catch(() => {});
  if (ui.modal === 'name') ui.modal = null;
  toast('Name saved');
  render();
}

async function storeTap(kind, id) {
  const item = catalog.findItem(kind, id);
  if (!item) return;
  if (owns(kind, id)) {
    if (kind === 'emote') return toast('You own this emote. Send it from the chat button during a game.');
    await act(() => ui.account.equipItem({ kind, id }));
    if (kind === 'deck' || kind === 'theme' || kind === 'avatar') sfx('pop');
    return;
  }
  ui.modal = { type: 'buy', kind, id };
  render();
}

async function confirmBuy() {
  const { kind, id } = ui.modal;
  ui.modal = null;
  await act(async () => {
    await ui.account.buyItem({ kind, id });
    sfx('coins');
    toast('Purchased!');
    if (kind !== 'emote') await ui.account.equipItem({ kind, id });
  });
}

async function doSpin() {
  if (ui.spin.spinning) return;
  const next = (prof().lastSpin || 0) + catalog.SPIN_COOLDOWN_MS;
  if (Date.now() < next) return toast('Next free spin in ' + countdown(next));
  ui.spin.spinning = true;
  ui.spin.prize = null;
  try {
    const res = await ui.account.spinWheel({});
    sfx('spin_start');
    const target = 360 * 6 - (res.index * 45 + 22.5);
    const from = ui.spin.rot % 360;
    ui.spin.rot = Math.ceil(ui.spin.rot / 360) * 360 + target;
    render();
    // render se nayi wheel bani hai: usay purani jagah se nayi tak khud ghumao
    const wheel = document.querySelector('.wheel');
    wheel?.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${ui.spin.rot}deg)` }],
      { duration: 4200, easing: 'cubic-bezier(.12,.6,.12,1)' });
    let t = 40;
    const tick = () => { sfx('tick'); t *= 1.12; if (t < 600) setTimeout(tick, t); };
    tick();
    await wait(4300);
    ui.spin.prize = res.prize;
    sfx('coins');
  } catch (e) { toast(e.message); }
  ui.spin.spinning = false;
  render();
}

function countdown(at) {
  const ms = Math.max(0, at - Date.now());
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h ? `${h}h ${m}m` : `${m}m ${Math.floor((ms % 60000) / 1000)}s`;
}

async function shareCode() {
  const code = ui.room.code;
  try {
    const text = `Play Thulla King with me! Open the game, tap Play with Friends > Join and enter code: ${code}\nhttps://thulla-king.rekhtaplus.workers.dev`;
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(code); toast('Code copied'); }
  } catch { toast('Code: ' + code); }
}

function leave() {
  const safeNow = ui.room?.game?.finished?.includes(ME_ID());
  if (ui.room?.status === 'playing' && !safeNow && !(leave.armed > Date.now())) {
    leave.armed = Date.now() + 3000;
    ui.menu = false;
    toast('Leave the game? Tap again within 3 seconds. A bot will take your seat.', 3000);
    render();
    return;
  }
  leave.armed = 0;
  const back = ui.room?.type === 'public' ? 'classic' : 'home';
  leaveQuiet();
  ui.screen = back;
  render();
}
function leaveQuiet() {
  const api = ui.api;
  const roomId = ui.roomId;
  exitRoom();
  api?.leaveRoom({ roomId }).catch(() => {});
}

// ---------- views ----------
async function setCountry(cc) {
  ui.profile = { ...prof(), cc };
  ui.modal = null;
  render();
  await ui.account.saveProfile({ name: myName() || undefined, cc }).catch(() => {});
}
async function setVoice(v) {
  if (v !== 'm' && v !== 'f') return;
  ui.profile = { ...prof(), voice: v };
  render();
  await ui.account.saveProfile({ name: myName() || undefined, voice: v }).catch(() => {});
  thullaVoice(v);
}

const ROWS = { profile: 'Profile', avatar: 'Avatars', emote: 'Emotes', theme: 'Tables', deck: 'Card Backs' };

// Home screen ke tasveer wale buttons. Har ek ka apna image slot (img/home/<id>.webp);
// jab tak tasveer nahi aati, emoji dikhta hai.
function homeArt(id, emoji, cls = '') {
  return `<span class="hart ${cls}"><img src="img/home/${id}.webp" alt="" draggable="false" onerror="this.remove()"><i>${emoji}</i></span>`;
}
function homeView() {
  const p = prof();
  const L = levelInfo(p.xp || 0);
  const spinNext = (p.lastSpin || 0) + catalog.SPIN_COOLDOWN_MS;
  const spinReady = Date.now() >= spinNext;
  const side = (act, id, emoji, label, badge = '') => `<button class="hbtn" data-act="${act}" data-what="${label}">${homeArt(id, emoji)}${badge}<b>${label}</b></button>`;
  return `
  <div class="home2">
    <button class="hprof" data-act="go-profile" title="Profile">
      ${tileOf(p, 54, {})}<i class="lvstar hplv">${L.lvl}</i>
    </button>
    ${(() => {
      // Naam ki jagah roadmap: agli manzil tak ka bar
      const tr = p.trophies || 0;
      const next = catalog.ROAD.find((m) => m.at > tr);
      const prevAt = [...catalog.ROAD].reverse().find((m) => m.at <= tr)?.at || 0;
      const pct = next ? Math.round(((tr - prevAt) / (next.at - prevAt)) * 100) : 100;
      const ready = (p.pending || []).some((x) => x.road !== undefined);
      return `<button class="hpinfo hroad" data-act="go-roadmap"><b>Roadmap · Stage ${catalog.stageIndex(tr) + 1}</b>
        <span class="hlv"><span class="hrt">🏆</span><span class="hxp hrbar"><i style="width:${pct}%"></i><em>${tr}${next ? ' / ' + next.at : ''}</em></span><span class="hrgift ${ready ? 'ready' : ''}">🎁</span></span></button>`;
    })()}
    <img class="hlogo" src="img/logo.webp" alt="Thulla King: Bhabhi Card Game">
    <div class="hcur">
      <button class="hpill" data-act="go-store">${I.coin}<b>${(p.coins || 0).toLocaleString('en-US')}</b><span class="plus y">+</span></button>
      <button class="hpill" data-act="go-store">${I.gem}<b>${p.gems || 0}</b><span class="plus p">+</span></button>
    </div>
    <div class="htop">
      <button class="sqbtn" data-act="m-rules" title="How to play">${I.book}</button>
      <button class="sqbtn" data-act="menu" title="Settings">${I.gear}</button>
    </div>

    <div class="hmodes">
      <button class="mcard classic" data-act="quick">${homeArt('classic', '🏆', 'big')}<b>CLASSIC<br>MODE</b></button>
      <button class="mcard friends" data-act="m-friends">${homeArt('friends', '👫', 'big')}<b>PLAY WITH<br>FRIENDS</b></button>
      <button class="mcard practice" data-act="m-offline">${homeArt('practice', '🤖', 'big')}<b>PRACTICE<br>VS BOTS</b></button>
    </div>

    <div class="hleft">
    </div>
    <div class="hright">
      ${side('spin', 'spin', '🎡', 'Daily Spin', `<span class="htimer ${spinReady ? 'ready' : ''}">${spinReady ? 'FREE' : `<span class="spincd" data-at="${spinNext}">${countdown(spinNext)}</span>`}</span>`)}
      ${side('go-store', 'shop', '🏪', 'Shop')}
    </div>
    <div class="hbottom">
      ${side('invite', 'invite', '💌', 'Invite')}
    </div>
  </div>`;
}

function menuView(inGame) {
  return `<div class="dropdown ${inGame ? 'ingame' : ''}">
    <button data-act="sound">${soundOn() ? I.soundOn : I.soundOff}<span>Sound ${soundOn() ? 'on' : 'off'}</span></button>
    ${inGame ? `<button data-act="chatoff">${chatOff ? I.soundOff : I.chat}<span>Player chat ${chatOff ? 'off' : 'on'}</span></button>` : ''}
    <button data-act="music">${musicEnabled() ? I.soundOn : I.soundOff}<span>Music ${musicEnabled() ? 'on' : 'off'}</span></button>
    <button data-act="m-rules">${I.book}<span>How to play</span></button>
    ${inGame ? `<button data-act="leave" class="danger">${I.exit}<span>Leave table</span></button>` : `<button data-act="open-terms">${I.book}<span>Terms of Use</span></button>
    <button data-act="open-privacy">${I.book}<span>Privacy Policy</span></button>
    <button data-act="m-delete" class="danger">${I.close}<span>Delete account</span></button>`}
  </div>`;
}

const TABS = [['profile', 'Profile', I.person], ['avatar', 'Avatars', I.medal], ['emote', 'Emotes', I.smile], ['theme', 'Tables', I.table], ['deck', 'Card Backs', I.cards]];

function itemArt(kind, it, big = false) {
  if (kind === 'avatar') return avatarHTML(it.id, myName() || '?', big ? 96 : 60);
  if (kind === 'emote') return `<div class="emtile ${big ? 'big' : ''}">${emoteSVG(it.id)}</div>`;
  if (kind === 'theme') return it.img ? `<div class="tthumb ${big ? 'big' : ''}" style="background:url(img/themes/${it.id}/thumb.webp) center/cover"></div>` : `<div class="tthumb theme-${it.id} ${big ? 'big' : ''}"><div class="tmini"></div></div>`;
  return cardBack(`d-${it.id} prev ${big ? 'big' : ''}`);
}

function profileView() {
  const p = prof();
  const tab = ui.tab;
  let left, right, ribbon;
  if (tab === 'profile') {
    const L = levelInfo(p.xp || 0);
    const pct = p.games ? Math.round((p.wins / p.games) * 100) : 0;
    const v = p.voice === 'f' ? 'f' : 'm';
    const cc = p.cc || avatarInfo(p.avatar || 0).cc;
    const cname = (catalog.COUNTRIES.find(([c]) => c === cc) || [cc, cc])[1];
    ribbon = 'Stats';
    left = `<div class="pv-av"><button class="pv-tile" data-act="m-country" title="Change country">${tileOf({ ...p, cc }, 104)}</button></div>
      <button class="pv-name" data-act="m-name">${esc(myName() || 'New player')} <span class="pen">✎</span></button>
      <div class="pv-lv"><i class="lvstar big">${L.lvl}</i><span class="hxp"><i style="width:${L.pct}%"></i><em>${L.cur} / ${L.need}</em></span></div>
      <button class="btn line sm" data-act="tab" data-t="avatar">Change avatar</button>`;
    const stat = (ic, label, val) => `<div class="st"><span class="st-l">${label}</span><div class="st-v"><i>${ic}</i><b>${val}</b></div></div>`;
    right = `<div class="stgrid">${stat('🎮', 'Games played', p.games || 0)}${stat('🏆', 'Games won', p.wins || 0)}${stat('📈', 'Win rate', pct + '%')}${stat('😵', 'Bhabhi', p.bhabhiCount || 0)}</div>
      <div class="setrow"><span>Thulla voice</span><div class="seg"><button class="${v === 'm' ? 'on' : ''}" data-act="voice" data-v="m">Male</button><button class="${v === 'f' ? 'on' : ''}" data-act="voice" data-v="f">Female</button></div></div>
      <div class="setrow"><span>Country</span><button class="ccbtn" data-act="m-country"><i>${flagEmoji(cc)}</i>${esc(cname)} <b>▾</b></button></div>`;
  } else {
    const kind = tab;
    const list = catalog.KINDS[kind].list;
    const eq = kind === 'avatar' ? String(p.avatar || 0) : kind === 'emote' ? null : String(equipped()[kind]);
    ui.pick ||= {};
    const pickId = ui.pick[kind] ?? eq ?? String(list[0].id);
    const it = list.find((x) => String(x.id) === String(pickId)) || list[0];
    const have = owns(kind, it.id);
    const on = eq !== null && String(it.id) === eq;
    ribbon = ROWS[tab];
    const status = on ? 'In use' : have ? 'Unlocked' : 'Locked';
    const btn = on ? '<button class="btn gray" disabled>Selected</button>'
      : have ? (kind === 'emote' ? '<button class="btn gray" disabled>Owned</button>' : `<button class="btn pri" data-act="use" data-kind="${kind}" data-id="${it.id}">Use</button>`)
      : `<button class="btn cta" data-act="item" data-kind="${kind}" data-id="${it.id}">${priceHTML(it.price)} Buy</button>`;
    const big = kind === 'avatar' ? tileOf({ avatar: it.id, cc: avatarInfo(it.id).cc }, 110) : itemArt(kind, it, true);
    left = `<div class="pv-art k-${kind}">${big}</div><div class="pv-title">${esc(it.name)}</div><div class="pv-status ${have ? 'ok' : ''}">${status}</div>${btn}`;
    right = `<div class="grid g-${kind}">${list.map((x) => {
      const h = owns(kind, x.id);
      const isOn = eq !== null && String(x.id) === eq;
      const isPick = String(x.id) === String(it.id);
      const art = kind === 'avatar' ? tileOf({ avatar: x.id, cc: avatarInfo(x.id).cc }, 58, { flag: false }) : itemArt(kind, x);
      return `<button class="item ${h ? '' : 'locked'} ${isPick ? 'pick' : ''}" data-act="pick" data-kind="${kind}" data-id="${x.id}">${art}
        ${isOn ? '<span class="tick">✓</span>' : ''}${h ? '' : `<span class="lk">${I.lock}</span>`}</button>`;
    }).join('')}</div>`;
  }
  return `
  <div class="pscreen pv2">
    <div class="ptop"><button class="back" data-act="home">${I.back}<span>${tab === 'profile' ? 'Profile' : 'Store'}</span></button>
      <div class="hcur row2"><span class="hpill">${I.coin}<b>${(p.coins || 0).toLocaleString('en-US')}</b></span><span class="hpill">${I.gem}<b>${p.gems || 0}</b></span></div></div>
    <div class="tabs">${TABS.map(([id, label, ic]) => `<button class="tabbtn ${tab === id ? 'on' : ''}" data-act="tab" data-t="${id}">${ic}<span>${label}</span></button>`).join('')}</div>
    <div class="pv-box"><div class="pv-left">${left}</div><div class="pv-right"><div class="ribbon">${ribbon}</div><div class="pv-scroll">${right}</div></div></div>
  </div>`;
}

// ---------- Claim reward popup: har inaam (jeet, spin, level, roadmap) pehle yahan ----------
const REWARD_ICON = { game: '🏆', spin: '🎡', level: '⭐', road: '🎁' };
function rewardView() {
  const list = prof().pending || [];
  if (!list.length || ui.claiming || ui.spin?.spinning || cloudBusy) return '';
  const r0 = ui.room;
  if (ui.screen === 'table' && r0 && r0.status === 'playing') return '';
  if (ui.screen === 'table' && r0?.status === 'finished' && Date.now() < (ui.resultAt || 0) + 2900) return '';
  if (ui.modal && ui.modal !== 'spin') return '';
  const r = list[0];
  return `<div class="overlay reward-ov"><div class="rewardbox">
    <div class="rays"></div>
    <div class="rwicon">${REWARD_ICON[r.kind] || '🎁'}</div>
    <div class="rwtitle">${esc(r.title)}</div>
    <div class="rwamt">${r.coins ? `<span>${I.coin}<b>+${fmt(r.coins)}</b></span>` : ''}${r.gems ? `<span>${I.gem}<b>+${r.gems}</b></span>` : ''}</div>
    <button class="btn pri big green" data-act="claim-reward" data-id="${r.id}">Claim</button>
    ${list.length > 1 ? `<div class="rwmore">${list.length - 1} more reward${list.length > 2 ? 's' : ''} waiting</div>` : ''}
  </div></div>`;
}

async function claimReward(id) {
  if (ui.claiming) return;
  const r = (prof().pending || []).find((x) => String(x.id) === String(id));
  ui.claiming = true;
  flyCoins(!!r?.gems && !r?.coins);
  sfx('coins');
  try {
    await ui.account.claimReward({ id });
    // Turant dikhe, server ka update bhi aa jayega
    if (r && (prof().pending || []).some((x) => x.id === r.id)) ui.profile = { ...prof(), coins: (prof().coins || 0) + (r.coins || 0), gems: (prof().gems || 0) + (r.gems || 0), pending: (prof().pending || []).filter((x) => x.id !== r.id) };
  } catch (e) { toast(e.message); }
  setTimeout(() => { ui.claiming = false; render(); }, 700);
  render();
}

// Coins popup se upar coin pill ki taraf urte hain
function flyCoins(gem) {
  const icon = gem ? I.gem : I.coin;
  for (let i = 0; i < 9; i++) {
    const el = document.createElement('div');
    el.className = 'flycoin';
    el.innerHTML = icon;
    $fx.appendChild(el);
    const dx = (Math.random() - 0.5) * 120;
    el.animate([
      { transform: `translate(400px, 230px) scale(.6)`, opacity: 0 },
      { transform: `translate(${400 + dx}px, ${180 + Math.random() * 40}px) scale(1.2)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${gem ? 690 : 620}px, 24px) scale(.7)`, opacity: 1 },
    ], { duration: 800 + i * 60, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).onfinish = () => el.remove();
  }
}

// Classic: coin tables. Tap = apni table (dost bula sakte hain), Start = online players
function classicView() {
  const p = prof();
  const cards = catalog.BET_TABLES.map((t, i) => {
    const open = catalog.tableUnlocked(p, t.id);
    const wins = p.tw?.[t.id] || 0;
    const win = catalog.betShare(t.fee, 4) + catalog.WIN_BONUS;
    return `<button class="btable ${open ? '' : 'locked'} t${i}" data-act="pick-table" data-t="${t.id}">
      <span class="btname">${esc(t.name)}</span>
      <span class="btfee">${I.coin}<b>${fmt(t.fee)}</b></span>
      <span class="btlbl">Entry</span>
      <span class="btwin">Win up to <b>+${fmt(win)}</b></span>
      ${open ? `<span class="btwins">${wins} win${wins === 1 ? '' : 's'}</span>` : `<span class="btlock">${I.lock}<em>${esc(lockText(t))}</em></span>`}
    </button>`;
  }).join('');
  return `
  <div class="classic">
    <div class="ptop"><button class="back" data-act="home">${I.back}<span>Classic Mode</span></button>
      <span class="pill gempill">${I.coin}<b>${fmt(p.coins || 0)}</b></span>
      <button class="trophypill" data-act="go-roadmap">🏆<b>${p.trophies || 0}</b></button></div>
    <p class="clnote">Everyone pays the entry. The Bhabhi loses it, it is shared between the safe players, and every safe player gets +${catalog.WIN_BONUS} bonus.</p>
    <div class="btables">${cards}</div>
  </div>`;
}

// Roadmap: aik stage mein 5 manzilen, har manzil pe inaam (screenshot jaisa)
function roadmapView() {
  const p = prof();
  const tr = p.trophies || 0;
  const reached = p.road ?? -1;
  const pend = new Set((p.pending || []).filter((x) => x.road !== undefined).map((x) => x.road));
  const cur = catalog.stageIndex(tr);
  const s = ui.roadStage ?? cur;
  const st = catalog.STAGES[s];
  const ms = catalog.ROAD.filter((m) => m.stage === s);
  // Line kahan tak bhari: stage ke shuru se aakhir tak trophies
  const span = st.end - st.at;
  const fill = Math.max(0, Math.min(100, ((tr - st.at) / span) * 100));
  const xs = ms.map((m) => ((m.at - st.at) / span) * 100);
  const boxes = ms.map((m, k) => {
    const done = m.i <= reached && !pend.has(m.i);
    const ready = pend.has(m.i);
    const label = done ? 'Claimed' : ready ? 'Claim!' : `${m.coins ? fmt(m.coins) : ''}`;
    const inner = done ? '<span class="chk">✔</span>'
      : `<span class="gift">🎁</span><span class="rwv">${m.coins ? `${I.coin}${fmt(m.coins)}` : ''}${m.gems ? ` ${I.gem}${m.gems}` : ''}</span>`;
    return `<div class="rm ${done ? 'done' : ready ? 'ready' : 'lock'}" style="left:${xs[k] * 0.9 + 5}%">
      <div class="rmlbl">${done ? 'Claimed' : ready ? 'Claim!' : ''}</div>
      <button class="rmbox" ${ready ? `data-act="road-claim" data-i="${m.i}"` : ''}>${inner}</button>
      <i class="dia ${tr >= m.at ? 'on' : ''}"></i>
      <span class="rmat">🏆<b>${m.at}</b></span></div>`;
  }).join('');
  return `
  <div class="roadmap2">
    <div class="ptop"><button class="back" data-act="home">${I.back}<span>Roadmap</span></button>
      <span class="trophypill big">🏆<b>${tr}</b></span></div>
    <div class="rmhead">
      <button class="rmnav" data-act="road-stage" data-s="${s - 1}" ${s <= 0 ? 'disabled' : ''}>‹</button>
      <div><div class="rmstage">STAGE ${s + 1}</div><div class="rmname">${esc(st.name)}</div></div>
      <button class="rmnav" data-act="road-stage" data-s="${s + 1}" ${s >= catalog.STAGES.length - 1 ? 'disabled' : ''}>›</button>
    </div>
    <div class="rmsub">Earn <b>Trophies</b> by playing games in Classic Mode</div>
    <div class="rmroad"><div class="rmline"><i style="width:${fill * 0.9 + (fill > 0 ? 5 : 0)}%"></i></div>${boxes}</div>
    <div class="rmrules"><span>Win Game <b>+${catalog.TROPHY_WIN}</b> 🏆</span><span>Loss Game <b>−${catalog.TROPHY_LOSS}</b> 🏆</span></div>
  </div>`;
}

// Play with Friends: code se join, ya 2-6 players ki table (5, 6 = Premium Room)
const hasPremium = () => owns('room', 'premium');
function friendsView() {
  const prem = hasPremium();
  const chips = [2, 3, 4, 5, 6].map((n) => {
    const locked = n > catalog.FREE_MAX_PLAYERS && !prem;
    return `<button class="pchip ${n === ui.privateSize ? 'on' : ''} ${locked ? 'locked' : ''}" data-act="psize" data-n="${n}">${n}P${locked ? `<span class="lk">${I.lock}</span>` : ''}</button>`;
  }).join('');
  return `
  <div class="friends">
    <div class="ptop"><button class="back" data-act="home">${I.back}<span>Friends</span></button>
      <span class="pill gempill">${I.gem}<b>${prof().gems || 0}</b></span>
      <button class="premiumbtn ${prem ? 'on' : ''}" data-act="premium">${I.key}<span>Premium Room</span>${prem ? '<i>✓</i>' : ''}</button></div>
    <div class="frcols">
      <div class="frcol">
        <div class="frhead">Enter Room Code</div>
        <input id="code" class="input code" maxlength="6" placeholder="Enter here…" autocapitalize="characters" autocomplete="off" />
        <button class="btn pri big green" data-act="join" ${ui.busy ? 'disabled' : ''}>Join Room</button>
      </div>
      <div class="fror">OR</div>
      <div class="frcol">
        <div class="frhead">Select Players</div>
        <div class="pchips">${chips}</div>
        <button class="btn pri big cta" data-act="private" ${ui.busy ? 'disabled' : ''}>Create Room</button>
        <div class="frnote">${prem ? 'Premium Room: 5 and 6 players unlocked' : '2 to 4 players free · 5 and 6 with Premium Room'}</div>
      </div>
    </div>
  </div>`;
}

async function buyPremium() {
  await act(async () => {
    await getOnline();
    await ui.account.buyItem({ kind: 'room', id: 'premium' });
    ui.modal = null;
    sfx('coins');
    toast('Premium Room unlocked! 5 and 6 player tables are open.');
  });
}

function lobbyView() {
  const r = ui.room;
  const isHost = r.hostUid === ME_ID();
  const n = r.maxPlayers;
  const pub = r.type === 'public';
  // seats table ke gird: neeche beech mein pehla, phir ghadi ki ulti taraf
  const POS = { 2: [[50, 86], [50, 14]], 3: [[50, 86], [14, 40], [86, 40]], 4: [[50, 86], [12, 50], [50, 14], [88, 50]],
    5: [[50, 86], [12, 58], [28, 14], [72, 14], [88, 58]], 6: [[50, 86], [12, 62], [16, 18], [50, 10], [84, 18], [88, 62]] }[n] || [];
  const party = pub && !r.searching; // Classic: Start se pehle
  const seats = POS.map(([x, y], i) => {
    const p = r.players[i];
    if (party && !p) {
      return i === 1 && r.players.length < 2
        ? `<button class="lseat invite" data-act="share" style="left:${x}%;top:${y}%"><div class="av-empty plus">${I.plus}</div><div class="nm">Invite friend</div></button>`
        : `<div class="lseat" style="left:${x}%;top:${y}%"><div class="av-empty q">?</div><div class="nm dim">Online player</div></div>`;
    }
    return p
      ? `<div class="lseat in" style="left:${x}%;top:${y}%">${tileOf(p, 58, {})}<div class="nm">${esc(p.name)}</div>
          ${!pub && p.uid === r.hostUid ? '<span class="hosttag">Host</span>' : ''}${!pub && isHost && p.isBot ? `<button class="rm" data-act="rmbot" data-uid="${esc(p.uid)}">✕</button>` : ''}</div>`
      : `<div class="lseat" style="left:${x}%;top:${y}%"><div class="av-empty ${pub ? 'search' : ''}">${pub ? '<span class="ring2"></span>' : I.plus}</div><div class="nm dim">${pub ? 'Searching…' : 'Open seat'}</div></div>`;
  }).join('');
  const th = themeInfo(equipped().theme);
  return `
  <div class="lobby">
    <div class="ptop"><button class="back" data-act="leave">${I.back}<span>${pub ? 'Classic Mode' : 'Private Table'}</span></button></div>
    <div class="glass lpanel">
      ${party
        ? `<div class="ptitle">${esc(catalog.findTable(r.tableId)?.name || 'Classic')} · ${I.coin}${fmt(r.fee || 0)}</div>
           <p class="note">Entry ${fmt(r.fee || 0)} coins. Play with a friend: tap <b>+</b> to invite. Empty seats fill with online players.</p>
           <div class="row"><button class="btn line sm" data-act="share">${I.share} Invite</button><button class="btn line sm" data-act="copy">${I.copy} ${esc(r.code)}</button></div>
           ${isHost ? `<button class="btn pri big" data-act="search" ${ui.busy ? 'disabled' : ''}>Start</button>` : `<p class="note">Waiting for ${esc(r.players.find((p) => p.uid === r.hostUid)?.name || 'host')} to start…</p>`}`
        : pub
        ? `<div class="ptitle">Finding players</div><div class="mmcount"><b>${r.players.length}</b> / ${n}</div><p class="note">The game starts as soon as the table is full.</p>`
        : `<div class="ptitle">Table code</div><div class="codebig">${esc(r.code)}</div>
           <div class="row"><button class="btn line sm" data-act="copy">${I.copy} Copy</button><button class="btn line sm" data-act="share">${I.share} Invite</button></div>
           <p class="note">Friends can join with this code.</p>
           ${isHost ? `<div class="row"><button class="btn line sm" data-act="addbot" ${r.players.length >= n ? 'disabled' : ''}>${I.plus} Add bot</button><button class="btn pri" data-act="start" ${r.players.length >= 2 ? '' : 'disabled'}>Start game</button></div>` : '<p class="note">Waiting for the host to start…</p>'}`}
    </div>
    <div class="lring"><img class="ltable" src="img/themes/${th.id}/table.webp" alt="">${party ? '' : `<div class="lcount">${r.players.length} / ${n}</div>`}${seats}</div>
  </div>`;
}

// Mute: kisi player ki chat/emotes chhupao, ya sab ki (menu se)
const muted = new Set(JSON.parse(store.get('bt_muted') || '[]'));
let chatOff = store.get('bt_chatoff') === '1';
const isMuted = (uid) => uid !== ME_ID() && (chatOff || muted.has(uid));
function toggleMute(uid) {
  if (muted.has(uid)) muted.delete(uid); else muted.add(uid);
  store.set('bt_muted', JSON.stringify([...muted].slice(-200)));
}
function reactionHTML(react, now, uid) {
  if (!react || now - react.t > 3500 || isMuted(uid)) return '';
  const r = react.r || '';
  if (r[0] === 'e') return `<span class="rbubble emote">${emoteSVG(Number(r.slice(1)))}</span>`;
  if (r[0] === 'c') return `<span class="rbubble chat">${esc(catalog.CHATS[Number(r.slice(1))] || '')}</span>`;
  if (r.startsWith('t:')) return `<span class="rbubble chat">${esc(r.slice(2))}</span>`;
  return '';
}

const ORD = ['1st', '2nd', '3rd', '4th', '5th'];
function placeBadge(uid, g) {
  if (g.bhabhi === uid) return '<span class="pbadge bh">BHABHI</span>';
  const i = g.finished.indexOf(uid);
  if (i < 0) return '';
  return `<span class="pbadge p${Math.min(i + 1, 4)}">${ORD[i]}</span>`;
}

// Main safe ho gaya: poori game dekho ya inaam le ke niklo (top layer mein, table ke patton ke upar)
function claimHTML() {
  const r = ui.room, g = r?.game, myUid = ME_ID();
  if (!g || r.status !== 'playing' || ui.dealing || !g.finished.includes(myUid)) return '';
  const left = (fx.lockUntil || 0) - Date.now();
  if (left > 0) { clearTimeout(claimHTML.t); claimHTML.t = setTimeout(render, left + 50); return ''; }
  const rw = rewardFor(g.finished, null, myUid);
  return `<button class="claimbtn" data-act="leave">${I.coin}<span>+${rw.coins}</span> Claim &amp; Exit</button>`;
}

function seatHTML(uid, pos, g, now) {
  const p = playerOf(uid);
  if (!p || !pos) return '';
  const out = g.finished.includes(uid);
  const turn = g.turn === uid && !ui.dealing;
  const right = pos.x < 300 && pos.y > 120; // baayen wale ki dheri bahar ki taraf (baayen)
  const n = g.counts[uid] || 0;
  // dheri mein utne hi ulte patte jitne bache (zyada se zyada 3), aur sahi ginti
  const backs = ['s1', 's2', 's3'].slice(0, Math.min(3, n)).map((c) => cardBack(c)).join('');
  const cr = g.canRequest;
  const me0 = me();
  const canAsk = cr && cr.by === ME_ID() && cr.to === uid && g.turn === ME_ID() && !g.pendingRequest && !me0?.autoplay && Date.now() >= (fx.lockUntil || 0);
  const ask = canAsk ? `<button class="askbtn ${right ? 'r' : ''}" data-act="ask-cards" title="Ask for cards">+</button>` : '';
  const count = ui.dealing || out || !n ? '' : `<span class="stack ${right ? 'l' : ''}">${backs}<b>${n}</b></span>`;
  return `
    <div class="seat ${pos.y < 100 ? 'top' : ''} ${turn ? 'turn' : ''} ${out ? 'out' : ''} ${g.bhabhi === uid ? 'is-bhabhi' : ''}" style="left:${pos.x}px;top:${pos.y}px" data-act="stats" data-uid="${esc(uid)}">
      ${sayHTML(uid, now) || reactionHTML(ui.room.reactions?.[uid], now, uid)}
      ${ui.escapes[uid] > now ? '<span class="escape">Safe!</span>' : ''}
      ${tileOf(p, 64, { ring: turn })}
      ${placeBadge(uid, g)}
      <div class="nm">${esc(p.name)}${p.autoplay && !p.isBot ? ' · auto' : ''}</div>
      ${count}${ask}
    </div>`;
}

function tableView() {
  const r = ui.room;
  const g = r.game;
  const myUid = ME_ID();
  const now = Date.now();
  const { others, map } = seatMap();
  const mine = me();
  const myTurn = g.turn === myUid && r.status === 'playing' && !ui.dealing;
  const hand = ui.dealing ? [] : myHand();
  const legal = myTurn && !ui.pending ? legalCards({ ...g, hands: { [myUid]: ui.serverHand } }, myUid) : [];
  ui.handSpec = hand.map((c, i) => {
    const cls = ['h', legal.includes(c) ? 'ok' : myTurn ? 'no' : '', ui.selected === c ? 'sel' : '', ui.fanIn ? 'fan' : '', ui.marked?.has(c) ? 'mark' : ''].join(' ');
    return { c, html: cardFace(c, cls, `data-card="${c}" style="left:${HAND.x - CARD_W / 2}px;top:${HAND.y - CARD_H / 2}px;z-index:${i + 1};--r:${(handAngle(i, hand.length) * 180) / Math.PI}deg;--d:${i * 18}ms"`) };
  });

  // Baari sirf avatar ke gird chalti line se dikhti hai. Text sirf autoplay ke liye.
  let status = '';
  if (r.status === 'playing' && !ui.dealing && mine?.autoplay && !mine.isBot && !g.finished.includes(myUid)) {
    status = `<div class="status warn">Autoplay is on <button class="btn pri xs" data-act="resume">Take back</button></div>`;
  }
  const pr = g.pendingRequest, cr = g.canRequest;
  if (r.status === 'playing' && !ui.dealing) {
    if (pr && pr.to === myUid) {
      const from = playerOf(pr.from)?.name || '';
      status += `<div class="reqbox"><b>${esc(from)}</b> needs your cards<div class="row"><button class="btn sm reqno" data-act="give-cards" data-yes="0">No, sorry</button><button class="btn pri sm" data-act="give-cards" data-yes="1">Yeah sure</button></div><span class="secs"></span></div>`;
    }
  }

  const led = g.ledSuit && !ui.dealing ? `<div class="led ${g.ledSuit === 'H' || g.ledSuit === 'D' ? 'red' : ''}">${SUIT_SYMBOL[g.ledSuit]}</div>` : '';
  const pile = g.discarded > 0 && !ui.dealing
    ? `<div class="pile" style="left:${DISCARD.x}px;top:${DISCARD.y}px">${cardBack('p1')}${g.discarded > 8 ? cardBack('p2') : ''}${g.discarded > 20 ? cardBack('p3') : ''}</div>` : '';
  const th = themeInfo(equipped().theme);
  const tableArt = th.img
    ? `<div class="scene" style="background-image:url(img/themes/${th.id}/scene.webp)"></div><img class="tableimg t-${th.id}" src="img/themes/${th.id}/table.webp" alt="">`
    : '<div class="tbl"><div class="mono">Thulla King</div></div>';
  return {
    table: `${tableArt}${pile}${led}`,
    seats: others.map((u) => seatHTML(u, map[u], g, now)).join(''),
    me: `<div class="seat meseat ${myTurn ? 'turn' : ''}" style="left:${ME_SEAT.x}px;top:${ME_SEAT.y}px" data-act="stats" data-uid="${esc(myUid)}">
        ${sayHTML(myUid, now) || reactionHTML(r.reactions?.[myUid], now, myUid)}
        ${ui.escapes[myUid] > now ? '<span class="escape">You are safe!</span>' : ''}
        ${placeBadge(myUid, g)}${tileOf(mine, 64, { ring: myTurn })}${ui.dealing || g.finished.includes(myUid) || !g.counts[myUid] ? '' : `<span class="stack">${['s1', 's2', 's3'].slice(0, Math.min(3, g.counts[myUid])).map((c) => cardBack(c)).join('')}<b>${g.counts[myUid]}</b></span>`}
        <div class="nm">${esc(mine?.name)}</div></div>`,
    status,
    hand: '<div class="hand"></div>',
    hud: `<div class="roompill">${r.type === 'offline' ? 'PRACTICE' : 'TABLE ' + esc(r.code)} · ROUND ${r.round}</div>
      <button class="gbtn menubtn2" data-act="menu">${I.menu}</button>
      <button class="gbtn sortbtn2" data-act="sort">Sort</button>
      <button class="gbtn chatbtn2" data-act="react" title="Chat"><svg viewBox="0 0 24 24" class="ic"><path d="M4 4h16a2 2 0 012 2v9a2 2 0 01-2 2h-9l-5 4v-4H4a2 2 0 01-2-2V6a2 2 0 012-2z" fill="#fff" stroke="#6b3a00" stroke-width="1.6"/><circle cx="8" cy="10.5" r="1.4" fill="#6b3a00"/><circle cx="12" cy="10.5" r="1.4" fill="#6b3a00"/><circle cx="16" cy="10.5" r="1.4" fill="#6b3a00"/></svg></button>`,
  };
}

function reactPanel() {
  const tab = ui.react;
  const body = tab === 'e'
    ? `<div class="emgrid">${catalog.EMOTES.map((e) => `<button class="${owns('emote', e.id) ? '' : 'locked'}" data-act="send" data-r="e${e.id}">${emoteSVG(e.id)}${owns('emote', e.id) ? '' : `<span class="lk">${I.lock}</span>`}</button>`).join('')}</div>`
    : `<div class="chatwrite"><input id="chatmsg" class="input" maxlength="${catalog.CUSTOM_MAX}" placeholder="Type a message…" autocomplete="off" /><button class="btn pri sm" data-act="send-custom">Send</button></div>
       <div class="chatlist">${catalog.CHATS.map((c, i) => `<button data-act="send" data-r="c${i}">${esc(c)}</button>`).join('')}</div>`;
  return `<div class="glass reactpanel"><div class="seg"><button class="${tab === 'e' ? 'on' : ''}" data-act="rtab" data-t="e">Emotes</button><button class="${tab === 'c' ? 'on' : ''}" data-act="rtab" data-t="c">Quick chat</button></div>${body}</div>`;
}

function resultView() {
  const r = ui.room;
  const res = r.result || { finished: [], bhabhi: null, rewards: {}, xp: {} };
  const isHost = r.hostUid === ME_ID() || r.type === 'offline';
  const bh = res.bhabhi ? playerOf(res.bhabhi) : null;
  const meBh = res.bhabhi === ME_ID();
  const medal = ['gold', 'silver', 'bronze'];
  const rows = res.finished.map((u, i) => {
    const p = playerOf(u);
    return `<li class="${u === ME_ID() ? 'mine' : ''}" style="--d:${300 + i * 120}ms"><span class="rk ${medal[i] || ''}">${i + 1}</span>${tileOf(p, 34, { flag: false })}<span class="rn">${esc(p?.name)}${u === ME_ID() ? ' <em>(you)</em>' : ''}</span>
      <span class="rx">+${res.xp?.[u] || 0} XP${res.trophies ? ` · 🏆+${res.trophies[u] || 0}` : ''}</span><span class="rc">${I.coin}<b class="countup" data-to="${res.rewards[u] || 0}">+${res.rewards[u] || 0}</b></span></li>`;
  }).join('') + (res.bhabhi && res.fee ? (() => {
    const p = playerOf(res.bhabhi);
    return `<li class="bhrow ${res.bhabhi === ME_ID() ? 'mine' : ''}" style="--d:${300 + res.finished.length * 120}ms"><span class="rk bh">B</span>${tileOf(p, 34, { flag: false })}<span class="rn">${esc(p?.name)}${res.bhabhi === ME_ID() ? ' <em>(you)</em>' : ''}</span>
      <span class="rx">🏆${res.trophies?.[res.bhabhi] || 0}</span><span class="rc neg">${I.coin}<b>−${fmt(res.fee)}</b></span></li>`;
  })() : '');
  const classicRes = r.type === 'public';
  const title = meBh ? 'Oye hoye! You are the Bhabhi' : res.finished[0] === ME_ID() ? 'You won!' : 'Round over';
  return `
  <div class="overlay result-ov ${meBh ? 'lost' : 'won'}">
    ${meBh ? '' : '<div class="confetti">' + Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 7) * 120}ms;--c:${['#ffc21a', '#ff4d5e', '#2f8ff0', '#3eaa1a', '#a66cff'][i % 5]};--r:${(i * 53) % 360}deg"></i>`).join('') + '</div>'}
    <div class="glass result">
      <div class="ptitle">${title}</div>
      <div class="rbody">
        <div class="bh-col">
          ${bh ? `<div class="bh-av">${tileOf(bh, 96, { flag: false })}<span class="bh-tag">BHABHI!</span></div><div class="bh-line">${meBh ? 'Better luck next time' : esc(bh.name) + ' is the Bhabhi'}</div>`
               : '<div class="bh-line">Everyone got out together.<br>No Bhabhi this round!</div>'}
        </div>
        <div class="rank-col">
          <ol class="ranks">${rows}</ol>
          <div class="row">${classicRes ? `<button class="btn pri" data-act="again-classic">${I.again} Play again</button>` : isHost ? `<button class="btn pri" data-act="rematch">${I.again} Play again</button>` : '<span class="note">Waiting for the host…</span>'}<button class="btn line" data-act="leave">Home</button></div>
        </div>
      </div>
    </div>
  </div>`;
}

function spinView() {
  const p = prof();
  const next = (p.lastSpin || 0) + catalog.SPIN_COOLDOWN_MS;
  const ready = Date.now() >= next;
  const segs = catalog.SPIN.map((s, i) => {
    const a0 = ((i * 45 - 90) * Math.PI) / 180;
    const a1 = (((i + 1) * 45 - 90) * Math.PI) / 180;
    const R = 100;
    const path = `M0 0L${R * Math.cos(a0)} ${R * Math.sin(a0)}A${R} ${R} 0 0 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)}Z`;
    return `<path d="${path}" fill="${['#2f8ff0', '#ffb81a', '#ff5a7a', '#3eaa1a'][i % 4]}" stroke="#fff" stroke-width="2"/>
      <g transform="rotate(${i * 45 + 22.5})"><g transform="translate(-10 -86)">${(s.gems ? I.gem : I.coin).replace('class="ic', 'width="20" height="20" style="width:20px;height:20px" class="ic')}</g>
      <text y="-50" text-anchor="middle" class="seglbl">${s.gems || s.coins}</text></g>`;
  }).join('');
  const prize = ui.spin.prize;
  return `
  <div class="overlay" data-act="close-bg">
    <div class="spinbox">
      <button class="xbtn" data-act="close">${I.close}</button>
      <div class="wheelwrap">
        <svg class="wheel" viewBox="-112 -112 224 224" style="transform:rotate(${ui.spin.rot}deg)">
          <circle r="111" fill="#1f2a44"/><circle r="103" fill="#fff"/>${segs}
          ${Array.from({ length: 16 }, (_, i) => `<circle cx="${107 * Math.cos((i * Math.PI) / 8)}" cy="${107 * Math.sin((i * Math.PI) / 8)}" r="2.6" fill="#ffe680"/>`).join('')}
        </svg>
        <div class="pointer"></div>
        <button class="spincenter" data-act="do-spin" ${ready && !ui.spin.spinning ? '' : 'disabled'}>SPIN</button>
      </div>
      <div class="glass spininfo">
        <div class="spintitle gold">Lucky Spin</div>
        <p>A free spin every 8 hours</p>
        <div class="maxp">Top prizes <span class="chip">${I.coin}1,000</span><span class="chip">${I.gem}5</span></div>
        ${prize ? `<div class="won">You won ${prize.coins ? `${I.coin}${prize.coins}` : `${I.gem}${prize.gems}`}</div>` : ''}
        ${ui.spin.spinning ? '<div class="nextspin">Spinning…</div>' : ready ? '<button class="btn pri" data-act="do-spin">Spin now</button>' : `<div class="nextspin">Next spin in <b class="spincd" data-at="${next}">${countdown(next)}</b></div>`}
      </div>
    </div>
  </div>`;
}

function modalView() {
  const m = ui.modal;
  if (!m) return '';
  if (m === 'spin') return spinView();
  const wrap = (title, body, cls = '') => `<div class="overlay" data-act="close-bg"><div class="glass modal ${cls}"><button class="xbtn" data-act="close">${I.close}</button><div class="ptitle">${title}</div><div class="mbody">${body}</div></div></div>`;
  if (m === 'country') {
    const cur = prof().cc || avatarInfo(prof().avatar || 0).cc;
    return wrap('Choose your country', `<div class="ccgrid">${catalog.COUNTRIES.map(([c, n]) => `<button class="${c === cur ? 'on' : ''}" data-act="set-cc" data-cc="${c}"><i>${flagEmoji(c)}</i><span>${esc(n)}</span></button>`).join('')}</div>`, 'wide');
  }
  if (m === 'terms') {
    return `<div class="overlay"><div class="glass modal termsbox"><div class="ptitle">Welcome to Thulla King</div><div class="mbody">
      <p class="note">Before you play, please read and accept our rules. Be respectful at the table: no abuse, hate, sexual content, spam or cheating. You can block and report any player.</p>
      <p class="links"><a href="#" data-act="open-terms">Terms of Use</a> · <a href="#" data-act="open-privacy">Privacy Policy</a></p>
      <label class="agree"><input type="checkbox" id="agree"> I am 13 or older and I agree to the Terms of Use and Privacy Policy</label>
      <button class="btn pri wide" data-act="accept-terms">Continue</button></div></div></div>`;
  }
  if (m === 'delete') return wrap('Delete account', `<p class="note">This permanently deletes your profile, coins, gems, keys, trophies, items and stats from our server and this phone. It cannot be undone.</p>
    <button class="btn pri wide danger" data-act="delete-account" ${ui.busy ? 'disabled' : ''}>Delete my account forever</button><button class="btn line wide" data-act="close">Cancel</button>`);
  if (m === 'name') return wrap('Choose your name', `<input id="name" class="input" maxlength="16" placeholder="Your name" value="${esc(myName())}" /><button class="btn pri wide" data-act="save-name">Continue</button>`);
  if (m === 'private') return wrap('Private Table', `<p class="note">How many seats?</p><div class="chips">${[2, 3, 4, 5, 6].map((n) => `<button class="chipbtn ${n === ui.privateSize ? 'on' : ''}" data-act="psize" data-n="${n}">${n}</button>`).join('')}</div><button class="btn pri wide" data-act="private">Create table</button>`);
  if (m === 'premium') {
    const prem = hasPremium();
    const price = catalog.ROOMS[0].price.gems;
    return wrap('Premium Room', prem
      ? `<p class="note">Premium Room is unlocked. Create tables for 5 or 6 players any time.</p><button class="btn pri wide" data-act="close">Great</button>`
      : `<p class="note">Play with 5 or 6 players at one table. Unlock once, use forever.</p><div class="premprice">${I.gem}<b>${price}</b></div><button class="btn pri wide cta" data-act="buy-premium" ${ui.busy ? 'disabled' : ''}>Unlock for ${price} gems</button><p class="note">You have ${prof().gems || 0} gems. Win more from the Lucky Spin.</p>`);
  }
  if (m === 'join') return wrap('Join Table', `<input id="code" class="input code" maxlength="6" placeholder="ABC123" autocapitalize="characters" /><button class="btn pri wide" data-act="join">Join</button>`);
  if (m === 'friends') return wrap('Play with Friends', `<p class="note">Make a private table and share the code, or join a friend's table.</p><div class="row"><button class="btn pri" data-act="m-private">Create table</button><button class="btn line" data-act="m-join">Join with code</button></div>`);
  if (m === 'offline') return wrap('Play with Bots', `<p class="note">How many bots?</p><div class="chips">${[1, 2, 3, 4, 5].map((n) => `<button class="chipbtn ${n === ui.offlineBots ? 'on' : ''}" data-act="bots" data-n="${n}">${n}</button>`).join('')}</div><button class="btn pri wide" data-act="offline">Deal the cards</button>`);
  if (m === 'rules') return wrap('How to play', `<ol class="rules">
      <li>All 52 cards are dealt out evenly.</li>
      <li>Whoever holds the <b>♠ Ace</b> leads the first trick with it.</li>
      <li>Everyone must follow the suit that was led, if they can.</li>
      <li>If you can't follow suit, play any card. That's a <b>Thulla</b>: the trick stops, and whoever played the highest card of the led suit picks up the whole pile and leads next.</li>
      <li>No Thulla in the very first trick.</li>
      <li>If everyone follows suit, the cards are cleared away and the highest card leads next.</li>
      <li>Run out of cards and you're safe. The last player left holding cards is the <b>Bhabhi</b>.</li></ol>`, 'wide');
  if (m.type === 'buy') {
    const item = catalog.findItem(m.kind, m.id);
    const cur = item.price.gems ? 'gems' : 'coins';
    const enough = (prof()[cur] || 0) >= (item.price.gems || item.price.coins);
    return wrap(esc(item.name), `<div class="buyrow">${itemArt(m.kind, item, true)}<div><div class="bigprice">${priceHTML(item.price)}</div>${enough ? '<p class="note">It will be equipped right away.</p>' : `<p class="note">Not enough ${cur}. Win games and use the Lucky Spin to earn more.</p>`}</div></div>
      <button class="btn pri wide" data-act="buy" ${enough ? '' : 'disabled'}>Buy</button>`);
  }
  if (m.type === 'stats') {
    const isMe = m.uid === ME_ID();
    const p = playerOf(m.uid) || (isMe ? { ...prof(), name: myName() } : null);
    if (!p) return '';
    const L = levelInfo(p.xp || 0);
    const pct = p.games ? Math.round((p.wins / p.games) * 100) : 0;
    return wrap(esc(p.name), `<div class="buyrow">${avatarHTML(p.avatar, p.name, 92)}<div class="sc">
        <div class="lvline"><span>Level ${L.lvl}</span><span class="xpbar"><i style="width:${L.pct}%"></i></span></div>
        <span class="chip">${I.coin}${(p.coins || 0).toLocaleString('en-US')}</span>
        <div class="stats4 sm"><div><b>${p.games || 0}</b><span>Games</span></div><div><b>${p.wins || 0}</b><span>Wins</span></div><div><b>${pct}%</b><span>Win rate</span></div><div><b>${p.bhabhiCount || 0}</b><span>Bhabhi</span></div></div>
        ${p.isBot ? '<p class="note">Computer player</p>' : ''}
        ${!isMe && ui.room ? `<div class="row modrow"><button class="btn ${muted.has(m.uid) ? 'pri' : 'line'} sm" data-act="mute" data-uid="${esc(m.uid)}">${muted.has(m.uid) ? I.soundOn + ' Unblock' : I.soundOff + ' Block'}</button>${p.isBot ? '' : `<button class="btn line sm danger" data-act="m-report" data-uid="${esc(m.uid)}">⚑ Report</button>`}</div>
          <p class="note">Block hides this player's chat and emotes for you.</p>` : ''}</div></div>`);
  }
  if (m.type === 'report') {
    const p = playerOf(m.uid);
    const reasons = [['chat', 'Abusive or offensive chat'], ['name', 'Offensive name'], ['cheating', 'Cheating or unfair play'], ['other', 'Something else']];
    return wrap(`Report ${esc(p?.name || 'player')}`, `<p class="note">Our team reviews every report. Players reported by several people lose chat or get their name reset.</p>
      <div class="reasons">${reasons.map(([id, label]) => `<button class="btn line wide" data-act="report" data-uid="${esc(m.uid)}" data-r="${id}">${label}</button>`).join('')}</div>`);
  }
  return '';
}

// ---------- render ----------
const cache = { view: {}, top: {} };
function patch(root, key, parts, screen) {
  if (root.dataset.screen !== screen) {
    root.dataset.screen = screen;
    root.innerHTML = Object.keys(parts).map((k) => `<div data-part="${k}" class="part part-${k}"></div>`).join('');
    cache[key] = {};
  }
  for (const [k, html] of Object.entries(parts)) {
    if (cache[key][k] === html) continue;
    cache[key][k] = html;
    const el = root.querySelector(`[data-part="${k}"]`);
    if (el) el.innerHTML = html;
  }
}

// Haath ke patte: sirf jo badla wohi update karo (poora haath dobara banane se phone atakta hai)
const tpl = document.createElement('template');
function syncHand() {
  const host = $view.querySelector('.hand');
  if (!host) return;
  const spec = ui.handSpec || [];
  const have = new Map([...host.children].map((el) => [el.dataset.card, el]));
  const keep = new Set();
  for (const { c, html } of spec) {
    keep.add(c);
    const el = have.get(c);
    if (el && el.dataset.h === html) continue;
    tpl.innerHTML = html;
    const fresh = tpl.content.firstElementChild;
    fresh.dataset.h = html;
    if (!el) { host.appendChild(fresh); continue; }
    el.className = fresh.className;
    el.setAttribute('style', fresh.getAttribute('style'));
    el.dataset.h = html;
  }
  for (const [c, el] of have) if (!keep.has(c)) el.remove();
}

function screenOf() {
  const s0 = ui.screen;
  if (s0 === 'lobby' && ui.room) return 'lobby';
  if (s0 === 'table' && ui.room?.game) return 'table';
  if (s0 === 'profile') return 'profile';
  if (s0 === 'friends') return 'friends';
  if (s0 === 'classic') return 'classic';
  if (s0 === 'roadmap') return 'roadmap';
  return 'home';
}

function render() {
  const want = screenOf();
  if (shownScreen === null) { shownScreen = want; playMusic(want === 'table' ? 'table' : 'home'); renderNow(); openClouds(); return; }
  if (want !== shownScreen) {
    if (cloudBusy) return;
    cloudBusy = true;
    $clouds.classList.add('closed');
    sfx('clouds');
    playMusic(want === 'table' ? 'table' : 'home');
    setTimeout(() => { shownScreen = screenOf(); cloudBusy = false; renderNow(); openClouds(); }, CLOSE_MS);
    return;
  }
  if (cloudBusy) return;
  renderNow();
}

function renderNow() {
  let screen = ui.screen;
  let parts;
  if (screen === 'lobby' && ui.room) parts = { main: lobbyView() };
  else if (screen === 'table' && ui.room?.game) parts = tableView();
  else if (screen === 'profile') parts = { main: profileView() };
  else if (screen === 'friends') parts = { main: friendsView() };
  else if (screen === 'classic') parts = { main: classicView() };
  else if (screen === 'roadmap') parts = { main: roadmapView() };
  else { screen = 'home'; parts = { main: homeView() }; }
  $stage.dataset.screen = screen;
  $app.dataset.screen = screen;
  patch($view, 'view', parts, screen);
  if (screen === 'table') syncHand();
  patch($top, 'top', {
    pop: (ui.menu && (screen === 'home' || screen === 'table') ? menuView(screen === 'table') : '') + (ui.react && screen === 'table' ? reactPanel() : ''),
    result: screen === 'table' && ui.room.status === 'finished' ? resultView() : '',
    claim: screen === 'table' ? claimHTML() : '',
    modal: modalView(),
    reward: rewardView(),
    busy: ui.busy ? '<div class="busy"><div class="spin"></div></div>' : '',
  }, 'top');
  updateTimers();
}

function updateTimers() {
  const r = ui.room;
  if (ui.screen === 'table' && r?.turnDeadline) {
    const remaining = Math.max(0, r.turnDeadline - Date.now());
    const pct = Math.min(100, (remaining / TURN_MS) * 100);
    $view.querySelectorAll('.tring').forEach((c) => { c.style.strokeDashoffset = String(100 - pct); c.classList.toggle('hurry', remaining < 6000); });
    $view.querySelectorAll('.secs').forEach((el) => (el.textContent = Math.ceil(remaining / 1000) + 's'));
  }
  document.querySelectorAll('.spincd').forEach((el) => (el.textContent = countdown(Number(el.dataset.at))));
}
setInterval(updateTimers, 250);
setInterval(() => { if (ui.screen === 'home' && !ui.modal) render(); }, 30_000);

// ---------- events ----------
$stage.addEventListener('pointerdown', unlockAudio, { passive: true });
$stage.addEventListener('input', (e) => { if (e.target.id === 'code') e.target.value = e.target.value.toUpperCase(); });
function sendCustom() {
  const input = document.getElementById('chatmsg');
  const t = catalog.cleanCustom(input?.value);
  if (!t) { toast(input?.value?.trim() ? 'That message is not allowed' : 'Type a message first'); return; }
  ui.react = false;
  render();
  ui.api.sendReaction({ roomId: ui.roomId, r: 't:' + t }).catch((err) => toast(err.message));
}
$stage.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'chatmsg') return sendCustom();
  if (e.target.id === 'code') joinByCode();
  if (e.target.id === 'name') saveName();
});
$stage.addEventListener('click', (e) => {
  const cardEl = e.target.closest('[data-card]');
  if (cardEl) return tapCard(cardEl.dataset.card);
  const el = e.target.closest('[data-act]');
  if (!el && e.target.closest('.reactpanel')) return; // chat likhte waqt panel band na ho
  if (!el || el.disabled) {
    let changed = false;
    if (ui.selected) { ui.selected = null; changed = true; }
    if (ui.menu) { ui.menu = false; changed = true; }
    if (ui.react) { ui.react = false; changed = true; }
    if (changed) render();
    return;
  }
  const a = el.dataset.act;
  if (!['sort', 'send', 'soon', 'do-spin', 'stats'].includes(a) && el.tagName === 'BUTTON') sfx('click');
  if (a !== 'menu' && ui.menu && !el.closest('.dropdown')) { ui.menu = false; }
  const rid = { roomId: ui.roomId };
  const needOnline = () => { if (!isConfigured()) { toast('Online play unlocks once the server is set up. Try Play with Bots for now.'); return true; } return false; };
  switch (a) {
    case 'quick': if (needOnline()) return; ui.screen = 'classic'; return render();
    case 'pick-table': return quickMatch(el.dataset.t);
    case 'go-roadmap': ui.screen = 'roadmap'; ui.roadStage = null; return render();
    case 'claim-reward': return claimReward(el.dataset.id);
    case 'road-claim': { const pr = (prof().pending || []).find((x) => x.road === Number(el.dataset.i)); if (pr) return claimReward(pr.id); return; }
    case 'road-stage': ui.roadStage = Number(el.dataset.s); sfx('pop'); return render();
    case 'again-classic': { const t = ui.room?.tableId || ui.lastTable; leaveQuiet(); return quickMatch(t, true); }
    case 'm-private': if (needOnline()) return; ui.modal = 'private'; return render();
    case 'm-join': if (needOnline()) return; ui.modal = 'join'; render(); return setTimeout(() => document.getElementById('code')?.focus(), 60);
    case 'm-offline': ui.modal = 'offline'; return render();
    case 'm-friends': ui.screen = 'friends'; ui.modal = null; if (ui.privateSize > catalog.FREE_MAX_PLAYERS && !hasPremium()) ui.privateSize = 4; return render();
    case 'premium': ui.modal = 'premium'; return render();
    case 'buy-premium': if (needOnline()) return; return buyPremium();
    case 'soon': sfx('pop'); return toast(`${el.dataset.what} is coming soon`, 1500);
    case 'invite': {
      const text = 'Play Thulla King with me! The Bhabhi card game.';
      if (navigator.share) navigator.share({ text }).catch(() => {});
      else navigator.clipboard?.writeText(text).then(() => toast('Invite text copied'), () => {});
      return;
    }
    case 'm-rules': ui.menu = false; ui.modal = 'rules'; return render();
    case 'menu': ui.menu = !ui.menu; ui.react = false; return render();
    case 'go-profile': ui.screen = 'profile'; ui.tab = 'profile'; return render();
    case 'go-store': ui.screen = 'profile'; ui.tab = 'avatar'; return render();
    case 'voice': return setVoice(el.dataset.v);
    case 'home': ui.screen = 'home'; return render();
    case 'tab': ui.tab = el.dataset.t; return render();
    case 'item': return storeTap(el.dataset.kind, el.dataset.id);
    case 'pick': (ui.pick ||= {})[el.dataset.kind] = el.dataset.id; sfx('pop'); return render();
    case 'use': return storeTap(el.dataset.kind, el.dataset.id);
    case 'm-name': ui.modal = 'name'; render(); return setTimeout(() => document.getElementById('name')?.focus(), 60);
    case 'm-country': ui.modal = 'country'; return render();
    case 'set-cc': return setCountry(el.dataset.cc);
    case 'buy': return confirmBuy();
    case 'spin': ui.spin.prize = null; ui.modal = 'spin'; return render();
    case 'do-spin': return doSpin();
    case 'close': if (ui.spin.spinning) return; ui.modal = null; return render();
    case 'close-bg': if (e.target === el && !ui.spin.spinning && ui.modal !== 'terms') { ui.modal = null; render(); } return;
    case 'save-name': return saveName();
    case 'psize': {
      const n = Number(el.dataset.n);
      if (n > catalog.FREE_MAX_PLAYERS && !hasPremium()) { ui.modal = 'premium'; return render(); }
      ui.privateSize = n;
      const code = document.getElementById('code')?.value; render();
      if (code) { const c = document.getElementById('code'); if (c) c.value = code; }
      return;
    }
    case 'bots': ui.offlineBots = Number(el.dataset.n); return render();
    case 'private': if (needOnline()) return; ui.modal = null; return createPrivate();
    case 'join': if (needOnline()) return; return joinByCode();
    case 'offline': ui.modal = null; return playOffline();
    case 'sound': setSound(!soundOn()); unlockAudio(); sfx('pop'); return render();
    case 'mute': toggleMute(el.dataset.uid); toast(muted.has(el.dataset.uid) ? 'Player blocked. You will not see their chat or emotes.' : 'Player unblocked', 1800); return render();
    case 'm-report': ui.modal = { type: 'report', uid: el.dataset.uid }; return render();
    case 'report': return reportPlayer(el.dataset.uid, el.dataset.r);
    case 'open-terms': e.preventDefault?.(); return openPage('terms.html');
    case 'open-privacy': e.preventDefault?.(); return openPage('privacy.html');
    case 'accept-terms': {
      if (!document.getElementById('agree')?.checked) { sfx('pop'); return toast('Please tick the box to agree first'); }
      store.set('tk_terms_v1', String(Date.now()));
      ui.modal = null;
      if (ui.account?.mode === 'online') ui.account.saveProfile({ name: myName() || undefined, terms: true }).catch(() => {});
      return render();
    }
    case 'm-delete': ui.menu = false; ui.modal = 'delete'; return render();
    case 'delete-account': return deleteAccount();
    case 'chatoff': chatOff = !chatOff; store.set('bt_chatoff', chatOff ? '1' : '0'); toast(chatOff ? 'Player chat is off' : 'Player chat is on', 1400); return render();
    case 'music': setMusic(!musicEnabled()); return render();
    case 'leave': return leave();
    case 'search': return searchMatch();
    case 'share': return shareCode();
    case 'copy': navigator.clipboard?.writeText(ui.room.code).then(() => toast('Code copied'), () => toast('Code: ' + ui.room.code)); return;
    case 'addbot': return act(() => ui.api.addBot(rid));
    case 'rmbot': return act(() => ui.api.removeBot({ ...rid, botUid: el.dataset.uid }));
    case 'start': return act(() => ui.api.startGame(rid));
    case 'rematch': return act(() => ui.api.rematch(rid));
    case 'resume': return act(() => ui.api.resumeControl(rid));
    case 'ask-cards': return act(() => ui.api.requestCards(rid));
    case 'give-cards': return act(() => ui.api.respondRequest({ ...rid, accept: el.dataset.yes === '1' }));
    case 'stats': ui.modal = { type: 'stats', uid: el.dataset.uid }; return render();
    case 'sort': sortHandNow(); sfx('pop'); return render();
    case 'react': ui.react = ui.react ? false : 'e'; ui.menu = false; return render();
    case 'rtab': ui.react = el.dataset.t; return render();
    case 'send-custom': return sendCustom();
    case 'send': {
      const r = el.dataset.r;
      if (r[0] === 'e' && !owns('emote', Number(r.slice(1)))) { ui.react = false; toast('Unlock this emote in the Store'); return render(); }
      ui.react = false;
      render();
      return ui.api.sendReaction({ ...rid, r }).catch((err) => toast(err.message));
    }
  }
});

// ---------- Terms, report, delete account (Google Play policy) ----------
const termsOk = () => !!store.get('tk_terms_v1');
function openPage(file) {
  const base = SERVER_URL ? SERVER_URL.replace(/\/+$/, '') + '/' : './';
  window.open(base + file, '_blank');
}
async function reportPlayer(uid, reason) {
  const last = ui.room?.reactions?.[uid]?.r || '';
  await act(async () => {
    if (ui.api?.mode === 'online') await ui.api.reportPlayer({ uid, reason, roomId: ui.roomId, text: last.startsWith('t:') ? last.slice(2) : '' });
    if (!muted.has(uid)) toggleMute(uid);
    ui.modal = null;
    toast('Thanks, report sent. This player is now blocked for you.', 2600);
  });
}
async function deleteAccount() {
  await act(async () => {
    if (isConfigured()) {
      const api = await getOnline();
      await api.deleteAccount({ roomId: ui.roomId || undefined });
      api.forget?.();
    }
    leaveSubs();
    for (const k of ['bt_profile_v2', 'bt_name', 'bt_room', 'bt_muted', 'bt_chatoff', 'tk_terms_v1']) store.del(k);
    toast('Your account has been deleted', 2500);
    setTimeout(() => location.reload(), 1500);
  });
}

// Android ka back button: band karne ki bajaye pichli jagah
let backArmed = 0;
try {
  CapApp.addListener('backButton', () => {
    if (ui.modal === 'terms') return;
    if (ui.modal && ui.modal !== 'spin' || (ui.modal === 'spin' && !ui.spin.spinning)) { ui.modal = null; return render(); }
    if (ui.menu || ui.react) { ui.menu = false; ui.react = false; return render(); }
    if (ui.screen === 'table' || ui.screen === 'lobby') return leave();
    if (ui.screen !== 'home') { ui.screen = 'home'; return render(); }
    if (backArmed > Date.now()) return CapApp.exitApp();
    backArmed = Date.now() + 2000;
    toast('Press back again to exit', 2000);
  });
} catch {}

// ---------- boot ----------
offlineAccount.watchProfile((p) => { if (ui.account === offlineAccount) setProfile(p); });
applyDeck();
(async function boot() {
  if (!termsOk()) ui.modal = 'terms';
  render();
  if (!isConfigured()) return;
  try {
    const api = await getOnline();
    const saved = store.get('bt_room');
    if (saved) { enterRoom(api, saved); api.resumeControl({ roomId: saved }).catch(() => {}); }
  } catch {
    store.del('bt_room');
  }
})();
