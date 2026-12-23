// Runs smartcrop.js's own browser tests, with and without WebAssembly, and compares the two on
// its sample photos. Needs a clone of https://github.com/jwagner/smartcrop.js:
//
//   UPSTREAM=/path/to/smartcrop.js npm run test:browser
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const upstream = process.env.UPSTREAM, here = fileURLToPath(new URL('..', import.meta.url));
if (!upstream) throw new Error('Set UPSTREAM to a clone of smartcrop.js.');
const types = { js: 'text/javascript', html: 'text/html', jpg: 'image/jpeg', wasm: 'application/wasm' };
const page = (load) => `<!doctype html><div id="mocha"></div><script src="/own/node_modules/mocha/mocha.js"></script>
<script src="/own/node_modules/chai/chai.js"></script><script src="/own/smartcrop.js"></script>
<script>window.ready = ${load ? "smartcrop.load('/own/smartcrop.wasm')" : 'Promise.resolve()'};</script><script src="/test/smartcrop.js"></script>`;

const server = createServer(async (q, r) => {
  const path = normalize(new URL(q.url, 'http://x').pathname);
  try {
    const body = path === '/js.html' ? page(false) : path === '/wasm.html' ? page(true)
      : await readFile(path.startsWith('/own/') ? join(here, path.slice(5)) : join(upstream, path));
    r.writeHead(200, { 'content-type': types[path.split('.').pop()] || 'application/octet-stream' }).end(body);
  } catch { r.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch(), base = `http://127.0.0.1:${server.address().port}`;
let failed = false;

await Promise.all(['js', 'wasm'].map(async (name) => {
  const p = await browser.newPage();
  await p.goto(`${base}/${name}.html`);
  const { passes, failures } = await p.evaluate(() => window.ready.then(() => new Promise((done) => {
    const failures = [];
    const run = mocha.run(() => done({ passes: run.stats.passes, failures })).on('fail', (t, e) => failures.push(`${t.fullTitle()}: ${e.message}`));
  })));
  console.log(`smartcrop.js tests, ${name}: ${passes} passed, ${failures.length} failed`, ...failures);
  failed ||= failures.length > 0 || passes === 0;
}));

const photos = (await readdir(join(upstream, 'examples/images'), { recursive: true })).filter((f) => /\.jpg$/i.test(f) && !/(^|\/)\._/.test(f));
const p = await browser.newPage();
await p.goto(`${base}/js.html`);
const { compared, different } = await p.evaluate(async (photos) => {
  const js = window.smartcrop;
  await new Promise((done) => document.head.append(Object.assign(document.createElement('script'), { src: '/own/smartcrop.js?2', onload: done })));
  const wasm = window.smartcrop;
  let calls = 0, compared = 0;
  const { instantiate } = WebAssembly;
  WebAssembly.instantiate = async (b) => {
    const { instance } = await instantiate(b), { analyse, ...rest } = instance.exports;
    return { instance: { exports: { ...rest, analyse: (...a) => { calls++; return analyse(...a); } } } };
  };
  await wasm.load('/own/smartcrop.wasm');
  const different = [];
  for (const photo of photos) {
    const img = Object.assign(new Image(), { src: `/examples/images/${photo}` });
    await img.decode();
    const boost = [{ x: img.width / 3, y: img.height / 4, width: img.width / 5, height: img.height / 5, weight: 1 }];
    for (const o of [{ width: 100, height: 100 }, { width: 160, height: 90 }, { width: 90, height: 160, minScale: 0.8 }, { width: 100, height: 100, ruleOfThirds: false }, { width: 100, height: 100, boost }]) {
      const [a, b] = [await js.crop(img, o), await wasm.crop(img, o)].map((x) => JSON.stringify(x));
      compared++;
      if (a !== b || calls !== compared) different.push(photo, a, b);
    }
  }
  return { compared, different };
}, photos);
console.log(`sample photos: ${photos.length}, crops compared: ${compared}, different: ${different.length}`, ...different.slice(0, 3));
failed ||= compared === 0 || different.length > 0;
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
