import { tool, type InferUITools, type UIMessage } from "ai";
import { z } from "zod";
import type { Db } from "@/lib/db/types";
import {
  DAY_GROUPS, describeFilters, resolveFilters, SENSITIVITIES, TIME_BANDS,
  type DayGroup, type Filters, type TimeBand,
} from "@/lib/analytics/filters";
import {
  getDaily, getDataGaps, getHourly, getIncidentDetail, getIncidents, getSummary, getTimeseries,
} from "@/lib/analytics/service";
import { aggregateByHour } from "@/lib/analytics/insights";
import type { DatasetInfo, Incident, Summary } from "@/lib/analytics/types";
import { formatDuration } from "@/lib/format";

// Herramientas controladas: el modelo NO escribe SQL. Elige una herramienta y parámetros,
// Zod los valida y el servicio ejecuta funciones SQL parametrizadas en modo solo lectura.

export type DbRunner = <T>(fn: (db: Db) => Promise<T>) => Promise<T>;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha local YYYY-MM-DD");

const scopeSchema = z.object({
  desde: date.optional().describe("Inicio del periodo (inclusive). Omitir para usar el filtro del dashboard."),
  hasta: date.optional().describe("Fin del periodo (inclusive). Omitir para usar el filtro del dashboard."),
  franja: z.enum(Object.keys(TIME_BANDS) as [TimeBand, ...TimeBand[]]).optional()
    .describe("todo | manana (06-12) | tarde (12-18) | noche (18-24)"),
  dias: z.enum(Object.keys(DAY_GROUPS) as [DayGroup, ...DayGroup[]]).optional()
    .describe("todos | laborales (lun-vie) | finde (sáb-dom)"),
  sensibilidad: z.number().refine((v) => (SENSITIVITIES as readonly number[]).includes(v)).optional()
    .describe("Caída mínima (%) frente a la línea base para contar tiempo degradado: 10, 15, 20 o 30"),
});
type Scope = z.infer<typeof scopeSchema>;

const compactIncident = (i: Incident) => ({
  id: i.id,
  codigo: i.code,
  inicio: i.startLocal,
  fin: i.endLocal,
  duracion_s: i.durationSeconds,
  duracion: formatDuration(i.durationSeconds),
  hora_inicio: Number(i.startLocal.slice(11, 13)),
  caida_max_pct: i.maxDropPct,
  tiendas_perdidas_pico: i.peakLostStores,
  linea_base_promedio: i.avgBaseline,
  tienda_horas_perdidas: i.lostStoreHours,
  severidad: i.severity,
});

// Duraciones ya formateadas para que el modelo no tenga que hacer aritmética (fuente de errores).
const withReadable = (s: Summary) => ({
  ...s,
  tiempo_operativo: formatDuration(s.eligibleSeconds),
  tiempo_degradado: formatDuration(s.degradedSeconds),
  duracion_promedio_caida: formatDuration(s.avgIncidentSeconds),
  duracion_maxima_caida: formatDuration(s.maxIncidentSeconds),
});

