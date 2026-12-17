import { writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { SOLD_OUT_MESSAGE } from '@catraca/contracts';
import {
  buyFromStorefront, cancelEvent, checkIn, createEvent, createPublished, creation, dateInput, edit, edition, eventStatus, expect,
  expectPanel, fillEvent, login, logout, partner, partnerBuy, partnerListing, partnerTicket, publish, SEED, shot, signUp,
  storefrontCard, test, ticketRow, unique, waitPartnerStatus, waitTicketStatus,
} from '../browser/support.ts';
import { BURST, CARDS } from '../fixtures/scenarios.ts';

/**
 * Passos 1 a 16 do "Fluxo do avaliador" (docs/brief.md), na ordem e nos tempos de lá. Interface em Chromium,
 * API de parceiros por HTTP, gateway no modo padrão. O passo 17 derruba o ambiente e o 18 confere artefatos:
 * ficam em scripts/evaluator-flow.sh.
 */
test('Fluxo do avaliador, passos 1 a 16', async ({ open }) => {
  test.setTimeout(420_000);
  const measured: Record<string, number> = {};
  const sinceSeconds = (start: number) => (Date.now() - start) / 1000;
  const waitUntil = (start: number, seconds: number) => setTimeout(Math.max(0, start + seconds * 1000 - Date.now()));
  const names = { E1: unique('E1'), E2: unique('E2'), E3: unique('E3'), E4: unique('E4'), E5: unique('E5') };

  const organizer = await open('organizador-a');
  const buyer = await open('participante-novo');
  const visitor = await open('visitante');

  let E1 = '';
  let E1Page = '';
  await test.step('1. Produto acessível, com a seed carregada', async () => {
    await visitor.goto('/');
    await expect(visitor.getByRole('heading', { name: 'Eventos à venda' })).toBeVisible();
    await login(organizer, SEED.a);
  });

  await test.step('2. E1 em rascunho: fora da vitrine e da API', async () => {
    E1 = await createEvent(organizer, names.E1, 2, '100,00');
    E1Page = organizer.url();
    await visitor.reload();
    await expect(visitor.getByRole('heading', { name: 'Eventos à venda' })).toBeVisible();
    await expect(storefrontCard(visitor, names.E1)).toHaveCount(0);
    expect(await partnerListing(E1)).toBeUndefined();
  });

  await test.step('3. Evento com a data de ontem é rejeitado', async () => {
    await organizer.goto('/organizador');
    const name = unique('Ontem');
    await fillEvent(creation(organizer), { name, venue: 'Porão', startsAt: dateInput(-1), capacity: '2', price: '100,00' });
    await creation(organizer).getByRole('button', { name: 'Criar evento' }).click();
    await expect(creation(organizer).getByRole('alert')).toContainText('a data de início precisa estar no futuro');
    await organizer.reload();
    await expect(organizer.getByRole('row').filter({ hasText: names.E1 })).toBeVisible();
    await expect(organizer.getByRole('row').filter({ hasText: name })).toHaveCount(0);
  });

  await test.step('4. E1 publicado aparece na vitrine e na API', async () => {
    await organizer.goto(E1Page);
    await publish(organizer);
    await visitor.reload();
    await expect(storefrontCard(visitor, names.E1)).toContainText('R$ 100,00');
    expect(await partnerListing(E1)).toMatchObject({ id: E1, name: names.E1, availableSeats: 2, priceCents: 10_000 });
    await shot(visitor, 'passo-04-vitrine');
  });

  let C1 = '';
  await test.step('5. Conta nova compra na vitrine: pendente e, em até 5 s, confirmado', async () => {
    await signUp(buyer, 'Participante do passo 5');
    const since = await buyFromStorefront(buyer, names.E1, CARDS.approvedFast);
    const ticket = await ticketRow(buyer, names.E1);
    expect(ticket.status).toBe('pendente');
    C1 = ticket.code;
    await shot(buyer, 'passo-05-pendente');
    measured['passo 5: confirmação (s)'] = await waitTicketStatus(buyer, names.E1, 'confirmado', since, 5);
    await shot(buyer, 'passo-05-confirmado');
  });

  let T2 = { ticketId: '', code: '' };
  const step6 = Date.now();
  await test.step('6. Compra lenta pela API ocupa a última vaga', async () => {
    const response = await partnerBuy(E1, CARDS.declinedSlow, 't2@example.com');
    expect([response.status, response.body.status]).toEqual([202, 'pending']);
    T2 = response.body;
    expect((await partnerListing(E1)).availableSeats).toBe(0);
  });

  await test.step('7. Sem vaga: 409 na API e "Ingressos esgotados" na vitrine', async () => {
    const response = await partnerBuy(E1, CARDS.approvedFast);
    expect([response.status, response.body]).toEqual([409, { error: 'sold_out' }]);
    await buyer.goto('/');
    await expect(storefrontCard(buyer, names.E1).getByText(SOLD_OUT_MESSAGE, { exact: true })).toBeVisible();
    await expect(storefrontCard(buyer, names.E1).getByRole('link', { name: 'Comprar ingresso' })).toHaveCount(0);
    await shot(buyer, 'passo-07-esgotado');
    measured['passo 7: concluído após o passo 6 (s)'] = sinceSeconds(step6);
    expect(sinceSeconds(step6)).toBeLessThan(30);
  });

  await test.step('8. Após 45 s, a recusa liberou a vaga, e T3 confirma em até 5 s', async () => {
    await waitUntil(step6, 45);
    expect((await partnerTicket(T2.ticketId)).status).toBe('declined');
    expect((await partnerListing(E1)).availableSeats).toBe(1);
    const since = Date.now();
    const { status, body } = await partnerBuy(E1, CARDS.approvedFast);
    expect(status).toBe(202);
    measured['passo 8: confirmação de T3 (s)'] = await waitPartnerStatus(body.ticketId, 'confirmed', since, 5);
  });

  await test.step('9. Lotação, preço novo e receita com o preço de cada compra', async () => {
    await organizer.goto(E1Page);
    await edit(organizer, { capacity: '1' });
    await expect(edition(organizer).getByRole('alert')).toHaveText('A lotação não pode ficar menor que as vagas ocupadas.');
    await edit(organizer, { price: '150,00', capacity: '3' });
    await expect(organizer.getByText('Alterações salvas.')).toBeVisible();
    const since = Date.now();
    const { status, body } = await partnerBuy(E1, CARDS.approvedFast);
    expect(status).toBe(202);
    await waitPartnerStatus(body.ticketId, 'confirmed', since, 5);
    await expectPanel(organizer, ['3', '0', '0', '0', 'R$ 350,00', '0']);
    await shot(organizer, 'passo-09-painel');
  });

  await test.step('10. Check-in de E1', async () => {
    await checkIn(organizer, C1, 'Entrada liberada');
    await checkIn(organizer, C1, 'Ingresso já utilizado');
    await checkIn(organizer, T2.code, 'Ingresso não confirmado');
    await checkIn(organizer, 'ZZZZZZZZ', 'Ingresso inválido para este evento');
    await expectPanel(organizer, ['3', '0', '1', '0', 'R$ 350,00', '0']);
    await shot(organizer, 'passo-10-painel');
  });

  await test.step('11. Organizador B, participante e visitante não veem E1; ingresso de E2 não entra em E1', async () => {
    const hidden = [names.E1, 'R$ 350,00', 'R$ 150,00', C1, T2.code];
    const other = await open('organizador-b');
    const expectNothing = async (heading: string) => {
      await expect(other.getByRole('heading', { name: heading })).toBeVisible();
      const content = await other.content();
      for (const text of hidden) expect(content, text).not.toContain(text);
    };
    await login(other, SEED.b);
    await expectNothing('Meus eventos');
    await other.goto(E1Page);
    await expectNothing('Página não encontrada');
    await shot(other, 'passo-11-organizador-b');

    const E2 = await createPublished(other, names.E2, 1, '20,00');
    expect(await partnerListing(E2)).toMatchObject({ id: E2, name: names.E2, availableSeats: 1, priceCents: 2_000 });
    const C3 = (await partnerBuy(E2, CARDS.approvedFast)).body.code;

    await logout(other);
    await login(other, SEED.participant);
    await other.goto(E1Page);
    await expectNothing('Página não encontrada');
    await shot(other, 'passo-11-participante');
    await logout(other);
    await other.goto(E1Page);
    await expectNothing('Entrar');
    await shot(other, 'passo-11-visitante');

    await checkIn(organizer, C3, 'Ingresso inválido para este evento');
  });

  let E3 = '';
  let T5 = { ticketId: '', code: '' };
  let T6 = { ticketId: '', code: '' };
  let boughtT5 = 0;
  await test.step('12. E3 cancelado pela página já aberta, com T6 confirmado e T5 pendente', async () => {
    E3 = await createPublished(organizer, names.E3, 5, '50,00');
    boughtT5 = Date.now();
    T5 = (await partnerBuy(E3, CARDS.approvedSlow)).body;
    const boughtT6 = Date.now();
    T6 = (await partnerBuy(E3, CARDS.approvedFast)).body;
    await waitPartnerStatus(T6.ticketId, 'confirmed', boughtT6, 5);
    expect((await partnerTicket(T5.ticketId)).status).toBe('pending');
    await cancelEvent(organizer);
    measured['passo 12: cancelamento após a compra de T5 (s)'] = sinceSeconds(boughtT5);
    expect(sinceSeconds(boughtT5)).toBeLessThan(30);
  });

  await test.step('13. E3 fora de venda, ingressos estornados e cancelados em até 10 s, sem edição', async () => {
    const cancelled = Date.now();
    await waitPartnerStatus(T6.ticketId, 'refunded', cancelled, 10);
    await waitPartnerStatus(T5.ticketId, 'cancelled', cancelled, 10);
    expect(await partnerListing(E3)).toBeUndefined();
    await visitor.goto('/');
    await expect(storefrontCard(visitor, names.E1)).toBeVisible();
    await expect(storefrontCard(visitor, names.E3)).toHaveCount(0);
    const response = await partnerBuy(E3, CARDS.approvedFast);
    expect([response.status, response.body]).toEqual([404, { error: 'event_not_available' }]);
    await organizer.reload();
    await expect(eventStatus(organizer)).toHaveText('cancelado');
    await expect(edition(organizer)).toHaveCount(0);
    await expect(organizer.getByRole('button', { name: /Salvar|Publicar|Cancelar/ })).toHaveCount(0);
    const refused = await organizer.request.patch(`/api/organizer/events/${E3}`, { data: { capacity: 10 } });
    expect(refused.status()).toBe(409);
  });

  await test.step('14. A resposta tardia do gateway não muda nada', async () => {
    await waitUntil(boughtT5, 45);
    expect((await partnerTicket(T5.ticketId)).status).toBe('cancelled');
    expect((await partnerTicket(T6.ticketId)).status).toBe('refunded');
    await checkIn(organizer, T6.code, 'Evento cancelado');
    await expectPanel(organizer, ['0', '0', '0', '0', 'R$ 0,00', '1']);
    await shot(organizer, 'passo-14-painel');
  });

  await test.step('15. 30 compras simultâneas em 5 vagas, em dois eventos novos', async () => {
    for (const name of [names.E4, names.E5]) {
      const id = await createPublished(organizer, name, 5, '10,00');
      const responses = await Promise.all(
        Array.from({ length: BURST.requests }, (_, i) => partnerBuy(id, CARDS.approvedFast, `carga${i + 1}@example.com`)),
      );
      const count = (status: number) => responses.filter((r) => r.status === status).length;
      expect([count(202), count(409)]).toEqual([BURST.accepted, BURST.soldOut]);
      expect(responses.filter((r) => r.status === 409).every((r) => r.body.error === 'sold_out')).toBe(true);
      await expectPanel(organizer, ['5', '0', '0', '0', 'R$ 50,00', '0'], 10_000);
      await shot(organizer, `passo-15-${name.slice(0, 2)}`);
    }
  });

  await test.step('16. Erros da API de parceiros', async () => {
    const purchase = { buyerEmail: 'x@example.com', cardNumber: CARDS.approvedFast };
    const routes = [['GET', '/events'], ['POST', `/events/${E1}/purchases`, purchase], ['GET', `/tickets/${T2.ticketId}`]] as const;
    for (const key of [null, 'errada']) {
      for (const [method, path, body] of routes) {
        const response = await partner(method, path, body, key);
        expect([response.status, response.body], `${method} ${path}`).toEqual([401, { error: 'unauthorized' }]);
      }
    }
    const invalid = await partnerBuy(E1, CARDS.invalid);
    expect([invalid.status, invalid.body]).toEqual([422, { error: 'invalid_request' }]);
    const missing = await partner('GET', '/tickets/tkt_inexistente');
    expect([missing.status, missing.body]).toEqual([404, { error: 'ticket_not_found' }]);
    const ticket = await partnerTicket(T2.ticketId);
    expect(ticket).toEqual({ ticketId: T2.ticketId, code: T2.code, eventId: E1, status: 'declined', checkedIn: false });
  });

  writeFileSync('test-results/evidencias/tempos-do-fluxo.json', JSON.stringify(measured, null, 1));
  console.log(measured);
});
