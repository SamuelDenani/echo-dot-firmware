# Aro firmware (ESP32-S3)

The ESP-IDF project that puts the core (`../core`) on real hardware. Three tasks share it:

- **core** owns the device state and ticks it every 10 ms: buttons in, the ring and the chimes out.
- **audio** plays the chimes the core synthesises on the amplifier.
- **voice** listens for the wake word (`computer`) and then for one of the phrases in
  [`main/commands.h`](main/commands.h), all on the chip, with ESP-SR.

**Nobody has run this on a board yet.** It builds, its logic is tested on the host and the image boots
in an emulator, and that is all: see [What is verified](#what-is-verified).

## Parts

| Part | Notes |
|---|---|
| ESP32-S3-DevKitC-1-N16R8 | 16 MB flash, 8 MB octal PSRAM. The PSRAM is required: the speech models run in it. |
| WS2812B ring, 12 LEDs | 5 V. LED 0 faces the user, indices run clockwise. |
| INMP441 I2S microphone | 3.3 V. |
| MAX98357A I2S amplifier | 5 V, with a small 4 to 8 ohm speaker. |
| 4 tactile buttons | Each between a pin and GND. The pull-ups are internal. |

## Wiring

The pins are in [`main/board.h`](main/board.h) and only there: the firmware and the site both read that
file. What a pin map cannot say:

- **INMP441**: `VDD` to 3V3, `GND` to GND, `L/R` to GND. The firmware reads the left slot.
- **MAX98357A**: `Vin` to 5V, `GND` to GND. Leave `GAIN` unconnected (9 dB) and `SD` as the breakout
  ships it; the firmware sends the same sample on both channels, so any channel setting plays it.
- **Ring**: `5V` and `GND` to the board's 5V and GND, `DIN` to the data pin. The board drives it at
  3.3 V, below what a WS2812B powered from 5 V asks for; if the colours glitch, add a level shifter.
- **Buttons**: one leg to the pin, the other to GND.

## Build

Docker is all you need. The script runs the official ESP-IDF image (v5.5.6) against the repository:

```bash
firmware/build.sh
```

It leaves two files in `firmware/dist/`:

- `aro-esp32s3.bin`: bootloader, partition table, app and speech models in one image, for offset 0.
- `manifest.json`: the [ESP Web Tools](https://esphome.github.io/esp-web-tools/) manifest that points
  at it. The version comes from [`version.txt`](version.txt), which is also built into the image.

The first build downloads the image (about 5 GB) and the speech components.

## Flash

From a browser, serve `firmware/dist/` and point an ESP Web Tools install button at `manifest.json`.
From a terminal, with [esptool](https://docs.espressif.com/projects/esptool/) and the board on USB:

```bash
esptool.py --chip esp32s3 write_flash 0x0 firmware/dist/aro-esp32s3.bin
```

The log is on the board's UART port at 115200 baud, in Portuguese. When it says `Pronto`, say
`computer` or press the action button.

## Test

```bash
make -C firmware/test test
```

runs the logic that needs no hardware (button debounce, the recogniser's command ids, the volume
curve, the microphone sample conversion, how the voice task follows a conversation) on the host under
ASan and UBSan, with the same harness as `core/test`.

## What is verified

| | How |
|---|---|
| The firmware builds for the ESP32-S3 | `firmware/build.sh`, here and in CI (the `Firmware` job) |
| The image is well formed | each part compared against its offset in the merged image; `esptool.py image_info` |
| The hardware-free logic | `make -C firmware/test test`; each of 24 seeded bugs made it fail |
| It boots, loads the models and accepts every phrase | the image run in Espressif's QEMU with 8 MB of PSRAM: it reaches `Pronto` and MultiNet refuses none of the 47 phrases |
| The tasks work together | a throwaway copy in QEMU, with scripted buttons, a faked recogniser and the ring and audio writes stubbed out: open, cancel, mute, time-out, timer, alarm, volume repeat |

What is **not** verified, because it takes a board:

- Any sound in or out. QEMU has no I2S, and it cannot run the recognisers (it stops at an
  instruction ESP-SR uses), so not one word has been recognised by this firmware.
- The ring. QEMU has no RMT.
- Every value that needs measuring. Each is marked in the source by a comment starting `shortcut:`
  that says what was assumed and when to revisit it:

  ```bash
  grep -rn 'shortcut:' firmware/main
  ```

  They cover the microphone gain, the speaker gain ceiling and the size of a volume step, the button
  debounce time, the recogniser's sensitivity and time window, how phrases become phonemes, and the
  task stack sizes.

The speaker gain is deliberately low. By the MAX98357A datasheet's figures, at full volume and the
default gain the loudest chime peaks near 0.6 V rms, about 40 mW into 8 ohm. Raise `GAIN_CEILING` in
`main/pcm.c` once you know what your speaker can take.
