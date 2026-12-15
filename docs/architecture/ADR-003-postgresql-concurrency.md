# ADR-003: Lotação e concorrência no PostgreSQL

**Status.** Aceita. O protocolo foi demonstrado no banco (`tests/concurrency/lock-protocol.test.ts`). R07 foi comprovada na rota do participante (F03-C03); a rota de parceiros depende de F07-C09.

**Contexto.** R07 exige que as vagas ocupadas nunca passem da lotação, mesmo com 30 compras simultâneas.

**Problema.** Contar vagas e inserir depois, sem proteção, permite que duas transações vejam a mesma vaga livre.

**Alternativas.**
- Contador `occupied` em `events` com `UPDATE` condicional: correto, porém cria um segundo dado a manter em sincronia em recusa e cancelamento.
- `SERIALIZABLE`: correto, porém exige repetir transações abortadas, e a rajada produziria muitas.
- Advisory lock: equivalente, mas invisível no esquema e fácil de esquecer.
- Lock da linha do evento com contagem derivada: escolhida.

**Decisão.** Em `READ COMMITTED`:
1. `lockEvent`: `SELECT ... FROM events WHERE id = $1 FOR UPDATE`.
2. `countOccupiedSeats`, em **comando separado**. Cada comando tem snapshot próprio. Um único `SELECT` com lock e contagem contaria o estado anterior à espera.
3. Decidir, escrever, confirmar.

**Ordem global de locks.** `events` → `tickets` → `purchase_sagas` → `payment_attempts` → `outbox_events`. Quem precisa de mais de uma tabela segue essa ordem; vários ingressos, por `id`.

| Operação | Evento | Depois |
|---|---|---|
| Compra (F03) | `FOR UPDATE` | insere ingresso, Saga e Outbox |
| Edição e publicação (F02) | `FOR UPDATE` | conta ocupadas |
| Desfecho de pagamento (F03) | `FOR UPDATE` | ingresso, Saga e tentativa |
| Cancelamento (F04) | `FOR UPDATE` | ingressos e Sagas |
| Check-in (F05) | `FOR UPDATE` | ingresso |
| Reivindicação da Outbox | — | só `outbox_events`, com `SKIP LOCKED` |
| Despacho ao gateway | — | Saga, tentativa e Outbox |
| Painel e listagens | sem lock | um único comando, um único snapshot |

**Limites transacionais.** Nenhuma transação inclui espera do gateway, chamada HTTP ou cálculo de senha.

**Justificativa.** O dado autoritativo são os próprios ingressos: não existe contador para divergir.

**Consequências.** Compras do mesmo evento são serializadas por alguns milissegundos. Eventos diferentes não disputam. O pool da API tem 20 conexões; as demais requisições aguardam na fila.

**Riscos.** Código novo que conte vagas sem o lock. Mitigação: só `occupancy.ts` contém a contagem, e as rajadas fazem parte do gate.

**Evidência esperada.** Dez rodadas de 30 reservas em 5 vagas e controle negativo que vende além da lotação sem o lock, já no gate. Rajada HTTP em F03 e F07.
