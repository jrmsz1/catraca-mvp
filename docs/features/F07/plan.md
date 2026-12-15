# F07: plano

Wave 5, em paralelo com F05. Não alterar `packages/contracts`, `tickets/` nem migrações nesta branch. Integrar depois de F05: atualizar a branch com a main antes da avaliação, porque F07-C12 usa o check-in.

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Autenticação por chave em `onRequest` | `apps/api/src/partner/auth.ts` | 401 nas três rotas, inclusive com corpo quebrado | F07-C05 |
| 2 | Validação e conversão de erros para 422 | `apps/api/src/partner/validation.ts` | Matriz de corpos inválidos | F07-C04 |
| 3 | Rotas | `apps/api/src/partner/routes.ts`, registro em `app.ts` | Campos exatos | F07-C01 a C03 |
| 4 | Rajada de 30 compras | `tests/concurrency/partner-burst.test.ts` | 5 e 25, em 10 rodadas | F07-C09 |
| 5 | Integração com F05 e gate | `tests/integration/partner.test.ts` | `./scripts/gate.sh` sai com 0 | PR aberto e commit entregue ao avaliador |
