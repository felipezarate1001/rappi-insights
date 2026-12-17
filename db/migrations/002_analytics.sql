-- Capa analítica. Toda métrica del dashboard y del chatbot sale de estas funciones,
-- así ambos comparten exactamente las mismas reglas de negocio.

-- 1) Reconstrucción de intervalos y línea base, precalculada (los datos son históricos y estáticos).
--    dt_seconds: cada muestra "vale" hasta la siguiente (LEAD) si el hueco es <= max_gap_seconds;
--    si el hueco es mayor, solo se le asigna el paso nominal (10 s): el resto es "sin datos",
--    nunca se asume caída ni disponibilidad durante un hueco.
--    baseline: promedio móvil de los 30 min previos (excluye la muestra actual).
DROP MATERIALIZED VIEW IF EXISTS sample_features CASCADE;

CREATE MATERIALIZED VIEW sample_features AS
WITH cfg AS (
  SELECT * FROM analysis_config WHERE id = 1
),
base AS (
  SELECT
    s.series_id,
    s.ts,
    s.value,
    LEAD(s.ts) OVER (PARTITION BY s.series_id ORDER BY s.ts) AS next_ts,
    AVG(s.value) OVER w30   AS baseline,
    COUNT(*)     OVER w30   AS baseline_samples
  FROM metric_samples s
  WINDOW w30 AS (
    PARTITION BY s.series_id ORDER BY s.ts
    RANGE BETWEEN INTERVAL '30 minutes' PRECEDING AND INTERVAL '1 second' PRECEDING
  )
),
localized AS (
  SELECT b.*, (b.ts AT TIME ZONE cfg.timezone) AS local_ts, cfg.*
  FROM base b CROSS JOIN cfg
),
classified AS (
  SELECT
    l.*,
    CASE
      WHEN l.closure_start > l.closure_end
        THEN (l.local_ts::time >= l.closure_start OR l.local_ts::time < l.closure_end)
      ELSE (l.local_ts::time >= l.closure_start AND l.local_ts::time < l.closure_end)
    END AS in_closure_window
  FROM localized l
)
SELECT
  c.series_id,
  c.ts,
  c.value,
  c.local_ts,
  c.local_ts::date                                AS local_date,
  EXTRACT(HOUR   FROM c.local_ts)::smallint       AS local_hour,
  EXTRACT(ISODOW FROM c.local_ts)::smallint       AS local_dow,
  (CASE
     WHEN c.next_ts IS NOT NULL AND EXTRACT(EPOCH FROM c.next_ts - c.ts) <= c.max_gap_seconds
       THEN EXTRACT(EPOCH FROM c.next_ts - c.ts)
     ELSE c.nominal_step_seconds
   END)::integer                                  AS dt_seconds,
  (c.next_ts IS NOT NULL AND EXTRACT(EPOCH FROM c.next_ts - c.ts) > c.max_gap_seconds) AS precedes_gap,
  ROUND(c.baseline)::bigint                       AS baseline,
  c.baseline_samples::integer                     AS baseline_samples,
  CASE WHEN c.baseline > 0 THEN ROUND(c.value / c.baseline, 4) END AS ratio,
  c.in_closure_window,
  (NOT c.in_closure_window
     AND c.baseline_samples >= c.min_baseline_samples
     AND c.baseline >= c.min_baseline_value)      AS eligible
FROM classified c;

CREATE UNIQUE INDEX sample_features_pk_idx  ON sample_features (series_id, ts);
CREATE INDEX        sample_features_day_idx ON sample_features (local_date);

