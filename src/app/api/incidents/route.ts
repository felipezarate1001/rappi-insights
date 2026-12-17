import { z } from "zod";
import { filtersFromRequest, handle } from "@/lib/api";
import { withReadOnly } from "@/lib/db/pool";
import { getIncidents, INCIDENT_SORTS, type IncidentSort } from "@/lib/analytics/service";

const querySchema = z.object({
  sort: z.enum(Object.keys(INCIDENT_SORTS) as [IncidentSort, ...IncidentSort[]]).default("inicio"),
  severity: z.enum(["critica", "alta", "moderada"]).optional(),
});

export async function GET(req: Request) {
  return handle(async () => {
    const { filters } = await filtersFromRequest(req);
    const sp = new URL(req.url).searchParams;
    const q = querySchema.parse({ sort: sp.get("sort") ?? undefined, severity: sp.get("severity") ?? undefined });
    const incidents = await withReadOnly((db) => getIncidents(db, filters, { sort: q.sort, severity: q.severity, limit: 500 }));
    return { filters, incidents };
  });
}
