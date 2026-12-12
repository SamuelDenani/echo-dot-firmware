#include "test.h"

int test_checks, test_failures;

void suite_debounce(void);
void suite_commands(void);
void suite_pcm(void);
void suite_session(void);

int main(void) {
  suite_debounce();
  suite_commands();
  suite_pcm();
  suite_session();
  printf("%d checks, %d failed\n", test_checks, test_failures);
  return test_failures != 0;
}
