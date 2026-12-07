import crypto from 'crypto';

// Unsubscribe links: /u/<leadId>.<signature>. The signature is an HMAC of the lead id with a key derived
// from SESSION_SECRET (domain-separated), so a link cannot be guessed or moved to another lead.
// No expiry: a link in an old message must still work.

const SEPARADOR = '.';

function clave(secreto: string) {
  return crypto.createHash('sha256').update(`unsubscribe|${secreto}`).digest();
}

function firma(leadId: string, secreto: string) {
  return crypto.createHmac('sha256', clave(secreto)).update(leadId).digest('base64url').slice(0, 32);
}

export function unsubscribeToken(leadId: string, secreto: string): string {
  return `${leadId}${SEPARADOR}${firma(leadId, secreto)}`;
}

/** The lead id when the token is authentic, otherwise null. Constant-time comparison. */
export function verifyUnsubscribeToken(token: string, secreto: string): string | null {
  if (typeof token !== 'string' || token.length > 200) return null;
  const i = token.lastIndexOf(SEPARADOR);
  if (i <= 0) return null;
  const leadId = token.slice(0, i);
  const recibida = Buffer.from(token.slice(i + 1));
  const esperada = Buffer.from(firma(leadId, secreto));
  if (recibida.length !== esperada.length || !crypto.timingSafeEqual(recibida, esperada)) return null;
  return leadId;
}
