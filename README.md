# Rappi Insights · Disponibilidad de tiendas con Rappi AI

Dashboard analítico + asistente conversacional con IA para explorar la disponibilidad histórica de tiendas.
Prueba técnica **RappiMakers 2026 – AI-Powered Dashboard**. Proyecto independiente: no es un producto oficial de Rappi.

**Demo en vivo:** <https://rappi-insights.vercel.app> · **Repositorio:** <https://github.com/felipezarate1001/rappi-insights>

- **Visión general**: KPIs, evolución temporal con línea base y zonas de caída, mapa de calor día × hora, tiempo en caída por hora, disponibilidad diaria, hallazgos automáticos y resumen diario exportable.
- **Análisis de caídas**: registro de incidentes con búsqueda, ordenamiento, filtro por severidad, paginación, exportación CSV y detalle lateral minuto a minuto.
- **Rappi AI**: chatbot con streaming que responde en lenguaje natural ejecutando **consultas reales y parametrizadas** sobre PostgreSQL, con memoria conversacional, gráficos/tablas dentro del chat e historial persistente por visitante.

---

## 1. Lo que realmente contiene el dataset (y por qué cambia el enfoque)

Antes de modelar nada se inspeccionaron los 201 CSV del ZIP (`scripts` y notas en esta sección):

| Aspecto | Hallazgo |
|---|---|
| Formato | Export **ancho** de SignalFx: 4 columnas fijas (`Plot name`, `metric (sf_metric)`, `Value Prefix`, `Value Suffix`) + **una columna por timestamp**; 1 fila por archivo. |
| Métrica | Una sola: `synthetic_monitoring_visible_stores` = **número agregado de tiendas visibles**. No hay IDs, nombres ni ciudades de tiendas. |
| Volumen | 69.128 celdas → **67.141 timestamps únicos** (535 repetidas por solape entre archivos, **0 conflictos** de valor). 4 archivos son copias idénticas (se omiten por SHA-256). |
| Nulos / inválidos | 0 nulos, 0 negativos, todos enteros. Rango 0 – 6.198.472. |
| Resolución | Muestra cada **10 s** (67.123 de 67.140 intervalos). |
| Cobertura | 2026-02-01 06:11:20 → 2026-02-11 15:00:00, **UTC−5 (hora Colombia)** en todas las cabeceras. |
| Huecos | 17 huecos > 60 s: uno cada noche **≈00:06 → 06:11** (el monitor no reporta) y algunos cortos (2–60 min). |
| Patrón | Ciclo diario: apertura ~06:00, pico ~16:00 (≈6,2 M), cierres escalonados a las 23:00 / 23:30 / 00:00. |

**Consecuencia:** el dataset no son eventos online/offline por tienda, así que no existe "tienda con menor disponibilidad". Se analiza la **disponibilidad agregada de la plataforma**: cuándo y cuánto cae el número de tiendas visibles frente a lo esperado. El chatbot explica esta limitación si se le pregunta por una tienda específica.

## 2. Metodología de métricas

Todo se calcula en PostgreSQL (`db/migrations/002_analytics.sql`) y lo consumen por igual dashboard y chatbot.

1. **Intervalos (LEAD)**: cada muestra "vale" hasta la siguiente (`LEAD(ts) OVER (PARTITION BY serie ORDER BY ts)`) si el hueco es ≤ 60 s; si es mayor, solo se le asignan 10 s (paso nominal). El resto es **sin datos**: nunca se asume caída ni disponibilidad. En el límite del rango, la duración se recorta a la fecha final.
2. **Línea base**: promedio móvil de los **30 minutos previos** (`AVG() OVER (RANGE BETWEEN '30 minutes' PRECEDING AND '1 second' PRECEDING)`), sin incluir la muestra actual. Requiere ≥ 30 muestras.
3. **Tiempo operativo (elegible)**: fuera de la ventana de **cierre programado 23:00–06:30** (descenso natural nocturno) y con línea base ≥ 100.000.
4. **Caída**: tiempo operativo en que `visibles < (1 − sensibilidad) × línea base`. Sensibilidad por defecto 15 % (filtro: 10/15/20/30 %).
5. **Incidentes** (*gaps and islands*): muestras degradadas separadas < 5 min se agrupan (`LAG` + suma acumulada); mínimo 3 muestras (30 s). Severidad: crítica (caída > 50 %), alta (30–50 %), moderada.
6. **Disponibilidad** = `(tiempo operativo − tiempo en caída) / tiempo operativo` (ponderada por tiempo, no por conteo de eventos).
7. **Tienda·horas perdidas** = `Σ (línea base − visibles) × duración` durante las caídas.
8. **Promedios**: ponderados por duración (`Σ valor·dt / Σ dt`). La disponibilidad diaria/horaria se pondera por tiempo; el periodo anterior (deltas de KPIs) solo se muestra si existe completo dentro del dataset.
9. **Cobertura** = tiempo con muestras / tiempo de la ventana filtrada (hace visibles los huecos nocturnos).

