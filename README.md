# smartcrop-rs

[smartcrop.js](https://github.com/jwagner/smartcrop.js) 2.0.5 by Jonas Wagner, with its analysis in Rust (WebAssembly). It finds a good crop for a photo. You call it the same way and get exactly the same crops and scores, faster.

| M4 MacBook Air, Node, median | JavaScript | WebAssembly | |
|---|---:|---:|---:|
| 384 x 256 (the size normal use shrinks photos to) | 16 ms | 2.2 ms | 7x |
| 384 x 256, `minScale: 0.5` | 122 ms | 6.3 ms | 19x |
| 3000 x 2000, `prescale: false` | 650 ms | 66 ms | 10x |

These times leave out loading and shrinking the photo, which the browser's canvas does in both versions. For one photo at normal settings you will hardly notice the difference. It pays off for many photos, many scales or full-size analysis.

## Use

```html
<script src="smartcrop.js"></script>
<script type="module">
  await smartcrop.load('smartcrop.wasm'); // once; 24 kB
  const { topCrop } = await smartcrop.crop(img, { width: 100, height: 100 });
</script>
```

In Node, pass the bytes to `load()`. All options are those of smartcrop.js. Without `load()`, with `debug: true`, or with options that are not ordinary numbers, the original JavaScript does the work.

## Build and test

```sh
npm run build     # needs rustup with the wasm32-unknown-unknown target
npm test          # every option and 300 random cases, bit for bit against the JavaScript
npm run bench
UPSTREAM=/path/to/smartcrop.js npm run test:browser   # its own tests, and its 113 sample photos
```

`npm run test:browser` needs `npm install` and `npx playwright install chromium` first.

## Licence

MIT, like smartcrop.js. `smartcrop.js` in this folder is Jonas Wagner's file with `load()` added.
