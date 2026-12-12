/* Start-up: the plumbing the tasks share, then one task per job. */
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "tasks.h"

QueueHandle_t voice_events;
QueueHandle_t chimes;
atomic_bool mic_muted;
atomic_uint talk_epoch;

void app_main(void) {
  voice_events = xQueueCreate(8, sizeof(voice_event_t));
  chimes = xQueueCreate(1, sizeof(chime_t));
  /* The 10 ms tick and the chimes outrank speech recognition, which can keep a core busy. */
  /* shortcut: stack sizes are the esp-skainet examples' 8 KB for voice and a guess for the others, read uxTaskGetStackHighWaterMark on a real board and resize */
  xTaskCreatePinnedToCore(core_task, "core", 4096, NULL, 10, NULL, 0);
  xTaskCreatePinnedToCore(audio_task, "audio", 4096, NULL, 10, NULL, 1);
  xTaskCreatePinnedToCore(voice_task, "voice", 8192, NULL, 5, NULL, 1);
}
