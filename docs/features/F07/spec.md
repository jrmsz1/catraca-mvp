# F07 Partner API: spec

**Objetivo.** Expor venda e consulta a sistemas externos no contrato fixo do enunciado.
**Regras.** R02, R05, R06, R07, R09, R13. **Dependências.** F02 (`listOnSaleEvents`), F03 (`purchaseTicket`, `getTicketView`), F04 (cancelados); fundação (`partner_api_keys`, `hashToken`).

## Responsabilidades e limites
Adaptador HTTP fino: autentica, valida, chama F02 ou F03 e traduz. Não abre transação, não conta vagas, não lê `tickets` diretamente e não cria conta para o comprador.

## API (imutável)
| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | 200, lista de `{id,name,startsAt,priceCents,availableSeats}` | 401 |
| `POST /api/partner/events/{eventId}/purchases` | 202 `{ticketId,code,status}` | 401, 422, 404, 409 |
| `GET /api/partner/tickets/{ticketId}` | 200 `{ticketId,code,eventId,status,checkedIn}` | 401, 404 `ticket_not_found` |

Respostas não têm campos extras. Corpo de erro: `{"error":"<codigo>"}`, com os códigos de `PARTNER_ERRORS`.

## Precedência e validações
1. **401** em hook `onRequest`, antes da leitura do corpo: JSON quebrado sem chave responde 401.
2. **422** para JSON malformado, `Content-Type` diferente, corpo vazio, campo faltando, campo que não seja string, e-mail mal formado ou cartão fora de `^\d{16}$`. E-mail com caractere de controle também é 422: sem essa conferência, o PostgreSQL só o recusaria depois da consulta ao evento, e o 404 ou o 409 viriam antes. O Fastify responderia 400 ou 415 por padrão; o tratador de erros do plugin converte para 422 `invalid_request`.
3. **404** `event_not_available` para inexistente, rascunho ou cancelado.
4. **409** `sold_out`.

O passo 2 ocorre antes de qualquer consulta ao evento.

### Recusas que acontecem antes dos hooks
Três camadas respondem sem passar pelo `onRequest` do plugin e precisam respeitar a mesma ordem:

| Situação | Hoje | Sem chave válida | Com chave válida |
|---|---|---|---|
| Identificador com mais de 100 caracteres: o roteador recusa | 404 `not_found` | 401 | Tratado como inexistente: `ticket_not_found`; na compra, 422 antes de `event_not_available` |
| Identificador que não decodifica como UTF-8, como `%FF`: o roteador recusa | 422 | 401 | Consulta: 404 `ticket_not_found`. Compra: 422 |
| Corpo acima de 1 MB: o nginx recusa | 422 | 401 | 422 |

Rotas e métodos fora do contrato continuam 404 `not_found`. Requisição que nem é HTTP válido (`%ZZ`, `%00`, cabeçalho acima do limite) é recusada pelo nginx com 400, antes de existir rota, e fica fora do contrato.

## Estados, concorrência e idempotência
Não tem estado próprio. A lotação é garantida por `purchaseTicket`. O contrato fixo não prevê chave de idempotência: duas requisições são duas compras.

## Segurança
A chave é conferida no banco pelo hash SHA-256. Não é registrada em log. Compras têm `channel` `partner`, sem participante.

## Testes
Contrato das três rotas com comparação exata de campos; matriz de precedência, inclusive pelo endereço público; rajada HTTP de 30 compras.
