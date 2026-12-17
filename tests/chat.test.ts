import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { createTestDb, insertSeries, refresh } from "./helpers/db";
import type { Db } from "@/lib/db/types";
import { createChatTools } from "@/lib/chat/tools";
import { getDatasetInfo } from "@/lib/analytics/service";
import {
  deleteConversation, ensureConversation, getConversationMessages, listConversations, saveMessages, truncateMessages,
} from "@/lib/chat/repository";

let pg: PGlite;
let db: Db;

beforeAll(async () => {
  ({ pg, db } = await createTestDb());
  const values = Array.from({ length: 720 }, (_, i) => (i >= 360 && i < 390 ? 100_000 : 200_000));
  await insertSeries(pg, "2026-03-02T07:00:00", values);
  await refresh(pg);
});

afterAll(async () => {
  await pg.close();
});

const opts = { toolCallId: "t1", messages: [] } as never;

describe("herramientas del asistente", () => {
  it("devuelven las mismas cifras que el SQL directo y reportan los filtros aplicados", async () => {
    const info = await getDatasetInfo(db);
    const tools = createChatTools((fn) => fn(db), { franja: "todo", dias: "todos", sens: 15 }, info);
    const out = (await tools.resumen_disponibilidad.execute!({}, opts)) as { filtros_aplicados: string; resumen: { degradedSeconds: number; incidents: number } };

    const { rows } = await db.query<{ degraded: string; incidents: number }>(
      "SELECT degraded_seconds AS degraded, incidents FROM fn_summary('2026-03-02 00:00-05', '2026-03-03 00:00-05')",
    );
    expect(out.resumen.degradedSeconds).toBe(Number(rows[0].degraded));
    expect(out.resumen.incidents).toBe(rows[0].incidents);
    expect(out.filtros_aplicados).toContain("2026-03-02");
  });

  it("el listado de caídas respeta el límite y expone ids reutilizables en el detalle", async () => {
    const info = await getDatasetInfo(db);
    const tools = createChatTools((fn) => fn(db), { franja: "todo", dias: "todos", sens: 15 }, info);
    const list = (await tools.listar_caidas.execute!({ orden: "severidad", limite: 5, visualizar: true }, opts)) as {
      caidas: { id: string; codigo: string }[];
    };
    expect(list.caidas).toHaveLength(1);
    const detail = (await tools.detalle_caida.execute!({ id: list.caidas[0].id }, opts)) as { caida: { codigo: string } };
    expect(detail.caida.codigo).toBe(list.caidas[0].codigo);
  });

  it("valida la entrada del modelo con Zod (rechaza sensibilidades no soportadas)", async () => {
    const info = await getDatasetInfo(db);
    const tools = createChatTools((fn) => fn(db), { franja: "todo", dias: "todos", sens: 15 }, info);
    const schema = tools.resumen_disponibilidad.inputSchema as unknown as { safeParse: (v: unknown) => { success: boolean } };
    expect(schema.safeParse({ sensibilidad: 42 }).success).toBe(false);
    expect(schema.safeParse({ desde: "2026-03-02; DROP TABLE x" }).success).toBe(false);
  });
});

describe("historial de conversaciones", () => {
  it("aísla las conversaciones por visitante", async () => {
    const alice = randomUUID();
    const bob = randomUUID();
    const conv = randomUUID();
    expect(await ensureConversation(db, alice, conv, "Pregunta de Alice")).toBe(true);
    await saveMessages(db, alice, conv, [{ id: "m1", role: "user", parts: [{ type: "text", text: "hola" }] }]);

    expect(await ensureConversation(db, bob, conv, "intento")).toBe(false);
    expect(await getConversationMessages(db, bob, conv)).toBeNull();
    expect(await listConversations(db, bob)).toHaveLength(0);
    expect(await deleteConversation(db, bob, conv)).toBe(false);

    const msgs = await getConversationMessages(db, alice, conv);
    expect(msgs?.[0].parts).toEqual([{ type: "text", text: "hola" }]);
    expect(await deleteConversation(db, alice, conv)).toBe(true);
  });

  it("'Reintentar' recorta la respuesta fallida sin tocar mensajes de otros visitantes", async () => {
    const alice = randomUUID();
    const conv = randomUUID();
    await ensureConversation(db, alice, conv, "p");
    const text = (t: string) => [{ type: "text" as const, text: t }];
    await saveMessages(db, alice, conv, [
      { id: "u1", role: "user", parts: text("¿disponibilidad?") },
      { id: "a1", role: "assistant", parts: text("99,39 %") },
      { id: "u2", role: "user", parts: text("¿y la primera?") },
      { id: "a2", role: "assistant", parts: text("respuesta cortada…") },
    ]);

    await truncateMessages(db, randomUUID(), conv, 2); // otro visitante: sin efecto
    expect(await getConversationMessages(db, alice, conv)).toHaveLength(4);

    await truncateMessages(db, alice, conv, 2);
    await saveMessages(db, alice, conv, [
      { id: "u1", role: "user", parts: text("¿disponibilidad?") },
      { id: "a1", role: "assistant", parts: text("99,39 %") },
      { id: "u2", role: "user", parts: text("¿y la primera?") },
      { id: "a3", role: "assistant", parts: text("25 min 20 s") },
    ]);
    const msgs = await getConversationMessages(db, alice, conv);
    expect(msgs?.map((m) => m.id)).toEqual(["u1", "a1", "u2", "a3"]);
  });
});
