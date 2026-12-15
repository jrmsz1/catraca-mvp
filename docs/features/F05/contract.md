# F05: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md) e as funções `comprar` (F03) e `cancelar` (F04). `entrar() { req $1 POST /api/organizer/events/$2/checkins "{\"code\":\"$3\"}"; }`
Preparar: E1 e E2 de A, publicados. Em E1: C1 (0001, confirmado), C2 (0002, recusado), CP (0003, pendente). Em E2: C3 (0001, confirmado).

| Item | Procedimento | Esperado |
|---|---|---|
| F05-C01 | `entrar a.txt $E1` com `ZZZZZZZZ`, C2, C1 e C1 de novo | 200 com `Ingresso inválido para este evento`, `Ingresso não confirmado`, `Entrada liberada`, `Ingresso já utilizado` |
| F05-C02 | Evento com um ingresso já utilizado e outro recusado; cancelar; `entrar` com ambos e com um código de outro evento | `Evento cancelado` nos dois primeiros; `Ingresso inválido para este evento` no terceiro |
| F05-C03 | Cinco rodadas, cada uma com um confirmado novo: 20 chamadas simultâneas de `entrar` com o mesmo código | Exatamente uma `Entrada liberada` e 19 `Ingresso já utilizado` por rodada |
| F05-C04 | `entrar b.txt $E1 $C1`, `entrar p.txt $E1 $C1` e sem sessão, com C1 ainda não utilizado | 404, 403, 401; `checked_in_at` continua nulo |
| F05-C05 | `entrar a.txt $E1 $C3` | `Ingresso inválido para este evento`; C3 continua não utilizado |
| F05-C06 | `entrar a.txt $E1` com CP enquanto pendente e depois de confirmar | `Ingresso não confirmado`; depois `Entrada liberada` |
| F05-C07 | Evento com confirmado não utilizado; cancelar; `entrar` | `Evento cancelado`; status `refunded`, `checked_in_at` nulo |
| F05-C08 | `./scripts/gate.sh` | Sai com 0 |
| F05-C09 | Com C1 novo: `entrar` com o código em minúsculas e espaços ao redor. Depois corpos `{}`, `{"code":"  "}`, `{"code":1}` e JSON quebrado; e C1 num rascunho de A | `Entrada liberada`; 422 `{"error":"invalid_request"}` nos quatro; `Ingresso inválido para este evento` |
| F05-C10 | Cinco rodadas, cada uma com evento e confirmado novos: `entrar` e `cancelar` ao mesmo tempo. Depois, `entrar` de novo | `Entrada liberada` com `checked_in_at` preenchido, ou `Evento cancelado` com ele nulo, nunca outra combinação; sempre `refunded` ao final; a repetição responde `Evento cancelado`; nenhum 500 |

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F05-01 | F05-C01, F05-C02, F05-C09 |
| AC-F05-02 | F05-C02 |
| AC-F05-03 | F05-C03 |
| XF-08 | F05-C04 |
| XF-09 | F05-C05 |
| XF-10 | F05-C06 |
| XF-11 | F05-C07, F05-C10 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md).
