// Emotes: dark line-art faces on a bright yellow medallion.
const G = '#5a3500';
const L = (d, w = 3) => `<path d="${d}" fill="none" stroke="${G}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const face = ''; // poora peela gola hi chehra hai
const dots = `<circle cx="41" cy="47" r="3" fill="${G}"/><circle cx="59" cy="47" r="3" fill="${G}"/>`;

const FACES = [
  // Haha
  `${face}${L('M35 46q6-6 12 0M53 46q6-6 12 0')}<path d="M38 57q12 14 24 0z" fill="${G}"/>${L('M27 44q-6 6-3 12M73 44q6 6 3 12', 2.5)}`,
  // Angry
  `${face}${L('M35 40l11 5M65 40l-11 5')}${dots}${L('M40 66q10-8 20 0')}${L('M22 26l6 6M78 26l-6 6M50 14v7', 2.5)}`,
  // Tears
  `${face}${L('M36 45q5 4 10 0M54 45q5 4 10 0')}${L('M40 66q10-7 20 0')}<path d="M37 52q-3 8 0 12q3-4 0-12z M63 52q-3 8 0 12q3-4 0-12z" fill="#8fd3ff"/>`,
  // Bravo (clap)
  `${L('M34 64l-6-18q-1-4 3-5t5 3l4 10M40 54l-6-20q-1-4 3-5t5 3l6 20M48 52l-4-16q-1-4 3-5t5 3l5 17q4 12-6 18t-18-3', 2.6)}${L('M66 30l6-6M72 40h8M62 24l1-8', 2.5)}`,
  // Cool
  `${face}<path d="M30 44h40v4q0 9-9 9h-5q-6 0-6-6q0 6-6 6h-5q-9 0-9-9z" fill="${G}"/>${L('M42 66q9 5 17-3')}`,
  // Shocked
  `${face}<circle cx="41" cy="46" r="5" fill="none" stroke="${G}" stroke-width="3"/><circle cx="59" cy="46" r="5" fill="none" stroke="${G}" stroke-width="3"/><ellipse cx="50" cy="66" rx="5" ry="7" fill="none" stroke="${G}" stroke-width="3"/>${L('M20 20v10M80 20v10', 3)}<circle cx="20" cy="36" r="2" fill="${G}"/><circle cx="80" cy="36" r="2" fill="${G}"/>`,
  // Dua (prayer hands)
  `${L('M50 22v52M50 22q-8 10-10 26l-4 18 14 8M50 22q8 10 10 26l4 18-14 8', 2.8)}${L('M28 30l-6-4M72 30l6-4M24 46h-8M76 46h8', 2.4)}`,
  // Champion (trophy)
  `${L('M36 24h28v14q0 14-14 14t-14-14zM36 30h-8q0 10 9 12M64 30h8q0 10-9 12M50 52v10M40 74h20M43 62h14v12H43z', 2.8)}<path d="M50 30l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z" fill="${G}"/>`,
];

// Emote: agar img/emotes/<id>.webp hai to woh tasveer, warna code wala chehra
export function emoteSVG(i) {
  return `<span class="emimg"><img src="img/emotes/${i}.webp" alt="" draggable="false" onerror="this.remove()">${emoteDrawn(i)}</span>`;
}
function emoteDrawn(i) {
  return `<svg viewBox="0 0 100 100" class="emsvg" aria-hidden="true">
    <defs><radialGradient id="emg" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#fff2a6"/><stop offset=".6" stop-color="#ffd02a"/><stop offset="1" stop-color="#f5a800"/></radialGradient></defs>
    <circle cx="50" cy="50" r="48" fill="#fff"/><circle cx="50" cy="50" r="44" fill="url(#emg)"/>${FACES[i] || FACES[0]}</svg>`;
}
