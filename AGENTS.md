# Catraca: guia dos agentes

Plataforma de venda de ingressos para eventos pequenos. Monólito modular em TypeScript: API Fastify, worker, web em Vue 3 e PostgreSQL.

**Fonte de autoridade:** `docs/brief.md` > `docs/PRD.md` > spec e contrato da feature > ADRs > código. Encontrou divergência? Pare e relate; não escolha em silêncio.

## Comandos

Bash em Linux, macOS ou WSL2. No Windows, trabalhe no filesystem do WSL, nunca em PowerShell.

| Ação | Comando |
|---|---|
| Subir tudo, com migração e seed | `./scripts/up.sh` |
| Derrubar, mantendo dados | `./scripts/down.sh` |
| Derrubar e apagar dados | `./scripts/down.sh --purge` |
| Rodar todos os gates | `./scripts/gate.sh` |
| Só os testes de navegador, com o produto no ar | `./scripts/browser.sh` |
| Fluxo do avaliador, passos 1 a 18, em clone limpo | `./scripts/evaluator-flow.sh` |
| Reaplicar migração e seed | `./scripts/seed.sh` |
| Tipos e testes unitários no host, opcional | `npm ci && npm run typecheck && npm run test:unit` |

O gate usa um projeto Compose próprio (`<projeto>-gate`) e uma porta livre: pode rodar com o produto no ar e junto com o gate de outro worktree. Leva cerca de 6 minutos, porque mede o gateway no modo padrão, percorre as telas em Chromium e derruba o worker de propósito. Evidências do navegador em `test-results/`, fora do Git.

## Mapa

| Artefato | Caminho |
|---|---|
| Enunciado oficial | `docs/brief.md` |
| PRD, grafo, waves e critérios | `docs/PRD.md` |
| Spec, plano, contrato e relatórios | `docs/features/F01` a `docs/features/F08` |
| Procedimento de avaliação | `docs/features/EVALUATION.md` |
| Decisões de arquitetura | `docs/architecture/` |
| Estado do projeto | `project-state.json` |
| Tipos, textos e tabelas compartilhadas | `packages/contracts/src/index.ts` |
| Lotação e lock do evento | `apps/api/src/tickets/occupancy.ts` |
| Migrações | `apps/api/migrations/` |
| Páginas web | `apps/web/src/pages/` |
| Plano de testes | `tests/PLAN.md` |

## Invariantes

1. Vagas ocupadas (pendentes + confirmados) nunca passam da lotação. Toda escrita que dependa disso começa por `lockEvent` e conta em comando separado.
2. Compra, Saga e Outbox são gravadas na mesma transação.
3. Nenhuma resposta tardia muda ingresso de evento cancelado.
4. Mensagem ou ação repetida não repete efeito.
5. Ordem de locks: `events`, `tickets`, `purchase_sagas`, `payment_attempts`, `outbox_events`.
6. Nenhuma transação aberta durante espera do gateway.
7. Dinheiro em centavos inteiros. Receita soma o preço pago, nunca o preço atual.

## Implementação

- Leia PRD, spec, plano e contrato da feature antes de escrever código. Confira em `project-state.json` se as dependências têm `evaluationResult` `PASS` e estão integradas.
- Uma regra, um dono: use a operação da feature dona (PRD, seção 7). Não copie contagem de vagas, status, receita ou compra.
- Textos do enunciado vêm de `@catraca/contracts`.
- TypeScript com sintaxe removível e imports com `.ts`. Nova dependência exige justificativa no PR.
- Teste automatizado para cada comportamento. Nunca crie teste verde para algo que não existe.
- Migração aplicada é imutável: crie `NNNN_descricao.sql` com o próximo número.

## Branches, worktrees e commits

- Uma branch por feature: `feature/F0X-nome`. Em wave paralela, um worktree por branch em `.worktrees/`, com `.env` próprio e só os arquivos da sua lista (ADR-008, `docs/gates/GATE05.md`).
- Commits pequenos em Conventional Commits com o ID: `feat(F05): decide resultado do check-in`.
- Não reescreva histórico compartilhado nem altere datas.
- Push, criação de repositório, PR e merge só com autorização explícita do operador.

## Handoff

O implementador entrega: commit com árvore limpa, gate verde na branch atualizada com a main, e etapas do plano cumpridas ou justificadas. Não declara a feature aprovada.

## Avaliação

- Quem implementou não avalia. O avaliador tem contexto vazio: sessão nova ou subagente novo, nunca um que herde a conversa.
- Segue `docs/features/EVALUATION.md`, executa cada item e grava um relatório novo. Não corrige código.
- Relatório commitado é imutável.
- Uma feature passa a `done` em `project-state.json` somente com o relatório mais recente aprovando todos os itens.
- Aprovada, mas com critério cross-feature ainda dependente de feature ausente: `implemented-awaiting-integration`, com os IDs em `pendingDependencies`. Passa a `done` quando a lista esvazia.

## Segurança

- Nenhuma chave real no repositório. As credenciais da seed são locais e públicas por definição.
- Número de cartão, senha, token e chave de parceiro não vão para log nem para o banco em texto puro.
- Autorização sempre na API. Evento alheio responde 404.

## Proibido

Alterar `docs/brief.md` ou a API de parceiros; adicionar Kafka, RabbitMQ, Redis, Kubernetes ou motor de workflow; acelerar o gateway no modo padrão; enfraquecer trigger, constraint ou teste para passar no gate; editar relatório commitado; simular PR, data ou evidência.
