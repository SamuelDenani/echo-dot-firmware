/* Samples: how loud the speaker gets, and what the microphone's frames become. */
#include <math.h>

#include "pcm.h"
#include "test.h"

static void volume_zero_is_silence_and_the_top_never_amplifies(void) {
  CHECK_EQ(pcm_gain(0), 0);
  CHECK(pcm_gain(1) > 0);
  CHECK(pcm_gain(ARO_VOLUME_MAX) <= PCM_GAIN_ONE);
  CHECK_EQ(pcm_gain(ARO_VOLUME_MAX + 1), pcm_gain(ARO_VOLUME_MAX)); /* a volume that cannot exist is the top, not more */
  CHECK_EQ(pcm_gain(255), pcm_gain(ARO_VOLUME_MAX));
}

static void every_step_up_is_the_same_step_to_the_ear(void) {
  double first = (double)pcm_gain(2) / (double)pcm_gain(1);
  CHECK(first > 1.12); /* at least a decibel: a step you can hear */
  for (int volume = 2; volume < ARO_VOLUME_MAX; volume++) {
    double ratio = (double)pcm_gain((uint8_t)(volume + 1)) / (double)pcm_gain((uint8_t)volume);
    CHECK(fabs(ratio - first) < 0.01 * first); /* equal ratios are equal decibels */
  }
}

static void scaling_is_symmetric_and_bounded_by_the_gain(void) {
  int32_t gain = pcm_gain(ARO_VOLUME_MAX);
  int16_t pcm[] = {INT16_MAX, INT16_MIN, 12000, -12000, 1, -1, 0};
  pcm_scale(pcm, 7, gain);
  CHECK_EQ(pcm[0], (int32_t)INT16_MAX * gain / PCM_GAIN_ONE);
  CHECK_EQ(pcm[1], (int32_t)INT16_MIN * gain / PCM_GAIN_ONE);
  CHECK_EQ(pcm[2], -pcm[3]);
  CHECK(pcm[2] > 0);
  CHECK_EQ(pcm[4], 0);
  CHECK_EQ(pcm[5], 0); /* rounds towards silence on both sides: no offset creeps in */
  CHECK_EQ(pcm[6], 0);
}

static void the_ends_of_the_scale_do_what_they_say(void) {
  int16_t pcm[] = {INT16_MAX, INT16_MIN, 777};
  pcm_scale(pcm, 3, PCM_GAIN_ONE);
  CHECK_EQ(pcm[0], INT16_MAX);
  CHECK_EQ(pcm[1], INT16_MIN);
  CHECK_EQ(pcm[2], 777);
  pcm_scale(pcm, 3, pcm_gain(0));
  CHECK_EQ(pcm[0], 0);
  CHECK_EQ(pcm[1], 0);
  CHECK_EQ(pcm[2], 0);
  pcm[0] = 123;
  pcm_scale(pcm, 0, 0); /* nothing to scale touches nothing */
  CHECK_EQ(pcm[0], 123);
}

static void microphone_frames_saturate_instead_of_wrapping(void) {
  CHECK_EQ(pcm_from_mic(0), 0);
  CHECK_EQ(pcm_from_mic(INT32_MAX), INT16_MAX);
  CHECK_EQ(pcm_from_mic(INT32_MIN), INT16_MIN);
  CHECK_EQ(pcm_from_mic(255), 0); /* the 8 bits under the microphone's 24 are not signal */
  CHECK_EQ(pcm_from_mic(-255), 0);
}

static bool saturated(int16_t sample) { return sample == INT16_MIN || sample == INT16_MAX; }

static void a_louder_frame_is_never_a_quieter_sample(void) {
  int16_t last = INT16_MIN;
  int backwards = 0, lopsided = 0;
  for (int64_t frame = INT32_MIN + 1; frame <= INT32_MAX; frame += 65521) { /* a prime stride: no pattern to hide behind */
    int16_t sample = pcm_from_mic((int32_t)frame);
    int16_t mirror = pcm_from_mic((int32_t)-frame);
    backwards += sample < last;
    last = sample;
    if (!saturated(sample) && !saturated(mirror)) lopsided += mirror != -sample; /* no offset between the two halves */
  }
  CHECK_EQ(backwards, 0);
  CHECK_EQ(lopsided, 0);
  CHECK(pcm_from_mic(1 << 20) > 0);
  CHECK(pcm_from_mic(-(1 << 20)) < 0);
}

void suite_pcm(void) {
  printf("pcm\n");
  RUN(volume_zero_is_silence_and_the_top_never_amplifies);
  RUN(every_step_up_is_the_same_step_to_the_ear);
  RUN(scaling_is_symmetric_and_bounded_by_the_gain);
  RUN(the_ends_of_the_scale_do_what_they_say);
  RUN(microphone_frames_saturate_instead_of_wrapping);
  RUN(a_louder_frame_is_never_a_quieter_sample);
}
