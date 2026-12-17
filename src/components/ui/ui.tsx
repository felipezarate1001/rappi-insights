"use client";

import clsx from "clsx";
import { AlertTriangle, Info, RefreshCw, SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { Moustache } from "@/components/brand/Brand";
import { useChatUi } from "@/components/chat/ChatContext";
import type { Severity } from "@/lib/analytics/types";

export function InfoTip({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex">
      <button type="button" className="rounded-full text-subtle transition-colors hover:text-ink-2" aria-label={text}>
        <Info className="size-3.5" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute top-6 left-1/2 z-20 w-64 -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-xs leading-relaxed font-normal text-white opacity-0 shadow-pop transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

export function AskAiButton({ prompt, label = "Analizar con Rappi AI", className }: { prompt: string; label?: string; className?: string }) {
  const { ask } = useChatUi();
  return (
    <button
      type="button"
      onClick={() => ask(prompt)}
      className={clsx(
        "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50",
        className,
      )}
    >
      <Moustache className="w-4 text-brand" />
      {label}
    </button>
  );
}

export function Card({
  title,
  subtitle,
  info,
  aiPrompt,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  subtitle?: ReactNode;
  info?: string;
  aiPrompt?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={clsx("card flex min-w-0 flex-col", className)}>
      <header className="flex items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-display text-[15px] font-semibold text-ink">
            {title}
            {info && <InfoTip text={info} />}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {aiPrompt && <AskAiButton prompt={aiPrompt} label="Analizar" />}
        </div>
      </header>
      <div className={clsx("min-w-0 flex-1 px-3 pt-2 pb-3", bodyClassName)}>{children}</div>
    </section>
  );
}

const SEVERITY: Record<Severity, { label: string; cls: string }> = {
  critica: { label: "Crítica", cls: "bg-bad-50 text-bad ring-bad/20" },
  alta: { label: "Alta", cls: "bg-warn-50 text-[#a86b00] ring-warn/25" },
  moderada: { label: "Moderada", cls: "bg-canvas text-ink-2 ring-line-2" },
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const s = SEVERITY[severity];
  return <span className={clsx("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", s.cls)}>{s.label}</span>;
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-canvas text-subtle"><SearchX className="size-5" /></span>
      <p className="text-sm font-medium text-ink-2">{title}</p>
      {detail && <p className="max-w-sm text-xs text-muted">{detail}</p>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-bad-50 text-bad"><AlertTriangle className="size-5" /></span>
      <div>
        <p className="font-display font-semibold">No pudimos cargar los datos</p>
        <p className="mt-1 text-sm text-muted">{message}</p>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium hover:bg-canvas">
          <RefreshCw className="size-4" /> Reintentar
        </button>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton", className)} />;
}
