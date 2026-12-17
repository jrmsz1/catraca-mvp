import { readonly, ref } from 'vue';
import { api, ApiError, type User } from './api.ts';

const user = ref<User | null>(null);

/** Só em memória. Quem decide o acesso é a API; isto serve para escolher menus e páginas. */
export const currentUser = readonly(user);

export function setUser(next: User | null): void {
  user.value = next;
}

/** Consultada a cada navegação: outra aba pode ter saído ou trocado de conta. */
export async function refreshUser(): Promise<User | null> {
  try {
    user.value = await api.me();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Com a API fora do ar, mantém quem estava: cada página mostra a própria falha.
    if (error.status === 401) user.value = null;
  }
  return user.value;
}
