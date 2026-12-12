/* A test harness small enough to read in one breath: checks count, failures print, main returns non-zero. */
#ifndef ARO_TEST_H
#define ARO_TEST_H

#include <stdio.h>

#include "aro.h"

extern int test_checks, test_failures;

#define CHECK(cond)                                                       \
  do {                                                                    \
    test_checks++;                                                        \
    if (!(cond)) {                                                        \
      test_failures++;                                                    \
      printf("    FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);          \
    }                                                                     \
  } while (0)

#define CHECK_EQ(got, want)                                                                         \
  do {                                                                                              \
    long got_ = (long)(got), want_ = (long)(want);                                                  \
    test_checks++;                                                                                  \
    if (got_ != want_) {                                                                            \
      test_failures++;                                                                              \
      printf("    FAIL %s:%d  %s: got %ld, want %ld\n", __FILE__, __LINE__, #got, got_, want_);     \
    }                                                                                               \
  } while (0)

#define RUN(test)          \
  do {                     \
    printf("  %s\n", #test); \
    test();                \
  } while (0)

typedef struct {
  int n[ARO_SND_COUNT];
} heard_t;

void run(aro_t *a, uint32_t ms, uint32_t dt_ms); /* advance in steps of dt_ms */
aro_t booted(void);                              /* past the boot animation, sound queue empty */
heard_t hear(aro_t *a);                          /* empties the sound queue, counting each chime */
void press(aro_t *a, aro_button_t button);       /* down then up */
uint32_t brightness(const aro_t *a, int led);    /* r + g + b of one LED */
uint32_t total_light(const aro_t *a);
int brightest(const aro_t *a);

#endif
