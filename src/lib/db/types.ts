// Interfaz mínima común a node-postgres y PGlite: permite probar la capa analítica
// contra un Postgres real en memoria sin cambiar el código de producción.
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