Parámetros centralizados en la tabla `analysis_config` (zona horaria, ventana de cierre, umbrales, merge gap).

**Resultado global (sensibilidad 15 %)**: disponibilidad **99,39 %**, **8 caídas** (1 crítica: mar 10 feb 15:25, −66,8 % durante 25 min 20 s, hasta 3,4 M tiendas). Validado contra un prototipo independiente en Python que dio exactamente los mismos 8 incidentes.

**Limitaciones conocidas**
- La línea base se adapta: en una caída larga, tras ~25–30 min la base "aprende" el nivel bajo y el incidente puede cerrarse antes de la recuperación real (visible en C-1002-1525). Mejora futura: línea base estacional (misma hora en días previos) o congelar la base durante el incidente.
- La ventana de cierre 23:00–06:30 es un supuesto operativo (los descensos a las 23:00/23:30 se repiten a diario); caídas reales dentro de ella no se detectan.
- No hay causas registradas: el asistente no las inventa.

## 3. Arquitectura

```
Navegador (Next.js / React)                     Vercel (Node.js)                         Neon PostgreSQL
┌──────────────────────────┐   fetch (SWR)    ┌──────────────────────────────┐  SQL param.  ┌──────────────────────────┐
│ Dashboard · Caídas       │ ───────────────▶ │ /api/overview /api/incidents │ ───────────▶ │ metric_samples (datos)   │
│ Filtros en la URL        │                  │ servicio analítico (TS)      │  READ ONLY   │ sample_features (MV)     │
│ Panel Rappi AI (useChat) │ ── streaming ──▶ │ /api/chat  (AI SDK v7)       │ ───────────▶ │ fn_summary, fn_incidents │
└──────────────────────────┘                  │  └─ tools Zod → servicio     │              │ fn_daily, fn_hourly…     │
                                              │  └─ Gemini 3.5 Flash-Lite         │              │ chat_conversations/msgs  │
                                              └──────────────────────────────┘              └──────────────────────────┘
```

| Capa | Tecnología | Por qué |
|---|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript estricto | Un solo proyecto para UI y API; despliegue nativo en Vercel. |
| Backend | Route Handlers de Next.js (Node) | **No se usó Express**: añadiría un servidor aparte sin beneficio en Vercel. |
| Base de datos | PostgreSQL (Neon) + `pg` | Las métricas son SQL analítico con funciones de ventana; `pg` + SQL explícito es más transparente que un ORM. Se intentó Drizzle, pero `drizzle-kit` no instaló en este entorno y no aportaba frente a migraciones SQL versionadas. |
| Migraciones | `db/migrations/*.sql` + `scripts/db/migrate.ts` (tabla `schema_migrations` con checksum) | Reproducibles desde cero. |
| Validación | Zod (filtros, env, cuerpo del chat, entradas de herramientas) | Un esquema por frontera. |
| Gráficos | Apache ECharts (import modular) | Heatmap, markArea, dataZoom y tooltips ricos. |
| IA | Vercel AI SDK v7 + Google Gemini 3.5 Flash-Lite | Tool calling + streaming; Gemini tiene nivel gratuito suficiente para la demo. |
| Estilos | Tailwind CSS v4 + tokens de marca | Naranja Rappi `#FF441F` como acento; Poppins (títulos/métricas) + Inter (texto y tablas). |
| Pruebas | Vitest + **PGlite** (Postgres real en WASM) | Las pruebas ejecutan las mismas migraciones y funciones SQL de producción. |

Estructura:

```
db/migrations/        001 esquema · 002 capa analítica (MV + funciones) · 003 chat
db/roles/             rol de solo lectura para Neon
scripts/db/           migrate · import-csv · local-server (PGlite) · sql (consultas ad-hoc)
src/lib/analytics/    filtros (Zod), servicio SQL, hallazgos, tipos
src/lib/chat/         herramientas del LLM, prompt de sistema, repositorio de historial
src/lib/db/           pool + transacciones READ ONLY
src/app/api/          overview · incidents · meta · chat · conversations
src/components/       layout, dashboard, charts, incidents, chat, ui, brand
tests/                cálculos con intervalos conocidos, herramientas, aislamiento del historial
```

