# Aro

**Open firmware for a light-ring smart speaker.** A puck with twelve LEDs, four
buttons, a microphone and a speaker, built on an ESP32-S3. It wakes to a word,
understands a small set of commands, keeps time, and tells you what it is doing
with light and sound. It never talks to a server.

The whole behaviour lives in one portable C99 core (`core/`): no heap, no libc,
no globals. The same file is compiled three ways:

| Target | What runs it | Where |
|---|---|---|
| Host | the test suite, under ASan + UBSan | `make -C core test` |
| WebAssembly | the website: the ring you see there is the firmware running | `src/` |
| ESP32-S3 | the device | `firmware/` |

Not affiliated with Amazon. "Echo Dot" names the form factor this project grew
out of, nothing more; Aro targets open hardware you build yourself.

## Layout

```
core/       the device: state machine, light language, chime synthesiser, tests
src/        the site (TypeScript, no framework) and the WebAssembly bindings
firmware/   ESP-IDF project for the ESP32-S3
deploy/     what runs on the server
```

## Working on it

Tools are pinned in `.mise.toml` (Node, Zig for the wasm build): `mise install`.

```bash
npm install
npm run dev          # the site, with the firmware compiled to wasm on start
npm test             # browser tests in headless Chromium (real WebGL, real wasm)
make -C core test    # the C core on the host, with sanitizers
make -C core coverage
```

Quality is gated by [loopwright](https://github.com/SamuelDenani/loopwright):
see `CLAUDE.md`.

## License

MIT, see [`LICENSE`](LICENSE).
