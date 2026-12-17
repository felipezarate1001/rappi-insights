import type { Db } from "@/lib/db/types";
import { daysBetween, type ResolvedFilters } from "./filters";
import { buildInsights } from "./insights";
import type {
  DailyRow, DatasetInfo, HourlyCell, Incident, IncidentDetail, Overview, Severity, Summary, TimeseriesPoint,
} from "./types";

// Servicio analítico: única puerta de acceso a las métricas. Solo invoca las funciones SQL
// de db/migrations/002_analytics.sql con parámetros ($n), nunca concatena entrada del usuario.

const TZ = "(SELECT timezone FROM analysis_config WHERE id = 1)";
const FMT = "'YYYY-MM-DD HH24:MI:SS'";
const RANGE = `(($1::date)::timestamp AT TIME ZONE ${TZ}), ((($2::date) + 1)::timestamp AT TIME ZONE ${TZ})`;
const FILTER = "$3::int, $4::int, $5::int[], $6::numeric";
const ARGS = `${RANGE}, ${FILTER}`;

type Row = Record<string, unknown>;
const num = (v: unknown): number => Number(v ?? 0);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string => String(v ?? "");
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function params(f: ResolvedFilters): unknown[] {
  return [f.from, f.to, f.hourFrom, f.hourTo, f.dows, f.threshold];
}

export async function getDatasetInfo(db: Db): Promise<DatasetInfo> {
  const { rows } = await db.query<Row>(`
    SELECT s.metric_key, s.plot_name, COALESCE(s.description, '') AS description, s.unit,
           c.timezone, c.nominal_step_seconds, c.default_drop_threshold,
           to_char(c.closure_start, 'HH24:MI') AS closure_start, to_char(c.closure_end, 'HH24:MI') AS closure_end,
           to_char(MIN(m.ts) AT TIME ZONE c.timezone, ${FMT}) AS first_local,
           to_char(MAX(m.ts) AT TIME ZONE c.timezone, ${FMT}) AS last_local,
           COUNT(m.ts) AS samples,
           (SELECT COUNT(*) FROM import_batches) AS files,
           (SELECT COALESCE(SUM(samples_in_file - samples_inserted), 0) FROM import_batches) AS duplicates,
           (SELECT COUNT(*) FROM data_quality_issues) AS issues
    FROM metric_series s
    CROSS JOIN analysis_config c
    LEFT JOIN metric_samples m ON m.series_id = s.id
    WHERE c.id = 1
    GROUP BY s.id, c.id
    ORDER BY s.id
    LIMIT 1`);
  const r = rows[0];
  if (!r) throw new Error("La base de datos no tiene datos importados. Ejecuta npm run db:setup.");
  return {
    metricKey: str(r.metric_key),
    plotName: str(r.plot_name),
    description: str(r.description),
    unit: str(r.unit),
    timezone: str(r.timezone),
    firstLocal: str(r.first_local),
    lastLocal: str(r.last_local),
    firstDate: str(r.first_local).slice(0, 10),
    lastDate: str(r.last_local).slice(0, 10),
    samples: num(r.samples),
    files: num(r.files),
    duplicateSamples: num(r.duplicates),
    qualityIssues: num(r.issues),
    stepSeconds: num(r.nominal_step_seconds),
    closureStart: str(r.closure_start),
    closureEnd: str(r.closure_end),
    defaultSensitivity: Math.round((1 - num(r.default_drop_threshold)) * 100),
  };
}

export async function getSummary(db: Db, f: ResolvedFilters): Promise<Summary> {
  const { rows } = await db.query<Row>(
    `SELECT s.*,
            to_char(s.first_at AT TIME ZONE ${TZ}, ${FMT}) AS first_local,
            to_char(s.last_at AT TIME ZONE ${TZ}, ${FMT}) AS last_local,
            to_char(s.peak_at AT TIME ZONE ${TZ}, ${FMT}) AS peak_local,
            to_char(s.min_operating_at AT TIME ZONE ${TZ}, ${FMT}) AS min_operating_local
     FROM fn_summary(${ARGS}) s`,
    params(f),
  );
  const r = rows[0] ?? {};
  return {
    firstLocal: strOrNull(r.first_local),
    lastLocal: strOrNull(r.last_local),
    sampleCount: num(r.sample_count),
    observedSeconds: num(r.observed_seconds),
    windowSeconds: num(r.window_seconds),
    coveragePct: numOrNull(r.coverage_pct),
    eligibleSeconds: num(r.eligible_seconds),
    degradedSeconds: num(r.degraded_seconds),
    availabilityPct: numOrNull(r.availability_pct),
    avgVisible: numOrNull(r.avg_visible),
    peakVisible: numOrNull(r.peak_visible),
    peakLocal: strOrNull(r.peak_local),
    minOperatingVisible: numOrNull(r.min_operating_visible),
    minOperatingLocal: strOrNull(r.min_operating_local),
    lastValue: numOrNull(r.last_value),
    incidents: num(r.incidents),
    criticalIncidents: num(r.critical_incidents),
    avgIncidentSeconds: numOrNull(r.avg_incident_seconds),
    maxIncidentSeconds: numOrNull(r.max_incident_seconds),
    lostStoreHours: num(r.lost_store_hours),
  };
}

