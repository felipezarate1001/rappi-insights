import type { ResolvedFilters } from "./filters";

// Contratos de datos entre servicio, API, UI y chatbot. Fechas "locales" = hora Colombia (UTC−5),
// serializadas como "YYYY-MM-DD HH:mm:ss" para evitar conversiones de zona en el cliente.

export interface DatasetInfo {
  metricKey: string;
  plotName: string;
  description: string;
  unit: string;
  timezone: string;
  firstLocal: string;
  lastLocal: string;
  firstDate: string;
  lastDate: string;
  samples: number;
  files: number;
  duplicateSamples: number;
  qualityIssues: number;
  stepSeconds: number;
  closureStart: string;
  closureEnd: string;
  defaultSensitivity: number;
}

export interface Summary {
  firstLocal: string | null;
  lastLocal: string | null;
  sampleCount: number;
  observedSeconds: number;
  windowSeconds: number;
  coveragePct: number | null;
  eligibleSeconds: number;
  degradedSeconds: number;
  availabilityPct: number | null;
  avgVisible: number | null;
  peakVisible: number | null;
  peakLocal: string | null;
  minOperatingVisible: number | null;
  minOperatingLocal: string | null;
  lastValue: number | null;
  incidents: number;
  criticalIncidents: number;
  avgIncidentSeconds: number | null;
  maxIncidentSeconds: number | null;
  lostStoreHours: number;
}

export interface TimeseriesPoint {
  bucket: string;
  avg: number;
  min: number;
  max: number;
  baseline: number | null;
  observedSeconds: number;
  eligibleSeconds: number;
  degradedSeconds: number;
}

export interface DailyRow {
  day: string;
  isoDow: number;
  avgVisible: number;
  peakVisible: number;
  peakLocal: string;
  observedSeconds: number;
  eligibleSeconds: number;
  degradedSeconds: number;
  availabilityPct: number | null;
  incidents: number;
  lostStoreHours: number;
}

export interface HourlyCell {
  day: string;
  hour: number;
  avgVisible: number;
  eligibleSeconds: number;
  degradedSeconds: number;
}

export type Severity = "critica" | "alta" | "moderada";

export interface Incident {
  id: string;
  code: string;
  startLocal: string;
  endLocal: string;
  durationSeconds: number;
  degradedSeconds: number;
  minRatio: number;
  maxDropPct: number;
  avgBaseline: number;
  minValue: number;
  peakLostStores: number;
  lostStoreHours: number;
  severity: Severity;
}

export interface IncidentDetail {
  incident: Incident | null;
  points: { local: string; value: number; baseline: number | null; degraded: boolean }[];
}

export interface Insight {
  id: string;
  tone: "alert" | "info" | "positive";
  title: string;
  detail: string;
  prompt: string;
}

export interface Overview {
  filters: ResolvedFilters;
  bucket: string;
  summary: Summary;
  previous: { from: string; to: string; summary: Summary } | null;
  timeseries: TimeseriesPoint[];
  daily: DailyRow[];
  hourly: HourlyCell[];
  incidents: Incident[];
  insights: Insight[];
}
