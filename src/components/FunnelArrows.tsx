"use client";
import Link from "next/link";
import { segment } from "@/lib/controls";
import { pct, usd } from "@/lib/format";
import { useLiveParams } from "@/lib/useLiveParams";
import { CellBar, SimpleTable } from "./ui";

export interface FunnelGroup {
  key: string;
  leads: number;
  sqls: number;
  sqos: number;
  won: number;
  wonAmount: number;
  leadToSql: number | null;
  sqlToSqo: number | null;
  winRate: number | null;
  leadToWon: number | null;
  href: string;
  by?: "source" | "segment";
  /** All deals of this group, for the table. */
  listHref: string;
}

// One slate for the three steps and a darker one for the outcome; a full ramp would read as a value scale.
const FILL = ["#5f6f88", "#5f6f88", "#5f6f88", "#3f4d63"];

/**
 * Lead → SQL → SQO → Won as a row of arrows (a column of down-arrows on phones). Each arrow shows the
 * count at that stage; the badge between two arrows is the conversion rate from one to the next.
 */
export function FunnelArrows({ groups, best }: { groups: FunnelGroup[]; best: string }) {
  // In the URL, so a reload or a shared link keeps the choice.
  const { sp, edit } = useLiveParams();
  const sel = groups.find((x) => x.key === sp.get("show"))?.key ?? groups[0].key;
  const g = groups.find((x) => x.key === sel) ?? groups[0];
  // The overall view is set against the best source; a filtered one against everyone.
  const ref = g.key === "All" ? (groups.find((x) => x.key === best) ?? g) : groups[0];
  const by = (b?: string) => groups.filter((x) => x.by === b);
  const rows: (FunnelGroup | string)[] = ["By source", ...by("source").sort((x, y) => (y.leadToWon ?? 0) - (x.leadToWon ?? 0)), "By segment", ...by("segment"), ...by()];
  const stages = [
    { label: "Leads", value: g.leads.toLocaleString("en-US"), sub: "showed interest" },
    { label: "SQLs", value: g.sqls.toLocaleString("en-US"), sub: "sales conversation" },
    { label: "SQOs", value: g.sqos.toLocaleString("en-US"), sub: "qualified opportunity" },
    { label: "Won", value: g.won.toLocaleString("en-US"), sub: `${usd(g.wonAmount)} new ARR` },
  ];
  const rates = [
    { label: "Lead → SQL", value: g.leadToSql },
    { label: "SQL → SQO", value: g.sqlToSqo },
    { label: "Win rate", value: g.winRate },
  ];

  return (
    <div>
      <div role="group" aria-label="Funnel for" className="flex flex-wrap gap-1.5 text-xs">
        {groups.map((x) => (
          <button
            key={x.key}
            type="button"
            aria-pressed={x.key === sel}
            onClick={() => edit({ show: x.key === groups[0].key ? null : x.key })}
            className={segment(x.key === sel)}
          >
            {x.key}
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm" aria-live="polite">
        {g.key === "All" ? <><span className="font-semibold">{pct(g.leadToWon, 1)}</span> of all leads become a win.</> : <>Showing {g.key}: <span className="font-semibold">{pct(g.leadToWon, 1)}</span> of leads become a win, against {pct(groups[0].leadToWon, 1)} overall.</>}{" "}
        <Link href={g.href} className="hit font-medium text-link hover:underline">
          See the deals →
        </Link>
      </p>

      <ol aria-label={`${g.key} funnel: ${stages.map((s) => `${s.label} ${s.value}`).join(", ")}`} className="mt-3 flex flex-col items-stretch md:flex-row md:items-center">
        {stages.map((s, k) => (
          <li key={s.label} className={`flex flex-col items-stretch md:flex-row md:items-center ${k === stages.length - 1 ? "md:w-[calc((100%-324px)/4)]" : "md:w-[calc((100%-324px)/4+108px)]"}`}>
            {/* The arrow: a chevron pointing right on desktop, down on phones */}
            <div
              className={`relative flex min-h-[84px] min-w-0 flex-1 flex-col items-center justify-center px-6 py-3 text-center text-white
                [clip-path:polygon(0_0,100%_0,100%_78%,50%_100%,0_78%)]
                md:min-h-[84px] md:py-0 ${k > 0 ? "pt-7" : ""} ${k === 0 ? "md:[clip-path:polygon(0_0,88%_0,100%_50%,88%_100%,0_100%)] md:rounded-l-lg" : "md:[clip-path:polygon(0_0,88%_0,100%_50%,88%_100%,0_100%,12%_50%)] md:pl-[9%]"}`}
              style={{ background: FILL[k] }}
            >
              <span className="text-xs font-medium text-white/90">{s.label}</span>
              <span className="tabular text-[24px] font-semibold leading-tight">{s.value}</span>
              <span className="pb-3 text-xs text-white/90 md:pb-0">{s.sub}</span>
            </div>
            {/* Conversion badge between this arrow and the next */}
            {k < rates.length && (
              <div className="z-10 -my-3 flex justify-center md:mx-1.5 md:my-0" aria-label={`${rates[k].label}: ${pct(rates[k].value)}`}>
                <span className={`rounded-xl border border-black/10 bg-white px-2.5 py-1.5 text-center md:w-24 md:px-1 text-xs`}>
                  <span className="tabular block text-[18px] font-semibold leading-tight text-ink">{pct(rates[k].value)}</span>
                  <span className="block text-ink-2">{rates[k].label}</span>
                  <span className="block text-ink-2">{g.key === "All" ? best : "all"} {pct([ref.leadToSql, ref.sqlToSqo, ref.winRate][k])}</span>
                </span>
              </div>
            )}
          </li>
        ))}
      </ol>

      <h3 className="mt-6 text-sm font-semibold">Conversion by source and by segment</h3>
      <SimpleTable
        highlight={rows.findIndex((r) => typeof r !== "string" && r.key === sel && r.by !== undefined)}
        phoneHide={[2, 3, 4, 6]}
        head={["", { label: "Lead → won", metric: "leadToWon" }, "Leads", { label: "Lead → SQL", metric: "leadToSql" }, { label: "SQL → SQO", metric: "sqlToSqo" }, { label: "Win rate", metric: "winRate" }, "Won ARR"]}
        rows={rows.map((r) =>
          typeof r === "string"
            ? [<span key="h" className="text-xs font-medium text-ink-2">{r}</span>]
            : [
                r.by ? <Link key="n" className="text-link hover:underline" href={r.listHref}>{r.key}</Link> : <strong key="n">Total</strong>,
                <CellBar key="w" value={r.leadToWon ?? 0} max={0.12} strong={r.key === best} text={pct(r.leadToWon, 1)} />,
                r.leads.toLocaleString("en-US"),
                pct(r.leadToSql),
                pct(r.sqlToSqo),
                pct(r.winRate),
                usd(r.wonAmount),
              ],
        )}
      />
    </div>
  );
}
