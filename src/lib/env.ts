import "server-only";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL es obligatoria"),
  DATABASE_URL_READONLY: z.string().optional(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET debe tener al menos 32 caracteres"),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  // Modelo de respaldo si el principal responde "alta demanda" (503). Vacío = sin respaldo.
  AI_FALLBACK_MODEL: z.string().default("gemini-3-flash-preview"),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(20).default(4),
  CHAT_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(40),
});

export type ServerEnv = z.infer<typeof envSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración inválida: ${msg}`);
  }
  cached = parsed.data;
  return cached;
}
