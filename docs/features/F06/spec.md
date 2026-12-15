# F06 Dashboard: spec

**Objetivo.** Mostrar ao organizador os números do evento, sempre coerentes com os ingressos.
**Regras.** R12, R05. **Dependências.** F01 (guarda), F02 (`getOwnedEvent`), F03 (status e preço), F04 (estornados), F05 (`checked_in_at`).

## Responsabilidades e limites
Somente leitura. Única implementação da fórmula de receita. Nada é armazenado ou contado à parte. Fora: formatação em reais e tela (F08).

## API
`GET /api/organizer/events/:id/dashboard`: 200 com `DashboardView`. Erros: 401, 403, 404.

| Campo | Definição |
|---|---|
| `confirmed` | Ingressos `confirmed`, com ou sem check-in |
| `pending` | Ingressos `pending` |
| `checkedIn` | Ingressos `confirmed` com `checked_in_at` |
| `availableSeats` | `availableSeats()` da fundação; 0 em cancelado |
| `revenueCents` | Soma de `tickets.price_cents` dos `confirmed` |
| `refunded` | Ingressos `refunded` |

Ingresso utilizado e depois estornado sai de `checkedIn`, porque R12 conta apenas confirmados.

## Estados, validações e erros
Não há transições. `sum` de inteiros volta como texto no driver `pg`: converter para número explicitamente. Evento sem ingresso devolve zeros, não nulos.

## Concorrência e idempotência
Evento e agregados são lidos em **um único comando SQL**, portanto do mesmo snapshot: confirmados, pendentes e vagas nunca se contradizem. Sem locks.

## Segurança
Evento alheio responde 404 sem dado algum.

## Testes
Integração com todos os status, dois preços e dois canais; comparação com contagem independente em SQL.
