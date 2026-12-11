"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/", label: "Weekly business review", short: "WBR", step: 1 },
  { href: "/pipeline", label: "Pipeline & forecast", short: "Pipeline", step: 2 },
  { href: "/deals", label: "Deal inspection", short: "Deals" },
  { href: "/planner", label: "Capacity & quota plan", short: "Planner", step: 3 },
  { href: "/comp", label: "Comp plan modeler", short: "Comp" },
  { href: "/territory", label: "Accounts & territory", short: "Territory" },
  { href: "/data-quality", label: "Data quality", short: "Data quality" },
  { href: "/glossary", label: "Glossary", short: "Glossary" },
];

export function Nav() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <nav aria-label="Modules" className="hidden w-56 shrink-0 border-r border-black/10 bg-white lg:block">
        <div className="sticky top-0 px-4 py-5">
          <Link href="/" className="block text-sm font-semibold tracking-tight">
            RevOps Cockpit
          </Link>
          <p className="mt-0.5 text-[11px] text-ink-2">Fieldline · fictional company</p>
          <ul className="mt-6 space-y-0.5">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active(n.href) ? "page" : undefined}
                  className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm ${
                    active(n.href) ? "bg-black/[.06] font-medium text-ink" : "text-ink-2 hover:bg-black/[.03] hover:text-ink"
                  }`}
                >
                  {n.label}
                  {n.step && (
                    <span className="rounded bg-black/5 px-1 text-[10px] text-ink-2" title="Two-minute tour step">
                      {n.step}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[11px] leading-relaxed text-ink-2">
            Numbers 1–3 mark the two-minute tour (verdict → why → next year). All data is synthetic.
          </p>
        </div>
      </nav>
      <nav aria-label="Modules" className="sticky top-0 z-20 border-b border-black/10 bg-white lg:hidden">
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-white to-transparent" />
        <ul className="flex gap-1 overflow-x-auto px-3 py-2 pr-8">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                className={`block whitespace-nowrap rounded-md px-2.5 py-1 text-sm ${active(n.href) ? "bg-black/[.06] font-medium" : "text-ink-2"}`}
              >
                {n.short}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
