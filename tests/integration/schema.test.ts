import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { EVENT_STATUSES, EVENT_TRANSITIONS, TICKET_STATUSES, TICKET_TRANSITIONS } from '@catraca/contracts';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { createMigratedDatabase, insertPublishedEvent, insertTicket } from '../support/db.ts';

let db: Awaited<ReturnType<typeof createMigratedDatabase>>;
before(async () => { db = await createMigratedDatabase(); });
after(() => db.drop());

const violatesCheck = { code: '23514' };

async function ticketIn(status: string): Promise<string> {
  const event = await insertPublishedEvent(db.pool, 5);
  const id = await withTransaction(db.pool, (c) => insertTicket(c, event));
  if (status === 'refunded') await db.pool.query(`UPDATE tickets SET status = 'confirmed' WHERE id = $1`, [id]);
  if (status !== 'pending') await db.pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [id, status]);
  return id;
}

test('ingresso: o banco aceita exatamente as transições do contrato', async () => {
  for (const from of TICKET_STATUSES) {
    for (const to of TICKET_STATUSES) {
      if (from === to) continue;
      const change = db.pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [await ticketIn(from), to]);
      if (TICKET_TRANSITIONS[from].includes(to)) await assert.doesNotReject(change, `${from} -> ${to}`);
      else await assert.rejects(change, violatesCheck, `${from} -> ${to}`);
    }
  }
});

test('evento: o banco aceita exatamente as transições do contrato (R11)', async () => {
  const set = (id: string, status: string) =>
    db.pool.query(
      `UPDATE events SET status = $2::text,
         published_at = CASE WHEN $2::text = 'draft' THEN NULL ELSE now() END,
         cancelled_at = CASE WHEN $2::text = 'cancelled' THEN now() END WHERE id = $1`,
      [id, status],
    );
  for (const from of EVENT_STATUSES) {
    for (const to of EVENT_STATUSES) {
      if (from === to) continue;
      const { rows } = await db.pool.query(
        `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status, published_at, cancelled_at)
         SELECT 'evt_' || gen_random_uuid(), organizer_id, name, venue, starts_at, 1, 1, $2::text,
                CASE WHEN $2::text <> 'draft' THEN now() END, CASE WHEN $2::text = 'cancelled' THEN now() END
         FROM events WHERE id = $1 RETURNING id`,
        [await insertPublishedEvent(db.pool, 1), from],
      );
      const change = set(rows[0].id, to);
      if (EVENT_TRANSITIONS[from].includes(to)) await assert.doesNotReject(change, `${from} -> ${to}`);
      else await assert.rejects(change, violatesCheck, `${from} -> ${to}`);
    }
  }
});

test('evento cancelado não aceita edição (R11)', async () => {
  const event = await insertPublishedEvent(db.pool, 5);
  await db.pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [event]);
  await assert.rejects(db.pool.query(`UPDATE events SET name = 'x' WHERE id = $1`, [event]), violatesCheck);
});

test('lotação e preço precisam ser positivos (R01)', async () => {
  const event = await insertPublishedEvent(db.pool, 1);
  await assert.rejects(db.pool.query('UPDATE events SET capacity = 0 WHERE id = $1', [event]), violatesCheck);
  await assert.rejects(db.pool.query('UPDATE events SET price_cents = 0 WHERE id = $1', [event]), violatesCheck);
});

test('preço pago é imutável e check-in só vale uma vez, e só em confirmado', async () => {
  const pending = await ticketIn('pending');
  await assert.rejects(db.pool.query('UPDATE tickets SET price_cents = 1 WHERE id = $1', [pending]), violatesCheck);
  const checkIn = 'UPDATE tickets SET checked_in_at = clock_timestamp() WHERE id = $1';
  for (const id of [pending, await ticketIn('declined'), await ticketIn('cancelled'), await ticketIn('refunded')]) {
    await assert.rejects(db.pool.query(checkIn, [id]), violatesCheck);
  }
  const confirmed = await ticketIn('confirmed');
  await db.pool.query(checkIn, [confirmed]);
  await assert.rejects(db.pool.query(checkIn, [confirmed]), violatesCheck);
  await db.pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [confirmed]);
  const { rows } = await db.pool.query('SELECT checked_in_at IS NOT NULL AS kept FROM tickets WHERE id = $1', [confirmed]);
  assert.equal(rows[0].kept, true, 'estorno preserva o histórico de check-in');
});

test('compra sem Saga e Outbox é desfeita no COMMIT', async () => {
  const event = await insertPublishedEvent(db.pool, 5);
  await assert.rejects(withTransaction(db.pool, (c) => insertTicket(c, event, false)), violatesCheck);
  const { rows } = await db.pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [event]);
  assert.equal(rows[0].n, 0);
});

test('a mesma solicitação de pagamento não entra duas vezes e nunca leva o número do cartão', async () => {
  const insert = (saga: string, payload: object) =>
    db.pool.query(
      `INSERT INTO outbox_events (id, aggregate_type, aggregate_id, event_type, payload)
       VALUES (gen_random_uuid()::text, 'purchase_saga', $1, 'PaymentRequested', $2)`,
      [saga, payload],
    );
  await insert('sag_x', { cardLast4: '0001' });
  await assert.rejects(insert('sag_x', { cardLast4: '0001' }), { code: '23505' });
  await assert.rejects(insert('sag_y', { cardNumber: '0000' }), violatesCheck);
});
