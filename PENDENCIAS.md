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
Deixei os dois desativados para não falharem em todo PR; até lá, a revisão é feita por uma
sessão separada antes do merge.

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

## O que criei na sua infraestrutura (nada a fazer, só para você saber)

- Cloudflare: o túnel `aro` e o registro `aro.samueldenani.com` apontando para ele.
- VPS: o diretório `~/aro` (Caddy + cloudflared, 26 MB de RAM medidos) e uma linha em
  `~/.ssh/authorized_keys` que só consegue executar `~/aro/deploy.sh`. O fatum não foi tocado.
- GitHub: o environment `production`, com os quatro segredos do deploy. Não há segredo de
  repositório, e o servidor não tem `.env`.
