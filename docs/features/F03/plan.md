# F03: plano

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Código de ingresso e validação do cartão | `apps/api/src/tickets/code.ts`, `payments/card.ts` | Alfabeto e 16 dígitos | Unitário verde |
| 2 | Compra transacional | `apps/api/src/tickets/purchase-ticket.ts` | 30 simultâneas em 5 vagas vendem 5, em 10 rodadas | F03-C01 a C03, C07 |
| 3 | Rotas web e `getTicketView` | `apps/api/src/tickets/{routes,views}.ts` | Participante só vê os seus | F03-C10, C11 |
| 4 | Gateway simulado | `apps/api/src/payments/fake-gateway.ts` | Sorteio sempre dentro da faixa de `GATEWAY_SCENARIOS` | Unitário com aleatoriedade injetada |
| 5 | Consumidor da Outbox com lease e retry | `apps/api/src/infrastructure/outbox/` | Lease expirado é recuperado; falha volta com espera | F03-C08, C09 |
| 6 | Process manager da Saga | `apps/api/src/infrastructure/saga/` | Desfecho duplicado não altera nada | F03-C04, C05, C09 |
| 7 | Laços do worker, concorrência e encerramento limpo | `apps/worker/src/main.ts` | Pagamento rápido não espera lento | F03-C04 |
| 8 | Teste de ambiente do worker passa a esperar consumidores | `tests/integration/environment.test.ts` | Health lista os consumidores | Gate verde |
| 9 | Gate e handoff | `tests/{integration,concurrency}/` | `./scripts/gate.sh` sai com 0 | Commit entregue ao avaliador |
