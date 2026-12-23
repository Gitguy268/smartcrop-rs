import { copyFileSync } from 'node:fs';
const target = process.env.CARGO_TARGET_DIR || 'target';
copyFileSync(`${target}/wasm32-unknown-unknown/release/smartcrop_rs.wasm`, 'smartcrop.wasm');
