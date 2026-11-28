// Store catalog. Server and app both read this file, so prices live in one place.
// price: { coins } or { gems }. No price means free.

// Avatars: 3D character portraits (app/public/img/avatars/NN.webp).
// g = gender (default "Thulla!" voice), cc = country code for the flag badge, bg = frame background colour.
export const AVATARS = [
  { id: 0, file: '01', name: 'Hamza', g: 'm', cc: 'PK', bg: '#3d9bff' },
  { id: 1, file: '02', name: 'Zara', g: 'f', cc: 'PK', bg: '#ff8fb0' },
  { id: 2, file: '03', name: 'Ali', g: 'm', cc: 'PK', bg: '#8a6cff' },
  { id: 3, file: '04', name: 'Mehak', g: 'f', cc: 'PK', bg: '#2cc5b0' },
  { id: 4, file: '05', name: 'Priya', g: 'f', cc: 'IN', bg: '#ff7a5c' },
  { id: 5, file: '06', name: 'Rafi', g: 'm', cc: 'BD', bg: '#4cb3ff' },
  { id: 6, file: '07', name: 'Khalid', g: 'm', cc: 'AE', bg: '#e0a83c' },
  { id: 7, file: '08', name: 'Noora', g: 'f', cc: 'SA', bg: '#a07cff' },
  { id: 8, file: '09', name: 'Oliver', g: 'm', cc: 'GB', bg: '#56c28a', price: { coins: 2000 } },
  { id: 9, file: '10', name: 'Emre', g: 'm', cc: 'TR', bg: '#f0b54a', price: { coins: 3000 } },
  { id: 10, file: '11', name: 'Ashley', g: 'f', cc: 'US', bg: '#4f8dff', price: { gems: 10 } },
  { id: 11, file: '12', name: 'Jake', g: 'm', cc: 'US', bg: '#3fc49a', price: { gems: 20 } },
];

export const EMOTES = [
  { id: 0, name: 'Haha' }, { id: 1, name: 'Angry' }, { id: 2, name: 'Tears' }, { id: 3, name: 'Bravo' },
  { id: 4, name: 'Cool', price: { coins: 1000 } }, { id: 5, name: 'Shocked', price: { coins: 1000 } },
  { id: 6, name: 'Dua', price: { gems: 5 } }, { id: 7, name: 'Champion', price: { gems: 5 } },
];

export const CHATS = [
  'Hurry up!', 'Great move!', 'Thulla incoming...', "Who's the Bhabhi?",
  'Oye hoye!', 'Sorry!', 'Good game!', 'One more?',
  // naye (purane number nahi badalne chahiye, isi liye aakhir mein)
  'Take my cards!', "You can't win!", "It's my game!", 'I will win!', 'You loser!',
  'Thulla aa raha hai!', 'Bach ke!', 'Too slow!', 'Lucky you!', 'Watch this!',
  'Nice try!', 'Not again!', 'Easy game!', 'Well played!', 'Haha!',
  'Bhabhi ban gaye!', 'Be quick!', 'Thanks!', 'Bye bye!', 'Wait for it...',
];

// Apni likhi chat: chhoti, saaf. Gaaliyan aur links nahi.
export const CUSTOM_MAX = 40;
const BLOCK = /(https?:|www\.|\.com\b|fuck|shit|bitch|bastard|madarchod|behenchod|bhenchod|chutiya|gandu|harami|kutt?i|randi|lun\b|bc\b|mc\b)/i;
export function cleanCustom(text) {
  const t = String(text || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, CUSTOM_MAX);
  if (!t || BLOCK.test(t)) return null;
  return t;
}

export const THEMES = [
  { id: 'garden', name: 'Garden', img: true },
  { id: 'haveli', name: 'Haveli', img: true },
  // Naye themes yahan aayenge (scene.webp + table.webp + thumb.webp in app/public/img/themes/<id>/)
];

export const DECKS = [
  { id: 'classic', name: 'Classic Red' },
  { id: 'burgundy', name: 'Burgundy' },
  { id: 'navy', name: 'Navy' },
  { id: 'emerald', name: 'Emerald', price: { coins: 1000 } },
  { id: 'onyx', name: 'Onyx', price: { coins: 2500 } },
  { id: 'ivory', name: 'Ivory', price: { gems: 10 } },
];

// Lucky Spin: 8 segments, clockwise from the top. w = weight.
export const SPIN = [
  { coins: 100, w: 22 }, { gems: 1, w: 12 }, { coins: 250, w: 20 }, { coins: 50, w: 22 },
  { gems: 3, w: 6 }, { coins: 500, w: 12 }, { coins: 1000, w: 4 }, { gems: 5, w: 2 },
];
export const SPIN_COOLDOWN_MS = 8 * 60 * 60 * 1000;

export const START = { coins: 500, gems: 10 };

// Premium Room: 5 aur 6 players wali private table (aik dafa unlock)
export const ROOMS = [{ id: 'premium', name: 'Premium Room', price: { gems: 30 } }];
export const FREE_MAX_PLAYERS = 4; // 2, 3, 4 players muft

export const KINDS = {
  avatar: { list: AVATARS, key: 'avatars' },
  emote: { list: EMOTES, key: 'emotes' },
  theme: { list: THEMES, key: 'themes' },
  deck: { list: DECKS, key: 'decks' },
  room: { list: ROOMS, key: 'rooms' },
};

