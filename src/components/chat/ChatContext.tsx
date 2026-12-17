"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface ChatUi {
  panelOpen: boolean;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  /** Abre el panel y envía una pregunta (botones "Analizar con Rappi AI"). */
  ask: (prompt: string) => void;
  pendingPrompt: string | null;
  consumePrompt: () => string | null;
}

const Ctx = createContext<ChatUi | null>(null);

export function ChatUiProvider({ children }: { children: ReactNode }) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  const consumePrompt = useCallback(() => {
    const p = pendingPrompt;
    if (p) setPendingPrompt(null);
    return p;
  }, [pendingPrompt]);

  const value = useMemo<ChatUi>(
    () => ({
      panelOpen,
      openPanel: () => setPanelOpen(true),
      closePanel: () => setPanelOpen(false),
      togglePanel: () => setPanelOpen((v) => !v),
      ask: (prompt) => {
        setPendingPrompt(prompt);
        setPanelOpen(true);
      },
      pendingPrompt,
      consumePrompt,
    }),
    [panelOpen, pendingPrompt, consumePrompt],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChatUi(): ChatUi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useChatUi debe usarse dentro de ChatUiProvider");
  return v;
}
