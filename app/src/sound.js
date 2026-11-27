// Game ki awaazein. Agar public/sounds/<naam>.mp3 mojood ho to woh chalti hai,
// warna WebAudio se bani hui (synth) awaaz. Naam: shuffle, deal, play, turn, thulla, whoosh,
// sweep, escape, coins, tick, win, bhabhi, pop. Thulla ki bolti awaaz: thulla_m.mp3 / thulla_f.mp3.
let ctx = null;
let enabled = true;
try { enabled = localStorage.getItem('bt_sound') !== '0'; } catch {}

export const soundOn = () => enabled;
export function setSound(v) {
  enabled = v;
  try { localStorage.setItem('bt_sound', v ? '1' : '0'); } catch {}
}

// Browser pehle tap ke baad hi awaaz chalne deta hai.
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  if (ctx) loadFiles();
  if (wanted) setTimeout(() => playMusic(wanted), 50);
}

// ---- audio files (ek dafa load, phir foran chalti hain) ----
// game ke naam -> public/sounds/<file>.mp3
const FILE_OF = { play: 'card_play', turn: 'your_turn', thulla: 'thulla_hit', escape: 'safe' };
const FILES = ['shuffle', 'deal', 'play', 'turn', 'thulla', 'whoosh', 'sweep', 'escape', 'coins', 'tick', 'win', 'bhabhi', 'pop',
  'click', 'clouds', 'spin_start', 'request', 'thulla_m', 'thulla_f'];
