import { AppError, filtersFromRequest, handle } from "@/lib/api";
import { withReadOnly } from "@/lib/db/pool";
import { getIncidentDetail } from "@/lib/analytics/service";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { filters } = await filtersFromRequest(req);
    const detail = await withReadOnly((db) => getIncidentDetail(db, id, filters.threshold));
    if (!detail) throw new AppError("Identificador de caída inválido", 400);
    return detail;
  });
}
