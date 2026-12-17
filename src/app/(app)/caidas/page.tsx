"use client";

import clsx from "clsx";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useIncidents } from "@/hooks/data";
import { Card, EmptyState, ErrorState, SeverityBadge, Skeleton } from "@/components/ui/ui";
import { ExportButton } from "@/components/dashboard/Sections";
import { IncidentDrawer } from "@/components/incidents/IncidentDrawer";
import type { Incident, Severity } from "@/lib/analytics/types";
import { describeFilters } from "@/lib/analytics/filters";
import { downloadCsv } from "@/lib/csv";
import { formatCompact, formatDateTime, formatDuration, formatInt, formatPct, formatTime } from "@/lib/format";

type SortKey = "startLocal" | "durationSeconds" | "maxDropPct" | "peakLostStores" | "lostStoreHours";
const PAGE_SIZE = 10;

const COLUMNS: { key: SortKey | null; label: string; align?: "right" }[] = [
  { key: null, label: "Caída" },
  { key: "startLocal", label: "Inicio" },
  { key: "durationSeconds", label: "Duración", align: "right" },
  { key: "maxDropPct", label: "Caída máx.", align: "right" },
  { key: "peakLostStores", label: "Tiendas perdidas", align: "right" },
  { key: "lostStoreHours", label: "Tienda·h perdidas", align: "right" },
  { key: null, label: "Severidad" },
];

export default function IncidentsPage() {
  const [severity, setSeverity] = useState<Severity | "">("");
  const { data, error, isLoading, mutate } = useIncidents("inicio", severity || undefined);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "maxDropPct", dir: "desc" });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (data?.incidents ?? []).filter(
      (i) => !q || i.code.toLowerCase().includes(q) || i.startLocal.includes(q) || formatDateTime(i.startLocal).toLowerCase().includes(q),
    );
    return [...list].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [data, search, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "startLocal" ? "asc" : "desc" }));

  const exportRows = (list: Incident[]) =>
    downloadCsv(
      "rappi-insights-caidas.csv",
      list.map((i) => ({
        codigo: i.code,
        inicio: i.startLocal,
        fin: i.endLocal,
        duracion_s: i.durationSeconds,
        caida_maxima_pct: i.maxDropPct,
        tiendas_perdidas_pico: i.peakLostStores,
        linea_base_promedio: i.avgBaseline,
        minimo_visible: i.minValue,
        tienda_horas_perdidas: i.lostStoreHours,
        severidad: i.severity,
      })),
    );

  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;

  return (
    <div className="animate-fade-up space-y-5">
      <p className="max-w-3xl text-sm text-muted">
        Una <strong className="font-semibold text-ink-2">caída</strong> es un periodo en que las tiendas visibles bajan más que la sensibilidad elegida
        frente a su línea base de 30 minutos. El dataset es agregado: no identifica tiendas individuales, por eso el análisis se hace por evento.
      </p>

      <Card
        title="Registro de caídas"
        subtitle={data ? `${rows.length} de ${data.incidents.length} · ${describeFilters(data.filters)}` : "Cargando…"}
        aiPrompt="¿Qué caídas podrían requerir atención prioritaria y por qué?"
        actions={<ExportButton onClick={() => exportRows(rows)} />}
        bodyClassName="px-0 pb-0"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 pt-1 pb-3">
          <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-line px-2.5 focus-within:border-brand sm:max-w-xs">
            <Search className="size-4 text-muted" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              placeholder="Buscar por código o fecha (ej. 10 feb)"
              className="w-full bg-transparent text-sm outline-none placeholder:text-subtle"
              aria-label="Buscar caídas"
            />
          </label>
          <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="Filtrar por severidad">
            {(["", "critica", "alta", "moderada"] as const).map((s) => (
              <button
                key={s || "todas"}
                onClick={() => { setSeverity(s); setPage(0); }}
                className={clsx("h-8 rounded-md px-3 text-xs font-semibold transition-colors", severity === s ? "bg-ink text-white" : "text-muted hover:text-ink")}
              >
                {s === "" ? "Todas" : s === "critica" ? "Críticas" : s === "alta" ? "Altas" : "Moderadas"}
              </button>
            ))}
          </div>
        </div>

        {isLoading && !data ? (
          <div className="space-y-2 p-5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState title="No hay caídas con estos filtros" detail="Reduce la sensibilidad, cambia la franja horaria o amplía el rango de fechas." />
        ) : (
          <div className="overflow-x-auto">
            <table className="tabular w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-left text-xs text-muted">
                  {COLUMNS.map((c) => (
                    <th key={c.label} className={clsx("px-5 py-2.5 font-medium", c.align === "right" && "text-right")}
                      aria-sort={c.key && sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
                      {c.key ? (
                        <button onClick={() => toggleSort(c.key!)} className={clsx("inline-flex items-center gap-1 hover:text-ink", sort.key === c.key && "text-ink")}>
                          {c.label}
                          {sort.key === c.key && (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                        </button>
                      ) : c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((i) => (
                  <tr key={i.id} onClick={() => setSelected(i.id)} className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-brand-50/40">
                    <td className="px-5 py-3">
                      <button className="font-semibold text-ink hover:text-brand-700" onClick={(e) => { e.stopPropagation(); setSelected(i.id); }}>{i.code}</button>
                    </td>
                    <td className="px-5 py-3 text-ink-2">{formatDateTime(i.startLocal)}<span className="text-muted"> → {formatTime(i.endLocal)}</span></td>
                    <td className="px-5 py-3 text-right">{formatDuration(i.durationSeconds)}</td>
                    <td className="px-5 py-3 text-right font-semibold text-bad">−{formatPct(i.maxDropPct, 1)}</td>
                    <td className="px-5 py-3 text-right">{formatCompact(i.peakLostStores)}</td>
                    <td className="px-5 py-3 text-right">{formatInt(i.lostStoreHours)}</td>
                    <td className="px-5 py-3"><SeverityBadge severity={i.severity} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rows.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-muted">
            <span>Página {current + 1} de {pages}</span>
            <span className="flex gap-1">
              <button disabled={current === 0} onClick={() => setPage(current - 1)} className="rounded-md border border-line p-1.5 disabled:opacity-40" aria-label="Página anterior"><ChevronLeft className="size-4" /></button>
              <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="rounded-md border border-line p-1.5 disabled:opacity-40" aria-label="Página siguiente"><ChevronRight className="size-4" /></button>
            </span>
          </div>
        )}
      </Card>

      <IncidentDrawer id={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
