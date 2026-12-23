import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url), file = require.resolve('../smartcrop.js');
const fresh = () => { delete require.cache[file]; return require(file); };

/** The JavaScript, and a second copy that uses WebAssembly and counts how often it does. */
export const js = fresh();
export const wasm = fresh();
export const calls = { wasm: 0 };
const instantiate = WebAssembly.instantiate;
WebAssembly.instantiate = async (bytes) => {
  const { instance } = await instantiate(bytes), { analyse, ...rest } = instance.exports;
  return { instance: { exports: { ...rest, analyse: (...a) => { calls.wasm++; return analyse(...a); } } } };
};
await wasm.load(readFileSync(new URL('../smartcrop.wasm', import.meta.url)));
WebAssembly.instantiate = instantiate;

export function random(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
}

/** Gradients, noise, skin tones, black and saturated blocks. */
export function image(w, h, seed = 1) {
  const r = random(seed), data = new Uint8ClampedArray(w * h * 4), blocks = [];
  for (let i = 0; i < 6; i++) blocks.push({ x: r() * w, y: r() * h, s: (0.1 + r() * 0.3) * Math.max(w, h), c: [[200, 145, 112], [255, 0, 0], [0, 0, 0], [30, 90, 240], [255, 255, 255], [r() * 255, r() * 255, r() * 255]][i] });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = [(x / w) * 200, (y / h) * 180, 90];
    for (const b of blocks) if (x >= b.x && x < b.x + b.s && y >= b.y && y < b.y + b.s) c = b.c;
    const n = (r() - 0.5) * 24;
    data.set([c[0] + n, c[1] + n, c[2] + n, 255], (y * w + x) * 4);
  }
  return { width: w, height: h, data };
}

/** Stands in for the canvas. Resizing just takes the nearest pixel, the same for both sides. */
export const imageOperations = {
  open: async (i) => i,
  resample: async (i, w, h) => {
    w = ~~w; h = ~~h;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (~~((y * i.height) / h) * i.width + ~~((x * i.width) / w)) * 4;
      data.set(i.data.subarray(p, p + 4), (y * w + x) * 4);
    }
    return { width: w, height: h, data };
  },
  getData: async (i) => new js.ImgData(i.width, i.height, i.data),
};
