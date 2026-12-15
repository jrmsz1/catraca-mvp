import { invalidRequest } from '../http/errors.ts';

/** Só os 4 dígitos finais saem daqui: o número completo não chega a banco, mensagem nem log. */
export function cardLast4(cardNumber: unknown): string {
  if (typeof cardNumber !== 'string' || !/^[0-9]{16}$/.test(cardNumber)) throw invalidRequest();
  return cardNumber.slice(-4);
}
