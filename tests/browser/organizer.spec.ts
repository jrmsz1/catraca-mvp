import type { Page } from '@playwright/test';
import { CARDS } from '../fixtures/scenarios.ts';
import {
  cancelEvent, checkIn, createEvent, createPublished, creation, dateInput, edit, edition, eventStatus, expect, expectPanel,
  fillEvent, login, logout, partnerBuy, partnerListing, partnerTicket, publish, SEED, shot, storefrontCard, test, unique,
  waitPartnerStatus,
} from './support.ts';

const confirmedSale = async (eventId: string) => {
  const since = Date.now();
  const { body } = await partnerBuy(eventId, CARDS.approvedFast);
  await waitPartnerStatus(body.ticketId, 'confirmed', since, 5);
  return body as { ticketId: string; code: string };
};

test('a mesma URL serve para editar, publicar, fazer check-in, ver o painel e cancelar (F08-C03)', async ({ open }) => {
  const [organizer, visitor] = [await open('organizador-a'), await open('visitante')];
  await login(organizer, SEED.a);
  const name = unique('Gestão');
  const id = await createEvent(organizer, name, 2, '50,00');
  const url = organizer.url();
  expect(new URL(url).pathname).toBe(`/organizador/eventos/${id}`);

  const tab = await organizer.context().newPage();
  await tab.goto(url);
  await edit(tab, { name: `${name} editado`, venue: 'Sala 2', startsAt: '2031-12-31T23:59', price: '75,50' });
  await expect(tab.getByText('Alterações salvas.')).toBeVisible();
  await tab.reload();
  await expect(tab.getByRole('heading', { name: `${name} editado`, level: 1 })).toBeVisible();
  await expect(tab.getByText('31/12/2031 às 23:59 · Sala 2 · R$ 75,50 · Lotação: 2')).toBeVisible();
  await publish(tab);
  await visitor.goto('/');
  await expect(storefrontCard(visitor, `${name} editado`)).toContainText('R$ 75,50');

  await expectPanel(tab, ['0', '0', '0', '2', 'R$ 0,00', '0']);
  const { code } = await confirmedSale(id);
  await expectPanel(tab, ['1', '0', '0', '1', 'R$ 75,50', '0']);
  await checkIn(tab, code, 'Entrada liberada');
  // O painel acompanha sem recarregar a página.
  await expect(tab.getByRole('region', { name: 'Painel' }).getByRole('definition').nth(2)).toHaveText('1');
  await shot(tab, 'C03-gestao-publicado');
  await cancelEvent(tab);
  await expect(edition(tab)).toHaveCount(0);
  await expect(tab.getByRole('button', { name: /Publicar|Cancelar evento/ })).toHaveCount(0);
  expect(tab.url()).toBe(url);
  await shot(tab, 'C03-gestao-cancelado');

  await organizer.goto('/organizador');
  await expect(organizer.getByRole('row').filter({ hasText: name })).toContainText('cancelado');
});

test('dados inválidos mostram o erro e nada é gravado (F08-C11)', async ({ open }) => {
  const organizer = await open('organizador-b');
  await login(organizer, SEED.b);
  await organizer.goto('/organizador');
  const form = creation(organizer);
  const name = unique('Recusado');
  const valid = { name, venue: 'Bar', startsAt: dateInput(35), capacity: '5', price: '10,00' };
  const submit = form.getByRole('button', { name: 'Criar evento' });

  await submit.click();
  await expect(form.getByRole('listitem')).toHaveCount(5);
  const cases: Array<[Partial<typeof valid>, string]> = [
    [{ startsAt: dateInput(-1) }, 'a data de início precisa estar no futuro'],
    [{ startsAt: '' }, 'Informe a data e a hora de início.'],
    [{ name: '  ' }, 'Informe o nome.'],
    [{ venue: '' }, 'Informe o local.'],
    [{ capacity: '0' }, 'A lotação precisa ser um número inteiro a partir de 1.'],
    [{ capacity: '2,5' }, 'A lotação precisa ser um número inteiro a partir de 1.'],
    [{ capacity: '9999999999' }, 'dentro dos limites'],
    [{ price: '0' }, 'O preço precisa ser um valor em reais maior que zero'],
    [{ price: '-10' }, 'O preço precisa ser um valor em reais maior que zero'],
    [{ price: '10,999' }, 'O preço precisa ser um valor em reais maior que zero'],
  ];
  for (const [change, message] of cases) {
    await fillEvent(form, { ...valid, ...change });
    await submit.click();
    await expect(form.getByRole('alert')).toContainText(message);
  }
  await fillEvent(form, { ...valid, startsAt: dateInput(-1) });
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('a data de início precisa estar no futuro');
  await shot(organizer, 'C11-data-passada');
  await organizer.reload();
  await expect(organizer.getByRole('heading', { name: 'Meus eventos' })).toBeVisible();
  await expect(organizer.getByRole('row').filter({ hasText: name })).toHaveCount(0);

  const id = await createPublished(organizer, name, 2, '10,00');
  await partnerBuy(id, CARDS.approvedFast);
  await partnerBuy(id, CARDS.approvedFast);
  await edit(organizer, { capacity: '1' });
  await expect(edition(organizer).getByRole('alert')).toHaveText('A lotação não pode ficar menor que as vagas ocupadas.');
  await shot(organizer, 'C11-lotacao-abaixo');
  await edit(organizer, { capacity: '3', startsAt: dateInput(-1) });
  await expect(edition(organizer).getByRole('alert')).toContainText('a data de início precisa estar no futuro');
  await organizer.reload();
  await expect(organizer.getByText('Lotação: 2')).toBeVisible();
});

