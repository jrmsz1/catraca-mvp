import { setTimeout } from 'node:timers/promises';
import type { Pool } from '@catraca/api/infrastructure/database/pool.ts';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { lockEvent } from '@catraca/api/tickets/occupancy.ts';

/**
 * Enfileira operações no lock do evento, na ordem dada, e então libera a fila. A barreira é o próprio
 * PostgreSQL: cada operação só é disparada quando a anterior já está esperando. Exige banco exclusivo do teste.
 */
export async function inLockOrder<T extends unknown[]>(pool: Pool, eventId: string, operations: { [K in keyof T]: () => Promise<T[K]> }): Promise<T> {
  const running: Promise<unknown>[] = [];
  await withTransaction(pool, async (holder) => {
    await lockEvent(holder, eventId);
    for (const [index, start] of (operations as Array<() => Promise<unknown>>).entries()) {
      const operation = start();
      operation.catch(() => {}); // o erro é entregue no Promise.all final
      running.push(operation);
      for (let attempt = 0; ; attempt++) {
        const { rows } = await pool.query(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
        if (rows[0].waiting === index + 1) break;
        if (attempt > 400) throw new Error(`operação ${index + 1} não chegou à fila do lock`);
        await setTimeout(5);
      }
    }
  });
  return (await Promise.all(running)) as T;
}
