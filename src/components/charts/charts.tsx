"use client";

import { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { axisBase, CHART, EChart, tooltipBase } from "./EChart";
import type { DailyRow, HourlyCell, IncidentDetail, TimeseriesPoint } from "@/lib/analytics/types";
import { formatCompact, formatDay, formatDuration, formatInt, formatPct, formatTime } from "@/lib/format";

const label = (t: string, bucket: string) =>
  bucket === "1 day" ? formatDay(t) : bucket === "1 hour" ? `${formatDay(t, false)} ${formatTime(t)}` : `${formatDay(t, false)} ${formatTime(t)}`;

/** Evolución de tiendas visibles + línea base + zonas con caída. */
export function VisibilityChart({ points, bucket, height = 320 }: { points: TimeseriesPoint[]; bucket: string; height?: number }) {
  const option = useMemo<EChartsOption>(() => {
    const x = points.map((p) => p.bucket);
    const areas: [{ xAxis: string }, { xAxis: string }][] = [];
    let start: string | null = null;
    points.forEach((p, i) => {
      if (p.degradedSeconds > 0 && start === null) start = p.bucket;
      const ends = p.degradedSeconds === 0 || i === points.length - 1;
      if (start !== null && ends) {
        areas.push([{ xAxis: start }, { xAxis: p.degradedSeconds > 0 ? p.bucket : points[Math.max(i - 1, 0)].bucket }]);
        start = null;
      }
    });
    return {
      grid: { left: 8, right: 16, top: 36, bottom: points.length > 60 ? 48 : 8, containLabel: true },
      legend: { top: 0, right: 0, icon: "roundRect", itemWidth: 12, itemHeight: 4, textStyle: { color: CHART.muted, fontSize: 12 } },
      tooltip: {
        ...tooltipBase,
        formatter: (raw: unknown) => {
          const items = raw as { dataIndex: number }[];
          const p = points[items[0]?.dataIndex ?? 0];
          if (!p) return "";
          return `<div style="font-weight:600;margin-bottom:4px">${label(p.bucket, bucket)}</div>
            <div>Tiendas visibles (prom.): <b>${formatInt(p.avg)}</b></div>
            <div style="color:${CHART.muted}">Rango: ${formatCompact(p.min)} – ${formatCompact(p.max)}</div>
            ${p.baseline ? `<div style="color:${CHART.muted}">Línea base: ${formatInt(p.baseline)}</div>` : ""}
            ${p.degradedSeconds ? `<div style="color:${CHART.bad};margin-top:4px">Tiempo en caída: ${formatDuration(p.degradedSeconds)}</div>` : ""}`;
        },
      },
      xAxis: { type: "category", data: x, boundaryGap: false, ...axisBase, splitLine: { show: false }, axisLabel: bucket === "1 hour"
        ? { ...axisBase.axisLabel, interval: 0, formatter: (v: string) => (v.slice(11, 13) === "00" || v === x[0] ? formatDay(v, false) : "") }
        : { ...axisBase.axisLabel, formatter: (v: string) => (bucket === "1 day" ? formatDay(v, false) : formatTime(v)), hideOverlap: true } },
      yAxis: { type: "value", ...axisBase, axisLabel: { ...axisBase.axisLabel, formatter: (v: number) => formatCompact(v) } },
      dataZoom: points.length > 60 ? [{ type: "inside" }, { type: "slider", height: 18, bottom: 6, borderColor: CHART.line, fillerColor: CHART.brandSoft, handleStyle: { color: CHART.brand }, textStyle: { color: CHART.subtle } }] : [],
      series: [
        {
          name: "Tiendas visibles",
          type: "line",
          data: points.map((p) => p.avg),
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2, color: CHART.brand },
          itemStyle: { color: CHART.brand },
          areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "rgba(255,68,31,0.16)" }, { offset: 1, color: "rgba(255,68,31,0)" }] } },
          markArea: { silent: true, itemStyle: { color: CHART.badSoft }, data: areas },
        },
        {
          name: "Línea base (30 min)",
          type: "line",
          data: points.map((p) => p.baseline),
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.25, type: "dashed", color: CHART.subtle },
          itemStyle: { color: CHART.subtle },
        },
      ],
    };
  }, [points, bucket]);
  return <EChart option={option} height={height} ariaLabel="Evolución de tiendas visibles en el tiempo" />;
}

