"use client";

import { useMemo, useState } from "react";
import { useOverview } from "@/hooks/data";
import { useFilters } from "@/hooks/useFilters";
import { Card, ErrorState, Skeleton } from "@/components/ui/ui";
import { CoverageNote, KpiSkeleton, Kpis } from "@/components/dashboard/Kpis";
import { DailyTable, ExportButton, exportDaily, InsightsList, TopIncidents } from "@/components/dashboard/Sections";
import { DailyChart, HeatmapView, HourlyDegradedChart, VisibilityChart } from "@/components/charts/charts";
import { IncidentDrawer } from "@/components/incidents/IncidentDrawer";
import { aggregateByHour } from "@/lib/analytics/insights";
import { describeFilters } from "@/lib/analytics/filters";

const BUCKET_LABEL: Record<string, string> = { "5 minutes": "5 min", "15 minutes": "15 min", "1 hour": "1 hora", "1 day": "1 día" };

export default function OverviewPage() {
  const { data, error, isLoading, mutate } = useOverview();
  const { setFilters } = useFilters();
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const hours = useMemo(() => (data ? aggregateByHour(data.hourly) : []), [data]);

  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (isLoading || !data) {
    return (
      <div className="space-y-5">
        <KpiSkeleton />
        <div className="grid gap-5 xl:grid-cols-3"><Skeleton className="h-[380px] xl:col-span-2" /><Skeleton className="h-[380px]" /></div>
      </div>
    );
  }

  const scope = describeFilters(data.filters);

  return (
    <div className="animate-fade-up space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <CoverageNote data={data} />
      </div>
      <Kpis data={data} />

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          className="xl:col-span-2"
          title="Evolución de tiendas visibles"
          subtitle={`Promedio cada ${BUCKET_LABEL[data.bucket]} · zonas rojas = tiempo en caída`}
          info="Línea naranja: tiendas visibles promedio por intervalo. Línea punteada: línea base (promedio de los 30 min previos). Las caídas se detectan cuando el valor baja más que la sensibilidad elegida frente a la línea base."
          aiPrompt={`Describe la evolución de las tiendas visibles en el periodo (${scope}) y señala los momentos anómalos.`}
        >
          <VisibilityChart points={data.timeseries} bucket={data.bucket} />
        </Card>
        <Card title="Hallazgos" subtitle="Calculados automáticamente desde la base de datos" bodyClassName="px-3">
          <InsightsList insights={data.insights} />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          className="xl:col-span-2"
          title="Mapa de calor por día y hora"
          subtitle="Tiendas visibles promedio · celdas con borde = hubo caída"
          info="Cada celda es el promedio ponderado por tiempo de tiendas visibles en esa hora. Las celdas vacías no tienen muestras (ventana nocturna sin monitoreo)."
          aiPrompt="¿Qué patrones por día y hora encuentras en la visibilidad de tiendas?"
        >
          <HeatmapView cells={data.hourly} height={Math.max(260, 40 + data.daily.length * 26)} />
        </Card>
        <Card
          title="Tiempo en caída por hora"
          subtitle="Suma de todos los días del periodo"
          info="Segundos clasificados como caída agrupados por hora del día (hora Colombia)."
          aiPrompt="¿En qué horario se presentan más caídas y cuánto tiempo suman?"
        >
          <HourlyDegradedChart hours={hours} />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          className="xl:col-span-2"
          title="Disponibilidad diaria"
          subtitle="Clic en una barra para analizar solo ese día"
          info="Disponibilidad por día = tiempo operativo sin caída / tiempo operativo observado. Verde ≥ 99,9 %, ámbar ≥ 99 %, rojo < 99 %."
          aiPrompt="¿Cuál fue el día con mayor indisponibilidad y por qué se destaca?"
        >
          <DailyChart rows={data.daily} onSelect={(day) => setFilters({ from: day, to: day })} />
        </Card>
        <Card
          title="Caídas más críticas"
          subtitle={`${data.summary.incidents} en el periodo · ordenadas por profundidad`}
          aiPrompt="Muéstrame una tabla con las cinco caídas más críticas y explícame cuál requiere más atención."
          bodyClassName="px-3"
        >
          <TopIncidents incidents={data.incidents} onSelect={setIncidentId} />
        </Card>
      </div>

      <Card title="Resumen por día" subtitle={scope} actions={<ExportButton onClick={() => exportDaily(data.daily)} />}>
        <DailyTable rows={data.daily} />
      </Card>

      <IncidentDrawer id={incidentId} onClose={() => setIncidentId(null)} />
    </div>
  );
}
