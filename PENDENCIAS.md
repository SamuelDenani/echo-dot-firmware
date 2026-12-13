# Pendências com o Samuel

Tudo aqui está parado esperando uma ação ou decisão sua. Cada item diz o que fazer e por quê.
Quando resolver um, apague o item (ou avise, que eu apago e sigo o que ele destrava).

## 1. O repositório é privado, mas a página diz "código aberto"

**Por quê:** a página pública linka `github.com/SamuelDenani/echo-dot-firmware` no FAQ e no
rodapé e fala em licença MIT. Com o repositório privado, quem clica cai num 404. Tornar um
repositório público não tem volta de verdade (pode ser clonado e indexado antes de você
fechar de novo), então não decidi por você.

- Para abrir: `gh repo edit SamuelDenani/echo-dot-firmware --visibility public --accept-visibility-change-consequences`
- Para manter privado: me avise, que eu tiro os links e troco "código aberto" na página.

## 2. Token do Claude para a revisão automática de PR

**Por quê:** os workflows `Claude Code Review` e `Claude Code` vieram com o loopwright e
precisam do `CLAUDE_CODE_OAUTH_TOKEN`. O token sai da sua conta e não pode passar pelo chat.
Deixei os dois desativados para não falharem em todo PR; até lá, a revisão independente é
pedida à mão a uma sessão separada. Isso já falhou uma vez: os PRs #6, #7 e #11 entraram sem
ela. Foi feita depois, em 13/12, por dois revisores que não tinham escrito o código, e o que
acharam está corrigido no PR #13 (central, app e deploy) e no PR #14 (site), os dois já na
main e no ar. Os diffs dessas correções também foram lidos por uma sessão que não os escreveu
(veja o item 7).

1. `claude setup-token`
2. `gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo SamuelDenani/echo-dot-firmware`
3. `gh workflow enable "Claude Code Review" && gh workflow enable "Claude Code"`

## 3. Ninguém rodou o firmware numa placa

**Por quê:** não há hardware na bancada. O firmware compila no CI, passa nos testes de host
e (segundo quem escreveu) sobe no emulador da Espressif, mas nenhum som entrou ou saiu e o
anel nunca acendeu de verdade. A página diz isso ("versão alfa").

1. Peças e ligações: seção "O que vai dentro" da página, ou `firmware/README.md`.
2. Grave pelo botão da página (Chrome ou Edge, cabo USB) ou com `firmware/build.sh`.
3. Os valores que precisam de medida estão marcados no código:
   `grep -rn 'shortcut:' firmware/main core`
4. Me passe o log serial do primeiro boot: é dele que saem os ajustes.

## 4. Baseline do loopwright tirado com um arquivo só

**Por quê:** o baseline inicial foi registrado quando o repositório tinha um único arquivo
TypeScript. A maior complexidade de função era 4; hoje é 6 (o limite configurado é 10). O
gate passa, mas avisa "regressão" em todo PR. Regenerar o baseline é a ação que a regra do
loopwright proíbe usar para esconder regressão, então não fiz sozinho.

- Se concordar que 6 é o ponto de partida real:
  `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs --update-baseline`
  e commit com `ALLOW_BASELINE=1`.
- Se não, me diga qual função você quer mais simples.

## 5. Instalar o app no celular

**Por quê:** o app já está no ar só para os seus aparelhos, pela tailnet, mas instalar e
liberar o microfone é um toque que só você dá, no seu telefone. Até o PR que trouxe o
`public/app/sw.js`, o celular não oferecia "Instalar app": faltava o service worker. Antes de
testar, reconstrua a central (item 7).

1. No S25, com o Tailscale ligado, abra `https://samuels-macbook-air.taile42608.ts.net/`,
   use a página uns segundos e recarregue uma vez (é quando o service worker assume).
2. No Chrome: menu → "Instalar app". Isso cria um app de verdade (WebAPK), com ícone próprio
   e janela separada.
3. No Brave: menu → "Adicionar à tela inicial". O Brave no Android não gera WebAPK (isso
   depende de um serviço do Google que só o Chrome usa), então o resultado é um atalho que
   abre o Aro por dentro do Brave, não um app separado. Se o atalho abrir com a barra de
   endereço, use o Chrome para ter o app de verdade.
4. Segure "Segure para falar", aceite o microfone e diga, por exemplo, "timer de dez segundos".
5. Me diga o que aconteceu: no celular de verdade eu não testei.

