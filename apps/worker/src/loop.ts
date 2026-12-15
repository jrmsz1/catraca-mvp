import { setTimeout as sleep } from 'node:timers/promises';

export interface Loop {
  name: string;
  /** Instante da última volta completa. */
  lastRun: () => number;
  /** Termina a volta em andamento e para. */
  stop: () => Promise<void>;
}

/**
 * Repete `tick`, que devolve quantos itens tratou e quantos cabiam. Com lote cheio, continua sem pausa.
 * Erro (banco fora do ar, por exemplo) é registrado e a próxima volta tenta de novo.
 */
export function startLoop(name: string, pollMs: number, tick: () => Promise<{ handled: number; limit: number }>): Loop {
  const stopping = new AbortController();
  let last = Date.now();
  const running = (async () => {
    while (!stopping.signal.aborted) {
      let full = false;
      try {
        const { handled, limit } = await tick();
        full = handled === limit;
        last = Date.now();
      } catch (error) {
        console.error(`${name}:`, error instanceof Error ? error.message : error);
      }
      if (!full) await sleep(pollMs, undefined, { signal: stopping.signal }).catch(() => {});
    }
  })();
  return { name, lastRun: () => last, stop: () => { stopping.abort(); return running; } };
}
