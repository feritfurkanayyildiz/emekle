// Brains as text: every connection becomes one of 255 steps between the smallest and the largest of its cell.
import { CELLS } from './brain.js';

const BLOCK = CELLS + 1;
export function freeze(w) {
  const n = Math.ceil(w.length / BLOCK), bytes = new Uint8Array(4 + n * 4 + w.length), v = new DataView(bytes.buffer);
  v.setUint32(0, w.length, true);
  for (let b = 0; b < n; b++) {
    let top = 1e-6;
    for (let i = b * BLOCK; i < Math.min(w.length, (b + 1) * BLOCK); i++) top = Math.max(top, Math.abs(w[i]));
    v.setFloat32(4 + 4 * b, top, true);
    for (let i = b * BLOCK; i < Math.min(w.length, (b + 1) * BLOCK); i++) bytes[4 + n * 4 + i] = 127 + Math.round(127 * w[i] / top);
  }
  let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(s);
}
/** Returns null when the text is not a brain. */
export function thaw(text) {
  try {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0)), v = new DataView(bytes.buffer), size = v.getUint32(0, true), n = Math.ceil(size / BLOCK);
    if (bytes.length !== 4 + n * 4 + size) return null;
    return Float64Array.from({ length: size }, (_, i) => v.getFloat32(4 + 4 * Math.floor(i / BLOCK), true) * (bytes[4 + n * 4 + i] - 127) / 127);
  } catch { return null; }
}
