// Crea (o actualiza) el rol de solo lectura del chatbot a partir de db/roles/readonly_role.sql.
// Uso: READONLY_PASSWORD=<clave fuerte> npm run db:readonly
import { readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const password = process.env.READONLY_PASSWORD ?? "";
if (password.length < 16 || !/^[A-Za-z0-9_-]+$/.test(password)) {
  console.error("Define READONLY_PASSWORD (mín. 16 caracteres: letras, números, _ o -).");
  process.exit(1);
}
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("Falta DATABASE_URL");
  process.exit(1);
}

const sql = (await readFile(path.resolve(import.meta.dirname, "../../db/roles/readonly_role.sql"), "utf8"))
  .replace(
    "CREATE ROLE rappi_ai_reader WITH LOGIN PASSWORD 'cambia-esta-clave';",
    // Función de reemplazo: con un string, "$$" se interpretaría como un patrón especial.
    () => `DO $$ BEGIN
       IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rappi_ai_reader') THEN
         ALTER ROLE rappi_ai_reader WITH LOGIN PASSWORD '${password}';
       ELSE
         CREATE ROLE rappi_ai_reader WITH LOGIN PASSWORD '${password}';
       END IF;
     END $$;`,
  );

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(sql);
  console.log("✓ Rol rappi_ai_reader listo (solo lectura, statement_timeout 5 s)");
} finally {
  await client.end();
}
