/* What the device does: modes, buttons, voice, timers. */
#include "test.h"

static void boot_then_idle(void) {
  aro_t a;
  aro_init(&a);
  CHECK_EQ(aro_mode(&a), ARO_MODE_BOOT);
  CHECK_EQ(aro_next_sound(&a), ARO_SND_BOOT);
  CHECK_EQ(aro_next_sound(&a), ARO_SND_NONE);
  CHECK_EQ(aro_volume(&a), 5);
  run(&a, 800, 10);
  CHECK(total_light(&a) > 0);
  run(&a, ARO_BOOT_MS, 10);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(total_light(&a), 0);
}

static void nothing_gets_in_during_boot(void) {
  aro_t a;
  aro_init(&a);
  press(&a, ARO_BTN_MUTE);
  press(&a, ARO_BTN_VOL_UP);
  aro_wake(&a);
  aro_intent(&a, ARO_INTENT_LAMP_ON, 0);
  CHECK(!aro_muted(&a));
  CHECK(!aro_lamp_on(&a));
  CHECK_EQ(aro_volume(&a), 5);
  CHECK_EQ(aro_mode(&a), ARO_MODE_BOOT);
  heard_t heard = hear(&a);
  CHECK_EQ(heard.n[ARO_SND_BOOT], 1);
  CHECK_EQ(heard.n[ARO_SND_VOLUME] + heard.n[ARO_SND_MUTE_ON] + heard.n[ARO_SND_WAKE], 0);
}

static void wake_listens_then_times_out(void) {
  aro_t a = booted();
  aro_wake(&a);
  CHECK_EQ(aro_mode(&a), ARO_MODE_LISTENING);
  CHECK_EQ(hear(&a).n[ARO_SND_WAKE], 1);
  run(&a, ARO_LISTEN_MS - 100, 10);
  CHECK_EQ(aro_mode(&a), ARO_MODE_LISTENING);
  run(&a, 200, 10);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(hear(&a).n[ARO_SND_END], 1);
}

static void waking_again_extends_quietly(void) {
  aro_t a = booted();
  aro_wake(&a);
  run(&a, 5000, 10);
  aro_wake(&a);
  CHECK_EQ(hear(&a).n[ARO_SND_WAKE], 1);
  run(&a, 5000, 10);
  CHECK_EQ(aro_mode(&a), ARO_MODE_LISTENING);
  run(&a, 3100, 10);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
}

static void action_button_starts_and_cancels(void) {
  aro_t a = booted();
  press(&a, ARO_BTN_ACTION);
  CHECK_EQ(aro_mode(&a), ARO_MODE_LISTENING);
  press(&a, ARO_BTN_ACTION);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  heard_t heard = hear(&a);
  CHECK_EQ(heard.n[ARO_SND_WAKE], 1);
  CHECK_EQ(heard.n[ARO_SND_END], 1);
}

static void silence_then_no_answer_is_an_error(void) {
  aro_t a = booted();
  aro_speech_end(&a); /* nobody was listening: nothing to end */
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  aro_wake(&a);
  aro_speech_end(&a);
  CHECK_EQ(aro_mode(&a), ARO_MODE_THINKING);
  run(&a, ARO_THINK_MS - 100, 10);
  CHECK_EQ(aro_mode(&a), ARO_MODE_THINKING);
  run(&a, 200, 10);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(hear(&a).n[ARO_SND_ERROR], 1);
}

static void action_cancels_thinking_and_wake_restarts_it(void) {
  aro_t a = booted();
  aro_wake(&a);
  aro_speech_end(&a);
  press(&a, ARO_BTN_ACTION);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  aro_wake(&a);
  aro_speech_end(&a);
  aro_wake(&a);
  CHECK_EQ(aro_mode(&a), ARO_MODE_LISTENING);
}

static void an_intent_ends_the_conversation(void) {
  aro_t a = booted();
  aro_wake(&a);
  aro_speech_end(&a);
  aro_intent(&a, ARO_INTENT_VOLUME_UP, 0);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(aro_volume(&a), 6);
  aro_intent(&a, ARO_INTENT_VOLUME_DOWN, 0);
  aro_intent(&a, ARO_INTENT_VOLUME_SET, 99);
  CHECK_EQ(aro_volume(&a), ARO_VOLUME_MAX);
  aro_intent(&a, ARO_INTENT_VOLUME_SET, -3);
  CHECK_EQ(aro_volume(&a), 0);
}

