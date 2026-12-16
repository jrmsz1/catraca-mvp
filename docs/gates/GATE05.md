# GATE05: Wave paralela F05 (Check-in) + F07 (Partner API)

**Situação.** Wave executada e integrada na main por PR, com autorização do operador. As seções 1 a 9 são o plano; a seção 10 registra o que aconteceu.
**Entrada.** O commit de fechamento da preparação na main, com árvore limpa.
**Autoridade.** `docs/brief.md`, contratos de [F05](../features/F05/contract.md) e [F07](../features/F07/contract.md), e [ADR-008](../architecture/ADR-008-agent-parallelism.md).

## 1. O que o enunciado exige como prova

O primeiro commit de cada PR é anterior ao último commit do outro, na lista de commits dos PRs no GitHub. Os PRs ficam mergeados, visíveis e listados no README. Worktrees separados ou merges locais não provam paralelismo.

## 2. Quem decide o quê

| Assunto | Dona | F05 | F07 |
|---|---|---|---|
| Leitura de ingresso | F03, `apps/api/src/tickets/views.ts` | `getTicketViewByCode` | `getTicketView` |
| Compra, lotação, Saga e Outbox | F03, `purchaseTicket` | não usa | delega |
| Evento do organizador, com lock | F02, `lockOwnedEvent` | usa | não usa |
| Evento à venda | F02, `listOnSaleEvents` | não usa | usa |
| Resultado do check-in e escrita de `checked_in_at` | **F05** | decide | só mostra `checkedIn` |
| Contrato HTTP de parceiros | **F07** | não toca | adapta |

Não há dependência entre F05 e F07. O encontro das duas é XF-27, conferido por F07-C12 depois que F05 está na main.

## 3. Arquivos

| Arquivo | F05 | F07 | Integrador, na main |
|---|---|---|---|
| `apps/api/src/checkin/**`, `apps/api/tests/checkin-*.test.ts`, `tests/{integration,concurrency}/checkin.test.ts` | escreve | — | — |
| `apps/api/src/partner/**`, `apps/api/tests/partner-*.test.ts`, `tests/integration/partner*.test.ts`, `tests/concurrency/partner-burst.test.ts` | — | escreve | — |
| `apps/web/nginx.conf` | — | `location /api/partner/` | — |
| `apps/api/src/app.ts` | importa `checkinRoutes` e chama logo **após `cancellationRoutes`** | importa e registra `partnerRoutes` logo **após `publicEventRoutes`**; opções do construtor `Fastify` | — |
| `docs/features/F05/evaluations/` e `docs/features/F07/evaluations/` | só o avaliador de F05 | só o avaliador de F07 | — |
| `README.md`, `project-state.json`, `tests/PLAN.md`, ADRs, este documento | — | — | escreve |
| Todo o resto | congelado | congelado | congelado |

`app.ts` é o único arquivo das duas. Com os pontos de inserção acima, o Git junta as alterações sem conflito. Se houver conflito, quem integra por último resolve mantendo os dois registros.

## 4. Congelamento

[`wave-5.sha256`](wave-5.sha256) lista o SHA-256 de contratos, specs, planos, código, migrações, testes existentes, scripts e dependências. O gate falha se algum mudar, até `parallelWave.status` ser `integrated`. Conferência manual: `sha256sum --check --quiet docs/gates/wave-5.sha256`.

Se uma feature precisar alterar item congelado: parar as duas, descrever o impacto nas duas, obter decisão do operador, corrigir na main com novo manifesto e só então continuar. Nenhum agente regenera o manifesto na própria branch. Antes de cada merge, o integrador confere `git diff --name-only <commit de partida>...<branch>` contra a tabela da seção 3.

## 5. Ambientes

Cada checkout tem um `.env`, ignorado pelo Git. O Compose separa containers, rede, volume e imagens pelo nome do projeto. O gate usa `<projeto>-gate`, com banco próprio e porta livre escolhida pelo Docker.

