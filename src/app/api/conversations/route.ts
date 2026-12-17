import { handle } from "@/lib/api";
import { db } from "@/lib/db/pool";
import { listConversations } from "@/lib/chat/repository";
import { requireVisitorId } from "@/lib/chat/visitor";

export async function GET() {
  return handle(async () => ({ conversations: await listConversations(db, await requireVisitorId()) }));
}
