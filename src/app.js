// The page: the drawing sheet, the stage and everything a finger can do there.

import { TICK, heightAt } from './physics.js';
import { makeLife, centre, upright, astray, standOn, orders } from './brain.js';
import { WORLDS } from './worlds.js';
import { enough } from './school.js';
import { creatureFrom, cutCreature, eyeAt } from './creature.js';
import { SHEET, CRAYONS, paint, simplify, pack, unpack, cutOut, findEyes, closedAt } from './draw.js';
import { SAMPLES } from './samples.js';
import { FRIENDS } from './friends.js';
import { thaw, freeze } from './store.js';
import { makeView, LOOKS } from './view.js';
import { TEXTS } from './text.js';
import { startWorker } from './start.js';
import { openBook } from './book.js';
import * as sound from './sound.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), over = $('over'), pen = over.getContext('2d'), view = makeView(stage);
const calmly = matchMedia('(prefers-reduced-motion: reduce)').matches;
const memory = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
let lang = memory.get('emekle.lang') || (/^tr/i.test(navigator.language) ? 'tr' : 'en'), T = TEXTS[lang];

// ---------------------------------------------------------------- somebody on the stage

function makeActor(creature, brains, picture = null) {
  if (!picture) { picture = document.createElement('canvas'); picture.width = picture.height = 1000; paint(picture.getContext('2d'), creature.origin.drawing, 1000 / SHEET, creature.origin); }
  const w = brains[1] || brains[-1], brain = { w, inputs: creature.senses.inputs, outputs: creature.body.ns, beat: 1.7, strength: 0.28 };
  const life = makeLife(creature.body, creature.senses, brain);
  return {
    creature, picture, skin: view.makeSkin(creature, picture), life, brains, goal: 1, obey: orders(), shown: Float64Array.from(life.x), before: Float64Array.from(life.x),
    down: new Uint8Array(creature.body.n), bad: 0, going: 0, lift: 0, falls: 0, lane: 0, voice: 0, fade: 1, pupils: creature.eyes.map(() => [0, 0, 0, 0]), blink: 2, silent: false,
  };
}
const middle = (a) => centre(a.creature.body, a.life.x);
function put(a, x, up = 0) { const { life, creature } = a; life.x.set(creature.rest); life.v.fill(0); life.act.fill(0); standOn(creature.body, life.x, world().land, x); for (let i = 1; i < life.x.length; i += 2) life.x[i] += up; a.before.set(life.x); a.shown.set(life.x); a.bad = 0; a.lift = 0; }

function moveActor(a) {
  const { life, creature } = a, { body, senses } = creature, w = world();
  a.before.set(life.x);
  const free = a.lift <= 0 && a !== grab.actor && !a.asleep;
  if (!free) a.obey = orders();            // back on its feet it first has to find its balance
  const goal = free ? a.obey(a.goal, life, a.brains) : 0;
  life.awake = free && (goal !== 0 || !!a.brains[0]);
  const h = body.dt;
  let push = null;
  if (a.lift > 0) {
    // Invisible hands: every point is drawn to its place in an upright pose.
    a.lift -= TICK; const c = middle(a), ground = heightAt(w.land, c) + 0.12; let low = Infinity;
    for (let i = 0; i < body.n; i++) low = Math.min(low, senses.from[2 * i + 1]);
    push = (l) => { for (let i = 0; i < body.n; i++) { l.v[2 * i] += h * (140 * (c + senses.from[2 * i] - l.x[2 * i]) - 16 * l.v[2 * i]); l.v[2 * i + 1] += h * (140 * (ground + senses.from[2 * i + 1] - low - l.x[2 * i + 1]) - 16 * l.v[2 * i + 1]); } };
  } else if (a === grab.actor) {
    push = (l) => { for (const [i, m] of grab.points) for (const k of [0, 1]) l.v[2 * i + k] += h * m * (320 * (grab.to[k] + grab.off[i][k] - l.x[2 * i + k]) - 22 * l.v[2 * i + k]); };
  }
  life.tick(w, w.land, goal, push);
  if (!Number.isFinite(life.x[0])) { put(a, 0, 0.2); return; }
  // Feet: a note when a point of the rim comes down.
  const { rest } = creature, half = body.n;
  for (let i = 0; i < half; i++) {
    if (!body.rim[i]) continue;
    const gap = life.x[2 * i + 1] - heightAt(w.land, life.x[2 * i]);
    if (gap < 0.004 && !a.down[i]) { a.down[i] = 1; const hit = -(life.x[2 * i + 1] - a.before[2 * i + 1]) / TICK; if (hit > 0.35 && !a.silent) { sound.step(Math.min(1, Math.max(0, rest[2 * i] + 0.5)), hit, a.voice); if (hit > 1.1) dust(life.x[2 * i], life.x[2 * i + 1] + a.lane, hit); } }
    else if (gap > 0.02) a.down[i] = 0;
  }
  if (a.lift <= 0 && a !== grab.actor && a.goal && !a.asleep) {
    // Down is who lies on their back, and also who lies on their side and does not get on.
    const up = upright(body, senses, life.x), off = astray(body, senses, life.x);
    a.going += 0.05 * ((middle(a) - centre(body, a.before)) / TICK - a.going);
    a.bad = up < 0.25 || off > 1.3 || (Math.abs(a.going) < 0.12 && (up < 0.75 || off > 0.35)) ? a.bad + TICK : 0;
    if (a.bad > (S.lesson ? 0.8 : 1.3)) { a.lift = 0.8; a.bad = a.going = 0; a.falls++; }
  }
}

// ---------------------------------------------------------------- state

const S = { mode: 'draw', world: 'meadow', me: null, whole: null, loose: [], target: null, idle: 0, tool: 'hand', muscles: 0, showMuscles: false, race: null, parade: null, lesson: null, album: [] };
const grab = { actor: null, points: [], off: [], to: [0, 0] };
const world = () => WORLDS[S.world];
const cam = { x: 0, y: -0.9, scale: 200, ground: 0 };
let blade = null;                         // the line that is being cut

function setWorldLook(name, now) {
  S.world = name; view.setWorld(name, now); sound.setScale(name);
  document.querySelector('meta[name=theme-color]').content = LOOKS[name].top;
  for (const b of $('worlds').children) b.setAttribute('aria-checked', b.dataset.world === name);
}

// ---------------------------------------------------------------- lessons

function stopLesson() { if (S.lesson) for (const w of S.lesson.workers) w.terminate(); S.lesson = null; }

