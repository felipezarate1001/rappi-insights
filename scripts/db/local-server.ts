// PostgreSQL local sin instalación: PGlite (Postgres 17 compilado a WASM) expuesto por socket
// con el protocolo estándar. Sirve para desarrollo y pruebas; en producción se usa Neon.
// DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import path from "node:path";

const port = Number(process.env.LOCAL_PG_PORT ?? 54322);
const dataDir = path.resolve(import.meta.dirname, "../../.pglite");

const db = await PGlite.create({ dataDir });
const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1" });
await server.start();
console.log(`PostgreSQL local (PGlite) escuchando en postgresql://postgres:postgres@127.0.0.1:${port}/postgres`);
console.log(`Datos persistidos en ${dataDir}. Ctrl+C para detener.`);

const shutdown = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
