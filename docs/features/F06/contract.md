# F06: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md), funções `comprar` (F03), `cancelar` (F04), `entrar` (F05) e F07 na main. `painel() { req $1 GET /api/organizer/events/$2/dashboard; }`
Compra de parceiro: `curl -s -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"x@example.com","cardNumber":"4000000000000001"}' $BASE/api/partner/events/$ID/purchases`

| Item | Procedimento | Esperado |
|---|---|---|
| F06-C01 | Evento novo de lotação 3: `painel a.txt $ID` | `confirmed` 0, `pending` 0, `checkedIn` 0, `availableSeats` 3, `revenueCents` 0, `refunded` 0 |
| F06-C02 | Lotação 2 e preço 10000: duas compras 0001; subir preço para 15000 e lotação para 3; terceira compra 0001; esperar confirmar | 3, 0, 0, 0, 35000, 0 |
| F06-C03 | `painel b.txt`, `painel p.txt` e sem sessão no evento de A | 404, 403, 401, sem nenhum número no corpo |
| F06-C04 | Evento com uma venda confirmada: `PATCH` de preço e de lotação (+2); `painel` antes e depois | `revenueCents` igual; `availableSeats` +2 |
| F06-C05 | Comprar com 0004: `painel` imediatamente e após 45 s | `pending` 1 e uma vaga a menos; depois `pending` 0, vaga devolvida, receita inalterada |
| F06-C06 | Evento com 2 confirmados (um utilizado) e 1 pendente: cancelar; `painel` | 0, 0, 0, 0, 0, 2 |
| F06-C07 | Evento com 2 confirmados: check-in de um; `painel` | `checkedIn` 1; `confirmed` 2; demais iguais |
| F06-C08 | Evento com uma venda da vitrine e duas do parceiro, todas 0001 | `confirmed` 3 e receita igual à soma das três |
| F06-C09 | `./scripts/gate.sh` | Sai com 0 |

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F06-01 | F06-C01, F06-C02, F06-C06 |
| AC-F06-02 | F06-C02 |
| XF-12 | F06-C03 |
| XF-13 | F06-C04 |
| XF-14 | F06-C05 |
| XF-15 | F06-C06 |
| XF-16 | F06-C07 |
| XF-28 | F06-C08 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md).
