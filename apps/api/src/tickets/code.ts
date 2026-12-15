import { randomInt } from 'node:crypto';

// Sem I, O, 0 e 1, que se confundem quando o código é lido em voz alta ou digitado.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const newTicketCode = (): string =>
  Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
