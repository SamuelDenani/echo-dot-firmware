#include "pcm.h"

#include "aro.h"

/* shortcut: a quarter of full scale is a guess that keeps an unknown small speaker safe, raise it once the speaker's rated power and the MAX98357A GAIN strapping are known */
#define GAIN_CEILING (PCM_GAIN_ONE / 4)

/* shortcut: 3 dB per volume step is an unheard ladder, tune it by ear on the real speaker */
#define STEP_DOWN 23198 /* 10^(-3/20) in Q15 */

/* shortcut: +24 dB over the top 16 bits is borrowed from other INMP441 firmwares and never measured here, calibrate it against speech at arm's length on the real microphone */
#define MIC_DROPPED_BITS 12

int32_t pcm_gain(uint8_t volume) {
  if (volume == 0) return 0;
  int32_t gain = GAIN_CEILING;
  for (int step = volume; step < ARO_VOLUME_MAX; step++) gain = gain * STEP_DOWN / PCM_GAIN_ONE;
  return gain;
}

void pcm_scale(int16_t *pcm, uint32_t count, int32_t gain) {
  for (uint32_t n = 0; n < count; n++) pcm[n] = (int16_t)(pcm[n] * gain / PCM_GAIN_ONE);
}

int16_t pcm_from_mic(int32_t frame) {
  int32_t sample = frame / (1 << MIC_DROPPED_BITS); /* a division, not a shift: negative frames stay defined C */
  if (sample > INT16_MAX) return INT16_MAX;
  if (sample < INT16_MIN) return INT16_MIN;
  return (int16_t)sample;
}
