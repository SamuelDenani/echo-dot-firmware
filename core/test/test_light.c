/* What the ring shows: every claim here is read back from the bytes a LED strip would receive. */
#include "test.h"

static const uint8_t *led(const aro_t *a, int i) { return aro_leds(a) + i * 3; }

/* two LEDs showing the same colour: equal up to one dither step per channel */
static bool alike(const aro_t *a, int i, int j) {
  int diff = (int)brightness(a, i) - (int)brightness(a, j);
  return diff >= -3 && diff <= 3;
}

static void boot_sweeps_clockwise_from_the_front(void) {
  aro_t a;
  aro_init(&a);
  run(&a, 400, 10);
  CHECK(brightness(&a, 0) > 0);
  CHECK_EQ(brightness(&a, 8), 0);
  run(&a, 900, 10);
  CHECK(brightness(&a, 8) > 0);
  run(&a, 300, 10); /* the bloom: the whole ring, every LED alike */
  CHECK(alike(&a, 0, 6));
  CHECK(brightness(&a, 0) > 300);
}

static void listening_turns_towards_the_voice(void) {
  aro_t a = booted();
  aro_set_bearing(&a, 0.25f);
  aro_wake(&a);
  run(&a, 600, 10);
  CHECK_EQ(brightest(&a), 3);
  CHECK(brightness(&a, 9) > 0); /* the far side stays dimly lit, never dark */
  CHECK(brightness(&a, 9) < brightness(&a, 3) / 4);
  aro_set_bearing(&a, 1.75f); /* any number of turns, either direction */
  run(&a, 20, 10);
  CHECK_EQ(brightest(&a), 9);
  aro_set_bearing(&a, -0.5f);
  run(&a, 20, 10);
  CHECK_EQ(brightest(&a), 6);
}

static void thinking_chases_around_the_ring(void) {
  aro_t a = booted();
  aro_wake(&a);
  aro_speech_end(&a);
  run(&a, 400, 10);
  int before = brightest(&a);
  run(&a, 300, 10);
  CHECK(brightest(&a) != before);
  for (int i = 0; i < ARO_LED_COUNT; i++) CHECK(brightness(&a, i) > 0);
}

static void muted_is_a_solid_red_ring(void) {
  aro_t a = booted();
  press(&a, ARO_BTN_MUTE);
  run(&a, 400, 10);
  for (int i = 0; i < ARO_LED_COUNT; i++) {
    CHECK(led(&a, i)[0] > 20);
    CHECK(led(&a, i)[1] <= 1);
    CHECK(led(&a, i)[2] <= 1);
  }
  press(&a, ARO_BTN_MUTE);
  run(&a, 400, 10);
  CHECK_EQ(total_light(&a), 0);
}

static void layers_fade_instead_of_snapping(void) {
  aro_t a = booted();
  press(&a, ARO_BTN_MUTE);
  int last = 0;
  for (int frame = 0; frame < 30; frame++) {
    aro_tick(&a, 10);
    int now = led(&a, 0)[0];
    CHECK(now - last <= 8);
    CHECK(now - last >= -1); /* dither may wobble by one */
    last = now;
  }
  CHECK(last > 20);
}

static void volume_shows_as_an_arc_then_leaves(void) {
  aro_t a = booted();
  press(&a, ARO_BTN_VOL_UP); /* 6 of 10: 7.2 of 12 LEDs */
  run(&a, 300, 10);
  CHECK(brightness(&a, 6) > 300);
  CHECK(brightness(&a, 7) > brightness(&a, 8));
  CHECK(brightness(&a, 8) < 10);
  CHECK(alike(&a, 8, 11));
  run(&a, ARO_VOLUME_SHOW_MS + 400, 10);
  CHECK_EQ(total_light(&a), 0);
  aro_intent(&a, ARO_INTENT_VOLUME_SET, 0);
  run(&a, 300, 10);
  CHECK(alike(&a, 0, 11)); /* silent: only the dim track */
}

static void a_running_timer_is_a_shrinking_arc(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 120);
  run(&a, 1000, 10);
  for (int i = 0; i < ARO_LED_COUNT; i++) CHECK(led(&a, i)[0] > led(&a, i)[2]); /* amber, all the way round */
  run(&a, 59000, 10);
  CHECK(brightness(&a, 5) > 0);
  CHECK_EQ(brightness(&a, 8), 0);
  run(&a, 55010, 10); /* 4.99 s left: just after a second boundary */
  uint32_t on_the_beat = brightness(&a, 0);
  CHECK_EQ(brightness(&a, 3), 0);
  run(&a, 890, 10);
  CHECK(on_the_beat > brightness(&a, 0) * 2); /* the last ten seconds tick */
}

