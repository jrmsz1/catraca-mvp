/** Dados dos cenários futuros. Os passos se referem ao "Fluxo do avaliador" em docs/brief.md. */
export const CARDS = {
  approvedFast: '4000000000000001',
  declinedFast: '4000000000000002',
  approvedSlow: '4000000000000003',
  declinedSlow: '4000000000000004',
  declinedOther: '4000000000009999',
  invalid: '123',
} as const;

export const EVALUATOR_EVENTS = {
  E1: { name: 'E1', capacity: 2, priceCents: 10_000 }, // passos 2 a 11
  E2: { name: 'E2', capacity: 1, priceCents: 2_000 }, // passo 11
  E3: { name: 'E3', capacity: 5, priceCents: 5_000 }, // passos 12 a 14
  E4: { name: 'E4', capacity: 5, priceCents: 1_000 }, // passo 15, primeira rodada
  E5: { name: 'E5', capacity: 5, priceCents: 1_000 }, // passo 15, segunda rodada
} as const;

export const BURST = { requests: 30, accepted: 5, soldOut: 25 } as const;
