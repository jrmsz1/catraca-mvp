# F05: plano

Wave 5, em paralelo com F07. Arquivos permitidos: os desta tabela. O resto está congelado ou pertence a F07 ([GATE05](../../gates/GATE05.md)).

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Função pura de decisão, sobre `CHECKIN_OUTCOMES` | `apps/api/src/checkin/decide.ts`, `apps/api/tests/checkin-decision.test.ts` | Todas as combinações de condições simultâneas | Unitário verde |
| 2 | `checkInTicket` transacional, com `lockOwnedEvent` e `getTicketViewByCode` | `apps/api/src/checkin/check-in-ticket.ts`, `tests/concurrency/checkin.test.ts` | Uma só entrada em 20 tentativas; corrida com cancelamento nas duas ordens | F05-C03, C10 |
| 3 | `checkinRoutes`; em `app.ts`, importada e chamada logo após `cancellationRoutes` | `apps/api/src/checkin/routes.ts`, `apps/api/src/app.ts`, `tests/integration/checkin.test.ts` | 401, 403, 404, 422 e as cinco mensagens | F05-C01, C04, C09 |
| 4 | Gate e handoff | — | `./scripts/gate.sh` sai com 0 | PR pronto e commit entregue ao avaliador |

Sem migração: `checked_in_at` e o trigger `guard_ticket_update` já existem. Sem dependência nova.
