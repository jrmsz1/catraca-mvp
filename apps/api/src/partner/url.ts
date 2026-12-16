/** Todo id do produto é bem mais curto: acima disto, é inexistente. É também o limite padrão do roteador. */
const MAX_ID_LENGTH = 100;
const UNKNOWN_ID = '-';
/** Chega à rota como caractere nulo, que nenhum texto válido contém (ver `isMalformedId`). */
const MALFORMED_ID = '%00';

export const isMalformedId = (id: string): boolean => id.includes('\0');

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * O roteador recusa id longo demais ou que não decodifica antes de qualquer hook, sem conferir a chave.
 * Para `rewriteUrl`: em `/api/partner/`, troca esses ids por um que chega à rota e segue a ordem 401, 422, 404.
 * As demais URLs voltam intactas.
 */
export function routablePartnerUrl(url: string): string {
  const end = url.search(/[?#]/);
  const path = end === -1 ? url : url.slice(0, end);
  const segments = path.split('/');
  if (segments[0] !== '' || decode(segments[1] ?? '') !== 'api' || decode(segments[2] ?? '') !== 'partner') return url;
  const routable = segments.map((segment) => {
    const text = decode(segment);
    if (text === null) return MALFORMED_ID;
    return text.length > MAX_ID_LENGTH ? UNKNOWN_ID : segment;
  });
  return routable.join('/') + url.slice(path.length);
}
