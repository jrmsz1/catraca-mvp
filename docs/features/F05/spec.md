# F05 Check-in: spec

**Objetivo.** Decidir, por código, se uma pessoa entra no evento, admitindo cada ingresso uma única vez.
**Regras.** R10. **Dependências.** F01 (guarda), F02 (`getOwnedEvent`), F03 (`TicketView`), F04 (evento cancelado).

## Responsabilidades e limites
Única feature que escreve `tickets.checked_in_at`. Não altera status. Não reinterpreta status: usa os valores de `@catraca/contracts`. Fora: campo na tela (F08), contador (F06).

## API
`POST /api/organizer/events/:id/checkins` com `{code}`. Toda avaliação responde 200 com `{outcome, message}`, porque recusar entrada é resultado de negócio, não erro de protocolo. Erros: 401, 403, 404 `not_found` (evento alheio), 422 `invalid_request` (código ausente ou vazio). O código é normalizado com `trim` e maiúsculas.

## Decisão
A primeira condição verdadeira vence, na ordem de `CHECKIN_OUTCOMES`:

| Ordem | Condição | `outcome` | Mensagem |
|---|---|---|---|
| 1 | Código inexistente ou de outro evento | `invalid_for_event` | Ingresso inválido para este evento |
| 2 | Evento cancelado | `event_cancelled` | Evento cancelado |
| 3 | Status diferente de `confirmed` | `not_confirmed` | Ingresso não confirmado |
| 4 | `checked_in_at` preenchido | `already_used` | Ingresso já utilizado |
| 5 | Nenhuma | `admitted` | Entrada liberada |

## Estados
`checkedIn` passa de falso a verdadeiro uma vez e nunca volta, nem com estorno (trigger `tickets_guard`).

## Concorrência e idempotência
Uma transação: `lockEvent`, depois ingresso `FOR UPDATE`, decisão e escrita. O lock do evento serializa com o cancelamento; o do ingresso, com outro check-in. Repetir o código responde `already_used`.

## Segurança
Código de evento alheio recebe a mesma resposta de código inexistente.

## Testes
Unitário da função de decisão com todas as combinações; integração de cada mensagem; 20 check-ins simultâneos do mesmo código.
