# Deploy

The page is static files served by Caddy on the VPS and exposed by its own
Cloudflare Tunnel. No port is published and nothing else on the machine is
touched: the stack lives in one directory of an unprivileged user.

```
~/aro/
  compose.yml  Caddyfile  .env  tunnel.json  deploy.sh
  site/
    releases/<commit>/      one directory per deploy, the five newest are kept
    current -> releases/<commit>
```

## How a deploy happens

`.github/workflows/deploy.yml` runs on every push to `main`: it builds the
firmware and the site, pipes the result as a tarball over SSH and checks that
`https://aro.samueldenani.com/version.txt` answers with the commit it just sent.

The SSH key it uses is bound to `deploy.sh` by a forced command in
`~/.ssh/authorized_keys`, so the key cannot open a shell, forward a port or run
anything else:

```
command="/home/samuel/aro/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA… aro-deploy
```

## Roll back

```bash
ssh vps 'cd ~/aro/site && ls -1t releases && ln -sfn releases/<commit> current.next && mv -T current.next current'
```

## Change the server config

`compose.yml` and `Caddyfile` are copied by hand, on purpose: they change
rarely and a broken one should not be one merge away.

```bash
scp deploy/compose.yml deploy/Caddyfile deploy/deploy.sh vps:aro/
ssh vps 'cd ~/aro && docker compose up -d && docker compose restart web'
```

## Secrets (GitHub Actions)

| Name | What |
|---|---|
| `DEPLOY_SSH_KEY` | private half of the forced-command key |
| `DEPLOY_KNOWN_HOSTS` | the VPS host key, pinned |
| `DEPLOY_HOST` | where to connect |