export const BUCKETS = ["5 minutes", "15 minutes", "1 hour", "1 day"] as const;
export type Bucket = (typeof BUCKETS)[number];

export function autoBucket(f: ResolvedFilters): Bucket {
  const days = daysBetween(f.from, f.to);
  if (days <= 1) return "5 minutes";
  if (days <= 3) return "15 minutes";
  return "1 hour";
}

export async function getTimeseries(db: Db, f: ResolvedFilters, bucket: Bucket): Promise<TimeseriesPoint[]> {
  if (!BUCKETS.includes(bucket)) throw new Error("Cubeta no soportada");
  const { rows } = await db.query<Row>(
    `SELECT to_char(t.bucket, ${FMT}) AS bucket, t.avg_value, t.min_value, t.max_value, t.avg_baseline,
            t.observed_seconds, t.eligible_seconds, t.degraded_seconds
     FROM fn_timeseries(${RANGE}, $7::interval, ${FILTER}) t`,
    [...params(f), bucket],
  );
  return rows.map((r) => ({
    bucket: str(r.bucket),
    avg: num(r.avg_value),
    min: num(r.min_value),
    max: num(r.max_value),
    baseline: numOrNull(r.avg_baseline),
    observedSeconds: num(r.observed_seconds),
    eligibleSeconds: num(r.eligible_seconds),
    degradedSeconds: num(r.degraded_seconds),
  }));
}

