/** Shared presentational components (server-safe: no hooks). */
import { ScrollArea } from "./ScrollArea";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { METRICS, sourceOf, type MetricKey } from "@/lib/definitions";
import { Tip } from "./Tip";

export function InfoTip({ metric, text, label }: { metric?: MetricKey; text?: string; label?: string }) {
  const def = metric ? METRICS[metric] : null;
  const body = text ?? def?.definition ?? "";
  return <Tip label={label ?? def?.label ?? "info"} title={def?.label} body={body} source={def ? sourceOf(def) : undefined} />;
}

/** Column header with a definition tooltip. */
/** "Gross (line = 90% goal)": on phones the note about the line drops to a second line, so the column stays narrow. */
function headLabel(label: ReactNode) {
  const m = typeof label === "string" ? label.match(/^(.*) (\(line = .*\))$/) : null;
  return m ? <>{m[1]} <span className="max-sm:block">{m[2]}</span></> : label;
}

export function Th({ children, metric, className = "", right, sort }: { children: ReactNode; metric?: MetricKey; className?: string; right?: boolean; sort?: "ascending" | "descending" }) {
  return (
    <th scope="col" aria-sort={sort} className={`whitespace-nowrap px-2 py-2 text-xs font-medium text-ink-2 sm:px-3 ${right ? "text-right" : "text-left"} ${className}`}>
      {right && metric && <span className="inline-block"><InfoTip metric={metric} /></span>}
      {headLabel(children)}
      {!right && metric && <InfoTip metric={metric} />}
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
export function Pill({ tone, children, title, wrap, sr }: { /** Spoken before the text, when the tone's own word would mislead. */ sr?: string; tone: Tone; children: ReactNode; title?: string; /** Let long text wrap on phones. */ wrap?: boolean }) {
  const t = TONE[tone];
  return (
    <span title={title} className={`inline-flex items-center gap-1 ${wrap ? "rounded-lg sm:whitespace-nowrap sm:rounded-full" : "whitespace-nowrap rounded-full"} px-2 py-0.5 text-xs font-medium ${t.cls}`}>
      <span aria-hidden>{t.icon}</span>
      {(sr ?? t.sr) && <span className="sr-only">{sr ?? t.sr}: </span>}
      {children}
    </span>
  );
}

/** A figure to watch: the same pill shape as one that is off, in amber. */
export function Watch({ children }: { children: ReactNode }) {
  return <Pill tone="warn">{children}</Pill>;
}

/** One attainment scale for every page: green from 97%, amber from 75%, red below. */
export const attTone = (v: number | null | undefined): Tone => ((v ?? 0) >= 0.965 ? "good" : (v ?? 0) >= 0.75 ? "warn" : "bad");

/** A bar left or right of zero, for a miss that can go either way. */
export function ZeroBar({ value, max, text, strong, wide }: { /** Longer track, for tables with few columns. */ wide?: boolean; value: number; max: number; text: ReactNode; strong?: boolean }) {
  const half = Math.min(50, (Math.abs(value) / max) * 50);
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span aria-hidden data-bar className={`relative inline-block h-2.5 w-10 shrink-0 ${wide ? "sm:w-48 lg:w-96" : "sm:w-24"}`}>
        <span className="absolute inset-y-0" style={{ background: wide && strong ? "#3f4d63" : "#8b9bb0", width: `${half}%`, left: value >= 0 ? "50%" : `${50 - half}%` }} />
        <span className="absolute -inset-y-1 left-1/2 w-px bg-ink" />
      </span>
      <span className={`inline-block min-w-[64px] text-right ${strong ? "font-semibold" : ""}`}>{text}</span>
    </span>
  );
}

/** An attainment figure: plain when fine, a pill only when it needs a look. */
export function Attainment({ value, text }: { value: number | null | undefined; text: string }) {
  const tone = attTone(value);
  return tone === "good" ? <>{text}</> : tone === "warn" ? <Watch>{text}</Watch> : <Pill tone={tone}>{text}</Pill>;
}

/** Attainment against quota, the same on every page: a neutral bar, a line at 100%, and a pill when it needs a look. */
export function AttBar({ value, max = 1.6, strong, tone, phoneBar = true, range }: { /** Low and high of a forecast, drawn as a thin bracket. */ range?: [number, number]; value: number | null | undefined; max?: number; strong?: boolean; /** Drop the bar on phones where the column has no room. */ phoneBar?: boolean; /** When the figure itself is in doubt. */ tone?: Tone }) {
  const v = value ?? 0;
  const t = tone ?? attTone(v);
  const text = value == null ? "–" : `${Math.round(v * 100)}%`;
  const w = (x: number) => `${Math.min(100, Math.max(0, (x / max) * 100))}%`;
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span aria-hidden data-bar className={`relative ${phoneBar ? "inline-block" : "hidden sm:inline-block"} h-2.5 w-10 shrink-0 rounded-sm bg-black/[.06] sm:w-14 min-[1360px]:w-20`}>
        <span className="absolute inset-y-0 left-0 rounded-sm" style={{ width: w(v), background: strong ? "#3f4d63" : "#8b9bb0" }} />
        {range && <span className="absolute top-1/2 h-1.5 -translate-y-1/2 border-x border-ink before:absolute before:inset-x-0 before:top-1/2 before:h-px before:-translate-y-1/2 before:bg-ink" style={{ left: w(range[0]), width: `${((Math.min(max, range[1]) - range[0]) / max) * 100}%` }} />}
        <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: w(1) }} />
      </span>
      <span className={`inline-block min-w-[58px] text-right ${strong ? "font-semibold" : ""}`}>{t === "good" ? text : t === "warn" ? <Watch>{text}</Watch> : <Pill tone={t}>{text}</Pill>}</span>
    </span>
  );
}

