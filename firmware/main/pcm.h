/* Sample arithmetic for both ends of the audio path. No hardware here. */
#ifndef ARO_PCM_H
#define ARO_PCM_H

#include <stdint.h>

#define PCM_GAIN_ONE 32768 /* gains are Q15 */

/* Speaker gain for a volume step 0..ARO_VOLUME_MAX: silent at 0, then equal steps in dB up to the ceiling. */
int32_t pcm_gain(uint8_t volume);

/* Scales samples in place by a gain no greater than PCM_GAIN_ONE. */
void pcm_scale(int16_t *pcm, uint32_t count, int32_t gain);

/* One INMP441 frame (24 bits, left-justified in 32) as the 16-bit sample the recogniser wants, saturated. */
int16_t pcm_from_mic(int32_t frame);

#endif