export function createChatTools(run: DbRunner, base: Filters, info: DatasetInfo) {
  const scope = (s: Scope) => {
    const f = resolveFilters(
      {
        from: s.desde ?? base.from,
        to: s.hasta ?? base.to,
        franja: s.franja ?? base.franja,
        dias: s.dias ?? base.dias,
        sens: s.sensibilidad ?? base.sens,
      },
      info,
    );
    return { f, filtros_aplicados: describeFilters(f) };
  };

  return {
    resumen_disponibilidad: tool({
      description:
        "KPIs del periodo: disponibilidad (% del tiempo operativo sin caída), tiendas visibles promedio/pico/mínimo operativo, último valor del periodo, número de caídas, duración promedio y máxima, tienda·horas perdidas y cobertura de datos.",
      inputSchema: scopeSchema,
      execute: async (input) => {
        const { f, filtros_aplicados } = scope(input);
        const s = await run((db) => getSummary(db, f));
        return { filtros_aplicados, resumen: withReadable(s) };
      },
    }),

    listar_caidas: tool({
      description:
        "Lista caídas abruptas detectadas (incidentes) con id, código, inicio/fin, duración, profundidad, tiendas perdidas y severidad. Úsala para rankings ('las 5 más críticas'), conteos o para identificar una caída mencionada antes.",
      inputSchema: scopeSchema.extend({
        orden: z.enum(["severidad", "duracion", "impacto", "inicio"]).default("severidad")
          .describe("severidad = más profunda primero; impacto = más tienda·horas perdidas"),
        limite: z.number().int().min(1).max(20).default(10),
        severidad: z.enum(["critica", "alta", "moderada"]).optional(),
        visualizar: z.boolean().default(false).describe("true si el usuario pide ver una tabla"),
      }),
      execute: async ({ orden, limite, severidad, visualizar, ...rest }) => {
        const { f, filtros_aplicados } = scope(rest);
        const all = await run((db) => getIncidents(db, f, { sort: orden, severity: severidad, limit: 500 }));
        return {
          filtros_aplicados,
          total_caidas: all.length,
          visualizar,
          caidas: all.slice(0, limite).map(compactIncident),
        };
      },
    }),

    detalle_caida: tool({
      description:
        "Detalle de una caída por su id (formato 'epochInicio-epochFin', obtenido de listar_caidas): métricas y comportamiento minuto a minuto alrededor del evento.",
      inputSchema: z.object({
        id: z.string().regex(/^\d{9,11}-\d{9,11}$/),
        sensibilidad: z.number().refine((v) => (SENSITIVITIES as readonly number[]).includes(v)).optional(),
      }),
      execute: async ({ id, sensibilidad }) => {
        const threshold = 1 - (sensibilidad ?? base.sens) / 100;
        const d = await run((db) => getIncidentDetail(db, id, threshold));
        if (!d?.incident) return { error: "No existe una caída con ese id para la sensibilidad indicada." };
        const minutes = d.points.filter((_, i) => i % 6 === 0).map((p) => ({ t: p.local.slice(11, 16), v: p.value, base: p.baseline }));
        return { caida: compactIncident(d.incident), serie_por_minuto: minutes.slice(0, 200) };
      },
    }),

    desglose_diario: tool({
      description:
        "Métricas por día: disponibilidad, tiendas visibles promedio y pico, caídas y tienda·horas perdidas. Útil para 'día con mayor indisponibilidad' o evolución día a día.",
      inputSchema: scopeSchema.extend({
        visualizar: z.boolean().default(false).describe("true si el usuario pide gráfico o tabla"),
      }),
      execute: async ({ visualizar, ...rest }) => {
        const { f, filtros_aplicados } = scope(rest);
        const rows = await run((db) => getDaily(db, f));
        return {
          filtros_aplicados,
          visualizar,
          dias: rows.map((d) => ({
            dia: d.day,
            dow: d.isoDow,
            disponibilidad_pct: d.availabilityPct,
            visibles_promedio: d.avgVisible,
            pico: d.peakVisible,
            hora_pico: d.peakLocal.slice(11, 16),
            caidas: d.incidents,
            tiempo_degradado_s: d.degradedSeconds,
            tiempo_degradado: formatDuration(d.degradedSeconds),
            tienda_horas_perdidas: d.lostStoreHours,
          })),
        };
      },
    }),

    patron_horario: tool({
      description:
        "Patrón por hora del día (0-23) agregando todos los días del periodo: tiendas visibles promedio, tiempo degradado, disponibilidad y caídas que INICIAN en cada hora (con sus códigos). Útil para '¿en qué horario hay más caídas?'.",
      inputSchema: scopeSchema.extend({ visualizar: z.boolean().default(false) }),
      execute: async ({ visualizar, ...rest }) => {
        const { f, filtros_aplicados } = scope(rest);
        const cells = await run((db) => getHourly(db, f));
        const incidents = await run((db) => getIncidents(db, f, { sort: "inicio", limit: 500 }));
        const startsAt = (h: number) => incidents.filter((i) => Number(i.startLocal.slice(11, 13)) === h).map((i) => i.code);
        return {
          filtros_aplicados,
          visualizar,
          total_caidas: incidents.length,
          horas: aggregateByHour(cells).map((h) => ({
            hora: h.hour,
            visibles_promedio: h.avgVisible,
            segundos_degradados: h.degradedSeconds,
            tiempo_degradado: formatDuration(h.degradedSeconds),
            caidas_que_inician: startsAt(h.hour).length,
            codigos: startsAt(h.hour),
            disponibilidad_pct: h.availabilityPct === null ? null : Number(h.availabilityPct.toFixed(3)),
          })),
        };
      },
    }),

    serie_temporal: tool({
      description:
        "Evolución temporal de tiendas visibles (promedio ponderado por tiempo) con línea base. Úsala para describir tendencias o cuando el usuario pida un gráfico de evolución.",
      inputSchema: scopeSchema.extend({
        granularidad: z.enum(["5 minutes", "15 minutes", "1 hour", "1 day"]).default("1 hour"),
        visualizar: z.boolean().default(true),
      }),
      execute: async ({ granularidad, visualizar, ...rest }) => {
        const { f, filtros_aplicados } = scope(rest);
        let points = await run((db) => getTimeseries(db, f, granularidad));
        let used = granularidad;
        if (points.length > 400 && granularidad !== "1 day") {
          used = granularidad === "5 minutes" ? "1 hour" : "1 day";
          points = await run((db) => getTimeseries(db, f, used));
        }
        return {
          filtros_aplicados,
          granularidad: used,
          visualizar,
          puntos: points.map((p) => ({ t: p.bucket, promedio: p.avg, minimo: p.min, maximo: p.max, degradado_s: p.degradedSeconds })),
        };
      },
    }),

    comparar_periodos: tool({
      description: "Compara KPIs de dos periodos (por ejemplo dos días o dos semanas) con la misma franja y sensibilidad.",
      inputSchema: z.object({
        a: z.object({ desde: date, hasta: date }),
        b: z.object({ desde: date, hasta: date }),
        franja: scopeSchema.shape.franja,
        dias: scopeSchema.shape.dias,
        sensibilidad: scopeSchema.shape.sensibilidad,
      }),
      execute: async ({ a, b, ...common }) => {
        const sa = scope({ ...common, ...a });
        const sb = scope({ ...common, ...b });
        const [ra, rb] = [await run((db) => getSummary(db, sa.f)), await run((db) => getSummary(db, sb.f))];
        return { periodo_a: { filtros: sa.filtros_aplicados, resumen: withReadable(ra) }, periodo_b: { filtros: sb.filtros_aplicados, resumen: withReadable(rb) } };
      },
    }),

    info_dataset: tool({
      description:
        "Metadatos del dataset y metodología: métrica, cobertura temporal, frecuencia de muestreo, archivos importados, duplicados, huecos sin información y definiciones de cada indicador.",
      inputSchema: z.object({ incluir_huecos: z.boolean().default(true) }),
      execute: async ({ incluir_huecos }) => {
        const f = resolveFilters({ franja: "todo", dias: "todos", sens: base.sens }, info);
        const gaps = incluir_huecos ? await run((db) => getDataGaps(db, f, 2)) : [];
        return {
          dataset: info,
          huecos_sin_datos: gaps.slice(0, 30),
          metodologia: {
            disponibilidad: "Tiempo operativo sin caída / tiempo operativo observado. Cada muestra cubre hasta la siguiente (LEAD) si el hueco ≤ 60 s.",
            caida: "Tiempo en que las tiendas visibles quedan por debajo de (1 − sensibilidad) × línea base; muestras degradadas a < 5 min se agrupan en un incidente (mínimo 3 muestras).",
            linea_base: "Promedio móvil de los 30 minutos previos (sin incluir la muestra actual).",
            excluido: `Ventana de cierre programado ${info.closureStart}–${info.closureEnd} (descenso natural nocturno) y huecos sin muestras.`,
            tienda_horas_perdidas: "Σ (línea base − visibles) × duración, durante las caídas, en horas.",
          },
        };
      },
    }),
  };
}

export type ChatTools = InferUITools<ReturnType<typeof createChatTools>>;
export type ChatMessage = UIMessage<{ createdAt?: string }, never, ChatTools>;
