// Parser del export "ancho" de SignalFx: cabecera = 4 columnas fijas + una columna por timestamp,
// y una fila por métrica. Puro y sin dependencias para poder probarlo y usarlo desde scripts.

export interface ParsedSeriesRow {
  plotName: string;
  metricKey: string;
  samples: { ts: string; value: number }[];
}

export interface ParseResult {
  rows: ParsedSeriesRow[];
  issues: { type: string; detail: Record<string, unknown> }[];
}

const FIXED_COLUMNS = ["Plot name", "metric (sf_metric)", "Value Prefix", "Value Suffix"];
const MONTHS: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};
// "Fri Feb 06 2026 10:59:40 GMT-0500 (hora estándar de Colombia)"
const HEADER_TS = /^\w{3} (\w{3}) (\d{2}) (\d{4}) (\d{2}:\d{2}:\d{2}) GMT([+-])(\d{2})(\d{2})/;

export function parseHeaderTimestamp(header: string): string | null {
  const m = HEADER_TS.exec(header.trim());
  if (!m) return null;
  const [, mon, day, year, time, sign, oh, om] = m;
  const month = MONTHS[mon];
  if (!month) return null;
  const iso = `${year}-${month}-${day}T${time}${sign}${oh}:${om}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

// CSV mínimo con soporte de comillas (los encabezados no traen comas internas, pero no lo asumimos).
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

export function parseSignalFxCsv(content: string): ParseResult {
  const issues: ParseResult["issues"] = [];
  const lines = content.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return { rows: [], issues: [{ type: "empty_file", detail: {} }] };

  const header = splitCsvLine(lines[0]);
  FIXED_COLUMNS.forEach((name, i) => {
    if (header[i] !== name) issues.push({ type: "unexpected_header", detail: { index: i, found: header[i], expected: name } });
  });

  const timestamps = header.slice(FIXED_COLUMNS.length).map((h, i) => {
    const ts = parseHeaderTimestamp(h);
    if (!ts) issues.push({ type: "invalid_timestamp_header", detail: { column: i + FIXED_COLUMNS.length, header: h } });
    return ts;
  });

  const rows: ParsedSeriesRow[] = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const [plotName, metricKey] = cells;
    if (!metricKey) {
      issues.push({ type: "missing_metric", detail: { line: line.slice(0, 80) } });
      continue;
    }
    const samples: ParsedSeriesRow["samples"] = [];
    const seen = new Map<string, number>();
    cells.slice(FIXED_COLUMNS.length).forEach((raw, i) => {
      const ts = timestamps[i];
      if (!ts) return;
      const text = raw.trim();
      if (text === "") {
        issues.push({ type: "null_value", detail: { ts } });
        return;
      }
      const value = Number(text);
      if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
        issues.push({ type: "invalid_value", detail: { ts, raw: text } });
        return;
      }
      const prev = seen.get(ts);
      if (prev !== undefined) {
        if (prev !== value) issues.push({ type: "duplicate_conflict", detail: { ts, a: prev, b: value } });
        return;
      }
      seen.set(ts, value);
      samples.push({ ts, value });
    });
    rows.push({ plotName: plotName ?? "", metricKey, samples });
  }
  return { rows, issues };
}
