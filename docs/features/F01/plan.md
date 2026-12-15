# F01: plano

| Etapa | Objetivo e implementação | Arquivos | Teste esperado | Evidência e pronto |
|---|---|---|---|---|
| 1 | Tratamento uniforme de erro `{"error"}` e validação de corpo | `apps/api/src/http/errors.ts`, `app.ts` | JSON malformado responde 422 | `npm run test:unit` verde |
| 2 | Repositório de usuários e sessões | `apps/api/src/identity/{users,sessions}.ts` | Token salvo só como hash; sessão expirada não vale | Integração verde |
| 3 | Rotas de cadastro, entrada, saída e sessão atual | `apps/api/src/identity/routes.ts` | Corpo com `role` cria participante | F01-C01 a C05 passam |
| 4 | Guardas `requireParticipant` e `requireOrganizer` | `apps/api/src/identity/guards.ts` | 401 sem sessão; 403 com perfil errado | Unitário com rota de teste |
| 5 | Gate e handoff | `tests/integration/identity.test.ts` | `./scripts/gate.sh` sai com 0 | Commit entregue ao avaliador |
