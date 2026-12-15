# Catraca

MVP de venda de ingressos para eventos pequenos, construído em modo agente.

> **Estado: em desenvolvimento.** F01 (contas, sessões e perfis), F02 (criação, edição, publicação e vitrine de eventos), F03 (compra pelo participante, lotação e pagamento simulado) e F04 (cancelamento com estorno) funcionam pela API e foram aprovadas por avaliador independente. Ainda **não** existem check-in, painel, API de parceiros nem telas (F05 a F08). Acompanhe em [`project-state.json`](project-state.json).

## Como rodar

Pré-requisitos: Linux ou macOS com Docker (Compose v2) e Git. No Windows, use WSL2 com o repositório no filesystem Linux.

| Ação | Comando |
|---|---|
| Subir tudo, com seed | `./scripts/up.sh` |
| Derrubar | `./scripts/down.sh` |
| Rodar os gates | `./scripts/gate.sh` |

A subida termina quando todos os serviços estão saudáveis. Derrubar mantém os dados; `./scripts/down.sh --purge` os apaga. Se a porta 8080 estiver ocupada: `CATRACA_PORT=9090 ./scripts/up.sh`. O gate sobe um ambiente separado, em uma porta livre (para fixá-la, `CATRACA_GATE_PORT`).

## Endereços

| | Endereço |
|---|---|
| Produto (`$WEB`) | `http://localhost:8080` |
| API de parceiros (`$API`) | `http://localhost:8080`, rotas em `/api/partner` (feature F07, ainda não implementada) |

## Credenciais

Locais, criadas pela seed, sem valor fora deste ambiente.

| Perfil | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador-a@catraca.local` | `organizador-a-123` |
| Organizador B | `organizador-b@catraca.local` | `organizador-b-123` |
| Participante | `participante@catraca.local` | `participante-123` |

Chave de parceiro (`$KEY`): `catraca-parceiro-local`

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| Enunciado oficial | [`docs/brief.md`](docs/brief.md) |
| PRD | [`docs/PRD.md`](docs/PRD.md) |
| Spec, plano, contrato e relatórios | [`docs/features/`](docs/features/), uma pasta por feature |
| Procedimento de avaliação | [`docs/features/EVALUATION.md`](docs/features/EVALUATION.md) |
| Decisões de arquitetura | [`docs/architecture/`](docs/architecture/) |
| Propostas de gates | [`docs/gates/`](docs/gates/) |
| Estado do projeto | [`project-state.json`](project-state.json) |
| Guia dos agentes | [`AGENTS.md`](AGENTS.md) |
| PRs da wave paralela | Ainda não existem. A Wave 5 (F05 e F07) está planejada |

## Decisões

- **Stack.** Node.js LTS com TypeScript sem build, Fastify, PostgreSQL com SQL explícito e Vue 3. Poucas peças e locks visíveis. [ADR-001](docs/architecture/ADR-001-stack.md)
- **R07 sob concorrência.** A compra trava a linha do evento e só então conta as vagas, na mesma transação. Provada por HTTP na rota do participante, com rajadas de 30 compras em 5 vagas e controle negativo sem o lock. A rota de parceiros será provada em F07. [ADR-003](docs/architecture/ADR-003-postgresql-concurrency.md)
- **Resposta assíncrona do gateway.** A compra grava a solicitação na Outbox, e um worker agenda e aplica o desfecho. A espera é uma linha no banco e sobrevive a reinício: o gate mata o worker durante um pagamento lento e confere a conclusão. [ADR-004](docs/architecture/ADR-004-transactional-outbox.md), [ADR-005](docs/architecture/ADR-005-saga-orchestration.md), [ADR-007](docs/architecture/ADR-007-payment-worker.md)
- **Avaliação isolada (processo).** Um agente de contexto vazio executa o contrato e grava relatório imutável. [ADR-009](docs/architecture/ADR-009-independent-evaluation.md)
