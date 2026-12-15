import pg from 'pg';

export type Pool = pg.Pool;
export type Client = pg.PoolClient;

export function createPool(connectionString: string, max = 20): Pool {
  const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis: 5_000 });
  // Sem este handler, a queda de uma conexão ociosa derruba o processo.
  pool.on('error', (error) => console.error('conexão ociosa do pool falhou:', error.message));
  return pool;
}
