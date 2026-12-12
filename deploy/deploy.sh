#!/bin/sh
# Forced command of the deploy key: the only thing that key can do on this machine.
# Reads a release (the built site as a gzipped tar) on stdin and makes it the current one.
# The release name is the commit, passed as the SSH command and trusted for nothing but its 40 hex digits.
set -eu

root="$(cd "$(dirname "$0")" && pwd)/site"
release=$(printf '%s' "${SSH_ORIGINAL_COMMAND:-}" | tr -cd 'a-f0-9')
if [ "${#release}" -ne 40 ]; then
  echo "deploy: esperava um commit de 40 caracteres hexadecimais" >&2
  exit 2
fi

incoming="$root/releases/$release.incoming"
rm -rf "$incoming"
mkdir -p "$incoming"
tar -xzf - -C "$incoming" --no-same-owner --no-same-permissions

if [ ! -f "$incoming/index.html" ]; then
  rm -rf "$incoming"
  echo "deploy: o pacote não tem index.html; nada mudou" >&2
  exit 3
fi

rm -rf "$root/releases/$release"
mv "$incoming" "$root/releases/$release"
ln -sfn "releases/$release" "$root/current.next"
mv -T "$root/current.next" "$root/current" # rename is atomic: no request ever sees half a release

# keep the five newest releases; the rest is disk the other tenants of this machine need
ls -1dt "$root"/releases/*/ | tail -n +6 | xargs -r rm -rf

echo "deploy: $release está no ar"
