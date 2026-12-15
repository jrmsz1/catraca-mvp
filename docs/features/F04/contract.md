# F04: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md) e a função `comprar` do contrato de F03. `cancelar() { req $1 POST /api/organizer/events/$2/cancel; }`
`situacao() { sql "select status,count(*) from tickets where event_id='$1' group by 1 order by 1"; }`

| Item | Procedimento | Esperado |
|---|---|---|
| F04-C01 | Evento de lotação 5: comprar com 0001, 0002 e 0003; após o 0001 confirmar e o 0002 ser recusado, `cancelar a.txt $ID`; `situacao $ID` | 200; em até 10 s: 1 `refunded`, 1 `declined`, 1 `cancelled` |
| F04-C02 | Cancelar um rascunho; cancelar de novo o evento de C01 e comparar `situacao` e `cancelled_at` | 409 `event_not_published`, continua `draft`; 200 sem alteração alguma |
| F04-C03 | No evento de C01: `PATCH` do nome, `publish` e `comprar` | 409 `event_cancelled`; 409 `event_cancelled`; 404 `event_not_available` |
| F04-C04 | Evento novo: comprar com 0003 e com 0004, cancelar em até 20 s e esperar 45 s da compra; `sql "select s.state,s.completed_at is not null from purchase_sagas s join tickets t on t.id=s.ticket_id where t.event_id='$ID'"` | Ambos continuam `cancelled`; Sagas `compensated` (0003) e `cancelled` (0004), concluídas |
| F04-C05 | Cinco rodadas: evento de lotação 30; 30 compras simultâneas com 0001 e, no meio da rajada, `cancelar`; `situacao` após 10 s | Nenhum `pending` nem `confirmed`; toda resposta é 202 ou 404 |
| F04-C06 | `cancelar b.txt`, `cancelar p.txt` e sem sessão, em evento publicado de A com um confirmado | 404, 403, 401; evento publicado e ingresso confirmado |
| F04-C07 | `anon GET /api/events` antes e depois de cancelar; `GET /api/events/$ID` | Presente; ausente; 404 |
| F04-C08 | Evento novo com um confirmado (0001) e um pendente lento (0003); cancelar; observar por 45 s | Imediatamente `refunded` e `cancelled`, e assim permanecem após a resposta do gateway |
| F04-C09 | `./scripts/gate.sh` | Sai com 0 |

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F04-01 | F04-C01 |
| AC-F04-02 | F04-C02 |
| AC-F04-03 | F04-C03 |
| AC-F04-04 | F04-C04 |
| AC-F04-05 | F04-C05 |
| XF-05 | F04-C06 |
| XF-06 | F04-C03, F04-C07 |
| XF-07 | F04-C08 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md).
