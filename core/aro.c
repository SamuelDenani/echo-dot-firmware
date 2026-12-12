/* State machine: what the device is doing. What it looks and sounds like lives in aro_light.c / aro_sound.c. */
#include "aro_internal.h"

#define REPEAT_DELAY_MS 500u
#define REPEAT_EVERY_MS 150u
#define FLASH_CONFIRM_MS 420u
#define FLASH_ERROR_MS 700u
#define LAMP_EASE_MS 240u

static void push_sound(aro_t *a, aro_sound_t sound) {
  if (a->sound_count == ARO_SOUND_QUEUE) { /* full: drop the oldest, the newest is the one that matters */
    a->sound_head = (uint8_t)((a->sound_head + 1u) % ARO_SOUND_QUEUE);
    a->sound_count--;
  }
  a->sounds[(a->sound_head + a->sound_count) % ARO_SOUND_QUEUE] = (uint8_t)sound;
  a->sound_count++;
}

static void flash(aro_t *a, bool error) {
  a->flash_is_error = error;
  a->flash_left_ms = error ? FLASH_ERROR_MS : FLASH_CONFIRM_MS;
  a->layer[L_FLASH].age_ms = 0; /* restart the envelope even if the last flash is still fading */
  push_sound(a, error ? ARO_SND_ERROR : ARO_SND_CONFIRM);
}

static void stop_listening(aro_t *a) {
  a->listen_left_ms = 0;
  a->think_left_ms = 0;
}

static void set_volume(aro_t *a, int32_t volume) {
  if (volume < 0) volume = 0;
  if (volume > ARO_VOLUME_MAX) volume = ARO_VOLUME_MAX;
  a->volume = (uint8_t)volume;
  a->volume_show_ms = ARO_VOLUME_SHOW_MS;
  push_sound(a, ARO_SND_VOLUME);
}

static void dismiss_alarm(aro_t *a) {
  a->alarm_left_ms = 0;
  a->timer_total_ms = 0;
  push_sound(a, ARO_SND_END);
}

/* Counts a timer down; true on the tick it reaches zero. */
static bool expire(uint32_t *left_ms, uint32_t dt_ms) {
  if (*left_ms == 0) return false;
  if (*left_ms > dt_ms) {
    *left_ms -= dt_ms;
    return false;
  }
  *left_ms = 0;
  return true;
}

static void tick_alarm(aro_t *a, uint32_t dt_ms) {
  if (!a->alarm_left_ms) return;
  if (expire(&a->alarm_left_ms, dt_ms)) {
    a->timer_total_ms = 0;
    return;
  }
  if (a->listen_left_ms || a->think_left_ms) return; /* ducked while someone is talking to it */
  if (a->alarm_beat_ms > dt_ms) {
    a->alarm_beat_ms -= dt_ms;
    return;
  }
  push_sound(a, ARO_SND_ALARM);
  /* carry the remainder so sound and light stay on the same beat whatever the frame rate */
  a->alarm_beat_ms = ARO_ALARM_BEAT_MS - (dt_ms - a->alarm_beat_ms) % ARO_ALARM_BEAT_MS;
}

static void tick_repeat(aro_t *a, uint32_t dt_ms) {
  for (int b = ARO_BTN_VOL_UP; b <= ARO_BTN_VOL_DOWN; b++) {
    if (!a->down[b]) continue;
    a->held_ms[b] += dt_ms > 1000u ? 1000u : dt_ms; /* a stalled clock must not replay a burst of repeats */
    while (a->held_ms[b] >= REPEAT_DELAY_MS + REPEAT_EVERY_MS) {
      a->held_ms[b] -= REPEAT_EVERY_MS;
      set_volume(a, a->volume + (b == ARO_BTN_VOL_UP ? 1 : -1));
    }
  }
}

static void ease_lamp(aro_t *a, uint32_t dt_ms) {
  float k = dt_ms >= LAMP_EASE_MS ? 1.0f : (float)dt_ms / (float)LAMP_EASE_MS;
  for (int c = 0; c < 3; c++) a->lamp_rgb[c] += (a->lamp_target[c] - a->lamp_rgb[c]) * k;
}

static void press_action(aro_t *a) {
  if (a->muted) { /* the mic is off: say so instead of pretending to listen */
    flash(a, true);
    return;
  }
  if (a->listen_left_ms || a->think_left_ms) {
    stop_listening(a);
    push_sound(a, ARO_SND_END);
    return;
  }
  aro_wake(a);
}

static void press_mute(aro_t *a) {
  a->muted = !a->muted;
  if (a->muted) stop_listening(a);
  push_sound(a, a->muted ? ARO_SND_MUTE_ON : ARO_SND_MUTE_OFF);
}

void aro_init(aro_t *a) {
  uint8_t *bytes = (uint8_t *)a;
  for (uint32_t i = 0; i < sizeof *a; i++) bytes[i] = 0;
  a->boot_left_ms = ARO_BOOT_MS;
  a->volume = ARO_VOLUME_MAX / 2;
  a->lamp_target[0] = a->lamp_rgb[0] = 1.00f; /* warm white until someone asks for a colour */
  a->lamp_target[1] = a->lamp_rgb[1] = 0.72f;
  a->lamp_target[2] = a->lamp_rgb[2] = 0.42f;
  push_sound(a, ARO_SND_BOOT);
}

