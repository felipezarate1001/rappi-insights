"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Activity, ChevronsLeft, ChevronsRight, LayoutDashboard, Sparkles, X } from "lucide-react";
import { ProductLockup } from "@/components/brand/Brand";

export const NAV = [
  { href: "/", label: "Visión general", icon: LayoutDashboard },
  { href: "/caidas", label: "Análisis de caídas", icon: Activity },
  { href: "/asistente", label: "Asistente IA", icon: Sparkles },
] as const;

export function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const qs = params.toString();

  return (
    <>
      <div
        className={clsx("fixed inset-0 z-40 bg-ink/30 transition-opacity lg:hidden", mobileOpen ? "opacity-100" : "pointer-events-none opacity-0")}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-line bg-surface transition-[width,transform] duration-200",
          collapsed ? "lg:w-[76px]" : "lg:w-[248px]",
          "w-[264px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
        aria-label="Navegación principal"
      >
        <div className={clsx("flex h-16 items-center border-b border-line", collapsed ? "lg:justify-center lg:px-0" : "", "justify-between px-5")}>
          <Link href={qs ? `/?${qs}` : "/"} className="rounded-lg" aria-label="Rappi Insights, inicio">
            <span className="hidden lg:inline"><ProductLockup collapsed={collapsed} /></span>
            <span className="lg:hidden"><ProductLockup /></span>
          </Link>
          <button className="rounded-md p-1.5 text-muted hover:bg-canvas lg:hidden" onClick={onCloseMobile} aria-label="Cerrar menú">
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={qs ? `${href}?${qs}` : href}
                onClick={onCloseMobile}
                title={collapsed ? label : undefined}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                  active ? "bg-brand-50 text-brand-700" : "text-ink-2 hover:bg-canvas",
                  collapsed && "lg:justify-center lg:px-0",
                )}
              >
                {active && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r bg-brand" />}
                <Icon className={clsx("size-[18px] shrink-0", active ? "text-brand" : "text-muted group-hover:text-ink-2")} strokeWidth={2} />
                <span className={clsx(collapsed && "lg:hidden")}>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className={clsx("border-t border-line p-3", collapsed && "lg:px-2")}>
          <p className={clsx("px-2 pb-2 text-[11px] leading-snug text-subtle", collapsed && "lg:hidden")}>
            Prueba técnica independiente · RappiMakers 2026. No es un producto oficial de Rappi.
          </p>
          <button
            onClick={onToggle}
            className="hidden h-9 w-full items-center justify-center gap-2 rounded-lg text-xs font-medium text-muted hover:bg-canvas lg:flex"
            aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
          >
            {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Contraer</>}
          </button>
        </div>
      </aside>
    </>
  );
}
