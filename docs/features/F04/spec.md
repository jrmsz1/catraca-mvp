# F04 Cancellation & Refund: spec

**Objetivo.** Cancelar um evento publicado de forma irreversível, deixando todos os ingressos em estado terminal coerente.
**Regras.** R11; R05 para cancelados. **Dependências.** F01 (guarda), F02 (`getOwnedEvent`), F03 (ingressos e Saga).

## Responsabilidades e limites
Única feature que leva evento a `cancelled` e ingresso a `cancelled` ou `refunded`. Não há estorno externo. Fora: botão de cancelar (F08).

## API
`POST /api/organizer/events/:id/cancel`: 200 com o evento cancelado. Repetir em evento já cancelado responde 200 sem novo efeito. Erros: 401, 403, 404 `not_found`, 409 `event_not_published` para rascunho.

## Transação de cancelamento
Uma transação local curta, sem Saga própria (ADR-005):
1. `lockEvent`; conferir dono e status.
2. Evento → `cancelled`.
3. Ingressos `confirmed` → `refunded`; `pending` → `cancelled`.
4. Sagas `requested` e `processing` desses ingressos → `cancelled`.
5. `COMMIT`. Os efeitos de R11 aparecem juntos, muito abaixo de 10 s.

## Estados e respostas tardias
Evento cancelado é terminal (trigger `events_guard`). O desfecho de pagamento que chega depois encontra o ingresso fora de `pending` e não o altera: aprovação leva a Saga a `compensated`; recusa só a conclui. O ingresso continua `cancelled`, nunca `refunded`, porque não estava confirmado quando o evento foi cancelado.

## Validações, erros e segurança
Posse verificada na API. Editar, publicar e comprar em evento cancelado já são recusados por F02 e F03; aqui se prova o encontro.

## Concorrência e idempotência
Compra, desfecho de pagamento, edição, check-in e cancelamento disputam a mesma linha de evento. Quem obtém o lock primeiro conclui; o outro reavalia o status depois de obtê-lo. Compra vencedora é cancelada em seguida; compra perdedora recebe `event_not_available`.

## Testes
Integração com todos os status; corrida de compras e cancelamento; desfecho tardio dos cartões 0003 e 0004.
