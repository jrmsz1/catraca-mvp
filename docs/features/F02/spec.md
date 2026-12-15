# F02 Event Lifecycle: spec

**Objetivo.** Criar, editar, publicar e listar eventos, garantindo posse e coerência com as vendas.
**Regras.** R01, R02, R03; apoio a R04 e R13. **Dependências.** F01 (guardas); fundação (`lockEvent`, `countOccupiedSeats`, `availableSeats`).

## Responsabilidades e limites
Dona da tabela `events`, exceto a transição para cancelado (F04). Fora: compra (F03), painel (F06), telas (F08).

## Domínio
Evento: nome, local, `startsAt`, `capacity` (inteiro ≥ 1), `priceCents` (inteiro > 0), organizador e status. Estados: `draft → published → cancelled`. Não existe volta nem `draft → cancelled`.

## API
| Rota | Comportamento |
|---|---|
| `POST /api/organizer/events` | 201 com o evento em `draft` |
| `GET /api/organizer/events` | Só os do organizador da sessão |
| `GET /api/organizer/events/:id` | 200, ou 404 se não for o dono |
| `PATCH /api/organizer/events/:id` | 200; aceita qualquer subconjunto dos cinco campos |
| `POST /api/organizer/events/:id/publish` | 200; publicar de novo responde 200 sem efeito |
| `GET /api/events`, `GET /api/events/:id` | Público: só publicados, com `availableSeats`; os demais 404 |

Formato do evento: `{id,name,venue,startsAt,capacity,priceCents,status,availableSeats}`. `startsAt` entra em ISO 8601 com offset e sai com `-03:00`.
Para outras features: `getOwnedEvent(organizerId, eventId)` e `listOnSaleEvents()`.

## Validações e erros
422 `invalid_request` para dado inválido ou início que não esteja no futuro. A data final resultante é validada em **toda** edição, mesmo que o campo não venha no corpo (R01). 409 `capacity_below_occupied`; 409 `event_cancelled`; 404 `not_found` para inexistente ou alheio.

## Segurança
Posse verificada na API em toda rota de organizador. Evento alheio é indistinguível de inexistente.

## Concorrência e idempotência
Editar e publicar abrem transação com `lockEvent`; a contagem de ocupadas vem em comando separado, depois do lock (ADR-003). Assim uma compra simultânea é vista ou espera.

## Testes
Validações unitárias; integração de posse, publicação e edição; R03 com ingressos inseridos por `tests/support/db.ts`, já que F03 ainda não existe. XF-04 repete com compras reais.
