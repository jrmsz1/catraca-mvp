import type { FastifyInstance, FastifyReply } from 'fastify';

/** Erro de negócio ou de acesso. O corpo da resposta é sempre {"error": code}. */
export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  constructor(statusCode: number, code: string) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const invalidRequest = (): HttpError => new HttpError(422, 'invalid_request');

/** PostgreSQL recusa o byte nulo em texto; chegando aqui, é entrada inválida do cliente. */
const PG_INVALID_TEXT = '22021';

export function installErrorHandling(app: FastifyInstance): void {
  // Só JSON: com SameSite=Lax, impede que formulário de outra origem acione rota autenticada.
  app.removeContentTypeParser('text/plain');

  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
    if (error instanceof HttpError) return reply.code(error.statusCode).send({ error: error.code });
    // Demais 4xx vêm do próprio Fastify ao ler o corpo: JSON malformado, tipo ou tamanho inválido.
    const badInput = error.code === PG_INVALID_TEXT || (error.statusCode !== undefined && error.statusCode < 500);
    if (badInput) return reply.code(422).send({ error: 'invalid_request' });
    request.log.error(error);
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found' }));
}

/** Erros do roteador não passam por hooks nem por setErrorHandler: URL que não decodifica ou parâmetro longo demais. */
export function sendRouterError(error: { code?: string }, reply: FastifyReply): void {
  if (error.code === 'FST_ERR_MAX_PARAM_LENGTH') reply.code(404).send({ error: 'not_found' });
  else reply.code(422).send({ error: 'invalid_request' });
}
