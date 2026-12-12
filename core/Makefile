# make test      host tests under ASan + UBSan
# make coverage  same tests, line coverage report (fails under COVERAGE_MIN)
# make wasm      build/aro.wasm, the module the site runs
CC ?= cc
ZIG ?= zig
LLVM_COV ?= $(shell command -v llvm-cov || echo xcrun llvm-cov)
LLVM_PROFDATA ?= $(shell command -v llvm-profdata || echo xcrun llvm-profdata)
COVERAGE_MIN ?= 100

SRC := aro.c aro_light.c aro_sound.c
TESTS := $(wildcard test/*.c)
HEADERS := $(wildcard *.h test/*.h)
WARN := -std=c99 -Wall -Wextra -Werror -pedantic -Wshadow -Wdouble-promotion
OUT := build

.PHONY: test coverage wasm clean

test: $(OUT)/test
	$(OUT)/test

$(OUT)/test: $(SRC) $(TESTS) $(HEADERS)
	@mkdir -p $(OUT)
	$(CC) $(WARN) -g -O1 -fsanitize=address,undefined -fno-sanitize-recover=all -I. -o $@ $(SRC) $(TESTS) -lm

coverage: $(SRC) $(TESTS) $(HEADERS)
	@mkdir -p $(OUT)
	$(CC) $(WARN) -g -O0 -fprofile-instr-generate -fcoverage-mapping -I. -o $(OUT)/test-cov $(SRC) $(TESTS) -lm
	LLVM_PROFILE_FILE=$(OUT)/test.profraw $(OUT)/test-cov > /dev/null
	$(LLVM_PROFDATA) merge -o $(OUT)/test.profdata $(OUT)/test.profraw
	$(LLVM_COV) report $(OUT)/test-cov -instr-profile=$(OUT)/test.profdata $(SRC) aro_internal.h
	@$(LLVM_COV) export -summary-only $(OUT)/test-cov -instr-profile=$(OUT)/test.profdata $(SRC) aro_internal.h \
	  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=JSON.parse(s).data[0].totals.lines.percent;console.log("line coverage "+l.toFixed(2)+"% (minimum $(COVERAGE_MIN)%)");process.exit(l>=$(COVERAGE_MIN)?0:1)})'

wasm: $(OUT)/aro.wasm

$(OUT)/aro.wasm: $(SRC) aro_wasm.c $(HEADERS)
	@mkdir -p $(OUT)
	$(ZIG) cc -target wasm32-freestanding $(WARN) -O2 -flto -nostdlib -fvisibility=hidden -I. \
	  -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all -o $@ $(SRC) aro_wasm.c

clean:
	rm -rf $(OUT)
