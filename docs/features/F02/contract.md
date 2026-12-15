# F02: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md), com sessões `a.txt`, `b.txt` e `p.txt`. `V` é um corpo válido: `V='{"name":"Show","venue":"Bar","startsAt":"2030-01-15T21:00:00-03:00","capacity":5,"priceCents":10000}'`.

| Item | Procedimento | Esperado |
|---|---|---|
| F02-C01 | `req a.txt POST /api/organizer/events "$V"` | 201, `status` `draft`, `availableSeats` 5; `sql` confirma uma linha `draft` |
| F02-C02 | Criar variando um campo por vez: nome vazio, local vazio, lotação 0 e 1.5, preço 0, data de ontem. Repetir as mesmas variações em `PATCH` de um evento válido | Todas 422 `invalid_request`; nada criado nem alterado |
| F02-C03 | Com o rascunho de C01: `anon GET /api/events` e `anon GET /api/events/$ID`; publicar; repetir | Antes: ausente e 404. Depois: presente com preço 10000 e `availableSeats` 5 |
| F02-C04 | Inserir 3 ingressos pendentes no evento com o SQL abaixo; `PATCH` com `capacity` 2, depois 3, depois 6 | 409 `capacity_below_occupied`; 200; 200 com `availableSeats` 3 |
| F02-C05 | `PATCH` com `priceCents` 15000; `sql "select distinct price_cents from tickets where event_id='$ID'"` | 200; ingressos continuam com 10000 |
| F02-C06 | `GET`, `PATCH` e `publish` do evento de A com `b.txt`, `p.txt` e `anon`; `req b.txt GET /api/organizer/events` | 404, 403 e 401, respectivamente; lista de B sem o evento; evento inalterado |
| F02-C07 | `./scripts/gate.sh` | Sai com 0 |

SQL de C04 (satisfaz a exigência de Saga e Outbox verificada no commit):

```bash
for n in 2 3 4; do sql "begin;
insert into tickets(id,event_id,code,channel,buyer_email,price_cents) values('tkt_f02_$n','$ID','AAAAAAA$n','partner','x@example.com',10000);
insert into purchase_sagas(id,ticket_id) values('sag_f02_$n','tkt_f02_$n');
insert into outbox_events(id,aggregate_type,aggregate_id,event_type,payload) values('obx_f02_$n','purchase_saga','sag_f02_$n','PaymentRequested','{}');
commit;"; done
```

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F02-01 | F02-C01 |
| AC-F02-02 | F02-C02 |
| AC-F02-03 | F02-C03 |
| AC-F02-04 | F02-C04 |
| AC-F02-05 | F02-C05 |
| XF-01 | F02-C06 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md).
