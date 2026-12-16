import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENT_STATUSES, TICKET_STATUSES, type TicketStatus, type TicketView } from '@catraca/contracts';
import { decideCheckin } from '../src/checkin/decide.ts';

const ticket = (eventId: string, status: TicketStatus, checkedIn: boolean): TicketView =>
  ({ ticketId: 'tkt_1', code: 'ABCDEFGH', eventId, status, checkedIn });

const INVALID = { code: 'invalid_for_event', message: 'Ingresso inválido para este evento' };
const CANCELLED = { code: 'event_cancelled', message: 'Evento cancelado' };
const NOT_CONFIRMED = { code: 'not_confirmed', message: 'Ingresso não confirmado' };
const USED = { code: 'already_used', message: 'Ingresso já utilizado' };
const ADMITTED = { code: 'admitted', message: 'Entrada liberada' };

test('código inexistente ou de outro evento vence qualquer outra situação', () => {
  for (const eventStatus of EVENT_STATUSES) {
    const event = { id: 'evt_1', status: eventStatus };
    assert.deepEqual(decideCheckin(event, null), INVALID);
    for (const status of TICKET_STATUSES) {
      for (const used of [false, true]) {
        assert.deepEqual(decideCheckin(event, ticket('evt_2', status, used)), INVALID, `${eventStatus} ${status} ${used}`);
      }
    }
  }
});

test('evento cancelado vence o status do ingresso e o uso anterior', () => {
  for (const status of TICKET_STATUSES) {
    for (const used of [false, true]) {
      assert.deepEqual(decideCheckin({ id: 'evt_1', status: 'cancelled' }, ticket('evt_1', status, used)), CANCELLED, `${status} ${used}`);
    }
  }
});

test('em evento ativo, só o confirmado ainda não utilizado entra', () => {
  const expected: Record<TicketStatus, [unused: object, used: object]> = {
    pending: [NOT_CONFIRMED, NOT_CONFIRMED],
    confirmed: [ADMITTED, USED],
    declined: [NOT_CONFIRMED, NOT_CONFIRMED],
    cancelled: [NOT_CONFIRMED, NOT_CONFIRMED],
    refunded: [NOT_CONFIRMED, NOT_CONFIRMED],
  };
  const event = { id: 'evt_1', status: 'published' } as const;
  for (const status of TICKET_STATUSES) {
    const decisions = [false, true].map((used) => decideCheckin(event, ticket('evt_1', status, used)));
    assert.deepEqual(decisions, expected[status], status);
  }
});
