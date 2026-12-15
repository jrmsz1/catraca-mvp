// Processo de uma execução: migra e semeia antes de API e worker iniciarem.
import { requireEnv } from './config.ts';
import { migrate } from './infrastructure/database/migrate.ts';
import { createPool } from './infrastructure/database/pool.ts';
import { seed } from './seed.ts';

const pool = createPool(requireEnv('DATABASE_URL'), 2);
try {
  console.log('migrações aplicadas:', await migrate(pool));
  console.log('registros semeados:', await seed(pool));
} finally {
  await pool.end();
}