/** Bar inside a table cell. `target` draws a tick at the level needed. Values share one scale (max). */
export function CellBar({ value, max, target, tone = "neutral", text, strong, wide, alert, reference, zone }: { /** Shade the side of the target that triggers a change. */ zone?: "below" | "above"; /** The line is an average or alarm level, not a goal: dashed grey. */ reference?: boolean; /** Longer track, for tables with few columns. */ wide?: boolean; /** Red figure on a neutral bar. */ alert?: boolean; /** The row the title names: darker bar, bold figure. No verdict implied. */ strong?: boolean; value: number; max: number; target?: number | null; tone?: Tone; text: ReactNode }) {
  // The bar shows the amount; a pill on the figure carries the status, as on the AE tables.
  const w = (v: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span aria-hidden data-bar className={`relative inline-block h-2.5 w-10 shrink-0 rounded-sm bg-black/[.06] ${wide ? "sm:w-40 xl:w-80" : "sm:w-16 xl:w-24"}`}>
        {zone && target != null && <span className="absolute -inset-y-1 rounded-sm bg-[repeating-linear-gradient(45deg,#b9c0cb_0_2px,transparent_2px_5px)]" style={zone === "below" ? { left: 0, width: w(target) } : { left: w(target), right: 0 }} />}
        <span className="absolute inset-y-0 left-0 rounded-sm" style={{ width: w(value), background: "#8b9bb0" }} />
        {target != null && <span className={reference ? "absolute -inset-y-1 border-l-2 border-dashed border-[#5b6675]" : "absolute -inset-y-1 w-0.5 bg-ink"} style={{ left: w(target) }} />}
      </span>
      <span className={`inline-block min-w-[60px] text-right sm:min-w-[72px] ${alert ? "font-medium text-[#a32020]" : strong ? "font-semibold" : ""}`}>{tone === "bad" ? <Pill tone={tone}>{text}</Pill> : tone === "warn" ? <Watch>{text}</Watch> : text}</span>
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
  // A takeaway written as "Do: …" is an action, so it gets that label instead.
  const isAction = typeof takeaway === "string" && takeaway.startsWith("Do: ");
  // "Owner: name, date." moves into "Details" with the scope note, closed by default.
  const owner = typeof takeaway === "string" ? /\s*Owner: ([^]*?\.)(?=\s|$)/.exec(takeaway) : null;
  const text = typeof takeaway === "string" ? takeaway.replace(owner?.[0] ?? "", "").slice(isAction ? 4 : 0) : takeaway;
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <h2 className="min-w-0 text-[16px] font-semibold leading-snug text-ink">{title}</h2>
        {actions && <div className="max-w-full shrink-0">{actions}</div>}
      </div>
      {takeaway && (
        <div className="mt-3 do-bar border-l-2 border-series-1 pl-3 text-sm text-ink">
          <p className="max-w-[115ch] whitespace-pre-line text-pretty">
            <span className="font-medium">{isAction ? "Do: " : "Takeaway: "}</span>
            {isAction && typeof text === "string" ? text.charAt(0).toUpperCase() + text.slice(1) : text}
          </p>
        </div>
      )}
      <div className="mt-5">{children}</div>
      {(subtitle || owner) && (
        <details className="mt-4 text-sm text-ink-2">
          <summary className="w-fit cursor-pointer text-xs font-medium leading-6 text-link">
            Details<span className="sr-only">: {title}</span>
          </summary>
          {subtitle && <p className="mt-2 max-w-[115ch] text-pretty">{subtitle}</p>}
          {owner && <p className="mt-2 text-xs">Owner: {owner[1].replace(/\.$/, "")}</p>}
        </details>
      )}
    </section>
  );
}

