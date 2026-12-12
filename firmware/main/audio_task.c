/* Chimes out: synthesised by the core a chunk at a time, scaled by the volume, sent to the MAX98357A. */
#include "driver/i2s_std.h"
#include "esp_err.h"
#include "freertos/FreeRTOS.h"

#include "board.h"
#include "pcm.h"
#include "tasks.h"

#define RATE_HZ 16000
#define CHUNK 256 /* samples: 16 ms, the longest a new chime waits to cut the one playing */

static i2s_chan_handle_t amp;

static void amp_open(void) {
  i2s_chan_config_t channel = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_1, I2S_ROLE_MASTER);
  channel.auto_clear = true; /* between chimes the amplifier gets silence, not the last buffer again */
  ESP_ERROR_CHECK(i2s_new_channel(&channel, &amp, NULL));
  i2s_std_config_t std = {
      .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(RATE_HZ),
      /* mono here puts the same sample on both slots, whichever one the amplifier is strapped to play */
      .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO),
      .gpio_cfg = {.mclk = I2S_GPIO_UNUSED, .bclk = ARO_PIN_AMP_BCLK, .ws = ARO_PIN_AMP_WS, .dout = ARO_PIN_AMP_DATA, .din = I2S_GPIO_UNUSED},
  };
  ESP_ERROR_CHECK(i2s_channel_init_std_mode(amp, &std));
  /* Enabled for good: the MAX98357A datasheet warns that a clock going away mid-stream can put DC on the speaker. */
  ESP_ERROR_CHECK(i2s_channel_enable(amp));
}

void audio_task(void *arg) {
  static int16_t pcm[CHUNK];
  chime_t chime = {ARO_SND_NONE, 0};
  uint32_t at = 0, end = 0;
  amp_open();
  for (;;) {
    /* silent: sleep until a chime arrives. Playing: a newer chime cuts in between two chunks. */
    if (xQueueReceive(chimes, &chime, at < end ? 0 : portMAX_DELAY)) {
      at = 0;
      end = aro_sound_samples(chime.sound, RATE_HZ);
    }
    uint32_t count = end - at < CHUNK ? end - at : CHUNK;
    if (count == 0) continue;
    aro_sound_render(chime.sound, RATE_HZ, at, pcm, count);
    pcm_scale(pcm, count, pcm_gain(chime.volume));
    ESP_ERROR_CHECK_WITHOUT_ABORT(i2s_channel_write(amp, pcm, count * sizeof *pcm, NULL, 1000));
    at += count;
  }
}
