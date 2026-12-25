// The drawings used by tests and measurements: the samples of the page and a few awkward ones.
import { SAMPLES } from '../src/samples.js';
import { creatureFrom } from '../src/creature.js';
const c = '#2b2a3a', l = (...p) => ({ c, r: 3, p });
const ring = (x, y, r, n = 12) => l(...Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(i * 2 * Math.PI / n), y + r * Math.sin(i * 2 * Math.PI / n)]).flat());
export const DRAWINGS = {
  ...SAMPLES,
  // Stick figures from four different hands, because that is what most people draw first.
  stickA: { ops: [ring(100, 40, 22), l(100, 62, 100, 120), l(100, 120, 74, 178), l(100, 120, 126, 178), l(100, 78, 64, 100), l(100, 78, 138, 98)], eyes: null },
  stickB: { ops: [ring(98, 36, 16), l(98, 52, 102, 104), l(102, 104, 88, 180), l(102, 104, 118, 180), l(100, 66, 70, 40), l(100, 66, 132, 44)], eyes: null },
  stickC: { ops: [ring(100, 52, 32), l(100, 84, 100, 128), l(100, 128, 66, 166), l(100, 128, 134, 166), l(60, 100, 142, 100)], eyes: null },
  stickD: { ops: [ring(96, 44, 20), l(96, 64, 94, 116), l(94, 116, 76, 170, 64, 170), l(94, 116, 116, 168, 128, 168), l(95, 82, 72, 104), l(95, 82, 122, 108)], eyes: null },
  ball: { ops: [ring(100, 100, 50)], eyes: null },
  monster: { ops: [l(40, 62, 70, 40, 110, 36, 150, 50, 165, 80, 160, 110, 150, 118, 156, 160, 136, 162, 130, 122, 104, 124, 104, 164, 84, 164, 84, 124, 62, 120, 54, 160, 36, 158, 44, 112, 32, 90, 40, 62), l(60, 46, 52, 20), l(140, 44, 150, 18)], eyes: null },
  snake: { ops: [l(20, 120, 50, 100, 80, 118, 110, 100, 140, 118, 175, 98)], eyes: null },
  spider: { ops: [ring(100, 90, 26), ...[[70, 60, 30, 150], [80, 70, 62, 150], [120, 70, 138, 150], [130, 60, 170, 150]].map(([a, b, x, y]) => l(a < 100 ? 80 : 120, 95, a < 100 ? x + 12 : x - 12, b, x, y))], eyes: null },
};
export const zoo = (name) => creatureFrom(DRAWINGS[name]);
