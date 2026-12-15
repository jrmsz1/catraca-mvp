import type { Pool } from '@catraca/api/infrastructure/database/pool.ts';
import type { Loop } from './loop.ts';

const STALLED_SECONDS = 60;

export interface WorkerHealth {
  status: 'ok' | 'degraded' | 'unavailable';
  consumers: string[];
  /** Solicitações ou desfechos atrasados há mais de 60 s. Continuam sendo repetidos. */
  stalled?: number;
}

/** 'degraded' ainda é saudável para o Compose: reiniciar o worker não resolve uma mensagem com defeito. */
export async function checkHealth(pool: Pool, loops: Loop[]): Promise<WorkerHealth> {
  const consumers = loops.map((loop) => loop.name);
  if (loops.some((loop) => Date.now() - loop.lastRun() > STALLED_SECONDS * 1000)) return { status: 'unavailable', consumers };
  try {
    const { rows } = await pool.query<{ stalled: number }>(
      `SELECT ((SELECT count(*) FROM outbox_events WHERE status <> 'processed' AND created_at < now() - make_interval(secs => $1))
             + (SELECT count(*) FROM payment_attempts WHERE status = 'scheduled' AND due_at < now() - make_interval(secs => $1)))::int AS stalled`,
      [STALLED_SECONDS],
    );
    const stalled = rows[0]!.stalled;
    return { status: stalled ? 'degraded' : 'ok', consumers, stalled };
  } catch {
    return { status: 'unavailable', consumers };
  }
}
