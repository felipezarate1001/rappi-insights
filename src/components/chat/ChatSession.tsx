"use client";

import clsx from "clsx";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { AlertCircle, ArrowUp, Check, Copy, RotateCcw, Square } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Moustache } from "@/components/brand/Brand";
import { useChatUi } from "./ChatContext";
import { ToolResult } from "./ToolResult";
import { IncidentDrawer } from "@/components/incidents/IncidentDrawer";
import { useFilters } from "@/hooks/useFilters";
import { useOverview } from "@/hooks/data";
import type { ChatMessage } from "@/lib/chat/tools";
import type { Filters } from "@/lib/analytics/filters";

// Solo se envía el último mensaje + filtros del dashboard; el historial lo carga el servidor.
const TRANSPORT = new DefaultChatTransport<ChatMessage>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ id, messages, body }) => ({
    body: { id, message: messages[messages.length - 1], filters: (body as { filters?: Filters } | undefined)?.filters },
  }),
});

const BASE_SUGGESTIONS = [
  "¿Cuál es la disponibilidad promedio en el periodo seleccionado?",
  "Muéstrame una tabla con las cinco caídas más críticas",
  "¿En qué horario se presentan más caídas?",
  "¿Cuál fue el día con mayor indisponibilidad?",
  "Muéstrame la evolución diaria en un gráfico",
  "¿Qué patrones relevantes encuentras en los datos?",
];

function errorText(err: Error | undefined): string | null {
  if (!err) return null;
  try {
    return (JSON.parse(err.message) as { error?: string }).error ?? err.message;
  } catch {
    return err.message || "Ocurrió un error inesperado.";
  }
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-subtle transition-colors hover:bg-canvas hover:text-ink-2"
      aria-label="Copiar respuesta"
    >
      {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
      {copied ? "Copiado" : "Copiar"}
    </button>
  );
}

function Avatar() {
  return <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand text-white"><Moustache className="w-5" /></span>;
}

