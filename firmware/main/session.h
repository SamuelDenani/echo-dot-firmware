/*
 * The voice task's view of a conversation. The core task counts conversations in a number that is odd
 * while one is open; following that number, instead of deciding alone, is what lets a conversation
 * opened by the action button be heard and one closed by the core be dropped. No hardware here.
 */
#ifndef ARO_SESSION_H
#define ARO_SESSION_H

#include <stdbool.h>
#include <stdint.h>

typedef struct {
  uint32_t epoch;  /* the conversation being recognised, or the last one that was */
  bool commanding; /* it still wants an answer: the recogniser gets this frame. Clear it once answered. */
  bool quiet;      /* silence has been heard since it opened */
  bool talking;    /* and speech has started after that silence */
} session_t;

/* Follows the core's counter. True on the frame a conversation opens: the recogniser must start clean. */
bool session_follow(session_t *s, uint32_t epoch);

/* Feeds one frame of voice activity. True on the frame the speaker goes quiet after speaking. */
bool session_speech_ended(session_t *s, bool speech);

#endif