/** Teachers at work: to the right, to the left, and standing. A big computer has two for each side, a strict one and
    one who begins slowly; the first to succeed is enough. A phone has only the patient one. */
const TEAM = navigator.hardwareConcurrency >= 8 && matchMedia('(pointer: fine)').matches ? [1, -1, 0, 1, -1] : [1, -1, 0];
function startLesson({ knows = null, rounds, courses, pace, calm = 0, why = 'first' }) {
  stopLesson();
  const me = S.me, { creature } = me, L = S.lesson = { workers: [], news: [], sides: {}, start: performance.now(), history: [], why, pace, world: S.world };
  if (why === 'first') S.album = [];
  $('again').hidden = true; $('card').hidden = false; $('curve').hidden = false;
  TEAM.forEach((goal, i) => {
    const w = startWorker(), team = TEAM.flatMap((g, k) => (g === goal ? [k] : [])), pass = enough(goal, pace || world().pace);
    w.onmessage = ({ data }) => {
      const lead = L.sides[goal];
      if (S.lesson !== L || lead?.over) return;
      L.news[i] = { ...data, from: i };
      const over = (data.done && data.mark >= pass) || team.every((k) => L.news[k]?.done);
      if (over) { L.sides[goal] = { ...team.map((k) => L.news[k]).filter((d) => d?.done).sort((a, b) => b.mark - a.mark)[0], over }; for (const k of team) L.workers[k].terminate(); }
      else if (!lead || lead.from === i || data.mark > lead.mark + 0.1) L.sides[goal] = L.news[i];      // the body follows the teacher who has got further
      else return;
      const { w, speed } = L.sides[goal]; me.brains[goal] = Float64Array.from(w);
      if (goal === 1) { L.history.push(speed); if (why === 'first') S.album.push({ attempts: attemptsOf(L), w: me.brains[1] }); }
      if ([1, -1, 0].every((g) => L.sides[g]?.over)) lessonOver(L);
    };
    w.onerror = (e) => { console.error(e.message); };
    w.postMessage({ points: creature.rest, tris: creature.tris.flat(), feel: creature.senses.feel, world: S.world, goal, seed: 1 + Math.floor(Math.random() * 1e6), knows: knows && knows[goal], rounds, courses, pace: goal ? pace : undefined, gently: why === 'first' && (i > 2 || TEAM.length === 3), calm });
    L.workers.push(w);
  });
}
const attemptsOf = (L) => L.news.reduce((n, d) => n + (d?.attempts || 0), 0);
function lessonOver(L) {
  const n = attemptsOf(L), marks = Math.min(L.sides[1].mark, L.sides[-1].mark), seconds = Math.round((performance.now() - L.start) / 1000), me = S.me;
  stopLesson();
  me.known[L.world] = { ...me.brains };
  const speed = Math.min(L.sides[1].best, L.sides[-1].best), was = me.speeds[L.world] || 0; me.speeds[L.world] = speed; if (L.pace) me.paces[L.world] = L.pace;
  const line = () => (marks < 0.25 ? T.hard : L.why === 'run' ? (speed > was + 0.08 ? T.ran(number(speed)) : T.same) : L.why === 'cut' ? T.cutLearned(n) : L.why === 'first' ? T.learned(n, seconds) : T.adapted(L.world, n));
  tell(() => T.attempts(n), line); $('curve').hidden = false;
  offer(marks < 0.45);
  if (marks >= 0.25) { sound.cheer(); confetti(); }
  $('tools').hidden = false; $('how').hidden = !S.album.length;
  if (L.why === 'first') setTimeout(() => { if (S.me === me && S.world === L.world && !S.race && !S.target && !S.lesson && S.tool === 'hand' && S.mode === 'live') toast(T.come, 5200); }, 1800);
  if (L.world === 'meadow' && !S.cut) keep(me);
}
const number = (v) => v.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** The card. The words are kept as functions, because the language can change under them. */
function tell(count, mood) { S.words = [count, mood]; $('count').textContent = count(); $('mood').textContent = mood(); }
/** What it could practise next. */
function offer(weak) { const b = $('again'), p = S.me.paces[S.world]; b.hidden = false; b.textContent = weak ? T.again : p ? T.faster : T.run; b.dataset.weak = weak ? 1 : ''; }

// ---------------------------------------------------------------- what the finger does on the stage

const toWorld = (e) => { const d = stage.width / stage.clientWidth; return [(e.clientX * d - stage.width / 2) / cam.scale + cam.x, (stage.height - e.clientY * d) / cam.scale + cam.y]; };
stage.addEventListener('pointerdown', (e) => {
  sound.wake();
  if (S.mode !== 'live' || S.race) return;
  const p = toWorld(e); stage.setPointerCapture(e.pointerId);
  if (S.tool === 'cut') { blade = [...p, ...p]; return; }
  const { life, creature } = S.me; let near = Infinity, at = 0;
  for (let i = 0; i < creature.body.n; i++) { const d = Math.hypot(life.x[2 * i] - p[0], life.x[2 * i + 1] - p[1]); if (d < near) { near = d; at = i; } }
  if (near < 0.1) {
    grab.actor = S.me; grab.points = []; grab.off = []; grab.to = p;
    for (let i = 0; i < creature.body.n; i++) { const d = Math.hypot(life.x[2 * i] - life.x[2 * at], life.x[2 * i + 1] - life.x[2 * at + 1]); if (d < 0.16) { grab.points.push([i, 1 - d / 0.2]); grab.off[i] = [life.x[2 * i] - p[0], life.x[2 * i + 1] - p[1]]; } }
    S.target = null; stage.style.cursor = 'grabbing';
  } else S.target = { x: Math.max(-14, Math.min(14, p[0])), t: 0, held: true };
});
stage.addEventListener('pointermove', (e) => {
  if (S.mode !== 'live') return;
  const p = toWorld(e); S.look = p;
  if (blade) { blade[2] = p[0]; blade[3] = p[1]; } else if (grab.actor) grab.to = p; else if (S.target?.held) S.target.x = Math.max(-14, Math.min(14, p[0]));
});
const letGo = () => {
  if (blade) { const line = blade; blade = null; cut(line); }
  if (grab.actor) { grab.actor = null; stage.style.cursor = ''; S.idle = 0; }
  if (S.target) S.target.held = false;
};
stage.addEventListener('pointerup', letGo); stage.addEventListener('pointercancel', letGo);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.tool === 'cut') setTool('hand');
  if (S.mode !== 'live' || !S.me || $('book').open || !/^Arrow(Left|Right)$/.test(e.key)) return;
  S.target = { x: Math.max(-14, Math.min(14, middle(S.me) + (e.key === 'ArrowRight' ? 2 : -2))), t: 0, held: false }; e.preventDefault();
});

