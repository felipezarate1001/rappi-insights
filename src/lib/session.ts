import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

// Identidad anónima de visitante: cookie httpOnly "uuid.firma" (HMAC-SHA256 con SESSION_SECRET).
// Sin login, pero nadie puede leer el historial de otro visitante adivinando o alterando la cookie.

export const VISITOR_COOKIE = "ri_vid";
export const VISITOR_MAX_AGE = 60 * 60 * 24 * 180;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sign(id: string, secret: string): string {
  return createHmac("sha256", secret).update(id).digest("base64url");
}

export function createVisitorToken(secret: string): { id: string; token: string } {
  const id = randomUUID();
  return { id, token: `${id}.${sign(id, secret)}` };
}

export function verifyVisitorToken(token: string | undefined, secret: string): string | null {
  if (!token) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !UUID_RE.test(id)) return null;
  const expected = Buffer.from(sign(id, secret));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return id;
}
