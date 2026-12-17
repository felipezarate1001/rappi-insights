"use client";

import clsx from "clsx";
import { CalendarRange, Clock3, Gauge, RotateCcw, CalendarDays } from "lucide-react";
import type { ReactNode } from "react";
import { DAY_GROUPS, SENSITIVITIES, TIME_BANDS, type DayGroup, type TimeBand } from "@/lib/analytics/filters";
import { useFilters } from "@/hooks/useFilters";
import { useMeta } from "@/hooks/data";

function Field({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink-2 transition-colors focus-within:border-brand hover:border-line-2">
      <span className="text-muted" aria-hidden="true">{icon}</span>
      <span className="sr-only">{label}</span>
      {children}
    </label>
  );
}

const selectCls = "cursor-pointer appearance-none bg-transparent pr-1 text-sm font-medium text-ink outline-none";

export function FilterBar() {
  const { filters, setFilters, clear, isDirty } = useFilters();
  const { data: meta } = useMeta();
  const min = meta?.firstDate;
  const max = meta?.lastDate;
  const from = filters.from ?? min ?? "";
  const to = filters.to ?? max ?? "";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Field icon={<CalendarRange className="size-4" />} label="Rango de fechas">
        <input
          type="date"
          aria-label="Desde"
          className={clsx(selectCls, "w-[7.6rem]")}
          value={from}
          min={min}
          max={to || max}
          onChange={(e) => setFilters({ from: e.target.value || undefined })}
        />
        <span className="text-subtle">–</span>
        <input
          type="date"
          aria-label="Hasta"
          className={clsx(selectCls, "w-[7.6rem]")}
          value={to}
          min={from || min}
          max={max}
          onChange={(e) => setFilters({ to: e.target.value || undefined })}
        />
      </Field>

      <Field icon={<Clock3 className="size-4" />} label="Franja horaria">
        <select className={selectCls} value={filters.franja} onChange={(e) => setFilters({ franja: e.target.value as TimeBand })}>
          {Object.entries(TIME_BANDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </Field>

      <Field icon={<CalendarDays className="size-4" />} label="Días">
        <select className={selectCls} value={filters.dias} onChange={(e) => setFilters({ dias: e.target.value as DayGroup })}>
          {Object.entries(DAY_GROUPS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </Field>

      <Field icon={<Gauge className="size-4" />} label="Sensibilidad de caída">
        <select
          className={selectCls}
          value={filters.sens}
          onChange={(e) => setFilters({ sens: Number(e.target.value) })}
          title="Caída mínima frente a la línea base de 30 min para considerar el tiempo como degradado"
        >
          {SENSITIVITIES.map((s) => <option key={s} value={s}>Caída ≥ {s} %</option>)}
        </select>
      </Field>

      {isDirty && (
        <button
          onClick={clear}
          className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink"
        >
          <RotateCcw className="size-3.5" /> Limpiar
        </button>
      )}
    </div>
  );
}
