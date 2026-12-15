# F05: plano

Wave 5, em paralelo com F07. Não alterar `packages/contracts`, `tickets/` nem migrações nesta branch.

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Função pura de decisão | `apps/api/src/checkin/decide.ts` | Precedência com condições simultâneas | Unitário verde |
| 2 | `checkInTicket` transacional | `apps/api/src/checkin/check-in-ticket.ts` | Uma só entrada em 20 tentativas simultâneas | F05-C03 |
| 3 | Rota | `apps/api/src/checkin/routes.ts`, registro em `app.ts` | 401, 403, 404 e 422 | F05-C01, C04 |
| 4 | Gate e handoff | `tests/integration/checkin.test.ts` | `./scripts/gate.sh` sai com 0 | PR aberto e commit entregue ao avaliador |
