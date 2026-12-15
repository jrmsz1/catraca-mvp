/**
 * Contratos compartilhados entre features. Mudança aqui exige atualizar PRD e contratos afetados
 * e é proibida dentro de uma wave paralela (ver docs/architecture/ADR-008-agent-parallelism.md).
 */

// ---------- Estados ----------
export const EVENT_STATUSES = ['draft', 'published', 'cancelled'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** R11: só evento publicado pode ser cancelado; cancelamento é terminal. */
export const EVENT_TRANSITIONS: Readonly<Record<EventStatus, readonly EventStatus[]>> = {
  draft: ['published'],
  published: ['cancelled'],
  cancelled: [],
};

export const TICKET_STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  pending: ['confirmed', 'declined', 'cancelled'],
  confirmed: ['refunded'],
  declined: [],
  cancelled: [],
  refunded: [],
};

export const TICKET_STATUS_LABELS: Readonly<Record<TicketStatus, string>> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

/** R05: somente estes status ocupam vaga. */
export const SEAT_OCCUPYING_STATUSES: readonly TicketStatus[] = ['pending', 'confirmed'];

/** Estados internos da Saga. Nunca aparecem em API pública. */
export const SAGA_STATES = ['requested', 'processing', 'approved', 'declined', 'cancelled', 'compensated'] as const;
export type SagaState = (typeof SAGA_STATES)[number];

export type UserRole = 'participant' | 'organizer';
export type SalesChannel = 'web' | 'partner';

// ---------- Textos literais do enunciado ----------
export const SOLD_OUT_MESSAGE = 'Ingressos esgotados';

/** R10: a ordem do array é a ordem de avaliação. */
export const CHECKIN_OUTCOMES = [
  { code: 'invalid_for_event', message: 'Ingresso inválido para este evento' },
  { code: 'event_cancelled', message: 'Evento cancelado' },
  { code: 'not_confirmed', message: 'Ingresso não confirmado' },
  { code: 'already_used', message: 'Ingresso já utilizado' },
  { code: 'admitted', message: 'Entrada liberada' },
] as const;
export type CheckinOutcome = (typeof CHECKIN_OUTCOMES)[number]['code'];

// ---------- Gateway simulado ----------
export type PaymentOutcome = 'approved' | 'declined';
export interface GatewayScenario {
  outcome: PaymentOutcome;
  /** Faixa exigida pelo enunciado. */
  briefMs: readonly [number, number];
  /** Faixa sorteada: dentro da do enunciado, com folga para o worker (confirmar em até 5 s). */
  drawMs: readonly [number, number];
}
const FAST = { briefMs: [2_000, 5_000], drawMs: [2_000, 4_000] } as const;
const SLOW = { briefMs: [30_000, 40_000], drawMs: [30_000, 38_000] } as const;
export const GATEWAY_SCENARIOS: Readonly<Record<string, GatewayScenario>> = {
  '0001': { outcome: 'approved', ...FAST },
  '0002': { outcome: 'declined', ...FAST },
  '0003': { outcome: 'approved', ...SLOW },
  '0004': { outcome: 'declined', ...SLOW },
};
export const GATEWAY_DEFAULT_SCENARIO: GatewayScenario = { outcome: 'declined', ...FAST };

// ---------- Outbox ----------
export const PAYMENT_REQUESTED = 'PaymentRequested';
/** O número completo do cartão nunca é persistido: só os 4 dígitos que definem a simulação. */
export interface PaymentRequestedPayload {
  ticketId: string;
  sagaId: string;
  cardLast4: string;
}

// ---------- Leituras compartilhadas ----------
/** Provida por F02, tanto na vitrine quanto na área do organizador. */
export interface EventView {
  id: string;
  name: string;
  venue: string;
  /** ISO 8601 no horário de São Paulo (-03:00). */
  startsAt: string;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  availableSeats: number;
}

/** Provida por F03; única interpretação do ingresso para F05, F06, F07 e F08. */
export interface TicketView {
  ticketId: string;
  code: string;
  eventId: string;
  status: TicketStatus;
  checkedIn: boolean;
}

/** Provida por F03: "Meus ingressos" (R09). */
export interface MyTicketView extends TicketView {
  eventName: string;
  /** ISO 8601 no horário de São Paulo (-03:00). */
  startsAt: string;
  /** Preço pago na compra, não o atual. */
  priceCents: number;
}

/** Provida por F06 (R12). Receita em centavos. */
export interface DashboardView {
  confirmed: number;
  pending: number;
  checkedIn: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

// ---------- API de parceiros (contrato fixo) ----------
export const PARTNER_API_KEY_HEADER = 'x-api-key';
/** Na compra, a ordem do enunciado é: 401, 422, 404, 409. */
export const PARTNER_ERRORS = {
  unauthorized: 401,
  invalid_request: 422,
  event_not_available: 404,
  sold_out: 409,
  ticket_not_found: 404,
} as const;
export type PartnerErrorCode = keyof typeof PARTNER_ERRORS;
export interface PartnerEvent {
  id: string;
  name: string;
  startsAt: string;
  priceCents: number;
  availableSeats: number;
}
export interface PartnerPurchaseRequest {
  buyerEmail: string;
  cardNumber: string;
}
export interface PartnerPurchaseResponse {
  ticketId: string;
  code: string;
  status: 'pending';
}
