// Bhabhi Thulla game engine.
// Pure logic, koi Firebase dependency nahi. Server (Cloud Functions) aur app dono isay use karte hain.
//
// Standard rules:
// - Poora 52 cards ka deck sab players mein baraabar baant diya jata hai.
// - Jis ke paas Ace of Spades (AS) hai woh pehli chaal chalta hai aur AS hi phenkta hai.
// - Har player ko led suit follow karna hota hai agar us ke paas woh suit hai.
// - Agar suit nahi hai to koi bhi card phenk sakta hai. Ye "thulla" hai: trick wahin khatam,
//   aur jis ne led suit ka sab se bara card dala tha woh trick ke saare cards utha leta hai.
// - Pehli trick mein thulla nahi lagta. Suit na ho to koi bhi card daal do, trick discard ho jati hai.
// - Agar sab ne suit follow kiya to trick discard ho jati hai aur sab se bara card wala agli chaal chalta hai.
// - Jis ke cards khatam ho jayen woh bach gaya. Aakhri player jis ke paas cards bachein woh "Bhabi" hai.
//
// Cards ka format: rank + suit, jaise "AS", "TH" (10 of hearts), "7D", "QC".

export const SUITS = ['S', 'H', 'C', 'D'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

export const suitOf = (c) => c[c.length - 1];
export const rankOf = (c) => c.slice(0, -1);
export const rankValue = (c) => RANKS.indexOf(rankOf(c));

export class GameError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

export function createDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
  return deck;
}

export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Hand ko suit ke hisaab se (rang badal badal ke) aur phir rank ke hisaab se sort karta hai.
export function sortHand(cards) {
  return [...cards].sort((a, b) => {
    const s = SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b));
    return s !== 0 ? s : rankValue(a) - rankValue(b);
  });
}

export function newGame(order, rng = Math.random) {
  if (!Array.isArray(order) || order.length < 2 || order.length > 6) {
    throw new GameError('BAD_PLAYER_COUNT', 'Choose 2 to 6 players chahiye');
  }
  if (new Set(order).size !== order.length) throw new GameError('DUPLICATE_PLAYER');

  const deck = shuffle(createDeck(), rng);
  const hands = {};
  order.forEach((u) => (hands[u] = []));
  deck.forEach((c, i) => hands[order[i % order.length]].push(c));
  for (const u of order) hands[u] = sortHand(hands[u]);

  const starter = order.find((u) => hands[u].includes('AS'));
  return {
    order: [...order],
    hands,
    turn: starter,
    leader: starter,
    trick: [], // [{uid, card}]
    ledSuit: null,
    trickPlayers: [...order], // trick shuru hone par jin ke paas cards thay
    firstTrick: true,
    finished: [], // jis tarteeb se players bache
    bhabhi: null,
    over: false,
    moveNo: 0,
    lastTrick: null, // {type: 'clean'|'thulla', cards, winner, by, ledSuit, moveNo}
    discarded: 0,
    canRequest: null, // thulla ke foran baad: {by, to} by agle player (to) se us ke patte maang sakta hai
    pendingRequest: null, // {from, to} jawab ka intezar
    transfer: null, // aakhri patte-lena: {from, to, count, n}
  };
}

export const activePlayers = (s) => s.order.filter((u) => s.hands[u].length > 0);

export function legalCards(s, uid) {
  if (s.over || s.turn !== uid) return [];
  const hand = s.hands[uid] || [];
  if (s.trick.length === 0) {
    if (s.firstTrick && hand.includes('AS')) return ['AS'];
    return [...hand];
  }
  const follow = hand.filter((c) => suitOf(c) === s.ledSuit);
  return follow.length ? follow : [...hand];
}

function trickWinner(trick, ledSuit) {
  let best = null;
  for (const t of trick) {
    if (suitOf(t.card) !== ledSuit) continue;
    if (!best || rankValue(t.card) > rankValue(best.card)) best = t;
  }
  return best.uid;
}

// Seat order mein `uid` ke baad agla player jo is trick mein hai aur abhi tak nahi khela.
function nextInTrick(s, uid) {
  const n = s.order.length;
  const i = s.order.indexOf(uid);
  for (let k = 1; k < n; k++) {
    const u = s.order[(i + k) % n];
    if (s.trickPlayers.includes(u) && !s.trick.some((t) => t.uid === u)) return u;
  }
  return null;
}

