import assert from 'node:assert/strict';
import type { DashboardView } from '@catraca/contracts';
import type { Session } from './http.ts';

export async function dashboard(organizer: Session, eventId: string): Promise<DashboardView> {
  const { status, body } = await organizer.call('GET', `/api/organizer/events/${eventId}/dashboard`);
  assert.equal(status, 200, JSON.stringify(body));
  return body;
}

/** Na ordem do enunciado: confirmados, pendentes, check-ins, vagas disponíveis, receita em centavos, estornados. */
export const view = (confirmed: number, pending: number, checkedIn: number, availableSeats: number, revenueCents: number, refunded: number): DashboardView =>
  ({ confirmed, pending, checkedIn, availableSeats, revenueCents, refunded });
