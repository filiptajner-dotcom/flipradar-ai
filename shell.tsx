"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bell, BookmarkCheck, Boxes, Columns3, CreditCard, Eye, Flame, LayoutDashboard, LineChart, Microscope, PenLine, PieChart, Plug, Radar, Scale, ScanLine, Settings, ShieldCheck, Sparkles, Truck, Users, Circle, FlaskConical, Lock, Menu, X } from "lucide-react";

const ICONS: Record<string, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = { Bell, BookmarkCheck, Boxes, Columns3, CreditCard, Eye, Flame, LayoutDashboard, LineChart, Microscope, PenLine, PieChart, Plug, Radar, Scale, ScanLine, Settings, ShieldCheck, Sparkles, Truck, Users };
import { NAV } from "./nav";
import { cn } from "@/lib/utils";
import { hasFeature, type PlanId } from "@/lib/core/plans";

function Icon({ name, className }: { name: string; className?: string }) {
  const C = ICONS[name] ?? Circle;
  return <C className={className} aria-hidden />;
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span className="relative grid h-7 w-7 place-items-center rounded-lg bg-accent/15 ring-1 ring-accent/40">
        <span className="absolute h-3.5 w-3.5 rounded-full border-2 border-accent" />
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
      </span>
      FlipRadar<span className="text-accent">AI</span>
    </span>
  );
}

export function AppShell({ children, session, unread, demo }: { children: React.ReactNode; session: { displayName: string; plan: PlanId; orgName: string; isPlatformAdmin: boolean }; unread: number; demo: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-5 px-3 py-4">
      {NAV.map((g) => (
        <div key={g.group}>
          <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted/70">{g.group}</p>
          <ul className="space-y-0.5">
            {g.items
              .filter((i) => i.href !== "/admin" || session.isPlatformAdmin)
              .map((i) => {
                const active = path === i.href || path.startsWith(`${i.href}/`);
                const locked = i.feature && !hasFeature(session.plan, i.feature);
                return (
                  <li key={i.href}>
                    <Link href={i.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn("group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors", active ? "bg-accent/10 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg")}>
                      <Icon name={i.icon} className={cn("h-4 w-4", active ? "text-accent" : "")} />
                      <span className="flex-1">{i.label}</span>
                      {i.href === "/notifications" && unread > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-ink">{unread}</span>}
                      {locked && <Lock className="h-3 w-3 text-muted/60" aria-label="Upgrade required" />}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r border-border bg-surface/60 lg:block">
        <div className="flex h-14 items-center px-5">
          <Link href="/dashboard">
            <Logo />
          </Link>
        </div>
        {nav}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 overflow-y-auto border-r border-border bg-surface">
            <div className="flex h-14 items-center justify-between px-4">
              <Logo />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="text-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            {nav}
          </div>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-bg/80 px-4 backdrop-blur lg:px-8">
          <button className="text-muted lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <span className="lg:hidden">
            <Logo className="text-sm" />
          </span>
          {demo && (
            <span className="hidden items-center gap-1.5 rounded-md border border-warn/30 bg-warn/10 px-2 py-1 text-[11px] font-medium text-warn sm:inline-flex" title="No database configured. Data is in-memory sample data and resets on restart.">
              <FlaskConical className="h-3.5 w-3.5" /> Demo mode
            </span>
          )}
          <div className="ml-auto flex items-center gap-3">
            <Link href="/notifications" className="relative text-muted hover:text-fg" aria-label={`Notifications (${unread} unread)`}>
              <Bell className="h-5 w-5" />
              {unread > 0 && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-bg" />}
            </Link>
            <Link href="/billing" className="rounded-md border border-border px-2 py-1 text-[11px] uppercase tracking-wide text-muted hover:text-fg">
              {session.plan}
            </Link>
            <Link href="/settings" className="flex items-center gap-2 text-sm">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-xs font-semibold ring-1 ring-border">{session.displayName.slice(0, 2).toUpperCase()}</span>
              <span className="hidden text-xs text-muted md:block">{session.orgName}</span>
            </Link>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1400px] px-4 py-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