void aro_tick(aro_t *a, uint32_t dt_ms) {
  expire(&a->boot_left_ms, dt_ms);
  if (expire(&a->listen_left_ms, dt_ms)) push_sound(a, ARO_SND_END);
  if (expire(&a->think_left_ms, dt_ms)) flash(a, true);
  if (expire(&a->timer_left_ms, dt_ms)) {
    a->alarm_left_ms = ARO_ALARM_MS;
    a->alarm_beat_ms = 0;
  }
  tick_alarm(a, dt_ms);
  expire(&a->volume_show_ms, dt_ms);
  expire(&a->flash_left_ms, dt_ms);
  tick_repeat(a, dt_ms);
  ease_lamp(a, dt_ms);
  aro_render_layers(a, dt_ms);
}

void aro_button(aro_t *a, aro_button_t button, bool down) {
  if (a->boot_left_ms || (unsigned)button >= ARO_BTN_COUNT || a->down[button] == down) return;
  a->down[button] = down;
  a->held_ms[button] = 0;
  if (!down) return;
  if (a->alarm_left_ms) { /* any button silences a ringing alarm, and does nothing else */
    dismiss_alarm(a);
    return;
  }
  switch (button) {
    case ARO_BTN_ACTION: press_action(a); break;
    case ARO_BTN_MUTE: press_mute(a); break;
    case ARO_BTN_VOL_UP: set_volume(a, a->volume + 1); break;
    default: set_volume(a, a->volume - 1); break;
  }
}

void aro_wake(aro_t *a) {
  if (a->boot_left_ms || a->muted) return;
  if (!a->listen_left_ms) push_sound(a, ARO_SND_WAKE);
  a->think_left_ms = 0;
  a->listen_left_ms = ARO_LISTEN_MS;
}

void aro_speech_end(aro_t *a) {
  if (!a->listen_left_ms) return;
  a->listen_left_ms = 0;
  a->think_left_ms = ARO_THINK_MS;
}

void aro_intent(aro_t *a, aro_intent_t intent, int32_t arg) {
  if (a->boot_left_ms) return;
  stop_listening(a);
  switch (intent) {
    case ARO_INTENT_STOP:
      if (a->alarm_left_ms) dismiss_alarm(a);
      else push_sound(a, ARO_SND_END);
      return;
    case ARO_INTENT_TIMER_SET:
      if (arg < 1 || arg > ARO_TIMER_MAX_S) break;
      a->timer_total_ms = a->timer_left_ms = (uint32_t)arg * 1000u;
      a->alarm_left_ms = 0;
      flash(a, false);
      return;
    case ARO_INTENT_TIMER_CANCEL:
      if (!a->timer_left_ms && !a->alarm_left_ms) break;
      a->timer_left_ms = a->timer_total_ms = a->alarm_left_ms = 0;
      flash(a, false);
      return;
    case ARO_INTENT_VOLUME_SET: set_volume(a, arg); return;
    case ARO_INTENT_VOLUME_UP: set_volume(a, a->volume + 1); return;
    case ARO_INTENT_VOLUME_DOWN: set_volume(a, a->volume - 1); return;
    case ARO_INTENT_LAMP_COLOR:
      for (int c = 0; c < 3; c++) a->lamp_target[c] = (float)(((uint32_t)arg >> (16 - 8 * c)) & 0xffu) / 255.0f;
      a->lamp_on = true;
      flash(a, false);
      return;
    case ARO_INTENT_LAMP_ON:
    case ARO_INTENT_LAMP_OFF:
      a->lamp_on = intent == ARO_INTENT_LAMP_ON;
      flash(a, false);
      return;
    default: break;
  }
  flash(a, true); /* not understood, or an argument that cannot be honoured */
}

void aro_set_bearing(aro_t *a, float turns) { a->bearing = aro_wrap(turns); }

const uint8_t *aro_leds(const aro_t *a) { return a->leds; }

aro_sound_t aro_next_sound(aro_t *a) {
  if (!a->sound_count) return ARO_SND_NONE;
  aro_sound_t sound = (aro_sound_t)a->sounds[a->sound_head];
  a->sound_head = (uint8_t)((a->sound_head + 1u) % ARO_SOUND_QUEUE);
  a->sound_count--;
  return sound;
}

aro_mode_t aro_mode(const aro_t *a) {
  if (a->boot_left_ms) return ARO_MODE_BOOT;
  if (a->listen_left_ms) return ARO_MODE_LISTENING;
  if (a->think_left_ms) return ARO_MODE_THINKING;
  if (a->alarm_left_ms) return ARO_MODE_ALARM;
  return ARO_MODE_IDLE;
}

uint8_t aro_volume(const aro_t *a) { return a->volume; }
bool aro_muted(const aro_t *a) { return a->muted; }
bool aro_lamp_on(const aro_t *a) { return a->lamp_on; }
uint32_t aro_timer_left_ms(const aro_t *a) { return a->timer_left_ms; }
uint32_t aro_timer_total_ms(const aro_t *a) { return a->timer_total_ms; }