// Seat order mein `uid` ke baad pehla player jis ke paas cards hain.
function nextActiveAfter(s, uid) {
  const n = s.order.length;
  const i = s.order.indexOf(uid);
  for (let k = 1; k <= n; k++) {
    const u = s.order[(i + k) % n];
    if (s.hands[u].length > 0) return u;
  }
  return null;
}

function endTrick(s, winner) {
  s.trick = [];
  s.ledSuit = null;
  s.firstTrick = false;

  // Jin ke cards khatam ho gaye woh bach gaye (trick mein jis tarteeb se khele, usi tarteeb se).
  for (const t of s.lastTrick.cards) {
    if (s.hands[t.uid].length === 0 && !s.finished.includes(t.uid)) s.finished.push(t.uid);
  }

  const active = activePlayers(s);
  if (active.length <= 1) {
    s.over = true;
    s.bhabhi = active[0] || null; // null = sab ek saath bach gaye (draw)
    s.turn = null;
    s.leader = null;
    s.trickPlayers = [];
    return;
  }
  const leader = s.hands[winner].length > 0 ? winner : nextActiveAfter(s, winner);
  s.leader = leader;
  s.turn = leader;
  s.trickPlayers = active;
}

// Naya state return karta hai, purana state change nahi hota.
export function playCard(state, uid, card) {
  const s = structuredClone(state);
  if (s.over) throw new GameError('GAME_OVER', 'The game is over');
  if (s.turn !== uid) throw new GameError('NOT_YOUR_TURN', "It's not your turn");
  if (s.pendingRequest) throw new GameError('REQUEST_PENDING', 'Waiting for an answer to the card request');
  if (!s.hands[uid].includes(card)) throw new GameError('NOT_IN_HAND', "You don't have that card");
  if (!legalCards(s, uid).includes(card)) throw new GameError('ILLEGAL_CARD', 'You must follow suit');

  s.canRequest = null; // chaal chal di to maangne ka mauqa khatam
  s.hands[uid] = s.hands[uid].filter((c) => c !== card);
  s.trick.push({ uid, card });
  s.moveNo += 1;
  if (s.trick.length === 1) s.ledSuit = suitOf(card);

  const isThulla = !s.firstTrick && suitOf(card) !== s.ledSuit;
  if (isThulla) {
    const winner = trickWinner(s.trick, s.ledSuit);
    s.hands[winner] = sortHand([...s.hands[winner], ...s.trick.map((t) => t.card)]);
    s.lastTrick = { type: 'thulla', cards: s.trick, winner, by: uid, ledSuit: s.ledSuit, moveNo: s.moveNo };
    endTrick(s, winner);
    // Thulla uthane wala (agar ab bhi baari us ki hai) agle player se patte maang sakta hai
    if (!s.over && s.turn === winner) {
      const to = nextActiveAfter(s, winner);
      if (to && to !== winner) s.canRequest = { by: winner, to };
    }
    return s;
  }

  const next = nextInTrick(s, uid);
  if (next) {
    s.turn = next;
    return s;
  }

  // Sab ne khel liya, trick saaf (discard).
  const winner = trickWinner(s.trick, s.ledSuit);
  s.discarded += s.trick.length;
  s.lastTrick = { type: 'clean', cards: s.trick, winner, by: null, ledSuit: s.ledSuit, moveNo: s.moveNo };
  endTrick(s, winner);
  return s;
}

// Thulla uthane wala agle player se us ke saare patte maangta hai
export function requestCards(state, uid) {
  const s = structuredClone(state);
  if (s.over) throw new GameError('GAME_OVER', 'The game is over');
  const cr = s.canRequest;
  if (!cr || cr.by !== uid || s.turn !== uid || s.trick.length) throw new GameError('NO_REQUEST', 'You can only ask right after picking up a Thulla');
  if (s.pendingRequest) throw new GameError('REQUEST_PENDING', 'Already waiting for an answer');
  if (!s.hands[cr.to]?.length) throw new GameError('NO_REQUEST', 'That player has no cards');
  s.pendingRequest = { from: uid, to: cr.to };
  s.canRequest = null;
  if (s.lastTrick) s.lastTrick = { ...s.lastTrick, settled: true };
  return s;
}