static void mute_closes_the_microphone(void) {
  aro_t a = booted();
  aro_wake(&a);
  press(&a, ARO_BTN_MUTE);
  CHECK(aro_muted(&a));
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE); /* muting cuts a conversation short */
  aro_wake(&a);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  press(&a, ARO_BTN_ACTION);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  heard_t heard = hear(&a);
  CHECK_EQ(heard.n[ARO_SND_MUTE_ON], 1);
  CHECK_EQ(heard.n[ARO_SND_ERROR], 1);
  press(&a, ARO_BTN_MUTE);
  CHECK(!aro_muted(&a));
  CHECK_EQ(hear(&a).n[ARO_SND_MUTE_OFF], 1);
  aro_wake(&a);
  CHECK_EQ(aro_mode(&a), ARO_MODE_LISTENING);
}

static void volume_buttons_clamp(void) {
  aro_t a = booted();
  for (int i = 0; i < 7; i++) press(&a, ARO_BTN_VOL_UP);
  CHECK_EQ(aro_volume(&a), ARO_VOLUME_MAX);
  CHECK_EQ(hear(&a).n[ARO_SND_VOLUME], 7);
  for (int i = 0; i < 12; i++) press(&a, ARO_BTN_VOL_DOWN);
  CHECK_EQ(aro_volume(&a), 0);
  CHECK_EQ(hear(&a).n[ARO_SND_VOLUME], ARO_SOUND_QUEUE); /* the queue kept the newest eight */
  CHECK_EQ(aro_next_sound(&a), ARO_SND_NONE);
}

static void holding_volume_repeats(void) {
  aro_t a = booted();
  aro_button(&a, ARO_BTN_VOL_UP, true);
  aro_button(&a, ARO_BTN_VOL_UP, true); /* a repeated level is not a second press */
  CHECK_EQ(aro_volume(&a), 6);
  run(&a, 600, 10);
  CHECK_EQ(aro_volume(&a), 6);
  run(&a, 60, 10);
  CHECK_EQ(aro_volume(&a), 7);
  run(&a, 150, 10);
  CHECK_EQ(aro_volume(&a), 8);
  aro_button(&a, ARO_BTN_VOL_UP, false);
  run(&a, 1000, 10);
  CHECK_EQ(aro_volume(&a), 8);
  aro_button(&a, ARO_BTN_VOL_DOWN, true);
  aro_tick(&a, 100000); /* a stalled clock yields a few repeats, not a burst down to zero */
  CHECK_EQ(aro_volume(&a), 4);
}

static void junk_buttons_are_ignored(void) {
  aro_t a = booted();
  aro_button(&a, (aro_button_t)99, true);
  aro_button(&a, (aro_button_t)-1, true);
  aro_button(&a, ARO_BTN_COUNT, true);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(aro_next_sound(&a), ARO_SND_NONE);
}

static aro_t ringing(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 3);
  run(&a, 3000, 250);
  return a;
}

static void timer_counts_down_and_rings(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 3);
  CHECK_EQ(aro_timer_left_ms(&a), 3000);
  CHECK_EQ(aro_timer_total_ms(&a), 3000);
  CHECK_EQ(hear(&a).n[ARO_SND_CONFIRM], 1);
  run(&a, 2750, 250);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  run(&a, 250, 250);
  CHECK_EQ(aro_mode(&a), ARO_MODE_ALARM);
  CHECK_EQ(aro_timer_left_ms(&a), 0);
  CHECK_EQ(hear(&a).n[ARO_SND_ALARM], 1);
  run(&a, 3000, 250);
  CHECK_EQ(hear(&a).n[ARO_SND_ALARM], 3); /* one beat a second */
}

static void any_button_silences_the_alarm_and_does_nothing_else(void) {
  aro_t a = ringing();
  press(&a, ARO_BTN_VOL_UP);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(aro_volume(&a), 5);
  CHECK_EQ(aro_timer_total_ms(&a), 0);
  CHECK_EQ(hear(&a).n[ARO_SND_END], 1);
  a = ringing();
  press(&a, ARO_BTN_MUTE);
  CHECK(!aro_muted(&a));
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
}

static void stop_silences_the_alarm(void) {
  aro_t a = ringing();
  hear(&a);
  aro_intent(&a, ARO_INTENT_STOP, 0);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(hear(&a).n[ARO_SND_END], 1);
  aro_intent(&a, ARO_INTENT_STOP, 0); /* nothing to stop: it just ends the exchange */
  heard_t heard = hear(&a);
  CHECK_EQ(heard.n[ARO_SND_END], 1);
  CHECK_EQ(heard.n[ARO_SND_ERROR], 0);
}

static void an_unanswered_alarm_gives_up(void) {
  aro_t a = ringing();
  run(&a, ARO_ALARM_MS - 1000, 250);
  CHECK_EQ(aro_mode(&a), ARO_MODE_ALARM);
  run(&a, 1000, 250);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(aro_timer_total_ms(&a), 0);
}

