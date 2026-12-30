"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { useCrumb } from "./Crumb";
import {
  Activity,
  Rocket,
  Filter,
  Repeat,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronRight,
  ChartPie,
  Database,
  Target,
  Gauge,
  Map as MapIcon,
  Menu,
  ShieldCheck,
  Handshake,
  TrendingUp,
  ChartNoAxesCombined,
  Users,
  X,
} from "lucide-react";

type Icon = ComponentType<{ className?: string; strokeWidth?: number }>;
type Item = { href: string; label: string; short: string; icon: Icon; step?: number; /** Tile colours, for pages above the folders. */ tile?: string };
type Group = { folder: string; icon: Icon; /** Tile colours. */ tile: string; items: Item[] };

const WBR: Item = { href: "/", label: "Weekly business review", short: "Weekly review", icon: Gauge, step: 1, tile: "bg-[#e6e0fb] text-[#5b36c4]" };
const DEALS: Item = { href: "/deals", label: "Deals", short: "Deals", icon: Handshake, tile: "bg-[#d3f1f2] text-[#0b6b73]" };
const GLOSSARY: Item = { href: "/glossary", label: "Glossary", short: "Glossary", icon: BookOpen };
/** Pages that sit above the folders. */
const TOP: Item[] = [WBR, DEALS];
const GROUPS: Group[] = [
  {
    folder: "Forecasting",
    icon: ChartNoAxesCombined,
    tile: "bg-[#fde2ec] text-[#b4235a]",
    items: [{ href: "/pipeline", label: "Pipeline & forecast", short: "Pipeline", icon: TrendingUp, step: 2 }],
  },
  {
    folder: "Analysis",
    icon: ChartPie,
    tile: "bg-[#dcebfd] text-[#1d5fb8]",
    items: [
      { href: "/analysis/funnel", label: "Funnel & velocity", short: "Funnel", icon: Filter },
      { href: "/analysis/reps", label: "Rep performance", short: "Reps", icon: Activity },
      { href: "/analysis/retention", label: "Revenue & retention", short: "Retention", icon: Repeat },
      { href: "/analysis/onboarding", label: "Onboarding & activation", short: "Onboarding", icon: Rocket },
    ],
  },
  {
    folder: "Planning",
    icon: Target,
    tile: "bg-[#fdebd0] text-[#9a5200]",
    items: [
      { href: "/planner", label: "Capacity & quota plan", short: "Planner", icon: Users, step: 3 },
      { href: "/comp", label: "Comp plan modeler", short: "Comp", icon: Calculator },
      { href: "/territory", label: "Accounts & territory", short: "Territory", icon: MapIcon },
    ],
  },
  {
    folder: "Data",
    icon: Database,
    tile: "bg-[#d9f2e3] text-[#17703f]",
    items: [{ href: "/data-quality", label: "Data quality & AI", short: "Data quality", icon: ShieldCheck }],
  },
];

export const NAV: Item[] = [...TOP, ...GROUPS.flatMap((g) => g.items), GLOSSARY];
/** An AE's 1:1 view sits under this page. */
const REPS = "/analysis/reps";
const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

/** Where the current page sits: its folder, if it has one, and the page, for the breadcrumb. */
export function locate(path: string): { group?: Group; item: Item } {
  for (const g of GROUPS) for (const it of g.items) if (isActive(path, it.href)) return { group: g, item: it };
  return { item: [DEALS, GLOSSARY].find((it) => isActive(path, it.href)) ?? WBR };
}

