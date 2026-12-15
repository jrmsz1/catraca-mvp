import { randomBytes } from 'node:crypto';
import type { Pool } from '../infrastructure/database/pool.ts';
import { hashToken } from './secrets.ts';
import type { User } from './users.ts';

const COOKIE = 'catraca_session';
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** Devolve o token; o banco guarda apenas o hash. */
export async function openSession(pool: Pool, userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hashToken(token), userId, MAX_AGE_SECONDS],
  );
  return token;
}

export async function findSessionUser(pool: Pool, token: string): Promise<User | null> {
  const { rows } = await pool.query<User>(
    `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

export async function closeSession(pool: Pool, token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

export function readSessionToken(cookieHeader: string | undefined): string | null {
  for (const pair of (cookieHeader ?? '').split(';')) {
    const [name, value] = pair.trim().split('=');
    if (name === COOKIE && value) return value;
  }
  return null;
}

// Sem "Secure": o produto roda apenas em HTTP local.
const cookie = (value: string, maxAge: number): string =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
export const sessionCookie = (token: string): string => cookie(token, MAX_AGE_SECONDS);
export const expiredSessionCookie = (): string => cookie('', 0);
