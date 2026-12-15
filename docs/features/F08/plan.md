# F08: plano

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Roteador, cliente HTTP e sessão | `apps/web/src/{router,api,session}.ts` | 401, 403 e 404 tratados | Unitário verde |
| 2 | Conversão de reais e de data | `apps/web/src/format.ts` | `150,00` vira 15000; ida e volta de data | Unitário verde |
| 3 | Vitrine, detalhe e compra | `apps/web/src/pages/` | Esgotado antes e depois da tentativa | F08-C01, C07 |
| 4 | Cadastro, entrada e "Meus ingressos" | `apps/web/src/pages/` | Rótulos dos cinco status | F08-C02, C05 |
| 5 | Área de organizador e página de gestão | `apps/web/src/pages/organizer/` | Página antiga continua utilizável | F08-C03, C08 a C10 |
| 6 | Automação do Fluxo do avaliador | `tests/evaluator-flow/` e `scripts/gate.sh` | Passos 1 a 16 automáticos | F08-C12 |
| 7 | README final e handoff | `README.md` | `./scripts/gate.sh` sai com 0 | Commit entregue ao avaliador |
