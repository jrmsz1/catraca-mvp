# Plano de testes

| Pasta | Situação | Conteúdo |
|---|---|---|
| `apps/api/tests` | Fundação, F01 a F03, F05 e F07 | Unitários, sem banco |
| `tests/foundation` | Implementado | Documentos, rastreabilidade, grafo e segredos |
| `tests/integration` | Fundação, F01 a F05 e F07 | Migrações, esquema, seed, serviços reais, rotas HTTP, API de parceiros pelo nginx e check-in de ingresso do parceiro |
| `tests/concurrency` | Protocolo de lock, edição de lotação (F02), compra (F03), cancelamento (F04), check-in (F05) e rajada do parceiro (F07) | R07 pelas rotas do participante e do parceiro; entrada única por ingresso |
| `tests/e2e` | F03 e F04 | Latências do gateway e cenário E3, no modo padrão |
| `tests/recovery` | F03 e F04 | Worker parado e morto, inclusive com cancelamento no intervalo; as fases são conduzidas por `scripts/gate.sh` |
| `tests/evaluator-flow` | Vazio | F08 automatiza os passos 1 a 16 |

Testes futuros, criados junto com o comportamento e nunca antes dele. Dados em `tests/fixtures/scenarios.ts`.

| Assunto | Feature | Arquivo previsto | Itens de contrato |
|---|---|---|---|
| Painel | F06 | `tests/{integration,concurrency}/dashboard.test.ts` | F06-C01 a F06-C08 |
| Fluxo do avaliador | F08 | `tests/evaluator-flow/` | F08-C12 |
