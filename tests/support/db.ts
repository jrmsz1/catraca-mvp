import { randomUUID } from 'node:crypto';
import { requireEnv } from '@catraca/api/config.ts';
import { newId } from '@catraca/api/infrastructure/ids.ts';
import { migrate } from '@catraca/api/infrastructure/database/migrate.ts';
import { createPool, type Client, type Pool } from '@catraca/api/infrastructure/database/pool.ts';

/** Banco descartável por arquivo de teste, no mesmo servidor do ambiente de gate. */
export async function createTestDatabase(max = 40): Promise<{ pool: Pool; drop: () => Promise<void> }> {
  const url = new URL(requireEnv('DATABASE_URL'));
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = createPool(url.href, 1);
  await admin.query(`CREATE DATABASE ${name}`);
  url.pathname = `/${name}`;
  const pool = createPool(url.href, max);
  return {
    pool,
    drop: async () => {
      await pool.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

export async function createMigratedDatabase(): ReturnType<typeof createTestDatabase> {
  const database = await createTestDatabase();
  await migrate(database.pool);
  return database;
}

export async function insertPublishedEvent(pool: Pool, capacity: number): Promise<string> {
  const organizer = newId('usr');
  const event = newId('evt');
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Org', $2, 'x', 'organizer')`, [
    organizer, `${organizer}@example.com`,
  ]);
  await pool.query(
    `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status, published_at)
     VALUES ($1, $2, 'Show', 'Bar', now() + interval '30 days', $3, 10000, 'published', now())`,
    [event, organizer, capacity],
  );
  return event;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b % 32]).join('');

/** Insere ingresso e, salvo indicação contrária, a Saga e a mensagem de Outbox exigidas no COMMIT. */
export async function insertTicket(client: Client, eventId: string, withPaymentRequest = true): Promise<string> {
  const ticket = newId('tkt');
  await client.query(
    `INSERT INTO tickets (id, event_id, code, channel, buyer_email, price_cents)
     VALUES ($1, $2, $3, 'partner', 't@example.com', 10000)`,
    [ticket, eventId, randomCode()],
  );
  if (withPaymentRequest) {
    const saga = newId('sag');
    await client.query('INSERT INTO purchase_sagas (id, ticket_id) VALUES ($1, $2)', [saga, ticket]);
    await client.query(
      `INSERT INTO outbox_events (id, aggregate_type, aggregate_id, event_type, payload)
       VALUES ($1, 'purchase_saga', $2, 'PaymentRequested', $3)`,
      [newId('obx'), saga, { ticketId: ticket, sagaId: saga, cardLast4: '0001' }],
    );
  }
  return ticket;
}
