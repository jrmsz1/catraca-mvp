import type { EventStatus } from '@catraca/contracts';

/** Só apresentação. Dinheiro é sempre centavo inteiro: nenhuma conta passa por fração. */
export function formatCents(cents: number): string {
  const digits = String(cents).padStart(3, '0');
  return `R$ ${digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, '.')},${digits.slice(-2)}`;
}

export const centsToInput = (cents: number): string => formatCents(cents).slice(3);

const BRAZILIAN = /^(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/;
/** Ponto seguido de uma ou duas casas só pode ser decimal: `150.00`. Com três, é milhar: `1.500`. */
const DECIMAL_POINT = /^(\d+)\.(\d{1,2})$/;

/** Reais digitados viram centavos; `null` quando o texto não é um valor. */
export function parseReais(text: string): number | null {
  const value = text.trim().replace(/^R\$\s*/, '');
  const match = BRAZILIAN.exec(value) ?? DECIMAL_POINT.exec(value);
  if (!match) return null;
  const cents = Number(match[1]!.replaceAll('.', '') + (match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * A API fala em horário de São Paulo (-03:00), e a tela também, qualquer que seja o fuso do navegador:
 * por isso as conversões são de texto, sem `Date`.
 */
export function formatDateTime(startsAt: string): string {
  const [date, time] = startsAt.split('T') as [string, string];
  return `${date.split('-').reverse().join('/')} às ${time.slice(0, 5)}`;
}

/** Para `<input type="datetime-local">`. */
export const toInputDateTime = (startsAt: string): string => startsAt.slice(0, 16);

export function fromInputDateTime(value: string): string | null {
  const match = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.exec(value);
  return match ? `${match[0]}:00-03:00` : null;
}

export const EVENT_STATUS_LABELS: Readonly<Record<EventStatus, string>> = {
  draft: 'rascunho',
  published: 'publicado',
  cancelled: 'cancelado',
};
