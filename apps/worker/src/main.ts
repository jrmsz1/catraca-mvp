// Fundação: o worker prova conectividade e ciclo de vida. Ele ainda NÃO consome a Outbox;
// o consumidor e a Saga são entregues por F03 (docs/features/F03).
import { createServer } from 'node:http';
import { requireEnv } from '@catraca/api/config.ts';
import { createPool } from '@catraca/api/infrastructure/database/pool.ts';

const pool = createPool(requireEnv('DATABASE_URL'), 5);

const server = createServer(async (_request, response) => {
  const healthy = await pool.query('SELECT 1 FROM outbox_events LIMIT 1').then(() => true, () => false);
  response.writeHead(healthy ? 200 : 503, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ status: healthy ? 'ok' : 'unavailable', consumers: [] }));
});
server.listen(3001, '0.0.0.0', () => console.log('worker pronto; nenhum consumidor registrado'));

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => server.close(() => void pool.end().then(() => process.exit(0))));
}
