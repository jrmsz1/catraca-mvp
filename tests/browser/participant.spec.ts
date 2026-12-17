import { SOLD_OUT_MESSAGE } from '@catraca/contracts';
import { CARDS } from '../fixtures/scenarios.ts';
import {
  buyFromStorefront, createEvent, createPublished, edit, expect, login, logout, partnerBuy, publish, SEED, shot, signUp,
  storefrontCard, test, ticketRow, unique, waitPartnerStatus, waitTicketStatus, cancelEvent,
} from './support.ts';

test('vitrine sem login: rascunho ausente, publicado presente, esgotado sem compra, cancelado ausente (F08-C01, C06)', async ({ open }) => {
  const [organizer, visitor] = [await open('organizador-a'), await open('visitante')];
  await login(organizer, SEED.a);
  const [name, full] = [unique('Vitrine'), unique('Lotado')];
  await createEvent(organizer, name, 3, '1.234,56');
  const draftPage = organizer.url();
  await visitor.goto('/');
  await expect(visitor.getByRole('heading', { name: 'Eventos à venda' })).toBeVisible();
  await expect(storefrontCard(visitor, name)).toHaveCount(0);

  await publish(organizer);
  const fullId = await createPublished(organizer, full, 1, '10,00');
  expect((await partnerBuy(fullId, CARDS.approvedFast)).status).toBe(202);
  await visitor.reload();
  const card = storefrontCard(visitor, name);
  await expect(card).toContainText('R$ 1.234,56');
  await expect(card).toContainText('Porão');
  await expect(card).toContainText('Vagas disponíveis: 3');
  await expect(card).toContainText(/\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/);
  await expect(storefrontCard(visitor, full).getByText(SOLD_OUT_MESSAGE, { exact: true })).toBeVisible();
  await expect(storefrontCard(visitor, full).getByRole('link', { name: 'Comprar ingresso' })).toHaveCount(0);
  await shot(visitor, 'C01-vitrine');

  await storefrontCard(visitor, full).getByRole('link', { name: full }).click();
  await expect(visitor.getByRole('heading', { name: full, level: 1 })).toBeVisible();
  await expect(visitor.getByText(SOLD_OUT_MESSAGE, { exact: true })).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Comprar' })).toHaveCount(0);

  await organizer.goto(draftPage);
  await cancelEvent(organizer);
  await visitor.goto('/');
  await expect(storefrontCard(visitor, full)).toBeVisible();
  await expect(storefrontCard(visitor, name)).toHaveCount(0);
});

test('cadastro, saída, entrada com retorno ao evento, compra, pendente e confirmado em até 5 s (F08-C02, C07)', async ({ open }) => {
  const [organizer, person] = [await open('organizador-a'), await open('participante-novo', { timezoneId: 'Asia/Tokyo' })];
  await login(organizer, SEED.a);
  const name = unique('Compra');
  const id = await createPublished(organizer, name, 5, '100,00');

  const account = await signUp(person, 'Pessoa Nova');
  await expect(person.getByText('Pessoa Nova')).toBeVisible();
  await logout(person);

  await person.goto(`/eventos/${id}`);
  await expect(person.getByRole('button', { name: 'Comprar' })).toHaveCount(0);
  await person.getByRole('link', { name: 'entre na sua conta' }).click();
  await expect(person).toHaveURL(`/entrar?voltar=/eventos/${id}`);
  await login(person, account);
  await expect(person).toHaveURL(`/eventos/${id}`);

  for (const invalid of ['', '123', '400000000000000', '40000000000000011', '4000 0000 0000 0001']) {
    await person.getByLabel('Número do cartão').fill(invalid);
    await person.getByRole('button', { name: 'Comprar' }).click();
    await expect(person.getByRole('alert')).toHaveText('O número do cartão precisa ter 16 dígitos.');
  }
  await person.goto('/meus-ingressos');
  await expect(person.getByText('Você ainda não comprou ingressos.')).toBeVisible();

  const since = await buyFromStorefront(person, name, CARDS.approvedFast);
  const ticket = await ticketRow(person, name);
  expect(ticket.status).toBe('pendente');
  expect(ticket.code).toMatch(/^[A-Z0-9]{8}$/);
  await shot(person, 'C02-meus-ingressos-pendente');
  await waitTicketStatus(person, name, 'confirmado', since, 5);
  expect((await ticketRow(person, name)).code).toBe(ticket.code);
  await shot(person, 'C07-meus-ingressos-confirmado');

  // Nada de sessão, senha ou cartão fica no navegador além do cookie HttpOnly.
  const state = await person.context().storageState();
  expect(state.origins).toEqual([]);
  // O roteador guarda só a posição de rolagem de cada página.
  const stored = await person.evaluate<[string, string][]>('Object.entries({ ...localStorage, ...sessionStorage, cookie: document.cookie })');
  expect(stored.filter(([key, value]) => key !== 'vue-router:scroll' && value !== '')).toEqual([]);
  for (const secret of [account.email, account.password, CARDS.approvedFast, state.cookies[0]!.value]) expect(JSON.stringify(stored)).not.toContain(secret);
  expect(state.cookies.map((c) => [c.name, c.httpOnly])).toEqual([['catraca_session', true]]);
});