function Welcome({ onPick, compact }: { onPick: (q: string) => void; compact: boolean }) {
  const { data } = useOverview();
  const dynamic = (data?.insights ?? []).slice(0, 2).map((i) => i.prompt);
  const suggestions = [...dynamic, ...BASE_SUGGESTIONS].slice(0, compact ? 5 : 6);
  return (
    <div className="flex flex-1 flex-col justify-center px-1 py-6">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_6px_16px_-6px_rgb(255_68_31/0.6)]"><Moustache className="w-7" /></span>
        <div>
          <p className="font-display text-lg font-semibold text-ink">Hola, soy Rappi AI</p>
          <p className="text-sm text-muted">Pregúntame sobre la disponibilidad de tiendas. Consulto la base de datos en cada respuesta.</p>
        </div>
      </div>
      <div className={clsx("grid gap-2", !compact && "sm:grid-cols-2")}>
        {suggestions.map((s) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left text-sm text-ink-2 transition-colors hover:border-brand-100 hover:bg-brand-50/50"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ChatSession({
  id,
  initialMessages,
  variant,
  onActivity,
}: {
  id: string;
  initialMessages: ChatMessage[];
  variant: "panel" | "page";
  onActivity: () => void;
}) {
  const { filters } = useFilters();

  const { messages, sendMessage, regenerate, status, stop, error, clearError } = useChat<ChatMessage>({
    id,
    messages: initialMessages,
    transport: TRANSPORT,
    onFinish: () => onActivity(),
  });

  const [input, setInput] = useState("");
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const { pendingPrompt, consumePrompt } = useChatUi();

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    clearError();
    sendMessage({ text: t }, { body: { filters } });
    setInput("");
  };

  // Preguntas enviadas desde los botones "Analizar con Rappi AI" del dashboard.
  useEffect(() => {
    if (!pendingPrompt || busy) return;
    const p = consumePrompt();
    if (p) sendMessage({ text: p }, { body: { filters } });
  }, [pendingPrompt, busy, consumePrompt, sendMessage, filters]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(input);
    }
  };

  const err = errorText(error);
  const last = messages[messages.length - 1];
  const waiting = status === "submitted" || (status === "streaming" && last?.role === "assistant" && !last.parts.some((p) => p.type === "text" && p.text));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className={clsx("scrollbar-thin min-h-0 flex-1 overflow-y-auto", variant === "page" ? "px-4 sm:px-8" : "px-4")} aria-live="polite">
        <div className={clsx("mx-auto flex min-h-full flex-col py-4", variant === "page" && "max-w-3xl")}>
          {messages.length === 0 ? (
            <Welcome onPick={send} compact={variant === "panel"} />
          ) : (
            <div className="space-y-5">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="animate-fade-up flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-sm whitespace-pre-wrap text-white">
                      {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="animate-fade-up flex gap-2.5">
                    <Avatar />
                    <div className="min-w-0 flex-1">
                      {m.parts.map((p, i) =>
                        p.type === "text" ? (
                          <div key={i} className="prose-chat">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{p.text}</ReactMarkdown>
                          </div>
                        ) : p.type.startsWith("tool-") ? (
                          <ToolResult key={i} part={p} onOpenIncident={setIncidentId} />
                        ) : null,
                      )}
                      {!(busy && m.id === last?.id) && m.parts.some((p) => p.type === "text") && (
                        <div className="mt-1"><CopyButton text={m.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n").trim()} /></div>
                      )}
                    </div>
                  </div>
                ),
              )}
              {waiting && (
                <div className="flex items-center gap-2.5">
                  <Avatar />
                  <span className="flex items-center gap-1 rounded-full bg-canvas px-3 py-2" aria-label="Rappi AI está pensando">
                    {[0, 1, 2].map((d) => <span key={d} className="typing-dot size-1.5 rounded-full bg-brand" style={{ animationDelay: `${d * 0.15}s` }} />)}
                  </span>
                </div>
              )}
              {err && (
                <div className="flex items-start gap-2 rounded-xl border border-bad/20 bg-bad-50 px-3 py-2.5 text-sm text-bad">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span className="flex-1">{err}</span>
                  {!busy && messages.some((m) => m.role === "user") && (
                    <button
                      type="button"
                      onClick={() => { clearError(); regenerate({ body: { filters } }); }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-bad/30 bg-surface px-2 py-1 text-xs font-medium text-bad hover:bg-bad/5"
                    >
                      <RotateCcw className="size-3.5" />
                      Reintentar
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className={clsx("border-t border-line bg-surface pt-3 pb-3", variant === "page" ? "px-4 sm:px-8" : "px-3")}>
        <form
          onSubmit={(e) => { e.preventDefault(); send(input); }}
          className={clsx("mx-auto flex items-end gap-2 rounded-2xl border border-line-2 bg-surface p-1.5 pl-3.5 transition-colors focus-within:border-brand", variant === "page" && "max-w-3xl")}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            maxLength={2000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Pregunta sobre la disponibilidad de tiendas…"
            className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-subtle"
            aria-label="Escribe tu pregunta"
          />
          {busy ? (
            <button type="button" onClick={() => stop()} className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-ink text-white hover:bg-ink-2" aria-label="Detener respuesta">
              <Square className="size-3.5 fill-current" />
            </button>
          ) : (
            <button type="submit" disabled={!input.trim()} className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white transition-colors hover:bg-brand-600 disabled:bg-line-2" aria-label="Enviar pregunta">
              <ArrowUp className="size-4" strokeWidth={2.5} />
            </button>
          )}
        </form>
        <p className={clsx("mx-auto mt-1.5 text-center text-[11px] text-subtle", variant === "page" && "max-w-3xl")}>
          Enter para enviar · Shift + Enter para nueva línea · Usa los filtros activos del dashboard
        </p>
      </div>
      <IncidentDrawer id={incidentId} onClose={() => setIncidentId(null)} />
    </div>
  );
}
