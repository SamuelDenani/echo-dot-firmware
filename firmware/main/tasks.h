/*
 * What the tasks share. The core task alone owns the aro_t, which is not thread-safe: the voice task
 * reaches it through a queue of events and reads two atomics back, the audio task waits on a mailbox.
 */
#ifndef ARO_TASKS_H
#define ARO_TASKS_H

#include <stdatomic.h>

#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

#include "aro.h"

typedef enum { VOICE_WAKE, VOICE_SPEECH_END, VOICE_INTENT } voice_event_kind_t;

typedef struct {
  voice_event_kind_t kind;
  aro_intent_t intent; /* VOICE_INTENT only */
  int32_t arg;
} voice_event_t;

typedef struct {
  aro_sound_t sound;
  uint8_t volume;
} chime_t;

extern QueueHandle_t voice_events; /* voice -> core */
extern QueueHandle_t chimes;       /* core -> audio: a mailbox of one, the newest chime wins */
extern atomic_bool mic_muted;      /* core -> voice */
extern atomic_uint talk_epoch;     /* core -> voice: bumped when a conversation opens or closes, so odd while one is open */

/* Each task sets up its own hardware before it starts looping. */
void core_task(void *arg);
void audio_task(void *arg);
void voice_task(void *arg);

#endif
