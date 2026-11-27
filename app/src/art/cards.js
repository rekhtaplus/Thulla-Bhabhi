import { suitOf, rankOf } from '@engine';

export const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const CARD_W = 78;
export const CARD_H = 112;
const isRed = (s) => s === 'H' || s === 'D';

// Classic pip layouts (x%, y%)
const PIPS = {
  2: [[50, 12], [50, 88]], 3: [[50, 12], [50, 50], [50, 88]], 4: [[25, 12], [75, 12], [25, 88], [75, 88]],
  5: [[25, 12], [75, 12], [50, 50], [25, 88], [75, 88]], 6: [[25, 12], [75, 12], [25, 50], [75, 50], [25, 88], [75, 88]],
  7: [[25, 12], [75, 12], [50, 31], [25, 50], [75, 50], [25, 88], [75, 88]],
  8: [[25, 12], [75, 12], [50, 31], [25, 50], [75, 50], [50, 69], [25, 88], [75, 88]],
  9: [[25, 12], [75, 12], [25, 37], [75, 37], [50, 50], [25, 63], [75, 63], [25, 88], [75, 88]],
  10: [[25, 12], [75, 12], [50, 25], [25, 37], [75, 37], [25, 63], [75, 63], [50, 75], [25, 88], [75, 88]],
};
const CROWN = '<svg viewBox="0 0 22 14"><path d="M1 13L2 3l5 5 4-7 4 7 5-5 1 10z" fill="none" stroke="#b8873a" stroke-width="1.5" stroke-linejoin="round"/></svg>';

// Badshah / Begum / Ghulam: apna banaya hua design (SVG), koi tasveer nahi.
// K = taaj, Q = tiara, J = pagri + kalgi. Upar aadha, neeche ulta aadha (asli taash ki tarah).
const GOLD = '#f1b52a', GOLD_D = '#a8700f';
const EMBLEM = {
  K: (c) => `<path d="M9 25h26l2-14-7 6-8-11-8 11-7-6z" fill="${GOLD}" stroke="${GOLD_D}" stroke-width="1.1" stroke-linejoin="round"/>
    <rect x="9" y="25" width="26" height="4.5" rx="1" fill="${GOLD}" stroke="${GOLD_D}" stroke-width="1.1"/>
    <circle cx="22" cy="5.5" r="2.2" fill="${c}"/><circle cx="7.5" cy="10.5" r="1.8" fill="${c}"/><circle cx="36.5" cy="10.5" r="1.8" fill="${c}"/>
    <circle cx="15" cy="27.2" r="1.3" fill="${c}"/><circle cx="22" cy="27.2" r="1.3" fill="#fff"/><circle cx="29" cy="27.2" r="1.3" fill="${c}"/>
    <path d="M22 13l2.4 4-2.4 4-2.4-4z" fill="${c}"/>`,
  Q: (c) => `<path d="M8 27c4-9 9-13 14-13s10 4 14 13z" fill="${GOLD}" stroke="${GOLD_D}" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M22 4c3 3 5 6 5 9a5 5 0 01-10 0c0-3 2-6 5-9z" fill="${c}" stroke="${GOLD_D}" stroke-width="1"/>
    <circle cx="22" cy="13" r="1.6" fill="#fff" opacity=".85"/>
    <path d="M12 21l-2-6M32 21l2-6" stroke="${GOLD_D}" stroke-width="1.1" stroke-linecap="round"/>
    <circle cx="10" cy="14" r="1.8" fill="${c}"/><circle cx="34" cy="14" r="1.8" fill="${c}"/>
    <path d="M8 27h28" stroke="${GOLD_D}" stroke-width="1.4"/>
    <circle cx="15" cy="23.5" r="1.1" fill="#fff"/><circle cx="22" cy="21.5" r="1.3" fill="${c}"/><circle cx="29" cy="23.5" r="1.1" fill="#fff"/>`,
  J: (c) => `<path d="M7 26c0-9 7-15 15-15s15 6 15 15c0 2-2 3-4 3H11c-2 0-4-1-4-3z" fill="${c}" stroke="${GOLD_D}" stroke-width="1"/>
    <path d="M9 20c5-3 21-3 26 0M8 24c6-3 22-3 28 0" fill="none" stroke="${GOLD}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M24 13c3-5 7-9 11-10-2 3-3 5-3 7 3-1 5 0 6 1-4 0-7 2-9 4z" fill="${GOLD}" stroke="${GOLD_D}" stroke-width=".8" stroke-linejoin="round"/>
    <circle cx="22" cy="16" r="2.8" fill="${GOLD}" stroke="${GOLD_D}" stroke-width=".9"/><circle cx="22" cy="16" r="1.2" fill="#fff"/>`,
};
function courtSVG(r, sym, red) {
  const c = red ? '#e3263b' : '#1f2a44';
  const bg = red ? '#fff4f2' : '#f1f4fb';
  const half = `<g><g transform="translate(22 4) scale(1.12) translate(-22 0)">${EMBLEM[r](c)}</g>
    <text x="22" y="46.5" text-anchor="middle" font-size="11" fill="${c}">${sym}</text></g>`;
  const pat = Array.from({ length: 9 }, (_, i) => `<path d="M${-10 + i * 8} 0l40 100" />`).join('');
  return `<svg class="courtsvg" viewBox="0 0 44 100" preserveAspectRatio="none" aria-hidden="true">
    <rect x=".75" y=".75" width="42.5" height="98.5" rx="4" fill="${bg}" stroke="${c}" stroke-width="1.5"/>
    <g stroke="${c}" stroke-width=".35" opacity=".1">${pat}</g>
    <rect x="3" y="3" width="38" height="94" rx="2.5" fill="none" stroke="${GOLD}" stroke-width=".9"/>
    ${half}<g transform="rotate(180 22 50)">${half}</g>
    <path d="M6 50h13M25 50h13" stroke="${GOLD}" stroke-width=".9"/><path d="M22 46.5l3 3.5-3 3.5-3-3.5z" fill="${GOLD}" stroke="${GOLD_D}" stroke-width=".6"/>
  </svg>`;
}

