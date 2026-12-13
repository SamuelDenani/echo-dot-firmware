#!/bin/sh
# The Caddyfile, in the image the server runs, in front of a scratch site: what each kind of answer
# says about itself, and above all how long it may be kept. Needs Docker: `sh deploy/caddy.test.sh`.
set -eu

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d)
name="aro-caddy-test-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1; rm -rf "$work"' EXIT
mkdir -p "$work/site/current/assets"
printf '<h1>page</h1>\n' >"$work/site/current/index.html"
printf 'x\n' >"$work/site/current/assets/app-abc123.js"

image=$(sed -n 's/^ *image: *\(caddy:.*\)$/\1/p' "$here/compose.yml")
docker run -d --name "$name" -p 127.0.0.1::80 \
  -v "$here/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$work/site:/srv/site:ro" "$image" >/dev/null
port=$(docker port "$name" 80/tcp | sed 's/.*://')

answer() { curl -s -o /dev/null -D - "http://127.0.0.1:$port$1" | tr -d '\r'; } # answer <path>: status line and headers
header() { answer "$1" | grep -i "^$2: " | cut -d' ' -f2-; }                    # header <path> <name>
status() { answer "$1" | sed -n '1s/^[^ ]* \([0-9]*\).*/\1/p'; }

tries=0
until [ "$(status /)" = 200 ]; do
  tries=$((tries + 1))
  [ "$tries" -lt 40 ] || { echo "FAIL: Caddy did not start" >&2; docker logs "$name" >&2; exit 1; }
  sleep 0.25
done

checks=0
check() { # check <description> <got> <wanted>
  checks=$((checks + 1))
  [ "$2" = "$3" ] || { echo "FAIL: $1 (got '$2', wanted '$3')" >&2; exit 1; }
}

check "the page is asked for again on every visit, and no proxy may rewrite it" "$(header / cache-control)" "no-cache, no-transform"
check "a hashed asset may be kept for good" "$(header /assets/app-abc123.js cache-control)" "public, max-age=31536000, immutable"
check "an asset that is not there is a 404" "$(status /assets/gone.js)" 404
check "and a 404 for an asset is never kept" "$(header /assets/gone.js cache-control)" "no-store"
check "nor is a 404 for a page" "$(header /gone.html cache-control)" "no-store"
check "the policy goes out with the page" "$(header / content-security-policy | cut -c1-18)" "default-src 'self'"
check "the server does not name itself" "$(header / server)" ""

echo "Caddyfile: $checks checks, 0 failed"