test('os cinco rótulos de status em "Meus ingressos", que sobrevivem ao cancelamento (R09)', async ({ open }) => {
  const [organizer, person] = [await open('organizador-a'), await open('participante')];
  await login(organizer, SEED.a);
  await signUp(person);
  const [kept, cancelled] = [unique('Mantido'), unique('Cancelado')];
  await createPublished(organizer, kept, 5, '10,00');
  await createPublished(organizer, cancelled, 5, '10,00');
  const refused = await buyFromStorefront(person, kept, CARDS.declinedFast);
  await waitTicketStatus(person, kept, 'recusado', refused, 5);

  const statuses = async () => {
    await person.reload();
    await expect(person.getByRole('row').nth(1)).toBeVisible();
    return (await person.getByRole('row').filter({ hasText: cancelled }).allInnerTexts()).map((text) => text.split('\t')[3]).sort();
  };
  await buyFromStorefront(person, cancelled, CARDS.approvedSlow);
  await buyFromStorefront(person, cancelled, CARDS.approvedFast);
  await expect.poll(statuses, { intervals: [200] }).toEqual(['confirmado', 'pendente']);
  await cancelEvent(organizer);
  expect(await statuses()).toEqual(['cancelado', 'estornado']);
  await shot(person, 'R09-rotulos');
});

test('página aberta com vaga: esgotar ou cancelar por fora vira mensagem, sem ingresso (F08-C07)', async ({ open }) => {
  const [organizer, person] = [await open('organizador-a'), await open('participante')];
  await login(organizer, SEED.a);
  const name = unique('Última vaga');
  const id = await createPublished(organizer, name, 1, '10,00');
  await signUp(person);
  await person.goto(`/eventos/${id}`);
  await person.getByLabel('Número do cartão').fill(CARDS.approvedFast);
  expect((await partnerBuy(id, CARDS.approvedFast)).status).toBe(202);
  await person.getByRole('button', { name: 'Comprar' }).click();
  await expect(person.getByRole('status')).toHaveText(SOLD_OUT_MESSAGE);
  await expect(person.getByRole('button', { name: 'Comprar' })).toHaveCount(0);
  await shot(person, 'C07-esgotado-na-tentativa');

  await edit(organizer, { capacity: '2' });
  await expect(organizer.getByText('Alterações salvas.')).toBeVisible();
  await person.reload();
  await person.getByLabel('Número do cartão').fill(CARDS.approvedFast);
  await cancelEvent(organizer);
  await person.getByRole('button', { name: 'Comprar' }).click();
  await expect(person.getByRole('alert')).toHaveText('Este evento não está mais à venda.');
  await person.goto('/meus-ingressos');
  await expect(person.getByText('Você ainda não comprou ingressos.')).toBeVisible();
});

