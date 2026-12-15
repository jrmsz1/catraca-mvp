import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import type { Pool } from './pool.ts';

const MIGRATIONS_DIR = new URL('../../../migrations/', import.meta.url);
const LOCK_KEY = 727_001;

/** Aplica as migrações pendentes em ordem. Migração já aplicada é imutável (checksum). */
export async function migrate(pool: Pool): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const client = await pool.connect();
  const applied: string[] = [];
  let failure: Error | undefined;
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM schema_migrations');
    const known = new Map(rows.map((r) => [r.name, r.checksum]));
    for (const name of files) {
      const sql = await readFile(new URL(name, MIGRATIONS_DIR), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const previous = known.get(name);
      if (previous === checksum) continue;
      if (previous) throw new Error(`Migração já aplicada foi alterada: ${name}`);
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum]);
      await client.query('COMMIT');
      applied.push(name);
    }
    return applied;
  } catch (error) {
    failure = error as Error;
    throw error;
  } finally {
    // Em falha, descarta a conexão: encerra a transação e solta o advisory lock.
    if (!failure) await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    client.release(failure);
  }
}
