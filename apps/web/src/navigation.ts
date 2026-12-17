import type { User } from './api.ts';

/** Endereço de entrada que devolve a pessoa à página em que estava. */
export const loginAt = (path: string) => ({ path: '/entrar', query: { voltar: path } });

/** Só caminho interno: `//outro.site` e `/\outro.site` sairiam do produto. */
const internalPath = (value: unknown): string | null =>
  typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : null;

export const afterLogin = (user: Pick<User, 'role'>, back: unknown): string =>
  internalPath(back) ?? (user.role === 'organizer' ? '/organizador' : '/');
