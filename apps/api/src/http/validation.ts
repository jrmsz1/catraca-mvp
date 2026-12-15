import { invalidRequest } from './errors.ts';

export function asObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalidRequest();
  return body as Record<string, unknown>;
}

export function requiredText(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw invalidRequest();
  return value.trim();
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function requiredEmail(value: unknown): string {
  const email = requiredText(value).toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) throw invalidRequest();
  return email;
}
