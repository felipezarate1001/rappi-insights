// Importa los CSV de disponibilidad (export de SignalFx) a PostgreSQL.
// Idempotente: cada archivo se identifica por su SHA-256 y las muestras por (serie, ts).
// Uso: node scripts/db/import-csv.ts [carpeta]   (por defecto data/raw)
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import pg from "pg";
import { parseSignalFxCsv } from "../../src/lib/ingest/parse-signalfx.ts";

const SERIES_DESCRIPTION =
  "Cantidad de tiendas visibles para los usuarios según el monitoreo sintético (muestreo cada 10 s).";

export interface ImportReport {
  files: number;
  skippedFiles: number;
  samplesRead: number;
  samplesInserted: number;
  conflicts: number;
  issues: number;
}

export async function importDirectory(connectionString: string, dir: string): Promise<ImportReport> {
  const files = (await readdir(dir)).filter((f) => f.toLowerCase().endsWith(".csv")).sort();
  if (files.length === 0) throw new Error(`No hay archivos .csv en ${dir}`);

  const client = new pg.Client({ connectionString });
  await client.connect();
  const report: ImportReport = { files: files.length, skippedFiles: 0, samplesRead: 0, samplesInserted: 0, conflicts: 0, issues: 0 };

  try {
    for (const file of files) {
      const content = await readFile(path.join(dir, file), "utf8");
      const sha = createHash("sha256").update(content).digest("hex");
      const exists = await client.query("SELECT 1 FROM import_batches WHERE file_sha256 = $1", [sha]);
      if (exists.rowCount) {
        report.skippedFiles++;
        continue;
      }

      const { rows, issues } = parseSignalFxCsv(content);
      await client.query("BEGIN");
      try {
        for (const row of rows) {
          const series = await client.query<{ id: number }>(
            `INSERT INTO metric_series (metric_key, plot_name, description)
             VALUES ($1, $2, $3)
             ON CONFLICT (metric_key) DO UPDATE SET plot_name = EXCLUDED.plot_name
             RETURNING id`,
            [row.metricKey, row.plotName || row.metricKey, SERIES_DESCRIPTION],
          );
          const seriesId = series.rows[0].id;
          const ts = row.samples.map((s) => s.ts);
          const values = row.samples.map((s) => s.value);

          // Muestras ya existentes con valor distinto: se conservan y se registran como conflicto.
          const conflicts = await client.query<{ ts: string; stored: string; incoming: string }>(
            `SELECT m.ts, m.value AS stored, u.value AS incoming
             FROM unnest($2::timestamptz[], $3::bigint[]) AS u(ts, value)
             JOIN metric_samples m ON m.series_id = $1 AND m.ts = u.ts
             WHERE m.value <> u.value`,
            [seriesId, ts, values],
          );

          const batch = await client.query<{ id: number }>(
            `INSERT INTO import_batches (series_id, source_file, file_sha256, samples_in_file, samples_inserted,
                                         samples_conflicting, min_ts, max_ts)
             VALUES ($1, $2, $3, $4, 0, $5, (SELECT min(t) FROM unnest($6::timestamptz[]) t),
                     (SELECT max(t) FROM unnest($6::timestamptz[]) t))
             RETURNING id`,
            [seriesId, file, sha, row.samples.length, conflicts.rowCount ?? 0, ts],
          );
          const batchId = batch.rows[0].id;

          const inserted = await client.query(
            `INSERT INTO metric_samples (series_id, ts, value, batch_id)
             SELECT $1, u.ts, u.value, $4
             FROM unnest($2::timestamptz[], $3::bigint[]) AS u(ts, value)
             ON CONFLICT (series_id, ts) DO NOTHING`,
            [seriesId, ts, values, batchId],
          );
          await client.query("UPDATE import_batches SET samples_inserted = $2 WHERE id = $1", [batchId, inserted.rowCount ?? 0]);

          for (const c of conflicts.rows) {
            issues.push({ type: "cross_file_conflict", detail: c });
          }
          for (const issue of issues) {
            await client.query("INSERT INTO data_quality_issues (batch_id, issue_type, detail) VALUES ($1, $2, $3)", [
              batchId,
              issue.type,
              JSON.stringify(issue.detail),
            ]);
          }
          report.samplesRead += row.samples.length;
          report.samplesInserted += inserted.rowCount ?? 0;
          report.conflicts += conflicts.rowCount ?? 0;
          report.issues += issues.length;
        }
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Error importando ${file}: ${(err as Error).message}`);
      }
    }
    await client.query("REFRESH MATERIALIZED VIEW sample_features");
    await client.query("ANALYZE metric_samples");
  } finally {
    await client.end();
  }
  return report;
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    console.error("Define DATABASE_URL en .env.local");
    process.exit(1);
  }
  const dir = path.resolve(process.argv[2] ?? "data/raw");
  importDirectory(url, dir)
    .then((r) => {
      console.log(`Archivos: ${r.files} (omitidos por ya importados: ${r.skippedFiles})`);
      console.log(`Muestras leídas: ${r.samplesRead} · insertadas: ${r.samplesInserted} · duplicadas entre archivos: ${r.samplesRead - r.samplesInserted}`);
      console.log(`Conflictos de valor: ${r.conflicts} · incidencias de calidad registradas: ${r.issues}`);
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
