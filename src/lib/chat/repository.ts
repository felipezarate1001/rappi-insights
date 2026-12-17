import type { Db } from "@/lib/db/types";
import type { UIMessage } from "ai";

// Persistencia de conversaciones. Toda consulta exige visitor_id: aislamiento entre visitantes.

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

type Row = Record<string, unknown>;
const toIso = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

export async function listConversations(db: Db, visitorId: string): Promise<ConversationSummary[]> {
  const { rows } = await db.query<Row>(
    `SELECT id, title, created_at, updated_at FROM chat_conversations
     WHERE visitor_id = $1 ORDER BY updated_at DESC LIMIT 50`,
    [visitorId],
  );
  return rows.map((r) => ({ id: String(r.id), title: String(r.title), createdAt: toIso(r.created_at), updatedAt: toIso(r.updated_at) }));
}

export async function getConversationMessages(db: Db, visitorId: string, conversationId: string): Promise<UIMessage[] | null> {
  const owner = await db.query<Row>("SELECT 1 FROM chat_conversations WHERE id = $1 AND visitor_id = $2", [conversationId, visitorId]);
  if (!owner.rows.length) return null;
  const { rows } = await db.query<Row>(
    "SELECT id, role, parts, created_at FROM chat_messages WHERE conversation_id = $1 ORDER BY position",
    [conversationId],
  );
  return rows.map((r) => ({
    id: String(r.id),
    role: r.role as UIMessage["role"],
    parts: (typeof r.parts === "string" ? JSON.parse(r.parts) : r.parts) as UIMessage["parts"],
    metadata: { createdAt: toIso(r.created_at) },
  }));
}

/** Crea la conversación si no existe. Devuelve false si el id pertenece a otro visitante. */
export async function ensureConversation(db: Db, visitorId: string, conversationId: string, title: string): Promise<boolean> {
  const { rows } = await db.query<Row>(
    `INSERT INTO chat_conversations (id, visitor_id, title) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING
     RETURNING id`,
    [conversationId, visitorId, title.slice(0, 120)],
  );
  if (rows.length) return true;
  const owner = await db.query("SELECT 1 FROM chat_conversations WHERE id = $1 AND visitor_id = $2", [conversationId, visitorId]);
  return owner.rows.length > 0;
}

export async function saveMessages(db: Db, visitorId: string, conversationId: string, messages: UIMessage[]): Promise<void> {
  const owner = await db.query("SELECT 1 FROM chat_conversations WHERE id = $1 AND visitor_id = $2", [conversationId, visitorId]);
  if (!owner.rows.length) return;
  for (const [position, m] of messages.entries()) {
    await db.query(
      `INSERT INTO chat_messages (id, conversation_id, role, parts, position)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (id) DO UPDATE SET parts = EXCLUDED.parts, position = EXCLUDED.position`,
      [m.id, conversationId, m.role, JSON.stringify(m.parts), position],
    );
  }
  await db.query("UPDATE chat_conversations SET updated_at = now() WHERE id = $1", [conversationId]);
}

/** Elimina los mensajes desde la posición indicada (para "Reintentar" una respuesta). */
export async function truncateMessages(db: Db, visitorId: string, conversationId: string, fromPosition: number): Promise<void> {
  await db.query(
    `DELETE FROM chat_messages m USING chat_conversations c
     WHERE m.conversation_id = c.id AND c.id = $1 AND c.visitor_id = $2 AND m.position >= $3`,
    [conversationId, visitorId, fromPosition],
  );
}

export async function deleteConversation(db: Db, visitorId: string, conversationId: string): Promise<boolean> {
  const { rows } = await db.query<Row>(
    "DELETE FROM chat_conversations WHERE id = $1 AND visitor_id = $2 RETURNING id",
    [conversationId, visitorId],
  );
  return rows.length > 0;
}

export async function countRecentUserMessages(db: Db, visitorId: string): Promise<number> {
  const { rows } = await db.query<Row>(
    `SELECT COUNT(*) AS n FROM chat_messages m
     JOIN chat_conversations c ON c.id = m.conversation_id
     WHERE c.visitor_id = $1 AND m.role = 'user' AND m.created_at > now() - interval '1 hour'`,
    [visitorId],
  );
  return Number(rows[0]?.n ?? 0);
}