// Yasir ke banaye 52 patte (public/img/cards/<code>.webp), jaise AS, TD, KH
export const cardImg = (card) => `img/cards/${card}.webp`;
export function preloadCards() {
  for (const r of '23456789TJQKA') for (const su of 'SHDC') { const i = new Image(); i.src = cardImg(r + su); }
}

export function cardFace(card, cls = '', attrs = '') {
  const red0 = isRed(suitOf(card));
  return `<div class="card face img ${red0 ? 'red' : 'blk'} ${cls}" ${attrs}><i style="background-image:url(${cardImg(card)})"></i></div>`;
}

// Purana code se bana patta (ab istemal nahi, back-up ke liye)
export function cardFaceDrawn(card, cls = '', attrs = '') {
  const s = suitOf(card);
  const r0 = rankOf(card);
  const r = r0 === 'T' ? '10' : r0;
  const sym = SUIT_SYMBOL[s];
  const red = isRed(s);
  let mid;
  if (['J', 'Q', 'K'].includes(r0)) {
    // Tasveer beech mein, chaaron taraf safed kinara, kono mein number aur nishan
    const ix = `<b>${r}</b><i>${sym}</i>`;
    return `<div class="card face court ${red ? 'red' : 'blk'} ${cls}" ${attrs}><div class="art">${courtSVG(r0, sym, red)}</div><div class="ix">${ix}</div><div class="ix br">${ix}</div></div>`;
  }
  else if (r0 === 'A') mid = `<div class="ace">${sym}</div>`;
  else mid = `<div class="bigpip">${sym}</div>`;
  return `<div class="card face ${red ? 'red' : 'blk'} ${cls}" ${attrs}>${mid}<div class="ix"><b>${r}</b><i>${sym}</i></div></div>`;
}

export const cardBack = (cls = '', attrs = '') => `<div class="card back ${cls}" ${attrs}></div>`;

// ---------- deck designs ----------
const enc = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
function back(bg, line, mono) {
  const lat = Array.from({ length: 14 }, (_, i) => `<path d="M${-60 + i * 12} 0l100 100M${130 - i * 12} 0l-100 100"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="70" height="100" viewBox="0 0 70 100">
    <rect width="70" height="100" fill="${bg}"/>
    <g stroke="${line}" stroke-width=".7" opacity=".5">${lat}</g>
    <rect x="5" y="5" width="60" height="90" rx="5" fill="none" stroke="${line}" stroke-width="1.3"/>
    <rect x="8" y="8" width="54" height="84" rx="3" fill="none" stroke="${line}" stroke-width=".5" opacity=".7"/>
    <circle cx="35" cy="50" r="13" fill="${bg}" stroke="${line}" stroke-width="1.2"/>
    <text x="35" y="55" font-family="Georgia,serif" font-size="12" font-weight="700" text-anchor="middle" fill="${mono}">BT</text></svg>`;
}
function classicBack() {
  const sp = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) sp.push(`<text x="${6 + x * 12 + (y % 2) * 6}" y="${14 + y * 13}" font-size="8" fill="#fff" opacity=".22" font-family="Arial">♠</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="70" height="100" viewBox="0 0 70 100">
    <rect width="70" height="100" fill="#e8343f"/>${sp.join('')}
    <rect x="4" y="4" width="62" height="92" rx="6" fill="none" stroke="#fff" stroke-width="2.4"/>
    <circle cx="35" cy="50" r="14" fill="#ffc531" stroke="#fff" stroke-width="2.4"/>
    <text x="35" y="56.5" font-family="Arial Black,Arial" font-weight="900" font-size="17" text-anchor="middle" fill="#b8202b">♠</text></svg>`;
}
export const DECK_ART = {
  classic: classicBack(),
  burgundy: back('#5a1220', '#d4a955', '#e8c77a'),
  navy: back('#0f2350', '#d4a955', '#e8c77a'),
  emerald: back('#0c3d2c', '#d4a955', '#e8c77a'),
  onyx: back('#121418', '#c9a45c', '#f3dc9c'),
  ivory: back('#f3ead7', '#a97a2c', '#7a5518'),
};
// Card back: agar img/backs/<id>.webp mojood hai to woh, warna code wala design (fallback)
export function deckCSS() {
  return Object.entries(DECK_ART).map(([id, svg]) =>
    `.deck-${id} .card.back, .card.back.d-${id}.d-${id} { background-image: url(img/backs/${id}.webp), ${enc(svg)}; background-size: cover; }`).join('\n');
}
