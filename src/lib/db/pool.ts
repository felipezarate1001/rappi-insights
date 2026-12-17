import "server-only";
import pg from "pg";
import type { Db } from "./types";
import { serverEnv } from "@/lib/env";

// Un pool por proceso (reutilizado entre invocaciones en Vercel Fluid y entre recargas en dev).
const globalForDb = globalThis as unknown as { rwPool?: pg.Pool; roPool?: pg.Pool };

function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: serverEnv().DB_POOL_MAX,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
  });
  pool.on("error", (err) => console.error("[db] error en conexión inactiva", err.message));
  return pool;
}

export function writePool(): pg.Pool {
  globalForDb.rwPool ??= createPool(serverEnv().DATABASE_URL);
  return globalForDb.rwPool;
}

function readPool(): pg.Pool {
  const env = serverEnv();
  if (!env.DATABASE_URL_READONLY) return writePool();
  globalForDb.roPool ??= createPool(env.DATABASE_URL_READONLY);
  return globalForDb.roPool;
}

/**
 * Ejecuta consultas analíticas en una transacción READ ONLY con statement_timeout.
 * Es la única vía que usan dashboard y chatbot para leer métricas.
 */
export async function withReadOnly<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await readPool().connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '8s'");
    const result = await fn(client as unknown as Db);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export const db: Db = {
  query: (text, params) => writePool().query(text, params as unknown[]) as never,
};
