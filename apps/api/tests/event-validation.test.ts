import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertFuture, parseEventPatch, parseNewEvent } from '../src/events/validation.ts';

const invalid = { statusCode: 422, code: 'invalid_request' };
const valid = { name: 'Show', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 1, priceCents: 1 };

test('evento novo exige os cinco campos e ignora os demais', () => {
  assert.deepEqual(parseNewEvent({ ...valid, name: ' Show ', status: 'published', organizerId: 'x' }), {
    ...valid, startsAt: new Date('2030-01-16T00:00:00Z'),
  });
  for (const field of Object.keys(valid)) assert.throws(() => parseNewEvent({ ...valid, [field]: undefined }), invalid, field);
});

test('edição aceita qualquer subconjunto, mas nulo não é ausência', () => {
  assert.deepEqual(parseEventPatch({}), {});
  assert.deepEqual(parseEventPatch({ capacity: 7 }), { capacity: 7 });
  for (const field of Object.keys(valid)) assert.throws(() => parseEventPatch({ [field]: null }), invalid, field);
});

test('lotação e preço são inteiros a partir de 1, dentro do limite do banco', () => {
  for (const field of ['capacity', 'priceCents']) {
    assert.deepEqual(parseEventPatch({ [field]: 2_147_483_647 }), { [field]: 2_147_483_647 });
    for (const value of [0, -1, 1.5, NaN, Infinity, '1', 2_147_483_648]) {
      assert.throws(() => parseEventPatch({ [field]: value }), invalid, `${field}=${value}`);
    }
  }
});

test('início exige ISO 8601 com offset e data que exista no calendário', () => {
  for (const startsAt of ['2030-01-15T21:00Z', '2030-01-15T21:00:00.5+05:30', '2028-02-29T10:00:00Z']) {
    assert.ok(parseEventPatch({ startsAt }).startsAt instanceof Date, startsAt);
  }
  for (const startsAt of [
    '2030-01-15', '2030-01-15T21:00:00', '15/01/2030', '2030-02-29T10:00:00Z', '2030-04-31T10:00:00Z', '2030-13-01T10:00:00Z',
    '2030-00-10T10:00:00Z', '2030-01-00T10:00:00Z', '2030-01-15T25:00:00Z', '2030-01-15T21:60:00Z', '9999-12-31T23:30:00-12:00', 1_900_000_000_000,
  ]) {
    assert.throws(() => parseEventPatch({ startsAt }), invalid, String(startsAt));
  }
});

test('início precisa estar no futuro (R01)', () => {
  assert.doesNotThrow(() => assertFuture(new Date(Date.now() + 60_000)));
  assert.throws(() => assertFuture(new Date(Date.now() - 1)), invalid);
  assert.throws(() => parseNewEvent({ ...valid, startsAt: '2020-01-15T21:00:00-03:00' }), invalid);
});