function setTool(name) { S.tool = name; document.body.classList.toggle('cutting', name === 'cut'); $('cut').setAttribute('aria-pressed', name === 'cut'); if (name === 'cut') toast(T.cutHint, 4000); }

function cut(line) {
  const me = S.me, done = cutCreature(me.creature, me.life.x, line, [me.brains[1], me.brains[-1], me.brains[0]]);
  if (!done) { toast(T.cutMiss); return; }
  sound.snip(); sound.snip(0.12);
  if (!S.whole) S.whole = me; else me.skin.free();
  const next = makeActor(done.creature, { 1: done.knows[0], [-1]: done.knows[1], 0: done.knows[2] }, me.picture);
  next.known = {}; next.speeds = {}; next.paces = {}; next.goal = me.goal;
  const copy = (piece, a) => { piece.old.forEach((o, i) => { for (const k of [0, 1]) { a.life.x[2 * i + k] = me.life.x[2 * o + k]; a.life.v[2 * i + k] = me.life.v[2 * o + k]; } }); a.before.set(a.life.x); a.shown.set(a.life.x); };
  copy(done, next);
  for (const part of done.loose) { const a = makeActor(part.creature, { 1: new Float64Array(1) }, me.picture); a.asleep = true; a.goal = 0; a.silent = true; copy(part, a); for (let i = 0; i < a.life.v.length; i += 2) a.life.v[i] += 0.4; a.age = 0; S.loose.push(a); }
  S.me = next; setTool('hand'); S.cut = true; labelCut();
  toast(T.cutDone, 4200);
  startLesson({ knows: next.brains, rounds: 50, why: 'cut', calm: 120 });
}
function glue() {
  stopLesson();
  const old = S.me, at = middle(old); S.me = S.whole; S.whole = null; S.cut = false; old.skin.free();
  for (const a of S.loose) a.skin.free(); S.loose = [];
  if (S.me.known[S.world]) S.me.brains = { ...S.me.known[S.world] };
  put(S.me, at, 0.15); labelCut(); if (S.me.known[S.world]) showCard(); else $('card').hidden = true; toast(T.glued); sound.pop();
}
const labelCut = () => { $('cut').querySelector('b').textContent = S.cut ? T.glue : T.scissors; };

/** The card for somebody who can already walk here. */
function showCard() { $('card').hidden = false; $('curve').hidden = true; const v = S.me.speeds[S.world] || world().pace; tell(() => T.mood[3], () => T.ran(number(v))); offer(false); }
function goTo(name) {
  if (name === S.world || S.race) return;
  const me = S.me; stopLesson(); setTool('hand'); setWorldLook(name);
  for (const a of S.loose) a.skin.free(); S.loose = [];
  put(me, 0, 0.35); cam.x = 0; S.target = null; me.goal = 1; me.falls = 0; $('again').hidden = true;
  toast(T.tries[name], 3600);
  if (me.known[name]) { me.brains = { ...me.known[name] }; showCard(); return; }
  $('card').hidden = true;
  const at = S.visit = {}, from = me.brains;
  setTimeout(() => { if (S.visit !== at || S.me !== me || S.world !== name || S.mode !== 'live' || S.race) return; toast(Math.abs(middle(me)) > 1.8 && !me.falls ? T.better : T.relearn, 2600); startLesson({ knows: from, rounds: 50, why: 'world', calm: 150 }); }, 4600);
}

// ---------------------------------------------------------------- the race

const FINISH = 8;
function startRace() {
  stopLesson(); setTool('hand'); S.visit = null; S.target = null; $('card').hidden = true;
  const from = S.world; setWorldLook('meadow');
  const me = S.me, runners = [], add = (name, creature, brains, you, picture) => { const a = makeActor(creature, brains, picture); a.name = name; a.you = you; a.silent = !you; runners.push(a); };
  const early = S.album.find((s) => s.attempts >= 20);
  if (early && !S.cut) add(T.young(early.attempts), me.creature, { 1: early.w, 0: me.brains[0] }, false, me.picture);
  const mine = pack(me.creature.origin.drawing), taken = shelf().filter((s) => s.d !== mine).slice(0, 2), known = new Set([mine, ...taken.map((s) => s.d)]);
  const others = taken.map((s) => [T.old, unpack(s.d), s.r, s.s]);
  for (const f of FRIENDS) if (others.length < 3 && !known.has(pack(SAMPLES[f.name]))) others.push([T.names[f.name], SAMPLES[f.name], f.r]);
  for (const [name, drawing, brain, calm] of others) { const c = drawing && creatureFrom(drawing), w = c && fitting(c, brain); if (w) add(name, c, { 1: w, 0: calm ? fitting(c, calm) : null }); }
  add(T.me, me.creature, { ...(me.known.meadow || me.brains) }, true, me.picture);
  runners.forEach((a, i) => { a.lane = 0.36 * (runners.length - 1 - i); a.voice = 0; put(a, -0.55); a.goal = 0; });
  S.race = { runners, t: -2.4, from, end: 0 }; $('places').hidden = false; $('race').querySelector('b').textContent = T.raceEnd; cam.x = 0.6;
}
function endRace() {
  for (const a of S.race.runners) a.skin.free();
  const from = S.race.from; S.race = null; $('places').hidden = true; $('race').querySelector('b').textContent = T.race;
  setWorldLook(from); put(S.me, 0, 0.1); S.me.goal = 1; cam.x = 0; if (S.me.known[from]) showCard();
}
function runRace() {
  const R = S.race, was = R.t; R.t += TICK;
  if (Math.ceil(-was / 0.8) !== Math.ceil(-R.t / 0.8)) sound.pop();
  for (const a of R.runners) {
    a.goal = R.t >= 0 ? 1 : 0; moveActor(a);
    let front = -Infinity; for (let i = 0; i < a.life.x.length; i += 2) front = Math.max(front, a.life.x[i]);
    a.front = front;
    if (!a.time && front >= FINISH) { a.time = R.t; if (a.you) { sound.cheer(); confetti(); } }
    if (a.time && a.front > FINISH + 1.6) a.goal = 0;
  }
  if (R.t > 30 || R.runners.every((a) => a.time)) R.end += TICK;
  if (Math.round(R.t / TICK) % 10 === 0) {
    const order = [...R.runners].sort((a, b) => (a.time || 99) - (b.time || 99) || b.front - a.front);
    $('places').replaceChildren(...order.map((a, i) => { const li = document.createElement('li'); if (a.you) li.className = 'you'; for (const s of [T.place(i + 1), a.name, a.time ? `${a.time.toFixed(1)} s` : R.end ? T.out : `${Math.max(0, a.front).toFixed(1)} m`]) { const q = document.createElement('span'); q.textContent = s; li.append(q); } return li; }));
  }
}

