# GATE06: Dashboard (F06) e reparo de F05

**Situação.** Executado em 2026-12-16, só localmente. Nenhum push e nenhum PR.
**Entrada.** `19980d4`, a main publicada no fechamento do [GATE05](GATE05.md).

## Reparo de F05

Código de check-in com caractere nulo respondia 422. A [spec](../features/F05/spec.md) reserva 422 para código ausente, vazio ou que não seja texto; um texto que não corresponde a ingresso é R10, `Ingresso inválido para este evento`. Corrigido em `6f18bd0`, com teste que falha sem a correção. Reavaliação: [rodada 02, PASS](../features/F05/evaluations/2026-12-16-02.md).

## F06

| Decisão | Motivo |
|---|---|
| Um único comando SQL, com evento e ingressos, em `apps/api/src/dashboard/get-dashboard.ts` | Em READ COMMITTED o snapshot é por comando: os seis números são sempre do mesmo instante, sem lock e sem transação longa |
| Vagas por `occupiedSeatsSql` e `availableSeats`, da fundação | Uma só definição de R05 |
| Receita pela soma de `tickets.price_cents` dos confirmados, em centavos inteiros | Preço pago, nunca o atual |
| Sem cache, contador, projeção nem índice novo | Com 3.000 ingressos, a mediana por HTTP ficou em cerca de 2 ms |

Avaliação: [rodada 01, PASS](../features/F06/evaluations/2026-12-16-01.md) no commit `7f8249e`. Depois dela, só um teste mudou: se o painel passar a esperar um lock, ele falha em vez de travar o gate.

**Observação de leitura.** Spec e PRD citam `getOwnedEvent` como dependência de F06. A posse é conferida na própria consulta, com o mesmo resultado, porque a spec também exige um único comando SQL.

## Critérios

XF-12, XF-13, XF-14, XF-15, XF-16 e XF-28 verificados. F06 fica em `implemented-awaiting-integration` por XF-26, que compara a tela com a API e é de F08.

## Limitações conhecidas

- Senha correta seguida de caractere nulo é aceita no login (F01). Exige conhecer a senha. Anterior a este gate.
- Com dezenas de milhares de requisições por minuto sem pausa, o nginx esgota as portas de saída, porque abre uma conexão por requisição, e responde 503. A API não falhou. Anterior a este gate.
- `GET /api` sem barra responde 301 em HTML. Registrado no GATE05.

## Certificação

Clone limpo de `92e61fc`: subida, seed repetida, 109 verificações entre features, cenários E1 e E3 por HTTP com o gateway no modo padrão, `gate.sh` com saída 0, descida e nova subida com dados preservados. Resultado: PASS.

Próximo: [GATE07](GATE07.md).
