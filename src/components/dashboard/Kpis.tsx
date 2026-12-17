"use client";

import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { InfoTip, Skeleton } from "@/components/ui/ui";
import type { Overview } from "@/lib/analytics/types";
import { formatCompact, formatDateTime, formatDuration, formatInt, formatPct, formatRange } from "@/lib/format";

function Delta({ value, unit, goodWhenUp, title }: { value: number | null; unit: string; goodWhenUp: boolean; title: string }) {
  if (value === null || !Number.isFinite(value) || Math.abs(value) < 0.005) return null;
  const up = value > 0;
  const good = up === goodWhenUp;
  return (
    <span title={title} className={clsx("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold", good ? "bg-ok-50 text-ok" : "bg-bad-50 text-bad")}>
      {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
      {Math.abs(value).toLocaleString("es-CO", { maximumFractionDigits: 2 })}{unit}
    </span>
  );
}

function Kpi({ label, value, hint, info, delta, accent }: { label: string; value: ReactNode; hint: ReactNode; info: string; delta?: ReactNode; accent?: boolean }) {
  return (
    <div className={clsx("card relative flex min-w-0 flex-col gap-1 overflow-hidden px-4 py-3.5", accent && "border-brand-100")}>
      {accent && <span className="absolute inset-x-0 top-0 h-[3px] bg-brand" />}
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted">{label}<InfoTip text={info} /></span>
      <span className="flex flex-wrap items-baseline gap-2">
        <span className="tabular font-display text-[1.6rem] leading-tight font-semibold tracking-tight text-ink">{value}</span>
        {delta}
      </span>
      <span className="truncate text-xs text-muted">{hint}</span>
    </div>
  );
}

export function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="card space-y-2 px-4 py-3.5"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-28" /><Skeleton className="h-3 w-32" /></div>
      ))}
    </div>
  );
}

export function Kpis({ data }: { data: Overview }) {
  const s = data.summary;
  const p = data.previous?.summary;
  const prevLabel = data.previous ? `vs. ${formatRange(data.previous.from, data.previous.to)}` : "";
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
      <Kpi
        accent
        label="Disponibilidad"
        value={formatPct(s.availabilityPct)}
        hint={`${formatDuration(s.degradedSeconds)} en caída de ${formatDuration(s.eligibleSeconds)} operativos`}
        info="Porcentaje del tiempo operativo observado (fuera del cierre nocturno y sin huecos) en que las tiendas visibles no estaban en caída frente a su línea base de 30 min."
        delta={p && <Delta value={(s.availabilityPct ?? 0) - (p.availabilityPct ?? 0)} unit=" pp" goodWhenUp title={prevLabel} />}
      />
      <Kpi
        label="Tiendas visibles (prom.)"
        value={formatCompact(s.avgVisible)}
        hint={`Mín. operativo ${formatCompact(s.minOperatingVisible)} · ${formatDateTime(s.minOperatingLocal)}`}
        info="Promedio ponderado por tiempo de la métrica synthetic_monitoring_visible_stores en el periodo filtrado."
        delta={p?.avgVisible ? <Delta value={(100 * ((s.avgVisible ?? 0) - p.avgVisible)) / p.avgVisible} unit=" %" goodWhenUp title={prevLabel} /> : undefined}
      />
      <Kpi
        label="Pico de tiendas visibles"
        value={formatCompact(s.peakVisible)}
        hint={formatDateTime(s.peakLocal)}
        info="Valor máximo registrado en el periodo y el momento en que ocurrió."
      />
      <Kpi
        label="Caídas detectadas"
        value={formatInt(s.incidents)}
        hint={s.incidents ? `Prom. ${formatDuration(s.avgIncidentSeconds)} · ${s.criticalIncidents} crítica(s)` : "Sin caídas con esta sensibilidad"}
        info="Incidentes: periodos en que las tiendas visibles cayeron por debajo de la sensibilidad elegida frente a su línea base. Muestras a menos de 5 min se agrupan."
        delta={p ? <Delta value={s.incidents - p.incidents} unit="" goodWhenUp={false} title={prevLabel} /> : undefined}
      />
      <Kpi
        label="Visibilidad perdida"
        value={`${formatCompact(s.lostStoreHours)} t·h`}
        hint={`Último valor del periodo: ${formatCompact(s.lastValue)}`}
        info="Tienda·horas perdidas: suma de (línea base − tiendas visibles) × duración durante las caídas. Aproxima cuántas horas-tienda dejaron de estar disponibles para los usuarios."
      />
    </div>
  );
}

export function CoverageNote({ data }: { data: Overview }) {
  const s = data.summary;
  return (
    <p className="text-xs text-muted">
      Cobertura {formatPct(s.coveragePct, 1)} de la ventana · {formatInt(s.sampleCount)} muestras · datos históricos, no en tiempo real.
    </p>
  );
}
