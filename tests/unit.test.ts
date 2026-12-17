import { describe, expect, it } from "vitest";
import { parseHeaderTimestamp, parseSignalFxCsv } from "@/lib/ingest/parse-signalfx";
import { filtersFromSearchParams, resolveFilters } from "@/lib/analytics/filters";
import { createVisitorToken, verifyVisitorToken } from "@/lib/session";
import { parseIncidentId, previousPeriod } from "@/lib/analytics/service";
import { formatDuration, formatPct } from "@/lib/format";

describe("parser SignalFx", () => {
  it("convierte la cabecera a ISO con su zona horaria", () => {
    expect(parseHeaderTimestamp("Fri Feb 06 2026 10:59:40 GMT-0500 (hora estÃ¡ndar de Colombia)")).toBe("2026-02-06T10:59:40-05:00");
    expect(parseHeaderTimestamp("basura")).toBeNull();
  });

  it("lee el formato ancho y reporta valores inválidos y duplicados", () => {
    const csv = [
      "Plot name,metric (sf_metric),Value Prefix,Value Suffix,Fri Feb 06 2026 10:59:40 GMT-0500 (x),Fri Feb 06 2026 10:59:50 GMT-0500 (x),Fri Feb 06 2026 11:00:00 GMT-0500 (x)",
      "NOW,synthetic_monitoring_visible_stores,,,100,-5,",
    ].join("\n");
    const r = parseSignalFxCsv(csv);
    expect(r.rows[0].metricKey).toBe("synthetic_monitoring_visible_stores");
    expect(r.rows[0].samples).toEqual([{ ts: "2026-02-06T10:59:40-05:00", value: 100 }]);
    expect(r.issues.map((i) => i.type).sort()).toEqual(["invalid_value", "null_value"]);
  });
});

describe("filtros", () => {
  const bounds = { firstDate: "2026-02-01", lastDate: "2026-02-11" };

  it("valida y usa valores por defecto ante entradas inválidas", () => {
    const f = filtersFromSearchParams(new URLSearchParams("franja=hack&sens=99"));
    expect(f.franja).toBe("todo");
    expect(f.sens).toBe(15);
  });

  it("limita las fechas a la cobertura del dataset y deriva el umbral", () => {
    const r = resolveFilters({ from: "2025-01-01", to: "2027-01-01", franja: "noche", dias: "finde", sens: 20 }, bounds);
    expect([r.from, r.to]).toEqual(["2026-02-01", "2026-02-11"]);
    expect([r.hourFrom, r.hourTo, r.threshold]).toEqual([18, 24, 0.8]);
    expect(r.dows).toEqual([6, 7]);
  });

  it("solo calcula periodo anterior si existe completo en el dataset", () => {
    expect(previousPeriod(resolveFilters({ franja: "todo", dias: "todos", sens: 15 }, bounds), "2026-02-01")).toBeNull();
    const d = resolveFilters({ from: "2026-02-06", to: "2026-02-07", franja: "todo", dias: "todos", sens: 15 }, bounds);
    expect(previousPeriod(d, "2026-02-01")).toEqual({ from: "2026-02-04", to: "2026-02-05" });
  });
});

describe("seguridad de sesión", () => {
  const secret = "x".repeat(40);
  it("acepta solo tokens firmados con el secreto", () => {
    const { id, token } = createVisitorToken(secret);
    expect(verifyVisitorToken(token, secret)).toBe(id);
    expect(verifyVisitorToken(token, "y".repeat(40))).toBeNull();
    expect(verifyVisitorToken(`${id}.firma-falsa`, secret)).toBeNull();
    expect(verifyVisitorToken("no-es-uuid.abc", secret)).toBeNull();
  });

  it("rechaza ids de caída malformados", () => {
    expect(parseIncidentId("1770000000-1770000300")).toEqual({ start: 1770000000, end: 1770000300 });
    expect(parseIncidentId("1;DROP TABLE x")).toBeNull();
    expect(parseIncidentId("1770000300-1770000000")).toBeNull();
  });
});

describe("formato es-CO", () => {
  it("formatea duraciones y porcentajes", () => {
    expect(formatDuration(1520)).toBe("25 min 20 s");
    expect(formatDuration(3660)).toBe("1 h 1 min");
    expect(formatPct(99.387)).toMatch(/99,39/);
  });
});
