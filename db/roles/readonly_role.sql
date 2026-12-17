-- Rol de SOLO LECTURA para las consultas analíticas del chatbot (ejecutar una vez, como owner,
-- en el SQL Editor de Neon) o con:  READONLY_PASSWORD=... npm run db:readonly
-- Luego usa su cadena de conexión en DATABASE_URL_READONLY. Cambia la contraseña si lo ejecutas a mano.

CREATE ROLE rappi_ai_reader WITH LOGIN PASSWORD 'cambia-esta-clave';

GRANT USAGE ON SCHEMA public TO rappi_ai_reader;
-- Solo datos analíticos y metadatos de importación; NUNCA las tablas del chat.
GRANT SELECT ON metric_series, metric_samples, import_batches, data_quality_issues,
  analysis_config, sample_features, v_dataset_bounds, v_daily_overview, v_incidents TO rappi_ai_reader;
GRANT EXECUTE ON FUNCTION
  fn_flagged_samples(timestamptz, timestamptz, int, int, int[], numeric),
  fn_incidents(timestamptz, timestamptz, int, int, int[], numeric),
  fn_summary(timestamptz, timestamptz, int, int, int[], numeric),
  fn_timeseries(timestamptz, timestamptz, interval, int, int, int[], numeric),
  fn_daily(timestamptz, timestamptz, int, int, int[], numeric),
  fn_hourly(timestamptz, timestamptz, int, int, int[], numeric),
  fn_data_gaps(timestamptz, timestamptz, interval)
TO rappi_ai_reader;

-- Defensa adicional: toda transacción de este rol es de solo lectura y con tiempo máximo.
ALTER ROLE rappi_ai_reader SET default_transaction_read_only = on;
ALTER ROLE rappi_ai_reader SET statement_timeout = '5s';
