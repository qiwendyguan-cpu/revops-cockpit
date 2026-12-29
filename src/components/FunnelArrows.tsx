"use client";
import Link from "next/link";
import { useState } from "react";
import { segment } from "@/lib/controls";
import { pct, usd } from "@/lib/format";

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
}

// Darkening slates: each meets 5:1 or better against white text.
const FILL = ["#5d6b82", "#4c5b73", "#3f4d63", "#2e394b"];

/**
 * Lead → SQL → SQO → Won as a row of arrows (a column of down-arrows on phones). Each arrow shows the
 * count at that stage; the badge between two arrows is the conversion rate from one to the next.
 */
export function FunnelArrows({ groups }: { groups: FunnelGroup[] }) {
  const [sel, setSel] = useState(groups[0].key);
  const g = groups.find((x) => x.key === sel) ?? groups[0];
  const stages = [
    { label: "Leads", value: g.leads.toLocaleString("en-US"), sub: "raised a hand or replied" },
    { label: "SQLs", value: g.sqls.toLocaleString("en-US"), sub: "commercial conversation" },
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
      <div role="tablist" aria-label="Funnel for" className="flex flex-wrap gap-1.5 text-xs">
        {groups.map((x) => (
          <button
            key={x.key}
            type="button"
            role="tab"
            aria-selected={x.key === sel}
            onClick={() => setSel(x.key)}
            className={segment(x.key === sel)}
          >
            {x.key}
          </button>
        ))}
      </div>

      <ol aria-label={`${g.key} funnel: ${stages.map((s) => `${s.label} ${s.value}`).join(", ")}`} className="mt-4 flex flex-col items-stretch md:flex-row md:items-center">
        {stages.map((s, k) => (
          <li key={s.label} className="flex flex-col items-stretch md:flex-1 md:flex-row md:items-center">
            {/* The arrow: a chevron pointing right on desktop, down on phones */}
            <div
              className={`relative flex min-h-[84px] flex-1 flex-col items-center justify-center px-6 py-3 text-center text-white
                [clip-path:polygon(0_0,100%_0,100%_78%,50%_100%,0_78%)]
                md:min-h-[84px] md:py-0 ${k > 0 ? "pt-7" : ""} ${k === 0 ? "md:[clip-path:polygon(0_0,88%_0,100%_50%,88%_100%,0_100%)] md:rounded-l-lg" : "md:[clip-path:polygon(0_0,88%_0,100%_50%,88%_100%,0_100%,12%_50%)] md:-ml-[3%] md:pl-[9%]"}`}
              style={{ background: FILL[k] }}
            >
              <span className="text-xs font-medium text-white/90">{s.label}</span>
              <span className="tabular text-[22px] font-semibold leading-tight">{s.value}</span>
              <span className="pb-3 text-xs text-white/90 md:pb-0">{s.sub}</span>
            </div>
            {/* Conversion badge between this arrow and the next */}
            {k < rates.length && (
              <div className="z-10 -my-3 flex justify-center md:-mx-5 md:my-0" aria-label={`${rates[k].label}: ${pct(rates[k].value)}`}>
                <span className={`rounded-full border border-black/10 ${rates[k].value === Math.min(...rates.map((r) => r.value ?? 1)) ? "bg-[#fff4d6]" : "bg-white"} px-3.5 py-1 text-center text-xs shadow-sm`}>
                  <span className="tabular block text-sm font-semibold text-ink">{pct(rates[k].value)}</span>
                  <span className="block text-ink-2">{rates[k].label}</span>
                </span>
              </div>
            )}
          </li>
        ))}
      </ol>

      <p className="mt-4 text-sm" aria-live="polite">
        <span className="font-medium">{pct(g.leadToWon, 1)}</span> of {g.key === "All" ? "all" : g.key} leads become a win.{" "}
        <Link href={g.href} className="hit font-medium text-link hover:underline">
          See the deals →
        </Link>
      </p>
    </div>
  );
}
