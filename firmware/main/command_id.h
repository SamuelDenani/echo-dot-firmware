/*
 * The recogniser reports a command by the id it was registered under. Ids are 1-based positions in
 * ARO_COMMANDS, because ESP-SR keeps 0 for itself. No hardware here.
 */
#ifndef ARO_COMMAND_ID_H
#define ARO_COMMAND_ID_H

#include "commands.h"

/* The command registered under `id`, NULL when the id is not ours. Walk ids from 1 until NULL to visit them all. */
const aro_command_t *command_by_id(int id);

/*
 * How to say the command, in the recogniser's phoneme alphabet (what ESP-SR's tool/multinet_g2p.py
 * prints), for the phrases it would read wrong by itself. NULL: let it read the phrase.
 */
const char *command_phonemes(int id);

#endif