| Checkout | `COMPOSE_PROJECT_NAME` | `CATRACA_PORT` |
|---|---|---|
| Clone principal | padrão `catraca` | 8080 |
| `.worktrees/F05` | `catraca-f05` | 3105 |
| `.worktrees/F07` | `catraca-f07` | 3107 |
| Clone do avaliador de F05 | `catraca-eval-f05` | 4105 |
| Clone do avaliador de F07 | `catraca-eval-f07` | 4107 |

```bash
git worktree add .worktrees/F05 -b feature/F05-checkin
printf 'COMPOSE_PROJECT_NAME=catraca-f05\nCATRACA_PORT=3105\n' > .worktrees/F05/.env
git worktree add .worktrees/F07 -b feature/F07-partner-api
printf 'COMPOSE_PROJECT_NAME=catraca-f07\nCATRACA_PORT=3107\n' > .worktrees/F07/.env
```

Um worktree sem `.env` é recusado pelos scripts, para não derrubar o ambiente principal. Só a API pública ocupa porta no host: a API interna e o banco ficam na rede do projeto. Log do gate: `./scripts/gate.sh > gate.log 2>&1`, sem `tee`, que esconderia o código de saída.

## 6. Agentes

Quatro contextos vazios, nenhum com a conversa de outro. O orquestrador não implementa nem avalia.

| Agente | Recebe | Entrega |
|---|---|---|
| Implementador F05 | `AGENTS.md`, este documento, spec, plano e contrato de F05, `.worktrees/F05` | Branch com commits pequenos e gate verde |
| Implementador F07 | Idem, de F07, em `.worktrees/F07` | Idem |
| Avaliador F05 | Commit, contrato de F05 e `EVALUATION.md`, em clone limpo | Relatório novo, com ferramenta, modelo, commit, data e evidência por item |
| Avaliador F07 | Idem, de F07 | Idem |

Instrução comum aos implementadores: trabalhar só nos arquivos da seção 3; fazer commit ao concluir cada etapa do plano; não ler nem incorporar a branch do outro; não declarar a feature aprovada; parar e relatar se o contrato congelado não bastar.

## 7. Execução e PRs

1. Publicar a main e criar os dois worktrees a partir do **mesmo commit**.
2. Iniciar os dois implementadores na mesma ação.
3. Ao primeiro commit real de cada um, enviar a branch e abrir o PR como rascunho.
4. Não fazer merge de nenhum PR antes de os dois terem commits reais.
5. F05: avaliar, commitar o relatório na branch, conferir o gate e integrar por merge commit, sem squash.
6. F07: incorporar a main por merge, sem rebase, provar F07-C12, avaliar, commitar o relatório e integrar.
7. Gate na main após cada merge. Depois do último, conferir XF-08 a XF-11, XF-17 a XF-20 e XF-27.
8. Integrador registra links dos PRs no README, relatórios e commits em `project-state.json`, e `parallelWave.status` passa a `integrated`.

Conferência da sobreposição, com a lista que o próprio GitHub mostra:

```bash
for pr in <PR-F05> <PR-F07>; do
  gh pr view "$pr" --json commits --jq '.commits | [.[0].committedDate, .[-1].committedDate] | @tsv'
done
```

O primeiro horário de cada linha precisa ser anterior ao segundo da outra. Se uma feature terminar antes de a outra começar, a wave não foi paralela: o resultado é BLOCK, sem commit artificial nem data editada.

## 8. Autorizações que faltam

| Ação | Quem | Observação |
|---|---|---|
| Criar o repositório **público** `catraca-mvp`, vazio, na conta `jrmsz1` | Operador, ou agente autorizado | Sem README nem licença automáticos |
| Autenticar no WSL, com `gh auth login` ou chave SSH | Operador | Nenhuma das duas existe hoje. O login é interativo; os PRs precisam de `gh` ou do site |
| `git remote add origin` e push da `main` | Agente autorizado | Conferir: `git ls-remote origin main` igual a `git rev-parse main` |
| Push das duas branches, abertura dos PRs e merge por PR | Agente autorizado | Uma autorização específica para esta wave |

