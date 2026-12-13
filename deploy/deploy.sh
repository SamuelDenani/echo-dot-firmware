#!/bin/sh
# Forced command of the deploy key: the only thing that key can do on this machine.
# Reads a release on stdin, a gzipped tar with
#   site/                 the built page: the only part that is ever served
#   secrets/tunnel.json   optional: the tunnel credential, as the GitHub environment holds it
# and makes it the current one. The release name is the commit, passed as the SSH command and
# trusted for nothing but its 40 hex digits.
set -eu

home="$(cd "$(dirname "$0")" && pwd)"
root="$home/site"
release=$(printf '%s' "${SSH_ORIGINAL_COMMAND:-}" | tr -cd 'a-f0-9')
if [ "${#release}" -ne 40 ]; then
  echo "deploy: esperava um commit de 40 caracteres hexadecimais" >&2
  exit 2
fi

incoming="$home/incoming" # beside site/, never inside it: nothing unpacked here can be requested
rm -rf "$incoming"
mkdir -p "$incoming" "$root/releases"
trap 'rm -rf "$incoming"' EXIT
tar -xzf - -C "$incoming" --no-same-owner --no-same-permissions

if [ ! -f "$incoming/site/index.html" ]; then
  echo "deploy: o pacote não tem site/index.html; nada mudou" >&2
  exit 3
fi

# The credential goes straight to its place and is rewritten, not replaced: the container mounts this
# very file, and a new file under the same name would leave it holding the old one.
if [ -f "$incoming/secrets/tunnel.json" ] && ! cmp -s "$incoming/secrets/tunnel.json" "$home/tunnel.json"; then
  (umask 077 && cat "$incoming/secrets/tunnel.json" >"$home/tunnel.json")
  (cd "$home" && docker compose restart tunnel)
  echo "deploy: credencial do túnel atualizada"
fi

rm -rf "$root/releases/$release"
mv "$incoming/site" "$root/releases/$release"
touch "$root/releases/$release" # dated by when it went live, not by when it was built: pruning goes by this
ln -sfn "releases/$release" "$root/current.next"
mv -T "$root/current.next" "$root/current" # rename is atomic: no request ever sees half a release

# keep the five newest releases; the rest is disk the other tenants of this machine need
ls -1dt "$root"/releases/*/ | tail -n +6 | xargs -r rm -rf

echo "deploy: $release está no ar"
