import { formatCompact, formatDateTime, formatDay, formatDuration, formatInt, formatPct } from "@/lib/format";
import type { DailyRow, DatasetInfo, HourlyCell, Incident, Insight, Summary } from "./types";

// Hallazgos deterministas: cada texto se arma con cifras ya calculadas en SQL (sin LLM).

export function aggregateByHour(cells: HourlyCell[]) {
  const map = new Map<number, { hour: number; weighted: number; days: number; eligible: number; degraded: number }>();
  for (const c of cells) {
    const h = map.get(c.hour) ?? { hour: c.hour, weighted: 0, days: 0, eligible: 0, degraded: 0 };
    h.weighted += c.avgVisible;
    h.days += 1;
    h.eligible += c.eligibleSeconds;
    h.degraded += c.degradedSeconds;
    map.set(c.hour, h);
  }
  return [...map.values()]
    .map((h) => ({
      hour: h.hour,
      avgVisible: Math.round(h.weighted / h.days),
      degradedSeconds: h.degraded,
      availabilityPct: h.eligible ? (100 * (h.eligible - h.degraded)) / h.eligible : null,
    }))
    .sort((a, b) => a.hour - b.hour);
}

export function buildInsights(input: {
  summary: Summary;
  daily: DailyRow[];
  hourly: HourlyCell[];
  incidents: Incident[];
  info: DatasetInfo;
}): Insight[] {
  const { summary, daily, hourly, incidents, info } = input;
  const out: Insight[] = [];

  const worst = [...incidents].sort((a, b) => a.minRatio - b.minRatio)[0];
  if (worst) {
    out.push({
      id: "worst-incident",
      tone: worst.severity === "critica" ? "alert" : "info",
      title: `Caída más profunda: −${formatPct(worst.maxDropPct, 1)}`,
      detail: `${formatDateTime(worst.startLocal)}, durante ${formatDuration(worst.durationSeconds)}. Hasta ${formatCompact(worst.peakLostStores)} tiendas dejaron de estar visibles frente a la línea base.`,
      prompt: `Analiza la caída ${worst.code} del ${formatDateTime(worst.startLocal)}: duración, profundidad e impacto.`,
    });
  } else {
    out.push({
      id: "no-incidents",
      tone: "positive",
      title: "Sin caídas abruptas",
      detail: "Con la sensibilidad actual no se detectaron caídas en el periodo y franja seleccionados.",
      prompt: "¿Cómo se comportó la visibilidad de tiendas en el periodo seleccionado?",
    });
  }

  const ranked = daily.filter((d) => d.availabilityPct !== null);
  const worstDay = [...ranked].sort((a, b) => (a.availabilityPct ?? 100) - (b.availabilityPct ?? 100))[0];
  if (worstDay && (worstDay.availabilityPct ?? 100) < 100) {
    out.push({
      id: "worst-day",
      tone: "alert",
      title: `Día más afectado: ${formatDay(worstDay.day)}`,
      detail: `Disponibilidad de ${formatPct(worstDay.availabilityPct)} con ${worstDay.incidents} caída(s) y ${formatInt(worstDay.lostStoreHours)} tienda·h de visibilidad perdida.`,
      prompt: `¿Qué pasó el ${formatDay(worstDay.day)}? Compáralo con el resto de días.`,
    });
  }

  const byHour = aggregateByHour(hourly);
  const peakHour = [...byHour].sort((a, b) => b.avgVisible - a.avgVisible)[0];
  if (peakHour) {
    out.push({
      id: "peak-hour",
      tone: "info",
      title: `Hora pico: ${String(peakHour.hour).padStart(2, "0")}:00`,
      detail: `En promedio ${formatCompact(peakHour.avgVisible)} tiendas visibles. Pico absoluto: ${formatCompact(summary.peakVisible)} (${formatDateTime(summary.peakLocal)}).`,
      prompt: "¿Cómo es el patrón de visibilidad por hora del día?",
    });
  }

  if (summary.coveragePct !== null && summary.coveragePct < 95) {
    out.push({
      id: "coverage",
      tone: "info",
      title: `Cobertura de datos: ${formatPct(summary.coveragePct, 1)}`,
      detail: `El monitor no reporta entre ~00:06 y 06:11 cada noche. Esos huecos se excluyen: no se asumen como caída. Ventana de cierre programado: ${info.closureStart}–${info.closureEnd}.`,
      prompt: "¿Qué periodos no tienen información y cómo afectan el análisis?",
    });
  }
  return out;
}
