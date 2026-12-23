import test from 'node:test';
import assert from 'node:assert/strict';
import { js, wasm, calls, image, random, imageOperations } from './helpers.mjs';

const outcome = (s, i, o) => s.crop(i, { ...o, imageOperations }).catch((e) => e.name);
async function same(i, o, usesWasm = true) {
  const before = calls.wasm, a = await outcome(js, i, o), b = await outcome(wasm, i, o);
  assert.deepStrictEqual(b, a, JSON.stringify([i.width, i.height, o]));
  assert.equal(calls.wasm - before, usesWasm ? 1 : 0);
  return a;
}

test('every option gives exactly the same crop and scores', async () => {
  const i = image(300, 200), size = { width: 100, height: 100 };
  const boost = [{ x: 200, y: 20, width: 40, height: 60, weight: 1 }, { x: 210, y: 30, width: 9.5, height: 9.5, weight: 0.013 }];
  const options = [
    {}, size, { aspect: 16 / 9 }, { ...size, ruleOfThirds: false }, { ...size, minScale: 0.5 }, { ...size, prescale: false },
    { ...size, boost }, { ...size, boost, prescale: false, minScale: 0.7 }, { ...size, boost: [{ x: 280, y: 190, width: 90, height: 90, weight: 2 }] },
    { ...size, boost: [{ x: -5, y: -5, width: 20, height: 20, weight: -1 }] }, { ...size, skinColor: [0.5, 0.6, 0.6], skinThreshold: 0.6 },
    { ...size, scoreDownSample: 1 }, { ...size, scoreDownSample: 3, step: 5 }, { ...size, scoreDownSample: 49, step: 1.5 },
    { ...size, maxScale: 0.9, minScale: 0.3, scaleStep: 0.07 }, { ...size, saturationThreshold: 1, skinThreshold: 1 },
  ];
  for (const o of options) await same(i, o);
});

test('random images and options', async () => {
  const r = random(7), between = (a, b) => a + r() * (b - a);
  for (let n = 0; n < 300; n++) {
    const w = 1 + ~~(r() ** 2 * 260), h = 1 + ~~(r() ** 2 * 260);
    await same(image(w, h, n), {
      width: between(1, 200), height: between(1, 200), minScale: between(0.4, 1), step: 1 + ~~between(0, 16), scoreDownSample: 1 + ~~between(0, 12),
      edgeRadius: between(0, 1), edgeWeight: between(-40, 5), outsideImportance: between(-1, 0.5), detailWeight: between(0, 1), prescale: r() > 0.3,
      skinBias: between(0, 0.2), saturationBias: between(0, 0.4), saturationThreshold: between(0, 0.9), ruleOfThirds: r() > 0.3,
      boost: r() > 0.5 ? [{ x: between(-9, w), y: between(-9, h), width: between(0, w), height: between(0, h), weight: between(-1, 1) }] : undefined,
    });
  }
});

test('leaves debug output and unusual options to the JavaScript', async () => {
  const i = image(120, 80), size = { width: 100, height: 100 };
  const { crops, debugOutput } = await js.crop(i, { ...size, debug: true, imageOperations });
  const b = await wasm.crop(i, { ...size, debug: true, imageOperations });
  assert.deepStrictEqual([b.crops, b.debugOutput.data], [crops, debugOutput.data]);
  for (const o of [{ step: '8' }, { edgeWeight: NaN }, { scoreDownSample: 2.5 }, { boost: [{ x: 1, y: 1, width: 5, height: 5 }] }]) await same(i, { ...size, ...o }, false);
});
