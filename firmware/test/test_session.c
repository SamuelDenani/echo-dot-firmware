/* Conversations as the voice task follows them: opened and closed by the core, answered once. */
#include "session.h"
#include "test.h"

/* the same voice activity for n frames: how many times the speaker was heard going quiet */
static int ends(session_t *s, bool speech, int n) {
  int ended = 0;
  for (int i = 0; i < n; i++) ended += session_speech_ended(s, speech);
  return ended;
}

static void nothing_happens_until_the_core_opens_a_conversation(void) {
  session_t s = {0};
  CHECK(!session_follow(&s, 0));
  CHECK(!s.commanding);
}

static void a_conversation_opens_once_and_closes_with_the_core(void) {
  session_t s = {0};
  CHECK(session_follow(&s, 1)); /* the wake word or the action button, the voice task cannot tell and need not */
  CHECK(s.commanding);
  CHECK(!session_follow(&s, 1)); /* the same conversation is not a new one */
  CHECK(s.commanding);
  CHECK(!session_follow(&s, 2)); /* the core left on its own: button, its timeout, mute */
  CHECK(!s.commanding);
}

static void an_answered_conversation_is_not_answered_again(void) {
  session_t s = {0};
  session_follow(&s, 1);
  s.commanding = false;          /* the recogniser answered, the core has not caught up yet */
  CHECK(!session_follow(&s, 1)); /* still odd, still ours: no second answer */
  CHECK(!s.commanding);
  CHECK(!session_follow(&s, 2));
  CHECK(session_follow(&s, 3)); /* the next one is heard */
  CHECK(s.commanding);
}

static void a_conversation_that_came_and_went_unseen_does_not_block_the_next(void) {
  session_t s = {0};
  session_follow(&s, 1);
  s.commanding = false;
  CHECK(session_follow(&s, 3)); /* closed and reopened between two frames: the number still tells them apart */
  CHECK(s.commanding);
}

static void the_tail_of_the_wake_word_is_not_a_command(void) {
  session_t s = {0};
  session_follow(&s, 1);
  CHECK_EQ(ends(&s, true, 10), 0);  /* "computer" still ringing in the voice detector */
  CHECK_EQ(ends(&s, false, 50), 0); /* then silence: nobody has spoken to it yet */
}

static void speech_after_silence_ends_once(void) {
  session_t s = {0};
  session_follow(&s, 1);
  ends(&s, false, 5);
  CHECK_EQ(ends(&s, true, 30), 0);
  CHECK_EQ(ends(&s, false, 1), 1); /* the frame the speaker goes quiet */
  CHECK_EQ(ends(&s, false, 50), 0);
  CHECK_EQ(ends(&s, true, 10) + ends(&s, false, 10), 1); /* a second sentence ends too: the core ignores it if it must */
}

static void a_command_run_into_the_wake_word_reports_no_pause(void) {
  session_t s = {0};
  session_follow(&s, 1);
  CHECK_EQ(ends(&s, true, 60), 0);  /* "computer volume up" in one breath */
  CHECK_EQ(ends(&s, false, 10), 0); /* no silence came before it: the recogniser's own answer settles this one */
}

static void each_conversation_starts_from_scratch(void) {
  session_t s = {0};
  session_follow(&s, 1);
  ends(&s, false, 5);
  ends(&s, true, 5); /* left mid-sentence */
  session_follow(&s, 2);
  session_follow(&s, 3);
  CHECK_EQ(ends(&s, false, 5), 0); /* the unfinished sentence belonged to the last conversation */
  CHECK_EQ(ends(&s, true, 5), 0);
  CHECK_EQ(ends(&s, false, 1), 1);
}

void suite_session(void) {
  printf("session\n");
  RUN(nothing_happens_until_the_core_opens_a_conversation);
  RUN(a_conversation_opens_once_and_closes_with_the_core);
  RUN(an_answered_conversation_is_not_answered_again);
  RUN(a_conversation_that_came_and_went_unseen_does_not_block_the_next);
  RUN(the_tail_of_the_wake_word_is_not_a_command);
  RUN(speech_after_silence_ends_once);
  RUN(a_command_run_into_the_wake_word_reports_no_pause);
  RUN(each_conversation_starts_from_scratch);
}
