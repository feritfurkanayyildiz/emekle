// Four places to walk. Only gravity, grip and the shape of the ground differ; a body has to find out the rest.

const STEP = 0.1, HALF = 40;
/** A line of heights from -HALF to HALF metres. */
function ground(f) {
  return { heights: Float64Array.from({ length: 2 * HALF / STEP + 1 }, (_, i) => f(i * STEP - HALF)), x0: -HALF, step: STEP };
}
const waves = (x) => 0.07 * Math.sin(1.5 * x + 0.4) + 0.02 * Math.sin(3.7 * x + 1) + 0.12 * Math.sin(0.6 * x);

export const WORLDS = {
  meadow: { g: 9.8, mu: 1, land: { heights: null, x0: 0, step: 1 }, pace: 0.8 },
  hills: { g: 9.8, mu: 1, land: ground((x) => waves(x) - waves(0)), pace: 0.8 },
  ice: { g: 9.8, mu: 0.12, land: { heights: null, x0: 0, step: 1 }, pace: 0.7 },
  moon: { g: 1.62, mu: 1, land: { heights: null, x0: 0, step: 1 }, pace: 0.7 },
};
