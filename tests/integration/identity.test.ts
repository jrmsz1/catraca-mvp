import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { connect, type AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import Fastify from 'fastify';
import { buildApp } from '@catraca/api/app.ts';
import { installErrorHandling } from '@catraca/api/http/errors.ts';
import { createGuards, sessionUser } from '@catraca/api/identity/guards.ts';
import { seed } from '@catraca/api/seed.ts';
import { startApi } from '../support/http.ts';

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());

let sequence = 0;
const person = (extra: object = {}) => ({
  name: 'Ana', email: `ana-${++sequence}@example.com`, password: 'senha-forte-1', ...extra,
});
const invalid = { error: 'invalid_request' };

test('cadastro válido cria participante autenticado e não devolve senha (AC-F01-01)', async () => {
  const session = api.anonymous();
  const input = person({ name: '  Ana Maria ', email: ' Ana.Maria@Example.com ' });
  const created = await session.call('POST', '/api/auth/signup', input);
  assert.equal(created.status, 201);
  assert.deepEqual(Object.keys(created.body).sort(), ['email', 'id', 'name', 'role']);
  assert.deepEqual([created.body.name, created.body.email, created.body.role], ['Ana Maria', 'ana.maria@example.com', 'participant']);
  assert.deepEqual((await session.call('GET', '/api/auth/me')).body, created.body);
});