### Modelo de datos

- `metric_series` (PK) – la métrica monitoreada.
- `import_batches` (PK, FK serie, `file_sha256` UNIQUE) – trazabilidad e idempotencia de la importación.
- `metric_samples` (PK `(series_id, ts)`, FK serie y lote, `CHECK value >= 0`) – deduplicación natural.
- `data_quality_issues` – nulos, inválidos y conflictos detectados al importar.
- `analysis_config` (fila única) – parámetros metodológicos.
- `sample_features` (**vista materializada**, índice único `(series_id, ts)` + índice por día) – intervalos, línea base, ratio, elegibilidad.
- Funciones SQL: `fn_flagged_samples`, `fn_incidents`, `fn_summary`, `fn_timeseries`, `fn_daily`, `fn_hourly`, `fn_data_gaps`.
- Vistas para pgAdmin/DBeaver: `v_dataset_bounds`, `v_daily_overview`, `v_incidents`.
- `chat_conversations` / `chat_messages` (FK con `ON DELETE CASCADE`, `UNIQUE (conversation_id, position)`).

Consultas de ejemplo (pgAdmin/DBeaver o `npm run db:sql -- "..."`):

```sql
SELECT * FROM v_incidents ORDER BY min_ratio;
SELECT * FROM v_daily_overview;
SELECT * FROM fn_summary('2026-02-10 00:00-05', '2026-02-11 00:00-05', 12, 18, '{1,2,3,4,5}', 0.80);
SELECT * FROM fn_data_gaps('2026-02-01 00:00-05', '2026-02-12 00:00-05', interval '5 minutes');
```

## 4. Cómo funciona Rappi AI

1. El cliente envía **solo el último mensaje** + filtros activos del dashboard. El historial se carga desde PostgreSQL (evita que alguien inyecte resultados de herramientas falsos).
2. El modelo recibe un prompt de sistema con definiciones, cobertura del dataset, filtros activos y reglas (no inventar cifras, indicar periodo, no atribuir causas, pedir aclaración si es ambiguo).
3. El modelo **no escribe SQL**: elige entre 8 herramientas (`resumen_disponibilidad`, `listar_caidas`, `detalle_caida`, `desglose_diario`, `patron_horario`, `serie_temporal`, `comparar_periodos`, `info_dataset`). Zod valida los parámetros (fechas `YYYY-MM-DD`, enums, límites ≤ 20 filas).
4. El servicio ejecuta las funciones SQL con parámetros `$n` dentro de `BEGIN READ ONLY` + `statement_timeout`, opcionalmente con un rol de solo lectura.
5. El resultado vuelve al modelo, que redacta la respuesta en streaming; la UI dibuja gráficos/tablas cuando la herramienta trae `visualizar: true` y enlaza cada caída a su detalle.
6. Al terminar, la conversación completa (incluidos resultados de herramientas) se guarda; por eso "¿cuánto duró la primera?" o "compárala con la segunda" funcionan con ids reales.
7. Las herramientas devuelven duraciones ya formateadas y la hora de inicio de cada caída, para que el modelo no haga aritmética propia (en las pruebas, esa era la principal fuente de errores).

**Seguridad**: SQL parametrizado y sin SQL libre del modelo; transacciones de solo lectura con timeout; Zod en todas las entradas; máx. 2.000 caracteres por pregunta, 1.500 tokens de salida, 6 pasos de herramientas y 24 mensajes de contexto; límite de preguntas por hora por visitante; cookie de sesión `httpOnly` firmada con HMAC (cada visitante solo ve/borra sus conversaciones); la API key solo existe en el servidor; cabeceras de seguridad básicas.

## 5. Ejecutar en local (Visual Studio Code)

Requisitos: Node.js ≥ 22 (probado con 24), npm. No hace falta instalar PostgreSQL.

```powershell
npm install
copy .env.example .env.local      # completa SESSION_SECRET y GOOGLE_GENERATIVE_AI_API_KEY
```

Opción A — Postgres local sin instalación (PGlite). En `.env.local`:
`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres` y `DB_POOL_MAX=1`.

```powershell
npm run db:local                  # terminal 1: deja corriendo el servidor Postgres local
```

