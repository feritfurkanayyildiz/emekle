// "How does it learn?" Four pages. Everything on them is worked out for the drawing that is on the stage.

import { makeBrain, makeGym, makeTeacher, makeLife, centre, standOn } from './brain.js';
import { TICK } from './physics.js';
import { random } from './school.js';
import { WORLDS } from './worlds.js';

const $ = (id) => document.getElementById(id), TICKS = 70;
let page = 0, stop = 0;

export function openBook({ creature, album, T, net }) {
  const book = $('book'), film = $('film'), c = film.getContext('2d'), W = film.width, H = film.height, { body, senses } = creature, world = WORLDS.meadow;
  const shot = (i) => album[Math.min(album.length - 1, i)];
  // One attempt from the middle of the lesson: forwards, backwards, and once more after one change of the brain.
  const brain = makeBrain(body, senses, random(1)); brain.w = Float64Array.from(shot(12).w);
  const gym = makeGym(body, senses, TICKS), goals = new Array(TICKS).fill(1), grad = new Float64Array(brain.w.length), N = 2 * body.n;
  const first = gym.attempt({ brain, world, land: world.land, goals, grad, keep: 4, pace: world.pace }).moved, was = gym.xs.slice(), orders = gym.orders.slice(), gains = gym.gains.slice(), blame = gym.blame.slice();
  makeTeacher(brain, 0.01).step(grad);
  const second = gym.attempt({ brain, world, land: world.land, goals }).moved, now = gym.xs.slice();
  let loudest = 1e-9; for (let t = 0; t < TICKS; t++) loudest = Math.max(loudest, blame[t]);
  const top = Float64Array.from({ length: TICKS }, (_, t) => { let m = 1e-12; for (let e = 0; e < body.ns; e++) m = Math.max(m, Math.abs(gains[t * body.ns + e])); return m; });
  const selves = [...new Set([0, 9, 24, album.length - 1])].filter((i) => album[i]).map((i) => { const life = makeLife(body, senses, { ...brain, w: album[i].w }); standOn(body, life.x, world.land, 0); return { life, attempts: album[i].attempts }; });

  const ground = (y, x0, scale) => { c.fillStyle = '#cfe8d6'; c.fillRect(0, y, W, H - y); c.strokeStyle = '#2f9e5c'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); c.fillStyle = '#2f9e5c'; for (let m = -4; m < 9; m++) c.fillRect(x0 + m * 0.5 * scale - 1.5, y, 3, m % 2 ? 9 : 18); };
  const pose = (xs, t, x0, y0, s) => { const q = N * Math.min(gym.steps, Math.round(t * body.sub)); return (i) => [x0 + xs[q + 2 * i] * s, y0 - xs[q + 2 * i + 1] * s]; };
  const shape = (at, colour) => { c.fillStyle = colour; c.strokeStyle = colour; c.lineJoin = 'round'; c.lineWidth = 3; c.beginPath(); for (const t of creature.tris) { const p = t.map(at); c.moveTo(...p[0]); c.lineTo(...p[1]); c.lineTo(...p[2]); c.closePath(); } c.fill(); c.stroke(); };
  const label = (text, x, y, colour = '#2b2a3a', size = 30, align = 'left') => { c.font = `750 ${size}px ui-rounded, "Segoe UI", sans-serif`; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(text, x, y); };
  const S = 400, X0 = 330, Y0 = 520;
  const draw = [
    (time) => { const t = Math.min(TICKS - 1, (time % 2.4) / TICK * 0.7); ground(Y0, X0, S); const at = pose(was, t, X0, Y0, S); shape(at, '#fff'); net(c, body, at, (e) => 1.3 * orders[Math.floor(t) * body.ns + e], 5); },
    (time) => {
      const t = Math.max(0, TICKS - 1 - (time % 3) / TICK * 0.55), k = Math.floor(t); ground(Y0, X0, S); const at = pose(was, t, X0, Y0, S); shape(at, '#33305a');
      for (let e = 0; e < body.ns; e++) { const v = Math.abs(gains[k * body.ns + e]) / top[k], [x0, y0] = at(body.a[e]), [x1, y1] = at(body.b[e]); c.strokeStyle = `rgb(255 ${120 + 120 * v} ${60 + 60 * v} / ${0.12 + 0.88 * v})`; c.lineWidth = 2 + 8 * v; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
      // Time runs from right to left; the height shows how much each moment could still change.
      for (let i = 0; i < TICKS; i++) { const h = 6 + 46 * Math.sqrt(blame[i] / loudest); c.fillStyle = i >= k ? '#ff8420' : '#b9d3c1'; c.fillRect(330 + i * 9, 598 - h, 6, h); }
      c.fillStyle = '#e63e3a'; c.beginPath(); c.moveTo(330 + k * 9 + 3, 540); c.lineTo(320 + k * 9 + 3, 526); c.lineTo(340 + k * 9 + 3, 526); c.fill();
    },
    (time) => {
      const t = Math.min(TICKS, (time % 2.8) / TICK * 0.7); ground(Y0, X0, S); shape(pose(was, t, X0, Y0, S), '#c4c8d4'); const at = pose(now, t, X0, Y0, S); c.globalAlpha = 0.8; shape(at, '#ff8420'); c.globalAlpha = 1;
      if (t >= TICKS) { label(T.moved(Math.round(first * 100)), 60, 80, '#8b90a3', 38); label(T.moved(Math.round(second * 100)), 60, 130, '#e06a00', 38); }
    },
    (time, dt) => {
      const rows = selves.length, h = H / rows, s = Math.min(190, h * 0.72);
      selves.forEach((q, r) => {
        q.wait = (q.wait || 0) + dt; while (q.wait > TICK) { q.wait -= TICK; q.life.tick(world, world.land, 1); }
        const y = h * (r + 1) - 16, x0 = 330; c.fillStyle = '#cfe8d6'; c.fillRect(0, y, W, 16); c.fillStyle = '#2f9e5c'; c.fillRect(0, y, W, 4); for (let m = 0; m < 6; m++) c.fillRect(x0 + m * s, y, 3, 12);
        shape((i) => [x0 + q.life.x[2 * i] * s, y - q.life.x[2 * i + 1] * s], ['#b7bccb', '#ffc71e', '#ff8420', '#e63e3a'][r + 4 - rows]);
        label(T.attempts(q.attempts), 24, y - h * 0.42);
      });
      if (time > 7) { start = performance.now(); for (const q of selves) { q.life.x.set(body.rest); standOn(body, q.life.x, world.land, 0); q.life.v.fill(0); q.life.act.fill(0); q.life.time = 0; } }
    },
  ];
  let start = performance.now(), last = start;
  const run = ++stop;
  const turn = (to) => {
    page = to; start = performance.now(); const [title, text] = T.steps[page];
    book.querySelector('h2').textContent = title; book.querySelector('p').textContent = text;
    $('prev').textContent = T.back; $('prev').style.visibility = page ? '' : 'hidden'; $('next').textContent = page === 3 ? T.close : T.next;
    $('dots').innerHTML = [0, 1, 2, 3].map((i) => (i === page ? '<b>●</b>' : '●')).join('');
  };
  $('prev').onclick = () => turn(Math.max(0, page - 1)); $('next').onclick = () => (page === 3 ? book.close() : turn(page + 1)); $('shut').onclick = () => book.close();
  turn(0); book.showModal();
  const frame = (t) => { if (!book.open || run !== stop) return; requestAnimationFrame(frame); const dt = Math.min(0.05, (t - last) / 1000); last = t; c.clearRect(0, 0, W, H); draw[page](Math.max(0, (t - start) / 1000), Math.max(0, dt)); };
  requestAnimationFrame(frame);
}
