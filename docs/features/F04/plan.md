# F04: plano

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | `cancelEvent` transacional | `apps/api/src/cancellation/cancel-event.ts` | Cada status de ingresso termina no estado previsto | Integração verde |
| 2 | Rota do organizador | `apps/api/src/cancellation/routes.ts` | 401, 403, 404, 409 e repetição | F04-C01, C02, C06 |
| 3 | Desfecho tardio na Saga | `apps/api/src/infrastructure/saga/` | Aprovação tardia gera `compensated` uma vez | F04-C04 |
| 4 | Corrida de compra e cancelamento | `tests/concurrency/cancellation.test.ts` | Nenhum ingresso ativo após o cancelamento | F04-C05 |
| 5 | Gate e handoff | — | `./scripts/gate.sh` sai com 0 | Commit entregue ao avaliador |
