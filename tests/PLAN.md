# Plano de testes

| Pasta | Situação | Conteúdo |
|---|---|---|
| `apps/api/tests` | Fundação, F01 e F02 | Unitários, sem banco |
| `tests/foundation` | Implementado | Documentos, rastreabilidade, grafo e segredos |
| `tests/integration` | Fundação, F01, F02 e F01 × F02 | Migrações, esquema, seed, serviços reais e rotas HTTP |
| `tests/concurrency` | Protocolo de lock e edição de lotação (F02) | Não certifica R07 no produto |
| `tests/evaluator-flow` | Vazio | F08 automatiza os passos 1 a 16 |

Testes futuros, criados junto com o comportamento e nunca antes dele. Dados em `tests/fixtures/scenarios.ts`.

| Assunto | Feature | Arquivo previsto | Itens de contrato |
|---|---|---|---|
| Compra concorrente | F03 | `tests/concurrency/purchase.test.ts` | F03-C03 |
| Outbox | F03 | `tests/integration/outbox.test.ts` | F03-C07, F03-C08, F03-C09 |
| Saga | F03 | `tests/integration/saga.test.ts` | F03-C04, F03-C05, F03-C09 |
| Cancelamento | F04 | `tests/{integration,concurrency}/cancellation.test.ts` | F04-C01 a F04-C08 |
| Check-in | F05 | `tests/integration/checkin.test.ts` | F05-C01 a F05-C07 |
| Painel | F06 | `tests/{integration,concurrency}/dashboard.test.ts` | F06-C01 a F06-C08 |
| API de parceiros | F07 | `tests/integration/partner.test.ts`, `tests/concurrency/partner-burst.test.ts` | F07-C01 a F07-C12 |
| Fluxo do avaliador | F08 | `tests/evaluator-flow/` | F08-C12 |