export function findItem(kind, id) {
  const k = KINDS[kind];
  if (!k) return null;
  return k.list.find((x) => String(x.id) === String(id)) || null;
}

export function owns(profile, kind, id) {
  const item = findItem(kind, id);
  if (!item) return false;
  if (!item.price) return true;
  return (profile?.owned?.[KINDS[kind].key] || []).map(String).includes(String(id));
}

// Profile mein chunne wale mulk (flag)
export const COUNTRIES = [
  ['PK', 'Pakistan'], ['IN', 'India'], ['BD', 'Bangladesh'], ['AE', 'UAE'], ['SA', 'Saudi Arabia'], ['QA', 'Qatar'],
  ['KW', 'Kuwait'], ['OM', 'Oman'], ['BH', 'Bahrain'], ['GB', 'United Kingdom'], ['US', 'United States'], ['CA', 'Canada'],
  ['AU', 'Australia'], ['DE', 'Germany'], ['IT', 'Italy'], ['FR', 'France'], ['TR', 'Turkey'], ['MY', 'Malaysia'],
  ['NP', 'Nepal'], ['LK', 'Sri Lanka'], ['AF', 'Afghanistan'], ['NZ', 'New Zealand'], ['ZA', 'South Africa'], ['NO', 'Norway'],
];
export const cleanCountry = (cc) => (COUNTRIES.some(([c]) => c === cc) ? cc : null);

export const DEFAULT_EQUIP = { theme: 'garden', deck: 'classic' };

// Reaction id: 'e3' (emote) or 'c2' (quick chat)
export function validReaction(r) {
  if (String(r).startsWith('t:')) return cleanCustom(String(r).slice(2)) === String(r).slice(2);
  const m = /^([ec])(\d+)$/.exec(String(r));
  if (!m) return false;
  const n = Number(m[2]);
  return m[1] === 'e' ? n < EMOTES.length : n < CHATS.length;
}

export function pickSpin(rng = Math.random) {
  const total = SPIN.reduce((a, s) => a + s.w, 0);
  let x = rng() * total;
  for (let i = 0; i < SPIN.length; i++) {
    x -= SPIN[i].w;
    if (x < 0) return i;
  }
  return 0;
}

// Bot names with the voice used for their "Thulla!" call
export const BOT_NAMES = {
  m: ['Bilal', 'Faisal', 'Usman', 'Kamran', 'Hamza', 'Zain'],
  f: ['Ayesha', 'Saima', 'Hina', 'Sana', 'Mehwish', 'Rubina'],
};

// ---------- Classic: coin bet tables ----------
// Har player entry fee lagata hai. Safe players ki fee wapas + Bhabhi ki fee un mein barabar.
// Bhabhi ki poori fee doob jati hai. Agli table: pichli pe itne games jeeto (Bhabhi na bano).
export const BET_TABLES = [
  { id: 'lahore', name: 'Lahore', fee: 100, unlockWins: 0 },
  { id: 'karachi', name: 'Karachi', fee: 500, unlockWins: 3 },
  { id: 'islamabad', name: 'Islamabad', fee: 2000, unlockWins: 3 },
  { id: 'dubai', name: 'Dubai', fee: 10000, unlockWins: 4 },
  { id: 'london', name: 'London', fee: 50000, unlockWins: 5 },
];
export const findTable = (id) => BET_TABLES.find((t) => t.id === id) || null;
export function tableUnlocked(p, id) {
  const i = BET_TABLES.findIndex((t) => t.id === id);
  if (i < 0) return false;
  if (i === 0) return true;
  return (p?.tw?.[BET_TABLES[i - 1].id] || 0) >= BET_TABLES[i].unlockWins;
}
// Aik safe player ko Bhabhi ki fee mein se kitna milta hai
export const betShare = (fee, players) => (players > 1 ? Math.floor(fee / (players - 1)) : 0);
// Har safe player ko Bhabhi ke hisse ke ilawa alag se bonus
export const WIN_BONUS = 20;

// ---------- Roadmap: trophies ----------
export const TROPHY_WIN = 3;
export const TROPHY_LOSS = 5;
// Har stage mein 5 manzilen (har manzil pe inaam). Pehli stage: 10, 20, 30, 40, 50 trophies.
export const STAGES = [
  { id: 'bronze', name: 'Bronze' },
  { id: 'silver', name: 'Silver' },
  { id: 'gold', name: 'Gold' },
  { id: 'platinum', name: 'Platinum' },
  { id: 'diamond', name: 'Diamond' },
  { id: 'king', name: 'Thulla King' },
];
export const ROAD = [];
{
  let t = 0;
  STAGES.forEach((st, s) => {
    st.at = t;
    const step = 10 + 5 * s;
    for (let k = 1; k <= 5; k++) {
      t += step;
      ROAD.push({ i: ROAD.length, stage: s, at: t, coins: (s + 1) * 100 * k, gems: k === 5 ? (s + 1) * 5 : 0 });
    }
    st.end = t;
  });
}
export function stageIndex(trophies) {
  let i = 0;
  STAGES.forEach((s, k) => { if ((trophies || 0) >= s.at) i = k; });
  return i;
}
// XP level barhne pe har naye level ka inaam
export const LEVEL_UP_COINS = 100;