A resposta leva uns 4,5 segundos: é o Whisper rodando em CPU neste Mac. No PC com GPU (a
pendência 1 do `homelab-whisper`) esse tempo cai, e aqui basta trocar `WHISPER_URL`.

## 6. Decidir a próxima fatia: o aparelho físico falar com a central

**Por quê:** para o ESP32 usar os ouvidos em português, o firmware precisa ligar o Wi-Fi, e
hoje a página promete "sem wi-fi". O desenho (RFC #8) é Wi-Fi desligado por padrão e
pareamento por uma chave que o próprio aparelho gera, sem segredo guardado na central. Mas
isso só dá para validar com uma placa na bancada (pendência 3), e muda o que a página afirma.

- Quando tiver a placa, me avise: essa fatia começa por ela.
- Se preferir outra ordem (por exemplo, perguntas livres indo para a `homelab-ponte` antes),
  diga qual.

## 7. Reconstruir a central a partir da main

**Por quê:** a central no seu Mac roda a imagem construída antes do PR #14. O código da
central já é o da main; só o CSS do app dentro da imagem é o antigo. Isso roda no seu Mac,
então fica com você.

No Mac, na pasta do repositório (`~/Code/echo-dot-firmware`):

```bash
git switch main && git pull && docker compose --env-file ~/Code/homelab-whisper/.env -f hub/compose.yml up -d --build
```

Depois, apague este item.

O que já foi feito em 13/12, numa sessão separada que não escreveu o código: a revisão dos
diffs `9770531..fix/review-site` (PRs #13 e #14) terminou sem achado que pedisse correção, o
PR #14 entrou na main e o deploy do site foi conferido em `version.txt`.

O que as duas revisões acharam e eu deixei sem corrigir, de propósito (se quiser que eu
corrija, diga):

- A página tira fatos dos fontes em C por expressão regular: um pino comentado ou uma linha
  quebrada na tabela de comandos pode pôr um número errado na página sem erro de build. Hoje a
  página confere com os fontes. Alguns números são escritos à mão ("9 toques, 18 notas", "350 mA").
- `deploy.sh` não limita o tamanho do pacote depois de desempacotado: quem tiver a chave de
  deploy consegue encher o disco. A central lê a resposta do Whisper inteira, do tamanho que
  vier. Os dois estão marcados com `shortcut:` no código.
- Da leitura dos diffs, dois detalhes pequenos: uma tecla do disco apertada com o dedo e
  arrastada para fora (sem clique) faz o próximo clique de leitor de tela nela ser ignorado
  uma vez; e a central recusa com 400 qualquer endereço com `//`, até um inofensivo como
  `/app//`.
- Nada foi testado em Safari, Firefox, celular de verdade ou leitor de tela: tudo foi medido
  em Chromium.

## 8. Ligar e medir o roteador do Haiku

**Por quê:** o código da central e da ponte está na main, mas daqui não dá para chamar o Haiku com a
sua assinatura nem rodar o contêiner na sua tailnet. O critério de pronto é o tempo real, e ele só
sai do Mac.

1. Na `homelab-ponte`, faça o item do token da assinatura no Bitwarden (está no `PENDENCIAS.md` de lá)
   e rode `./subir.sh`.
2. Aqui, siga [docs/router.md](docs/router.md): ligar, conferir que a central alcança a ponte e medir.
3. Me passe as linhas `took ...`, `whisper em ...` e `roteador ... em ...`. Se passar de 4 s, eu
   registro na RFC #8.

## O que criei na sua infraestrutura (nada a fazer, só para você saber)

- Cloudflare: o túnel `aro` e o registro `aro.samueldenani.com` apontando para ele.
- VPS: o diretório `~/aro` (Caddy + cloudflared, 26 MB de RAM medidos) e uma linha em
  `~/.ssh/authorized_keys` que só consegue executar `~/aro/deploy.sh`. O fatum não foi tocado.
- GitHub: o environment `production`, com os quatro segredos do deploy. Não há segredo de
  repositório, e o servidor não tem `.env`.
- Homelab (este Mac): o contêiner `aro-hub` (59 MB de RAM medidos), só no loopback, porta 8787.
  Ele usa a chave do Whisper que já estava no `.env` do `homelab-whisper`, passada na subida;
  não criei nem copiei segredo nenhum.
- Tailscale deste Mac: `tailscale serve` publicando a central só para a sua tailnet. Para
  desfazer: `tailscale serve --https=443 off`.
