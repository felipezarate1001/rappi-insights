import { describe, expect, it, vi } from "vitest";
import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { isOverloadError, withFallback } from "@/lib/chat/model";

const overload = Object.assign(new Error("This model is currently experiencing high demand."), { statusCode: 503 });

function streamOf(parts: LanguageModelV4StreamPart[]) {
  return new ReadableStream<LanguageModelV4StreamPart>({
    start(c) {
      parts.forEach((p) => c.enqueue(p));
      c.close();
    },
  });
}

function fakeModel(id: string, doStream: () => Promise<unknown>): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "test",
    modelId: id,
    supportedUrls: {},
    doGenerate: vi.fn(),
    doStream: vi.fn(doStream),
  } as unknown as LanguageModelV4;
}

async function collect(s: ReadableStream<LanguageModelV4StreamPart>) {
  const out: LanguageModelV4StreamPart[] = [];
  for await (const p of s as unknown as AsyncIterable<LanguageModelV4StreamPart>) out.push(p);
  return out;
}

const text = (id: string) =>
  ({ type: "text-delta", id: "t", delta: id }) as unknown as LanguageModelV4StreamPart;

describe("withFallback", () => {
  it("clasifica errores de sobrecarga", () => {
    expect(isOverloadError(overload)).toBe(true);
    expect(isOverloadError(Object.assign(new Error("invalid api key"), { statusCode: 401 }))).toBe(false);
  });

  it("usa el respaldo si el principal falla al iniciar", async () => {
    const primary = fakeModel("a", () => Promise.reject(overload));
    const backup = fakeModel("b", async () => ({ stream: streamOf([text("de b")]) }));
    const r = await withFallback(primary, backup).doStream({} as never);
    expect(await collect(r.stream)).toEqual([text("de b")]);
  });

  it("usa el respaldo si el stream emite el error antes del contenido", async () => {
    const primary = fakeModel("a", async () => ({
      stream: streamOf([{ type: "stream-start", warnings: [] } as never, { type: "error", error: overload }]),
    }));
    const backup = fakeModel("b", async () => ({ stream: streamOf([text("de b")]) }));
    const r = await withFallback(primary, backup).doStream({} as never);
    expect(await collect(r.stream)).toEqual([text("de b")]);
  });

  it("no cambia de modelo si el principal responde bien ni ante otros errores", async () => {
    const ok = fakeModel("a", async () => ({ stream: streamOf([text("1"), text("2")]) }));
    const backup = fakeModel("b", async () => ({ stream: streamOf([]) }));
    const r = await withFallback(ok, backup).doStream({} as never);
    expect(await collect(r.stream)).toEqual([text("1"), text("2")]);
    expect(backup.doStream).not.toHaveBeenCalled();

    const auth = fakeModel("a", () => Promise.reject(Object.assign(new Error("bad key"), { statusCode: 401 })));
    await expect(withFallback(auth, backup).doStream({} as never)).rejects.toThrow("bad key");
  });
});
