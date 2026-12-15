# F03 Ticket Inventory & Payment Saga: spec

**Objetivo.** Vender ingressos sem ultrapassar a lotação e levar cada compra a um desfecho de pagamento, mesmo com falhas.
**Regras.** R05, R06, R07, R08, R09. **Dependências.** F01 (`requireParticipant`), F02 (evento), fundação (`occupancy.ts`).
**Decisões.** ADR-003 (lotação), ADR-004 (Outbox), ADR-005 (Saga), ADR-006 (idempotência), ADR-007 (worker).

## Responsabilidades e limites
Dona de `tickets` (exceto `checked_in_at`), `purchase_sagas`, `payment_attempts` e `outbox_events`. Única implementação de compra: a rota web e F07 chamam `purchaseTicket`. Fora: cancelamento (F04), check-in (F05), contrato do parceiro (F07).

## Domínio
Status do ingresso: `pending → confirmed | declined | cancelled`; `confirmed → refunded`. Código: 8 caracteres de `A-Z2-9` sem I, O, 0 e 1, sorteados com `crypto`; em colisão (`23505`), a transação é repetida com outro código.

Saga (interna, nunca exposta):

| De | Para | Gatilho |
|---|---|---|
| — | `requested` | Compra |
| `requested` | `processing` | Worker registra a cobrança no gateway |
| `processing` | `approved` / `declined` | Desfecho com ingresso ainda pendente |
| `requested`, `processing` | `cancelled` | F04 cancela o evento |
| `cancelled` | `compensated` | Aprovação tardia: registra o estorno financeiro |
| `cancelled` | `cancelled` com `completed_at` | Recusa tardia: nada a compensar |

## API
| Rota | Sucesso | Erros |
|---|---|---|
| `POST /api/events/:id/purchases` `{cardNumber}` | 202 `{ticketId,code,status:"pending"}` | 401, 403, 422 `invalid_request`, 404 `event_not_available`, 409 `sold_out` |
| `GET /api/me/tickets` | 200: lista de `TicketView` com `eventName`, `startsAt` e `priceCents` | 401, 403 |

Para outras features: `purchaseTicket({eventId, channel, buyerEmail, participantId, cardNumber})`, que devolve `TicketView` ou um dos erros `invalid_request`, `event_not_available`, `sold_out`; e `getTicketView(ticketId)`.

## Transação de compra
1. Validar o cartão (`^\d{16}$`) antes de abrir a transação.
2. `BEGIN`; `lockEvent`. Inexistente ou não publicado: `event_not_available`.
3. `countOccupiedSeats`, em comando separado. Sem vaga: `sold_out`.
4. Inserir ingresso com o preço lido sob lock, Saga `requested` e mensagem `PaymentRequested`.
5. `COMMIT`. O trigger `tickets_require_payment_request` recusa compra sem Saga e Outbox.

## Pagamento
**Despacho.** O worker reivindica mensagens com `FOR UPDATE SKIP LOCKED`, grava lease de 15 s e confirma. Em outra transação, o gateway simulado sorteia desfecho e latência (`GATEWAY_SCENARIOS`), grava `payment_attempts` com `due_at`, passa a Saga a `processing` e marca a mensagem como processada, desde que ainda detenha o lease.
**Espera.** É o `due_at` no banco. Nenhum lock, transação ou processo fica ocupado.
**Desfecho.** Para cada tentativa vencida, uma transação: `lockEvent`, depois ingresso, Saga e tentativa com `FOR UPDATE`. Tentativa já `settled`: nada a fazer. Ingresso `pending`: aplica o desfecho. Caso contrário: só Saga e tentativa mudam.

## Validações, erros e segurança
O número do cartão não é registrado em log, banco ou mensagem: só os 4 dígitos finais, no payload. Erros do worker vão para `last_error`; a mensagem volta com espera exponencial de 1 s a 30 s, sem descarte. O health do worker denuncia mensagem pendente há mais de 60 s.

## Concorrência e idempotência
Chave de cobrança `payment:<sagaId>`; `UNIQUE` em `purchase_sagas.ticket_id`, `payment_attempts.saga_id` e `(aggregate_id, event_type)`. Toda transição é `UPDATE ... WHERE status = <esperado>`. Detalhes em ADR-006.

## Testes
Unitários da tabela do gateway; integração da compra e do desfecho; concorrência com 30 compras HTTP; falhas com worker parado, morto e duplicado. Latência reduzida só por injeção em teste interno, nunca por variável de ambiente do produto.
