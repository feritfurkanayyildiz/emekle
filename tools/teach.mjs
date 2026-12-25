// node tools/teach.mjs [names] [worlds] [seeds]: teaches the drawings of the zoo, eight at a time, and prints how well they walk.
// In every world but the meadow a drawing is examined first with what it learned in the meadow, then after a lesson there.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { zoo, DRAWINGS } from './zoo.mjs';
import { makeLesson, examine } from '../src/school.js';
import { WORLDS } from '../src/worlds.js';

if (!isMainThread) {
  const { name, worlds, seed, goal } = workerData, { body } = zoo(name), out = [], t0 = performance.now();
  const first = makeLesson(body, WORLDS.meadow, goal, { seed, gently: true });
  while (!first.done) first.next();
  const ms = (performance.now() - t0) / first.round;
  const test = (w, world) => examine(body, first.senses, { ...first.brain, w }, world, goal, 10);
  out.push({ world: 'meadow', after: test(first.best.w, WORLDS.meadow) });
  for (const world of worlds) {
    const before = test(first.best.w, WORLDS[world]);
    const again = makeLesson(body, WORLDS[world], goal, { seed: seed + 9, knows: first.best.w, rounds: 50 });
    while (!again.done) again.next();
    out.push({ world, before, after: test(again.best.w, WORLDS[world]) });
  }
  parentPort.postMessage({ name, seed, ms, attempts: first.attempts, out });
} else {
  const pick = (i, all) => (!process.argv[i] || process.argv[i] === 'all' ? all : process.argv[i] === '-' ? [] : process.argv[i].split(','));
  const names = pick(2, Object.keys(DRAWINGS)), worlds = pick(3, Object.keys(WORLDS).filter((w) => w !== 'meadow')), seeds = +(process.argv[4] || 1);
  const jobs = names.flatMap((name) => Array.from({ length: seeds }, (_, s) => ({ name, worlds, seed: s + 1, goal: s % 2 ? -1 : 1 }))), rows = [];
  const next = async () => { while (jobs.length) { const job = jobs.shift(); rows.push(await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: job }).once('message', ok).once('error', no))); } };
  await Promise.all(Array.from({ length: 8 }, next));
  const show = (e) => `${e.speed.toFixed(2).padStart(5)} m/s${e.up < 0.3 ? ' fell' : '     '}`;
  for (const r of rows.sort((a, b) => a.name.localeCompare(b.name) || a.seed - b.seed)) console.log(r.name.padEnd(8), `seed ${r.seed}`, `${r.ms.toFixed(0)} ms/round ${String(r.attempts).padStart(4)} attempts`, r.out.map((o) => `| ${o.world}${o.before ? show(o.before) + ' ->' : ''}${show(o.after)}`).join(' '));
  const all = rows.map((r) => r.out[0].after), sorted = all.map((e) => e.speed).sort((a, b) => a - b);
  console.log(`meadow: ${all.filter((e) => e.speed > 0.3 && e.up > 0.3).length} of ${all.length} walk faster than 0.3 m/s without falling; middle ${sorted[sorted.length >> 1].toFixed(2)} m/s`);
}
