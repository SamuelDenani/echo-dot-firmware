/*
 * The light language. Every scene is a small pure function of time and state; the
 * compositor fades them over each other, then the output stage turns intent into PWM duty.
 * Colours are authored perceptually (0..1), LED 0 faces the user, indices run clockwise.
 */
#include "aro_internal.h"

#define FADE_IN_MS 160.0f
#define FADE_OUT_MS 300.0f
#define LED_CHANNEL_MA 20u /* shortcut: classic WS2812B worst case; measure your ring and adjust */
#define DUTY_MAX 65280u /* 255 << 8: full duty is exactly a fully lit 8-bit LED */

typedef struct {
  float r, g, b, a;
} px_t;

static const float MINT[3] = {0.25f, 1.00f, 0.80f}; /* attention: the device is with you */
static const float DEEP[3] = {0.00f, 0.20f, 0.28f};
static const float SKY[3] = {0.20f, 0.55f, 1.00f};
static const float WHITE[3] = {1.00f, 1.00f, 1.00f};
static const float AMBER[3] = {1.00f, 0.55f, 0.08f}; /* time */
static const float HOT[3] = {1.00f, 0.86f, 0.62f};
static const float RED[3] = {1.00f, 0.05f, 0.03f}; /* privacy and failure */
static const float EMBER[3] = {1.00f, 0.25f, 0.05f};

static px_t tint(const float c[3], float k, float alpha) {
  px_t p = {c[0] * k, c[1] * k, c[2] * k, alpha};
  return p;
}

static px_t mix(px_t x, px_t y, float k) {
  px_t p = {x.r + (y.r - x.r) * k, x.g + (y.g - x.g) * k, x.b + (y.b - x.b) * k, x.a + (y.a - x.a) * k};
  return p;
}

/* shortest way around the ring between two positions, in turns: 0..0.5 */
static float ring_dist(float x, float y) {
  float d = aro_wrap(x - y);
  return d > 0.5f ? 1.0f - d : d;
}

/* how much of an arc growing clockwise from LED 0 covers LED i: 0..1, soft at the tip */
static float arc(float fill, int i) { return aro_clamp01(fill * (float)ARO_LED_COUNT - (float)i); }

static px_t scene_timer(const aro_t *a, int i) {
  if (!a->timer_total_ms) return tint(AMBER, 0.0f, 0.0f);
  float left = (float)a->timer_left_ms / (float)a->timer_total_ms;
  float one = 1.0f / (float)ARO_LED_COUNT; /* the last LED stays lit until the very end */
  float k = 0.30f;
  if (a->timer_left_ms < 10000u) { /* last ten seconds: a beat on every second */
    float into = (float)(a->timer_left_ms % 1000u) / 1000.0f;
    k += 0.45f * into * into;
  }
  return tint(AMBER, k, arc(one + left * (1.0f - one), i));
}

static px_t scene_volume(const aro_t *a, int i) {
  return tint(WHITE, 0.05f + 0.75f * arc((float)a->volume / (float)ARO_VOLUME_MAX, i), 1.0f);
}

static px_t scene_listen(const aro_t *a, float u, float t) {
  float open = aro_smooth(t / 0.30f);
  float focus = aro_smooth(1.0f - ring_dist(u, a->bearing) / (0.10f + 0.16f * open));
  return mix(tint(DEEP, 1.0f, 1.0f), tint(MINT, 0.90f + 0.10f * aro_sin(t / 2.6f), 1.0f), focus);
}

/* brightness left by a comet whose head is at `head`, seen from position u */
static float comet(float u, float head) {
  float k = aro_clamp01(1.0f - aro_wrap(head - u) * 2.6f);
  return k * k;
}

static px_t scene_think(float u, float t) {
  float head = t * 0.85f;
  px_t p = mix(tint(DEEP, 0.6f, 1.0f), tint(MINT, 1.0f, 1.0f), comet(u, head));
  return mix(p, tint(SKY, 1.0f, 1.0f), comet(u, head + 0.5f));
}

static px_t scene_alarm(const aro_t *a) {
  float since = 1.0f - (float)a->alarm_beat_ms / (float)ARO_ALARM_BEAT_MS; /* 0 on the beat */
  float ding = aro_clamp01(1.0f - since / 0.14f);
  float dong = since < 0.16f ? 0.0f : aro_clamp01(1.0f - (since - 0.16f) / 0.30f);
  float hit = ding > dong ? ding : dong;
  return mix(tint(AMBER, 0.18f, 1.0f), tint(HOT, 1.0f, 1.0f), hit * hit);
}

static px_t scene_flash(const aro_t *a, float t) {
  if (a->flash_is_error) { /* two short ember pulses */
    float x = aro_clamp01(t / 0.70f) * 2.0f;
    float env = aro_sin(0.5f * (x > 1.0f ? x - 1.0f : x));
    return tint(EMBER, 1.0f, env);
  }
  float env = aro_sin(0.5f * aro_clamp01(t / 0.42f)); /* one soft bloom */
  return mix(tint(MINT, 1.0f, env), tint(WHITE, 1.0f, env), 0.45f);
}

