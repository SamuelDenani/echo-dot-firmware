/*
 * What the device understands today: the exact phrases handed to the offline recogniser
 * (ESP-SR MultiNet, English only). The site reads this file too, so the simulator accepts
 * the very same sentences. Lowercase words only: no digits, no punctuation.
 */
#ifndef ARO_COMMANDS_H
#define ARO_COMMANDS_H

#include "aro.h"

#define ARO_WAKE_WORD "computer"

typedef struct {
  const char *phrase;
  aro_intent_t intent;
  int32_t arg;
} aro_command_t;

static const aro_command_t ARO_COMMANDS[] = {
    {"stop", ARO_INTENT_STOP, 0},
    {"cancel", ARO_INTENT_STOP, 0},
    {"never mind", ARO_INTENT_STOP, 0},
    {"set a timer for ten seconds", ARO_INTENT_TIMER_SET, 10},
    {"set a timer for thirty seconds", ARO_INTENT_TIMER_SET, 30},
    {"set a timer for one minute", ARO_INTENT_TIMER_SET, 60},
    {"set a timer for two minutes", ARO_INTENT_TIMER_SET, 120},
    {"set a timer for three minutes", ARO_INTENT_TIMER_SET, 180},
    {"set a timer for four minutes", ARO_INTENT_TIMER_SET, 240},
    {"set a timer for five minutes", ARO_INTENT_TIMER_SET, 300},
    {"set a timer for ten minutes", ARO_INTENT_TIMER_SET, 600},
    {"set a timer for fifteen minutes", ARO_INTENT_TIMER_SET, 900},
    {"set a timer for twenty minutes", ARO_INTENT_TIMER_SET, 1200},
    {"set a timer for thirty minutes", ARO_INTENT_TIMER_SET, 1800},
    {"set a timer for forty five minutes", ARO_INTENT_TIMER_SET, 2700},
    {"set a timer for one hour", ARO_INTENT_TIMER_SET, 3600},
    {"cancel the timer", ARO_INTENT_TIMER_CANCEL, 0},
    {"stop the timer", ARO_INTENT_TIMER_CANCEL, 0},
    {"volume up", ARO_INTENT_VOLUME_UP, 0},
    {"louder", ARO_INTENT_VOLUME_UP, 0},
    {"volume down", ARO_INTENT_VOLUME_DOWN, 0},
    {"quieter", ARO_INTENT_VOLUME_DOWN, 0},
    {"volume zero", ARO_INTENT_VOLUME_SET, 0},
    {"volume one", ARO_INTENT_VOLUME_SET, 1},
    {"volume two", ARO_INTENT_VOLUME_SET, 2},
    {"volume three", ARO_INTENT_VOLUME_SET, 3},
    {"volume four", ARO_INTENT_VOLUME_SET, 4},
    {"volume five", ARO_INTENT_VOLUME_SET, 5},
    {"volume six", ARO_INTENT_VOLUME_SET, 6},
    {"volume seven", ARO_INTENT_VOLUME_SET, 7},
    {"volume eight", ARO_INTENT_VOLUME_SET, 8},
    {"volume nine", ARO_INTENT_VOLUME_SET, 9},
    {"volume ten", ARO_INTENT_VOLUME_SET, 10},
    {"turn on the light", ARO_INTENT_LAMP_ON, 0},
    {"light on", ARO_INTENT_LAMP_ON, 0},
    {"turn off the light", ARO_INTENT_LAMP_OFF, 0},
    {"light off", ARO_INTENT_LAMP_OFF, 0},
    {"warm light", ARO_INTENT_LAMP_COLOR, 0xFFB86B},
    {"white light", ARO_INTENT_LAMP_COLOR, 0xFFFFFF},
    {"red light", ARO_INTENT_LAMP_COLOR, 0xFF2010},
    {"orange light", ARO_INTENT_LAMP_COLOR, 0xFF7A10},
    {"yellow light", ARO_INTENT_LAMP_COLOR, 0xFFD020},
    {"green light", ARO_INTENT_LAMP_COLOR, 0x20FF40},
    {"cyan light", ARO_INTENT_LAMP_COLOR, 0x20E0FF},
    {"blue light", ARO_INTENT_LAMP_COLOR, 0x2060FF},
    {"purple light", ARO_INTENT_LAMP_COLOR, 0xA040FF},
    {"pink light", ARO_INTENT_LAMP_COLOR, 0xFF4FA0},
};

#define ARO_COMMAND_COUNT (sizeof ARO_COMMANDS / sizeof ARO_COMMANDS[0])

#endif
