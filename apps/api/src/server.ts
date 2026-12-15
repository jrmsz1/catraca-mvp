import { buildApp } from './app.ts';
import { requireEnv } from './config.ts';
import { createPool } from './infrastructure/database/pool.ts';

const pool = createPool(requireEnv('DATABASE_URL'));
const app = buildApp({ pool, logger: true });
app.addHook('onClose', async () => pool.end());
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
await app.listen({ host: '0.0.0.0', port: 3000 });
