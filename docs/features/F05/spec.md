# F05 Check-in: spec

**Objetivo.** Decidir, por código, se uma pessoa entra no evento, admitindo cada ingresso uma única vez.
**Regras.** R10. **Dependências.** F01 (guarda), F02 (`lockOwnedEvent`), F03 (`getTicketViewByCode`), F04 (evento cancelado).

## Responsabilidades e limites
Dona da decisão de entrada e única feature que escreve `tickets.checked_in_at`. F03 continua dona da leitura do ingresso: F05 usa `getTicketViewByCode` e não faz consulta própria a `tickets`. Não altera status. Não reinterpreta status: usa os valores de `@catraca/contracts`. Fora: campo na tela (F08), contador (F06).

## API
`POST /api/organizer/events/:id/checkins` com `{code}`. Toda avaliação responde 200 com `{outcome, message}`, porque recusar entrada é resultado de negócio, não erro de protocolo. Erros: 401, 403, 404 `not_found` (evento alheio), 422 `invalid_request` (código ausente, vazio ou que não seja texto). Precedência: 401, 403, 422, 404. O código é normalizado com `trim` e maiúsculas.

## Decisão
A primeira condição verdadeira vence, na ordem de `CHECKIN_OUTCOMES`:

| Ordem | Condição | `outcome` | Mensagem |
|---|---|---|---|
| 1 | Código inexistente ou de outro evento | `invalid_for_event` | Ingresso inválido para este evento |
| 2 | Evento cancelado | `event_cancelled` | Evento cancelado |
| 3 | Status diferente de `confirmed` | `not_confirmed` | Ingresso não confirmado |
| 4 | `checked_in_at` preenchido | `already_used` | Ingresso já utilizado |
| 5 | Nenhuma | `admitted` | Entrada liberada |

Rascunho não tem ingressos, então qualquer código cai na linha 1. A busca por código ocorre também em evento cancelado, para que a linha 1 preceda a 2.

## Estados
`checkedIn` passa de falso a verdadeiro uma vez e nunca volta, nem com estorno (trigger `tickets_guard`).

## Concorrência e idempotência
Uma transação, em comandos separados: `lockOwnedEvent`; `getTicketViewByCode` com o mesmo `client`; decisão; e, só para `admitted`, `UPDATE tickets SET checked_in_at = now(), updated_at = now() WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`.

Compra, desfecho de pagamento, cancelamento e check-in começam pelo lock do evento. Por isso a leitura feita depois dele já é a atual, sem `FOR UPDATE` adicional no ingresso, e a ordem global de locks é respeitada ([ADR-003](../../architecture/ADR-003-postgresql-concurrency.md)). A condição do `UPDATE` é a segunda barreira: se ele não alterar exatamente uma linha, a operação falha e nunca responde `admitted`.

Repetir o código responde `already_used`. Com cancelamento simultâneo, quem obtém o lock primeiro define o resultado: entrada liberada e depois estorno com histórico preservado, ou `Evento cancelado`. Não há chamada externa dentro da transação.

## Segurança
Código de evento alheio recebe a mesma resposta de código inexistente.

## Testes
Unitário da função de decisão com todas as combinações; integração de cada mensagem; 20 check-ins simultâneos do mesmo código; corrida com cancelamento nas duas ordens.