/** A pastel rounded square with an icon: one colour per folder. */
function Tile({ icon: I, tile, size = 26 }: { icon: Icon; tile: string; size?: number }) {
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-md ${tile}`} style={{ width: size, height: size }}>
      <I className="h-[62%] w-[62%]" strokeWidth={2} />
    </span>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 px-2">
      <span aria-hidden className="relative inline-block h-5 w-5">
        <span className="absolute left-0 top-1 h-3 w-3 rotate-45 rounded-[2px] bg-ink" />
        <span className="absolute left-2 top-1 h-3 w-3 rotate-45 rounded-[2px] border-2 border-ink bg-white" />
      </span>
      <span className="text-[16px] font-semibold tracking-tight">RevOps Cockpit</span>
    </Link>
  );
}

function NavLink({ item, path, indent = false, onNavigate }: { item: Item; path: string; indent?: boolean; onNavigate?: () => void }) {
  const crumb = useCrumb();
  const on = crumb ? item.href === REPS : isActive(path, item.href);
  const I = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={on ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-md py-1.5 pr-2 ${indent ? "pl-9" : "pl-2"} ${item.tile ? "text-[15px] font-semibold tracking-tight text-ink" : `text-[14px] ${on ? "font-medium text-ink" : "text-[#3d4451]"}`} ${
        on ? "bg-[#e8eaee]" : "hover:bg-black/[.04]"
      }`}
    >
      {item.tile ? <Tile icon={I} tile={item.tile} /> : <I className={`h-[17px] w-[17px] shrink-0 ${on ? "text-ink" : "text-[#6b7280]"}`} strokeWidth={1.75} />}
      <span className="truncate">{item.label}</span>
      {item.step && (
        <span className="ml-auto rounded bg-black/[.06] px-1.5 text-xs font-normal leading-4 text-ink-2" title="Two-minute tour step">
          {item.step}
        </span>
      )}
    </Link>
  );
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  return (
    <div className="flex h-full flex-col px-3 py-4">
      <Logo />
      <div className="mt-5 space-y-0.5">
        {TOP.map((it) => (
          <NavLink key={it.href} item={it} path={path} onNavigate={onNavigate} />
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {GROUPS.map((g) => {
          const open = !closed[g.folder];
          return (
            <div key={g.folder}>
              <button
                type="button"
                onClick={() => setClosed((c) => ({ ...c, [g.folder]: open }))}
                aria-expanded={open}
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-[15px] font-semibold tracking-tight text-ink hover:bg-black/[.04]"
              >
                <Tile icon={g.icon} tile={g.tile} />
                {g.folder}
                {open ? <ChevronDown className="ml-auto h-3.5 w-3.5 text-[#636a76]" /> : <ChevronRight className="ml-auto h-3.5 w-3.5 text-[#636a76]" />}
              </button>
              {open && (
                <div className="mt-0.5 space-y-0.5">
                  {g.items.map((it) => (
                    <NavLink key={it.href} item={it} path={path} indent onNavigate={onNavigate} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-auto pt-6">
        <NavLink item={GLOSSARY} path={path} onNavigate={onNavigate} />
      </div>
      <p className="px-2 pt-2 text-xs leading-relaxed text-[#636a76]">
        Numbers 1–3 mark the two-minute tour (verdict → why → next year). Fieldline is a fictional company; all data is synthetic.
      </p>
    </div>
  );
}

/** Desktop: fixed light-grey sidebar. Phone/tablet: a drawer opened from the top bar. */
export function Nav() {
  return (
    <nav aria-label="Modules" className="sticky top-0 hidden h-screen w-[284px] shrink-0 overflow-y-auto border-r border-black/[.06] bg-[#f6f7f9] lg:block">
      <SidebarBody />
    </nav>
  );
}

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close the drawer after navigation
    setOpen(false);
  }, [path]);
  const opener = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  // Keep keyboard focus in the drawer while it is open; Escape closes it and returns to the menu button.
  useEffect(() => {
    if (!open) return;
    const back = opener.current;
    const items = () => [...(drawer.current?.querySelectorAll<HTMLElement>("a[href], button") ?? [])];
    items()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setOpen(false);
      if (e.key !== "Tab") return;
      const xs = items();
      const edge = e.shiftKey ? xs[0] : xs[xs.length - 1];
      if (document.activeElement === edge || !drawer.current?.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? xs[xs.length - 1] : xs[0])?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      back?.focus();
    };
  }, [open]);
  return (
    <>
      <button ref={opener} type="button" onClick={() => setOpen(true)} aria-label="Open navigation" className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-black/5 lg:hidden">
        <Menu className="h-5 w-5" />
      </button>
      {open &&
        createPortal(
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" tabIndex={-1} aria-hidden className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <nav ref={drawer} aria-label="Modules" className="absolute inset-y-0 left-0 w-[280px] overflow-y-auto bg-[#f6f7f9] shadow-xl">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="absolute right-2 top-2.5 inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-2 hover:bg-black/5">
              <X className="h-5 w-5" />
            </button>
            <SidebarBody onNavigate={() => setOpen(false)} />
          </nav>
        </div>,
          document.body,
        )}
    </>
  );
}

/** Top bar breadcrumb: tile · folder › page. Pages above the folders show no folder. */
export function Breadcrumb() {
  const path = usePathname();
  const crumb = useCrumb();
  const { group, item } = locate(crumb ? REPS : path);
  const deal = crumb ?? /^\/deals\/([^/]+)$/.exec(path)?.[1];
  return (
    <div className="flex min-w-0 items-center gap-2 text-[16px]">
      <Tile icon={group?.icon ?? item.icon} tile={group?.tile ?? item.tile ?? "bg-[#e6e9ee] text-[#3d4451]"} />
      {group && (
        <>
          <Link href={group.items[0].href} className="hidden truncate text-[#636a76] hover:text-ink hover:underline sm:inline">{group.folder}</Link>
          <ChevronRight className="hidden h-4 w-4 shrink-0 text-[#b0b5bd] sm:inline" />
        </>
      )}
      {deal ? (
        <>
          <Link href={item.href} className="hidden truncate text-[#636a76] hover:text-ink hover:underline sm:inline">{item.label}</Link>
          <ChevronRight className="hidden h-4 w-4 shrink-0 text-[#b0b5bd] sm:inline" />
          <span className="whitespace-nowrap font-medium text-ink">{deal}</span>
        </>
      ) : (
        <span className="truncate font-medium text-ink"><span className="sm:hidden">{item.short}</span><span className="hidden sm:inline">{item.label}</span></span>
      )}
    </div>
  );
}

