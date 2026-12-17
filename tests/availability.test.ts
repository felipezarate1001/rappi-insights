import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, insertSeries, refresh } from "./helpers/db";
import type { Db } from "@/lib/db/types";
import { getDaily, getIncidents, getSummary, getTimeseries } from "@/lib/analytics/service";
import { resolveFilters } from "@/lib/analytics/filters";

// Escenario con resultado conocido (lunes 2 mar 2026, hora Colombia):
// 07:00:00–08:59:50 → 720 muestras de 200.000 tiendas cada 10 s,
// excepto 08:00:00–08:04:50 (30 muestras) con 100.000 tiendas (caída del 50 %).
// Luego un hueco de 10 min y 30 muestras más; y 30 muestras a las 23:30 (cierre programado).
const DAY = "2026-03-02";
const bounds = { firstDate: DAY, lastDate: DAY };
const f = (sens = 15) => resolveFilters({ franja: "todo", dias: "todos", sens, from: DAY, to: DAY }, bounds);

let pg: PGlite;
let db: Db;

beforeAll(async () => {
  ({ pg, db } = await createTestDb());
  const main = Array.from({ length: 720 }, (_, i) => (i >= 360 && i < 390 ? 100_000 : 200_000));
  await insertSeries(pg, `${DAY}T07:00:00`, main);
  await insertSeries(pg, `${DAY}T09:10:00`, Array(30).fill(200_000));
  await insertSeries(pg, `${DAY}T23:30:00`, Array(30).fill(50_000));
  await refresh(pg);
});

afterAll(async () => {
  await pg.close();
});

describe("reconstrucción de intervalos", () => {
  it("asigna a cada muestra el tiempo hasta la siguiente y no rellena huecos", async () => {
    const { rows } = await db.query<{ dt: number; n: number }>(
      "SELECT dt_seconds AS dt, COUNT(*)::int AS n FROM sample_features GROUP BY 1 ORDER BY 1",
    );
    // Todas valen 10 s: la última antes del hueco recibe el paso nominal, no los 10 min del hueco.
    expect(rows).toEqual([{ dt: 10, n: 780 }]);
  });

  it("excluye la ventana de cierre programado del tiempo operativo", async () => {
    const { rows } = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM sample_features WHERE in_closure_window",
    );
    expect(rows[0].n).toBe(30);
  });
});

describe("disponibilidad", () => {
  it("calcula disponibilidad = tiempo operativo sin caída / tiempo operativo observado", async () => {
    const s = await getSummary(db, f());
    // Elegibles: desde 07:05:00 (30 muestras previas para la línea base) → 690 + 30 tras el hueco.
    expect(s.eligibleSeconds).toBe((690 + 30) * 10);
    expect(s.degradedSeconds).toBe(300);
    expect(s.availabilityPct).toBeCloseTo((100 * (7200 - 300)) / 7200, 3);
    expect(s.observedSeconds).toBe(780 * 10);
  });

  it("no cuenta los huecos sin datos como caída ni como disponibilidad", async () => {
    const s = await getSummary(db, f());
    expect(s.observedSeconds).toBeLessThan(s.windowSeconds);
    expect(s.coveragePct).toBeCloseTo((100 * 7800) / 86400, 1);
  });

  it("calcula el promedio ponderado por tiempo y el pico", async () => {
    const s = await getSummary(db, f());
    const expectedAvg = Math.round((750 * 200_000 * 10 - 30 * 100_000 * 10 + 30 * 50_000 * 10) / 7800);
    expect(s.avgVisible).toBe(expectedAvg);
    expect(s.peakVisible).toBe(200_000);
    expect(s.lastValue).toBe(50_000);
  });
});

describe("caídas (gaps and islands)", () => {
  it("detecta exactamente una caída de 5 minutos y 50 % de profundidad", async () => {
    const incidents = await getIncidents(db, f());
    expect(incidents).toHaveLength(1);
    const [i] = incidents;
    expect(i.startLocal).toBe(`${DAY} 08:00:00`);
    expect(i.endLocal).toBe(`${DAY} 08:05:00`);
    expect(i.durationSeconds).toBe(300);
    expect(i.maxDropPct).toBe(50);
    expect(i.peakLostStores).toBe(100_000);
    expect(i.severity).toBe("alta");
  });

  it("calcula las tienda·horas perdidas con la línea base móvil", async () => {
    // Línea base de la muestra k de la caída = ((180 − k)·200.000 + k·100.000) / 180.
    let lost = 0;
    for (let k = 0; k < 30; k++) lost += (((180 - k) * 200_000 + k * 100_000) / 180 - 100_000) * 10;
    const [i] = await getIncidents(db, f());
    expect(i.lostStoreHours).toBeCloseTo(lost / 3600, 0);
  });

  it("respeta la sensibilidad: una caída del 50 % sigue apareciendo con umbral del 30 %", async () => {
    expect(await getIncidents(db, f(30))).toHaveLength(1);
  });

  it("aplica el filtro de franja horaria", async () => {
    const tarde = resolveFilters({ franja: "tarde", dias: "todos", sens: 15, from: DAY, to: DAY }, bounds);
    expect(await getIncidents(db, tarde)).toHaveLength(0);
    expect((await getSummary(db, tarde)).sampleCount).toBe(0);
  });
});

describe("agregaciones", () => {
  it("el desglose diario coincide con el resumen", async () => {
    const [d] = await getDaily(db, f());
    const s = await getSummary(db, f());
    expect(d.degradedSeconds).toBe(s.degradedSeconds);
    expect(d.incidents).toBe(1);
    expect(d.availabilityPct).toBeCloseTo(s.availabilityPct ?? 0, 3);
  });

  it("la serie temporal conserva el tiempo observado total", async () => {
    const points = await getTimeseries(db, f(), "1 hour");
    expect(points.reduce((a, p) => a + p.observedSeconds, 0)).toBe(7800);
    expect(points.reduce((a, p) => a + p.degradedSeconds, 0)).toBe(300);
  });
});
