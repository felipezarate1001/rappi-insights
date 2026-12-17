import { z } from "zod";

// Filtros compartidos por dashboard, API y chatbot (mismo esquema = mismas reglas).

export const TIME_BANDS = {
  todo: { label: "Todo el día", from: 0, to: 24 },
  manana: { label: "Mañana (06–12 h)", from: 6, to: 12 },
  tarde: { label: "Tarde (12–18 h)", from: 12, to: 18 },
  noche: { label: "Noche (18–24 h)", from: 18, to: 24 },
} as const;

export const DAY_GROUPS = {
  todos: { label: "Todos los días", dows: [1, 2, 3, 4, 5, 6, 7] },
  laborales: { label: "Lunes a viernes", dows: [1, 2, 3, 4, 5] },
  finde: { label: "Fin de semana", dows: [6, 7] },
} as const;

// Sensibilidad = caída mínima frente a la línea base para considerar el tiempo como degradado.
export const SENSITIVITIES = [10, 15, 20, 30] as const;
export const DEFAULT_SENSITIVITY = 15;

export type TimeBand = keyof typeof TIME_BANDS;
export type DayGroup = keyof typeof DAY_GROUPS;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (YYYY-MM-DD)");

export const filtersSchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    franja: z.enum(Object.keys(TIME_BANDS) as [TimeBand, ...TimeBand[]]).default("todo"),
    dias: z.enum(Object.keys(DAY_GROUPS) as [DayGroup, ...DayGroup[]]).default("todos"),
    sens: z.coerce
      .number()
      .refine((v) => (SENSITIVITIES as readonly number[]).includes(v), "Sensibilidad no soportada")
      .default(DEFAULT_SENSITIVITY),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, { message: "La fecha inicial debe ser anterior a la final" });

export type Filters = z.infer<typeof filtersSchema>;

export interface ResolvedFilters {
  from: string;
  to: string;
  franja: TimeBand;
  dias: DayGroup;
  sens: number;
  hourFrom: number;
  hourTo: number;
  dows: number[];
  threshold: number;
}

export function resolveFilters(f: Filters, bounds: { firstDate: string; lastDate: string }): ResolvedFilters {
  const clamp = (d: string) => (d < bounds.firstDate ? bounds.firstDate : d > bounds.lastDate ? bounds.lastDate : d);
  const from = clamp(f.from ?? bounds.firstDate);
  const to = clamp(f.to ?? bounds.lastDate);
  const band = TIME_BANDS[f.franja];
  return {
    from: from <= to ? from : to,
    to: from <= to ? to : from,
    franja: f.franja,
    dias: f.dias,
    sens: f.sens,
    hourFrom: band.from,
    hourTo: band.to,
    dows: [...DAY_GROUPS[f.dias].dows],
    threshold: Number((1 - f.sens / 100).toFixed(3)),
  };
}

export function filtersFromSearchParams(params: URLSearchParams | Record<string, string | undefined>): Filters {
  const get = (k: string) => (params instanceof URLSearchParams ? params.get(k) ?? undefined : params[k]);
  const parsed = filtersSchema.safeParse({
    from: get("from") || undefined,
    to: get("to") || undefined,
    franja: get("franja") || undefined,
    dias: get("dias") || undefined,
    sens: get("sens") || undefined,
  });
  return parsed.success ? parsed.data : filtersSchema.parse({});
}

export function describeFilters(f: ResolvedFilters): string {
  const parts = [`${f.from} a ${f.to}`];
  if (f.franja !== "todo") parts.push(TIME_BANDS[f.franja].label);
  if (f.dias !== "todos") parts.push(DAY_GROUPS[f.dias].label);
  parts.push(`sensibilidad ${f.sens} %`);
  return parts.join(" · ");
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}