// ---------------------------------------------------------------- the drawing sheet

const paper = $('paper'), ink = paper.getContext('2d', { willReadFrequently: true }), K = paper.width / SHEET;
let drawing = { ops: [], eyes: null }, eyesMoved = false, colour = CRAYONS[2], fillMode = false, stroke = null, held = -1, inked = document.createElement('canvas');
inked.width = inked.height = paper.width;
function redraw(whole = true) {
  if (whole) { const c = inked.getContext('2d'); c.clearRect(0, 0, inked.width, inked.width); paint(c, drawing, K); }
  ink.clearRect(0, 0, paper.width, paper.width); ink.drawImage(inked, 0, 0);
  if (stroke) { ink.strokeStyle = colour; ink.lineWidth = 2 * stroke.r * K; ink.lineCap = ink.lineJoin = 'round'; ink.beginPath(); ink.moveTo(stroke.p[0] * K, stroke.p[1] * K); for (let i = 0; i < stroke.p.length; i += 2) ink.lineTo(stroke.p[i] * K + 0.01, stroke.p[i + 1] * K); ink.stroke(); }
  for (const [x, y, r] of drawing.eyes || []) drawEye(ink, x * K, y * K, r * K, 0.25, 0.1, 0);
  $('hint').hidden = drawing.ops.length > 0 || !!stroke; $('wake').disabled = !drawing.ops.some((o) => o.p) || !!stroke; $('undo').disabled = $('clear').disabled = !drawing.ops.length;
}
function changed() {
  if (!eyesMoved) { const c = drawing.ops.some((o) => o.p) ? cutOut(drawing) : null; drawing.eyes = c && c.size > 350 ? findEyes(c.mask) : null; }
  redraw();
}
const onSheet = (e) => { const b = paper.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * SHEET, (e.clientY - b.top) / b.height * SHEET]; };
paper.addEventListener('pointerdown', (e) => {
  if (stroke || S.mode !== 'draw' || (e.button && e.pointerType === 'mouse')) return;
  sound.wake(); paper.setPointerCapture(e.pointerId);
  const [x, y] = onSheet(e); held = (drawing.eyes || []).findIndex(([a, b, r]) => Math.hypot(a - x, b - y) < r + 2);
  if (held >= 0) return;
  if (fillMode) { const hit = drawing.ops.length && closedAt(drawing, x, y); if (!hit) { toast(T.open); return; } drawing.ops.push({ c: colour, at: [Math.round(x), Math.round(y)] }); sound.crayon(); changed(); return; }
  stroke = { r: 3.2, p: [x, y] }; redraw(false);
});
paper.addEventListener('pointermove', (e) => {
  if (held >= 0) { const [x, y] = onSheet(e); drawing.eyes[held] = [Math.max(4, Math.min(196, x)), Math.max(4, Math.min(196, y)), drawing.eyes[held][2]]; eyesMoved = true; redraw(false); return; }
  if (!stroke) return;
  for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const [x, y] = onSheet(q).map((c) => Math.max(4, Math.min(196, c))), n = stroke.p.length; if (Math.hypot(x - stroke.p[n - 2], y - stroke.p[n - 1]) > 1.2) { stroke.p.push(x, y); if (n % 14 === 0) sound.crayon(); } }
  redraw(false);
});
const penUp = () => {
  held = -1;
  if (!stroke) return;
  const p = simplify(stroke.p), n = p.length;
  // A line that comes back to where it began was meant to be closed.
  if (n >= 10 && Math.hypot(p[0] - p[n - 2], p[1] - p[n - 1]) < 9) p.push(p[0], p[1]);
  for (let i = 0; i < p.length; i += 500) drawing.ops.push({ c: colour, r: stroke.r, p: p.slice(Math.max(0, i - 2), i + 500) });
  stroke = null; changed();
};
paper.addEventListener('pointerup', penUp); paper.addEventListener('pointercancel', penUp);
$('undo').onclick = () => { drawing.ops.pop(); if (!drawing.ops.length) eyesMoved = false; changed(); };
$('clear').onclick = () => { drawing = { ops: [], eyes: null }; eyesMoved = false; changed(); };
const setFill = (f) => { fillMode = f; $('pen').setAttribute('aria-pressed', !f); $('fill').setAttribute('aria-pressed', f); };
$('pen').onclick = () => setFill(false); $('fill').onclick = () => setFill(true);
for (const c of CRAYONS) {
  const b = document.createElement('button'); b.style.setProperty('--c', c); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', c === colour);
  b.onclick = () => { colour = c; for (const o of $('crayons').children) o.setAttribute('aria-checked', o === b); }; $('crayons').append(b);
}
const copyOf = (d) => JSON.parse(JSON.stringify(d));
function thumbs() {
  const mine = shelf(), box = $('samples').lastElementChild, wide = innerWidth > 760 ? 9 : 6, list = [...mine.slice(0, 3).map((s) => [unpack(s.d), s]), ...Object.entries(SAMPLES).map(([name, d]) => [d, null, name])].filter(([d]) => d).slice(0, wide);
  box.replaceChildren(...list.map(([d, saved, name]) => {
    const b = document.createElement('button'), c = document.createElement('canvas'); c.width = c.height = 160; paint(c.getContext('2d'), d, 160 / SHEET); for (const [x, y, r] of d.eyes || []) drawEye(c.getContext('2d'), x * 0.8, y * 0.8, r * 0.8, 0.25, 0.1, 0);
    b.append(c); b.title = saved ? T.old : T.names[name]; b.setAttribute('aria-label', b.title); b.onclick = () => { sound.wake(); sound.pop(); drawing = copyOf(d); drawing.saved = saved; eyesMoved = true; changed(); }; return b;
  }));
}
const fitting = (c, text) => { const w = typeof text === 'string' ? thaw(text) : null; return w && w.length === 32 * c.senses.inputs + c.body.ns * 33 ? w : null; };
/** The last few drawings with their brains, on this device only. */
function shelf() { try { const s = JSON.parse(memory.get('emekle.shelf')); return Array.isArray(s) ? s.filter((x) => x && typeof x.d === 'string' && typeof x.r === 'string') : []; } catch { return []; } }
function keep(me) { const d = pack(me.creature.origin.drawing); memory.set('emekle.shelf', JSON.stringify([{ d, r: freeze(me.known.meadow[1]), l: freeze(me.known.meadow[-1]), s: freeze(me.known.meadow[0]), v: me.speeds.meadow, p: me.paces.meadow }, ...shelf().filter((s) => s.d !== d)].slice(0, 6))); }

