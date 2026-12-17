import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ApiError } from './api.ts';
import { loginAt } from './navigation.ts';
import { setUser } from './session.ts';

const INVALID = 'Dados inválidos. Confira os campos.';
const UNAVAILABLE = 'Não foi possível concluir. Tente de novo.';

/**
 * Toda chamada à API passa por aqui: bloqueia envio duplo e trata o acesso de um jeito só.
 * 401 leva a /entrar; 403 e 404 viram "Página não encontrada", sem dado algum.
 */
export function useAction() {
  const router = useRouter();
  const route = useRoute();
  const busy = ref(false);
  const error = ref('');
  const notFound = ref(false);

  /** `messages`: textos desta ação para códigos de erro da API; têm precedência sobre o tratamento geral. */
  async function run(work: () => Promise<void>, messages: Readonly<Record<string, string>> = {}): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    try {
      await work();
    } catch (failure) {
      if (!(failure instanceof ApiError)) throw failure;
      const { code, status } = failure;
      if (code === 'unauthorized') {
        setUser(null);
        await router.push(loginAt(route.fullPath));
      } else if (messages[code]) error.value = messages[code];
      else if (status === 403 || status === 404) notFound.value = true;
      else error.value = code === 'invalid_request' ? INVALID : UNAVAILABLE;
    } finally {
      busy.value = false;
    }
  }
  return { busy, error, notFound, run };
}
