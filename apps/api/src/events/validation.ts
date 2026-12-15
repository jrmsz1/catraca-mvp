import { invalidRequest } from '../http/errors.ts';
import { asObject, requiredText } from '../http/validation.ts';

export interface EventInput {
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
}

const POSTGRES_INTEGER_MAX = 2_147_483_647;

function positiveInteger(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > POSTGRES_INTEGER_MAX) throw invalidRequest();
  return value;
}

const ISO_WITH_OFFSET = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function dateTime(value: unknown): Date {
  const match = typeof value === 'string' ? ISO_WITH_OFFSET.exec(value) : null;
  if (!match) throw invalidRequest();
  const date = new Date(match[0]);
  // O Date do JavaScript pode aceitar 31 de fevereiro e avançar para março.
  const daysInMonth = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
  // O offset pode levar 9999-12-31 ao ano 10000, que não cabe no formato devolvido.
  if (Number.isNaN(date.getTime()) || Number(match[3]) > daysInMonth || date.getUTCFullYear() > 9999) throw invalidRequest();
  return date;
}

/** R01: o início precisa estar no futuro ao criar e ao editar. */
export function assertFuture(startsAt: Date): void {
  if (startsAt.getTime() <= Date.now()) throw invalidRequest();
}

const FIELDS: { [K in keyof EventInput]: (value: unknown) => EventInput[K] } = {
  name: requiredText,
  venue: requiredText,
  startsAt: dateTime,
  capacity: positiveInteger,
  priceCents: positiveInteger,
};

/** Só os campos presentes. Campo desconhecido, como status ou organizador, é ignorado. */
export function parseEventPatch(body: unknown): Partial<EventInput> {
  const source = asObject(body);
  return Object.fromEntries(
    Object.entries(FIELDS).flatMap(([key, parse]) => (source[key] === undefined ? [] : [[key, parse(source[key])]])),
  );
}

export function parseNewEvent(body: unknown): EventInput {
  const input = parseEventPatch(body);
  if (Object.keys(FIELDS).some((key) => !(key in input))) throw invalidRequest();
  assertFuture(input.startsAt!);
  return input as EventInput;
}
