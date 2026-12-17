"use client";

import clsx from "clsx";
import { AlertTriangle, ChevronRight, Download, Lightbulb, TrendingUp } from "lucide-react";
import type { Incident, Insight, DailyRow } from "@/lib/analytics/types";
import { AskAiButton, EmptyState, SeverityBadge } from "@/components/ui/ui";
import { formatCompact, formatDateTime, formatDay, formatDuration, formatInt, formatPct, formatTime } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";

const TONE = {
  alert: { icon: AlertTriangle, cls: "bg-bad-50 text-bad" },
  info: { icon: Lightbulb, cls: "bg-brand-50 text-brand" },
  positive: { icon: TrendingUp, cls: "bg-ok-50 text-ok" },
};

export function InsightsList({ insights }: { insights: Insight[] }) {
  return (
    <ul className="divide-y divide-line">
      {insights.map((i) => {
        const t = TONE[i.tone];
        return (
          <li key={i.id} className="flex gap-3 px-2 py-3 first:pt-1">
            <span className={clsx("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", t.cls)}><t.icon className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{i.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">{i.detail}</p>
              <AskAiButton prompt={i.prompt} label="Profundizar" className="-ml-2 mt-1" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function TopIncidents({ incidents, onSelect }: { incidents: Incident[]; onSelect: (id: string) => void }) {
  if (!incidents.length) return <EmptyState title="Sin caídas en este periodo" detail="Prueba una sensibilidad menor o amplía el rango de fechas." />;
  return (
    <ul className="divide-y divide-line">
      {incidents.slice(0, 5).map((i) => (
        <li key={i.id}>
          <button onClick={() => onSelect(i.id)} className="group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-canvas">
            <span className="tabular w-14 shrink-0 font-display text-sm font-semibold text-bad">−{Math.round(i.maxDropPct)}%</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-medium text-ink">{i.code} <SeverityBadge severity={i.severity} /></span>
              <span className="block truncate text-xs text-muted">{formatDateTime(i.startLocal)} · {formatDuration(i.durationSeconds)} · {formatCompact(i.peakLostStores)} tiendas</span>
            </span>
            <ChevronRight className="size-4 text-subtle transition-transform group-hover:translate-x-0.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function exportDaily(rows: DailyRow[]) {
  downloadCsv(
    "rappi-insights-resumen-diario.csv",
    rows.map((r) => ({
      dia: r.day,
      disponibilidad_pct: r.availabilityPct,
      tiendas_visibles_promedio: r.avgVisible,
      pico: r.peakVisible,
      hora_pico: r.peakLocal,
      caidas: r.incidents,
      tiempo_en_caida_s: r.degradedSeconds,
      tiempo_operativo_s: r.eligibleSeconds,
      tienda_horas_perdidas: r.lostStoreHours,
    })),
  );
}

export function DailyTable({ rows }: { rows: DailyRow[] }) {
  if (!rows.length) return <EmptyState title="Sin datos para los filtros seleccionados" />;
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th className="px-3 py-2 font-medium">Día</th>
            <th className="px-3 py-2 text-right font-medium">Disponibilidad</th>
            <th className="px-3 py-2 text-right font-medium">Visibles (prom.)</th>
            <th className="px-3 py-2 text-right font-medium">Pico</th>
            <th className="px-3 py-2 text-right font-medium">Caídas</th>
            <th className="px-3 py-2 text-right font-medium">Tiempo en caída</th>
            <th className="px-3 py-2 text-right font-medium">Tienda·h perdidas</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.day} className="border-b border-line last:border-0 hover:bg-canvas/60">
              <td className="px-3 py-2.5 font-medium text-ink">{formatDay(r.day)}</td>
              <td className={clsx("px-3 py-2.5 text-right font-semibold", (r.availabilityPct ?? 100) < 99 ? "text-bad" : (r.availabilityPct ?? 100) < 99.9 ? "text-[#a86b00]" : "text-ok")}>
                {formatPct(r.availabilityPct)}
              </td>
              <td className="px-3 py-2.5 text-right">{formatInt(r.avgVisible)}</td>
              <td className="px-3 py-2.5 text-right">{formatCompact(r.peakVisible)} <span className="text-xs text-muted">{formatTime(r.peakLocal)}</span></td>
              <td className="px-3 py-2.5 text-right">{r.incidents}</td>
              <td className="px-3 py-2.5 text-right">{r.degradedSeconds ? formatDuration(r.degradedSeconds) : "—"}</td>
              <td className="px-3 py-2.5 text-right">{r.lostStoreHours ? formatInt(r.lostStoreHours) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-ink-2 hover:bg-canvas">
      <Download className="size-3.5" /> CSV
    </button>
  );
}
