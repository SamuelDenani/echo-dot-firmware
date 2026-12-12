#include "test.h"

int test_checks, test_failures;

void suite_state(void);
void suite_light(void);
void suite_sound(void);

void run(aro_t *a, uint32_t ms, uint32_t dt_ms) {
  for (uint32_t t = 0; t < ms; t += dt_ms) aro_tick(a, dt_ms);
}

heard_t hear(aro_t *a) {
  heard_t heard = {{0}};
  for (aro_sound_t s = aro_next_sound(a); s != ARO_SND_NONE; s = aro_next_sound(a)) heard.n[s]++;
  return heard;
}

aro_t booted(void) {
  aro_t a;
  aro_init(&a);
  run(&a, ARO_BOOT_MS + 400, 10);
  hear(&a);
  return a;
}

void press(aro_t *a, aro_button_t button) {
  aro_button(a, button, true);
  aro_button(a, button, false);
}

uint32_t brightness(const aro_t *a, int led) {
  const uint8_t *p = aro_leds(a) + led * 3;
  return (uint32_t)p[0] + p[1] + p[2];
}

uint32_t total_light(const aro_t *a) {
  uint32_t sum = 0;
  for (int i = 0; i < ARO_LED_COUNT; i++) sum += brightness(a, i);
  return sum;
}

int brightest(const aro_t *a) {
  int best = 0;
  for (int i = 1; i < ARO_LED_COUNT; i++)
    if (brightness(a, i) > brightness(a, best)) best = i;
  return best;
}

int main(void) {
  suite_state();
  suite_light();
  suite_sound();
  printf("%d checks, %d failed\n", test_checks, test_failures);
  return test_failures != 0;
}
