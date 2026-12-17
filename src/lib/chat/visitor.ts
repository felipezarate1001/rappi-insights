import "server-only";
import { cookies } from "next/headers";
import { AppError } from "@/lib/api";
import { serverEnv } from "@/lib/env";
import { verifyVisitorToken, VISITOR_COOKIE } from "@/lib/session";

export async function requireVisitorId(): Promise<string> {
  const store = await cookies();
  const id = verifyVisitorToken(store.get(VISITOR_COOKIE)?.value, serverEnv().SESSION_SECRET);
  if (!id) throw new AppError("Sesión no válida. Recarga la página.", 401);
  return id;
}
