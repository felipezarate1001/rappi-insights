"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Database, Maximize2, Menu, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Sidebar, NAV } from "./Sidebar";
import { FilterBar } from "./FilterBar";
import { ChatUiProvider, useChatUi } from "@/components/chat/ChatContext";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { Moustache } from "@/components/brand/Brand";
import { useMeta } from "@/hooks/data";
import { formatInt, formatRange } from "@/lib/format";

function DataBadge() {
  const { data, error } = useMeta();
  if (error) return <span className="text-xs font-medium text-bad">Sin conexión a la base de datos</span>;
  if (!data) return <span className="skeleton h-5 w-44" />;
  return (
    <span
      className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-muted xl:flex"
      title={`${formatInt(data.samples)} muestras de ${data.files} archivos · métrica ${data.metricKey}`}
    >
      <Database className="size-3.5" />
      Histórico · {formatRange(data.firstDate, data.lastDate)} · cada {data.stepSeconds} s
    </span>
  );
}

function AiButton() {
  const { togglePanel, panelOpen } = useChatUi();
  return (
    <button
      onClick={togglePanel}
      aria-pressed={panelOpen}
      className="flex h-9 items-center gap-2 rounded-lg bg-brand pr-3.5 pl-2.5 text-sm font-semibold text-white shadow-[0_1px_0_rgb(0_0_0/0.08)] transition-colors hover:bg-brand-600"
    >
      <Moustache className="w-5" />
      Rappi AI
    </button>
  );
}

function ChatDrawer() {
  const { panelOpen, closePanel } = useChatUi();
  const params = useSearchParams();
  return (
    <aside
      className={clsx(
        "fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-surface shadow-pop transition-transform duration-250 sm:w-[440px]",
        panelOpen ? "translate-x-0" : "pointer-events-none translate-x-full",
      )}
      aria-label="Asistente Rappi AI"
      aria-hidden={!panelOpen}
    >
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <span className="flex items-center gap-2 font-display text-[15px] font-semibold">
          <span className="flex size-7 items-center justify-center rounded-lg bg-brand text-white"><Moustache className="w-5" /></span>
          Rappi AI
        </span>
        <span className="flex items-center gap-1">
          <Link
            href={`/asistente${params.toString() ? `?${params}` : ""}`}
            onClick={closePanel}
            className="rounded-md p-2 text-muted hover:bg-canvas hover:text-ink"
            title="Abrir vista ampliada"
            aria-label="Abrir vista ampliada"
          >
            <Maximize2 className="size-4" />
          </Link>
          <button onClick={closePanel} className="rounded-md p-2 text-muted hover:bg-canvas hover:text-ink" aria-label="Cerrar asistente">
            <X className="size-4" />
          </button>
        </span>
      </div>
      {panelOpen && <ChatPanel variant="panel" />}
    </aside>
  );
}

function ShellInner({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const current = NAV.find((n) => (n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)));
  const isAssistant = pathname.startsWith("/asistente");

  return (
    <div className="min-h-screen">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className={clsx("transition-[padding] duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-[248px]")}>
        <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur supports-[backdrop-filter]:bg-canvas/80">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button className="-ml-1 rounded-md p-2 text-ink-2 hover:bg-surface lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Abrir menú">
              <Menu className="size-5" />
            </button>
            <h1 className="font-display text-xl font-semibold tracking-tight text-ink sm:text-[1.4rem]">{current?.label ?? "Rappi Insights"}</h1>
            <div className="ml-auto flex items-center gap-3">
              <DataBadge />
              {!isAssistant && <AiButton />}
            </div>
          </div>
          <div className="mx-auto max-w-[1440px] px-4 pb-3 sm:px-6 lg:px-8">
            <FilterBar />
          </div>
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
      {!isAssistant && <ChatDrawer />}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ChatUiProvider>
      <ShellInner>{children}</ShellInner>
    </ChatUiProvider>
  );
}