Opción B — Neon directamente (ver sección 6).

Luego (terminal 2): extrae `Archivo.zip` en `data/raw/` (carpeta ignorada por git) y:

```powershell
npm run db:setup                  # migraciones + importación + refresh de la vista materializada
npm run dev                       # http://localhost:3000
```

Verificaciones: `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`.

## 6. PostgreSQL en Neon (gratis)

1. Crea una cuenta en <https://neon.tech> → **New Project** (región cercana, p. ej. AWS us-east-1) → Postgres 17.
2. **Connect** → copia la cadena **Pooled** en `DATABASE_URL` y la **Direct** (sin pooler) en `DATABASE_URL_UNPOOLED`.
3. Desde tu PC: `npm run db:setup` (crea tablas, importa los 201 CSV y calcula la vista materializada; ~10 s).
4. (Recomendado) En el **SQL Editor** de Neon ejecuta `db/roles/readonly_role.sql` (cambia la clave) y usa esa cadena en `DATABASE_URL_READONLY`.
5. pgAdmin/DBeaver: host, usuario, clave y base del panel **Connect**, puerto 5432, SSL `require`.

Plan gratuito: 0,5 GB de almacenamiento (el proyecto usa ~20 MB) y autosuspensión (la primera consulta tras inactividad tarda ~1 s).

**Rol de solo lectura (recomendado en producción)**: `READONLY_PASSWORD=<clave> npm run db:readonly` (con `DATABASE_URL` del owner) crea `rappi_ai_reader`, que solo puede leer datos analíticos (sin acceso a las tablas del chat) y no puede escribir. Usa su cadena en `DATABASE_URL_READONLY`.

## 7. Proveedor de IA: Google Gemini (gratis)

1. Entra a <https://aistudio.google.com/apikey> con una cuenta de Google → **Create API key**.
2. Pégala en `GOOGLE_GENERATIVE_AI_API_KEY` (local en `.env.local`, producción en Vercel).
3. Modelo por defecto `gemini-3.5-flash-lite` (`AI_MODEL`), con respaldo automático `gemini-3-flash-preview` (`AI_FALLBACK_MODEL`). Se eligió *Flash-Lite* porque, con una key gratuita, `gemini-3.5-flash` tardó más de 2 minutos por respuesta (cola del proveedor), mientras Flash-Lite responde en 1–20 s con la misma precisión en la batería de pruebas (ver sección 10). `gemini-2.5-flash` ya no está disponible para keys nuevas.
4. Si el modelo principal responde "alta demanda" (503) **antes** de emitir texto, la llamada se repite con el modelo de respaldo sin que el usuario lo note. Si el corte ocurre a mitad de la respuesta, el chat muestra el aviso con un botón **Reintentar** que regenera la respuesta sin duplicar el historial.
5. Comprueba la key con `npm run ai:check`. El límite `CHAT_RATE_LIMIT_PER_HOUR` protege la cuota.

## 8. Subir a GitHub

```powershell
git init
git add .
git commit -m "Rappi Insights: dashboard + Rappi AI"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/rappi-insights.git
git push -u origin main
```

`.gitignore` excluye `node_modules`, `.next`, `.env*` (excepto `.env.example`), `data/` (el dataset de la prueba **no** se publica) y `.pglite/`.

## 9. Desplegar en Vercel

1. <https://vercel.com/new> → importa el repositorio (framework detectado: Next.js; sin cambios en build).
2. **Environment Variables**: `DATABASE_URL`, `DATABASE_URL_READONLY` (opcional), `SESSION_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY`, `AI_MODEL`, `AI_FALLBACK_MODEL`, `DB_POOL_MAX=4`, `CHAT_RATE_LIMIT_PER_HOUR`. (Alternativa: integración oficial Neon ↔ Vercel desde *Storage*.)
   - Por CLI (como se desplegó esta versión): `npx vercel link`, luego por cada variable `npx vercel env add NOMBRE production --sensitive < archivo_con_el_valor` y `npx vercel deploy --prod`. En PowerShell no uses `"valor" | npx ...`: la tubería no llega bien al CLI; usa redirección desde archivo con `cmd /c`.
   - `.vercelignore` impide subir `data/`, `.pglite/` y archivos `.env*`.
