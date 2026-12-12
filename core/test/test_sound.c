/* What it sounds like, and the small maths underneath. */
#include <math.h>
#include <stdlib.h>

#include "aro_internal.h"
#include "test.h"

#define RATE 16000u

static void every_chime_has_a_length(void) {
  CHECK_EQ(aro_sound_samples(ARO_SND_NONE, RATE), 0);
  CHECK_EQ(aro_sound_samples(ARO_SND_COUNT, RATE), 0);
  CHECK_EQ(aro_sound_samples((aro_sound_t)-1, RATE), 0);
  CHECK_EQ(aro_sound_samples(ARO_SND_WAKE, 0), 0);
  for (int s = ARO_SND_BOOT; s < ARO_SND_COUNT; s++) {
    CHECK(aro_sound_samples((aro_sound_t)s, RATE) > RATE / 20u);
    CHECK(aro_sound_samples((aro_sound_t)s, 48000) <= 48000); /* the wasm PCM buffer holds one second */
  }
  CHECK_EQ(aro_sound_samples(ARO_SND_WAKE, RATE), RATE * 350u / 1000u);
}

static void every_chime_is_audible_and_never_clips(void) {
  static int16_t pcm[RATE];
  for (int s = ARO_SND_BOOT; s < ARO_SND_COUNT; s++) {
    uint32_t count = aro_sound_samples((aro_sound_t)s, RATE);
    aro_sound_render((aro_sound_t)s, RATE, 0, pcm, count);
    int peak = 0;
    for (uint32_t n = 0; n < count; n++)
      if (abs(pcm[n]) > peak) peak = abs(pcm[n]);
    CHECK_EQ(pcm[0], 0); /* starts from silence: no click */
    CHECK(peak > 3000);
    CHECK(peak < 32000);
    CHECK(abs(pcm[count - 1]) < 400); /* and decays back to it */
  }
}

static void rendering_in_chunks_matches_rendering_at_once(void) {
  static int16_t whole[RATE], chunk[RATE];
  uint32_t count = aro_sound_samples(ARO_SND_BOOT, RATE);
  aro_sound_render(ARO_SND_BOOT, RATE, 0, whole, count);
  int different = 0;
  for (uint32_t offset = 0; offset < count; offset += 256) {
    uint32_t n = count - offset < 256 ? count - offset : 256;
    aro_sound_render(ARO_SND_BOOT, RATE, offset, chunk, n);
    for (uint32_t i = 0; i < n; i++) different += chunk[i] != whole[offset + i];
  }
  CHECK_EQ(different, 0);
}

static void what_cannot_be_played_is_silence(void) {
  int16_t pcm[64];
  int noise = 0;
  for (int i = 0; i < 64; i++) pcm[i] = 0x5555;
  aro_sound_render(ARO_SND_NONE, RATE, 0, pcm, 64);
  for (int i = 0; i < 64; i++) noise += pcm[i] != 0;
  for (int i = 0; i < 64; i++) pcm[i] = 0x5555;
  aro_sound_render((aro_sound_t)42, RATE, 0, pcm, 64);
  for (int i = 0; i < 64; i++) noise += pcm[i] != 0;
  for (int i = 0; i < 64; i++) pcm[i] = 0x5555;
  aro_sound_render(ARO_SND_WAKE, 0, 0, pcm, 64);
  for (int i = 0; i < 64; i++) noise += pcm[i] != 0;
  aro_sound_render(ARO_SND_WAKE, RATE, RATE * 10u, pcm, 64); /* far past the end */
  for (int i = 0; i < 64; i++) noise += pcm[i] != 0;
  CHECK_EQ(noise, 0);
}

static void the_sine_is_close_enough(void) {
  float worst = 0.0f;
  for (int i = -2000; i <= 2000; i++) {
    float turns = (float)i / 1000.0f;
    float error = fabsf(aro_sin(turns) - sinf(turns * 6.2831853f));
    if (error > worst) worst = error;
  }
  CHECK(worst < 0.002f);
  CHECK(aro_wrap(-0.25f) == 0.75f);
  CHECK(aro_wrap(3.5f) == 0.5f);
  CHECK(aro_smooth(-1.0f) == 0.0f);
  CHECK(aro_smooth(2.0f) == 1.0f);
  CHECK(aro_smooth(0.5f) == 0.5f);
}

void suite_sound(void) {
  printf("sound\n");
  RUN(every_chime_has_a_length);
  RUN(every_chime_is_audible_and_never_clips);
  RUN(rendering_in_chunks_matches_rendering_at_once);
  RUN(what_cannot_be_played_is_silence);
  RUN(the_sine_is_close_enough);
}