// Jis se patte maange gaye woh haan/na karta hai. Haan: saare patte maangne wale ke paas, khud safe.
export function respondRequest(state, uid, accept) {
  const s = structuredClone(state);
  const pr = s.pendingRequest;
  if (!pr || pr.to !== uid) throw new GameError('NO_REQUEST', 'There is no request for you');
  s.pendingRequest = null;
  if (s.lastTrick) s.lastTrick = { ...s.lastTrick, settled: true };
  if (!accept) return s;
  const given = s.hands[pr.to];
  s.hands[pr.from] = sortHand([...s.hands[pr.from], ...given]);
  s.hands[pr.to] = [];
  if (!s.finished.includes(pr.to)) s.finished.push(pr.to);
  s.transfer = { from: pr.from, to: pr.to, count: given.length, n: (s.transfer?.n || 0) + 1 };
  const active = activePlayers(s);
  if (active.length <= 1) {
    s.over = true;
    s.bhabhi = active[0] || null;
    s.turn = null;
    s.leader = null;
    s.trickPlayers = [];
    return s;
  }
  s.trickPlayers = active;
  return s;
}

// Simple bot jo disconnect hone wale ya bot players ki jagah khelta hai.
export function botChoose(s, uid) {
  const legal = legalCards(s, uid);
  if (legal.length === 0) throw new GameError('NO_MOVE');
  if (legal.length === 1) return legal[0];
  const byRank = (a, b) => rankValue(a) - rankValue(b);

  if (s.trick.length === 0) {
    // Chaal: jis suit ke sab se zyada cards hon us ka sab se chhota card.
    const groups = {};
    for (const c of legal) (groups[suitOf(c)] ||= []).push(c);
    const suit = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length)[0];
    return groups[suit].sort(byRank)[0];
  }

  const following = suitOf(legal[0]) === s.ledSuit;
  if (!following) {
    // Thulla (ya pehli trick mein discard): sab se bara card phenko.
    return [...legal].sort(byRank).pop();
  }

  const remaining = s.trickPlayers.filter((u) => u !== uid && !s.trick.some((t) => t.uid === u)).length;
  const sorted = [...legal].sort(byRank);
  if (remaining === 0) return sorted[sorted.length - 1]; // aakhri player: bara card mehfooz tareeqe se nikal do

  const high = Math.max(...s.trick.filter((t) => suitOf(t.card) === s.ledSuit).map((t) => rankValue(t.card)));
  const under = sorted.filter((c) => rankValue(c) < high);
  if (under.length) return under[under.length - 1]; // jeete baghair sab se bara
  return sorted[0];
}

// Client ko dikhane wala public state (doosron ke cards chhupa ke).
export function publicView(s) {
  const counts = {};
  for (const u of s.order) counts[u] = s.hands[u].length;
  return {
    order: s.order,
    counts,
    turn: s.turn,
    leader: s.leader,
    trick: s.trick,
    ledSuit: s.ledSuit,
    trickPlayers: s.trickPlayers,
    firstTrick: s.firstTrick,
    finished: s.finished,
    bhabhi: s.bhabhi,
    over: s.over,
    moveNo: s.moveNo,
    lastTrick: s.lastTrick,
    discarded: s.discarded,
    canRequest: s.canRequest || null,
    pendingRequest: s.pendingRequest || null,
    transfer: s.transfer || null,
  };
}

// XP se level: 40 XP pe level 2, 160 pe 3, 360 pe 4 ...
// Trick khatam hone ke baad agli chaal se pehle animation ka waqt (thulla uchal ke girta hai)
export const THULLA_PAUSE_MS = 3500;
export const CLEAN_PAUSE_MS = 1900;
export const REQUEST_MS = 10_000; // patte maangne ka jawab dene ka waqt
export function trickPause(s) {
  const lt = s.lastTrick;
  if (!lt || lt.settled || s.over || s.trick.length || lt.moveNo !== s.moveNo) return 0;
  return lt.type === 'thulla' ? THULLA_PAUSE_MS : CLEAN_PAUSE_MS;
}

// Position ke hisaab se inaam: 1st = 100 coins / 50 XP, baaki safe = 40 / 30, Bhabi = 0 / 10
export function rewardFor(finished, bhabhi, uid) {
  if (uid === bhabhi) return { coins: 0, xp: 10 };
  const i = finished.indexOf(uid);
  if (i < 0) return null;
  return i === 0 ? { coins: 100, xp: 50 } : { coins: 40, xp: 30 };
}

export const levelFromXp = (xp) => Math.floor(Math.sqrt((xp || 0) / 40)) + 1;
export const xpForLevel = (lvl) => 40 * (lvl - 1) ** 2;
