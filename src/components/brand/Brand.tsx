import clsx from "clsx";

// Isotipo de bigote dibujado para este proyecto (inspirado en la identidad de Rappi).
export const MOUSTACHE_PATH =
  "M32 21.5c-2.6-4.2-7.4-6.6-12.2-5.6-4.3.9-7.4 4.6-11.8 4.6-2.4 0-4.4-1-6-2.6-.4 4.8 2.4 9.4 7 11 5.4 1.9 11.3-.3 15.6-3.9 2.7-2.2 5-3.4 7.4-3.4s4.7 1.2 7.4 3.4c4.3 3.6 10.2 5.8 15.6 3.9 4.6-1.6 7.4-6.2 7-11-1.6 1.6-3.6 2.6-6 2.6-4.4 0-7.5-3.7-11.8-4.6-4.8-1-9.6 1.4-12.2 5.6Z";

export function Moustache({ className, color = "currentColor" }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 8 64 28" className={className} aria-hidden="true">
      <path d={MOUSTACHE_PATH} fill={color} />
    </svg>
  );
}

export function RappiMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <span
      className={clsx("inline-flex shrink-0 items-center justify-center rounded-[10px] bg-brand text-white", className)}
      style={{ width: size, height: size }}
    >
      <Moustache className="w-[72%]" />
    </span>
  );
}

export function RappiWordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("font-display text-[1.45rem] leading-none font-bold tracking-[-0.03em] text-brand", className)}>
      Rappi
    </span>
  );
}

export function ProductLockup({ collapsed = false }: { collapsed?: boolean }) {
  if (collapsed) return <RappiMark size={34} />;
  return (
    <span className="flex items-center gap-2.5">
      <RappiMark size={34} />
      <span className="flex flex-col">
        <RappiWordmark className="text-[1.2rem]" />
        <span className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">Insights</span>
      </span>
    </span>
  );
}
