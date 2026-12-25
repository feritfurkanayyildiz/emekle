// node tools/bench.mjs [threads]: milliseconds per round of lessons, in the main thread and in parallel threads.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { zoo } from './zoo.mjs';
import { makeLesson } from '../src/school.js';
import { WORLDS } from '../src/worlds.js';
const run = () => { const l = makeLesson(zoo('cat').body, WORLDS.meadow, 1); const t = []; for (let i = 0; i < 24; i++) { const a = performance.now(); l.next(); t.push(performance.now() - a); } return t.map((x) => x.toFixed(0)).join(' '); };
if (!isMainThread) parentPort.postMessage(run());
else {
  console.log('alone    ', run());
  const n = +(process.argv[2] || 8);
  const all = await Promise.all(Array.from({ length: n }, () => new Promise((ok) => new Worker(new URL(import.meta.url)).once('message', ok))));
  console.log(`${n} threads`, all[0]);
}
