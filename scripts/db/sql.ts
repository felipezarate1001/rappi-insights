// Ejecuta una consulta SQL ad-hoc e imprime el resultado como tabla. Uso: npm run db:sql -- "SELECT ..."
import pg from "pg";

const sql = process.argv.slice(2).join(" ");
if (!sql) {
  console.error('Uso: npm run db:sql -- "SELECT * FROM v_incidents"');
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const res = await client.query(sql);
  console.table(res.rows);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
