# GATE03: Ticket Inventory & Payment Saga (proposta)

**Situação.** Proposta. Só começa com autorização do operador.
**Entrada.** `PASS_GATE02`, com a main certificada em `project-state.json`.
**Escopo.** Somente F03, em `feature/F03-ticket-payment-saga`. Sem F04 a F08, sem push.
**Autoridade.** `docs/brief.md`, depois a [spec](../features/F03/spec.md), o [plano](../features/F03/plan.md) e o [contrato](../features/F03/contract.md) de F03, e as ADRs 003 a 007.

## Etapas

Cada etapa termina com commit e gate verde. A ordem prova primeiro a lotação, que é o maior risco.

| Etapa | Entrega | Prova para avançar |
|---|---|---|
| 1 | `purchaseTicket` com ingresso, Saga e Outbox na mesma transação | 30 compras simultâneas em 5 vagas, 10 rodadas; falha forçada na Outbox desfaz tudo |
| 2 | Rotas de compra e "Meus ingressos" | 202 em menos de 1 s; 401, 403, 422, 404 e 409; rajada por HTTP |
| 3 | Gateway simulado | Sorteio sempre dentro de `GATEWAY_SCENARIOS` |
| 4 | Consumidor da Outbox com lease e retry | Lease vencido recuperado; entrega duplicada sem segunda cobrança |
| 5 | Process manager da Saga | Recusa libera vaga; desfecho repetido não muda `version`; ingresso cancelado por fixture não muda |
| 6 | Laços do worker | Final 0001 confirma em até 5 s com 20 pagamentos lentos em andamento |
| 7 | Falhas reais de processo | `stop`, `kill` e `start` do worker sem perda |

## Cuidados

- Toda compra passa por `lockEvent` e `countOccupiedSeats`. Nenhuma contagem nova.
- A latência só muda por parâmetro em teste. Não criar variável de ambiente.
- O payload leva só os 4 dígitos finais. Conferir banco e logs.
- `tests/integration/environment.test.ts` espera `consumers: []` no health do worker; a etapa 6 atualiza esse teste.
- Cancelamento é de F04. F03 testa a resposta tardia com evento e ingresso cancelados por fixture.

## Lições do GATE02

- Antes de entregar ao avaliador, conferir frase a frase a spec, inclusive "Testes" e toda frase com "todo" ou "nunca". As quatro reprovações do GATE02 vieram daí; o contrato passou em todas as rodadas.
- Todo teste de concorrência precisa de controle negativo e de mostrar que os dois desfechos ocorrem.

## Decisão

- **PASS**: F03-C01 a F03-C14 aprovados por avaliador de contexto vazio; main certificada em clone limpo; nenhuma rodada fora de 5 e 25.
- **BLOCK**: avaliação independente impossível, ambiente instável ou item não executado.
- **FAIL**: venda acima da lotação, compra sem solicitação durável, cobrança duplicada, número de cartão persistido ou gateway acelerado no modo padrão.
