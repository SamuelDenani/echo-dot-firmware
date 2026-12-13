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
app/        the app: an Aro in the hand, one screen for the phone
hub/        the part that runs in the homelab: Portuguese ears, and the app's server
firmware/   ESP-IDF project for the ESP32-S3
deploy/     what runs on the public server
```

## Three bodies

The chip works alone and offline. Two more bodies give it what a chip cannot do. The audio never
leaves home; only the text of a sentence the rules do not understand goes to Claude, through the
bridge, and nothing keeps it:

- **Hub** (`hub/`): a small Node service for the homelab. `POST /api/hear` takes an utterance
  and answers `{transcript, intent, arg}`: the homelab's own Whisper transcribes Portuguese and
  the same rules the page uses turn the sentence into one of the device's intents. It keeps no
  audio and no transcript, and it creates no secret: the Whisper key stays in `homelab-whisper`
  and is handed over when the stack comes up.

  ```bash
  docker compose --env-file ~/Code/homelab-whisper/.env -f hub/compose.yml up -d --build
  ```

  What the rules do not understand goes, as text and never as audio, to Claude Haiku through
  [`homelab-ponte`](https://github.com/SamuelDenani/homelab-ponte) (`POST /v1/route`), with the
  five commands as tools (`hub/router.ts`). The answer gains `source` (`rules` or `router`) and,
  when Haiku answers a question instead of picking a command, `reply`. The hub needs `BRIDGE_URL`
  in the shell (the same the `ponte` CLI uses) and no secret; `ROUTER=off` turns it off. See
  [docs/router.md](docs/router.md) for how to check it and measure it.

- **App** (`app/`): an installable web app served by the hub. The ring, its four keys,
  hold-to-talk in Portuguese, timers, volume, lamp. It is the page's device with different
  ears, so it shares the core, the views and the controls.

The hub listens on the desktop's loopback only. A phone reaches it over the tailnet
(`tailscale serve --bg --https=443 http://127.0.0.1:8787` on the machine that runs it).

## Working on it

Tools are pinned in `.mise.toml` (Node, Zig for the wasm build): `mise install`.

```bash
npm install
npm run dev          # the site, with the firmware compiled to wasm on start
npm test             # the page and the app in headless Chromium, the hub in Node
make -C core test    # the C core on the host, with sanitizers
make -C core coverage
```

Quality is gated by [loopwright](https://github.com/SamuelDenani/loopwright):
see `CLAUDE.md`.

## License

MIT, see [`LICENSE`](LICENSE).
