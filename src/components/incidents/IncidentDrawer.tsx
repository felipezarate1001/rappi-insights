"use client";

import { X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useIncidentDetail } from "@/hooks/data";
import { IncidentChart } from "@/components/charts/charts";
import { AskAiButton, SeverityBadge, Skeleton } from "@/components/ui/ui";
import { formatDateTime, formatDuration, formatInt, formatPct, formatTime } from "@/lib/format";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-canvas px-3 py-2.5">
      <dt className="text-[11px] font-medium text-muted">{label}</dt>
      <dd className="tabular mt-0.5 font-display text-base font-semibold text-ink">{value}</dd>
    </div>
  );
}

const subscribeNoop = () => () => {};

export function IncidentDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, error, isLoading } = useIncidentDetail(id);
  const inc = data?.incident;
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, onClose]);

  if (!mounted) return null;
  return createPortal(
    <>
      <div className={`fixed inset-0 z-[60] bg-ink/25 transition-opacity ${id ? "opacity-100" : "pointer-events-none opacity-0"}`} onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Detalle de la caída"
        className={`fixed inset-y-0 right-0 z-[61] flex w-full flex-col bg-surface shadow-pop transition-transform duration-250 sm:w-[560px] ${id ? "translate-x-0" : "pointer-events-none translate-x-full"}`}
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="text-xs font-medium text-muted">Detalle de caída</p>
            <h2 className="mt-0.5 flex items-center gap-2 font-display text-lg font-semibold">
              {inc?.code ?? "—"} {inc && <SeverityBadge severity={inc.severity} />}
            </h2>
            {inc && <p className="mt-0.5 text-sm text-muted">{formatDateTime(inc.startLocal)} → {formatTime(inc.endLocal)} (hora Colombia)</p>}
          </div>
          <button onClick={onClose} className="rounded-md p-2 text-muted hover:bg-canvas hover:text-ink" aria-label="Cerrar detalle"><X className="size-4" /></button>
        </header>

        <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {error && <p className="text-sm text-bad">{error.message}</p>}
          {isLoading && <div className="space-y-3"><Skeleton className="h-20" /><Skeleton className="h-64" /></div>}
          {data && !inc && <p className="text-sm text-muted">Esta caída no existe con la sensibilidad seleccionada. Ajusta el filtro de sensibilidad.</p>}
          {inc && data && (
            <>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Stat label="Duración" value={formatDuration(inc.durationSeconds)} />
                <Stat label="Caída máxima" value={`−${formatPct(inc.maxDropPct, 1)}`} />
                <Stat label="Tiendas perdidas (pico)" value={formatInt(inc.peakLostStores)} />
                <Stat label="Línea base promedio" value={formatInt(inc.avgBaseline)} />
                <Stat label="Mínimo registrado" value={formatInt(inc.minValue)} />
                <Stat label="Tienda·horas perdidas" value={formatInt(inc.lostStoreHours)} />
              </dl>
              <div>
                <h3 className="mb-1 font-display text-sm font-semibold">Comportamiento alrededor del evento</h3>
                <IncidentChart detail={data} />
              </div>
              <p className="text-xs leading-relaxed text-muted">
                El dataset registra cuántas tiendas estaban visibles, no el motivo de la caída. Cualquier causa debe validarse con los equipos de operación.
              </p>
              <AskAiButton
                className="h-9 border border-brand-100 px-3"
                prompt={`Explícame la caída ${inc.code} (id ${inc.id}): qué tan grave fue, cuánto duró y cómo se compara con las demás caídas del periodo.`}
              />
            </>
          )}
        </div>
      </aside>
    </>,
    document.body,
  );
}
