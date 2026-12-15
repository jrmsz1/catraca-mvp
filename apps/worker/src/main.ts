import { createServer } from 'node:http';
import { requireEnv } from '@catraca/api/config.ts';
import { createPool } from '@catraca/api/infrastructure/database/pool.ts';
import { checkHealth } from './health.ts';
import { startPaymentWorker } from './payment-worker.ts';

// Espera limitada por lock: um evento travado por mais de 2 s volta à fila em vez de prender o laço.
const pool = createPool(requireEnv('DATABASE_URL'), 22, 2_000);
const loops = startPaymentWorker(pool);

const server = createServer(async (_request, response) => {
  const health = await checkHealth(pool, loops);
  response.writeHead(health.status === 'unavailable' ? 503 : 200, { 'content-type': 'application/json' });
  response.end(JSON.stringify(health));
});
server.listen(3001, '0.0.0.0', () => console.log('worker pronto:', loops.map((loop) => loop.name).join(', ')));

async function shutdown(): Promise<void> {
  server.close();
  server.closeAllConnections();
  await Promise.all(loops.map((loop) => loop.stop()));
  await pool.end();
  process.exit(0);
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void shutdown());
