# ADR-004: Transactional Outbox

**Status.** Aceita no desenho. Comprovado apenas o esquema, com a recusa de compra sem solicitação. Entrega e recuperação serão comprovadas em F03-C07 a F03-C09.

**Contexto.** A compra responde sem esperar o gateway (R06), mas precisa chegar a um desfecho (R08).

**Problema.** Se o processo cair entre gravar o ingresso e acionar o pagamento, o ingresso fica pendente para sempre e ocupa vaga.

**Alternativas.** Temporizador em memória (perde-se no reinício). Broker externo (mais infraestrutura e o mesmo problema de gravação dupla). Varrer ingressos pendentes (mistura estado público com controle de entrega).

**Decisão.** `PaymentRequested` é gravado em `outbox_events` na transação da compra. Um trigger adiado recusa, no commit, ingresso sem Saga e mensagem.

| Estado | Próximo | Quando |
|---|---|---|
| `pending` | `processing` | Worker reivindica (`FOR UPDATE SKIP LOCKED`), grava `locked_by`, `locked_until` = agora + 15 s e `attempts + 1` |
| `processing` | `processed` | Efeito gravado na mesma transação, com `WHERE locked_by = <eu>` |
| `processing` | `pending` | Falha: `last_error` e `available_at` = agora + min(2^(tentativas − 1), 30) s |
| `processing` | `processing` | Lease vencido: outro worker reivindica |

**Garantia.** Entrega **pelo menos uma vez**. O efeito único vem da idempotência (ADR-006), não da entrega.

**Justificativa.** Usa o banco que já é a autoridade; não há segunda fonte de verdade.

**Consequências.** Não existe descarte: a mensagem com erro é repetida indefinidamente com espera limitada a 30 s, e o health do worker denuncia atraso acima de 60 s. O payload contém só IDs e os 4 dígitos finais.

**Riscos.** Mensagem com defeito permanente repete para sempre. Aceito: é visível e nunca some em silêncio.

**Evidência esperada.** Worker parado, morto, entrega duplicada e lease vencido, no contrato de F03.
