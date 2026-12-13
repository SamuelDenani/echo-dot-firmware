# O roteador: o que as regras não entendem vai ao Haiku

Desenho no adendo da RFC #8. A central tenta as regras (`src/intent.ts`) primeiro. Só o que elas não
entendem vai, como texto, à `homelab-ponte` (`POST /v1/route`), que pergunta ao Claude Haiku pela
assinatura (`claude -p --model haiku`). O áudio nunca sai de casa e ninguém guarda o texto.

## Ligar

Na pasta do repositório, no Mac, com o `BRIDGE_URL` no shell (o mesmo da CLI `ponte`):

```bash
export BRIDGE_URL=https://ponte.<tailnet>.ts.net:8443
docker compose --env-file ~/Code/homelab-whisper/.env -f hub/compose.yml up -d --build
docker compose -f hub/compose.yml logs hub | grep roteador   # "roteador ligado, pela ponte em ..."
```

Sem `BRIDGE_URL`, ou com `ROUTER=off`, a central responde "não entendi" como antes.

## 1. A central alcança a ponte? (fatia R1)

O contêiner precisa resolver o nome `.ts.net` e chegar ao nó `ponte` pela tailnet do Mac:

```bash
docker compose -f hub/compose.yml exec hub node -e "fetch(process.env.BRIDGE_URL + '/v1/status').then(r => r.text()).then(console.log, e => console.log(e.cause ?? e))"
```

Certo: `{"login":"<seu login>"}`. Se der `ENOTFOUND`, o Docker Desktop não resolve o MagicDNS: o
roteador fica sem resposta (a central loga `roteador unreachable`) e a próxima fatia é resolver isso.

## 2. Medir o tempo (limite de 4 s)

O tempo do Haiku dentro da ponte, direto do Mac:

```bash
ponte route --text "que horas são"
ponte route --text "me avisa daqui a dez minutinhos"
```

A segunda linha do que ele imprime é `took N ms (Haiku in the bridge: M ms)`. Passou de 4000 ms, a
ponte desiste e responde `none` com `reason: "timeout"`.

De ponta a ponta, com uma fala gravada passando pelo Whisper e pelo roteador:

```bash
say -v Luciana "me avisa daqui a dez minutinhos" -o /tmp/fala.wav --data-format=LEI16@16000
curl -s -w '\ntotal: %{time_total} s\n' -H 'content-type: audio/wav' --data-binary @/tmp/fala.wav http://127.0.0.1:8787/api/hear
docker compose -f hub/compose.yml logs --tail 2 hub   # "whisper em X ms" e "roteador tool em Y ms"
```

A central loga só quanto tempo cada etapa levou e como terminou (`tool`, `reply`, `timeout`,
`unreachable`, ...), nunca o que foi dito. O app desiste em 9 s no total, então Whisper mais roteador
precisam caber nisso.
