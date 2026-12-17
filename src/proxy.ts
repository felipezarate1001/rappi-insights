import { NextResponse, type NextRequest } from "next/server";
import { createVisitorToken, verifyVisitorToken, VISITOR_COOKIE, VISITOR_MAX_AGE } from "@/lib/session";

// Garantiza que cada visitante tenga una cookie de sesión firmada antes de usar el asistente.
export function proxy(request: NextRequest) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return NextResponse.next();
  if (verifyVisitorToken(request.cookies.get(VISITOR_COOKIE)?.value, secret)) return NextResponse.next();

  const { token } = createVisitorToken(secret);
  // Se inyecta también en la petición actual para que el handler la vea en esta misma solicitud.
  request.cookies.set(VISITOR_COOKIE, token);
  const response = NextResponse.next({ request });
  response.cookies.set(VISITOR_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: VISITOR_MAX_AGE,
  });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon|apple-icon|opengraph-image|manifest|favicon.ico|.*\\.(?:svg|png|jpg|webp)$).*)"],
};