-- 2) Muestras filtradas + bandera de degradación. Base de todas las demás funciones.
--    El dt se recorta al límite superior del rango para no contar tiempo fuera de él.
CREATE OR REPLACE FUNCTION fn_flagged_samples(
  p_from TIMESTAMPTZ, p_to TIMESTAMPTZ,
  p_hour_from INT DEFAULT 0, p_hour_to INT DEFAULT 24,
  p_dows INT[] DEFAULT '{1,2,3,4,5,6,7}', p_threshold NUMERIC DEFAULT NULL
)
RETURNS TABLE (
  ts TIMESTAMPTZ, local_ts TIMESTAMP, local_date DATE, local_hour SMALLINT, local_dow SMALLINT,
  value BIGINT, baseline BIGINT, ratio NUMERIC, dt_seconds INT, eligible BOOLEAN, is_degraded BOOLEAN
)
LANGUAGE sql STABLE AS $$
  SELECT
    f.ts, f.local_ts, f.local_date, f.local_hour, f.local_dow, f.value, f.baseline, f.ratio,
    LEAST(f.dt_seconds, GREATEST(0, EXTRACT(EPOCH FROM p_to - f.ts))::int) AS dt_seconds,
    f.eligible,
    (f.eligible AND f.ratio < COALESCE(p_threshold, c.default_drop_threshold)) AS is_degraded
  FROM sample_features f
  CROSS JOIN analysis_config c
  WHERE c.id = 1
    AND f.ts >= p_from AND f.ts < p_to
    AND f.local_hour >= p_hour_from AND f.local_hour < p_hour_to
    AND f.local_dow = ANY (p_dows)
$$;

-- 3) Caídas (incidentes) con "gaps and islands": muestras degradadas consecutivas,
--    separadas por menos de incident_merge_gap, forman un mismo incidente.
CREATE OR REPLACE FUNCTION fn_incidents(
  p_from TIMESTAMPTZ, p_to TIMESTAMPTZ,
  p_hour_from INT DEFAULT 0, p_hour_to INT DEFAULT 24,
  p_dows INT[] DEFAULT '{1,2,3,4,5,6,7}', p_threshold NUMERIC DEFAULT NULL
)
RETURNS TABLE (
  incident_id TEXT, code TEXT, started_at TIMESTAMPTZ, ended_at TIMESTAMPTZ,
  local_start TIMESTAMP, local_end TIMESTAMP, duration_seconds INT, degraded_seconds INT,
  samples INT, min_ratio NUMERIC, max_drop_pct NUMERIC, avg_baseline BIGINT, min_value BIGINT,
  peak_lost_stores BIGINT, lost_store_hours NUMERIC, severity TEXT
)
LANGUAGE sql STABLE AS $$
  WITH cfg AS (SELECT * FROM analysis_config WHERE id = 1),
  degraded AS (
    SELECT * FROM fn_flagged_samples(p_from, p_to, p_hour_from, p_hour_to, p_dows, p_threshold)
    WHERE is_degraded
  ),
  marked AS (
    SELECT d.*,
      CASE WHEN d.ts - LAG(d.ts) OVER (ORDER BY d.ts) <= (SELECT incident_merge_gap FROM cfg)
           THEN 0 ELSE 1 END AS is_new
    FROM degraded d
  ),
  islands AS (
    SELECT m.*, SUM(m.is_new) OVER (ORDER BY m.ts) AS grp FROM marked m
  ),
  agg AS (
    SELECT
      MIN(i.ts)                                          AS started_at,
      MAX(i.ts + make_interval(secs => i.dt_seconds))    AS ended_at,
      MIN(i.local_ts)                                    AS local_start,
      SUM(i.dt_seconds)::int                             AS degraded_seconds,
      COUNT(*)::int                                      AS samples,
      MIN(i.ratio)                                       AS min_ratio,
      ROUND(AVG(i.baseline))::bigint                     AS avg_baseline,
      MIN(i.value)                                       AS min_value,
      MAX(i.baseline - i.value)                          AS peak_lost_stores,
      ROUND(SUM((i.baseline - i.value) * i.dt_seconds) / 3600.0, 1) AS lost_store_hours
    FROM islands i
    GROUP BY i.grp
  )
  SELECT
    EXTRACT(EPOCH FROM a.started_at)::bigint || '-' || EXTRACT(EPOCH FROM a.ended_at)::bigint,
    'C-' || to_char(a.local_start, 'DDMM-HH24MI'),
    a.started_at,
    a.ended_at,
    a.local_start,
    a.ended_at AT TIME ZONE (SELECT timezone FROM cfg),
    EXTRACT(EPOCH FROM a.ended_at - a.started_at)::int,
    a.degraded_seconds,
    a.samples,
    a.min_ratio,
    ROUND((1 - a.min_ratio) * 100, 1),
    a.avg_baseline,
    a.min_value,
    a.peak_lost_stores,
    a.lost_store_hours,
    CASE WHEN a.min_ratio < 0.5 THEN 'critica'
         WHEN a.min_ratio < 0.7 THEN 'alta'
         ELSE 'moderada' END
  FROM agg a
  WHERE a.samples >= (SELECT min_incident_samples FROM cfg)
  ORDER BY a.started_at