test('cada participante vê só os próprios ingressos, sem os do parceiro, e sair encerra a sessão (F08-C05)', async ({ open }) => {
  const [organizer, ana, bia] = [await open('organizador-a'), await open('ana'), await open('bia')];
  await login(organizer, SEED.a);
  const [forAna, forBia, viaPartner] = [unique('Da Ana'), unique('Da Bia'), unique('Do parceiro')];
  await createPublished(organizer, forAna, 5, '10,00');
  await createPublished(organizer, forBia, 5, '10,00');
  const partnerEvent = await createPublished(organizer, viaPartner, 5, '10,00');
  const account = await signUp(ana);
  await signUp(bia);
  const since = Date.now();
  const sold = await partnerBuy(partnerEvent, CARDS.approvedFast, account.email);
  await waitPartnerStatus(sold.body.ticketId, 'confirmed', since, 5);
  await buyFromStorefront(ana, forAna, CARDS.approvedFast);
  await buyFromStorefront(bia, forBia, CARDS.approvedFast);
  for (const [page, own] of [[ana, forAna], [bia, forBia]] as const) {
    await page.goto('/meus-ingressos');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(page.getByRole('row').nth(1)).toContainText(own);
  }
  await shot(ana, 'C05-so-os-proprios');

  // Outra aba do mesmo navegador, aberta antes da saída.
  const otherTab = await ana.context().newPage();
  await otherTab.goto('/meus-ingressos');
  await expect(otherTab.getByRole('row')).toHaveCount(2);
  const [session] = (await ana.context().storageState()).cookies;
  await logout(ana);
  await otherTab.getByRole('button', { name: 'Atualizar' }).click();
  await expect(otherTab).toHaveURL('/entrar?voltar=/meus-ingressos');
  await expect(otherTab.getByText(forAna)).toHaveCount(0);

  await ana.goBack();
  await expect(ana).toHaveURL(/\/entrar/);
  await ana.goto('/meus-ingressos');
  await expect(ana.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(ana.getByText(forAna)).toHaveCount(0);
  await shot(ana, 'C05-pede-login');

  // O cookie antigo, reapresentado, também não vale mais.
  await ana.context().addCookies([session!]);
  expect((await ana.request.get('/api/me/tickets')).status()).toBe(401);
});

test('cadastro e entrada explicam a recusa e não criam conta nem sessão', async ({ open }) => {
  const person = await open('visitante');
  const account = await signUp(person);
  await logout(person);

  await person.goto('/cadastro');
  await person.getByLabel('Nome').fill('Outra');
  await person.getByLabel('E-mail').fill('sem-arroba');
  await person.getByLabel('Senha').fill('senha-forte-1');
  const submit = person.getByRole('button', { name: 'Criar conta' });
  await submit.click();
  await expect(person.getByRole('alert')).toContainText('um e-mail válido');
  await person.getByLabel('E-mail').fill(account.email.toUpperCase());
  await person.getByLabel('Senha').fill('curta12');
  await submit.click();
  await expect(person.getByRole('alert')).toContainText('pelo menos 8 caracteres');
  await person.getByLabel('Senha').fill('senha-forte-2');
  await submit.click();
  await expect(person.getByRole('alert')).toHaveText('Já existe uma conta com este e-mail.');
  await expect(person.getByText(/organizador/i)).toHaveCount(0);

  await person.goto('/entrar');
  await person.getByLabel('E-mail').fill(account.email);
  await person.getByLabel('Senha').fill('senha-forte-2');
  await person.getByRole('button', { name: 'Entrar' }).click();
  await expect(person.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  await expect(person.getByRole('button', { name: 'Sair' })).toHaveCount(0);
});

test('endereço com retorno externo não tira a pessoa do produto', async ({ open }) => {
  const person = await open('participante');
  await person.goto('/entrar?voltar=//example.com/x');
  await login(person, SEED.participant);
  await expect(person).toHaveURL('/');
});