static void the_alarm_ducks_while_you_talk(void) {
  aro_t a = ringing();
  aro_wake(&a);
  CHECK_EQ(aro_mode(&a), ARO_MODE_LISTENING);
  hear(&a);
  run(&a, 3000, 250);
  CHECK_EQ(hear(&a).n[ARO_SND_ALARM], 0);
  aro_speech_end(&a);
  run(&a, 1000, 250);
  CHECK_EQ(hear(&a).n[ARO_SND_ALARM], 0);
  run(&a, ARO_THINK_MS, 250);
  CHECK_EQ(aro_mode(&a), ARO_MODE_ALARM); /* nobody said stop: it rings again */
  hear(&a);
  run(&a, 2000, 250);
  CHECK(hear(&a).n[ARO_SND_ALARM] >= 1);
}

static void timer_can_be_cancelled_and_replaced(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_CANCEL, 0);
  CHECK_EQ(hear(&a).n[ARO_SND_ERROR], 1); /* there was no timer */
  aro_intent(&a, ARO_INTENT_TIMER_SET, 60);
  aro_intent(&a, ARO_INTENT_TIMER_SET, 10);
  CHECK_EQ(aro_timer_total_ms(&a), 10000);
  aro_intent(&a, ARO_INTENT_TIMER_CANCEL, 0);
  CHECK_EQ(aro_timer_left_ms(&a), 0);
  CHECK_EQ(aro_timer_total_ms(&a), 0);
  CHECK_EQ(hear(&a).n[ARO_SND_CONFIRM], 3);
  a = ringing();
  aro_intent(&a, ARO_INTENT_TIMER_CANCEL, 0);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  a = ringing();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 5); /* a new timer replaces a ringing one */
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  CHECK_EQ(aro_timer_left_ms(&a), 5000);
}

static void impossible_timers_are_refused(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 0);
  aro_intent(&a, ARO_INTENT_TIMER_SET, -5);
  aro_intent(&a, ARO_INTENT_TIMER_SET, ARO_TIMER_MAX_S + 1);
  CHECK_EQ(aro_timer_left_ms(&a), 0);
  CHECK_EQ(hear(&a).n[ARO_SND_ERROR], 3);
  aro_intent(&a, ARO_INTENT_TIMER_SET, ARO_TIMER_MAX_S);
  CHECK_EQ(aro_timer_left_ms(&a), 86400000);
}

static void a_timer_survives_a_long_sleep(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_TIMER_SET, 60);
  aro_tick(&a, 59000);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  aro_tick(&a, 2000);
  CHECK_EQ(aro_mode(&a), ARO_MODE_ALARM);
  aro_tick(&a, 0xffffffffu); /* the clock jumps by weeks: no overflow, the alarm simply ended */
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
}

static void lamp_intents(void) {
  aro_t a = booted();
  aro_intent(&a, ARO_INTENT_LAMP_ON, 0);
  CHECK(aro_lamp_on(&a));
  aro_intent(&a, ARO_INTENT_LAMP_OFF, 0);
  CHECK(!aro_lamp_on(&a));
  aro_intent(&a, ARO_INTENT_LAMP_COLOR, 0x0000ff); /* naming a colour turns the lamp on */
  CHECK(aro_lamp_on(&a));
  CHECK_EQ(hear(&a).n[ARO_SND_CONFIRM], 3);
}

static void what_it_cannot_understand_is_an_error(void) {
  aro_t a = booted();
  aro_wake(&a);
  aro_intent(&a, ARO_INTENT_UNKNOWN, 0);
  CHECK_EQ(aro_mode(&a), ARO_MODE_IDLE);
  aro_intent(&a, (aro_intent_t)99, 0);
  CHECK_EQ(hear(&a).n[ARO_SND_ERROR], 2);
}

void suite_state(void) {
  printf("state\n");
  RUN(boot_then_idle);
  RUN(nothing_gets_in_during_boot);
  RUN(wake_listens_then_times_out);
  RUN(waking_again_extends_quietly);
  RUN(action_button_starts_and_cancels);
  RUN(silence_then_no_answer_is_an_error);
  RUN(action_cancels_thinking_and_wake_restarts_it);
  RUN(an_intent_ends_the_conversation);
  RUN(mute_closes_the_microphone);
  RUN(volume_buttons_clamp);
  RUN(holding_volume_repeats);
  RUN(junk_buttons_are_ignored);
  RUN(timer_counts_down_and_rings);
  RUN(any_button_silences_the_alarm_and_does_nothing_else);
  RUN(stop_silences_the_alarm);
  RUN(an_unanswered_alarm_gives_up);
  RUN(the_alarm_ducks_while_you_talk);
  RUN(timer_can_be_cancelled_and_replaced);
  RUN(impossible_timers_are_refused);
  RUN(a_timer_survives_a_long_sleep);
  RUN(lamp_intents);
  RUN(what_it_cannot_understand_is_an_error);
}
