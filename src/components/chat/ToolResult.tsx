"use client";

import { Check, Database, Loader2, TriangleAlert } from "lucide-react";
import { isToolUIPart } from "ai";
import type { ChatMessage } from "@/lib/chat/tools";
import { DailyChart, HourlyDegradedChart, VisibilityChart } from "@/components/charts/charts";
import { SeverityBadge } from "@/components/ui/ui";
import { formatCompact, formatDateTime, formatDuration, formatPct } from "@/lib/format";
import type { Severity } from "@/lib/analytics/types";

type Part = ChatMessage["parts"][number];

const TOOL_LABEL: Record<string, string> = {
  resumen_disponibilidad: "Resumen de disponibilidad",
  listar_caidas: "Listado de caídas",
  detalle_caida: "Detalle de caída",
  desglose_diario: "Desglose diario",
  patron_horario: "Patrón horario",
  serie_temporal: "Serie temporal",
  comparar_periodos: "Comparación de periodos",
  info_dataset: "Metadatos del dataset",
};

function renderVisualization(part: Part, onOpenIncident: (id: string) => void) {
  if (part.type === "tool-serie_temporal" && part.state === "output-available" && part.output.visualizar) {
    const o = part.output;
    return (
      <VisibilityChart
        height={220}
        bucket={o.granularidad}
        points={o.puntos.map((p) => ({ bucket: p.t, avg: p.promedio, min: p.minimo, max: p.maximo, baseline: null, observedSeconds: 0, eligibleSeconds: 0, degradedSeconds: p.degradado_s }))}
      />
    );
  }
  if (part.type === "tool-desglose_diario" && part.state === "output-available" && part.output.visualizar) {
    return (
      <DailyChart
        height={200}
        rows={part.output.dias.map((d) => ({
          day: d.dia, isoDow: d.dow, availabilityPct: d.disponibilidad_pct, avgVisible: d.visibles_promedio, peakVisible: d.pico,
          peakLocal: `${d.dia} ${d.hora_pico}:00`, observedSeconds: 0, eligibleSeconds: 0, degradedSeconds: d.tiempo_degradado_s,
          incidents: d.caidas, lostStoreHours: d.tienda_horas_perdidas,
        }))}
      />
    );
  }
  if (part.type === "tool-patron_horario" && part.state === "output-available" && part.output.visualizar) {
    return <HourlyDegradedChart height={200} hours={part.output.horas.map((h) => ({ hour: h.hora, degradedSeconds: h.segundos_degradados, avgVisible: h.visibles_promedio }))} />;
  }
  if (part.type === "tool-listar_caidas" && part.state === "output-available" && part.output.visualizar && part.output.caidas.length) {
    return (
      <div className="overflow-x-auto">
        <table className="tabular w-full text-xs">
          <thead>
            <tr className="border-b border-line text-left text-muted">
              <th className="py-1.5 pr-2 font-medium">Caída</th>
              <th className="py-1.5 pr-2 font-medium">Inicio</th>
              <th className="py-1.5 pr-2 text-right font-medium">Duración</th>
              <th className="py-1.5 pr-2 text-right font-medium">Caída máx.</th>
              <th className="py-1.5 font-medium">Severidad</th>
            </tr>
          </thead>
          <tbody>
            {part.output.caidas.map((c) => (
              <tr key={c.id} className="border-b border-line last:border-0">
                <td className="py-1.5 pr-2">
                  <button onClick={() => onOpenIncident(c.id)} className="font-semibold text-brand-700 underline-offset-2 hover:underline">{c.codigo}</button>
                </td>
                <td className="py-1.5 pr-2 whitespace-nowrap">{formatDateTime(c.inicio)}</td>
                <td className="py-1.5 pr-2 text-right whitespace-nowrap">{formatDuration(c.duracion_s)}</td>
                <td className="py-1.5 pr-2 text-right font-semibold text-bad">−{formatPct(c.caida_max_pct, 1)}</td>
                <td className="py-1.5"><SeverityBadge severity={c.severidad as Severity} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (part.type === "tool-comparar_periodos" && part.state === "output-available") {
    const { periodo_a: a, periodo_b: b } = part.output;
    const rows: [string, string, string][] = [
      ["Disponibilidad", formatPct(a.resumen.availabilityPct), formatPct(b.resumen.availabilityPct)],
      ["Visibles (prom.)", formatCompact(a.resumen.avgVisible), formatCompact(b.resumen.avgVisible)],
      ["Pico", formatCompact(a.resumen.peakVisible), formatCompact(b.resumen.peakVisible)],
      ["Caídas", String(a.resumen.incidents), String(b.resumen.incidents)],
      ["Tiempo en caída", formatDuration(a.resumen.degradedSeconds), formatDuration(b.resumen.degradedSeconds)],
    ];
    return (
      <table className="tabular w-full text-xs">
        <thead><tr className="border-b border-line text-left text-muted"><th className="py-1.5 font-medium">Indicador</th><th className="py-1.5 text-right font-medium">A</th><th className="py-1.5 text-right font-medium">B</th></tr></thead>
        <tbody>{rows.map(([k, x, y]) => <tr key={k} className="border-b border-line last:border-0"><td className="py-1.5">{k}</td><td className="py-1.5 text-right">{x}</td><td className="py-1.5 text-right">{y}</td></tr>)}</tbody>
      </table>
    );
  }
  return null;
}

export function ToolResult({ part, onOpenIncident }: { part: Part; onOpenIncident: (id: string) => void }) {
  if (!isToolUIPart(part)) return null;
  const name = part.type.replace(/^tool-/, "");
  const label = TOOL_LABEL[name] ?? name;
  const running = part.state === "input-streaming" || part.state === "input-available";
  const failed = part.state === "output-error";
  const scope = part.state === "output-available" && part.output && typeof part.output === "object" && "filtros_aplicados" in part.output
    ? String((part.output as { filtros_aplicados: string }).filtros_aplicados)
    : null;
  const viz = renderVisualization(part, onOpenIncident);

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted">
        {running ? <Loader2 className="size-3.5 animate-spin text-brand" /> : failed ? <TriangleAlert className="size-3.5 text-bad" /> : <Check className="size-3.5 text-ok" />}
        <Database className="size-3.5" />
        <span className="font-medium text-ink-2">{running ? `Consultando: ${label}…` : label}</span>
        {scope && <span className="truncate">· {scope}</span>}
      </div>
      {failed && <p className="px-3 pb-2 text-xs text-bad">No se pudo completar la consulta.</p>}
      {viz && part.state === "output-available" && <div className="border-t border-line px-2 py-2">{viz}</div>}
    </div>
  );
}
