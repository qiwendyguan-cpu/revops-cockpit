"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/", label: "Weekly business review", short: "WBR", step: 1, tag: "Forecasting" },
  { href: "/pipeline", label: "Pipeline & forecast", short: "Pipeline", step: 2, tag: "Forecasting" },
  { href: "/deals", label: "Deal inspection", short: "Deals", tag: "Deal review" },
  { href: "/planner", label: "Capacity & quota plan", short: "Planner", step: 3, tag: "Planning" },
  { href: "/comp", label: "Comp plan modeler", short: "Comp", tag: "Planning" },
  { href: "/territory", label: "Accounts & territory", short: "Territory", tag: "Planning" },
  { href: "/data-quality", label: "Data quality & AI", short: "Data quality", tag: "Data quality" },
  { href: "/glossary", label: "Glossary", short: "Glossary", tag: "Reference" },
];

/** In the floating bar's center; Deals and Glossary sit on the right as buttons, like a site's sign-in and CTA. */
const CENTER = NAV.filter((n) => n.href !== "/deals" && n.href !== "/glossary");

export const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function Mark() {
  return (
    <span aria-hidden className="relative inline-block h-6 w-6">
      <span className="absolute inset-0 rotate-45 rounded-[5px] bg-gradient-to-br from-series-1 via-series-5 to-series-2" />
      <span className="absolute inset-[7px] rotate-45 rounded-[2px] bg-white/90" />
    </span>
  );
}

export function Nav() {
  const path = usePathname();
  const active = (href: string) => isActive(path, href);
  return (
    <div className="sticky top-3 z-30 px-3 sm:px-6">
      <nav
        aria-label="Modules"
        className="mx-auto flex max-w-[1280px] items-center gap-4 rounded-2xl border border-black/[.04] bg-white px-4 py-2.5 shadow-[0_4px_24px_rgba(9,28,30,0.08)] lg:px-5"
      >
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <Mark />
          <span className="font-display text-[15px] font-semibold tracking-tight">RevOps Cockpit</span>
        </Link>

        <ul className="hidden flex-1 items-center gap-1 lg:flex">
          {CENTER.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                title={n.label}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] font-medium transition-colors ${
                  active(n.href) ? "bg-black/[.06] text-ink" : "text-ink-2 hover:text-ink"
                }`}
              >
                {n.short}
                {n.step && (
                  <span className="rounded-full bg-black/5 px-1.5 text-[10px] leading-4 text-ink-2" title="Two-minute tour step">
                    {n.step}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>

        <div className="ml-auto hidden items-center gap-2 lg:flex">
          <Link
            href="/glossary"
            aria-current={active("/glossary") ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-[15px] font-medium ${active("/glossary") ? "text-ink" : "text-ink-2 hover:text-ink"}`}
          >
            Glossary
          </Link>
          <Link
            href="/deals"
            aria-current={active("/deals") ? "page" : undefined}
            className="rounded-full bg-ink px-4 py-2 text-[15px] font-medium text-white hover:bg-black"
          >
            Inspect deals
          </Link>
        </div>

        {/* Phone and tablet: the same items in one scrollable row. */}
        <ul className="-my-1 flex min-w-0 flex-1 gap-1 overflow-x-auto lg:hidden [mask-image:linear-gradient(to_right,black_85%,transparent)]">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                className={`block whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ${active(n.href) ? "bg-ink text-white" : "text-ink-2"}`}
              >
                {n.short}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** Pill tags above a page title, from the route (dark "RevOps Cockpit" + outlined section tag). */
export function PageTags() {
  const path = usePathname();
  const item = NAV.find((n) => isActive(path, n.href));
  return (
    <div className="mb-5 flex flex-wrap gap-2">
      <span className="rounded-full bg-ink px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white">RevOps Cockpit</span>
      {item && (
        <span className="rounded-full border border-ink px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink">{item.tag}</span>
      )}
    </div>
  );
}
