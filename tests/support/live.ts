// Cliente do ambiente Compose em execução: endereço público, worker real e gateway no modo padrão.
import { setTimeout } from 'node:timers/promises';
import { requireEnv } from '@catraca/api/config.ts';
import { createPool } from '@catraca/api/infrastructure/database/pool.ts';
import { SEED_USERS } from '@catraca/api/seed.ts';
import { Session } from './http.ts';

export const livePool = () => createPool(requireEnv('DATABASE_URL'), 2);

export async function liveLogin(index: 0 | 1 | 2): Promise<Session> {
  const session = new Session(requireEnv('WEB_URL'));
  const { email, password } = SEED_USERS[index]!;
  const { status } = await session.call('POST', '/api/auth/login', { email, password });
  if (status !== 200) throw new Error(`login falhou: ${status}`);
  return session;
}

export const statusOf = async (buyer: Session, ticketId: string): Promise<string> =>
  (await buyer.call('GET', '/api/me/tickets')).body.find((t: { ticketId: string }) => t.ticketId === ticketId).status;

/** Espera o ingresso sair de pendente e devolve o status e os segundos desde `since`. */
export async function waitOutcome(buyer: Session, ticketId: string, since: number, limitSeconds: number) {
  for (;;) {
    const status = await statusOf(buyer, ticketId);
    const seconds = (Date.now() - since) / 1000;
    if (status !== 'pending' || seconds > limitSeconds) return { status, seconds };
    await setTimeout(100);
  }
}