$$;

-- 4) Resumen del periodo (KPIs).
CREATE OR REPLACE FUNCTION fn_summary(
  p_from TIMESTAMPTZ, p_to TIMESTAMPTZ,
  p_hour_from INT DEFAULT 0, p_hour_to INT DEFAULT 24,
  p_dows INT[] DEFAULT '{1,2,3,4,5,6,7}', p_threshold NUMERIC DEFAULT NULL
)
RETURNS TABLE (
  first_at TIMESTAMPTZ, last_at TIMESTAMPTZ, sample_count INT,
  observed_seconds BIGINT, window_seconds BIGINT, coverage_pct NUMERIC,
  eligible_seconds BIGINT, degraded_seconds BIGINT, availability_pct NUMERIC,
  avg_visible BIGINT, peak_visible BIGINT, peak_at TIMESTAMPTZ,
  min_operating_visible BIGINT, min_operating_at TIMESTAMPTZ,
  last_value BIGINT, incidents INT, critical_incidents INT,
  avg_incident_seconds INT, max_incident_seconds INT, lost_store_hours NUMERIC
)
LANGUAGE sql STABLE AS $$
  WITH f AS (
    SELECT * FROM fn_flagged_samples(p_from, p_to, p_hour_from, p_hour_to, p_dows, p_threshold)
  ),
  agg AS (
    SELECT
      MIN(ts) AS first_at, MAX(ts) AS last_at, COUNT(*)::int AS n,
      COALESCE(SUM(dt_seconds), 0)::bigint AS observed,
      COALESCE(SUM(dt_seconds) FILTER (WHERE eligible), 0)::bigint AS eligible_s,
      COALESCE(SUM(dt_seconds) FILTER (WHERE is_degraded), 0)::bigint AS degraded_s,
      ROUND(SUM(value::numeric * dt_seconds) / NULLIF(SUM(dt_seconds), 0))::bigint AS avg_visible
    FROM f
  ),
  win AS (
    SELECT COUNT(*)::bigint * 3600 AS seconds
    FROM generate_series(date_trunc('hour', p_from), p_to - INTERVAL '1 second', INTERVAL '1 hour') h
    WHERE EXTRACT(HOUR FROM h AT TIME ZONE (SELECT timezone FROM analysis_config WHERE id = 1)) >= p_hour_from
      AND EXTRACT(HOUR FROM h AT TIME ZONE (SELECT timezone FROM analysis_config WHERE id = 1)) <  p_hour_to
      AND EXTRACT(ISODOW FROM h AT TIME ZONE (SELECT timezone FROM analysis_config WHERE id = 1))::int = ANY (p_dows)
  ),
  peak  AS (SELECT value, ts FROM f ORDER BY value DESC, ts LIMIT 1),
  lowop AS (SELECT value, ts FROM f WHERE eligible ORDER BY value ASC, ts LIMIT 1),
  lst   AS (SELECT value FROM f ORDER BY ts DESC LIMIT 1),
  inc AS (
    SELECT COUNT(*)::int AS n,
           COUNT(*) FILTER (WHERE severity = 'critica')::int AS critical,
           ROUND(AVG(duration_seconds))::int AS avg_s,
           MAX(duration_seconds) AS max_s,
           COALESCE(SUM(lost_store_hours), 0) AS lost
    FROM fn_incidents(p_from, p_to, p_hour_from, p_hour_to, p_dows, p_threshold)
  )
  SELECT
    agg.first_at, agg.last_at, agg.n,
    agg.observed, win.seconds,
    ROUND(100.0 * agg.observed / NULLIF(win.seconds, 0), 2),
    agg.eligible_s, agg.degraded_s,
    ROUND(100.0 * (agg.eligible_s - agg.degraded_s) / NULLIF(agg.eligible_s, 0), 3),
    agg.avg_visible,
    (SELECT value FROM peak), (SELECT ts FROM peak),
    (SELECT value FROM lowop), (SELECT ts FROM lowop),
    (SELECT value FROM lst),
    inc.n, inc.critical, inc.avg_s, inc.max_s, inc.lost
  FROM agg, win, inc
