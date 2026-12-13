/* The phrase table as the recogniser sees it. */
#include <string.h>

#include "command_id.h"
#include "test.h"

/* What ESP-SR 2.6.2 takes: ESP_MN_MIN_PHRASE_LEN / ESP_MN_MAX_PHRASE_LEN in esp_mn_iface.h, 200 commands in its docs. */
#define PHRASE_MIN 2
#define PHRASE_MAX 63
#define COMMANDS_MAX 200

static void every_id_finds_its_command(void) {
  for (int id = 1; id <= (int)ARO_COMMAND_COUNT; id++) {
    const aro_command_t *found = command_by_id(id);
    const aro_command_t *want = &ARO_COMMANDS[id - 1];
    CHECK(found != NULL);
    if (!found) continue;
    CHECK(strcmp(found->phrase, want->phrase) == 0);
    CHECK_EQ(found->intent, want->intent);
    CHECK_EQ(found->arg, want->arg);
  }
}

static void ids_that_are_not_ours_find_nothing(void) {
  CHECK(command_by_id(0) == NULL); /* ESP-SR never hands out 0 */
  CHECK(command_by_id(-1) == NULL);
  CHECK(command_by_id((int)ARO_COMMAND_COUNT + 1) == NULL);
}

static void walking_ids_from_one_visits_the_whole_table(void) {
  int visited = 0;
  for (int id = 1; command_by_id(id); id++) visited++;
  CHECK_EQ(visited, ARO_COMMAND_COUNT);
  CHECK(visited <= COMMANDS_MAX);
}

/* lowercase words, one space between them: what the recogniser's grapheme-to-phoneme pass can read */
static bool speakable(const char *phrase) {
  size_t length = strlen(phrase);
  if (length < PHRASE_MIN || length > PHRASE_MAX || phrase[0] == ' ' || phrase[length - 1] == ' ') return false;
  for (size_t i = 0; i < length; i++) {
    bool letter = phrase[i] >= 'a' && phrase[i] <= 'z';
    bool lone_space = phrase[i] == ' ' && phrase[i + 1] != ' ';
    if (!letter && !lone_space) return false;
  }
  return true;
}

static void the_rule_for_phrases_catches_what_it_should(void) {
  CHECK(speakable("set a timer for ten seconds"));
  CHECK(!speakable("x"));
  CHECK(!speakable("Volume up"));
  CHECK(!speakable("volume 5"));
  CHECK(!speakable("volume  up"));
  CHECK(!speakable(" stop"));
  CHECK(!speakable("stop "));
  CHECK(!speakable("never mind!"));
  CHECK(!speakable("set a timer for one thousand two hundred and thirty four seconds"));
}

static void every_phrase_is_speakable_and_said_only_once(void) {
  for (int id = 1; id <= (int)ARO_COMMAND_COUNT; id++) {
    const char *phrase = command_by_id(id)->phrase;
    CHECK(speakable(phrase));
    for (int other = id + 1; other <= (int)ARO_COMMAND_COUNT; other++)
      CHECK(strcmp(phrase, command_by_id(other)->phrase) != 0); /* one phrase, two meanings: the recogniser keeps only one */
  }
}

static int words(const char *text) {
  int count = 1;
  for (; *text; text++) count += *text == ' ';
  return count;
}

/* the recogniser's phoneme alphabet is letters of both cases, one group per word */
static bool pronounceable(const char *phonemes) {
  if (phonemes[0] == ' ' || phonemes[0] == '\0') return false;
  for (const char *p = phonemes; *p; p++) {
    bool letter = (*p >= 'a' && *p <= 'z') || (*p >= 'A' && *p <= 'Z');
    bool lone_space = *p == ' ' && p[1] != ' ' && p[1] != '\0';
    if (!letter && !lone_space) return false;
  }
  return true;
}

static void a_respelled_phrase_keeps_one_group_of_phonemes_per_word(void) {
  int respelled = 0;
  for (int id = 1; command_by_id(id); id++) {
    const char *phonemes = command_phonemes(id);
    if (!phonemes) continue;
    respelled++;
    CHECK(pronounceable(phonemes));
    CHECK_EQ(words(phonemes), words(command_by_id(id)->phrase)); /* or the two have gone out of step */
    CHECK(strcmp(command_by_id(id)->phrase, "set a timer for one minute") == 0);
  }
  CHECK_EQ(respelled, 1); /* a respelling whose phrase left ARO_COMMANDS would quietly stop applying */
  CHECK(command_phonemes(0) == NULL);
  CHECK(command_phonemes((int)ARO_COMMAND_COUNT + 1) == NULL);
  CHECK(!pronounceable("SfT  c"));
  CHECK(!pronounceable("SfT c "));
  CHECK(!pronounceable("S3T"));
  CHECK(!pronounceable(""));
}

void suite_commands(void) {
  printf("commands\n");
  RUN(every_id_finds_its_command);
  RUN(ids_that_are_not_ours_find_nothing);
  RUN(walking_ids_from_one_visits_the_whole_table);
  RUN(the_rule_for_phrases_catches_what_it_should);
  RUN(every_phrase_is_speakable_and_said_only_once);
  RUN(a_respelled_phrase_keeps_one_group_of_phonemes_per_word);
}
