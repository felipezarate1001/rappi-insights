"use client";

import ReactEChartsCore from "echarts-for-react/lib/core";
import * as echarts from "echarts/core";
import { BarChart, HeatmapChart, LineChart } from "echarts/charts";
import {
  DataZoomComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent,
  TooltipComponent, VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";

// Importación modular (tree-shaking): solo los gráficos y componentes que se usan.
echarts.use([
  LineChart, BarChart, HeatmapChart, GridComponent, TooltipComponent, LegendComponent,
  MarkAreaComponent, MarkLineComponent, VisualMapComponent, DataZoomComponent, CanvasRenderer,
]);

export const CHART = {
  brand: "#ff441f",
  brandSoft: "rgba(255, 68, 31, 0.10)",
  ink: "#1d1d22",
  muted: "#6e6e7a",
  subtle: "#9a9aa5",
  line: "#ebebef",
  ok: "#18a058",
  bad: "#e5383b",
  badSoft: "rgba(229, 56, 59, 0.10)",
  warn: "#f2a516",
  info: "#4a5b82",
  font: "var(--font-inter), system-ui, sans-serif",
};

export const tooltipBase = {
  trigger: "axis" as const,
  backgroundColor: "#ffffff",
  borderColor: CHART.line,
  borderWidth: 1,
  padding: [8, 12],
  textStyle: { color: CHART.ink, fontSize: 12 },
  extraCssText: "border-radius:10px;box-shadow:0 8px 24px -6px rgba(20,20,30,.16);",
};

export const axisBase = {
  axisLine: { lineStyle: { color: CHART.line } },
  axisTick: { show: false },
  axisLabel: { color: CHART.muted, fontSize: 11 },
  splitLine: { lineStyle: { color: CHART.line, type: "dashed" as const } },
};

export function EChart({
  option,
  height = 280,
  onClick,
  ariaLabel,
}: {
  option: EChartsOption;
  height?: number;
  onClick?: (params: { dataIndex: number; data: unknown; seriesName?: string }) => void;
  ariaLabel: string;
}) {
  return (
    <div role="img" aria-label={ariaLabel}>
      <ReactEChartsCore
        echarts={echarts}
        option={{ textStyle: { fontFamily: CHART.font }, animationDuration: 400, ...option }}
        style={{ height, width: "100%" }}
        notMerge
        lazyUpdate
        onEvents={onClick ? { click: onClick } : undefined}
        opts={{ renderer: "canvas" }}
      />
    </div>
  );
}