/** Disponibilidad diaria (barras) + caídas por día. */
export function DailyChart({ rows, onSelect, height = 260 }: { rows: DailyRow[]; onSelect?: (day: string) => void; height?: number }) {
  const option = useMemo<EChartsOption>(() => {
    const min = Math.min(...rows.map((r) => r.availabilityPct ?? 100), 100);
    return {
      grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true },
      tooltip: {
        ...tooltipBase,
        formatter: (raw: unknown) => {
          const r = rows[(raw as { dataIndex: number }[])[0]?.dataIndex ?? 0];
          if (!r) return "";
          return `<div style="font-weight:600;margin-bottom:4px">${formatDay(r.day)}</div>
            <div>Disponibilidad: <b>${formatPct(r.availabilityPct)}</b></div>
            <div>Caídas: <b>${r.incidents}</b> · en caída ${formatDuration(r.degradedSeconds)}</div>
            <div style="color:${CHART.muted}">Prom. visibles ${formatCompact(r.avgVisible)} · pico ${formatCompact(r.peakVisible)} (${formatTime(r.peakLocal)})</div>`;
        },
      },
      xAxis: { type: "category", data: rows.map((r) => formatDay(r.day)), ...axisBase, splitLine: { show: false } },
      yAxis: { type: "value", min: Math.max(0, Math.floor(min - 0.5)), max: 100, ...axisBase, axisLabel: { ...axisBase.axisLabel, formatter: (v: number) => `${v.toLocaleString("es-CO", { maximumFractionDigits: 1 })} %` } },
      series: [
        {
          type: "bar",
          barMaxWidth: 28,
          data: rows.map((r) => ({
            value: r.availabilityPct ?? 0,
            itemStyle: { color: (r.availabilityPct ?? 100) >= 99.9 ? CHART.ok : (r.availabilityPct ?? 100) >= 99 ? CHART.warn : CHART.bad, borderRadius: [4, 4, 0, 0] },
          })),
        },
      ],
    };
  }, [rows]);
  return (
    <EChart
      option={option}
      height={height}
      ariaLabel="Disponibilidad por día"
      onClick={onSelect ? (p) => rows[p.dataIndex] && onSelect(rows[p.dataIndex].day) : undefined}
    />
  );
}

/** Mapa de calor día × hora de tiendas visibles promedio, con celdas en caída resaltadas. */
export function HeatmapView({ cells, height = 300 }: { cells: HourlyCell[]; height?: number }) {
  const option = useMemo<EChartsOption>(() => {
    const days = [...new Set(cells.map((c) => c.day))];
    const hours = Array.from({ length: 24 }, (_, h) => h);
    const max = Math.max(...cells.map((c) => c.avgVisible), 1);
    const byKey = new Map(cells.map((c) => [`${c.day}|${c.hour}`, c]));
    return {
      grid: { left: 8, right: 8, top: 8, bottom: 48, containLabel: true },
      tooltip: {
        trigger: "item",
        backgroundColor: "#fff",
        borderColor: CHART.line,
        textStyle: { color: CHART.ink, fontSize: 12 },
        extraCssText: "border-radius:10px;box-shadow:0 8px 24px -6px rgba(20,20,30,.16);",
        formatter: (raw: unknown) => {
          const [h, d] = (raw as { data: [number, number, number] }).data;
          const c = byKey.get(`${days[d]}|${h}`);
          if (!c) return `${formatDay(days[d])} · ${String(h).padStart(2, "0")}:00<br/><span style="color:${CHART.muted}">Sin datos</span>`;
          return `<div style="font-weight:600">${formatDay(c.day)} · ${String(h).padStart(2, "0")}:00</div>
            <div>Prom. visibles: <b>${formatInt(c.avgVisible)}</b></div>
            ${c.degradedSeconds ? `<div style="color:${CHART.bad}">En caída: ${formatDuration(c.degradedSeconds)}</div>` : ""}`;
        },
      },
      xAxis: { type: "category", data: hours.map((h) => `${String(h).padStart(2, "0")}h`), ...axisBase, splitArea: { show: false }, axisLabel: { ...axisBase.axisLabel, interval: 1 } },
      yAxis: { type: "category", data: days.map((d) => formatDay(d)), ...axisBase, inverse: true },
      visualMap: {
        min: 0, max, calculable: false, orient: "horizontal", left: "center", bottom: 0, itemWidth: 10, itemHeight: 160,
        text: ["Más tiendas", "Menos"], textStyle: { color: CHART.muted, fontSize: 11 },
        inRange: { color: ["#fff3ef", "#ffc2ae", "#ff8a66", "#ff441f", "#b82a07"] },
        formatter: (v: unknown) => formatCompact(Number(v)),
      },
      series: [
        {
          type: "heatmap",
          data: cells.map((c) => [c.hour, days.indexOf(c.day), c.avgVisible]),
          itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 3 },
          emphasis: { itemStyle: { borderColor: CHART.ink, borderWidth: 1 } },
        },
        {
          type: "heatmap",
          name: "Caídas",
          data: cells.filter((c) => c.degradedSeconds > 0).map((c) => [c.hour, days.indexOf(c.day), c.avgVisible]),
          itemStyle: { color: "transparent", borderColor: CHART.ink, borderWidth: 2, borderRadius: 3 },
          tooltip: { show: false },
          silent: true,
        },
      ],
    };
  }, [cells]);
  return <EChart option={option} height={height} ariaLabel="Mapa de calor de tiendas visibles por día y hora" />;
}