static px_t scene_boot(float u, float t) {
  float front = aro_smooth(t / 1.30f) * (1.0f + 1.0f / (float)ARO_LED_COUNT); /* one lap, filling as it goes */
  float lit = aro_clamp01((front - u) * (float)ARO_LED_COUNT);
  float head = t < 1.30f ? aro_clamp01(1.0f - ring_dist(u, front) * (float)ARO_LED_COUNT * 0.5f) : 0.0f;
  float bloom = aro_smooth((t - 1.30f) / 0.40f);
  float out = 1.0f - aro_smooth((t - 1.70f) / 0.70f);
  px_t body = tint(MINT, 0.40f + 0.60f * bloom, lit * out);
  return mix(body, tint(WHITE, 1.0f, lit * out), head > bloom * 0.5f ? head : bloom * 0.5f);
}

static px_t scene(const aro_t *a, int layer, int i) {
  float u = (float)i / (float)ARO_LED_COUNT;
  float t = (float)a->layer[layer].age_ms / 1000.0f;
  switch (layer) {
    case L_LAMP: return tint(a->lamp_rgb, 0.85f, 1.0f);
    case L_TIMER: return scene_timer(a, i);
    case L_MUTED: return tint(RED, 0.45f, 1.0f);
    case L_VOLUME: return scene_volume(a, i);
    case L_LISTEN: return scene_listen(a, u, t);
    case L_THINK: return scene_think(u, t);
    case L_ALARM: return scene_alarm(a);
    case L_FLASH: return scene_flash(a, t);
    default: return scene_boot(u, t);
  }
}

static void step_layer(aro_t *a, int layer, bool on, uint32_t dt_ms) {
  float *opacity = &a->layer[layer].opacity;
  if (on && *opacity <= 0.0f) a->layer[layer].age_ms = 0; /* a fresh appearance plays from its start */
  *opacity = aro_clamp01(*opacity + (on ? (float)dt_ms / FADE_IN_MS : -(float)dt_ms / FADE_OUT_MS));
  if (*opacity > 0.0f) a->layer[layer].age_ms += dt_ms;
}

/* perceptual 0..1 to 16-bit PWM duty: between gamma 2.2 and 2.5, no table and no libm */
static uint32_t to_duty(float x) {
  x = aro_clamp01(x);
  return (uint32_t)(x * x * (0.5f + 0.5f * x) * (float)DUTY_MAX + 0.5f);
}

/* Scales the frame down when it would draw more current than the budget allows. */
static void limit_power(uint32_t duty[ARO_LED_COUNT * 3]) {
  const uint32_t budget = ARO_POWER_BUDGET_MA * DUTY_MAX / LED_CHANNEL_MA;
  uint32_t sum = 0;
  for (int k = 0; k < ARO_LED_COUNT * 3; k++) sum += duty[k];
  if (sum <= budget) return;
  float scale = (float)budget / (float)sum;
  for (int k = 0; k < ARO_LED_COUNT * 3; k++) duty[k] = (uint32_t)((float)duty[k] * scale);
}

void aro_render_layers(aro_t *a, uint32_t dt_ms) {
  bool talking = a->listen_left_ms || a->think_left_ms;
  step_layer(a, L_LAMP, a->lamp_on, dt_ms);
  step_layer(a, L_TIMER, a->timer_left_ms > 0, dt_ms);
  step_layer(a, L_MUTED, a->muted, dt_ms);
  step_layer(a, L_VOLUME, a->volume_show_ms > 0, dt_ms);
  step_layer(a, L_LISTEN, a->listen_left_ms > 0, dt_ms);
  step_layer(a, L_THINK, a->think_left_ms > 0, dt_ms);
  step_layer(a, L_ALARM, a->alarm_left_ms > 0 && !talking, dt_ms);
  step_layer(a, L_FLASH, a->flash_left_ms > 0, dt_ms);
  step_layer(a, L_BOOT, a->boot_left_ms > 0, dt_ms);

  uint32_t duty[ARO_LED_COUNT * 3];
  for (int i = 0; i < ARO_LED_COUNT; i++) {
    float rgb[3] = {0.0f, 0.0f, 0.0f};
    for (int layer = 0; layer < ARO_LAYER_COUNT; layer++) {
      if (a->layer[layer].opacity <= 0.0f) continue;
      px_t p = scene(a, layer, i);
      float k = p.a * a->layer[layer].opacity;
      rgb[0] += (p.r - rgb[0]) * k;
      rgb[1] += (p.g - rgb[1]) * k;
      rgb[2] += (p.b - rgb[2]) * k;
    }
    for (int c = 0; c < 3; c++) duty[i * 3 + c] = to_duty(rgb[c]);
  }
  limit_power(duty);

  /* 16-bit duty through an 8-bit LED: carry the remainder to the next frame so slow fades stay smooth.
     DUTY_MAX plus a full remainder still fits 16 bits, so the high byte never overflows. */
  for (int k = 0; k < ARO_LED_COUNT * 3; k++) {
    uint32_t acc = duty[k] + a->dither[k];
    a->leds[k] = (uint8_t)(acc >> 8);
    a->dither[k] = (uint8_t)(acc & 0xffu);
  }
}
