import { z } from "zod";
import { AppError, handle } from "@/lib/api";
import { db } from "@/lib/db/pool";
import { deleteConversation, getConversationMessages } from "@/lib/chat/repository";
import { requireVisitorId } from "@/lib/chat/visitor";

type Ctx = { params: Promise<{ id: string }> };

async function conversationId(ctx: Ctx): Promise<string> {
  const parsed = z.uuid().safeParse((await ctx.params).id);
  if (!parsed.success) throw new AppError("Conversación no encontrada", 404);
  return parsed.data;
}

export async function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const messages = await getConversationMessages(db, await requireVisitorId(), await conversationId(ctx));
    if (!messages) throw new AppError("Conversación no encontrada", 404);
    return { messages };
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const ok = await deleteConversation(db, await requireVisitorId(), await conversationId(ctx));
    if (!ok) throw new AppError("Conversación no encontrada", 404);
    return { ok: true };
  });
}
