/*
 * Voice in. The INMP441 feeds ESP-SR's audio front end (one microphone, no echo cancelling); WakeNet
 * listens for the wake word and, while the core holds a conversation open, MultiNet looks for one of
 * ARO_COMMANDS. Two tasks, because the front end wants feed() and fetch() running side by side.
 */
#include <assert.h>
#include <stdlib.h>

#include "driver/i2s_std.h"
#include "esp_afe_sr_models.h"
#include "esp_err.h"
#include "esp_log.h"
#include "esp_mn_models.h"
#include "esp_mn_speech_commands.h"
#include "esp_wn_models.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "model_path.h"

#include "board.h"
#include "command_id.h"
#include "pcm.h"
#include "session.h"
#include "tasks.h"

#define RATE_HZ 16000

/* shortcut: 6 s is the esp-skainet examples' window, tune it on a real board to how long people take to speak */
#define COMMAND_WINDOW_MS 6000
_Static_assert(COMMAND_WINDOW_MS < ARO_LISTEN_MS, "the recogniser must answer before the core gives up listening");

static const char *TAG = "aro";

static i2s_chan_handle_t mic;
static const esp_afe_sr_iface_t *afe;
static esp_afe_sr_data_t *afe_data;

static void mic_open(void) {
  i2s_chan_config_t channel = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  ESP_ERROR_CHECK(i2s_new_channel(&channel, NULL, &mic));
  i2s_std_config_t std = {
      .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(RATE_HZ),
      /* the INMP441 sends 24 bits in a 32-bit slot */
      .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO),
      .gpio_cfg = {.mclk = I2S_GPIO_UNUSED, .bclk = ARO_PIN_MIC_BCLK, .ws = ARO_PIN_MIC_WS, .dout = I2S_GPIO_UNUSED, .din = ARO_PIN_MIC_DATA},
  };
  std.slot_cfg.slot_mask = I2S_STD_SLOT_LEFT; /* L/R tied to GND puts the microphone on the left slot */
  ESP_ERROR_CHECK(i2s_channel_init_std_mode(mic, &std));
}

/*
 * Microphone to front end. Mute is honest: while the core says muted the receiver is disabled, which
 * stops the I2S clock, so no sample is read at all rather than read and thrown away.
 */
static void mic_task(void *arg) {
  int chunk = afe->get_feed_chunksize(afe_data);
  int32_t *frames = malloc(chunk * sizeof *frames);
  int16_t *pcm = malloc(chunk * sizeof *pcm);
  assert(frames && pcm);
  bool open = false;
  for (;;) {
    bool muted = atomic_load(&mic_muted);
    if (muted == open) {
      ESP_ERROR_CHECK(muted ? i2s_channel_disable(mic) : i2s_channel_enable(mic));
      open = !muted;
      ESP_LOGI(TAG, "Microfone %s", open ? "ligado" : "desligado");
    }
    if (!open) {
      vTaskDelay(pdMS_TO_TICKS(20));
      continue;
    }
    if (i2s_channel_read(mic, frames, chunk * sizeof *frames, NULL, 1000) != ESP_OK) continue;
    for (int i = 0; i < chunk; i++) pcm[i] = pcm_from_mic(frames[i]);
    afe->feed(afe_data, pcm);
  }
}

/* The front end with WakeNet inside. False when the flashed models lack the wake word this firmware was built for. */
static bool front_end_open(srmodel_list_t *models) {
  char *wake_model = esp_srmodel_filter(models, ESP_WN_PREFIX, ARO_WAKE_WORD);
  if (!wake_model) return false;
  /* shortcut: WakeNet and front-end sensitivity are ESP-SR's defaults, adjust wakenet_mode, afe_linear_gain and the VAD timings once misses and false wakes can be counted on a real board */
  afe_config_t *config = afe_config_init("M", models, AFE_TYPE_SR, AFE_MODE_LOW_COST);
  config->wakenet_model_name = wake_model;
  config->aec_init = false; /* one microphone and no playback reference to cancel */
  afe = esp_afe_handle_from_config(config);
  afe_data = afe->create_from_config(config);
  afe_config_free(config);
  return afe_data != NULL;
}

