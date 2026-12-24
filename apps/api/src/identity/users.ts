import type { UserRole } from '@catraca/contracts';
import { HttpError } from '../http/errors.ts';
import { newId } from '../infrastructure/ids.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { hashPassword, verifyPassword, type PasswordRule } from './secrets.ts';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

/** Único cadastro do produto. O papel é fixo: organizador só nasce na seed (R13). */
export async function registerParticipant(
  pool: Pool,
  input: { name: string; email: string; password: string },
): Promise<User> {
  const { rows } = await pool.query<User>(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'participant')
     ON CONFLICT (email) DO NOTHING RETURNING id, name, email, role`,
    [newId('usr'), input.name, input.email, await hashPassword(input.password)],
  );
  if (!rows[0]) throw new HttpError(409, 'email_taken');
  return rows[0];
}

// Conferido quando o e-mail não existe, para o tempo de resposta não revelar contas.
const UNKNOWN_USER_HASH = await hashPassword('conta inexistente');

export async function authenticate(pool: Pool, email: string, password: string): Promise<User> {
  const { rows } = await pool.query<User & { passwordHash: string; passwordRule: PasswordRule }>(
    'SELECT id, name, email, role, password_hash AS "passwordHash", password_rule AS "passwordRule" FROM users WHERE email = $1',
    [email],
  );
  const found = rows[0];
  const matches = await verifyPassword(password, found?.passwordHash ?? UNKNOWN_USER_HASH, found?.passwordRule ?? 1);
  if (!found || !matches) throw new HttpError(401, 'invalid_credentials');
  return { id: found.id, name: found.name, email: found.email, role: found.role };
}