$('wake').onclick = async () => {
  const c = creatureFrom(drawing);
  if (!c) { toast(T.small); return; }
  sound.wake(); $('wake').disabled = true; S.mode = 'born';
  const saved = drawing.saved; let touching = 0, all = 0;
  { const m = cutOut(drawing); for (let i = 0; i < m.inside.length; i++) { all += m.inside[i]; touching += m.inside[i] & m.mask[i]; } }
  // The scissors run around the drawing.
  const loop = c.origin.loop, n = loop.length / 2, t0 = performance.now(), long = calmly ? 1 : 1000; let snips = 0;
  await new Promise((ok) => { const frame = () => {
    const f = Math.min(1, (performance.now() - t0) / long), to = Math.floor(f * n); redraw(false); ink.save(); ink.setLineDash([12, 9]); ink.strokeStyle = '#2b2a3a'; ink.lineWidth = 3; ink.beginPath(); for (let i = 0; i < to; i++) ink.lineTo(loop[2 * i] * K, loop[2 * i + 1] * K); ink.stroke(); ink.restore();
    if (to < n && to > 2) scissors(ink, loop[2 * to] * K, loop[2 * to + 1] * K, Math.atan2(loop[2 * to + 1] - loop[2 * to - 3], loop[2 * to] - loop[2 * to - 4]), 46, performance.now() / 60);
    if (f * 6 > snips) { snips++; sound.snip(); }
    if (f < 1) requestAnimationFrame(frame); else ok();
  }; frame(); });
  born(c, saved); if (touching < all * 0.97) setTimeout(() => toast(T.left), 900);
};

function born(c, saved) {
  if (S.parade) { S.parade.skin.free(); S.parade = null; }
  if (S.me) S.me.skin.free(); if (S.whole) S.whole.skin.free(); for (const a of S.loose) a.skin.free();
  S.whole = null; S.cut = false; S.loose = []; S.target = null; S.album = [];
  setWorldLook('meadow'); resize(); cam.x = 0; cam.ground = 0; cam.y = -lowerEdge();
  const ready = saved && { 1: fitting(c, saved.r), [-1]: fitting(c, saved.l), 0: fitting(c, saved.s) }, size = 32 * c.senses.inputs + c.body.ns * 33, fits = ready && ready[1] && ready[-1] && ready[0];
  const me = S.me = makeActor(c, fits ? ready : { 1: new Float64Array(size), [-1]: new Float64Array(size), 0: new Float64Array(size) }); me.known = fits ? { meadow: { ...ready } } : {}; me.speeds = {}; me.paces = {};
  if (fits) { me.speeds.meadow = saved.v || 0.8; if (saved.p) me.paces.meadow = saved.p; }
  // It starts exactly where it lies on the sheet and floats down to the stage from there.
  const b = paper.getBoundingClientRect(), d = stage.width / stage.clientWidth, from = new Float64Array(2 * c.body.n);
  for (let i = 0; i < c.body.n; i++) { const [u, v] = c.origin.sheet(c.rest[2 * i], c.rest[2 * i + 1]); const [x, y] = toWorld({ clientX: b.left + u * b.width, clientY: b.top + v * b.height }); from[2 * i] = x; from[2 * i + 1] = y; }
  put(me, 0, 0.32); const to = Float64Array.from(me.life.x);
  me.flight = { from, to, t: 0 }; me.life.x.set(from); me.shown.set(from); me.before.set(from); me.asleep = true;
  document.body.classList.remove('drawing'); $('card').hidden = false; tell(() => T.attempts(0), () => T.asleep); $('curve').hidden = true; $('again').hidden = true; $('tools').hidden = true; $('how').hidden = true; labelCut();
  history.replaceState(null, '', `#${pack(c.origin.drawing)}`);
  S.mode = 'live';
}
/** After the flight: it lies there for a moment, then the first lesson begins. */
function landed(me) {
  me.flight = null; put(me, 0, 0.32); sound.thud();
  setTimeout(() => { if (S.me !== me) return; me.asleep = false; sound.pop(); if (me.known.meadow) { showCard(); $('tools').hidden = false; toast(T.come, 5000); } else startLesson({ calm: 520 }); }, 1300);
}

function openDesk(first) {
  stopLesson(); S.visit = null; if (S.race) endRace(); setTool('hand'); S.mode = 'draw';
  document.body.classList.add('drawing'); $('card').hidden = $('tools').hidden = $('how').hidden = true;
  if (!first) { drawing = { ops: [], eyes: null }; eyesMoved = false; history.replaceState(null, '', location.pathname + location.search); say(); }
  changed(); thumbs();
}

// ---------------------------------------------------------------- pictures on top of the stage

const bits = [];
function dust(x, y, hit) { for (let i = 0; i < 3; i++) bits.push({ x, y, vx: (Math.random() - 0.5) * 0.8, vy: 0.2 + Math.random() * 0.3 * hit, t: 0, long: 0.5, r: 0.012 + Math.random() * 0.016, c: '#ffffff', g: 0.6 }); }
function confetti() { if (calmly) return; const c = middle(S.race ? S.race.runners.at(-1) : S.me); for (let i = 0; i < 90; i++) bits.push({ x: c + (Math.random() - 0.5) * 2.4, y: 1.6 + Math.random() * 0.8, vx: (Math.random() - 0.5) * 1.6, vy: Math.random() * 1.4, t: 0, long: 2.6 + Math.random(), r: 0.018 + Math.random() * 0.02, c: CRAYONS[1 + i % 7], g: 1.6, turn: Math.random() * 6, paper: true }); }

