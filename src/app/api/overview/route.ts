import { filtersFromRequest, handle } from "@/lib/api";
import { withReadOnly } from "@/lib/db/pool";
import { getOverview } from "@/lib/analytics/service";

export async function GET(req: Request) {
  return handle(async () => {
    const { filters, info } = await filtersFromRequest(req);
    return withReadOnly((db) => getOverview(db, filters, info));
  });
}
