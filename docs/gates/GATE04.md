# GATE04: Cancellation & Refund (proposta)

**Situação.** Proposta. Só começa com autorização do operador.
**Entrada.** `PASS_GATE03`, com a main certificada em `project-state.json`.
**Escopo.** Somente F04, em `feature/F04-cancellation-refund`. Sem F05 a F08, sem push.
**Autoridade.** `docs/brief.md` (R11), depois a [spec](../features/F04/spec.md), o [plano](../features/F04/plan.md) e o [contrato](../features/F04/contract.md) de F04, e as ADRs 003, 005 e 006.

## Ponto de partida

F03 já resiste ao cancelamento: o desfecho tardio, o despacho de Saga cancelada e as disputas foram provados com `cancelFixture` (`tests/support/sales.ts`). F04 entrega a operação real e substitui a fixture.

## Etapas

| Etapa | Entrega | Prova para avançar |
|---|---|---|
| 1 | `cancelEvent` em uma transação: evento, ingressos e Sagas, com `lockOwnedEvent` | Cada status de ingresso termina no estado previsto; falha forçada desfaz tudo |
| 2 | `POST /api/organizer/events/:id/cancel` | 200, repetição sem efeito, 401, 403, 404 e 409 `event_not_published` |
| 3 | Testes de F03 e F02 passam a usar a operação real; `cancelFixture` é removida | Suítes anteriores verdes sem a fixture |
| 4 | Disputas com compra, desfecho, edição e segundo cancelamento | Nenhum ingresso ativo em evento cancelado; as duas ordens observadas |
| 5 | Modo padrão: cancelar durante pagamento lento e observar por 45 s | Estornado e cancelado em até 10 s e inalterados depois; Saga `compensated` só para a aprovação tardia |

## Cuidados

- Nenhuma Saga nova e nenhum trabalho assíncrono: o cancelamento é local e curto.
- `cancelled` nunca vira `refunded`. A compensação fica só na Saga.
- O trigger recusa qualquer `UPDATE` em evento cancelado: repetir o cancelamento precisa retornar antes de escrever.
- Vários ingressos são travados em ordem de `id` (ADR-003).

## Decisão

- **PASS**: F04-C01 a F04-C09 aprovados por avaliador de contexto vazio e main certificada em clone limpo. XF-05, XF-06 e XF-07 passam a verificados.
- **BLOCK**: avaliação independente impossível ou item não executado.
- **FAIL**: cancelamento revertido, ingresso ativo em evento cancelado ou organizador alheio capaz de cancelar.

# Preparação da Wave 5 (F05 + F07)

Não executar antes do GATE04. Protocolo: [ADR-008](../architecture/ADR-008-agent-parallelism.md).

| Pendência | Responsável |
|---|---|
| Autorizar repositório público, push das branches, PRs e merges | Operador |
| Criar o repositório no GitHub; `gh` não está instalado no WSL | Operador, ou agente com autorização |
| Nome do projeto Compose do gate configurável, para dois gates simultâneos | Gate de preparação, na main |
| Congelar `packages/contracts`, `apps/api/src/tickets` e migrações no commit de partida | Gate de preparação |
| Decidir se `getTicketViewByCode` (hoje só usada em teste) serve a F05 ou sai | Gate de preparação |

Os dois implementadores precisam ser agentes distintos, iniciados juntos a partir do mesmo commit, com commits feitos no momento do trabalho. A prova exigida pelo enunciado é a lista de commits de cada PR no GitHub.
