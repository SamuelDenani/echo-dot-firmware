#include "command_id.h"

#include <stddef.h>

const aro_command_t *command_by_id(int id) {
  if (id < 1 || id > (int)ARO_COMMAND_COUNT) return NULL;
  return &ARO_COMMANDS[id - 1];
}