$$;

-- 5) Serie temporal agregada por cubetas (promedio ponderado por tiempo).
CREATE OR REPLACE FUNCTION fn_timeseries(
  p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_bucket INTERVAL,
  p_hour_from INT DEFAULT 0, p_hour_to INT DEFAULT 24,
  p_dows INT[] DEFAULT '{1,2,3,4,5,6,7}', p_threshold NUMERIC DEFAULT NULL
)
RETURNS TABLE (
  bucket TIMESTAMP, avg_value BIGINT, min_value BIGINT, max_value BIGINT, avg_baseline BIGINT,
  observed_seconds INT, eligible_seconds INT, degraded_seconds INT
)
LANGUAGE sql STABLE AS $$
  SELECT
    date_bin(p_bucket, f.local_ts, TIMESTAMP '2026-01-01 00:00:00') AS bucket,
    ROUND(SUM(f.value::numeric * f.dt_seconds) / NULLIF(SUM(f.dt_seconds), 0))::bigint,
    MIN(f.value), MAX(f.value),
    ROUND(AVG(f.baseline))::bigint,
    SUM(f.dt_seconds)::int,
    COALESCE(SUM(f.dt_seconds) FILTER (WHERE f.eligible), 0)::int,
    COALESCE(SUM(f.dt_seconds) FILTER (WHERE f.is_degraded), 0)::int
  FROM fn_flagged_samples(p_from, p_to, p_hour_from, p_hour_to, p_dows, p_threshold) f
  GROUP BY 1
  ORDER BY 1
$$;

-- 6) Desglose diario.
CREATE OR REPLACE FUNCTION fn_daily(
  p_from TIMESTAMPTZ, p_to TIMESTAMPTZ,
  p_hour_from INT DEFAULT 0, p_hour_to INT DEFAULT 24,
  p_dows INT[] DEFAULT '{1,2,3,4,5,6,7}', p_threshold NUMERIC DEFAULT NULL
)
RETURNS TABLE (
  day DATE, iso_dow SMALLINT, avg_visible BIGINT, peak_visible BIGINT, peak_local TIMESTAMP,
  observed_seconds INT, eligible_seconds INT, degraded_seconds INT, availability_pct NUMERIC,
  incidents INT, lost_store_hours NUMERIC
)
LANGUAGE sql STABLE AS $$
  WITH f AS (
    SELECT * FROM fn_flagged_samples(p_from, p_to, p_hour_from, p_hour_to, p_dows, p_threshold)
  ),
  d AS (
    SELECT
      local_date,
      MIN(local_dow) AS dow,
      ROUND(SUM(value::numeric * dt_seconds) / NULLIF(SUM(dt_seconds), 0))::bigint AS avg_visible,
      MAX(value) AS peak,
      SUM(dt_seconds)::int AS observed,
      COALESCE(SUM(dt_seconds) FILTER (WHERE eligible), 0)::int AS eligible_s,
      COALESCE(SUM(dt_seconds) FILTER (WHERE is_degraded), 0)::int AS degraded_s
    FROM f GROUP BY local_date
  ),
  pk AS (
    SELECT DISTINCT ON (local_date) local_date, local_ts FROM f ORDER BY local_date, value DESC, ts
  ),
  inc AS (
    SELECT local_start::date AS day, COUNT(*)::int AS n, SUM(lost_store_hours) AS lost
    FROM fn_incidents(p_from, p_to, p_hour_from, p_hour_to, p_dows, p_threshold)
    GROUP BY 1
  )
  SELECT
    d.local_date, d.dow, d.avg_visible, d.peak, pk.local_ts,
    d.observed, d.eligible_s, d.degraded_s,
    ROUND(100.0 * (d.eligible_s - d.degraded_s) / NULLIF(d.eligible_s, 0), 3),
    COALESCE(inc.n, 0), COALESCE(inc.lost, 0)
  FROM d
  JOIN pk ON pk.local_date = d.local_date
  LEFT JOIN inc ON inc.day = d.local_date
  ORDER BY d.local_date
