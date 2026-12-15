# F07: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md), funções `comprar` (F03), `cancelar` (F04), `entrar` (F05). Só F07-C12 exige F05 integrada; a avaliação ocorre depois disso.

```bash
eventos() { curl -s -H "X-Api-Key: $KEY" "$BASE/api/partner/events"; }
vender() { curl -s -w '\n%{http_code}\n' -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' \
  -d "{\"buyerEmail\":\"t@example.com\",\"cardNumber\":\"400000000000$2\"}" "$BASE/api/partner/events/$1/purchases"; }
bilhete() { curl -s -w '\n%{http_code}\n' -H "X-Api-Key: $KEY" "$BASE/api/partner/tickets/$1"; }
```

| Item | Procedimento | Esperado |
|---|---|---|
| F07-C01 | `eventos` com um evento publicado | 200; cada item tem exatamente `id`, `name`, `startsAt` (ISO 8601 com offset), `priceCents`, `availableSeats` |
| F07-C02 | `vender $ID 0001`; repetir com `buyerEmail` `participante@catraca.local`; `req p.txt GET /api/me/tickets` | 202 com exatamente `ticketId`, `code`, `status` `pending`; no banco, `buyer_email` enviado, `channel` `partner`, participante nulo e `price_cents` do evento; nenhum dos dois em "Meus ingressos" |
| F07-C03 | `bilhete` com ingresso do parceiro, da vitrine e `tkt_inexistente` | 200 com exatamente `ticketId`, `code`, `eventId`, `status`, `checkedIn` nos dois primeiros; 404 `ticket_not_found` |
| F07-C04 | Com chave: `cardNumber` `123`; sem `buyerEmail`; e-mail `x`; cartão numérico em vez de string; JSON quebrado; corpo vazio. Repetir `cardNumber` `123` em evento inexistente e em esgotado | 422 `{"error":"invalid_request"}` em todos, sem ingresso novo |
| F07-C05 | Três rotas sem cabeçalho e com chave errada; compra sem chave com corpo quebrado em evento inexistente | 401 `{"error":"unauthorized"}` em todas |
| F07-C06 | `vender` em evento inexistente, em rascunho, em cancelado que estava esgotado, e em esgotado | 404 `event_not_available` nos três primeiros; 409 `sold_out` no último |
| F07-C07 | Rascunho: `eventos`; publicar: `eventos` | Ausente; presente com `priceCents` e `availableSeats` do evento |
| F07-C08 | Evento de lotação 2: `comprar` (vitrine) e `eventos`; `vender` e `eventos`; `comprar` outra vez | `availableSeats` 1; depois 0 e ainda listado; 409 `sold_out` na vitrine |
| F07-C09 | Comando do passo 15 do Fluxo do avaliador em dois eventos novos de lotação 5 | Cada rodada: exatamente 5 respostas 202 e 25 respostas 409; em até 10 s, 5 confirmados; nenhum ingresso excedente |
| F07-C10 | `vender` com 0001 e 0002 e `comprar` com 0001; `bilhete` a cada segundo | `pending`, depois `confirmed`, `declined` e `confirmed`, em até 5 s |
| F07-C11 | Evento com um confirmado e um pendente lento: cancelar; `eventos`, `vender`, `bilhete` dos dois, e de novo após 45 s | Ausente; 404 `event_not_available`; `refunded` e `cancelled`, inalterados |
| F07-C12 | `vender $ID 0001`; após confirmar, `entrar a.txt $ID $CODE`; `bilhete` | `checkedIn` falso; `Entrada liberada`; `checkedIn` verdadeiro e `status` `confirmed` |
| F07-C13 | `./scripts/gate.sh` | Sai com 0 |
| F07-C14 | Em `$BASE`, sem chave e depois com chave: (a) `GET tickets/` com 200 letras; (b) `GET tickets/%FF`; (c) compra em `events/` com 200 letras, com corpo válido e com `cardNumber` `123`; (d) compra em `events/%FF`; (e) compra com corpo de 1,1 MB | Sem chave: 401 `unauthorized` em todas. Com chave: (a) e (b) 404 `ticket_not_found`; (c) 404 `event_not_available` e 422; (d) e (e) 422 `invalid_request`. Sempre JSON |
| F07-C15 | Com chave, `buyerEmail` `"a\u0000@example.com"`, em evento à venda, inexistente e esgotado | 422 `{"error":"invalid_request"}` nos três, sem ingresso novo |

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F07-01 | F07-C01, F07-C07 |
| AC-F07-02 | F07-C02 |
| AC-F07-03 | F07-C04, F07-C05, F07-C06, F07-C14, F07-C15 |
| AC-F07-04 | F07-C03, F07-C14 |
| AC-F07-05 | F07-C05, F07-C14 |
| XF-17 | F07-C07 |
| XF-18 | F07-C08, F07-C09 |
| XF-19 | F07-C10 |
| XF-20 | F07-C11 |
| XF-27 | F07-C12 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md). Uma única rodada de C09 fora de 5/25 é FAIL.
