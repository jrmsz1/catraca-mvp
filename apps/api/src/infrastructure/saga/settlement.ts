import type { EventStatus, PaymentOutcome, SagaState, TicketStatus } from '@catraca/contracts';

export interface Settlement {
  ticket: TicketStatus;
  saga: SagaState;
}

/**
 * O que o desfecho do gateway produz. Só ingresso pendente muda; em evento cancelado ele nunca confirma.
 * Aprovação que encontra o ingresso cancelado é compensada na Saga, e o ingresso continua cancelado (R11).
 */
export function decideSettlement(event: EventStatus, ticket: TicketStatus, outcome: PaymentOutcome): Settlement {
  const result = ticket !== 'pending' ? ticket : event === 'cancelled' ? 'cancelled' : outcome === 'approved' ? 'confirmed' : 'declined';
  switch (result) {
    case 'cancelled':
      return { ticket: result, saga: outcome === 'approved' ? 'compensated' : 'cancelled' };
    case 'declined':
      return { ticket: result, saga: 'declined' };
    default:
      return { ticket: result, saga: 'approved' };
  }
}
