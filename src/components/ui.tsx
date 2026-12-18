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
        className="group -my-1 ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-link"
      >
        <span aria-hidden className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-black/20 text-xs leading-none text-ink-2 group-hover:border-black/40">
          i
        </span>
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
    <div className="rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-4">
      <div className="flex items-center text-[13px] text-ink-2">
        {label ?? METRICS[metric].label}
        <InfoTip metric={metric} />
      </div>
      <div className="mt-1.5 text-[26px] font-medium tracking-tight">{value}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
        {deltaText !== undefined && (
          <span>
            <Delta text={deltaText} good={deltaGood ?? null} /> <span className="text-ink-2">vs last week</span>
          </span>
        )}
        {sub}
      </div>
      {href && (
        <Link href={href} className="mt-2 inline-block text-xs font-medium text-link hover:underline">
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
    <section id={id} className="scroll-mt-20 rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-normal leading-snug text-ink">{title}</h2>
          {subtitle && <p className="mt-1 text-[12.5px] text-ink-2">{subtitle}</p>}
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
      <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
      {lead && <p className="mt-1 max-w-3xl text-[14px] text-ink-2">{lead}</p>}
      {children}
    </header>
  );
}

/** Accessible data table alternative for a chart. */
export function TableView({ summary = "View as table", children }: { summary?: string; children: ReactNode }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs font-medium text-link">{summary}</summary>
      <div className="mt-2 overflow-x-auto">{children}</div>
    </details>
  );
}

export type Head = string | { label: string; metric: MetricKey };

export function SimpleTable({ head, rows, rightFrom = 1, empty, wrap }: { head: Head[]; rows: (string | number | ReactNode)[][]; rightFrom?: number; empty?: string; wrap?: boolean }) {
  if (rows.length === 0 && empty) return <p className="rounded-md bg-[#e7f6ea] px-3 py-2 text-sm text-[#006c10]">✓ {empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className={`tabular w-full text-sm ${wrap ? "" : "min-w-max"}`}>
        <thead className="border-b border-black/10">
          <tr>
            {head.map((h, k) => {
              const label = typeof h === "string" ? h : h.label;
              return (
                <th key={`${label}-${k}`} scope="col" className={`px-3 py-2 text-xs font-medium text-ink-2 ${k >= rightFrom ? "text-right" : "text-left"}`}>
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
                <td key={k} className={`px-3 py-1.5 ${k >= rightFrom ? "text-right" : "text-left"}`}>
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

/** Small grey label above a card or a row of cards, as in the reference product UI. */
export function GroupLabel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h2 className={`mb-2 text-[12.5px] font-medium text-[#5f6672] ${className}`}>{children}</h2>;
}

export function SourceNote({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-xs text-ink-2">{children}</p>;
}

/** Keyboard-reachable drill links for a chart (the bars are clickable too, but not focusable). */
export function ChartLinks({ label = "Drill into", links }: { label?: string; links: { label: string; href: string }[] }) {
  return (
    <nav aria-label={`${label} chart data`} className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      <span className="text-ink-2">{label}:</span>
      {links.map((l) => (
        <a key={l.href} href={l.href} className="text-link hover:underline">
          {l.label}
        </a>
      ))}
    </nav>
  );
}
