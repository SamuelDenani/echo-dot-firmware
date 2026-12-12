/* Buttons: what counts as a press. */
#include "debounce.h"
#include "test.h"

/* the same raw level n times in a row: how many edges came out */
static int feed(debounce_t *d, bool raw_down, int n) {
  int edges = 0;
  for (int i = 0; i < n; i++) edges += debounce_step(d, raw_down);
  return edges;
}

static void a_held_level_is_one_edge(void) {
  debounce_t d = {0};
  CHECK_EQ(feed(&d, true, DEBOUNCE_SAMPLES - 1), 0);
  CHECK(!d.down);
  CHECK_EQ(feed(&d, true, 1), 1);
  CHECK(d.down);
  CHECK_EQ(feed(&d, true, 1000), 0); /* holding is not pressing again: repeat belongs to the core */
  CHECK_EQ(feed(&d, false, DEBOUNCE_SAMPLES - 1), 0);
  CHECK(d.down);
  CHECK_EQ(feed(&d, false, 1), 1);
  CHECK(!d.down);
}

static void chatter_never_gets_through(void) {
  debounce_t d = {0};
  for (int i = 0; i < 50; i++) { /* contacts that never rest long enough */
    CHECK_EQ(feed(&d, true, DEBOUNCE_SAMPLES - 1), 0);
    CHECK_EQ(feed(&d, false, 1), 0);
  }
  CHECK(!d.down);
}

static void a_bouncy_press_is_still_one_press(void) {
  debounce_t d = {0};
  int edges = feed(&d, true, 1) + feed(&d, false, 1) + feed(&d, true, 2) + feed(&d, false, 1); /* closing */
  edges += feed(&d, true, 40);                                                              /* held */
  CHECK_EQ(edges, 1);
  CHECK(d.down);
  edges = feed(&d, false, 2) + feed(&d, true, 1) + feed(&d, false, 1) + feed(&d, true, 1); /* opening */
  edges += feed(&d, false, 40);
  CHECK_EQ(edges, 1);
  CHECK(!d.down);
}

void suite_debounce(void) {
  printf("debounce\n");
  RUN(a_held_level_is_one_edge);
  RUN(chatter_never_gets_through);
  RUN(a_bouncy_press_is_still_one_press);
}