**Identidade.** Todos os commits atuais têm o nome e o e-mail configurados neste repositório, que ficam públicos no primeiro push. O histórico não será reescrito: os relatórios citam os SHAs. O operador pode manter essa identidade ou informar, para os próximos commits, o endereço `noreply` que o GitHub mostra em Settings > Emails. Isso não oculta o e-mail dos commits já feitos.

## 9. Decisão

- **PASS**: os dois relatórios mais recentes aprovam tudo, os PRs estão mergeados com sobreposição real e a main passa em clone limpo.
- **BLOCK**: falta de autorização ou de acesso ao GitHub, contrato congelado que precise mudar, ou ausência de sobreposição.
- **FAIL**: sobreposição fabricada, PR fictício, compra implementada fora de F03 ou API de parceiros fora do contrato fixo.

## 10. Execução

**2026-12-16, horários em -03:00.** Commit de partida das duas branches: `ad6c297`. Implementadores e avaliadores: subagentes do Claude Code (Claude Opus 5.5), cada um com contexto próprio.

| | F05, [PR #1](https://github.com/jrmsz1/catraca-mvp/pull/1) | F07, [PR #2](https://github.com/jrmsz1/catraca-mvp/pull/2) |
|---|---|---|
| Implementador ativo na etapa paralela | 19:49:27 a 19:56:17 | 19:49:28 a 20:01:43 |
| Primeiro commit | `f54d0af`, 19:50:21 | `c403282`, 19:52:59 |
| Último commit de código antes do primeiro merge | `843d04d`, 19:52:56 | `58557cd`, 19:57:54 |
| Último commit do PR | `656beae`, 20:06:01 (relatório) | `09dc236`, 20:39:12 (relatório) |
| Avaliações | [01](../features/F05/evaluations/2026-12-16-01.md): PASS | [01](../features/F07/evaluations/2026-12-16-01.md): PASS com achado; [02](../features/F07/evaluations/2026-12-16-02.md): PASS |
| Merge | `04c5f88` | `ff5283f` |

**Sobreposição.** O primeiro commit de cada PR é anterior ao último do outro, pela lista do GitHub. No caso de F05, quem fecha essa condição é o commit do relatório de avaliação, previsto na seção 7 antes de a wave começar: o último commit de código de F05 saiu 3 segundos antes do primeiro de F07. Os dois implementadores trabalharam ao mesmo tempo em todo o período ativo de F05. Nenhuma data foi editada e nenhum commit foi criado para fabricar a sobreposição.

**Conflitos.** Nenhum. O Git juntou `app.ts` sozinho.

**Correção antes do merge.** A avaliação 01 de F07 aprovou os itens e achou um redirecionamento 301 em `/api/partner` sem barra final, contra a spec. Foi corrigido em `50192c6`, com teste, e reavaliado por outro avaliador.

**Diferença em relação ao plano de F07.** Id longo ou que não decodifica é tratado por `rewriteUrl`, só em `/api/partner/`, em vez de `maxParamLength` e `frameworkErrors`. As respostas são as da spec, e as demais rotas não mudam.

**Identidade.** Mantida a dos commits anteriores: o endereço `noreply` da conta não pôde ser confirmado com as permissões concedidas ao `gh`.

**Limitações conhecidas.**
- Código de check-in com caractere nulo responde 422, e não `Ingresso inválido para este evento`. Vem do tratamento de erros comum; ninguém entra e nada é gravado.
- `/api/partner/` não limita o tamanho do envio: o nginx lê o corpo acima de 1 MB e o descarta, porque a falta de chave precisa responder 401 antes de 422. Produção exigiria limite de requisições.
- `GET /api`, sem barra, responde 301 em HTML. Anterior a esta wave.

**Certificação.** Clone novo do GitHub em `e5016dd`: subida, seed repetida, 109 verificações por HTTP e SQL entre F03, F04, F05 e F07, `gate.sh` com saída 0, descida e nova subida com dados preservados. Resultado: PASS.

**Próximo.** Wave 6 (F06 Dashboard) e Wave 7 (F08 Web Experience), cada uma com autorização própria.
