"use client";

import clsx from "clsx";
import { MessageSquare, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import { ChatSession } from "./ChatSession";
import { fetchJson, useConversations } from "@/hooks/data";
import { Skeleton } from "@/components/ui/ui";
import type { ChatMessage } from "@/lib/chat/tools";

const ACTIVE_KEY = "rappi-insights:active-conversation";

function newId(): string {
  return crypto.randomUUID();
}

function relative(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Contenedor del asistente: conversación activa (persistida) + historial en la vista ampliada. */
export function ChatPanel({ variant }: { variant: "panel" | "page" }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const { data: list, mutate: refreshList } = useConversations();

  useEffect(() => {
    const stored = window.localStorage.getItem(ACTIVE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- inicialización desde localStorage (solo cliente)
    setActiveId(stored ?? newId());
    setIsNew(!stored);
  }, []);

  const select = useCallback((id: string, fresh = false) => {
    window.localStorage.setItem(ACTIVE_KEY, id);
    setIsNew(fresh);
    setActiveId(id);
  }, []);

  const startNew = () => {
    const id = newId();
    window.localStorage.removeItem(ACTIVE_KEY);
    setIsNew(true);
    setActiveId(id);
  };

  const { data: loaded, error } = useSWR<{ messages: ChatMessage[] }>(
    activeId && !isNew ? `/api/conversations/${activeId}` : null,
    fetchJson,
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );

  const onActivity = useCallback(() => {
    if (activeId) window.localStorage.setItem(ACTIVE_KEY, activeId);
    refreshList();
  }, [activeId, refreshList]);

  const remove = async (id: string) => {
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    await refreshList();
    if (id === activeId) startNew();
  };

  const notFound = Boolean(error);
  const ready = activeId && (isNew || notFound || loaded);
  const initial = isNew || notFound ? [] : (loaded?.messages ?? []);

  const session = ready ? (
    <ChatSession key={activeId} id={activeId} initialMessages={initial} variant={variant} onActivity={onActivity} />
  ) : (
    <div className="flex-1 space-y-3 p-4"><Skeleton className="h-16" /><Skeleton className="h-24" /></div>
  );

  if (variant === "panel") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-line px-4 py-2">
          <span className="truncate text-xs text-muted">
            {list?.conversations.find((c) => c.id === activeId)?.title ?? "Nueva conversación"}
          </span>
          <button onClick={startNew} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">
            <Plus className="size-3.5" /> Nueva
          </button>
        </div>
        {session}
      </div>
    );
  }

  return (
    <div className="card flex h-[calc(100dvh-12.5rem)] min-h-[520px] overflow-hidden">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line md:flex">
        <div className="p-3">
          <button onClick={startNew} className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-600">
            <Plus className="size-4" /> Nueva conversación
          </button>
        </div>
        <p className="px-4 pb-1 text-[11px] font-semibold tracking-wider text-subtle uppercase">Historial</p>
        <ul className="scrollbar-thin flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {!list && <li className="space-y-2 p-2"><Skeleton className="h-8" /><Skeleton className="h-8" /></li>}
          {list?.conversations.length === 0 && <li className="px-2 py-3 text-xs text-muted">Aún no tienes conversaciones guardadas.</li>}
          {list?.conversations.map((c) => (
            <li key={c.id} className="group relative">
              <button
                onClick={() => select(c.id)}
                className={clsx("flex w-full items-start gap-2 rounded-lg px-2.5 py-2 pr-8 text-left transition-colors", c.id === activeId ? "bg-brand-50" : "hover:bg-canvas")}
              >
                <MessageSquare className={clsx("mt-0.5 size-3.5 shrink-0", c.id === activeId ? "text-brand" : "text-subtle")} />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink-2">{c.title}</span>
                  <span className="block text-[11px] text-subtle">{relative(c.updatedAt)}</span>
                </span>
              </button>
              <button
                onClick={() => remove(c.id)}
                className="absolute top-2 right-1.5 rounded-md p-1 text-subtle opacity-0 transition-opacity group-hover:opacity-100 hover:bg-bad-50 hover:text-bad focus:opacity-100"
                aria-label={`Eliminar conversación ${c.title}`}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5 md:hidden">
          <span className="truncate text-xs text-muted">{list?.conversations.find((c) => c.id === activeId)?.title ?? "Nueva conversación"}</span>
          <button onClick={startNew} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50"><Plus className="size-3.5" /> Nueva</button>
        </div>
        {session}
      </div>
    </div>
  );
}
