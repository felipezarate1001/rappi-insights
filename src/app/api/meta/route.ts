import { datasetInfo, handle } from "@/lib/api";

export async function GET() {
  return handle(datasetInfo);
}
