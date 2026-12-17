import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider";

// Modelo con respaldo: si el proveedor responde "sobrecargado" (503/429/UNAVAILABLE) antes de
// emitir contenido, la misma llamada se repite con un modelo alternativo. No hay riesgo de
// duplicar texto porque el cambio solo ocurre antes del primer fragmento útil.

export function isOverloadError(err: unknown): boolean {
  const e = err as { statusCode?: number; message?: string; data?: { status?: string } } | null;
  if (!e) return false;
  if (e.statusCode === 503 || e.statusCode === 429 || e.statusCode === 500) return true;
  return /high demand|overloaded|unavailable|resource.?exhausted/i.test(`${e.message ?? ""} ${e.data?.status ?? ""}`);
}

const NON_CONTENT = new Set(["stream-start", "response-metadata"]);

export function withFallback(primary: LanguageModelV4, fallback: LanguageModelV4 | null): LanguageModelV4 {
  if (!fallback || fallback.modelId === primary.modelId) return primary;

  return {
    specificationVersion: primary.specificationVersion,
    provider: primary.provider,
    modelId: primary.modelId,
    supportedUrls: primary.supportedUrls,

    async doGenerate(options) {
      try {
        return await primary.doGenerate(options);
      } catch (err) {
        if (!isOverloadError(err)) throw err;
        console.warn(`[chat] ${primary.modelId} sobrecargado; usando ${fallback.modelId}`);
        return fallback.doGenerate(options);
      }
    },

    async doStream(options) {
      let result;
      try {
        result = await primary.doStream(options);
      } catch (err) {
        if (!isOverloadError(err)) throw err;
        console.warn(`[chat] ${primary.modelId} sobrecargado; usando ${fallback.modelId}`);
        return fallback.doStream(options);
      }

      // Inspecciona el inicio del stream: un error antes de cualquier contenido también activa el respaldo.
      const reader = result.stream.getReader();
      const buffered: LanguageModelV4StreamPart[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.type === "error" && isOverloadError(value.error)) {
          reader.cancel().catch(() => {});
          console.warn(`[chat] ${primary.modelId} sobrecargado (stream); usando ${fallback.modelId}`);
          return fallback.doStream(options);
        }
        buffered.push(value);
        if (!NON_CONTENT.has(value.type)) break;
      }

      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          for (const part of buffered) controller.enqueue(part);
        },
        async pull(controller) {
          const { done, value } = await reader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        },
        cancel(reason) {
          return reader.cancel(reason);
        },
      });
      return { ...result, stream };
    },
  };
}
