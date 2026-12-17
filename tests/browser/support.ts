import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { SEED_PARTNER, SEED_USERS } from '@catraca/api/seed.ts';
import { requireEnv } from '@catraca/api/config.ts';

export { expect };

const EVIDENCE = 'test-results/evidencias';
const WEB = requireEnv('WEB_URL');

interface NetworkEntry { at: string; profile: string; what: string }

/** Cada perfil em um contexto próprio: cookies separados, como em navegadores diferentes. */
interface Fixtures {
  /** Abre uma página nova em um perfil novo, com console e rede registrados. */
  open: (profile: string, options?: { timezoneId?: string }) => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  open: async ({ browser }, use, testInfo) => {
    const log: NetworkEntry[] = [];
    const problems: string[] = [];
    const pages: Array<[string, Page]> = [];

    await use(async (profile, options = {}) => {
      const context = await browser.newContext({ baseURL: WEB, locale: 'pt-BR', ...options });
      const note = (what: string) => log.push({ at: new Date().toISOString(), profile, what });
      context.on('page', (page) => {
        page.on('pageerror', (error) => problems.push(`${profile}: ${error.message}`));
        page.on('console', (message) => {
          if (message.type() !== 'error' && message.type() !== 'warning') return;
          note(`console ${message.type()}: ${message.text()}`);
          // O Chromium registra todo 4xx como erro; as recusas esperadas são conferidas em cada teste.
          if (!/status of 4\d\d/.test(message.text())) problems.push(`${profile}: ${message.text()}`);
        });
        page.on('response', (response) => {
          const url = new URL(response.url());
          note(`${response.request().method()} ${url.pathname} ${response.status()}`);
          if (response.status() >= 500) problems.push(`${profile}: ${url.pathname} ${response.status()}`);
        });
      });
      const page = await context.newPage();
      pages.push([profile, page]);
      return page;
    });

    const name = testInfo.titlePath.slice(1).join(' ').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 80);
    if (testInfo.status !== testInfo.expectedStatus) {
      for (const [profile, page] of pages) await shot(page, `falha-${name}-${profile}`).catch(() => {});
    }
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(`${EVIDENCE}/${name}.json`, JSON.stringify({ navegador: `chromium ${browser.version()}`, eventos: log }, null, 1));
    for (const [, page] of pages) await page.context().close();
    expect(problems, 'erros de console, exceções da página ou respostas 5xx').toEqual([]);
  },
});

/** Evidência visual, sem senha nem número de cartão. */
export async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({
    path: `${EVIDENCE}/${name}.png`,
    fullPage: true,
    mask: [page.locator('input[type=password]'), page.getByLabel('Número do cartão')],
  });
}

// ---------- Sessão ----------
export const SEED = { a: SEED_USERS[0]!, b: SEED_USERS[1]!, participant: SEED_USERS[2]! };

export async function login(page: Page, { email, password }: { email: string; password: string }): Promise<void> {
  if (!new URL(page.url(), WEB).pathname.startsWith('/entrar')) await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
}

let sequence = 0;
export const unique = (name: string): string => `${name} ${Date.now().toString(36)}${process.pid}${++sequence}`;

export async function signUp(page: Page, name = 'Ana'): Promise<{ email: string; password: string }> {
  const person = { email: `${unique('pessoa').replace(' ', '-')}@example.com`, password: 'senha-forte-1' };
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(person.email);
  await page.getByLabel('Senha').fill(person.password);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
  return person;
}

export async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
}

// ---------- Organizador ----------
/** Valor para o campo de data, em horário de São Paulo, a `days` dias de agora. */
export const dateInput = (days: number): string =>
  new Date(Date.now() + days * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 16);

export interface EventFields { name: string; venue: string; startsAt: string; capacity: string; price: string }
const LABELS: Record<keyof EventFields, string> = {
  name: 'Nome', venue: 'Local', startsAt: 'Data e hora de início', capacity: 'Lotação', price: 'Preço (R$)',
};

export async function fillEvent(form: Locator, fields: Partial<EventFields>): Promise<void> {
  for (const [field, value] of Object.entries(fields)) {
    await form.getByLabel(LABELS[field as keyof EventFields], { exact: true }).fill(value);
  }
}

export const creation = (page: Page): Locator => page.getByRole('region', { name: 'Criar evento' });
export const edition = (page: Page): Locator => page.getByRole('region', { name: 'Editar evento' });
export const eventStatus = (page: Page): Locator => page.getByTestId('event-status');