export async function getDaily(db: Db, f: ResolvedFilters): Promise<DailyRow[]> {
  const { rows } = await db.query<Row>(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day, d.iso_dow, d.avg_visible, d.peak_visible,
            to_char(d.peak_local, ${FMT}) AS peak_local, d.observed_seconds, d.eligible_seconds,
            d.degraded_seconds, d.availability_pct, d.incidents, d.lost_store_hours
     FROM fn_daily(${ARGS}) d`,
    params(f),
  );
  return rows.map((r) => ({
    day: str(r.day),
    isoDow: num(r.iso_dow),
    avgVisible: num(r.avg_visible),
    peakVisible: num(r.peak_visible),
    peakLocal: str(r.peak_local),
    observedSeconds: num(r.observed_seconds),
    eligibleSeconds: num(r.eligible_seconds),
    degradedSeconds: num(r.degraded_seconds),
    availabilityPct: numOrNull(r.availability_pct),
    incidents: num(r.incidents),
    lostStoreHours: num(r.lost_store_hours),
  }));
}

export async function getHourly(db: Db, f: ResolvedFilters): Promise<HourlyCell[]> {
  const { rows } = await db.query<Row>(
    `SELECT to_char(h.day, 'YYYY-MM-DD') AS day, h.hour, h.avg_visible, h.eligible_seconds, h.degraded_seconds
     FROM fn_hourly(${ARGS}) h`,
    params(f),
  );
  return rows.map((r) => ({
    day: str(r.day),
    hour: num(r.hour),
    avgVisible: num(r.avg_visible),
    eligibleSeconds: num(r.eligible_seconds),
    degradedSeconds: num(r.degraded_seconds),
  }));
}

export const INCIDENT_SORTS = {
  inicio: "started_at ASC",
  severidad: "min_ratio ASC",
  duracion: "duration_seconds DESC",
  impacto: "lost_store_hours DESC",
} as const;
export type IncidentSort = keyof typeof INCIDENT_SORTS;

function mapIncident(r: Row): Incident {
  return {
    id: str(r.incident_id),
    code: str(r.code),
    startLocal: str(r.start_local),
    endLocal: str(r.end_local),
    durationSeconds: num(r.duration_seconds),
    degradedSeconds: num(r.degraded_seconds),
    minRatio: num(r.min_ratio),
    maxDropPct: num(r.max_drop_pct),
    avgBaseline: num(r.avg_baseline),
    minValue: num(r.min_value),
    peakLostStores: num(r.peak_lost_stores),
    lostStoreHours: num(r.lost_store_hours),
    severity: str(r.severity) as Severity,
  };
}

const INCIDENT_COLUMNS = `i.incident_id, i.code, to_char(i.local_start, ${FMT}) AS start_local,
  to_char(i.local_end, ${FMT}) AS end_local, i.duration_seconds, i.degraded_seconds, i.min_ratio,
  i.max_drop_pct, i.avg_baseline, i.min_value, i.peak_lost_stores, i.lost_store_hours, i.severity`;

export async function getIncidents(
  db: Db,
  f: ResolvedFilters,
  opts: { sort?: IncidentSort; limit?: number; severity?: Severity } = {},
): Promise<Incident[]> {
  const order = INCIDENT_SORTS[opts.sort ?? "inicio"];
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const { rows } = await db.query<Row>(
    `SELECT ${INCIDENT_COLUMNS}
     FROM fn_incidents(${ARGS}) i
     WHERE ($7::text IS NULL OR i.severity = $7)
     ORDER BY ${order}
     LIMIT ${limit}`,
    [...params(f), opts.severity ?? null],
  );
  return rows.map(mapIncident);
}

// El id de un incidente codifica sus límites (epoch inicio-fin), así el detalle es reproducible.
export function parseIncidentId(id: string): { start: number; end: number } | null {
  const m = /^(\d{9,11})-(\d{9,11})$/.exec(id);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (end <= start || end - start > 86_400) return null;
  return { start, end };
}

export async function getIncidentDetail(db: Db, id: string, threshold: number): Promise<IncidentDetail | null> {
  const bounds = parseIncidentId(id);
  if (!bounds) return null;
  const marginSeconds = Math.max(1800, Math.min(5400, bounds.end - bounds.start));
  const p = [bounds.start - marginSeconds, bounds.end + marginSeconds, threshold, id];
  const [incidentRes, pointsRes] = await Promise.all([
    db.query<Row>(
      `SELECT ${INCIDENT_COLUMNS}
       FROM fn_incidents(to_timestamp($1), to_timestamp($2), 0, 24, '{1,2,3,4,5,6,7}', $3::numeric) i
       WHERE i.incident_id = $4`,
      p,
    ),
    db.query<Row>(
      `SELECT to_char(f.local_ts, ${FMT}) AS local, f.value, f.baseline, f.is_degraded
       FROM fn_flagged_samples(to_timestamp($1), to_timestamp($2), 0, 24, '{1,2,3,4,5,6,7}', $3::numeric) f
       ORDER BY f.ts`,
      p.slice(0, 3),
    ),
  ]);
  return {
    incident: incidentRes.rows[0] ? mapIncident(incidentRes.rows[0]) : null,
    points: pointsRes.rows.map((r) => ({
      local: str(r.local),
      value: num(r.value),
      baseline: numOrNull(r.baseline),
      degraded: Boolean(r.is_degraded),
    })),
  };
}

export async function getDataGaps(db: Db, f: ResolvedFilters, minMinutes = 5) {
  const { rows } = await db.query<Row>(
    `SELECT to_char(g.gap_start, ${FMT}) AS gap_start, to_char(g.gap_end, ${FMT}) AS gap_end, g.gap_seconds
     FROM fn_data_gaps(${RANGE}, make_interval(mins => $3::int)) g`,
    [f.from, f.to, minMinutes],
  );
  return rows.map((r) => ({ start: str(r.gap_start), end: str(r.gap_end), seconds: num(r.gap_seconds) }));
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Periodo anterior de igual duración; solo si existe completo dentro del dataset.
export function previousPeriod(f: ResolvedFilters, firstDate: string): { from: string; to: string } | null {
  const len = daysBetween(f.from, f.to);
  const to = shiftDate(f.from, -1);
  const from = shiftDate(f.from, -len);
  return from >= firstDate ? { from, to } : null;
}

export async function getOverview(db: Db, f: ResolvedFilters, info: DatasetInfo): Promise<Overview> {
  const bucket = autoBucket(f);
  const prev = previousPeriod(f, info.firstDate);
  // Secuencial a propósito: una sola conexión/transacción de solo lectura.
  const summary = await getSummary(db, f);
  const timeseries = await getTimeseries(db, f, bucket);
  const daily = await getDaily(db, f);
  const hourly = await getHourly(db, f);
  const incidents = await getIncidents(db, f, { sort: "severidad", limit: 50 });
  const previous = prev ? { ...prev, summary: await getSummary(db, { ...f, ...prev }) } : null;
  return {
    filters: f,
    bucket,
    summary,
    previous,
    timeseries,
    daily,
    hourly,
    incidents,
    insights: buildInsights({ summary, daily, hourly, incidents, info }),
  };
}
