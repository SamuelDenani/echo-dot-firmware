#include "command_id.h"

#include <stddef.h>
#include <string.h>

/* Phrases ESP-SR's on-device grapheme-to-phoneme pass reads wrong, as MultiNet's list of active commands showed under QEMU. */
static const struct {
  const char *phrase;
  const char *phonemes;
} RESPELLED[] = {
    {"set a timer for one minute", "SfT c TiMk FeR WcN MgNcT"}, /* it takes "minute" for the adjective: mih-NOOT */
};

const aro_command_t *command_by_id(int id) {
  if (id < 1 || id > (int)ARO_COMMAND_COUNT) return NULL;
  return &ARO_COMMANDS[id - 1];
}

const char *command_phonemes(int id) {
  const aro_command_t *command = command_by_id(id);
  for (size_t i = 0; command && i < sizeof RESPELLED / sizeof RESPELLED[0]; i++)
    if (strcmp(command->phrase, RESPELLED[i].phrase) == 0) return RESPELLED[i].phonemes;
  return NULL;
}