/** Cria pela interface e termina na página de gestão. Devolve o ID. */
export async function createEvent(page: Page, name: string, capacity: number, price: string): Promise<string> {
  await page.goto('/organizador');
  await fillEvent(creation(page), { name, venue: 'Porão', startsAt: dateInput(35), capacity: String(capacity), price });
  await creation(page).getByRole('button', { name: 'Criar evento' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(eventStatus(page)).toHaveText('rascunho');
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

export async function publish(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(eventStatus(page)).toHaveText('publicado');
}

export async function createPublished(page: Page, name: string, capacity: number, price: string): Promise<string> {
  const id = await createEvent(page, name, capacity, price);
  await publish(page);
  return id;
}

export async function edit(page: Page, fields: Partial<EventFields>): Promise<void> {
  await fillEvent(edition(page), fields);
  await edition(page).getByRole('button', { name: 'Salvar alterações' }).click();
}

export async function cancelEvent(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cancelar evento' }).click();
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(eventStatus(page)).toHaveText('cancelado');
}

export async function checkIn(page: Page, code: string, message: string): Promise<void> {
  const section = page.getByRole('region', { name: 'Check-in' });
  await section.getByLabel('Código do ingresso').fill(code);
  await section.getByRole('button', { name: 'Registrar entrada' }).click();
  await expect(section.getByRole('status')).toHaveText(message);
}

/** Ordem do enunciado: confirmados, pendentes, check-ins, vagas, receita, estornados. */
export type Panel = [string, string, string, string, string, string];
const PANEL_LABELS = ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados'];

/** Recarrega a página até o painel mostrar exatamente `expected`. */
export async function expectPanel(page: Page, expected: Panel, timeout = 5_000): Promise<void> {
  const panel = page.getByRole('region', { name: 'Painel' });
  await expect(async () => {
    await page.reload();
    await expect(panel.getByRole('term')).toHaveText(PANEL_LABELS, { timeout: 2_000 });
    expect(await panel.getByRole('definition').allTextContents()).toEqual(expected);
  }).toPass({ timeout, intervals: [250] });
}

// ---------- Participante ----------
export const storefrontCard = (page: Page, name: string): Locator =>
  page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) });

/** Da vitrine até "Meus ingressos". Devolve o instante em que a API respondeu à compra. */
export async function buyFromStorefront(page: Page, eventName: string, card: string): Promise<number> {
  await page.goto('/');
  await storefrontCard(page, eventName).getByRole('link', { name: 'Comprar ingresso' }).click();
  await page.getByLabel('Número do cartão').fill(card);
  const accepted = page.waitForResponse((r) => r.url().endsWith('/purchases') && r.status() === 202);
  await page.getByRole('button', { name: 'Comprar' }).click();
  await accepted;
  const at = Date.now();
  await expect(page.getByRole('heading', { name: 'Meus ingressos', level: 1 })).toBeVisible();
  return at;
}

export async function ticketRow(page: Page, eventName: string): Promise<{ status: string; code: string }> {
  const cells = page.getByRole('row').filter({ hasText: eventName }).getByRole('cell');
  await expect(cells).toHaveCount(5);
  return { status: await cells.nth(3).innerText(), code: await cells.nth(4).innerText() };
}

/** Recarrega "Meus ingressos" até o status; devolve os segundos desde `since`. */
export async function waitTicketStatus(page: Page, eventName: string, status: string, since: number, limitSeconds: number): Promise<number> {
  for (;;) {
    await page.reload();
    const current = (await ticketRow(page, eventName)).status;
    const seconds = (Date.now() - since) / 1000;
    if (current === status) {
      expect(seconds).toBeLessThanOrEqual(limitSeconds);
      return seconds;
    }
    expect(seconds, `${eventName} continua ${current}`).toBeLessThanOrEqual(limitSeconds);
    await setTimeout(150);
  }
}

// ---------- API de parceiros, como pela linha de comando ----------
export async function partner(method: string, path: string, body?: object, key: string | null = SEED_PARTNER.apiKey) {
  const response = await fetch(`${WEB}/api/partner${path}`, {
    method,
    headers: { ...(key !== null && { 'x-api-key': key }), ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as any };
}

export const partnerBuy = (eventId: string, cardNumber: string, buyerEmail = 'parceiro@example.com') =>
  partner('POST', `/events/${eventId}/purchases`, { buyerEmail, cardNumber });

export const partnerListing = async (eventId: string) =>
  (await partner('GET', '/events')).body.find((event: { id: string }) => event.id === eventId);

export const partnerTicket = async (ticketId: string) => (await partner('GET', `/tickets/${ticketId}`)).body;

/** Consulta o ingresso até o status; devolve os segundos desde `since`. */
export async function waitPartnerStatus(ticketId: string, status: string, since: number, limitSeconds: number): Promise<number> {
  for (;;) {
    const current = (await partnerTicket(ticketId)).status;
    const seconds = (Date.now() - since) / 1000;
    expect(seconds, `${ticketId} continua ${current}`).toBeLessThanOrEqual(limitSeconds);
    if (current === status) return seconds;
    await setTimeout(150);
  }
}
