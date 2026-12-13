# Deploy

The page is static files served by Caddy on the VPS and exposed by its own
Cloudflare Tunnel. No port is published and nothing else on the machine is
touched: the stack lives in one directory of an unprivileged user.

```
~/aro/
  compose.yml  Caddyfile  deploy.sh
  tunnel.json               the tunnel credential, written only by deploy.sh
  site/
    releases/<commit>.<id>/ one directory per deploy, the five newest are kept
    current -> releases/<commit>.<id>
```

## How a deploy happens

`.github/workflows/deploy.yml` runs on every push to `main`: it builds the
firmware and the site, pipes a package over SSH and checks that
`https://aro.samueldenani.com/version.txt` answers with the commit it just sent.

The package is a tarball with two parts. `site/` is the page and the only part
that is ever served. `secrets/tunnel.json` is the tunnel credential on its way
to `~/aro/tunnel.json`; `deploy.sh` rewrites that file only when the content
changed, and then restarts the tunnel.

The SSH key the workflow uses is bound to `deploy.sh` by a forced command in
`~/.ssh/authorized_keys`, so it cannot open a shell, forward a port or run
anything else:

```
command="/home/samuel/aro/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA… aro-deploy
```

The script takes a package for what it is and nothing more: it refuses one that
holds a link of any kind (a link could stand for any file this user owns) or a
credential that is not one, runs one deploy at a time, and gives every deploy a
directory of its own, so shipping the live commit again never removes the tree
being served.

`deploy/test.sh` exercises the script in a scratch directory: what gets served,
what gets refused, and that the credential never lands inside the served tree.
`deploy/caddy.test.sh` runs the Caddyfile in the image the server uses and
checks what each kind of answer may be cached as. Both run in the CI job
`Deploy script`.

## Secrets

All of them are secrets of the GitHub environment `production`. None is a
repository secret, and none is authored on the server: the server's copy of the
tunnel credential is whatever the last deploy delivered.

| Name | What |
|---|---|
| `DEPLOY_SSH_KEY` | private half of the forced-command key |
| `DEPLOY_KNOWN_HOSTS` | the VPS host key, pinned |
| `DEPLOY_HOST` | where to connect |
| `TUNNEL_CREDENTIALS` | the Cloudflare Tunnel credential (`cloudflared tunnel create` output) |

## Roll back

```bash
ssh vps 'cd ~/aro/site && ls -1t releases && ln -sfn releases/<commit>.<id> current.next && mv -T current.next current'
```

## Change the server config

`compose.yml`, `Caddyfile` and `deploy.sh` are copied by hand, on purpose: they
change rarely, they hold no secret, and letting the deploy key replace them
would let it run anything on a machine it shares.

```bash
scp deploy/compose.yml deploy/Caddyfile deploy/deploy.sh vps:aro/
ssh vps 'cd ~/aro && docker compose up -d && docker compose restart web'
```
