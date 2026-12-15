import { randomInt } from 'node:crypto';
import { GATEWAY_DEFAULT_SCENARIO, GATEWAY_SCENARIOS, type PaymentOutcome } from '@catraca/contracts';

export interface PlannedCharge {
  outcome: PaymentOutcome;
  latencyMs: number;
}

/** Trocar o gateway só é possível por parâmetro, em teste: não há configuração que acelere o produto. */
export type Gateway = (cardLast4: string) => PlannedCharge;

/** Registra a cobrança e diz quando a resposta chegará. Não espera: quem espera é `due_at`, no banco (ADR-007). */
export const fakeGateway = (cardLast4: string, draw: (min: number, maxExclusive: number) => number = randomInt): PlannedCharge => {
  const { outcome, drawMs } = GATEWAY_SCENARIOS[cardLast4] ?? GATEWAY_DEFAULT_SCENARIO;
  return { outcome, latencyMs: draw(drawMs[0], drawMs[1] + 1) };
};