/* MultiNet holding ARO_COMMANDS in place of the phrases it ships with. */
static model_iface_data_t *commands_open(esp_mn_iface_t *multinet, char *model) {
  /* shortcut: MultiNet's detection threshold is the model's default, raise it with set_det_threshold if wrong commands fire on a real board */
  model_iface_data_t *mn = multinet->create(model, COMMAND_WINDOW_MS);
  esp_mn_commands_alloc(multinet, mn);
  /* shortcut: apart from what command_phonemes respells, phonemes come from ESP-SR's on-device grapheme-to-phoneme pass, precompute them all with its tool/multinet_g2p.py (the documented, more accurate path) if a phrase is recognised poorly on a real board */
  for (int id = 1; command_by_id(id); id++) {
    const char *phrase = command_by_id(id)->phrase, *phonemes = command_phonemes(id);
    esp_err_t added = phonemes ? esp_mn_commands_phoneme_add(id, phrase, phonemes) : esp_mn_commands_add(id, phrase);
    if (added != ESP_OK) ESP_LOGE(TAG, "O reconhecedor recusou a frase \"%s\"", phrase);
  }
  esp_mn_error_t *refused = esp_mn_commands_update();
  for (int i = 0; refused && i < refused->num; i++) ESP_LOGE(TAG, "O reconhecedor recusou a frase \"%s\"", refused->phrases[i]->string);
  return mn;
}

static void post(voice_event_kind_t kind, aro_intent_t intent, int32_t arg) {
  voice_event_t event = {kind, intent, arg};
  xQueueSend(voice_events, &event, 0);
}

/* The recogniser's verdict as an intent: one of our phrases, or "understood nothing" when its window ran out. */
static void answer(esp_mn_state_t state, const esp_mn_results_t *result) {
  const aro_command_t *command = state == ESP_MN_STATE_DETECTED && result->num > 0 ? command_by_id(result->command_id[0]) : NULL;
  if (!command) {
    ESP_LOGW(TAG, "Nenhum comando reconhecido (ouvido: \"%s\")", result->string);
    post(VOICE_INTENT, ARO_INTENT_UNKNOWN, 0);
    return;
  }
  ESP_LOGI(TAG, "Comando reconhecido: \"%s\"", command->phrase);
  post(VOICE_INTENT, command->intent, command->arg);
}

void voice_task(void *arg) {
  srmodel_list_t *models = esp_srmodel_init("model");
  char *command_model = esp_srmodel_filter(models, ESP_MN_PREFIX, ESP_MN_ENGLISH);
  esp_mn_iface_t *multinet = command_model ? esp_mn_handle_from_name(command_model) : NULL;
  if (!multinet || !front_end_open(models)) { /* flashed without its models, the device still works by button */
    ESP_LOGE(TAG, "Modelos de voz ausentes ou inválidos na partição \"model\": só os botões funcionam");
    vTaskDelete(NULL);
    return;
  }
  model_iface_data_t *mn = commands_open(multinet, command_model);
  assert(multinet->get_samp_chunksize(mn) == afe->get_fetch_chunksize(afe_data)); /* MultiNet takes the front end's frames as they come */
  mic_open();
  /* Only now: frames fed while the commands were still loading would overflow the front end. */
  /* shortcut: 8 KB is the esp-skainet examples' feed task stack, read uxTaskGetStackHighWaterMark on a real board and resize */
  xTaskCreatePinnedToCore(mic_task, "mic", 8192, NULL, 5, NULL, 0);
  ESP_LOGI(TAG, "Pronto: diga \"%s\" ou aperte o botão de ação", ARO_WAKE_WORD);

  session_t session = {0};
  for (;;) {
    if (atomic_load(&mic_muted)) { /* nothing is fed while muted: fetch would only time out */
      vTaskDelay(pdMS_TO_TICKS(50));
      continue;
    }
    afe_fetch_result_t *heard = afe->fetch(afe_data);
    if (!heard || heard->ret_value == ESP_FAIL) continue;

    if (session_follow(&session, atomic_load(&talk_epoch))) multinet->clean(mn);
    if (heard->wakeup_state == WAKENET_DETECTED) {
      ESP_LOGI(TAG, "Palavra de ativação detectada");
      post(VOICE_WAKE, ARO_INTENT_UNKNOWN, 0);
      multinet->clean(mn); /* said again mid-conversation it restarts the command window, as the core restarts its own */
    }
    if (!session.commanding) continue;

    if (session_speech_ended(&session, heard->vad_state == VAD_SPEECH)) post(VOICE_SPEECH_END, ARO_INTENT_UNKNOWN, 0);
    esp_mn_state_t state = multinet->detect(mn, heard->data);
    if (state == ESP_MN_STATE_DETECTING) continue;
    session.commanding = false; /* one answer per conversation */
    answer(state, multinet->get_results(mn));
  }
}
