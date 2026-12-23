# Contributing

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately: see [SECURITY.md](SECURITY.md).

The one rule: every crop and score stays identical to smartcrop.js, bit for bit. Ideas for choosing better crops belong in [smartcrop.js](https://github.com/jwagner/smartcrop.js).

## Making a change

1. Fork the repository and create a branch from `main`.
2. Change `src/lib.rs`, then run the commands under "Build and test" in the [README](README.md).
3. Run `cargo fmt --check` and `cargo clippy --release --locked -- -D warnings`.
4. Commit the rebuilt `smartcrop.wasm` too, so people can use the project without Rust.
5. Open a pull request with the template filled in.
