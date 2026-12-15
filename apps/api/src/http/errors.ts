import { STATUS_CODES } from 'node:http';
import type { Socket } from 'node:net';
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

const INVALID_REQUEST_BODY = JSON.stringify({ error: 'invalid_request' });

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
  app.server.on('checkExpectation', (_request, response) => {
    response.writeHead(417, { 'content-type': 'application/json' }).end(INVALID_REQUEST_BODY);
  });
}

/** Erros do roteador não passam por hooks nem por setErrorHandler: URL que não decodifica ou parâmetro longo demais. */
export function sendRouterError(error: { code?: string }, reply: FastifyReply): void {
  if (error.code === 'FST_ERR_MAX_PARAM_LENGTH') reply.code(404).send({ error: 'not_found' });
  else reply.code(422).send({ error: 'invalid_request' });
}

/** Bytes que o parser HTTP do Node recusa: não existe requisição nem reply, só o socket. */
export function sendProtocolError(error: Error & { code?: string }, socket: Socket): void {
  if (error.code === 'ECONNRESET' || !socket.writable) return;
  const status = { HPE_HEADER_OVERFLOW: 431, ERR_HTTP_REQUEST_TIMEOUT: 408 }[error.code ?? ''] ?? 400;
  socket.end(
    `HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nContent-Type: application/json\r\n` +
      `Content-Length: ${INVALID_REQUEST_BODY.length}\r\nConnection: close\r\n\r\n${INVALID_REQUEST_BODY}`,
  );
}
