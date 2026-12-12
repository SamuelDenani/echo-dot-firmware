/* Browser build only: one device and one PCM buffer inside the module's own memory. */
#include "aro.h"

#define PCM_MAX 48000 /* one second at 48 kHz; the tests hold every chime under it */

static aro_t self;
static int16_t pcm[PCM_MAX];

ARO_API aro_t *aro_wasm_self(void) { return &self; }
ARO_API int16_t *aro_wasm_pcm(void) { return pcm; }
ARO_API uint32_t aro_wasm_pcm_max(void) { return PCM_MAX; }
