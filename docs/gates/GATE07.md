# GATE07: Web Experience (F08) e certificação final

**Situação.** Executado em 2026-12-17.
**Entrada.** `PASS_GATE06`, com a main em `19980d4` publicada no GitHub e o fechamento do [GATE06](GATE06.md) só local.

## Reparo de F01

Senha com caractere nulo ou Unicode inválido era aceita como equivalente a outra. O scrypt usa a senha como chave HMAC, que completa chaves curtas com zeros, e um surrogate isolado vira U+FFFD ao ser convertido em bytes. Cadastro e login passaram a recusar essas senhas.

| Rodada | Commit | Resultado |
|---|---|---|
| [05](../features/F01/evaluations/2026-12-16-05.md) | `4d766b1` | FAIL: faltava o surrogate isolado |
| [06](../features/F01/evaluations/2026-12-16-06.md) | `93a0762` | PASS |

Integrado em `4092a17` e publicado em `4cc6fa1`, sem force.

## F08

| Decisão | Motivo |
|---|---|
| A tela só apresenta: status, vagas, receita e resultado do check-in vêm prontos da API | Nenhuma regra em dois lugares |
| Rótulos e mensagens vêm de `@catraca/contracts` | Textos exatos do enunciado |
| Página de gestão só mostra algo do evento depois da resposta autorizada | R04 e R13 |
| Chromium em container, pelo Playwright, só nos testes | Nada a instalar na máquina e nada a mais na imagem do produto |
| Testes de navegador dentro de `gate.sh`; Fluxo do avaliador em `scripts/evaluator-flow.sh` | O fluxo é repetível em qualquer clone |
| `GET /api` responde 404 em JSON | Pendência registrada no GATE05 |

Avaliação independente: [rodada 01, PASS](../features/F08/evaluations/2026-12-17-01.md) no commit `2565fd6`, nos 13 itens. Integrada em `fec56c8`; a única diferença entre os dois é o próprio relatório.

## Critérios

XF-21 a XF-26 verificados na avaliação de F08. XF-29 verificado depois do merge, em clone limpo de `fec56c8`: passos 1 a 17 pelo `evaluator-flow.sh`, que parou no passo 18 só porque este estado ainda não estava registrado. Nenhum critério pendente; F03 a F08 passam a `done`.

## Ocorrências de ambiente

- **Suspensão da máquina e queda da VM do WSL** interromperam duas execuções do gate, sem teste reprovado.
- **Duas reprovações do gate no limite de 5 s da confirmação**, por 0,086 s em `2565fd6` e por 0,092 s em `154a7ec`, sempre no começo dos testes de navegador. Código, testes e limites não mudaram.
  - Na segunda, cada gravação no banco levou de 1 a 2 s, inclusive criar e publicar evento, que não passam pelo pagamento; leituras seguiram normais. Uma compra faz quatro gravações até ser confirmada. O Windows estava quase sem memória livre, o que provavelmente atrasou o disco, sem prova direta dessa ligação.
  - Na primeira, o relógio do WSL também saltava perto de 1 s a cada 31 s, até o `systemd-timesyncd` do Ubuntu ser parado. O relógio sozinho não a explica: um teste que não espera pagamento levou 5,5 s, e o normal é 1,6 s.
  - Com memória livre, seis voltas de integração e telas passaram, e o produto gastou no máximo 0,36 s além da resposta do gateway.
- **Falta de memória no Windows** interrompeu o primeiro fluxo na main durante os testes de navegador, sem teste reprovado. Foi refeito inteiro, em clone novo.

## Limitações conhecidas

- O gateway sorteia até 4 s, e a maior confirmação medida foi de 4,34 s. Sobra pouco mais de 0,5 s até o limite: em máquina com disco muito lento ou sem memória livre, pode não bastar.
- Senha com mais de 64 bytes tem uma equivalente: o próprio SHA-256 bruto, quando ele é texto válido. É propriedade do HMAC; explorar exige já conhecer a senha ou esse hash. A rodada 06 de F01 reproduziu e não reprovou.
- Conta criada antes do reparo com nulo ou Unicode inválido na senha não entra mais. Nome e e-mail ainda aceitam surrogate isolado.
- Com a API parada, a vitrine fica cerca de 60 s em `Carregando…`, e `/organizador` leva a `/entrar`. Com a API de volta, a sessão continua.
- Sob dezenas de milhares de requisições por minuto, o nginx pode responder 503. Registrado no GATE06, sem ajuste.

## Certificação

Clone local limpo de `077a015`: os 18 passos por `evaluator-flow.sh`, com `gate.sh` dentro do passo 17; seed repetida sem duplicar; duas rajadas extras com o comando literal do passo 15; 109 verificações entre features; cenários do painel por HTTP; descida e nova subida com dados preservados; nenhum segredo e nenhum resíduo. Resultado: PASS.

O commit de fechamento seguinte, `154a7ec`, reprovou como descrito em Ocorrências. O commit que registra isso é certificado de novo, por inteiro, antes de publicar.

A repetição em clone do GitHub acontece depois da publicação e, por isso, não consta neste arquivo.