const VOL = {}; // files pehle se barabar volume pe hain
const buffers = {};
function loadFiles() {
  for (const n of FILES) {
    fetch(`sounds/${FILE_OF[n] || n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
      .then((b) => { buffers[n] = b; }).catch(() => {});
  }
}
function playBuffer(name) {
  const src = ctx.createBufferSource();
  src.buffer = buffers[name];
  if (name === 'deal' || name === 'play') src.playbackRate.value = 0.94 + Math.random() * 0.12; // har baar thora alag
  const g = ctx.createGain();
  g.gain.value = VOL[name] ?? 1;
  src.connect(g).connect(ctx.destination);
  src.start();
}

function noise(dur, { freq = 2500, q = 0.8, gain = 0.25, when = 0 } = {}) {
  const t = ctx.currentTime + when;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

function tone(freq, dur, { type = 'sine', gain = 0.2, when = 0, slideTo = null } = {}) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const SOUNDS = {
  shuffle() { for (let i = 0; i < 14; i++) noise(0.03, { freq: 3000 + Math.random() * 1500, gain: 0.12, when: i * 0.035 }); },
  deal() { noise(0.035, { freq: 3500, gain: 0.1 }); },
  play() { noise(0.07, { freq: 1800, gain: 0.3 }); tone(160, 0.08, { gain: 0.12 }); },
  turn() { tone(880, 0.12, { gain: 0.1 }); tone(1320, 0.18, { gain: 0.08, when: 0.1 }); },
  thulla() {
    // patta zor se table pe: bhaari dhamak + thappar + halki goonj
    tone(110, 0.45, { gain: 0.75, slideTo: 38 });
    noise(0.09, { freq: 2200, q: 0.6, gain: 0.55 });
    noise(0.22, { freq: 400, q: 0.4, gain: 0.4, when: 0.02 });
    tone(220, 0.2, { gain: 0.2, slideTo: 90, when: 0.01 });
  },
  whoosh() { noise(0.35, { freq: 900, q: 0.4, gain: 0.18 }); noise(0.25, { freq: 2400, q: 0.8, gain: 0.08, when: 0.08 }); },
  sweep() { noise(0.18, { freq: 1200, q: 0.5, gain: 0.15 }); },
  escape() { [784, 988, 1175].forEach((f, i) => tone(f, 0.18, { type: 'triangle', gain: 0.12, when: i * 0.08 })); },
  coins() { [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, 0.12, { type: 'triangle', gain: 0.1, when: i * 0.06 })); },
  tick() { noise(0.02, { freq: 4000, gain: 0.12 }); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.14, when: i * 0.11 })); },
  bhabhi() { tone(392, 0.35, { type: 'sawtooth', gain: 0.07, slideTo: 330 }); tone(330, 0.6, { type: 'sawtooth', gain: 0.07, when: 0.35, slideTo: 196 }); },
  pop() { tone(600, 0.08, { gain: 0.1, slideTo: 900 }); },
};

// ---------- "Thullaaa!" ki awaaz (larka / larki) ----------
// Asli recording: app/public/sounds/thulla_m.mp3 aur thulla_f.mp3 rakh dein, khud chal jayegi.
// Jab tak file nahi, phone ki text-to-speech se kaam chalta hai.
const clips = {};
const missing = {};
function ttsThulla(g) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance('Thullaaaaaa!');
    const voices = synth.getVoices();
    const want = g === 'f' ? /female|woman|zira|samantha|karen|veena|google.*(uk english female|hindi)/i : /male|david|daniel|alex|rishi|google uk english male/i;
    const v = voices.find((x) => want.test(x.name) && /^(en|hi|ur)/i.test(x.lang)) || voices.find((x) => /^(hi|ur|en-IN)/i.test(x.lang));
    if (v) u.voice = v;
    u.pitch = g === 'f' ? 1.7 : 0.6;
    u.rate = 0.7;
    u.volume = 1;
    synth.speak(u);
  } catch {}
}
export function thullaVoice(g = 'm') {
  if (!enabled) return;
  g = g === 'f' ? 'f' : 'm';
  if (ctx && ctx.state === 'running' && buffers['thulla_' + g]) { try { playBuffer('thulla_' + g); return; } catch {} }
  if (missing[g]) return ttsThulla(g);
  let a = clips[g];
  if (!a) {
    a = clips[g] = new Audio(`sounds/thulla_${g}.mp3`);
    a.addEventListener('error', () => { missing[g] = true; ttsThulla(g); }, { once: true });
  }
  try {
    a.currentTime = 0;
    const p = a.play();
    if (p) p.catch(() => { missing[g] = true; ttsThulla(g); });
  } catch { missing[g] = true; ttsThulla(g); }
}

let lastDeal = 0;
export function sfx(name) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  if (name === 'deal') {
    const now = performance.now();
    if (now - lastDeal < 45) return; // bohat tez na ho
    lastDeal = now;
  }
  try { if (buffers[name]) playBuffer(name); else SOUNDS[name]?.(); } catch {}
}


// ---------- background music (home / table), loop, halki awaaz ----------
let musicOn = true;
try { musicOn = localStorage.getItem('bt_music') !== '0'; } catch {}
const tracks = {};
let current = null;
let wanted = null;
export const musicEnabled = () => musicOn;
export function setMusic(v) {
  musicOn = v;
  try { localStorage.setItem('bt_music', v ? '1' : '0'); } catch {}
  if (!v && current) { tracks[current].pause(); current = null; }
  else if (v && wanted) playMusic(wanted);
}
function fade(a, to, ms, done) {
  const from = a.volume, t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); a.volume = Math.min(1, Math.max(0, from + (to - from) * k)); if (k < 1) requestAnimationFrame(step); else done?.(); };
  requestAnimationFrame(step);
}
export function playMusic(name) {
  wanted = name;
  if (!musicOn || !ctx) return; // pehle tap ke baad hi
  if (current === name) return;
  if (current) { const old = tracks[current]; fade(old, 0, 500, () => old.pause()); }
  current = name;
  let a = tracks[name];
  if (!a) { a = tracks[name] = new Audio(`sounds/music_${name}.mp3`); a.loop = true; a.preload = 'auto'; }
  a.volume = 0;
  a.play().then(() => fade(a, name === 'table' ? 0.22 : 0.32, 800)).catch(() => { current = null; });
}
