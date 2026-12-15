# F06: plano

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Consulta agregada `getDashboard` | `apps/api/src/dashboard/get-dashboard.ts` | Zeros em evento vazio; receita com dois preços | F06-C01, C02 |
| 2 | Rota | `apps/api/src/dashboard/routes.ts` | 401, 403 e 404 | F06-C03 |
| 3 | Coerência durante vendas simultâneas | `tests/concurrency/dashboard.test.ts` | `confirmed + pending + availableSeats` igual à lotação em toda leitura | Concorrência verde |
| 4 | Gate e handoff | `tests/integration/dashboard.test.ts` | `./scripts/gate.sh` sai com 0 | Commit entregue ao avaliador |
