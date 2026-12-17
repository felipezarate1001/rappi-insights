import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { withReadOnly } from "@/lib/db/pool";
import { getDatasetInfo } from "@/lib/analytics/service";
import { filtersFromSearchParams, resolveFilters, type ResolvedFilters } from "@/lib/analytics/filters";
import type { DatasetInfo } from "@/lib/analytics/types";

export class AppError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

// Manejo centralizado: errores esperados → mensaje claro; inesperados → 500 genérico (detalle solo en logs).
export async function handle<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await fn());
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof ZodError) {
      return NextResponse.json({ error: err.issues.map((i) => i.message).join("; ") }, { status: 400 });
    }
    console.error("[api]", err);
    return NextResponse.json({ error: "No fue posible consultar los datos. Intenta de nuevo." }, { status: 500 });
  }
}

// Los datos son históricos e inmutables tras la importación: la metadata se cachea por proceso.
let infoCache: { value: DatasetInfo; at: number } | undefined;
const INFO_TTL_MS = 10 * 60 * 1000;

export async function datasetInfo(): Promise<DatasetInfo> {
  if (infoCache && Date.now() - infoCache.at < INFO_TTL_MS) return infoCache.value;
  const value = await withReadOnly(getDatasetInfo);
  infoCache = { value, at: Date.now() };
  return value;
}

export async function filtersFromRequest(req: Request): Promise<{ filters: ResolvedFilters; info: DatasetInfo }> {
  const info = await datasetInfo();
  const filters = resolveFilters(filtersFromSearchParams(new URL(req.url).searchParams), info);
  return { filters, info };
}
