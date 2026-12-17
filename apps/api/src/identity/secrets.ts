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

/**
 * Senhas diferentes não podem gerar a mesma chave. O scrypt não distingue duas situações, recusadas no
 * cadastro e, antes da derivação, no login:
 * - caractere nulo: a chave HMAC curta é completada com zeros, e `senha` equivale a `senha\0`;
 * - surrogate isolado: em UTF-8 vira U+FFFD. O próprio U+FFFD também é recusado, porque é o que resta de
 *   bytes que não eram texto: não diz o que foi digitado.
 */
export const isUnambiguous = (password: string): boolean => password.isWellFormed() && !/[\0\uFFFD]/.test(password);

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!isUnambiguous(password)) return false;
  const [scheme, salt, expected] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const key = await derive(password, Buffer.from(salt, 'hex'));
  const expectedKey = Buffer.from(expected, 'hex');
  return key.length === expectedKey.length && timingSafeEqual(key, expectedKey);
}

/** Para tokens de alta entropia (sessão, chave de parceiro), que não são senhas. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
