# F02: plano

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Validação de criação e edição | `apps/api/src/events/validation.ts` | Data passada, lotação 0 e preço 0 recusados | Unitário verde |
| 2 | Repositório e `getOwnedEvent` | `apps/api/src/events/repository.ts` | Evento alheio responde 404 | Integração verde |
| 3 | Rotas de organizador | `apps/api/src/events/organizer-routes.ts` | 401, 403 e 404 corretos | F02-C01, C02, C06 |
| 4 | Edição sob lock, com R03 | `apps/api/src/events/manage-event.ts` | Lotação abaixo das ocupadas dá 409 | F02-C04, C05 |
| 5 | Vitrine e `listOnSaleEvents` | `apps/api/src/events/public-routes.ts` | Rascunho ausente | F02-C03 |
| 6 | Gate e handoff | `tests/integration/events.test.ts` | `./scripts/gate.sh` sai com 0 | Commit entregue ao avaliador |
