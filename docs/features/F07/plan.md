# F07: plano

Wave 5, em paralelo com F05. Arquivos permitidos: os desta tabela. O resto está congelado ou pertence a F05 ([GATE05](../../gates/GATE05.md)). Integra depois de F05: a branch incorpora a main antes da avaliação, porque F07-C12 usa o check-in.

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Chave conferida em `onRequest`, no plugin `/api/partner`; em `app.ts`, registro logo após `publicEventRoutes` | `apps/api/src/partner/auth.ts`, `apps/api/src/partner/routes.ts`, `apps/api/src/app.ts` | 401 nas três rotas, inclusive com corpo quebrado | F07-C05 |
| 2 | Validação do corpo antes de qualquer consulta | `apps/api/src/partner/validation.ts`, `apps/api/tests/partner-validation.test.ts` | Matriz de corpos inválidos, com caractere de controle | F07-C04, C15 |
| 3 | Rotas e tradução de campos | `apps/api/src/partner/routes.ts`, `tests/integration/partner.test.ts` | Comparação exata de campos | F07-C01 a C03, C06 a C08 |
| 4 | Precedência fora do handler: opções do Fastify (`maxParamLength`, `frameworkErrors`) e `location /api/partner/` | `apps/api/src/app.ts`, `apps/web/nginx.conf` | Id longo, URL que não decodifica e corpo acima de 1 MB, com e sem chave, pelo endereço público | F07-C14 |
| 5 | Rajada de 30 compras pela rota HTTP | `tests/concurrency/partner-burst.test.ts` | 5 e 25, em 10 rodadas | F07-C09 |
| 6 | Incorporar a main com F05 e provar o encontro | `tests/integration/partner-checkin.test.ts` | Ingresso do parceiro entra uma vez | F07-C12; PR pronto e commit entregue ao avaliador |

Sem migração: `partner_api_keys` e a seed da chave já existem. Sem dependência nova.
