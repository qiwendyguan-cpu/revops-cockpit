"use client";
import Link from "next/link";
import { pct, usd } from "@/lib/format";
import type { Lever } from "@/lib/funnelWhatIf";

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

// One slate for the three steps and a darker one for the outcome; a full ramp would read as a value scale.
const FILL = ["#5f6f88", "#5f6f88", "#5f6f88", "#3f4d63"];

/** Lead → SQL → SQO → Won as a row of arrows (a column of down-arrows on phones): what happened in the last 12 months. The grid below holds the what-ifs. */
export interface ArrowsProps { /** Qualified pipeline created a week: last 4 weeks, and the 12-month average. */ pace: { now: number; year: number }; g: FunnelGroup; /** Median days each step takes. */ days: Record<string, number | null>; levers: Lever[] }
export function FunnelArrows({ g, days, levers, pace }: ArrowsProps) {
  const n = (v: number) => Math.round(v).toLocaleString("en-US");
  const stages = [
    { label: "Leads", now: g.leads, sub: "showed interest" },
    { label: "SQLs", now: g.sqls, sub: "sales conversation" },
    { label: "SQOs", now: g.sqos, sub: "qualified opportunity" },
    { label: "Won", now: g.won, sub: `${usd(g.wonAmount)} new ARR` },
  ];
  const down = pace.now < pace.year * 0.9;
  return (
    <div>
      <p className="text-sm"><span className="font-semibold">{pct(g.leadToWon, 1)}</span> of {g.key === "All" ? "" : `${g.key} `}leads became a win in the last 12 months. <Link href={g.href} className="hit font-medium text-link hover:underline">See the deals →</Link></p>
      <ol aria-label={`${g.key} funnel: ${stages.map((s) => `${s.label} ${n(s.now)}`).join(", ")}`} className="tabular mt-4 flex flex-col items-stretch md:flex-row md:items-center">
        {stages.map((s, k) => {
          const l = levers[k];
          return (
            <li key={s.label} className={`flex flex-col items-stretch md:flex-row md:items-center ${k === 3 ? "md:w-[calc((100%-444px)/4)]" : "md:w-[calc((100%-444px)/4+148px)]"}`}>
              {/* A chevron pointing right on desktop, down on phones */}
              <div
                className={`relative flex min-h-[96px] min-w-0 flex-1 flex-col items-center justify-center px-4 py-3 text-center text-white
                  [clip-path:polygon(0_0,100%_0,100%_78%,50%_100%,0_78%)]
                  md:h-[124px] md:py-0 ${k === 0 ? "md:[clip-path:polygon(0_0,88%_0,100%_50%,88%_100%,0_100%)] md:rounded-l-lg" : "md:[clip-path:polygon(0_0,88%_0,100%_50%,88%_100%,0_100%,12%_50%)] md:pl-[9%]"}`}
                style={{ background: FILL[k] }}
              >
                <span className="text-xs font-medium text-white/90">{s.label}</span>
                <span className="text-[28px] font-semibold leading-tight">{n(s.now)}</span>
                <span className="pb-3 text-xs text-white/90 md:pb-0">{s.sub}</span>
              </div>
              {l && (
                <div className="z-10 mx-auto my-2 w-full max-w-[280px] rounded-xl border border-black/10 bg-white px-2 py-2.5 text-center text-xs md:mx-1.5 md:my-0 md:w-[136px] md:shrink-0">
                  <span className="block text-ink-2">{l.key === "win" ? "Win rate, closed deals" : l.label}</span>
                  <span className="block text-[20px] font-semibold leading-tight">{pct(l.today)}</span>
                  <span className="block text-ink-2">{days[l.key] === null ? "days unknown" : `takes ${Math.round(days[l.key]!)} day${Math.round(days[l.key]!) === 1 ? "" : "s"}`}</span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="tabular mt-3 text-sm">New qualified pipeline: <strong className={`font-semibold ${down ? "text-[#a32020]" : ""}`}>{usd(pace.now)} a week</strong> in the last 4 weeks, {usd(pace.year)} over 12 months. <span className="text-ink-2">Arrows are not to scale. Days are medians.</span></p>
    </div>
  );
}
