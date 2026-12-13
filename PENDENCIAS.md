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
acharam está corrigido nos PRs seguintes (os de título "what an independent review found").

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
liberar o microfone é um toque que só você dá, no seu telefone.

1. No S25, com o Tailscale ligado, abra no Chrome: `https://samuels-macbook-air.taile42608.ts.net/`
2. Menu do Chrome → "Adicionar à tela inicial" (ou "Instalar app").
3. Segure "Segure para falar", aceite o microfone e diga, por exemplo, "timer de dez segundos".
4. Me diga o que aconteceu: no celular de verdade eu não testei. O que testei foi o caminho
   até ele (o endereço da tailnet respondendo e transcrevendo, a partir deste Mac).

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