$$;

-- 7) Patrón por día de la semana y hora (mapa de calor).
CREATE OR REPLACE FUNCTION fn_hourly(
  p_from TIMESTAMPTZ, p_to TIMESTAMPTZ,
  p_hour_from INT DEFAULT 0, p_hour_to INT DEFAULT 24,
  p_dows INT[] DEFAULT '{1,2,3,4,5,6,7}', p_threshold NUMERIC DEFAULT NULL
)
RETURNS TABLE (
  day DATE, hour SMALLINT, avg_visible BIGINT,
  observed_seconds INT, eligible_seconds INT, degraded_seconds INT
)
LANGUAGE sql STABLE AS $$
  SELECT
    f.local_date, f.local_hour,
    ROUND(SUM(f.value::numeric * f.dt_seconds) / NULLIF(SUM(f.dt_seconds), 0))::bigint,
    SUM(f.dt_seconds)::int,
    COALESCE(SUM(f.dt_seconds) FILTER (WHERE f.eligible), 0)::int,
    COALESCE(SUM(f.dt_seconds) FILTER (WHERE f.is_degraded), 0)::int
  FROM fn_flagged_samples(p_from, p_to, p_hour_from, p_hour_to, p_dows, p_threshold) f
  GROUP BY 1, 2
  ORDER BY 1, 2
$$;

-- 8) Huecos de información (periodos sin muestras): se reportan, no se interpretan.
CREATE OR REPLACE FUNCTION fn_data_gaps(
  p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_min_gap INTERVAL DEFAULT INTERVAL '1 minute'
)
RETURNS TABLE (gap_start TIMESTAMP, gap_end TIMESTAMP, gap_seconds INT)
LANGUAGE sql STABLE AS $$
  WITH s AS (
    SELECT local_ts, LEAD(local_ts) OVER (ORDER BY ts) AS next_local
    FROM sample_features
    WHERE ts >= p_from AND ts < p_to
  )
  SELECT local_ts, next_local, EXTRACT(EPOCH FROM next_local - local_ts)::int
  FROM s
  WHERE next_local - local_ts > p_min_gap
  ORDER BY local_ts
$$;

-- Vista de conveniencia para pgAdmin/DBeaver: resumen diario con el umbral por defecto.
CREATE OR REPLACE VIEW v_dataset_bounds AS
SELECT MIN(ts) AS first_ts, MAX(ts) + INTERVAL '1 minute' AS end_ts, COUNT(*) AS samples
FROM metric_samples;

CREATE OR REPLACE VIEW v_daily_overview AS
SELECT d.* FROM v_dataset_bounds b, LATERAL fn_daily(b.first_ts, b.end_ts) d;

CREATE OR REPLACE VIEW v_incidents AS
SELECT i.* FROM v_dataset_bounds b, LATERAL fn_incidents(b.first_ts, b.end_ts) i;
