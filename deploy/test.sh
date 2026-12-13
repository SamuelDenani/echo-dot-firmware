#!/bin/sh
# deploy.sh in a scratch directory, with `docker` replaced by a recorder. Linux only, like the script
# it tests: run it in CI or with `docker run --rm -v "$PWD:/aro:ro" debian:stable-slim sh /aro/deploy/test.sh`.
set -eu

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/aro/site" "$work/bin"
cp "$here/deploy.sh" "$work/aro/deploy.sh"
printf 'old-credential\n' >"$work/aro/tunnel.json"
printf '#!/bin/sh\necho "$*" >>"$DOCKER_LOG"\n' >"$work/bin/docker"
chmod +x "$work/bin/docker" "$work/aro/deploy.sh"
export DOCKER_LOG="$work/docker.log" PATH="$work/bin:$PATH"
: >"$DOCKER_LOG"

checks=0
check() { # check <description> <command...>: the command must succeed
  checks=$((checks + 1))
  description=$1
  shift
  "$@" || { echo "FAIL: $description" >&2; exit 1; }
}
refuses() { # refuses <description> <status> <command...>: the command must exit with that status
  checks=$((checks + 1))
  description=$1 wanted=$2
  shift 2
  status=0
  "$@" >/dev/null 2>&1 || status=$?
  [ "$status" -eq "$wanted" ] || { echo "FAIL: $description (exit $status, wanted $wanted)" >&2; exit 1; }
}
commit() { printf '%040d' "$1"; }
ship() { # ship <commit> <directory>: exits as deploy.sh did
  shipped=0
  tar -czf - -C "$2" . | SSH_ORIGINAL_COMMAND="$1" "$work/aro/deploy.sh" || shipped=$?
  sleep 1 # releases are pruned by the second they went live; real deploys are minutes apart
  return "$shipped"
}
release() { # release <name> <page> [credential]: a package in $work/<name>
  mkdir -p "$work/$1/site"
  printf '%s\n' "$2" >"$work/$1/site/index.html"
  if [ $# -eq 3 ]; then
    mkdir -p "$work/$1/secrets"
    printf '%s\n' "$3" >"$work/$1/secrets/tunnel.json"
  fi
}
live() { cat "$work/aro/site/current/index.html"; }
restarts() { grep -c 'compose restart tunnel' "$DOCKER_LOG" || true; }

# a release that carries the credential
release one '<h1>um</h1>' new-credential
inode=$(stat -c %i "$work/aro/tunnel.json")
ship "$(commit 1)" "$work/one" >/dev/null
check "the new release is the one served" test "$(live)" = '<h1>um</h1>'
check "the credential was installed" test "$(cat "$work/aro/tunnel.json")" = new-credential
check "the credential was rewritten in place, so the running container sees it" test "$(stat -c %i "$work/aro/tunnel.json")" = "$inode"
check "the tunnel was restarted once" test "$(restarts)" = 1
check "nothing secret is inside the served tree" test -z "$(find "$work/aro/site" -name 'tunnel.json' -o -name secrets)"
check "nothing is left unpacked" test ! -e "$work/aro/incoming"

# the same credential again: nothing to restart
release two '<h1>dois</h1>' new-credential
ship "$(commit 2)" "$work/two" >/dev/null
check "the second release took over" test "$(live)" = '<h1>dois</h1>'
check "an unchanged credential restarts nothing" test "$(restarts)" = 1

# a release without a credential leaves the one in place
release three '<h1>tres</h1>'
ship "$(commit 3)" "$work/three" >/dev/null
check "a release may come without a credential" test "$(live)" = '<h1>tres</h1>'
check "and the credential stays" test "$(cat "$work/aro/tunnel.json")" = new-credential

# what must be refused, and must change nothing
refuses "a release name that is not a commit" 2 ship 'rm -rf /' "$work/three"
refuses "a short release name" 2 ship abc123 "$work/three"
mkdir -p "$work/flat" && printf 'x\n' >"$work/flat/index.html"
refuses "a package with the page at its top level" 3 ship "$(commit 4)" "$work/flat"
mkdir -p "$work/onlysecret/secrets" && printf 'stolen\n' >"$work/onlysecret/secrets/tunnel.json"
refuses "a package with a credential and no page" 3 ship "$(commit 5)" "$work/onlysecret"
check "refusals changed nothing that is served" test "$(live)" = '<h1>tres</h1>'
check "and a refused package cannot replace the credential" test "$(cat "$work/aro/tunnel.json")" = new-credential
check "and left nothing unpacked" test ! -e "$work/aro/incoming"

# only the five newest releases are kept
for n in 6 7 8 9; do
  release "r$n" "<h1>$n</h1>"
  ship "$(commit "$n")" "$work/r$n" >/dev/null
done
check "five releases are kept" test "$(ls "$work/aro/site/releases" | wc -l)" -eq 5
check "the newest is the one served" test "$(live)" = '<h1>9</h1>'
check "the oldest are the ones dropped" test ! -e "$work/aro/site/releases/$(commit 1)"

echo "deploy.sh: $checks checks, 0 failed"
