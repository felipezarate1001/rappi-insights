"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { filtersFromSearchParams, type Filters } from "@/lib/analytics/filters";

const KEYS = ["from", "to", "franja", "dias", "sens"] as const;

// Los filtros viven en la URL: enlaces compartibles y una sola fuente de verdad
// para dashboard, tabla de caídas y contexto del chatbot.
export function useFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo(() => filtersFromSearchParams(new URLSearchParams(params.toString())), [params]);

  const query = useMemo(() => {
    const q = new URLSearchParams();
    for (const k of KEYS) {
      const v = params.get(k);
      if (v) q.set(k, v);
    }
    return q.toString();
  }, [params]);

  const setFilters = useCallback(
    (patch: Partial<Filters>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === null || v === "") next.delete(k);
        else next.set(k, String(v));
      }
      const s = next.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const clear = useCallback(() => router.replace(pathname, { scroll: false }), [pathname, router]);
  const isDirty = KEYS.some((k) => params.get(k));

  return { filters, query, setFilters, clear, isDirty };
}
