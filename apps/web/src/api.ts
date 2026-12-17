import type { DashboardView, EventView, MyTicketView, PartnerPurchaseResponse, UserRole } from '@catraca/contracts';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export type EventInput = Pick<EventView, 'name' | 'venue' | 'startsAt' | 'capacity' | 'priceCents'>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** A sessão vai no cookie HttpOnly, que o navegador envia sozinho e esta página não consegue ler. */
async function call<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(`/api${path}`, {
      method,
      // Sem corpo, sem Content-Type: a API recusa JSON vazio.
      ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    data = response.status === 204 ? undefined : await response.json();
  } catch {
    throw new ApiError(0, 'unavailable');
  }
  if (!response.ok) throw new ApiError(response.status, (data as { error?: string }).error ?? 'unavailable');
  return data as T;
}

const event = (id: string): string => `/events/${encodeURIComponent(id)}`;

export const api = {
  me: () => call<User>('GET', '/auth/me'),
  signup: (input: { name: string; email: string; password: string }) => call<User>('POST', '/auth/signup', input),
  login: (input: { email: string; password: string }) => call<User>('POST', '/auth/login', input),
  logout: () => call<void>('POST', '/auth/logout'),

  eventsOnSale: () => call<EventView[]>('GET', '/events'),
  eventOnSale: (id: string) => call<EventView>('GET', event(id)),
  purchase: (id: string, cardNumber: string) =>
    call<PartnerPurchaseResponse>('POST', `${event(id)}/purchases`, { cardNumber }),
  myTickets: () => call<MyTicketView[]>('GET', '/me/tickets'),

  ownEvents: () => call<EventView[]>('GET', '/organizer/events'),
  createEvent: (input: EventInput) => call<EventView>('POST', '/organizer/events', input),
  ownEvent: (id: string) => call<EventView>('GET', `/organizer${event(id)}`),
  updateEvent: (id: string, changes: Partial<EventInput>) => call<EventView>('PATCH', `/organizer${event(id)}`, changes),
  publishEvent: (id: string) => call<EventView>('POST', `/organizer${event(id)}/publish`),
  cancelEvent: (id: string) => call<EventView>('POST', `/organizer${event(id)}/cancel`),
  checkIn: (id: string, code: string) =>
    call<{ message: string }>('POST', `/organizer${event(id)}/checkins`, { code }),
  dashboard: (id: string) => call<DashboardView>('GET', `/organizer${event(id)}/dashboard`),
};
