import { CHECKIN_OUTCOMES, type CheckinOutcome, type EventStatus, type TicketView } from '@catraca/contracts';

export type CheckinDecision = (typeof CHECKIN_OUTCOMES)[number];

/** R10: a primeira situação verdadeira, na ordem de CHECKIN_OUTCOMES, decide. `ticket` nulo é código inexistente. */
export function decideCheckin(event: { id: string; status: EventStatus }, ticket: TicketView | null): CheckinDecision {
  const applies: Record<CheckinOutcome, boolean> = {
    invalid_for_event: ticket?.eventId !== event.id,
    event_cancelled: event.status === 'cancelled',
    not_confirmed: ticket?.status !== 'confirmed',
    already_used: ticket?.checkedIn === true,
    admitted: true,
  };
  return CHECKIN_OUTCOMES.find(({ code }) => applies[code])!;
}
