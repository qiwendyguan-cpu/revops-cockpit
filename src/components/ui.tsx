/** Shared presentational components (server-safe: no hooks). */
import Link from "next/link";
import type { ReactNode } from "react";
import { METRICS, type MetricKey } from "@/lib/definitions";

export function InfoTip({ metric, text, label }: { metric?: MetricKey; text?: string; label?: string }) {
  const def = metric ? METRICS[metric] : null;
  const body = text ?? def?.definition ?? "";
  return (
    <span className="tip inline-flex align-middle">
      <button
        type="button"
        aria-label={`Definition: ${label ?? def?.label ?? "info"}`}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-black/20 text-[10px] leading-none text-ink-2 hover:border-black/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-series-1"
      >
        i
      </button>
      <span
        role="tooltip"
        className="tip-body absolute left-0 top-5 z-30 w-72 rounded-md border border-black/10 bg-white p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-ink shadow-lg"
      >
        {def && <span className="mb-1 block font-semibold">{def.label}</span>}
        {body}
      </span>
    </span>
  );
}

/** Column header with a definition tooltip. */
export function Th({ children, metric, className = "", right }: { children: ReactNode; metric?: MetricKey; className?: string; right?: boolean }) {
  return (
    <th scope="col" className={`whitespace-nowrap px-3 py-2 text-xs font-medium text-ink-2 ${right ? "text-right" : "text-left"} ${className}`}>
      {children}
      {metric && <InfoTip metric={metric} />}
    </th>
  );
}

export type Tone = "good" | "warn" | "bad" | "neutral";
const TONE: Record<Tone, { cls: string; icon: string; sr: string }> = {
  good: { cls: "bg-[#e7f6ea] text-good-text", icon: "✓", sr: "On track" },
  warn: { cls: "bg-[#fff4d6] text-[#7a5300]", icon: "!", sr: "Watch" },
  bad: { cls: "bg-[#fde8e8] text-[#a32020]", icon: "✕", sr: "At risk" },
  neutral: { cls: "bg-black/5 text-ink-2", icon: "•", sr: "" },
};

/** Status pill: color is never alone, always icon + label. */
export function Pill({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  const t = TONE[tone];
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${t.cls}`}>
      <span aria-hidden>{t.icon}</span>
      {t.sr && <span className="sr-only">{t.sr}: </span>}
      {children}
    </span>
  );
}

export function Delta({ text, good }: { text: string; good: boolean | null }) {
  const cls = good === null ? "text-ink-2" : good ? "text-good-text" : "text-[#a32020]";
  return <span className={`text-xs ${cls}`}>{text}</span>;
}

export function KpiTile({
  metric,
  label,
  value,
  sub,
  deltaText,
  deltaGood,
  href,
  hrefLabel,
}: {
  metric: MetricKey;
  label?: string;
  value: string;
  sub?: ReactNode;
  deltaText?: string;
  deltaGood?: boolean | null;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <div className="rounded-lg border border-black/10 bg-white p-4">
      <div className="flex items-center text-xs font-medium text-ink-2">
        {label ?? METRICS[metric].label}
        <InfoTip metric={metric} />
      </div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
        {deltaText !== undefined && (
          <span>
            <Delta text={deltaText} good={deltaGood ?? null} /> <span className="text-ink-2">vs last week</span>
          </span>
        )}
        {sub}
      </div>
      {href && (
        <Link href={href} className="mt-2 inline-block text-xs font-medium text-series-1 hover:underline">
          {hrefLabel ?? "See deals"} →
        </Link>
      )}
    </div>
  );
}

export function Section({
  id,
  title,
  subtitle,
  takeaway,
  children,
  actions,
}: {
  id?: string;
  title: string;
  subtitle?: ReactNode;
  takeaway?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 rounded-lg border border-black/10 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {takeaway && (
        <p className="mt-3 border-l-2 border-series-1 pl-3 text-sm text-ink">
          <span className="font-medium">Takeaway: </span>
          {takeaway}
        </p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, lead, children }: { title: string; lead: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{lead}</p>
      {children}
    </header>
  );
}

/** Accessible data table alternative for a chart. */
export function TableView({ summary = "View as table", children }: { summary?: string; children: ReactNode }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs font-medium text-series-1">{summary}</summary>
      <div className="mt-2 overflow-x-auto">{children}</div>
    </details>
  );
}

export type Head = string | { label: string; metric: MetricKey };

/** Tailwind class that hides a secondary column below 640px so the key number stays on screen. */
export const MOBILE_HIDE = "hidden sm:table-cell";

export function SimpleTable({ head, rows, rightFrom = 1, empty, wrap, mobileHide = [] }: { head: Head[]; rows: (string | number | ReactNode)[][]; rightFrom?: number; empty?: string; wrap?: boolean; /** Column indexes to hide below 640px. */ mobileHide?: number[] }) {
  if (rows.length === 0 && empty) return <p className="rounded-md bg-[#e7f6ea] px-3 py-2 text-sm text-[#006c10]">✓ {empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className={`tabular w-full text-sm ${wrap ? "" : "min-w-max"}`}>
        <thead className="border-b border-black/10">
          <tr>
            {head.map((h, k) => {
              const label = typeof h === "string" ? h : h.label;
              return (
                <th key={`${label}-${k}`} scope="col" className={`px-3 py-2 text-xs font-medium text-ink-2 ${k >= rightFrom ? "text-right" : "text-left"} ${mobileHide.includes(k) ? MOBILE_HIDE : ""}`}>
                  {label}
                  {typeof h !== "string" && <InfoTip metric={h.metric} />}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-black/5 last:border-0">
              {r.map((c, k) => (
                <td key={k} className={`px-3 py-1.5 ${k >= rightFrom ? "text-right" : "text-left"} ${mobileHide.includes(k) ? MOBILE_HIDE : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SourceNote({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-[11px] text-ink-2">{children}</p>;
}

/** Keyboard-reachable drill links for a chart (the bars are clickable too, but not focusable). */
export function ChartLinks({ label = "Drill into", links }: { label?: string; links: { label: string; href: string }[] }) {
  return (
    <nav aria-label={`${label} chart data`} className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      <span className="text-ink-2">{label}:</span>
      {links.map((l) => (
        <a key={l.href} href={l.href} className="text-series-1 hover:underline">
          {l.label}
        </a>
      ))}
    </nav>
  );
}

/** Supporting detail, closed by default. Section links (#id) inside it open it (see ScrollToHash). */
export function Disclosure({ summary, children, id, className = "" }: { summary: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <details id={id} className={`group scroll-mt-20 rounded-lg border border-black/10 bg-white ${className}`}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-medium hover:bg-black/[.02] [&::-webkit-details-marker]:hidden">
        <span>{summary}</span>
        <span aria-hidden className="text-xs text-ink-2 transition-transform group-open:rotate-90">▶</span>
      </summary>
      <div className="space-y-4 border-t border-black/5 p-5">{children}</div>
    </details>
  );
}
