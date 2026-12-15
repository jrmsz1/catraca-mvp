import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SEED_PARTNER, SEED_USERS } from '@catraca/api/seed.ts';

const PATTERNS: Record<string, RegExp> = {
  'chave privada': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'chave de pagamento': /\b[sr]k_(live|test)_[A-Za-z0-9]{10,}/,
  'token do GitHub': /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/,
  'chave AWS': /\bAKIA[0-9A-Z]{16}\b/,
  'chave de IA': /\bsk-[A-Za-z0-9_-]{20,}/,
  JWT: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\./,
};

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (['node_modules', 'dist', '.git', '.worktrees'].includes(e.name)) return [];
    const path = join(dir, e.name);
    return e.isDirectory() ? files(path) : [path];
  });
}

test('nenhum arquivo contém segredo com formato conhecido', () => {
  const found = files('.').flatMap((path) => {
    const text = readFileSync(path, 'utf8');
    return Object.entries(PATTERNS).filter(([, p]) => p.test(text)).map(([kind]) => `${path}: ${kind}`);
  });
  assert.deepEqual(found, []);
});

test('README documenta exatamente as credenciais da seed', () => {
  const readme = readFileSync('README.md', 'utf8');
  for (const { email, password } of SEED_USERS) assert.ok(readme.includes(`\`${email}\` | \`${password}\``), email);
  assert.ok(readme.includes(`\`${SEED_PARTNER.apiKey}\``));
});
