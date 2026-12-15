# ADR-007: Worker de pagamentos e gateway simulado

**Status.** Aceita e comprovada em F03-C04, F03-C05 e F03-C08.

**Contexto.** O gateway responde em 2 a 5 s ou 30 a 40 s, conforme o cartão. O fluxo exige confirmação em até 5 s com final 0001.

**Problema.** Esperar sem prender recursos e sem perder a espera em um reinício.

**Alternativas.** `setTimeout` por pagamento (perde-se no reinício). Manter o lease durante a espera (confunde lentidão legítima com falha). Gateway como serviço HTTP à parte (mais um container sem ganho).

**Decisão.** Dois laços independentes no worker, com intervalo de 200 ms:
1. **Despacho**: lê a Outbox, chama o gateway simulado e grava `payment_attempts` com `due_at`.
2. **Desfecho**: processa tentativas com `available_at <= now()`, até 10 em paralelo.

A espera é uma linha no banco. Mil pagamentos lentos não ocupam nenhuma vaga de execução.

| Final | Desfecho | Faixa do enunciado | Sorteio |
|---|---|---|---|
| 0001 | aprovado | 2–5 s | 2–4 s |
| 0002 | recusado | 2–5 s | 2–4 s |
| 0003 | aprovado | 30–40 s | 30–38 s |
| 0004 | recusado | 30–40 s | 30–38 s |
| outros | recusado | 2–5 s | 2–4 s |

A margem de 1 a 2 s cobre o intervalo dos laços e mantém o total dentro da faixa.

**Falha no desfecho.** `attempts + 1`, `last_error` e `available_at` adiado com espera exponencial até 30 s. `due_at` não muda.

**Trabalho bloqueado.** Nenhuma tentativa é infinita em silêncio:
- *Identificação*: `attempts` e `last_error` em cada linha, log por falha, e `stalled` no health do worker para atraso acima de 60 s.
- *Após cancelamento*: a Saga cancelada sem cobrança é concluída no primeiro despacho, sem acionar o gateway, mesmo que o payload tenha defeito. Com cobrança em andamento, resta um único desfecho, que só registra o resultado e a compensação.
- *Falha técnica*: nunca vira `declined`. O ingresso segue `pending`, ou no estado em que o cancelamento o deixou, e o item é repetido com espera de até 30 s.

**Testes rápidos.** A latência é parâmetro da função do gateway e só muda em teste automatizado. Não existe variável de ambiente para isso, portanto o modo padrão não pode ficar acelerado por engano.

**Justificativa.** O reinício não exige recuperação especial: o laço lê o que venceu.

**Consequências.** Encerramento limpo: parar de reivindicar, terminar as transações em curso e sair.

**Riscos.** Relógio do worker diferente do banco. Mitigação: `due_at` e comparações usam `now()` do PostgreSQL.

**Evidência esperada.** F03-C04, F03-C05 e F03-C08.
