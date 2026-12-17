# Plano de testes

| Pasta | Situação | Conteúdo |
|---|---|---|
| `apps/*/tests` | Fundação, F01 a F03, F05, F07 e F08 | Unitários, sem banco |
| `tests/foundation` | Implementado | Documentos, rastreabilidade, grafo e segredos |
| `tests/integration` | Fundação e F01 a F07 | Migrações, esquema, seed, serviços reais, rotas HTTP, API de parceiros e página pelo nginx, e check-in de ingresso do parceiro |
| `tests/concurrency` | Protocolo de lock, edição de lotação (F02), compra (F03), cancelamento (F04), check-in (F05), painel (F06) e rajada do parceiro (F07) | R07 pelas rotas do participante e do parceiro; entrada única por ingresso |
| `tests/e2e` | F03, F04 e F06 | Latências do gateway e cenários E1 e E3 com o painel, no modo padrão |
| `tests/recovery` | F03, F04 e F06 | Worker parado e morto, inclusive com cancelamento no intervalo; as fases são conduzidas por `scripts/gate.sh` |
| `tests/browser` | F08 | Telas em Chromium, por perfil: vitrine, compra, ingressos, gestão, acesso e páginas abertas antes de mudanças |
| `tests/evaluator-flow` | F08 | Passos 1 a 16 do Fluxo do avaliador, na ordem e nos tempos do enunciado |

Os testes de navegador rodam por `scripts/browser.sh`, dentro do gate. Os passos 17 e 18 ficam em `scripts/evaluator-flow.sh`, que derruba e sobe o ambiente. Dados em `tests/fixtures/scenarios.ts`. Teste novo nasce junto com o comportamento, nunca antes dele.
