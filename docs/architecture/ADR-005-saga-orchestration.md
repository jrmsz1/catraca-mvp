# ADR-005: Saga orquestrada por ingresso

**Status.** Aceita no desenho. Comprovadas apenas as transições de ingresso recusadas pelo banco. O orquestrador será comprovado em F03 e F04.

**Contexto.** O desfecho do pagamento chega segundos depois da compra e pode encontrar o evento cancelado.

**Problema.** Coordenar solicitação, desfecho, cancelamento e resposta tardia sem estados contraditórios.

**Alternativas.** Coreografia por eventos (regra espalhada). Framework de Saga (desproporcional). Guardar tudo no status do ingresso (exporia estados internos no contrato público).

**Decisão.** Um process manager em `infrastructure/saga` conduz uma linha de `purchase_sagas` por ingresso.

```mermaid
stateDiagram-v2
  [*] --> requested: compra
  requested --> processing: cobrança registrada
  processing --> approved: aprovado e ingresso pendente
  processing --> declined: recusado e ingresso pendente
  requested --> cancelled: evento cancelado
  processing --> cancelled: evento cancelado
  cancelled --> compensated: aprovação tardia
  approved --> [*]
  declined --> [*]
  compensated --> [*]
  cancelled --> [*]: recusa tardia
```

Mensagem despachada depois do cancelamento: se a Saga já está `cancelled` e não há cobrança registrada, o worker conclui a Saga sem cobrar.

**O que a Saga não faz.**
- Não protege a lotação. Isso é da transação de compra (ADR-003).
- Não executa o cancelamento. Ele é uma transação local de F04, porque todos os dados estão no mesmo banco.
- Não leva ingresso `cancelled` a `refunded`. A compensação de aprovação tardia fica só na Saga, porque R11 reserva `refunded` a quem estava confirmado.

**Justificativa.** A regra fica em um lugar, e o contrato público continua com cinco status.

**Consequências.** `version` aumenta a cada transição, o que permite verificar que uma duplicata não teve efeito.

**Riscos.** Saga e ingresso divergirem. Mitigação: mudam sempre na mesma transação, e o trigger recusa transição impossível.

**Evidência esperada.** F03-C05, F03-C09, F04-C04 e F04-C08.
