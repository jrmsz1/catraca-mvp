import type { AddressInfo } from 'node:net';
import { buildApp } from '@catraca/api/app.ts';
import { seed, SEED_USERS } from '@catraca/api/seed.ts';
import { createMigratedDatabase } from './db.ts';

export interface Result {
  status: number;
  body: any;
  text: string;
  headers: Headers;
}

/** Cliente HTTP com o próprio cookie, como um navegador separado. */
export class Session {
  cookie = '';
  readonly #base: string;
  constructor(base: string) {
    this.#base = base;
  }

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Result> {
    const response = await fetch(this.#base + path, {
      method,
      headers: {
        ...(this.cookie && { cookie: this.cookie }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!;
    const text = await response.text();
    const json = response.headers.get('content-type')?.includes('json');
    return { status: response.status, body: json ? JSON.parse(text) : null, text, headers: response.headers };
  }
}

/** API real ouvindo em uma porta livre, com banco descartável e seed. */
export async function startApi() {
  const db = await createMigratedDatabase();
  await seed(db.pool);
  const app = buildApp({ pool: db.pool });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  return {
    base,
    pool: db.pool,
    anonymous: () => new Session(base),
    async login(role: 'a' | 'b' | 'participant'): Promise<Session> {
      const { email, password } = SEED_USERS[{ a: 0, b: 1, participant: 2 }[role]]!;
      const session = new Session(base);
      const { status } = await session.call('POST', '/api/auth/login', { email, password });
      if (status !== 200) throw new Error(`login da seed falhou: ${status}`);
      return session;
    },
    async stop() {
      await app.close();
      await db.drop();
    },
  };
}
