// Takes turns between JavaScript and WebAssembly so both meet the same conditions.
import { js, wasm, image, imageOperations } from './helpers.mjs';

const size = { width: 100, height: 100 };
const cases = [
  ['384 x 256', image(384, 256), size, 40],
  ['384 x 256, minScale 0.5', image(384, 256), { ...size, minScale: 0.5 }, 15],
  ['3000 x 2000, no prescale', image(3000, 2000), { ...size, prescale: false }, 5],
];
const median = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];
console.log('median (fastest) in ms');
for (const [name, i, o, runs] of cases) {
  const t = [[], []];
  for (let r = 0; r < runs; r++) for (const s of r % 2 ? [1, 0] : [0, 1]) {
    const start = performance.now();
    await [js, wasm][s].crop(i, { ...o, imageOperations });
    t[s].push(performance.now() - start);
  }
  const [a, b] = t.map((x) => `${median(x).toFixed(1)} (${Math.min(...x).toFixed(1)})`);
  console.log(`${name.padEnd(28)} JavaScript ${a.padEnd(16)} WebAssembly ${b.padEnd(16)} ${(median(t[0]) / median(t[1])).toFixed(1)}x`);
}
