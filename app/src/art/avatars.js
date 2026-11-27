// 3D character avatars (images in public/img/avatars). Relative paths work in the browser and in the app.
import { AVATARS } from '@catalog';

export const avatarInfo = (id) => AVATARS[Number(id)] || AVATARS[0];
export const avatarSrc = (id) => `img/avatars/${avatarInfo(id).file}.webp`;
export const flagEmoji = (cc) => (cc ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');

// Round medallion (profile, store, result screens)
export function avatarHTML(id, _name, size, { ring = false, cls = '' } = {}) {
  const a = avatarInfo(id);
  return `<div class="av ${cls}" style="--s:${size}px">
    <i style="background:radial-gradient(circle at 50% 35%, ${a.bg}, ${a.bg}cc)"><img src="${avatarSrc(id)}" alt="" draggable="false"></i>
    ${ring ? '<svg class="ring" viewBox="0 0 100 100"><circle class="tring" cx="50" cy="50" r="48" pathLength="100"/></svg>' : ''}
  </div>`;
}

// Rounded-square player tile for the game table
export function tileHTML(id, size, { ring = false, flag = true, cc = null } = {}) {
  const a = avatarInfo(id);
  const fc = cc || a.cc;
  return `<div class="ptile" style="--s:${size}px;--bg:${a.bg}">
    <img src="${avatarSrc(id)}" alt="" draggable="false">
    ${flag && fc ? `<span class="flag">${flagEmoji(fc)}</span>` : ''}
    ${ring ? '<svg class="ring sq" viewBox="0 0 100 100" preserveAspectRatio="none"><rect class="tring" x="2" y="2" width="96" height="96" rx="18" pathLength="100"/></svg>' : ''}
  </div>`;
}