test('dados de cadastro inválidos respondem 422 e nada é criado', async () => {
  const count = async () => (await api.pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n;
  const initial = await count();
  const bodies: unknown[] = [
    person({ email: 'sem-arroba' }), person({ email: 'a@b' }), person({ email: 'a b@example.com' }), person({ email: undefined }),
    person({ name: '   ' }), person({ name: undefined }), person({ name: 1 }), person({ name: 'nulo\u0000' }),
    person({ password: 'curta12' }), person({ password: undefined }), person({ password: 12345678 }),
    '{quebrado', '[]', 'null', '',
  ];
  for (const body of bodies) {
    const response = await api.anonymous().call('POST', '/api/auth/signup', body);
    assert.deepEqual([response.status, response.body], [422, invalid], JSON.stringify(body));
    assert.equal(response.headers.get('set-cookie'), null);
  }
  assert.equal(await count(), initial);
});

test('e-mail repetido é recusado, mesmo com caixa diferente e em cadastros simultâneos (AC-F01-02)', async () => {
  const input = person();
  const results = await Promise.all(Array.from({ length: 8 }, () => api.anonymous().call('POST', '/api/auth/signup', input)));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.ok(results.filter((r) => r.status !== 201).every((r) => r.status === 409 && r.body.error === 'email_taken'));
  const upper = await api.anonymous().call('POST', '/api/auth/signup', { ...input, email: input.email.toUpperCase() });
  assert.equal(upper.status, 409);
});

test('cadastro nunca cria organizador, qualquer que seja o corpo (AC-F01-02)', async () => {
  for (const extra of [{ role: 'organizer' }, { role: ['organizer'] }, { user: { role: 'organizer' } }, { id: 'usr_x', role: 'organizer' }]) {
    const session = api.anonymous();
    const created = await session.call('POST', '/api/auth/signup', person(extra));
    assert.deepEqual([created.status, created.body.role], [201, 'participant']);
    assert.notEqual(created.body.id, 'usr_x');
  }
  const { rows } = await api.pool.query(`SELECT count(*)::int AS n FROM users WHERE role = 'organizer'`);
  assert.equal(rows[0].n, 2);
});

test('entrar aceita credencial válida e não revela qual campo errou (AC-F01-03)', async () => {
  const input = person();
  await api.anonymous().call('POST', '/api/auth/signup', input);
  const login = (email: string, password: string) => api.anonymous().call('POST', '/api/auth/login', { email, password });
  assert.equal((await login(input.email, input.password)).status, 200);
  const wrongPassword = await login(input.email, 'outra-senha-1');
  const unknownEmail = await login('ninguem@example.com', input.password);
  assert.deepEqual([wrongPassword.status, wrongPassword.body], [401, { error: 'invalid_credentials' }]);
  assert.deepEqual([unknownEmail.status, unknownEmail.text], [401, wrongPassword.text]);
  assert.equal((await login('', '')).status, 422);
});

test('senha com caractere nulo ou Unicode inválido nunca autentica nem é cadastrada, em qualquer posição', async () => {
  const input = person();
  await api.anonymous().call('POST', '/api/auth/signup', input);
  const sessions = async () => (await api.pool.query('SELECT count(*)::int AS n FROM sessions')).rows[0].n;
  const initial = await sessions();
  const { password } = input;
  for (const typed of [`${password}\u0000`, `${password}\u0000\u0000`, `\u0000${password}`, `${password.slice(0, 5)}\u0000${password.slice(5)}`, '\u0000',
    `${password}\ud800`, `\udfff${password}`, `${password}\ufffd`]) {
    const denied = await api.anonymous().call('POST', '/api/auth/login', { email: input.email, password: typed });
    assert.deepEqual([denied.status, denied.body], [401, { error: 'invalid_credentials' }], JSON.stringify(typed));
    assert.equal(denied.headers.get('set-cookie'), null);
    const refused = await api.anonymous().call('POST', '/api/auth/signup', person({ password: typed.padEnd(8, 'x') }));
    assert.deepEqual([refused.status, refused.body], [422, invalid], JSON.stringify(typed));
    assert.equal(refused.headers.get('set-cookie'), null);
  }
  assert.equal(await sessions(), initial);
  assert.equal((await api.anonymous().call('POST', '/api/auth/login', { email: input.email, password })).status, 200);
});

test('senha longa cujo SHA-256 é outra senha aceita não é cadastrada nem entra no lugar da outra (AC-F01-03)', async () => {
  // Descartável: achada por busca. O SHA-256 bruto dela é texto UTF-8 de 32 bytes, que o scrypt não distingue dela.
  const long = 'senha-longa-de-avaliacao-com-mais-de-sessenta-e-quatro-bytes-10-000004787899';
  const twin = new TextDecoder().decode(createHash('sha256').update(long).digest());
  const count = async (table: string) => (await api.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
  const [users, sessions] = [await count('users'), await count('sessions')];

  const refused = await api.anonymous().call('POST', '/api/auth/signup', person({ password: long }));
  assert.deepEqual([refused.status, refused.body], [422, invalid]);
  assert.equal(refused.headers.get('set-cookie'), null);
  assert.equal(await count('users'), users);

  const input = person({ password: twin });
  assert.equal((await api.anonymous().call('POST', '/api/auth/signup', input)).status, 201);
  const login = (password: string) => api.anonymous().call('POST', '/api/auth/login', { email: input.email, password });
  const denied = await login(long);
  assert.deepEqual([denied.status, denied.body], [401, { error: 'invalid_credentials' }]);
  assert.equal(denied.headers.get('set-cookie'), null);
  assert.equal(await count('sessions'), sessions + 1); // só a do cadastro
  assert.equal((await login(twin)).status, 200);
  assert.equal((await login(createHash('sha256').update(long).digest('hex'))).status, 401);
  const { rows } = await api.pool.query('SELECT password_rule FROM users WHERE email = $1', [input.email]);
  assert.equal(rows[0].password_rule, 1);
});

test('conta anterior à regra da senha longa (password_rule 0) continua entrando como antes', async () => {
  // Hash gerado pelo secrets.ts de 472e22d para a senha longa abaixo, gravado como faria um banco antigo.
  const long = 'senha-longa-de-avaliacao-com-mais-de-sessenta-e-quatro-bytes-10-000004787899';
  const twin = new TextDecoder().decode(createHash('sha256').update(long).digest());
  const old = 'scrypt$d2afd4afb25b3627e73c12f065aaaee9$e5f501ceb919bb22b66039c062aa9442d74fe89ac57f472010b98f0d782d79ea';
  const status = async (email: string, password: string) =>
    (await api.anonymous().call('POST', '/api/auth/login', { email, password })).status;
  const insert = (email: string, rule: number) => api.pool.query(
    `INSERT INTO users (id, name, email, password_hash, role, password_rule) VALUES ($1, 'Antiga', $2, $3, 'participant', $4)`,
    [`usr_antiga_${++sequence}`, email, old, rule]);
  const legacy = person().email, current = person().email;
  await insert(legacy, 0);
  await insert(current, 1);
  // Regra 0: as duas strings entram, porque o hash não diz qual delas foi cadastrada (risco documentado na spec).
  assert.deepEqual([await status(legacy, long), await status(legacy, twin), await status(legacy, `${long}x`), await status(legacy, `${twin}\u0000`)], [200, 200, 401, 401]);
  // Regra 1, mesma chave: a longa é recusada.
  assert.deepEqual([await status(current, long), await status(current, twin)], [401, 200]);
});

test('senha legítima é usada exatamente como digitada: Unicode, espaços nas pontas e mais de 64 bytes', async () => {
  for (const password of ['pão-de-açúcar-ñ', '  espaços nas pontas  ', '密码密码密码密码', '🎟️🎟️🎟️🎟️', 'ç'.repeat(100)]) {
    const input = person({ password });
    assert.equal((await api.anonymous().call('POST', '/api/auth/signup', input)).status, 201, password);
    const login = async (typed: string) =>
      (await api.anonymous().call('POST', '/api/auth/login', { email: input.email, password: typed })).status;
    assert.equal(await login(password), 200, password);
    for (const other of [`${password} `, ` ${password}`, `${password}\u0000`, password.slice(0, -1)]) {
      assert.equal(await login(other), 401, JSON.stringify(other));
    }
  }
});

test('seed: dois organizadores e um participante entram; repetir a seed não altera nada', async () => {
  for (const [who, role] of [['a', 'organizer'], ['b', 'organizer'], ['participant', 'participant']] as const) {
    assert.equal((await (await api.login(who)).call('GET', '/api/auth/me')).body.role, role);
  }
  assert.deepEqual(await seed(api.pool), { users: 0, partnerKeys: 0 });
  await api.login('a');
});

test('sair invalida a sessão no servidor, e só ela (AC-F01-04)', async () => {
  const [session, other] = [await api.login('participant'), await api.login('participant')];
  const stolen = api.anonymous();
  stolen.cookie = session.cookie;
  const out = await session.call('POST', '/api/auth/logout');
  assert.equal(out.status, 204);
  assert.match(out.headers.get('set-cookie')!, /Max-Age=0/);
  assert.deepEqual((await stolen.call('GET', '/api/auth/me')).body, { error: 'unauthorized' });
  assert.equal((await other.call('GET', '/api/auth/me')).status, 200);
  assert.equal((await api.anonymous().call('POST', '/api/auth/logout')).status, 204);
});

test('sem sessão, com token inventado ou com sessão expirada, responde 401', async () => {
  assert.equal((await api.anonymous().call('GET', '/api/auth/me')).status, 401);
  const forged = api.anonymous();
  forged.cookie = 'catraca_session=inventado';
  assert.equal((await forged.call('GET', '/api/auth/me')).status, 401);
  const session = api.anonymous();
  const { body } = await session.call('POST', '/api/auth/signup', person());
  await api.pool.query(
    `UPDATE sessions SET created_at = now() - interval '8 days', expires_at = now() - interval '1 second' WHERE user_id = $1`,
    [body.id],
  );
  assert.equal((await session.call('GET', '/api/auth/me')).status, 401);
});

test('senha e token ficam no banco só como hash, e o cookie é inacessível a scripts (AC-F01-05)', async () => {
  const session = api.anonymous();
  const input = person({ password: 'senha-rastreavel-9' });
  const created = await session.call('POST', '/api/auth/signup', input);
  const cookie = created.headers.get('set-cookie')!;
  for (const attribute of ['HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=604800']) assert.ok(cookie.includes(attribute), attribute);
  const token = session.cookie.split('=')[1]!;
  assert.ok(token.length >= 43);
  const { rows } = await api.pool.query('SELECT to_jsonb(u)::text || to_jsonb(s)::text AS dump FROM users u JOIN sessions s ON s.user_id = u.id');
  const dump = rows.map((r) => r.dump).join();
  assert.ok(!dump.includes(input.password) && !dump.includes(token));
  assert.ok(!created.text.includes('scrypt'));
});

test('guardas: 401 sem sessão e 403 com perfil errado, antes de ler o corpo', async () => {
  const guards = createGuards(api.pool);
  const app = Fastify();
  installErrorHandling(app);
  app.decorateRequest('user', null);
  app.post('/org', { onRequest: guards.requireOrganizer }, async (request) => sessionUser(request).role);
  app.post('/part', { onRequest: guards.requireParticipant }, async (request) => sessionUser(request).role);
  const [organizer, participant] = [await api.login('a'), await api.login('participant')];
  const status = async (url: string, cookie: string) =>
    (await app.inject({ method: 'POST', url, headers: { cookie, 'content-type': 'application/json' }, payload: '{quebrado' })).statusCode;
  assert.deepEqual([await status('/org', ''), await status('/org', participant.cookie), await status('/org', organizer.cookie)], [401, 403, 422]);
  assert.deepEqual([await status('/part', ''), await status('/part', organizer.cookie), await status('/part', participant.cookie)], [401, 403, 422]);
  await app.close();
});

test('corpo que não é JSON é recusado, como o de formulário vindo de outra origem', async () => {
  const session = await api.login('participant');
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    const response = await session.call('POST', '/api/auth/login', '{"email":"a@example.com","password":"x"}', { 'content-type': type });
    assert.deepEqual([response.status, response.body], [422, invalid], type);
  }
});

test('erros gerados pelo próprio framework também seguem o formato {"error"}', async () => {
  const session = api.anonymous();
  for (const path of ['/api/auth/%FF', '/api/%', '/%E0%A4%A']) {
    const response = await session.call('GET', path);
    assert.deepEqual([response.status, response.body], [422, invalid], path);
  }
  const missing = await session.call('GET', '/api/inexistente');
  assert.deepEqual([missing.status, missing.body], [404, { error: 'not_found' }]);
  const huge = await session.call('POST', '/api/auth/login', { email: 'x'.repeat(1_100_000), password: 'x' });
  assert.deepEqual([huge.status, huge.body], [422, invalid]);
});

test('requisição que o parser HTTP recusa também recebe o formato {"error"}', async () => {
  const send = (raw: string) =>
    new Promise<string>((resolve, reject) => {
      let received = '';
      const socket = connect(Number(new URL(api.base).port), '127.0.0.1', () => socket.write(raw));
      socket.on('data', (chunk) => (received += chunk)).on('close', () => resolve(received)).on('error', reject);
    });
  const rest = 'Connection: close\r\n\r\n';
  const cases: Array<[string, number, string]> = [
    [`FOO /api/auth/me HTTP/1.1\r\nHost: x\r\n${rest}`, 400, 'invalid_request'],
    [`GET /api/auth/me HTTP/1.1\r\nHost: x\r\nA: ${'a'.repeat(20_000)}\r\n${rest}`, 431, 'invalid_request'],
    [`POST /api/auth/login HTTP/1.1\r\nHost: x\r\nContent-Length: abc\r\n${rest}`, 400, 'invalid_request'],
    [`POST /api/auth/login HTTP/1.1\r\nHost: x\r\nExpect: algo\r\n${rest}`, 417, 'invalid_request'],
    [`GET /api/auth/me HTTP/1.1\r\n${rest}`, 401, 'unauthorized'],
    [`GET /api/${'x'.repeat(500)} HTTP/1.1\r\nHost: x\r\n${rest}`, 404, 'not_found'],
  ];
  for (const [raw, status, error] of cases) {
    const response = await send(raw);
    assert.equal(Number(response.split(' ')[1]), status, raw.slice(0, 60));
    assert.ok(response.includes(`{"error":"${error}"}`), response);
  }
});

test('requisição em curso quando a API encerra é atendida no formato normal', async () => {
  const app = buildApp({ pool: api.pool });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = app.server.address() as AddressInfo;
  let received = '';
  const socket = connect(port, '127.0.0.1');
  const closed = new Promise((resolve) => socket.on('data', (chunk) => (received += chunk)).on('close', resolve));
  const accepted = new Promise((resolve) => app.server.once('connection', resolve));
  socket.write('GET /api/auth/me HTTP/1.1\r\nHost: x\r\n');
  await accepted;
  await new Promise((resolve) => setTimeout(resolve, 50)); // o servidor precisa ler o início antes de encerrar
  const closing = app.close();
  await new Promise((resolve) => setTimeout(resolve, 50));
  socket.write('Connection: close\r\n\r\n');
  await Promise.all([closing, closed]);
  assert.match(received, /^HTTP\/1\.1 401 /);
  assert.ok(received.includes('{"error":"unauthorized"}'), received);
});
