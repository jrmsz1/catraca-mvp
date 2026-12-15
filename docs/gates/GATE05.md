# GATE05: Wave paralela F05 (Check-in) + F07 (Partner API) (proposta)

**Situação.** Proposta. Exige autorização do operador para publicar no GitHub.
**Entrada.** `PASS_GATE04`, com a main certificada em `project-state.json`.
**Autoridade.** `docs/brief.md`, contratos de [F05](../features/F05/contract.md) e [F07](../features/F07/contract.md), e [ADR-008](../architecture/ADR-008-agent-parallelism.md).

## O que o enunciado exige como prova

O primeiro commit de cada PR da wave é anterior ao último commit do outro, na lista de commits dos PRs no GitHub. Os PRs ficam mergeados, visíveis e listados no README. Integração local não serve como prova.

## Parte A: preparação na main, sem GitHub

| Passo | Motivo |
|---|---|
| Nome do projeto Compose do gate configurável (hoje fixo em `catraca-gate`) | Dois worktrees precisam rodar o gate ao mesmo tempo |
| Decidir sobre `getTicketViewByCode`, hoje usada só em teste: F05 a usa ou ela sai | `apps/api/src/tickets` fica congelado durante a wave |
| Congelar `packages/contracts`, `apps/api/src/tickets` e migrações no commit de partida | Nenhuma das branches pode alterá-los |

## Parte B: ações do operador, ou do agente com autorização específica

| Ação | Observação |
|---|---|
| Criar repositório **público** `catraca-mvp` no GitHub, vazio | Sem README nem licença automáticos, para não divergir da main |
| Autenticar no WSL: instalar `gh` e executar `gh auth login`, ou configurar chave SSH | Nenhuma das duas existe hoje. O login é interativo e fica com o operador |
| Autorizar `git remote add origin` e o push da `main` | O histórico vai inteiro, com o nome e o e-mail de autor dos commits: conferir antes se esse e-mail pode ser público |
| Autorizar push das duas branches, abertura dos PRs e merge por PR | Merge commit, sem squash, para manter os SHAs citados nos relatórios |

## Parte C: execução

1. Criar os dois worktrees a partir do mesmo commit da main, com `COMPOSE_PROJECT_NAME`, `CATRACA_PORT` e gate próprios.
2. Iniciar dois agentes implementadores juntos, cada um com a spec, o plano e o contrato da sua feature.
3. Cada um faz commits pequenos quando o trabalho acontece e abre o próprio PR. Datas nunca são editadas.
4. F05 é avaliada por um agente novo e integrada primeiro.
5. F07 incorpora a main, é avaliada por outro agente novo, com F07-C12, e integrada.
6. Gate na main após cada merge. XF-27 é o encontro das duas.
7. README recebe os links dos PRs; `project-state.json`, os relatórios e os números dos PRs.

## Decisão

- **PASS**: os dois relatórios aprovados, PRs mergeados com sobreposição real de commits e main certificada em clone limpo.
- **BLOCK**: sem autorização ou acesso ao GitHub, ou contrato congelado que precise mudar.
- **FAIL**: sobreposição fabricada, PR fictício ou API de parceiros fora do contrato fixo.
