#!/bin/sh
# deploy.sh in a scratch directory, with `docker` replaced by a recorder. Linux only, like the script
# it tests: run it in CI or with `docker run --rm -v "$PWD:/aro:ro" debian:stable-slim sh /aro/deploy/test.sh`.
set -eu

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/aro/site" "$work/bin"
cp "$here/deploy.sh" "$work/aro/deploy.sh"
credential() { printf '{"TunnelSecret":"%s"}' "$1"; } # what deploy.sh takes for a tunnel credential
credential old >"$work/aro/tunnel.json"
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
installed() { cat "$work/aro/tunnel.json"; }
kept() { ls "$work/aro/site/releases" | grep -c "^$1" || true; } # kept <commit>: how many releases of it are on disk
restarts() { grep -c 'compose restart tunnel' "$DOCKER_LOG" || true; }

# a release that carries the credential
release one '<h1>um</h1>' "$(credential new)"
inode=$(stat -c %i "$work/aro/tunnel.json")
ship "$(commit 1)" "$work/one" >/dev/null
check "the new release is the one served" test "$(live)" = '<h1>um</h1>'
check "the credential was installed" test "$(installed)" = "$(credential new)"
check "the credential was rewritten in place, so the running container sees it" test "$(stat -c %i "$work/aro/tunnel.json")" = "$inode"
check "the tunnel was restarted once" test "$(restarts)" = 1
check "nothing secret is inside the served tree" test -z "$(find "$work/aro/site" -name 'tunnel.json' -o -name secrets)"
check "nothing is left unpacked" test ! -e "$work/aro/incoming"

# the same credential again: nothing to restart
release two '<h1>dois</h1>' "$(credential new)"
ship "$(commit 2)" "$work/two" >/dev/null
check "the second release took over" test "$(live)" = '<h1>dois</h1>'
check "an unchanged credential restarts nothing" test "$(restarts)" = 1

# a release without a credential leaves the one in place
release three '<h1>tres</h1>'
ship "$(commit 3)" "$work/three" >/dev/null
check "a release may come without a credential" test "$(live)" = '<h1>tres</h1>'
check "and the credential stays" test "$(installed)" = "$(credential new)"

# what must be refused, and must change nothing
refuses "a release name that is not a commit" 2 ship 'rm -rf /' "$work/three"
refuses "a short release name" 2 ship abc123 "$work/three"
mkdir -p "$work/flat" && printf 'x\n' >"$work/flat/index.html"
refuses "a package with the page at its top level" 3 ship "$(commit 4)" "$work/flat"
mkdir -p "$work/onlysecret/secrets" && printf 'stolen\n' >"$work/onlysecret/secrets/tunnel.json"
refuses "a package with a credential and no page" 3 ship "$(commit 5)" "$work/onlysecret"
release hollow '<h1>oco</h1>' ''
refuses "an empty credential, which is what a secret missing from the environment looks like" 3 ship "$(commit 10)" "$work/hollow"

# links: a package holds plain files and folders, and nothing that stands for something else
mkdir -p "$work/elsewhere" && printf 'precious\n' >"$work/elsewhere/index.html"
mkdir -p "$work/linked" && ln -s "$work/elsewhere" "$work/linked/site"
refuses "a package whose page is a link to another folder" 3 ship "$(commit 11)" "$work/linked"
release sly '<h1>sly</h1>' && mkdir -p "$work/sly/secrets" && ln -s "$work/elsewhere/index.html" "$work/sly/secrets/tunnel.json"
refuses "a package whose credential is a link to another file" 3 ship "$(commit 12)" "$work/sly"
release leaky '<h1>leaky</h1>' && ln -s "$work/aro/tunnel.json" "$work/leaky/site/leak.json"
refuses "a page with a link to the credential in it" 3 ship "$(commit 13)" "$work/leaky"
release twin '<h1>twin</h1>' && ln "$work/twin/site/index.html" "$work/twin/site/copy.html"
refuses "a package with one file under two names" 3 ship "$(commit 14)" "$work/twin"
check "what the links pointed at is untouched" test "$(cat "$work/elsewhere/index.html")" = precious

check "refusals changed nothing that is served" test "$(live)" = '<h1>tres</h1>'
check "and a refused package cannot replace the credential" test "$(installed)" = "$(credential new)"
check "and left nothing unpacked" test ! -e "$work/aro/incoming"

# only the five newest releases are kept
for n in 6 7 8 9; do
  release "r$n" "<h1>$n</h1>"
  ship "$(commit "$n")" "$work/r$n" >/dev/null
done
check "five releases are kept" test "$(ls "$work/aro/site/releases" | wc -l)" -eq 5
check "the newest is the one served" test "$(live)" = '<h1>9</h1>'
check "the oldest are the ones dropped" test "$(kept "$(commit 1)")" -eq 0

# the commit that is live, shipped again (a workflow run again)
serving=$(readlink -f "$work/aro/site/current")
release again '<h1>de novo</h1>'
ship "$(commit 9)" "$work/again" >/dev/null
check "the same commit shipped again is what gets served" test "$(live)" = '<h1>de novo</h1>'
check "and the folder that was being served was not taken from under its readers" test -f "$serving/index.html"
check "so both are on disk until pruning" test "$(kept "$(commit 9)")" -eq 2

# one deploy at a time
flock "$work/aro/.deploy.lock" sh -c "sleep 3; touch '$work/let-go'" &
sleep 1
release queued '<h1>fila</h1>'
ship "$(commit 15)" "$work/queued" >/dev/null
check "a deploy waits for the one in flight" test -e "$work/let-go"
check "and then goes live" test "$(live)" = '<h1>fila</h1>'
wait

echo "deploy.sh: $checks checks, 0 failed"
