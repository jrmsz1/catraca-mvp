# Catraca

MVP de venda de ingressos para eventos pequenos, construído em modo agente.

> **Estado: em desenvolvimento.** F01 (contas, sessões e perfis) e F02 (criação, edição, publicação e vitrine de eventos) funcionam pela API e foram aprovadas por avaliador independente. Ainda **não** existem venda, cancelamento, check-in, painel, API de parceiros nem telas (F03 a F08). Acompanhe em [`project-state.json`](project-state.json).

## Como rodar

Pré-requisitos: Linux ou macOS com Docker (Compose v2) e Git. No Windows, use WSL2 com o repositório no filesystem Linux.

| Ação | Comando |
|---|---|
| Subir tudo, com seed | `./scripts/up.sh` |
| Derrubar | `./scripts/down.sh` |
| Rodar os gates | `./scripts/gate.sh` |

A subida termina quando todos os serviços estão saudáveis. Derrubar mantém os dados; `./scripts/down.sh --purge` os apaga. Se a porta 8080 estiver ocupada: `CATRACA_PORT=9090 ./scripts/up.sh`. O gate usa a porta 18080, que `CATRACA_GATE_PORT` altera.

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
| Estado do projeto | [`project-state.json`](project-state.json) |
| Guia dos agentes | [`AGENTS.md`](AGENTS.md) |
| PRs da wave paralela | Ainda não existem. A Wave 5 (F05 e F07) está planejada |

## Decisões

- **Stack.** Node.js LTS com TypeScript sem build, Fastify, PostgreSQL com SQL explícito e Vue 3. Poucas peças e locks visíveis. [ADR-001](docs/architecture/ADR-001-stack.md)
- **R07 sob concorrência (desenho).** A compra trava a linha do evento e só então conta as vagas, na mesma transação. O protocolo já foi demonstrado no banco; o produto será provado em F03 e F07. [ADR-003](docs/architecture/ADR-003-postgresql-concurrency.md)
- **Resposta assíncrona do gateway (desenho).** A compra grava a solicitação na Outbox, e um worker agenda e aplica o desfecho. A espera é uma linha no banco e sobrevive a reinício. [ADR-004](docs/architecture/ADR-004-transactional-outbox.md), [ADR-005](docs/architecture/ADR-005-saga-orchestration.md), [ADR-007](docs/architecture/ADR-007-payment-worker.md)
- **Avaliação isolada (processo).** Um agente de contexto vazio executa o contrato e grava relatório imutável. [ADR-009](docs/architecture/ADR-009-independent-evaluation.md)
