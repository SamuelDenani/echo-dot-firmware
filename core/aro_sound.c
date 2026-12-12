/*
 * The chimes are a score, not samples: a few struck notes each, synthesised on demand.
 * A note is a decaying sine with a brighter fourth partial that dies faster, like a mallet on glass.
 */
#include "aro_internal.h"

typedef struct {
  uint16_t hz;
  uint16_t at_ms;
  uint16_t len_ms;
  uint8_t level; /* 0..255 */
  uint8_t shine; /* 0..255, strength of the fourth partial */
} note_t;

static const note_t NOTES[] = {
    /* boot */ {587, 0, 420, 150, 60},    {880, 130, 420, 150, 60},  {1175, 260, 620, 170, 80},
    /* wake */ {784, 0, 160, 170, 40},    {1175, 90, 260, 190, 60},
    /* end */ {1175, 0, 150, 130, 40},    {784, 90, 260, 130, 30},
    /* confirm */ {880, 0, 320, 170, 90}, {1760, 0, 220, 70, 0},
    /* error */ {370, 0, 180, 190, 120},  {370, 220, 260, 190, 120},
    /* volume */ {1047, 0, 110, 150, 30},
    /* mute on */ {659, 0, 150, 150, 40}, {523, 100, 240, 150, 40},
    /* mute off */ {523, 0, 150, 150, 40}, {659, 100, 240, 150, 40},
    /* alarm */ {1319, 0, 200, 220, 140}, {1319, 160, 420, 220, 140},
};

/* notes of sound s are NOTES[FIRST[s]] .. NOTES[FIRST[s + 1] - 1] */
static const uint8_t FIRST[ARO_SND_COUNT + 1] = {0, 0, 3, 5, 7, 9, 11, 12, 14, 16, 18};

#define ATTACK_MS 4u /* long enough to hide the click of a note starting */
#define HEADROOM 0.5f

static uint32_t ms_to_samples(uint32_t ms, uint32_t rate_hz) { return (uint32_t)((uint64_t)ms * rate_hz / 1000u); }

uint32_t aro_sound_samples(aro_sound_t sound, uint32_t rate_hz) {
  if ((unsigned)sound >= ARO_SND_COUNT) return 0;
  uint32_t end_ms = 0;
  for (int n = FIRST[sound]; n < FIRST[sound + 1]; n++) {
    uint32_t note_end = (uint32_t)NOTES[n].at_ms + NOTES[n].len_ms;
    if (note_end > end_ms) end_ms = note_end;
  }
  return ms_to_samples(end_ms, rate_hz);
}

static void add_note(const note_t *note, uint32_t rate_hz, uint32_t offset, int16_t *out, uint32_t count) {
  uint32_t start = ms_to_samples(note->at_ms, rate_hz);
  uint32_t len = ms_to_samples(note->len_ms, rate_hz);
  uint32_t attack = ms_to_samples(ATTACK_MS, rate_hz) + 1u;
  /* phase as a 32-bit fraction of a turn: exact, and it wraps for free */
  uint32_t step = (uint32_t)(((uint64_t)note->hz << 32) / rate_hz);
  for (uint32_t n = 0; n < count; n++) {
    uint32_t pos = offset + n;
    if (pos < start || pos - start >= len) continue;
    uint32_t k = pos - start;
    float fade = 1.0f - (float)k / (float)len;
    float env = fade * fade * (k < attack ? (float)k / (float)attack : 1.0f);
    float turns = (float)((step * k) >> 8) / 16777216.0f;
    float wave = aro_sin(turns) + (float)note->shine / 255.0f * fade * fade * aro_sin(4.0f * turns);
    int32_t sample = out[n] + (int32_t)(wave * env * (float)note->level / 255.0f * HEADROOM * 32767.0f);
    out[n] = (int16_t)(sample > 32767 ? 32767 : (sample < -32768 ? -32768 : sample));
  }
}

void aro_sound_render(aro_sound_t sound, uint32_t rate_hz, uint32_t offset, int16_t *out, uint32_t count) {
  for (uint32_t n = 0; n < count; n++) out[n] = 0;
  if ((unsigned)sound >= ARO_SND_COUNT || rate_hz == 0) return;
  for (int n = FIRST[sound]; n < FIRST[sound + 1]; n++) add_note(&NOTES[n], rate_hz, offset, out, count);
}
