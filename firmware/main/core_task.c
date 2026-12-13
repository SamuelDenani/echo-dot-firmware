/* The task that owns the device: buttons and voice events in, light and chimes out, every 10 ms. */
#include "driver/gpio.h"
#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "led_strip.h"

#include "board.h"
#include "debounce.h"
#include "tasks.h"

#define TICK_MS 10

static const gpio_num_t BUTTON_PIN[ARO_BTN_COUNT] = {
    [ARO_BTN_ACTION] = ARO_PIN_BTN_ACTION,
    [ARO_BTN_MUTE] = ARO_PIN_BTN_MUTE,
    [ARO_BTN_VOL_UP] = ARO_PIN_BTN_VOL_UP,
    [ARO_BTN_VOL_DOWN] = ARO_PIN_BTN_VOL_DOWN,
};

static aro_t aro; /* this task's alone */
static led_strip_handle_t ring;

static void hardware_open(void) {
  gpio_config_t buttons = {.mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE}; /* a press pulls the pin to GND */
  for (int b = 0; b < ARO_BTN_COUNT; b++) buttons.pin_bit_mask |= 1ULL << BUTTON_PIN[b];
  ESP_ERROR_CHECK(gpio_config(&buttons));

  led_strip_config_t strip = {
      .strip_gpio_num = ARO_PIN_RING_DATA,
      .max_leds = ARO_LED_COUNT,
      .led_model = LED_MODEL_WS2812,
      .color_component_format = LED_STRIP_COLOR_COMPONENT_FMT_GRB,
  };
  /* With DMA the whole frame is queued before it starts: a late interrupt, and the audio brings many, cannot corrupt the colours. */
  led_strip_rmt_config_t rmt = {.mem_block_symbols = 1024, .flags.with_dma = true};
  ESP_ERROR_CHECK(led_strip_new_rmt_device(&strip, &rmt, &ring));
}

/* Tells the voice task what it may know. Called after every change so that a conversation closed and
   reopened within one tick still counts as two. */
static void publish(void) {
  static bool talking;
  aro_mode_t mode = aro_mode(&aro);
  bool now = mode == ARO_MODE_LISTENING || mode == ARO_MODE_THINKING;
  if (now != talking) atomic_fetch_add(&talk_epoch, 1);
  talking = now;
  atomic_store(&mic_muted, aro_muted(&aro));
}

static void read_buttons(void) {
  static debounce_t button[ARO_BTN_COUNT];
  for (int b = 0; b < ARO_BTN_COUNT; b++)
    if (debounce_step(&button[b], gpio_get_level(BUTTON_PIN[b]) == 0)) aro_button(&aro, (aro_button_t)b, button[b].down);
  publish();
}

static void hear_voice(void) {
  voice_event_t event;
  while (xQueueReceive(voice_events, &event, 0)) {
    switch (event.kind) {
      case VOICE_WAKE: aro_wake(&aro); break;
      case VOICE_SPEECH_END: aro_speech_end(&aro); break;
      case VOICE_INTENT: aro_intent(&aro, event.intent, event.arg); break;
    }
    publish();
  }
}

static void show_ring(void) {
  const uint8_t *rgb = aro_leds(&aro);
  for (int i = 0; i < ARO_LED_COUNT; i++) led_strip_set_pixel(ring, i, rgb[3 * i], rgb[3 * i + 1], rgb[3 * i + 2]);
  ESP_ERROR_CHECK_WITHOUT_ABORT(led_strip_refresh(ring));
}

static void send_chimes(void) {
  for (aro_sound_t sound = aro_next_sound(&aro); sound != ARO_SND_NONE; sound = aro_next_sound(&aro)) {
    chime_t chime = {sound, aro_volume(&aro)};
    xQueueOverwrite(chimes, &chime);
  }
}

void core_task(void *arg) {
  hardware_open();
  aro_init(&aro);
  TickType_t woke = xTaskGetTickCount();
  for (;;) {
    read_buttons();
    hear_voice();
    aro_tick(&aro, TICK_MS);
    publish();
    show_ring();
    send_chimes();
    xTaskDelayUntil(&woke, pdMS_TO_TICKS(TICK_MS)); /* anchored to the tick count: a late frame does not slow the device's clock */
  }
}
