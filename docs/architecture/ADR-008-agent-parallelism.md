# ADR-008: Paralelismo entre agentes

**Status.** Aceita e executada na Wave 5. A prova são os commits dos PRs [#1](https://github.com/jrmsz1/catraca-mvp/pull/1) e [#2](https://github.com/jrmsz1/catraca-mvp/pull/2) ([GATE05, seção 10](../gates/GATE05.md#10-execução)).

**Contexto.** O enunciado exige uma wave com duas ou mais features implementadas ao mesmo tempo e integradas por PR.

**Problema.** Paralelizar sem que as features se contradigam no encontro.

**Alternativas.** F02 com F01 (F02 precisa das guardas). F05, F06 e F07 juntas (F06 conta o check-in de F05). F05 com F07: escolhida, porque nenhuma consome a outra.

**Decisão.** Wave 5:
1. Com F04 aprovada na main, criar os dois worktrees a partir do **mesmo commit**:
   `git worktree add .worktrees/F05 -b feature/F05-checkin` e `git worktree add .worktrees/F07 -b feature/F07-partner-api`.
2. Um agente implementador por worktree, iniciados juntos, sem contexto compartilhado. Cada um tem `.env` com `COMPOSE_PROJECT_NAME` e `CATRACA_PORT` próprios; o gate deriva o projeto `<nome>-gate` e usa porta livre.
3. Congelamento: nenhuma das branches altera arquivo fora da própria lista ([GATE05](../gates/GATE05.md)). O gate confere os hashes. Necessidade de mudança interrompe a wave.
4. Commits pequenos, feitos quando o trabalho acontece. Datas nunca são editadas.
5. Um PR por branch. F05 é avaliada e integrada primeiro. F07 incorpora a main, é avaliada com F07-C12 e integrada.
6. Gate na main após cada merge.

Conferência de R4 do enunciado: o primeiro commit de cada PR é anterior ao último commit do outro.

**Justificativa.** O único arquivo em comum previsto é `apps/api/src/app.ts`, no registro das rotas. Com os pontos de inserção definidos em GATE05, o Git junta as duas sem conflito.

**Consequências.** Criar repositório público, enviar branches e abrir PRs exige autorização do operador antes da wave.

**Riscos.** Um worktree sem `.env` usaria o ambiente do clone principal; os scripts recusam. Dois checkouts com o mesmo nome de projeto ainda se atropelariam, por isso a tabela de nomes em GATE05.

**Evidência esperada.** Links dos PRs no README e cronologia dos commits no GitHub.
