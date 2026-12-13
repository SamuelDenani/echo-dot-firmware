# make test   the firmware's hardware-free logic on the host, under ASan + UBSan
# The harness is the core's own: test.h comes from core/test.
CC ?= cc

SRC := ../main/debounce.c ../main/command_id.c ../main/pcm.c ../main/session.c
TESTS := $(wildcard *.c)
HEADERS := $(wildcard ../main/*.h ../../core/*.h ../../core/test/*.h)
WARN := -std=c99 -Wall -Wextra -Werror -pedantic -Wshadow -Wdouble-promotion
OUT := build

.PHONY: test clean

test: $(OUT)/test
	$(OUT)/test

$(OUT)/test: $(SRC) $(TESTS) $(HEADERS)
	@mkdir -p $(OUT)
	$(CC) $(WARN) -g -O1 -fsanitize=address,undefined -fno-sanitize-recover=all \
	  -I../main -I../../core -I../../core/test -o $@ $(SRC) $(TESTS) -lm

clean:
	rm -rf $(OUT)
