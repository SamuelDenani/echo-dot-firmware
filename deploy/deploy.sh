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

# One deploy at a time: two would unpack into the same folder.
exec 9>"$home/.deploy.lock"
flock 9

incoming="$home/incoming" # beside site/, never inside it: nothing unpacked here can be requested
rm -rf "$incoming"
mkdir -p "$incoming" "$root/releases"
trap 'rm -rf "$incoming"' EXIT
# shortcut: nothing bounds what a package unpacks to, so whoever holds the deploy key can fill this disk; cap it if that key is ever used by more than the one workflow
tar -xzf - -C "$incoming" --no-same-owner --no-same-permissions

refuse() {
  echo "deploy: $1; nada mudou" >&2
  exit 3
}

# Only plain files and folders, and no file under two names. A link in a package could stand for anything
# this user can read or write, and would be served, overwritten or pruned as if it were part of the page.
if [ -n "$(find "$incoming" \( ! -type f ! -type d -o -type f -links +1 \) -print | head -n 1)" ]; then
  refuse "o pacote tem um link, e só pode ter arquivos e pastas"
fi
[ -f "$incoming/site/index.html" ] || refuse "o pacote não tem site/index.html"
# A secret missing from the environment arrives as an empty file: installing it would take the site down.
if [ -f "$incoming/secrets/tunnel.json" ] && ! grep -q '"TunnelSecret"' "$incoming/secrets/tunnel.json"; then
  refuse "secrets/tunnel.json não é uma credencial de túnel"
fi

# The credential goes straight to its place and is rewritten, not replaced: the container mounts this
# very file, and a new file under the same name would leave it holding the old one.
if [ -f "$incoming/secrets/tunnel.json" ] && ! cmp -s "$incoming/secrets/tunnel.json" "$home/tunnel.json"; then
  (umask 077 && cat "$incoming/secrets/tunnel.json" >"$home/tunnel.json")
  (cd "$home" && docker compose restart tunnel)
  echo "deploy: credencial do túnel atualizada"
fi

# A folder of its own for every deploy, even of the commit that is already live: the tree being served
# is never taken from under its readers.
live=$(mktemp -d "$root/releases/$release.XXXXXX")
mv -T "$incoming/site" "$live"
touch "$live" # dated by when it went live, not by when it was built: pruning goes by this
ln -sfn "releases/$(basename "$live")" "$root/current.next"
mv -T "$root/current.next" "$root/current" # rename is atomic: no request ever sees half a release

# keep the five newest releases; the rest is disk the other tenants of this machine need
ls -1dt "$root"/releases/*/ | tail -n +6 | xargs -r rm -rf

echo "deploy: $release está no ar"