test('as cinco mensagens de check-in, na ordem de R10, com ingresso da vitrine e do parceiro (F08-C09)', async ({ open }) => {
  const organizer = await open('organizador-a');
  await login(organizer, SEED.a);
  const otherId = await createPublished(organizer, unique('Outro'), 5, '10,00');
  const other = await confirmedSale(otherId);
  const id = await createPublished(organizer, unique('Portaria'), 5, '10,00');
  const sale = await confirmedSale(id);
  const pending = (await partnerBuy(id, CARDS.approvedSlow)).body;

  await checkIn(organizer, 'ZZZZZZZZ', 'Ingresso inválido para este evento');
  await checkIn(organizer, other.code, 'Ingresso inválido para este evento');
  await checkIn(organizer, pending.code, 'Ingresso não confirmado');
  await checkIn(organizer, sale.code.toLowerCase(), 'Entrada liberada');
  expect((await partnerTicket(sale.ticketId)).checkedIn).toBe(true);
  await shot(organizer, 'C09-entrada-liberada');
  await checkIn(organizer, sale.code, 'Ingresso já utilizado');
  await cancelEvent(organizer);
  for (const code of [sale.code, pending.code]) await checkIn(organizer, code, 'Evento cancelado');
  await checkIn(organizer, other.code, 'Ingresso inválido para este evento');
  await shot(organizer, 'C09-evento-cancelado');

  const checkin = organizer.getByRole('region', { name: 'Check-in' });
  await checkin.getByLabel('Código do ingresso').fill('  ');
  await checkin.getByRole('button').click();
  await expect(checkin.getByRole('alert')).toHaveText('Informe o código do ingresso.');
  await expect(checkin.getByRole('status')).toHaveCount(0);
});

test('painel igual ao da API, com R$ 350,00 depois de mudar o preço, e zerado com estornos (F08-C10)', async ({ open }) => {
  const organizer = await open('organizador-a');
  await login(organizer, SEED.a);
  const id = await createPublished(organizer, unique('Receita'), 4, '100,00');
  await confirmedSale(id);
  await confirmedSale(id);
  await edit(organizer, { price: '150,00' });
  await expect(organizer.getByText('Alterações salvas.')).toBeVisible();
  await confirmedSale(id);
  await expectPanel(organizer, ['3', '0', '0', '1', 'R$ 350,00', '0']);
  await shot(organizer, 'C10-painel-350');
  const api = await (await organizer.request.get(`/api/organizer/events/${id}/dashboard`)).json();
  expect(api).toEqual({ confirmed: 3, pending: 0, checkedIn: 0, availableSeats: 1, revenueCents: 35_000, refunded: 0 });
  await cancelEvent(organizer);
  await expectPanel(organizer, ['0', '0', '0', '0', 'R$ 0,00', '3']);
});

test('página aberta antes de vendas e mudanças continua utilizável (F08-C08, passo 12)', async ({ open }) => {
  const [organizer, visitor] = [await open('organizador-a'), await open('visitante')];
  await login(organizer, SEED.a);
  const name = unique('Página antiga');
  const id = await createPublished(organizer, name, 5, '50,00');
  const stale = await organizer.context().newPage();
  await stale.goto(organizer.url());
  await expect(eventStatus(stale)).toHaveText('publicado');

  // Digitação em andamento não se perde quando outra ação recarrega o evento.
  await fillEvent(edition(stale), { venue: 'Ainda digitando' });
  await confirmedSale(id);
  await checkIn(stale, 'ZZZZZZZZ', 'Ingresso inválido para este evento');
  await expect(edition(stale).getByLabel('Local')).toHaveValue('Ainda digitando');

  // Só o campo alterado é enviado: a edição feita na outra aba não é desfeita.
  await edit(organizer, { price: '80,00' });
  await expect(organizer.getByText('Alterações salvas.')).toBeVisible();
  await edition(stale).getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(stale.getByText('· Ainda digitando · R$ 80,00 ·')).toBeVisible();

  await cancelEvent(organizer);
  await edit(stale, { price: '90,00' });
  await expect(eventStatus(stale)).toHaveText('cancelado');
  await expect(edition(stale)).toHaveCount(0);
  await visitor.goto('/');
  await expect(visitor.getByRole('heading', { name: 'Eventos à venda' })).toBeVisible();
  await expect(storefrontCard(visitor, name)).toHaveCount(0);
  expect(await partnerListing(id)).toBeUndefined();
});

