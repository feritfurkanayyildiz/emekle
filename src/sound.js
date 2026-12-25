// Every foot has a note. Nobody composes the tune: it is the rhythm in which a drawing has learned to put its feet down.

const SCALES = { meadow: [0, 2, 4, 7, 9], hills: [0, 2, 3, 7, 9], ice: [0, 4, 7, 11, 14], moon: [0, 3, 5, 7, 10] };
let ctx = null, out = null, quiet = false, scale = SCALES.meadow, last = 0;

export function wake() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio) return;
  ctx = new Audio();
  const squeeze = ctx.createDynamicsCompressor(); squeeze.threshold.value = -18; squeeze.ratio.value = 5;
  out = ctx.createGain(); out.gain.value = quiet ? 0 : 0.55;
  // A small room: two echoes that fade.
  const send = ctx.createGain(), echo = ctx.createDelay(1), back = ctx.createGain(), soft = ctx.createBiquadFilter();
  send.gain.value = 0.22; echo.delayTime.value = 0.19; back.gain.value = 0.32; soft.type = 'lowpass'; soft.frequency.value = 1800;
  out.connect(squeeze); out.connect(send); send.connect(echo); echo.connect(soft); soft.connect(back); back.connect(echo); soft.connect(squeeze); squeeze.connect(ctx.destination);
}
export function setQuiet(q) { quiet = q; if (out) out.gain.setTargetAtTime(q ? 0 : 0.55, ctx.currentTime, 0.03); }
export function setScale(world) { scale = SCALES[world] || SCALES.meadow; }

/** A wooden bar with a soft mallet. */
function bar(f, loud, at = 0, long = 0.5) {
  if (!ctx || quiet || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  for (const [ratio, level, fall] of [[1, 1, long], [3.93, 0.22, long * 0.3], [9.2, 0.06, long * 0.12]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f * ratio; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * level, t + 0.004); g.gain.exponentialRampToValueAtTime(1e-4, t + fall);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + fall + 0.02);
  }
}
function rustle(loud, from, to, long, at = 0) {
  if (!ctx || quiet || ctx.state !== 'running') return;
  const n = Math.floor(ctx.sampleRate * long), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at;
  s.buffer = b; f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(from, t); f.frequency.linearRampToValueAtTime(to, t + long); g.gain.value = loud;
  s.connect(f); f.connect(g); g.connect(out); s.start(t);
}
/** place: 0 (hind) to 1 (front), hit: speed in metres per second. */
export function step(place, hit, voice = 0) {
  if (!ctx || ctx.currentTime - last < 0.05) return;
  last = ctx.currentTime;
  const i = Math.round(place * 7), n = scale[i % 5] + 12 * Math.floor(i / 5) + 12 * voice;
  bar(196 * 2 ** (n / 12), Math.min(0.3, 0.05 + hit * 0.13));
}
export const crayon = () => rustle(0.05, 2600, 3400, 0.05);
export const snip = (at = 0) => { rustle(0.16, 5200, 2400, 0.05, at); rustle(0.13, 2600, 5600, 0.04, at + 0.06); };
export const thud = () => { rustle(0.2, 240, 90, 0.16); };
export const pop = () => bar(523, 0.14, 0, 0.18);
export const cheer = () => scale.concat(12 + scale[0]).forEach((n, i) => bar(392 * 2 ** (n / 12), 0.17, i * 0.085, 0.7));
