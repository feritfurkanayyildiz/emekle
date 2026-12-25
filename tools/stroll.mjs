// node tools/stroll.mjs [names] [seeds]: teaches both sides, then lets every drawing walk about for two minutes with a new order
// every few seconds, as it does on the page, and counts how often it falls.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { zoo, DRAWINGS } from './zoo.mjs';
import { makeLesson, random } from '../src/school.js';
import { makeLife, standOn, upright, astray, centre, orders } from '../src/brain.js';
import { WORLDS } from '../src/worlds.js';
if (!isMainThread) {
  const { name, seed } = workerData, { body, senses } = zoo(name), w = WORLDS.meadow, brains = {};
  let attempts = 0;
  const marks = [];
  for (const goal of [1, -1, 0]) { const l = makeLesson(body, w, goal, { seed: seed * 7 + goal, senses, gently: true }); while (!l.done) l.next(); brains[goal] = l.best.w; attempts += l.attempts; marks.push(l.best.mark.toFixed(2)); }
  const life = makeLife(body, senses, { w: brains[1], inputs: senses.inputs, outputs: body.ns, beat: 1.7, strength: 0.28 }), rnd = random(seed), obey = orders();
  standOn(body, life.x, w.land, 0);
  let falls = 0, bad = 0, way = 0, want = 1, next = 4, was = 0;
  for (let t = 0; t < 120; t += 0.02) {
    if (t > next) { want = [1, -1, 0][Math.floor(rnd() * 3)]; next = t + 2 + 4 * rnd(); }
    const goal = obey(want, life, brains);
    life.tick(w, w.land, goal);
    const c = centre(body, life.x); way += Math.abs(c - was); was = c;
    bad = upright(body, senses, life.x) < 0.25 || astray(body, senses, life.x) > 1.3 ? bad + 0.02 : 0;
    if (bad > 1.3) { falls++; bad = 0; life.x.set(body.rest); life.v.fill(0); life.act.fill(0); standOn(body, life.x, w.land, c); }
  }
  parentPort.postMessage({ name, seed, falls, way, attempts, marks });
} else {
  const names = !process.argv[2] || process.argv[2] === 'all' ? Object.keys(DRAWINGS) : process.argv[2].split(','), jobs = names.flatMap((name) => Array.from({ length: +(process.argv[3] || 2) }, (_, s) => ({ name, seed: s + 1 }))), rows = [];
  const next = async () => { while (jobs.length) { const workerData = jobs.shift(); rows.push(await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData }).once('message', ok).once('error', no))); } };
  await Promise.all(Array.from({ length: 8 }, next));
  for (const n of names) { const r = rows.filter((q) => q.name === n); console.log(n.padEnd(8), 'falls in 2 min', r.map((q) => q.falls).join(' '), '| metres', r.map((q) => q.way.toFixed(0)).join(' '), '| attempts', r.map((q) => q.attempts).join(' '), '| marks', r.map((q) => q.marks.join('/')).join('  ')); }
  console.log('together', rows.reduce((s, r) => s + r.falls, 0), 'falls in', rows.length * 2, 'minutes');
}
