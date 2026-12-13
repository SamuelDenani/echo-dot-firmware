#include "debounce.h"

bool debounce_step(debounce_t *d, bool raw_down) {
  if (raw_down == d->down) {
    d->run = 0; /* a bounce back starts the count again */
    return false;
  }
  if (++d->run < DEBOUNCE_SAMPLES) return false;
  d->run = 0;
  d->down = raw_down;
  return true;
}
