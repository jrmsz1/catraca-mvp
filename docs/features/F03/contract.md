# F03: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md). Função de compra:
`comprar() { req p.txt POST /api/events/$1/purchases "{\"cardNumber\":\"400000000000$2\"}"; }`
Status de um ingresso: `sql "select status from tickets where id='$T'"`.

| Item | Procedimento | Esperado |
|---|---|---|
| F03-C01 | `ID=$(evento a.txt C01 5 10000)`; `time comprar $ID 0003` | 202, `status` `pending`, `code` de 8 caracteres; menos de 1 s |
| F03-C02 | Evento de lotação 1: comprar com 0003 e, em seguida, com 0001 | Primeira 202; segunda 409 `sold_out`; um só ingresso no banco |
| F03-C03 | Três rodadas, cada uma em evento novo de lotação 5: `seq 30 \| xargs -P 30 -I{} curl -s -o /dev/null -w '%{http_code}\n' -b p.txt -H 'Content-Type: application/json' -d '{"cardNumber":"4000000000000001"}' $BASE/api/events/$ID/purchases \| sort \| uniq -c` | Cada rodada: exatamente 5 respostas 202 e 25 respostas 409; 5 linhas no banco |
| F03-C04 | Evento de lotação 50: 20 compras com 0003 e, logo depois, uma com 0001; consultar por 5 s | A de final 0001 fica `confirmed` em até 5 s; as lentas seguem `pending` |
| F03-C05 | Uma compra com cada final 0001, 0002, 0003, 0004 e 9999; medir até o desfecho. Em evento de lotação 1, comprar com 0002, esperar e comprar com 0001 | Aprovado, recusado, aprovado, recusado, recusado; rápidas entre 2 e 5 s, lentas entre 30 e 40 s; após a recusa, a nova compra responde 202 |
| F03-C06 | `cardNumber` com 15 dígitos, 17 dígitos, letras e ausente. Após compras válidas: `docker compose exec -T db pg_dump -U catraca --data-only catraca \| grep -c 400000000000` | 422 `invalid_request` em todos, sem ingresso novo; busca no dump devolve 0 |
| F03-C07 | `sql "select count(*) from tickets t left join purchase_sagas s on s.ticket_id=t.id left join outbox_events o on o.aggregate_id=s.id where o.id is null"`; teste automatizado que força erro ao inserir na Outbox | 0; a transação inteira é desfeita |
| F03-C08 | `docker compose stop worker`; comprar com 0001; esperar 10 s; `docker compose start worker`. Depois: comprar com 0003, `docker compose kill worker` aos 10 s e `start` | Com worker parado: `pending` e mensagem na Outbox. Após voltar: `confirmed` em até 10 s. Segundo caso: `confirmed` em até 50 s da compra |
| F03-C09 | Com a compra já confirmada: `sql "update outbox_events set status='pending',processed_at=null where aggregate_id='$SAGA'"`; esperar 10 s. Com worker parado: marcar mensagem nova como `processing`, `locked_by='morto'`, `locked_until=now()-interval '1 minute'` e iniciar o worker | Continua uma só linha em `payment_attempts`, mesmo status e mesma `version` da Saga. A mensagem do lease expirado é processada e o ingresso confirma |
| F03-C10 | `req p.txt GET /api/me/tickets`; `sql "select count(*)-count(distinct code) from tickets"` | Evento, status e código de cada compra; 0 |
| F03-C11 | Comprar como `anon`, `a.txt` e `p.txt`; conferir `participant_id` e `buyer_email` | 401; 403; 202 com os dados do participante da sessão |
| F03-C12 | Comprar em rascunho; publicar e comprar; mudar o preço para 15000 e comprar de novo | 404 `event_not_available`; 202 com `price_cents` 10000; 202 com 15000; o primeiro ingresso segue com 10000 |
| F03-C13 | Evento de lotação 2 com duas compras aprovadas: `PATCH` para lotação 1, depois 3; comprar | 409 `capacity_below_occupied`; 200; 202 |
| F03-C14 | `./scripts/gate.sh` | Sai com 0 |

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F03-01 | F03-C01 |
| AC-F03-02 | F03-C02 |
| AC-F03-03 | F03-C03 |
| AC-F03-04 | F03-C04 |
| AC-F03-05 | F03-C05 |
| AC-F03-06 | F03-C06 |
| AC-F03-07 | F03-C07 |
| AC-F03-08 | F03-C08 |
| AC-F03-09 | F03-C09 |
| AC-F03-10 | F03-C10 |
| XF-02 | F03-C11 |
| XF-03 | F03-C12 |
| XF-04 | F03-C13 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md). Uma única rodada de C03 fora de 5/25 é FAIL, sem repetição para "confirmar".
