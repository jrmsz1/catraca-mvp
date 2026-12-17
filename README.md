# Catraca

MVP de venda de ingressos para eventos pequenos, construído em modo agente.

Visitantes veem a vitrine; participantes compram e acompanham seus ingressos; organizadores criam, publicam e operam os próprios eventos, com check-in e painel; parceiros vendem por uma API. O estado de cada feature está em [`project-state.json`](project-state.json).

Repositório: https://github.com/jrmsz1/catraca-mvp

## Como rodar

Pré-requisitos: Linux ou macOS com Docker (Compose v2) e Git. No Windows, use WSL2 com o repositório no filesystem Linux.

| Ação | Comando |
|---|---|
| Subir tudo, com seed | `./scripts/up.sh` |
| Derrubar | `./scripts/down.sh` |
| Rodar os gates | `./scripts/gate.sh` |
| Só os testes de navegador, com o produto no ar | `./scripts/browser.sh` |
| Fluxo do avaliador completo, em um clone limpo | `./scripts/evaluator-flow.sh` |

A subida termina quando todos os serviços estão saudáveis. Derrubar mantém os dados; `./scripts/down.sh --purge` os apaga. Se a porta 8080 estiver ocupada: `CATRACA_PORT=9090 ./scripts/up.sh`. O gate sobe um ambiente separado, em uma porta livre (para fixá-la, `CATRACA_GATE_PORT`), e leva cerca de 6 minutos. Na primeira vez, baixa também a imagem oficial do Playwright, com mais de 1 GB, que traz o Chromium: nenhum navegador precisa estar instalado. Screenshots, respostas e tempos ficam em `test-results/`, fora do Git e sem senhas nem números de cartão.

## Endereços

| | Endereço |
|---|---|
| Produto (`$WEB`) | `http://localhost:8080` |
| API interna, usada pela página | `http://localhost:8080/api` |
| API de parceiros (`$API`) | `http://localhost:8080`, rotas em `/api/partner`, com o cabeçalho `X-Api-Key` |

Páginas: `/` (vitrine), `/cadastro`, `/entrar`, `/meus-ingressos`, `/organizador` e `/organizador/eventos/<id>` (gestão de um evento).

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
| Escopo e registro de cada gate | [`docs/gates/`](docs/gates/) |
| Estado do projeto | [`project-state.json`](project-state.json) |
| Guia dos agentes | [`AGENTS.md`](AGENTS.md) |
| Scripts de subida, derrubada, gates, seed e fluxo | [`scripts/`](scripts/) |
| Testes automatizados | [`tests/`](tests/PLAN.md) e `apps/*/tests` |
| PRs da wave paralela (Wave 5) | [#1, F05 Check-in](https://github.com/jrmsz1/catraca-mvp/pull/1) e [#2, F07 Partner API](https://github.com/jrmsz1/catraca-mvp/pull/2), integrados. Cronologia em [GATE05](docs/gates/GATE05.md#10-execução) |

## Decisões

- **Stack.** Node.js LTS com TypeScript sem build, Fastify, PostgreSQL com SQL explícito e Vue 3. Poucas peças e locks visíveis. [ADR-001](docs/architecture/ADR-001-stack.md)
- **Monólito modular.** Um módulo por feature no mesmo processo e no mesmo banco: compra, cancelamento e check-in cabem em uma transação. Só o worker é um processo à parte. [ADR-002](docs/architecture/ADR-002-modular-monolith.md)
- **R07 sob concorrência.** A compra trava a linha do evento e só então conta as vagas, na mesma transação. Provada por HTTP nas rotas do participante e do parceiro, com rajadas de 30 compras em 5 vagas e controle negativo sem o lock. [ADR-003](docs/architecture/ADR-003-postgresql-concurrency.md)
- **Resposta assíncrona do gateway.** A compra grava ingresso, Saga e solicitação na Outbox em uma só transação e responde na hora. Um worker consome a solicitação, agenda a resposta e aplica o desfecho. [ADR-004](docs/architecture/ADR-004-transactional-outbox.md), [ADR-005](docs/architecture/ADR-005-saga-orchestration.md)
- **Worker recuperável.** A espera do gateway é uma linha no banco e sobrevive a reinício: o gate mata o worker durante um pagamento lento e confere a conclusão. [ADR-007](docs/architecture/ADR-007-payment-worker.md)
- **Idempotência.** Entrega repetida e resposta tardia não repetem cobrança nem mudam ingresso de evento cancelado: a transição é condicional e reforçada por trigger. [ADR-006](docs/architecture/ADR-006-idempotency.md)
- **Gateway simulado.** Decide pelo final do cartão, nas faixas de tempo do enunciado, sem chave nem rede. Só os 4 últimos dígitos são guardados.
- **Interface sem regra de negócio.** A página mostra o que a API decide; textos e rótulos vêm de `@catraca/contracts`. Depois de cada ação, evento e painel são recarregados, e uma página aberta antes de vendas ou do cancelamento continua utilizável.
- **Desenvolvimento paralelo.** F05 e F07 nasceram ao mesmo tempo, em branches e worktrees próprios, com contratos congelados, e entraram por PR. [ADR-008](docs/architecture/ADR-008-agent-parallelism.md)
- **Avaliação isolada do implementador.** Um agente de contexto vazio, em um clone próprio, executa o contrato e grava um relatório imutável. Reprovação exige correção e um novo avaliador; os relatórios reprovados continuam no repositório. [ADR-009](docs/architecture/ADR-009-independent-evaluation.md)
- **Testes de ponta a ponta.** Chromium real em container, contra o produto real e com o gateway no modo padrão, sem mocks. O Fluxo do avaliador faz parte do gate.
