/* Shared by the core's own files. Nothing here is part of the public contract. */
#ifndef ARO_INTERNAL_H
#define ARO_INTERNAL_H

#include "aro.h"

/* Painted bottom to top: a higher layer covers the ones below it. */
enum { L_LAMP, L_TIMER, L_MUTED, L_VOLUME, L_LISTEN, L_THINK, L_ALARM, L_FLASH, L_BOOT };

static inline float aro_clamp01(float x) { return x < 0.0f ? 0.0f : (x > 1.0f ? 1.0f : x); }

/* fractional part, always 0..1, also for negative input */
static inline float aro_wrap(float x) {
  float f = x - (float)(int32_t)x;
  return f < 0.0f ? f + 1.0f : f;
}

static inline float aro_smooth(float x) {
  x = aro_clamp01(x);
  return x * x * (3.0f - 2.0f * x);
}

/* Sine of an angle in turns, error under 0.1%. Hand-rolled so the wasm build imports nothing. */
static inline float aro_sin(float turns) {
  float p = aro_wrap(turns);
  if (p > 0.5f) p -= 1.0f;
  float y = 8.0f * p - 16.0f * p * (p < 0.0f ? -p : p);
  return 0.225f * (y * (y < 0.0f ? -y : y) - y) + y;
}

/* Steps the layer fades and paints the frame into a->leds. */
void aro_render_layers(aro_t *a, uint32_t dt_ms);

#endif
