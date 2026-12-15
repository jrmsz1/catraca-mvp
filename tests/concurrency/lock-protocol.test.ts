// Prova o protocolo de locks do ADR-003 diretamente no PostgreSQL.
// NÃO certifica R07: a prova do produto é a rajada HTTP da feature F07, item F07-C09.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { availableSeats, countOccupiedSeats, lockEvent } from '@catraca/api/tickets/occupancy.ts';
import { createMigratedDatabase, insertPublishedEvent, insertTicket } from '../support/db.ts';

let db: Awaited<ReturnType<typeof createMigratedDatabase>>;
before(async () => { db = await createMigratedDatabase(); });
after(() => db.drop());

const occupied = (event: string): Promise<number> => countOccupiedSeats(db.pool, event);

const reserve = (event: string): Promise<boolean> =>
  withTransaction(db.pool, async (client) => {
    const locked = await lockEvent(client, event);
    if (availableSeats(locked!, await countOccupiedSeats(client, event)) <= 0) return false;
    await insertTicket(client, event);
    return true;
  });

test('com lock da linha do evento, 30 reservas simultâneas em 5 vagas vendem exatamente 5 (10 rodadas)', async () => {
  for (let round = 0; round < 10; round++) {
    const event = await insertPublishedEvent(db.pool, 5);
    const results = await Promise.all(Array.from({ length: 30 }, () => reserve(event)));
    assert.equal(results.filter(Boolean).length, 5);
    assert.equal(await occupied(event), 5);
  }
});

test('controle negativo: contar e inserir sem lock vende além da lotação', async () => {
  const event = await insertPublishedEvent(db.pool, 1);
  const [a, b] = await Promise.all([db.pool.connect(), db.pool.connect()]);
  try {
    for (const client of [a, b]) await client.query('BEGIN');
    for (const client of [a, b]) assert.equal(await countOccupiedSeats(client, event), 0);
    for (const client of [a, b]) await insertTicket(client, event);
    for (const client of [a, b]) await client.query('COMMIT');
  } finally {
    a.release();
    b.release();
  }
  assert.equal(await occupied(event), 2);
});
