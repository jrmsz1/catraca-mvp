import type { PartnerPurchaseRequest } from '@catraca/contracts';
import { invalidRequest } from '../http/errors.ts';
import { asObject, requiredEmail } from '../http/validation.ts';
import { cardLast4 } from '../payments/card.ts';

/** Controle (inclusive o nulo, que o PostgreSQL recusa) e metade solta de par substituto. */
const UNSAFE_TEXT = /[\p{Cc}\p{Cs}]/u;

/**
 * Recusa aqui tudo que for inválido no corpo: depois de consultar o evento, a resposta já seria 404 ou 409.
 * As regras de e-mail e de cartão são as da compra; só o caractere de controle é conferido a mais.
 */
export function parsePurchase(body: unknown): PartnerPurchaseRequest {
  const { buyerEmail, cardNumber } = asObject(body);
  const email = requiredEmail(buyerEmail);
  if (UNSAFE_TEXT.test(buyerEmail as string)) throw invalidRequest();
  cardLast4(cardNumber);
  return { buyerEmail: email, cardNumber: cardNumber as string };
}
