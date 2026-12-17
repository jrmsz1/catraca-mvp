import { lockOwnedEvent } from '../events/repository.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { withTransaction } from '../infrastructure/database/transaction.ts';
import { getTicketViewByCode } from '../tickets/views.ts';
import { decideCheckin, type CheckinDecision } from './decide.ts';

/**
 * R10. Compra, pagamento, cancelamento e check-in começam pelo lock do evento: a leitura do ingresso,
 * em comando separado e depois dele, já é a atual (ADR-003). `code` chega normalizado.
 */
export function checkInTicket(pool: Pool, organizerId: string, eventId: string, code: string): Promise<CheckinDecision> {
  return withTransaction(pool, async (client) => {
    const event = await lockOwnedEvent(client, organizerId, eventId);
    // Nenhum código tem caractere nulo, que o PostgreSQL recusaria como texto: é só um código que não existe.
    const ticket = code.includes('\0') ? null : await getTicketViewByCode(client, code);
    const decision = decideCheckin(event, ticket);
    if (decision.code === 'admitted') {
      const { rowCount } = await client.query(
        `UPDATE tickets SET checked_in_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`,
        [ticket!.ticketId],
      );
      // Segunda barreira: sem a escrita, ninguém entra.
      if (rowCount !== 1) throw new Error(`check-in não registrado para ${ticket!.ticketId}`);
    }
    return decision;
  });
}
