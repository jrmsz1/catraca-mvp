const MAX_SECONDS = 30;

/** 1, 2, 4, 8, 16 e então 30 s. Limita a espera, não as tentativas: nenhum pagamento é descartado (ADR-004). */
export const backoffSeconds = (attempts: number): number => Math.min(2 ** Math.max(attempts - 1, 0), MAX_SECONDS);

export const errorSummary = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 500);
