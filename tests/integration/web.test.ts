// A página servida pelo nginx do ambiente Compose em execução.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requireEnv } from '@catraca/api/config.ts';

const get = (path: string) => fetch(requireEnv('WEB_URL') + path, { redirect: 'manual' });

test('qualquer endereço do produto, aberto diretamente, devolve a página, sem versão antiga em cache', async () => {
  const index = await (await get('/')).text();
  assert.match(index, /<div id="app"><\/div>/);
  for (const path of ['/', '/eventos/evt_x', '/entrar', '/cadastro', '/meus-ingressos', '/organizador', '/organizador/eventos/evt_x']) {
    const response = await get(path);
    assert.deepEqual([response.status, await response.text()], [200, index], path);
    assert.match(response.headers.get('content-type')!, /^text\/html/);
    assert.equal(response.headers.get('cache-control'), 'no-cache');
  }
});

test('arquivo da página que não existe responde 404, e os que existem podem ficar em cache', async () => {
  assert.equal((await get('/assets/inexistente.js')).status, 404);
  const script = /\/assets\/[^"]+\.js/.exec(await (await get('/')).text())![0];
  const response = await get(script);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type')!, /javascript/);
  assert.match(response.headers.get('cache-control')!, /max-age=31536000/);
});

test('endereço da API nunca cai na página: /api e rotas inexistentes respondem 404 em JSON', async () => {
  for (const path of ['/api', '/api/', '/api/inexistente', '/api/partner', '/api/organizer']) {
    const response = await get(path);
    assert.deepEqual([response.status, await response.json()], [404, { error: 'not_found' }], path);
  }
});
