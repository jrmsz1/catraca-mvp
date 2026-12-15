import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableSeats } from '../src/tickets/occupancy.ts';

test('vagas disponíveis seguem R05 e são zero em evento cancelado', () => {
  assert.equal(availableSeats({ status: 'published', capacity: 5 }, 2), 3);
  assert.equal(availableSeats({ status: 'published', capacity: 5 }, 5), 0);
  assert.equal(availableSeats({ status: 'cancelled', capacity: 5 }, 0), 0);
});