/** Tiempo en caída por hora del día. */
export function HourlyDegradedChart({ hours, height = 240 }: { hours: { hour: number; degradedSeconds: number; avgVisible: number }[]; height?: number }) {
  const option = useMemo<EChartsOption>(() => ({
    grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltipBase,
      formatter: (raw: unknown) => {
        const h = hours[(raw as { dataIndex: number }[])[0]?.dataIndex ?? 0];
        if (!h) return "";
        return `<div style="font-weight:600">${String(h.hour).padStart(2, "0")}:00 – ${String(h.hour + 1).padStart(2, "0")}:00</div>
          <div>Tiempo en caída: <b>${formatDuration(h.degradedSeconds)}</b></div>
          <div style="color:${CHART.muted}">Prom. visibles: ${formatCompact(h.avgVisible)}</div>`;
      },
    },
    xAxis: { type: "category", data: hours.map((h) => `${String(h.hour).padStart(2, "0")}h`), ...axisBase, splitLine: { show: false } },
    yAxis: { type: "value", ...axisBase, axisLabel: { ...axisBase.axisLabel, formatter: (v: number) => `${Math.round(v / 60)} min` } },
    series: [{ type: "bar", barMaxWidth: 18, data: hours.map((h) => h.degradedSeconds), itemStyle: { color: CHART.bad, borderRadius: [3, 3, 0, 0] } }],
  }), [hours]);
  return <EChart option={option} height={height} ariaLabel="Tiempo en caída por hora del día" />;
}

/** Zoom de una caída: valor real vs línea base, minuto a minuto. */
export function IncidentChart({ detail, height = 260 }: { detail: IncidentDetail; height?: number }) {
  const option = useMemo<EChartsOption>(() => {
    const pts = detail.points;
    const inc = detail.incident;
    return {
      grid: { left: 8, right: 12, top: 28, bottom: 4, containLabel: true },
      legend: { top: 0, right: 0, icon: "roundRect", itemWidth: 12, itemHeight: 4, textStyle: { color: CHART.muted, fontSize: 12 } },
      tooltip: {
        ...tooltipBase,
        formatter: (raw: unknown) => {
          const p = pts[(raw as { dataIndex: number }[])[0]?.dataIndex ?? 0];
          if (!p) return "";
          const drop = p.baseline ? (1 - p.value / p.baseline) * 100 : null;
          return `<div style="font-weight:600">${formatTime(p.local, true)}</div>
            <div>Visibles: <b>${formatInt(p.value)}</b></div>
            ${p.baseline ? `<div style="color:${CHART.muted}">Base: ${formatInt(p.baseline)} (${drop !== null && drop > 0 ? "−" : "+"}${formatPct(Math.abs(drop ?? 0), 1)})</div>` : ""}`;
        },
      },
      xAxis: { type: "category", data: pts.map((p) => p.local), boundaryGap: false, ...axisBase, splitLine: { show: false }, axisLabel: { ...axisBase.axisLabel, formatter: (v: string) => formatTime(v), hideOverlap: true } },
      yAxis: { type: "value", ...axisBase, axisLabel: { ...axisBase.axisLabel, formatter: (v: number) => formatCompact(v) } },
      series: [
        {
          name: "Tiendas visibles",
          type: "line",
          data: pts.map((p) => p.value),
          showSymbol: false,
          lineStyle: { width: 2, color: CHART.brand },
          itemStyle: { color: CHART.brand },
          markArea: inc ? { silent: true, itemStyle: { color: CHART.badSoft }, data: [[{ xAxis: pts.find((p) => p.local >= inc.startLocal)?.local ?? inc.startLocal }, { xAxis: [...pts].reverse().find((p) => p.local <= inc.endLocal)?.local ?? inc.endLocal }]] } : undefined,
        },
        { name: "Línea base", type: "line", data: pts.map((p) => p.baseline), showSymbol: false, lineStyle: { width: 1.25, type: "dashed", color: CHART.subtle }, itemStyle: { color: CHART.subtle } },
      ],
    };
  }, [detail]);
  return <EChart option={option} height={height} ariaLabel="Detalle de la caída minuto a minuto" />;
}