/** Guarda tudo que a API devolveu à página. */
function recordBodies(page: Page): string[] {
  const bodies: string[] = [];
  page.on('response', async (response) => {
    if (response.url().includes('/api/')) bodies.push(await response.text().catch(() => ''));
  });
  return bodies;
}

test('gestão de A não exibe dado algum a B, participante ou visitante (F08-C04, R13)', async ({ open }) => {
  const owner = await open('organizador-a');
  await login(owner, SEED.a);
  const name = unique('Segredo');
  const id = await createPublished(owner, name, 7, '77,77');
  const sale = await confirmedSale(id);
  const address = `/organizador/eventos/${id}`;
  const secrets = [name, '77,77', '"priceCents":7777', sale.code, sale.ticketId];
  const clean = async (page: Page, bodies: string[]) => {
    const visible = `${await page.title()} ${await page.content()} ${bodies.join(' ')}`;
    for (const secret of secrets) expect(visible, secret).not.toContain(secret);
  };

  for (const [profile, account] of [['organizador-b', SEED.b], ['participante', SEED.participant]] as const) {
    const page = await open(profile);
    const bodies = recordBodies(page);
    await login(page, account);
    if (profile === 'organizador-b') {
      await expect(page.getByRole('heading', { name: 'Meus eventos' })).toBeVisible();
      await clean(page, bodies);
    } else {
      await expect(page.getByRole('heading', { name: 'Eventos à venda' })).toBeVisible();
      bodies.length = 0; // A vitrine é pública e mostra o evento; a gestão, não.
    }
    for (const path of [address, ...(profile === 'participante' ? ['/organizador'] : [])]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
      await expect(page.getByRole('region')).toHaveCount(0);
      await clean(page, bodies);
    }
    await shot(page, `C04-${profile}`);
    const status = profile === 'organizador-b' ? 404 : 403;
    for (const path of [`/api/organizer/events/${id}`, `/api/organizer/events/${id}/dashboard`]) {
      expect((await page.request.get(path)).status()).toBe(status);
    }
    // Saindo e voltando pelo mesmo endereço: pede login e continua sem dado.
    await logout(page);
    bodies.length = 0;
    await page.goto(address);
    await expect(page).toHaveURL(`/entrar?voltar=${address}`);
    await clean(page, bodies);
  }

  const visitor = await open('visitante');
  const bodies = recordBodies(visitor);
  for (const path of [address, '/organizador']) {
    await visitor.goto(path);
    await expect(visitor.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await clean(visitor, bodies);
  }
  await shot(visitor, 'C04-visitante');

  // Evento alheio e inexistente são indistinguíveis na tela.
  const b = await open('organizador-b');
  await login(b, SEED.b);
  await b.goto('/organizador/eventos/evt_inexistente');
  await expect(b.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
});

test('enquanto a API não autoriza, a gestão não mostra nada do evento', async ({ open }) => {
  const organizer = await open('organizador-a');
  await login(organizer, SEED.a);
  const name = unique('Espera');
  const id = await createEvent(organizer, name, 5, '10,00');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  // A resposta é a real, apenas retida: o evento chega e o painel ainda não.
  await organizer.route('**/dashboard', async (route) => {
    await held;
    await route.continue();
  });
  await organizer.reload();
  await expect(organizer.getByText('Carregando…')).toBeVisible();
  await expect(organizer.getByText(name)).toHaveCount(0);
  release();
  await expect(organizer.getByRole('heading', { name })).toBeVisible();

  // Sessão encerrada em outra aba: a próxima ação leva à entrada e devolve à página depois.
  const other = await organizer.context().newPage();
  await other.goto('/');
  await logout(other);
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await expect(organizer).toHaveURL(`/entrar?voltar=/organizador/eventos/${id}`);
  await expect(organizer.getByText(name)).toHaveCount(0);
  await login(organizer, SEED.a);
  await expect(eventStatus(organizer)).toHaveText('rascunho');
});