static void cancelling_a_timer_clears_the_arc(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 120);
  run(&a, 1000, 10);
  aro_intent(&a, ARO_INTENT_TIMER_CANCEL, 0);
  run(&a, 1200, 10);
  CHECK_EQ(total_light(&a), 0);
}

static void the_alarm_pulses_with_its_sound(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 1);
  run(&a, 1400, 10); /* 400 ms into the alarm: between beats */
  uint32_t quiet = total_light(&a);
  CHECK(quiet > 0);
  uint32_t loudest = 0;
  for (int frame = 0; frame < 100; frame++) {
    aro_tick(&a, 10);
    if (hear(&a).n[ARO_SND_ALARM]) loudest = total_light(&a); /* the frame that carries the chime */
  }
  CHECK(loudest > quiet * 3);
}

static void the_lamp_takes_the_colour_it_was_given(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_LAMP_ON, 0);
  run(&a, 1500, 10);
  CHECK(led(&a, 4)[0] > led(&a, 4)[1]); /* warm white by default */
  CHECK(led(&a, 4)[1] > led(&a, 4)[2]);
  CHECK(led(&a, 4)[2] > 0);
  aro_intent(&a, ARO_INTENT_LAMP_COLOR, 0x0000ff);
  run(&a, 1500, 10);
  CHECK(led(&a, 4)[2] > 100);
  CHECK_EQ(led(&a, 4)[0], 0);
  aro_intent(&a, ARO_INTENT_LAMP_OFF, 0);
  run(&a, 1500, 10);
  CHECK_EQ(total_light(&a), 0);
}

static void a_full_white_ring_stays_inside_the_power_budget(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_LAMP_COLOR, 0xffffff);
  run(&a, 1500, 10);
  uint32_t sum = 0; /* dither moves single frames by a hair; the supply sees the average */
  for (int frame = 0; frame < 256; frame++) {
    aro_tick(&a, 10);
    sum += total_light(&a);
  }
  uint32_t milliamps = sum / 256u * 20u / 255u;
  CHECK(milliamps <= ARO_POWER_BUDGET_MA);
  CHECK(milliamps > ARO_POWER_BUDGET_MA * 9u / 10u); /* limited, not strangled */
}

static void dither_carries_what_eight_bits_cannot(void) {
  aro_t a = booted();
  press(&a, ARO_BTN_MUTE);
  run(&a, 500, 10);
  uint32_t sum = 0;
  int low = 255, high = 0;
  for (int frame = 0; frame < 256; frame++) {
    aro_tick(&a, 10);
    int red = led(&a, 0)[0];
    sum += (uint32_t)red;
    if (red < low) low = red;
    if (red > high) high = red;
  }
  CHECK_EQ(high - low, 1);            /* it flickers between two neighbouring levels */
  CHECK(sum > 37u * 256u + 100u);     /* and the average lands between them: about 37.6 */
  CHECK(sum < 38u * 256u - 50u);
}

static void feedback_flashes_are_brief(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_LAMP_OFF, 0); /* nothing visible changes, so only the confirmation shows */
  run(&a, 200, 10);
  CHECK(led(&a, 0)[1] > 60);
  run(&a, 1000, 10);
  CHECK_EQ(total_light(&a), 0);
  aro_intent(&a, ARO_INTENT_UNKNOWN, 0);
  run(&a, 170, 10);
  CHECK(led(&a, 0)[0] > led(&a, 0)[1] * 3); /* ember, not mint */
  run(&a, 180, 10);
  uint32_t between = total_light(&a); /* the dip between its two pulses */
  run(&a, 170, 10);
  CHECK(total_light(&a) > between * 2);
  run(&a, 1000, 10);
  CHECK_EQ(total_light(&a), 0);
}

void suite_light(void) {
  printf("light\n");
  RUN(boot_sweeps_clockwise_from_the_front);
  RUN(listening_turns_towards_the_voice);
  RUN(thinking_chases_around_the_ring);
  RUN(muted_is_a_solid_red_ring);
  RUN(layers_fade_instead_of_snapping);
  RUN(volume_shows_as_an_arc_then_leaves);
  RUN(a_running_timer_is_a_shrinking_arc);
  RUN(cancelling_a_timer_clears_the_arc);
  RUN(the_alarm_pulses_with_its_sound);
  RUN(the_lamp_takes_the_colour_it_was_given);
  RUN(a_full_white_ring_stays_inside_the_power_budget);
  RUN(dither_carries_what_eight_bits_cannot);
  RUN(feedback_flashes_are_brief);
}
