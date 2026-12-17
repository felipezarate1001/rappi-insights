import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "@/lib/db/types";

// Postgres real (WASM) en memoria con las mismas migraciones de producción.
export async function createTestDb(): Promise<{ pg: PGlite; db: Db }> {
  const pg = await PGlite.create();
  const dir = path.resolve(import.meta.dirname, "../../db/migrations");
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    await pg.exec(await readFile(path.join(dir, file), "utf8"));
  }
  const db: Db = { query: (text, params) => pg.query(text, params) as never };
  return { pg, db };
}

/** Inserta muestras cada 10 s (hora local Colombia, UTC−5) desde `start` con valores dados. */
export async function insertSeries(pg: PGlite, start: string, values: number[], stepSeconds = 10): Promise<void> {
  await pg.query("INSERT INTO metric_series (metric_key, plot_name) VALUES ('test_metric', 'TEST') ON CONFLICT DO NOTHING");
  await pg.query(
    "INSERT INTO import_batches (series_id, source_file, file_sha256, samples_in_file, samples_inserted) VALUES (1, 't.csv', repeat('a', 64), $1, $1) ON CONFLICT DO NOTHING",
    [values.length],
  );
  const base = Date.parse(`${start}-05:00`);
  const ts = values.map((_, i) => new Date(base + i * stepSeconds * 1000).toISOString());
  await pg.query(
    `INSERT INTO metric_samples (series_id, ts, value, batch_id)
     SELECT 1, u.ts, u.v, 1 FROM unnest($1::timestamptz[], $2::bigint[]) AS u(ts, v)`,
    [ts, values],
  );
}

export async function refresh(pg: PGlite): Promise<void> {
  await pg.exec("REFRESH MATERIALIZED VIEW sample_features");
}