function drawEye(c, x, y, r, lx, ly, shut) {
  c.save(); c.translate(x, y);
  c.beginPath(); c.arc(0, r * 0.12, r * 1.04, 0, 7); c.fillStyle = 'rgb(20 20 50 / .25)'; c.fill();
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = Math.max(1, r * 0.13); c.strokeStyle = '#2b2a3a'; c.stroke();
  if (shut < 0.9) { c.beginPath(); c.arc(lx * r * 0.45, ly * r * 0.45, r * 0.5, 0, 7); c.fillStyle = '#1d1c2b'; c.fill(); c.beginPath(); c.arc(lx * r * 0.45 + r * 0.17, ly * r * 0.45 - r * 0.19, r * 0.15, 0, 7); c.fillStyle = '#fff'; c.fill(); }
  if (shut > 0) { c.beginPath(); c.arc(0, 0, r * 0.95, 0, 7); c.clip(); c.fillStyle = '#d9d5e6'; c.fillRect(-r, -r, 2 * r, 2 * r * shut); c.beginPath(); c.moveTo(-r, -r + 2 * r * shut); c.lineTo(r, -r + 2 * r * shut); c.stroke(); }
  c.restore();
}
function scissors(c, x, y, angle, size, t) {
  const o = 0.28 + 0.22 * Math.sin(t); c.save(); c.translate(x, y); c.rotate(angle); c.lineCap = 'round';
  for (const s of [1, -1]) { c.save(); c.rotate(s * o); c.lineWidth = size * 0.13; c.strokeStyle = '#5c6078'; c.beginPath(); c.moveTo(-size * 0.2, 0); c.lineTo(size * 0.62, 0); c.stroke(); c.lineWidth = size * 0.11; c.strokeStyle = '#e63e3a'; c.beginPath(); c.ellipse(-size * 0.47, -s * size * 0.05, size * 0.26, size * 0.16, 0, 0, 7); c.stroke(); c.restore(); }
  c.restore();
}
function overlay(time, dt) {
  const W = over.width, H = over.height, px = cam.scale, X = (x) => (x - cam.x) * px + W / 2, Y = (y) => H - (y - cam.y) * px;
  pen.clearRect(0, 0, W, H);
  if (S.mode === 'born') return;
  const land = world().land, posts = S.race || S.lesson || S.mode === 'live';
  if (posts && !S.race) {
    // A little flag every metre.
    pen.font = `700 ${0.075 * px}px ui-rounded, "Segoe UI", sans-serif`; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    for (let m = Math.ceil(cam.x - W / 2 / px); m <= cam.x + W / 2 / px; m++) { if (Math.abs(m) > 15) continue; const x = X(m), y = Y(heightAt(land, m) - 0.02); pen.strokeStyle = LOOKS[S.world].post; pen.lineWidth = 0.012 * px; pen.beginPath(); pen.moveTo(x, y); pen.lineTo(x, y + 0.13 * px); pen.stroke(); pen.fillStyle = LOOKS[S.world].post; pen.fillText(String(Math.abs(m)), x, y + 0.2 * px); }
  }
  if (S.target && S.mode === 'live') { const a = Math.min(1, S.target.t * 5), x = X(S.target.x), y = Y(heightAt(land, S.target.x)), s = 0.1 * px * (1 + 0.12 * Math.sin(time * 6)); pen.save(); pen.globalAlpha = a; pen.fillStyle = '#ffc71e'; pen.strokeStyle = '#fff'; pen.lineWidth = 0.02 * px; pen.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.45 : s, q = -Math.PI / 2 + i * Math.PI / 5 + 0.2 * Math.sin(time * 2); pen.lineTo(x + r * Math.cos(q), y - 0.12 * px + r * Math.sin(q)); } pen.closePath(); pen.stroke(); pen.fill(); pen.restore(); }
  const cast = actors();
  for (const a of cast) {
    const x = a.shown, { creature, life } = a, shutAll = a.asleep || (S.me === a && a.flight);
    if (a === S.me && S.muscles > 0.05) net(pen, creature.body, (i) => [X(x[2 * i]), Y(x[2 * i + 1])], (e) => life.act[e] / 0.28, 0.007 * px, S.muscles);
    a.blink -= dt; if (a.blink < -0.13) a.blink = 1.5 + Math.random() * 3.5;
    const lost = a.bad > 0.4;
    creature.eyes.forEach((eye, i) => {
      const [ex, ey] = eyeAt(creature, eye, x), r = eye.r * px * (a.goal && lost ? 1.12 : 1), P = a.pupils[i];
      let gx = a.goal * 0.8, gy = 0.1;
      const look = S.target && a === S.me ? [S.target.x, 0.1] : null;
      if (look) { const d = Math.hypot(look[0] - ex, look[1] - ey) + 1e-3; gx = (look[0] - ex) / d; gy = -(look[1] - ey) / d; }
      P[2] += (gx - P[0]) * 90 * dt - P[2] * 9 * dt; P[3] += (gy - P[1]) * 90 * dt - P[3] * 9 * dt; P[0] += P[2] * dt; P[1] += P[3] * dt;
      const l = Math.hypot(P[0], P[1]); if (l > 1.05) { P[0] *= 1.05 / l; P[1] *= 1.05 / l; }
      pen.globalAlpha = a.fade; drawEye(pen, X(ex), Y(ey + a.lane), r, P[0], P[1], shutAll ? 1 : a.blink < 0 ? 0.9 : 0); pen.globalAlpha = 1;
    });
    if (S.race) { let hi = -Infinity; for (let i = 1; i < x.length; i += 2) hi = Math.max(hi, x[i]); const s = Math.max(13 * stage.width / stage.clientWidth, 0.09 * px); pen.font = `750 ${s}px ui-rounded, "Segoe UI", sans-serif`; pen.textAlign = 'center'; pen.textBaseline = 'bottom'; pen.lineJoin = 'round'; pen.lineWidth = s * 0.34; pen.strokeStyle = '#fffdf8'; pen.fillStyle = a.you ? '#e63e3a' : '#2b2a3a'; const y = Y(hi + a.lane + 0.03), half = pen.measureText(a.name).width / 2 + s * 0.6, at = Math.max(half, Math.min(W - half, X(middle(a)))); pen.strokeText(a.name, at, y); pen.fillText(a.name, at, y); }
    if (a.lift > 0) { // strings, as for a puppet
      pen.strokeStyle = 'rgb(255 255 255 / .9)'; pen.lineWidth = 0.008 * px; const { rest, body } = creature; let hi = -1, lo = -1, up = -1;
      for (let i = 0; i < body.n; i++) { if (!body.rim[i]) continue; const s = rest[2 * i + 1]; if (hi < 0 || s + rest[2 * i] > rest[2 * hi + 1] + rest[2 * hi]) hi = i; if (lo < 0 || s - rest[2 * i] > rest[2 * lo + 1] - rest[2 * lo]) lo = i; if (up < 0 || s > rest[2 * up + 1]) up = i; }
      for (const i of [hi, lo, up]) { pen.beginPath(); pen.moveTo(X(x[2 * i]), Y(x[2 * i + 1] + a.lane)); pen.lineTo(X(middle(a)) + (X(x[2 * i]) - X(middle(a))) * 0.2, -10); pen.stroke(); }
    }
  }
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.t += dt; if (b.t > b.long) { bits.splice(i, 1); continue; }
    b.vy -= b.g * dt; if (b.paper) { b.vx *= 1 - dt; b.vy = Math.max(b.vy, -0.75); } b.x += b.vx * dt; b.y += b.vy * dt;
    pen.globalAlpha = Math.min(1, (b.long - b.t) * 2.5) * (b.paper ? 1 : 0.55); pen.fillStyle = b.c; const r = b.r * px;
    if (b.paper) { pen.save(); pen.translate(X(b.x), Y(b.y)); pen.rotate(b.turn + b.t * 3); pen.scale(1, Math.cos(b.t * 7 + b.turn)); pen.fillRect(-r, -r * 0.7, 2 * r, 1.4 * r); pen.restore(); } else { pen.beginPath(); pen.arc(X(b.x), Y(b.y), r, 0, 7); pen.fill(); }
  }
  pen.globalAlpha = 1;
  if (blade) { const [a, b, c, d] = blade; pen.setLineDash([0.05 * px, 0.035 * px]); pen.lineWidth = 0.014 * px; pen.strokeStyle = '#2b2a3a'; pen.beginPath(); pen.moveTo(X(a), Y(b)); pen.lineTo(X(c), Y(d)); pen.stroke(); pen.setLineDash([]); scissors(pen, X(c), Y(d), Math.atan2(b - d, c - a), 0.2 * px, time * 14); }
  if (S.race && S.race.t < 0.7) { const n = Math.ceil(-S.race.t / 0.8), s = 0.55 * px; pen.font = `800 ${s}px ui-rounded, "Segoe UI", sans-serif`; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.lineWidth = s * 0.16; pen.lineJoin = 'round'; pen.strokeStyle = '#fff'; pen.fillStyle = n > 0 ? '#e63e3a' : '#2fa85a'; const m = n > 0 ? String(n) : '!'; pen.strokeText(m, W / 2, H * 0.3); pen.fillText(m, W / 2, H * 0.3); }
}
/** The net of springs, coloured by a number per spring: red is longer, blue is shorter. */
export function net(c, body, at, value, width, alpha = 1) {
  c.lineCap = 'round';
  for (let e = 0; e < body.ns; e++) { const v = Math.max(-1, Math.min(1, value(e))), [x0, y0] = at(body.a[e]), [x1, y1] = at(body.b[e]); c.globalAlpha = alpha * (0.35 + 0.65 * Math.abs(v)); c.strokeStyle = v > 0 ? '#ff2f45' : '#1746ff'; c.lineWidth = width * (0.6 + 1.5 * Math.abs(v)); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
  c.globalAlpha = 1;
}
function curve() {
  const c = $('curve').getContext('2d'), h = S.lesson ? S.lesson.history : S.lastHistory || [], W = 260, H = 84; c.clearRect(0, 0, W, H); S.lastHistory = h;
  if (h.length < 2) return;
  const n = Math.max(60, h.length); c.lineWidth = 5; c.lineJoin = 'round'; c.strokeStyle = '#2fa85a'; c.beginPath(); h.forEach((v, i) => c.lineTo(4 + (W - 14) * i / n, H - 8 - Math.max(-0.05, Math.min(1.1, v)) * 66)); c.stroke();
  c.fillStyle = '#e63e3a'; c.beginPath(); c.arc(4 + (W - 14) * (h.length - 1) / n, H - 8 - Math.max(-0.05, Math.min(1.1, h.at(-1))) * 66, 7, 0, 7); c.fill();
}

// ---------------------------------------------------------------- the clock

let toastTimer = 0;
function toast(text, ms = 3000) { const t = $('toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
const actors = () => (S.race ? S.race.runners : S.mode === 'live' ? [...S.loose, S.me] : S.parade ? [S.parade] : []);
const lowerEdge = () => (S.mode === 'live' ? Math.max(0.62, (innerWidth > 760 ? 128 : 158) * stage.width / stage.clientWidth / cam.scale) : 0.5);
function resize() {
  const d = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * d), h = Math.round(innerHeight * d);
  for (const c of [stage, over]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const want = S.race ? Math.min(h * 0.21, w * 0.26) : Math.min(h * 0.36, w * 0.4);
  cam.scale = Math.abs(want - cam.scale) < 1 || S.mode !== 'live' ? want : cam.scale + (want - cam.scale) * 0.12;
}
function steer() {
  const me = S.me, c = middle(me);
  if (S.tool === 'cut') { me.goal = 0; S.target = null; S.idle = 1; return; }      // it holds still for the scissors
  if (S.lesson || !me.known[S.world]) { me.goal = c > 5 ? -1 : c < -5 ? 1 : me.goal || 1; if (!S.target) return; }
  if (S.target) { S.target.t += TICK; const d = S.target.x - c; if (Math.abs(d) > (me.goal ? 0.2 : 0.45)) me.goal = Math.sign(d); else { me.goal = 0; S.idle = 2.5; if (!S.target.held) S.target = null; } return; }
  // Left alone, it strolls about.
  S.idle -= TICK;
  if (S.idle <= 0) { S.idle = 3 + Math.random() * 4; me.goal = Math.random() < 0.2 ? 0 : c > 3.5 ? -1 : c < -3.5 ? 1 : Math.random() < 0.5 ? -1 : 1; }
}
let last = performance.now(), rest = 0, clock = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; clock += dt; rest += dt; resize();
  let steps = 0;
  while (rest >= TICK && steps++ < 5) {
    rest -= TICK;
    if (S.race) runRace();
    else if (S.mode === 'live') {
      if (S.me.flight) { const f = S.me.flight; f.t = Math.min(1, f.t + TICK / 0.75); const e = f.t < 0.12 ? 0 : 1 - (1 - (f.t - 0.12) / 0.88) ** 3; S.me.before.set(S.me.life.x); for (let i = 0; i < f.to.length; i++) S.me.life.x[i] = f.from[i] + (f.to[i] - f.from[i]) * e; if (f.t >= 1) landed(S.me); }
      else { steer(); moveActor(S.me); }
      for (let i = S.loose.length - 1; i >= 0; i--) { const a = S.loose[i]; moveActor(a); a.age += TICK; a.fade = Math.min(1, Math.max(0, 9 - a.age)); if (!a.fade) { a.skin.free(); S.loose.splice(i, 1); } }
    } else if (S.parade) { S.parade.goal = 1; moveActor(S.parade); if (middle(S.parade) > 30) { const a = S.parade; for (let i = 0; i < a.life.x.length; i += 2) { a.life.x[i] -= 60; a.before[i] -= 60; } cam.x -= 60; } }
  }
  if (steps > 5) rest = 0;
  const f = rest / TICK, cast = actors();
  for (const a of cast) for (let i = 0; i < a.shown.length; i++) a.shown[i] = a.before[i] + (a.life.x[i] - a.before[i]) * f;
  // The camera follows, a little ahead and never in a hurry.
  if (cast.length) {
    let want = cast.at(-1).flight ? 0 : middle(cast.at(-1)) + 0.35 * cast.at(-1).goal;
    if (S.mode === 'draw') want += Math.min(1.45, stage.width / cam.scale * 0.33);      // to the left of the sheet
    if (S.race) { const lead = Math.max(...cast.map(middle)); want = Math.max(0.6, Math.min(FINISH - 0.5, 0.5 * (lead + middle(cast.at(-1))))); }
    cam.x += (want - cam.x) * (1 - Math.exp(-dt * (S.mode === 'draw' ? 6 : 2.4))); cam.ground += (heightAt(world().land, cam.x) - cam.ground) * (1 - Math.exp(-dt * 2));
  }
  cam.y += (cam.ground - lowerEdge() - cam.y) * (S.mode === 'draw' ? 1 : 1 - Math.exp(-dt * 5));
  S.muscles += ((S.showMuscles ? 1 : 0) - S.muscles) * (1 - Math.exp(-dt * 7));
  view.draw(cam, cast.map((a) => ({ skin: a.skin, x: a.shown, act: a.life.act, strength: 0.28, fade: a.fade, lane: a.lane, muscles: a === S.me ? S.muscles * 0.45 : 0 })), clock, dt, S.race ? S.race.runners.length : 0);
  overlay(clock, dt);
  if (S.race?.end > 3.5) endRace();
  if (S.lesson && ++frames % 6 === 0) {
    const L = S.lesson, n = attemptsOf(L); $('count').textContent = T.attempts(n); curve();
    const h = L.history.slice(-5), v = h.reduce((a, b) => a + b, 0) / Math.max(1, h.length); $('mood').textContent = T.mood[v < 0.06 ? 0 : v < 0.22 ? 1 : v < 0.55 ? 2 : 3];
  }
}

// ---------------------------------------------------------------- words and buttons

const shared = unpack(location.hash.slice(1));
let gift = !!shared;
function say() {
  T = TEXTS[lang]; document.documentElement.lang = lang;
  $('ask').textContent = gift && S.mode === 'draw' ? T.gift : T.ask; $('then').textContent = gift && S.mode === 'draw' ? T.giftThen : T.then; $('hint').textContent = T.hint; $('wake').textContent = T.wake; $('lang').textContent = T.other;
  if (S.words) tell(...S.words); if (!$('again').hidden) offer($('again').dataset.weak);
  $('samples').firstElementChild.textContent = T.samples;
  T.crayons.forEach((name, i) => $('crayons').children[i].setAttribute('aria-label', name));
  for (const [id, text] of [['pen', T.pen], ['fill', T.fill], ['undo', T.undo], ['clear', T.clear], ['how', T.how], ['sound', T.sound], ['shut', T.close]]) { $(id).title = text; $(id).setAttribute('aria-label', text); }
  for (const [id, text] of [['race', S.race ? T.raceEnd : T.race], ['inside', T.inside], ['link', T.link], ['new', T.newOne]]) $(id).querySelector('b').textContent = text;
  labelCut();
  $('worlds').replaceChildren(...Object.keys(WORLDS).map((name) => { const b = document.createElement('button'), i = document.createElement('i'), t = document.createElement('b'), l = LOOKS[name]; i.style.background = `linear-gradient(${l.top} 0 45%, ${l.near} 45% 68%, ${l.ground} 68%)`; t.textContent = T.worlds[name]; b.append(i, t); b.dataset.world = name; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', name === S.world); b.onclick = () => goTo(name); return b; }));
}
$('lang').onclick = () => { lang = lang === 'tr' ? 'en' : 'tr'; memory.set('emekle.lang', lang); say(); thumbs(); };
let quiet = memory.get('emekle.quiet') === '1';
const showQuiet = () => { document.body.classList.toggle('quiet', quiet); $('sound').setAttribute('aria-pressed', !quiet); sound.setQuiet(quiet); };
$('sound').onclick = () => { quiet = !quiet; memory.set('emekle.quiet', quiet ? '1' : '0'); sound.wake(); showQuiet(); };
$('cut').onclick = () => { if (S.race) return; if (S.cut) glue(); else setTool(S.tool === 'cut' ? 'hand' : 'cut'); };
$('race').onclick = () => (S.race ? endRace() : startRace());
$('inside').onclick = () => { S.showMuscles = !S.showMuscles; $('inside').setAttribute('aria-pressed', S.showMuscles); };
$('again').onclick = () => {
  if ($('again').dataset.weak) { startLesson({ knows: S.me.brains, rounds: 60, why: S.cut ? 'cut' : 'world' }); return; }
  toast(T.running); startLesson({ knows: S.me.brains, rounds: 50, courses: 1, pace: Math.min(3, (S.me.paces[S.world] || world().pace) + 0.5), why: 'run' });
};
$('new').onclick = () => { gift = false; openDesk(false); };
$('link').onclick = async () => { const url = `${location.href.split('#')[0]}#${pack(S.me.creature.origin.drawing)}`; try { await navigator.clipboard.writeText(url); toast(T.copied, 3600); } catch { toast(T.copyFail, 3600); } };
$('how').onclick = () => openBook({ creature: S.whole ? S.whole.creature : S.me.creature, album: S.album, T, net });

if (!view) { $('desk').textContent = T.noGl; } else {
  setWorldLook('meadow', true); say(); showQuiet(); setFill(false); resize();
  if (shared) { drawing = shared; eyesMoved = !!shared.eyes; }
  openDesk(true);
  const f = FRIENDS[0], c = creatureFrom(SAMPLES[f.name]); S.parade = makeActor(c, { 1: thaw(f.r) }); S.parade.silent = true; put(S.parade, 0); cam.x = 0.4;
  requestAnimationFrame((t) => { last = t; frame(t); });
}
// For tests in the browser.
globalThis.emekle = { S, cam, cut, goTo, startRace, middle, get drawing() { return drawing; } };
