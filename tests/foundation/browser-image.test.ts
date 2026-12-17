import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('a imagem do navegador tem a mesma versão, fixa, do pacote do Playwright, e só serve a testes', () => {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).devDependencies['@playwright/test'];
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const dockerfile = readFileSync('Dockerfile', 'utf8');
  assert.ok(dockerfile.includes(`FROM mcr.microsoft.com/playwright:v${version}-noble AS browser`));
  assert.equal(dockerfile.match(/playwright:/g)!.length, 1);
  assert.match(readFileSync('compose.yaml', 'utf8'), /\n {2}browser:\n {4}profiles: \[gate\]\n/);
});