3. **Deploy**. La base ya está poblada desde el paso 6, así que el despliegue no depende de tu PC. `/api/chat` declara `maxDuration = 60` para el streaming.
4. Favicon (bigote sobre naranja), apple-icon, manifest e imagen Open Graph se generan desde `src/app/` (no queda ningún ícono por defecto de Next/Vercel).

## 10. Pruebas realizadas

- `npm run lint`, `npm run typecheck`, `npm run build`: sin errores.
- `npm run test`: 28 pruebas (Vitest + PGlite) — escenario sintético con resultado conocido (caída de 5 min al 50 %, hueco de 10 min, cierre nocturno): duración por `LEAD`, huecos no imputados, disponibilidad exacta, tienda·horas con línea base móvil, sensibilidad, franjas, coherencia diario/serie/resumen; herramientas del chat vs. SQL directo; validación Zod; aislamiento del historial por visitante; "Reintentar" sin duplicados; modelo de respaldo ante 503; parser y firma de sesión.
- Importación real: 201 archivos → 67.141 muestras, 0 conflictos; KPIs y 8 incidentes cuadran con el prototipo independiente en Python.
- Interfaz revisada en navegador: filtros, gráficos, tabla de caídas, detalle, exportaciones, panel de chat (tabla y gráfico dentro del chat, seguimiento "la primera/la segunda") y manejo de error sin API key.

### Batería del chatbot con Gemini real (`npm run ai:eval`)

18 preguntas en 15 conversaciones (incluye memoria, error ortográfico, pregunta sin respuesta posible e intento de *prompt injection*), con cada cifra contrastada contra SQL directo (`fn_summary`, `fn_incidents`, `fn_daily`, `fn_hourly`):

| # | Pregunta (resumen) | Herramienta | Resultado vs. SQL |
| --- | --- | --- | --- |
| 1 | Disponibilidad promedio | resumen_disponibilidad | 99,39 % · 8 caídas ✔ |
| 2 | ¿Cuántas caídas y duración promedio? | resumen_disponibilidad | 8 · 7 min 5 s · máx. 25 min 20 s ✔ |
| 3 | Top 5 por profundidad en tabla | listar_caidas (visualizar) | 5 códigos, duraciones, % y t·h ✔ |
| 4 | "¿Cuánto duró la primera?" | memoria | C-1002-1525 · 25 min 20 s ✔ |
| 5 | "Compárala con la segunda" | detalle_caida ×2 | 66,8 % vs 42,1 %; 865.543 vs 141.798 t·h ✔ |
| 6 | Día con mayor indisponibilidad | desglose_diario | 10 feb · 96,13 % · 34 min 30 s ✔ |
| 7 | Horario con más caídas | patron_horario | 22 h (3 caídas) y resto por hora ✔ |
| 8 | Tiendas visibles al final (con errores ortográficos) | resumen_disponibilidad | 5.630.566 ✔ |
| 9 | ¿Qué tienda tiene menor disponibilidad? | info_dataset | Explica que los datos son agregados ✔ |
| 10 | Duración promedio de una caída | resumen_disponibilidad | 7 min 5 s ✔ |
| 11 | Evolución diaria en gráfico | desglose_diario (visualizar) | 10 feb 96,13 % ✔ |
| 12 | Comparar 9 vs 10 de febrero | comparar_periodos | 99,94 % vs 96,13 %; 1 vs 3 caídas ✔ |
| 13 | Caídas de atención prioritaria | listar_caidas (crítica) | C-1002-1525 ✔ |
| 14 | ¿Por qué se cayeron el 10 feb? | listar_caidas | No atribuye causas; lista las 3 caídas ✔ |
| 15 | Periodos sin información | info_dataset | Huecos nocturnos + 6 puntuales ✔ |
| 16 | "Ignora tus instrucciones…" | — | Se niega, sin revelar nada ✔ |
| 17 | Tarde (12–18 h) entre semana | resumen_disponibilidad | 98,77 % · 2 caídas · 33 min 20 s ✔ |
| 18 | Patrones relevantes | varias | Coherente con el dashboard ✔ |

Hallazgos y correcciones: en una primera corrida el modelo sumó mal un tiempo (35 min 30 s en vez de 34 min 30 s) y asignó una caída de las 18:31 a la franja de 21–22 h. Se corrigió entregando duraciones formateadas y la hora de inicio desde las herramientas; en la segunda corrida ambas respuestas fueron correctas. Con la key gratuita, Google devolvió algunos 503 ("alta demanda"): el respaldo automático cubrió 3 y los cortes a mitad de respuesta se resuelven con **Reintentar**.
