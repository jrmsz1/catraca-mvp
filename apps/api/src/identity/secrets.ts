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
 * O scrypt usa a senha como chave HMAC, que completa chaves curtas com zeros: `senha` e `senha\0` geram
 * a mesma chave. Por isso o caractere nulo é recusado aqui, antes da derivação, e também no cadastro.
 */
export const hasNullCharacter = (password: string): boolean => password.includes('\0');

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (hasNullCharacter(password)) return false;
  const [scheme, salt, expected] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const key = await derive(password, Buffer.from(salt, 'hex'));
  const expectedKey = Buffer.from(expected, 'hex');
  return key.length === expectedKey.length && timingSafeEqual(key, expectedKey);
}

/** Para tokens de alta entropia (sessão, chave de parceiro), que não são senhas. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
