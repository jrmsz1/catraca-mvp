# ADR-006: Idempotência

**Status.** Aceita no desenho. Comprovadas apenas as constraints. Os efeitos serão comprovados em F03 e F04.

**Contexto.** A Outbox entrega pelo menos uma vez, e o worker pode cair em qualquer ponto.

**Problema.** Repetir uma mensagem ou uma ação não pode repetir o efeito de negócio.

**Alternativas.** Tabela genérica de mensagens consumidas (redundante com as chaves naturais). Confiar em um único worker (falha no reinício).

**Decisão.** Chave única para criar, transição condicional para mudar.

| Repetição | Barreira | Resultado |
|---|---|---|
| Mesma solicitação gravada duas vezes | `UNIQUE (aggregate_id, event_type)` | Segunda gravação falha |
| Mensagem entregue duas vezes | `UNIQUE (saga_id)` e `idempotency_key = payment:<sagaId>`, com `ON CONFLICT DO NOTHING` | Uma cobrança |
| Desfecho aplicado duas vezes | Tentativa `settled` sob lock | Nada muda |
| Duas recusas | `UPDATE ... WHERE status = 'pending'` | Uma liberação; a vaga é derivada do status |
| Cancelamento repetido | Status lido sob lock | 200 sem novo efeito |
| Aprovação após cancelamento | Ingresso fora de `pending`, mais o trigger | Só a Saga muda |
| Check-in repetido | Lock do ingresso, mais o trigger | `Ingresso já utilizado` |
| Seed repetida | `ON CONFLICT DO NOTHING` | Nada muda |

**Justificativa.** As chaves já existem no domínio. Não é preciso limpar registros antigos.

**Consequências.** Duas requisições de compra são duas compras: o contrato fixo do parceiro não prevê chave de idempotência do cliente.

**Riscos.** `UPDATE` sem a condição de status. Mitigação: triggers `tickets_guard` e `events_guard`.

**Evidência esperada.** F03-C09, F04-C02, F04-C04, F05-C03 e o teste de seed já no gate.
