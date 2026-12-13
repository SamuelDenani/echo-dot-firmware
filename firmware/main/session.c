#include "session.h"

bool session_follow(session_t *s, uint32_t epoch) {
  if (!(epoch & 1u)) { /* closed: by our answer, or by the core on its own (button, timeout, mute) */
    s->commanding = false;
    return false;
  }
  if (epoch == s->epoch) return false; /* the conversation we already know, answered or not */
  s->epoch = epoch;
  s->commanding = true;
  s->quiet = s->talking = false;
  return true;
}

bool session_speech_ended(session_t *s, bool speech) {
  if (speech) {
    if (s->quiet) s->talking = true; /* speech before any silence is the tail of the wake word, not a command */
    return false;
  }
  bool ended = s->talking;
  s->quiet = true;
  s->talking = false;
  return ended;
}
