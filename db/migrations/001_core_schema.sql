-- Núcleo del modelo: una serie temporal (métrica de monitoreo) muestreada cada ~10 s.
-- El CSV original es un export "ancho" de SignalFx: una fila por métrica y una columna por timestamp.

CREATE TABLE IF NOT EXISTS metric_series (
  id              SMALLSERIAL PRIMARY KEY,
  metric_key      TEXT        NOT NULL UNIQUE,
  plot_name       TEXT        NOT NULL,
  unit            TEXT        NOT NULL DEFAULT 'tiendas',
  description     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS import_batches (
  id                SERIAL      PRIMARY KEY,
  series_id         SMALLINT    NOT NULL REFERENCES metric_series(id) ON DELETE CASCADE,
  source_file       TEXT        NOT NULL,
  file_sha256       CHAR(64)    NOT NULL UNIQUE,
  samples_in_file   INTEGER     NOT NULL CHECK (samples_in_file >= 0),
  samples_inserted  INTEGER     NOT NULL CHECK (samples_inserted >= 0),
  samples_conflicting INTEGER   NOT NULL DEFAULT 0 CHECK (samples_conflicting >= 0),
  min_ts            TIMESTAMPTZ,
  max_ts            TIMESTAMPTZ,
  imported_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (min_ts IS NULL OR max_ts IS NULL OR min_ts <= max_ts)
);

-- Una muestra por (serie, instante). Los archivos se solapan entre sí: la PK deduplica.
CREATE TABLE IF NOT EXISTS metric_samples (
  series_id  SMALLINT    NOT NULL REFERENCES metric_series(id) ON DELETE CASCADE,
  ts         TIMESTAMPTZ NOT NULL,
  value      BIGINT      NOT NULL CHECK (value >= 0),
  batch_id   INTEGER     NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  PRIMARY KEY (series_id, ts)
);

CREATE INDEX IF NOT EXISTS metric_samples_batch_idx ON metric_samples (batch_id);

-- Hallazgos de calidad detectados en la importación (duplicados con valor distinto, filas inválidas...).
CREATE TABLE IF NOT EXISTS data_quality_issues (
  id          SERIAL      PRIMARY KEY,
  batch_id    INTEGER     REFERENCES import_batches(id) ON DELETE CASCADE,
  issue_type  TEXT        NOT NULL,
  detail      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Parámetros metodológicos centralizados (fila única). Dashboard, chatbot y SQL leen de aquí.
CREATE TABLE IF NOT EXISTS analysis_config (
  id                     SMALLINT     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  timezone               TEXT         NOT NULL DEFAULT 'America/Bogota',
  nominal_step_seconds   INTEGER      NOT NULL DEFAULT 10 CHECK (nominal_step_seconds > 0),
  max_gap_seconds        INTEGER      NOT NULL DEFAULT 60 CHECK (max_gap_seconds >= 10),
  min_baseline_samples   INTEGER      NOT NULL DEFAULT 30 CHECK (min_baseline_samples > 0),
  min_baseline_value     BIGINT       NOT NULL DEFAULT 100000 CHECK (min_baseline_value >= 0),
  closure_start          TIME         NOT NULL DEFAULT '23:00',
  closure_end            TIME         NOT NULL DEFAULT '06:30',
  default_drop_threshold NUMERIC(4,3) NOT NULL DEFAULT 0.850 CHECK (default_drop_threshold BETWEEN 0.5 AND 0.99),
  incident_merge_gap     INTERVAL     NOT NULL DEFAULT '5 minutes',
  min_incident_samples   INTEGER      NOT NULL DEFAULT 3 CHECK (min_incident_samples > 0)
);

INSERT INTO analysis_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
