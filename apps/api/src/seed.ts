import type { UserRole } from '@catraca/contracts';
import { hashPassword, hashToken } from './identity/secrets.ts';
import { newId } from './infrastructure/ids.ts';
import type { Pool } from './infrastructure/database/pool.ts';

/** Credenciais exclusivamente locais, documentadas no README. */
export const SEED_USERS: ReadonlyArray<{ name: string; email: string; password: string; role: UserRole }> = [
  { name: 'Organizador A', email: 'organizador-a@catraca.local', password: 'organizador-a-123', role: 'organizer' },
  { name: 'Organizador B', email: 'organizador-b@catraca.local', password: 'organizador-b-123', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.local', password: 'participante-123', role: 'participant' },
];
export const SEED_PARTNER = { name: 'Parceiro local', apiKey: 'catraca-parceiro-local' } as const;

/** Idempotente: só insere o que falta e nunca sobrescreve registro existente. */
export async function seed(pool: Pool): Promise<{ users: number; partnerKeys: number }> {
  let users = 0;
  for (const user of SEED_USERS) {
    const result = await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [newId('usr'), user.name, user.email, await hashPassword(user.password), user.role],
    );
    users += result.rowCount ?? 0;
  }
  const key = await pool.query(
    `INSERT INTO partner_api_keys (id, name, key_hash) VALUES ($1, $2, $3) ON CONFLICT (key_hash) DO NOTHING`,
    [newId('key'), SEED_PARTNER.name, hashToken(SEED_PARTNER.apiKey)],
  );
  return { users, partnerKeys: key.rowCount ?? 0 };
}
