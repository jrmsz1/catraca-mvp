import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await derive(password, salt)).toString('hex')}`;
}

/** Bloco do HMAC-SHA256 que o scrypt usa sobre a senha: chave maior que isso é trocada pelo próprio SHA-256. */
const HMAC_BLOCK_BYTES = 64;

const hasNoAmbiguousCharacter = (password: string): boolean => password.isWellFormed() && !/[\0\uFFFD]/.test(password);

/**
 * Texto que daria ao scrypt a mesma chave que `password`, ou `null`. Só existe para senha de mais de 64 bytes cujo
 * SHA-256, sem os zeros finais que o HMAC acrescentaria de novo, é UTF-8 válido: cerca de 1 em 120 milhões.
 */
export function hmacTwin(password: string): string | null {
  const bytes = Buffer.from(password, 'utf8');
  if (bytes.length <= HMAC_BLOCK_BYTES) return null;
  const digest = createHash('sha256').update(bytes).digest();
  let end = digest.length;
  while (end > 0 && digest[end - 1] === 0) end -= 1;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(digest.subarray(0, end));
  } catch {
    return null;
  }
}

/**
 * Senhas diferentes não podem gerar a mesma chave. O scrypt não distingue três situações, recusadas no
 * cadastro e, antes da derivação, no login:
 * - caractere nulo: a chave HMAC curta é completada com zeros, e `senha` equivale a `senha\0`;
 * - surrogate isolado: em UTF-8 vira U+FFFD. O próprio U+FFFD também é recusado, porque é o que resta de
 *   bytes que não eram texto: não diz o que foi digitado;
 * - senha de mais de 64 bytes cujo SHA-256 também é uma senha aceita: o HMAC usa o SHA-256 no lugar dela, e
 *   as duas dariam a mesma chave. A recusa fica com a longa; a curta continua válida.
 */
export const isUnambiguous = (password: string): boolean => {
  if (!hasNoAmbiguousCharacter(password)) return false;
  const twin = hmacTwin(password);
  return twin === null || !hasNoAmbiguousCharacter(twin);
};

/**
 * Regra com que a senha foi cadastrada (`users.password_rule`). 1: `isUnambiguous` completo. 0: conta anterior à
 * regra da senha longa, que não dá para classificar sem a senha; só nulo e Unicode inválido são recusados.
 */
export type PasswordRule = 0 | 1;

export async function verifyPassword(password: string, stored: string, rule: PasswordRule = 1): Promise<boolean> {
  if (!(rule === 1 ? isUnambiguous(password) : hasNoAmbiguousCharacter(password))) return false;
  const [scheme, salt, expected] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const key = await derive(password, Buffer.from(salt, 'hex'));
  const expectedKey = Buffer.from(expected, 'hex');
  return key.length === expectedKey.length && timingSafeEqual(key, expectedKey);
}

/** Para tokens de alta entropia (sessão, chave de parceiro), que não são senhas. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
