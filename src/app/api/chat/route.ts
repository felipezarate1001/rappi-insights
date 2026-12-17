import { google } from "@ai-sdk/google";
import {
  convertToModelMessages, createIdGenerator, createUIMessageStreamResponse, isStepCount,
  streamText, toUIMessageStream, type UIMessage,
} from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, datasetInfo } from "@/lib/api";
import { db, withReadOnly } from "@/lib/db/pool";
import { serverEnv } from "@/lib/env";
import { filtersSchema, resolveFilters } from "@/lib/analytics/filters";
import { createChatTools } from "@/lib/chat/tools";
import { buildSystemPrompt } from "@/lib/chat/system-prompt";
import { isOverloadError, withFallback } from "@/lib/chat/model";
import { requireVisitorId } from "@/lib/chat/visitor";
import {
  countRecentUserMessages, ensureConversation, getConversationMessages, saveMessages, truncateMessages,
} from "@/lib/chat/repository";

export const maxDuration = 60;

const MAX_INPUT_CHARS = 2000;
const MAX_HISTORY = 24;

// El cliente solo envía el ÚLTIMO mensaje: el historial se carga desde PostgreSQL.
// Así nadie puede inyectar resultados de herramientas falsos en el contexto del modelo.
const bodySchema = z.object({
  id: z.uuid(),
  message: z.object({
    id: z.string().min(1).max(100),
    role: z.literal("user"),
    parts: z
      .array(z.object({ type: z.literal("text"), text: z.string().trim().min(1).max(MAX_INPUT_CHARS) }))
      .min(1)
      .max(1),
  }),
  filters: filtersSchema.optional(),
});

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(req: Request) {
  const env = serverEnv();
  if (!env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return errorResponse("El asistente no está configurado: falta GOOGLE_GENERATIVE_AI_API_KEY en el servidor.", 503);
  }

  let visitorId: string;
  try {
    visitorId = await requireVisitorId();
  } catch (err) {
    return errorResponse((err as AppError).message, 401);
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Mensaje inválido o demasiado largo (máx. 2.000 caracteres).", 400);
  const { id: conversationId, message, filters: rawFilters } = parsed.data;

  if ((await countRecentUserMessages(db, visitorId)) >= env.CHAT_RATE_LIMIT_PER_HOUR) {
    return errorResponse("Alcanzaste el límite de preguntas por hora. Intenta de nuevo más tarde.", 429);
  }

  const title = message.parts[0].text.replace(/\s+/g, " ").slice(0, 80);
  if (!(await ensureConversation(db, visitorId, conversationId, title))) {
    return errorResponse("Conversación no encontrada.", 404);
  }

  const info = await datasetInfo();
  const baseFilters = filtersSchema.parse(rawFilters ?? {});
  const resolved = resolveFilters(baseFilters, info);
  const tools = createChatTools((fn) => withReadOnly(fn), baseFilters, info);

  let previous = (await getConversationMessages(db, visitorId, conversationId)) ?? [];
  // "Reintentar": el cliente reenvía un mensaje que ya existe; se descarta desde él en adelante
  // (incluida la respuesta fallida) para regenerar sin duplicar el historial.
  const retryAt = previous.findIndex((m) => m.id === message.id);
  if (retryAt >= 0) {
    if (previous[retryAt].role !== "user") return errorResponse("Mensaje inválido.", 400);
    await truncateMessages(db, visitorId, conversationId, retryAt);
    previous = previous.slice(0, retryAt);
  }
  const userMessage: UIMessage = { ...message, metadata: { createdAt: new Date().toISOString() } };
  const messages = [...previous, userMessage];
  await saveMessages(db, visitorId, conversationId, messages);

  const result = streamText({
    model: withFallback(google(env.AI_MODEL), env.AI_FALLBACK_MODEL ? google(env.AI_FALLBACK_MODEL) : null),
    instructions: buildSystemPrompt(info, resolved),
    messages: await convertToModelMessages(messages.slice(-MAX_HISTORY), { tools, ignoreIncompleteToolCalls: true }),
    tools,
    stopWhen: isStepCount(6),
    maxOutputTokens: 1500,
    temperature: 0.2,
    abortSignal: req.signal,
  });

  // Garantiza que onEnd (persistencia) se ejecute aunque el cliente cierre la conexión.
  result.consumeStream();

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      tools,
      originalMessages: messages,
      generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
      messageMetadata: ({ part }) => (part.type === "start" ? { createdAt: new Date().toISOString() } : undefined),
      onEnd: async ({ messages: finalMessages }) => {
        try {
          await saveMessages(db, visitorId, conversationId, finalMessages);
        } catch (err) {
          console.error("[chat] no se pudo guardar la conversación", err);
        }
      },
      onError: (err) => {
        console.error("[chat]", err);
        const msg = err instanceof Error ? err.message : "";
        if (isOverloadError(err) && !/quota|429/i.test(msg)) {
          return "El proveedor de IA está con alta demanda en este momento. Intenta de nuevo en unos segundos.";
        }
        if (/quota|rate|429/i.test(msg)) return "El proveedor de IA alcanzó su límite de uso. Intenta en un minuto.";
        if (/api key|permission|401|403/i.test(msg)) return "La clave del proveedor de IA no es válida.";
        return "Ocurrió un error generando la respuesta. Intenta de nuevo.";
      },
    }),
  });
}