export function PageHeader({ title, lead, children }: { title: string; lead: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-[22px] font-semibold leading-snug tracking-tight sm:text-[24px]">{title}</h1>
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

export function SimpleTable({ head, rows, rightFrom = 1, leftCols = [], empty, wrap, squeeze, phoneHide = [], highlight, groups }: { /** Row labels, keyed by the row they sit above. */ groups?: Record<number, string>; /** Row in bold, e.g. the one a filter picked. */ highlight?: number; head: Head[]; rows: (string | number | ReactNode)[][]; rightFrom?: number; /** Text columns to keep left-aligned after rightFrom. */ leftCols?: number[]; empty?: string; wrap?: boolean; /** Lets text wrap below 1360px, for tables that share a row on small laptops. */ squeeze?: boolean; /** Columns left out below 640px; say the same thing under the name instead. */ phoneHide?: number[] }) {
  const right = (k: number) => k >= rightFrom && !leftCols.includes(k);
  if (rows.length === 0 && empty) return <p className="rounded-md bg-[#e7f6ea] px-3 py-2 text-sm text-[#006c10]">✓ {empty}</p>;
  return (
    <ScrollArea label={typeof head[0] === "string" && head[0] ? `${head[0]} table` : "Table"}>
      <table className={`tabular w-full text-sm ${wrap ? "" : squeeze ? "min-w-max sm:max-[1359px]:min-w-0" : "min-w-max"}`}>
        <thead className="border-b border-black/10">
          <tr>
            {head.map((h, k) => {
              const label = typeof h === "string" ? h : h.label;
              return (
                <th key={`${label}-${k}`} scope="col" className={`px-1 py-2 text-xs font-medium text-ink-2 sm:px-3 ${right(k) ? "text-right" : "text-left"} ${phoneHide.includes(k) ? "hidden sm:table-cell" : ""}`}>
                  {right(k) && typeof h !== "string" && <span className="inline-block"><InfoTip metric={h.metric} /></span>}
                  {headLabel(label)}
                  {!right(k) && typeof h !== "string" && <InfoTip metric={h.metric} />}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <Fragment key={i}>
            {groups?.[i] && <tr className="border-b border-black/5 bg-[#f6f7f9]"><th scope="colgroup" colSpan={head.length} className="!pl-3 px-1 py-1.5 text-left text-xs font-semibold sm:px-3">{groups[i]}</th></tr>}
            <tr aria-current={i === highlight ? "true" : undefined} className={`border-b border-black/5 last:border-0 ${i === highlight ? "font-semibold" : ""} hover:bg-[#f6f7f9]`}>
              {r.map((c, k) => (
                <td key={k} className={`h-9 px-1 py-1 sm:px-3 ${right(k) ? "text-right" : "text-left"} ${phoneHide.includes(k) ? "hidden sm:table-cell" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </ScrollArea>
  );
}

/** Small grey label above a card or a row of cards, as in the reference product UI. */
export function GroupLabel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h2 className={`mb-2.5 text-[16px] font-semibold text-ink ${className}`}>{children}</h2>;
}

export function SourceNote({ children }: { children: ReactNode }) {
  return <p className="mt-2 max-w-[115ch] text-xs text-ink-2">{children}</p>;
}

/** Keyboard-reachable drill links for a chart (the bars are clickable too, but not focusable). */
export function ChartLinks({ label = "Drill into", links, current }: { label?: string; /** Label of the link whose data is open. */ current?: string; links: { label: string; href: string }[] }) {
  return (
    <nav aria-label={`${label} chart data`} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className="text-ink-2">{label}:</span>
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.label === current ? "true" : undefined} className={`hit ${l.label === current ? "font-semibold text-ink underline" : "text-link hover:underline"}`}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
