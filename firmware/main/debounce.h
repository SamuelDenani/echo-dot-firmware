/* Button debounce: a level counts once it has held for DEBOUNCE_SAMPLES samples in a row. No hardware here. */
#ifndef ARO_DEBOUNCE_H
#define ARO_DEBOUNCE_H

#include <stdbool.h>
#include <stdint.h>

/* shortcut: 3 samples of the 10 ms tick (30 ms) is a textbook value for tactile switches, measure the bounce of the real buttons and adjust */
#define DEBOUNCE_SAMPLES 3

typedef struct {
  bool down;   /* the debounced level */
  uint8_t run; /* samples in a row that disagree with it */
} debounce_t;

/* Feeds one raw sample. True when the debounced level changed: read it from `down`. */
bool debounce_step(debounce_t *d, bool raw_down);

#endif
