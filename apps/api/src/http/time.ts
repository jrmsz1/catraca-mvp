const SAO_PAULO_OFFSET_MS = 3 * 60 * 60 * 1000;

export const toSaoPaulo = (date: Date): string =>
  `${new Date(date.getTime() - SAO_PAULO_OFFSET_MS).toISOString().slice(0, 19)}-03:00`;
