# Plano de testes

| Pasta | Situação | Conteúdo |
|---|---|---|
| `apps/api/tests` | Fundação, F01, F02 e F03 | Unitários, sem banco |
| `tests/foundation` | Implementado | Documentos, rastreabilidade, grafo e segredos |
| `tests/integration` | Fundação, F01, F02, F03 e F01 × F02 | Migrações, esquema, seed, serviços reais e rotas HTTP |
| `tests/concurrency` | Protocolo de lock, edição de lotação (F02) e compra (F03) | R07 pela rota do participante; a rota do parceiro é de F07 |
| `tests/e2e` | F03 | Latências do gateway no modo padrão |
| `tests/recovery` | F03 | Worker parado e morto; as fases são conduzidas por `scripts/gate.sh` |
| `tests/evaluator-flow` | Vazio | F08 automatiza os passos 1 a 16 |

Testes futuros, criados junto com o comportamento e nunca antes dele. Dados em `tests/fixtures/scenarios.ts`.

| Assunto | Feature | Arquivo previsto | Itens de contrato |
|---|---|---|---|
| Cancelamento | F04 | `tests/{integration,concurrency}/cancellation.test.ts` | F04-C01 a F04-C08 |
| Check-in | F05 | `tests/integration/checkin.test.ts` | F05-C01 a F05-C07 |
| Painel | F06 | `tests/{integration,concurrency}/dashboard.test.ts` | F06-C01 a F06-C08 |
| API de parceiros | F07 | `tests/integration/partner.test.ts`, `tests/concurrency/partner-burst.test.ts` | F07-C01 a F07-C12 |
| Fluxo do avaliador | F08 | `tests/evaluator-flow/` | F08-C12 |
