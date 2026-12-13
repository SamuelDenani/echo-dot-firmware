/*
 * Aro core: the whole behaviour of the device in portable C99.
 * No heap, no libc, no globals. Feed it time, buttons and intents;
 * read back LED duties and sound events. The same file runs on the
 * ESP32-S3, in the browser (WebAssembly) and in the host tests.
 */
#ifndef ARO_H
#define ARO_H

#include <stdbool.h>
#include <stdint.h>

#ifndef ARO_LED_COUNT
#define ARO_LED_COUNT 12
#endif

/* shortcut: 350 mA assumes a USB port also feeding the amp; raise it when the ring has its own 5 V rail */
#ifndef ARO_POWER_BUDGET_MA
#define ARO_POWER_BUDGET_MA 350u
#endif

#define ARO_BOOT_MS 2400u
#define ARO_LISTEN_MS 8000u
#define ARO_THINK_MS 10000u /* long enough for a recogniser that is not on the chip: a hub at home took 4.5 s */
#define ARO_ALARM_MS 180000u /* an unanswered alarm gives up after 3 minutes */
#define ARO_ALARM_BEAT_MS 1000u
#define ARO_VOLUME_SHOW_MS 1600u
#define ARO_VOLUME_MAX 10
#define ARO_TIMER_MAX_S 86400

#if defined(__wasm__)
#define ARO_API __attribute__((visibility("default")))
#else
#define ARO_API
#endif

/* Numeric values are part of the contract: the web bindings and the firmware tables use them. */
typedef enum {
  ARO_BTN_ACTION = 0,
  ARO_BTN_MUTE = 1,
  ARO_BTN_VOL_UP = 2,
  ARO_BTN_VOL_DOWN = 3,
  ARO_BTN_COUNT = 4
} aro_button_t;

typedef enum {
  ARO_MODE_BOOT = 0,
  ARO_MODE_IDLE = 1,
  ARO_MODE_LISTENING = 2,
  ARO_MODE_THINKING = 3,
  ARO_MODE_ALARM = 4
} aro_mode_t;

typedef enum {
  ARO_INTENT_UNKNOWN = 0, /* heard something, understood nothing */
  ARO_INTENT_STOP = 1,
  ARO_INTENT_TIMER_SET = 2, /* arg: seconds, 1..ARO_TIMER_MAX_S */
  ARO_INTENT_TIMER_CANCEL = 3,
  ARO_INTENT_VOLUME_SET = 4, /* arg: 0..ARO_VOLUME_MAX */
  ARO_INTENT_VOLUME_UP = 5,
  ARO_INTENT_VOLUME_DOWN = 6,
  ARO_INTENT_LAMP_ON = 7,
  ARO_INTENT_LAMP_OFF = 8,
  ARO_INTENT_LAMP_COLOR = 9 /* arg: 0xRRGGBB */
} aro_intent_t;

typedef enum {
  ARO_SND_NONE = 0,
  ARO_SND_BOOT = 1,
  ARO_SND_WAKE = 2,
  ARO_SND_END = 3,
  ARO_SND_CONFIRM = 4,
  ARO_SND_ERROR = 5,
  ARO_SND_VOLUME = 6,
  ARO_SND_MUTE_ON = 7,
  ARO_SND_MUTE_OFF = 8,
  ARO_SND_ALARM = 9,
  ARO_SND_COUNT = 10
} aro_sound_t;

#define ARO_LAYER_COUNT 9
#define ARO_SOUND_QUEUE 8

/* Treat as opaque. It lives in the header only so callers can allocate it statically. */
typedef struct aro {
  uint32_t boot_left_ms;
  uint32_t listen_left_ms;
  uint32_t think_left_ms;
  uint32_t alarm_left_ms;
  uint32_t alarm_beat_ms;
  uint32_t timer_total_ms;
  uint32_t timer_left_ms;
  uint32_t volume_show_ms;
  uint32_t flash_left_ms;
  uint32_t held_ms[ARO_BTN_COUNT];
  bool down[ARO_BTN_COUNT];
  bool muted;
  bool lamp_on;
  bool flash_is_error;
  uint8_t volume;
  float bearing;
  float lamp_rgb[3];
  float lamp_target[3];
  struct {
    float opacity;
    uint32_t age_ms;
  } layer[ARO_LAYER_COUNT];
  uint8_t leds[ARO_LED_COUNT * 3];
  uint8_t dither[ARO_LED_COUNT * 3];
  uint8_t sounds[ARO_SOUND_QUEUE];
  uint8_t sound_head;
  uint8_t sound_count;
} aro_t;

/* Power on: starts the boot animation and queues the boot chime. */
ARO_API void aro_init(aro_t *a);

/* Advance time. Call it at the LED refresh rate (60-100 Hz); any dt is safe. */
ARO_API void aro_tick(aro_t *a, uint32_t dt_ms);

/* Raw button edges. Debounce in the HAL; the core handles repeat and meaning. */
ARO_API void aro_button(aro_t *a, aro_button_t button, bool down);

/* The wake word was heard. Ignored while the microphone is muted. */
ARO_API void aro_wake(aro_t *a);

/* The speaker went quiet: the recogniser is now deciding. */
ARO_API void aro_speech_end(aro_t *a);

/* The recogniser understood (or not: ARO_INTENT_UNKNOWN). */
ARO_API void aro_intent(aro_t *a, aro_intent_t intent, int32_t arg);

/* Where the voice comes from, in turns around the ring (0 = LED 0, clockwise). */
ARO_API void aro_set_bearing(aro_t *a, float turns);

/* ARO_LED_COUNT * 3 bytes: R, G, B PWM duty for each LED, valid until the next tick. */
ARO_API const uint8_t *aro_leds(const aro_t *a);

/* Pops the next sound to play, ARO_SND_NONE when the queue is empty. */
ARO_API aro_sound_t aro_next_sound(aro_t *a);

ARO_API aro_mode_t aro_mode(const aro_t *a);
ARO_API uint8_t aro_volume(const aro_t *a);
ARO_API bool aro_muted(const aro_t *a);
ARO_API bool aro_lamp_on(const aro_t *a);
ARO_API uint32_t aro_timer_left_ms(const aro_t *a);
ARO_API uint32_t aro_timer_total_ms(const aro_t *a);

/* Chimes are synthesised, not stored: length in samples, then mono 16-bit PCM. */
ARO_API uint32_t aro_sound_samples(aro_sound_t sound, uint32_t rate_hz);
ARO_API void aro_sound_render(aro_sound_t sound, uint32_t rate_hz, uint32_t offset, int16_t *out, uint32_t count);

#endif
