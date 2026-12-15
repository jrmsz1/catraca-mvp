import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';

test('health responde 503 quando o banco falha', async () => {
  const query = async () => { throw new Error('banco fora'); };
  const app = buildApp({ pool: { query } as never });
  const response = await app.inject('/api/health');
  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.json(), { status: 'unavailable' });
  await app.close();
});
