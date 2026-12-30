"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { segment } from "@/lib/controls";
import { usd } from "@/lib/format";
import { Section } from "./ui";
import { landed, pickOf, readPicks, stepValues, writePicks, type Picked, type WhatIfSegment } from "@/lib/funnelWhatIf";
import { FunnelArrows, type ArrowsProps } from "./FunnelArrows";
import { useLiveParams } from "@/lib/useLiveParams";

export interface Fix { id: string; /** The step over time: five quarters of a rate, or a year of pipeline in 4-week averages. */ trend: { label: string; v: number | null; n: number }[]; /** The level now and the one it goes back to, as numbers. */ level: { now: number; best: number }; /** Row and column in the grid. */ group: string; step: string; name: string; now: string; /** The level it goes back to; empty when it is already at its best. */ was: string; /** New ARR a year: for a segment, what it adds to the FY27 plan. */ worth: number; /** What the extra pipeline would feed if AEs had the time. */ feeds?: number; todo: string; owner: string; basis: string; proof: ReactNode; /** Shows the fix in the arrows above: the group to open and the rate to raise. */ tryIt: Record<string, string> | null }
/** One group's open deals by the stage they sit in, largest first, with the days most deals take there. */
export interface FunnelRow { group: string; stages: { name: string; usual: number; open: { id: string; name: string; amount: number; close: string; owner: string; days: number }[] }[] }

/** A step's level over time on a scale from zero. The best finished quarter is ringed and the latest point filled. */
function Trend({ f }: { f: Fix }) {
  const xs = f.trend;
  const max = Math.max(...xs.map((p) => p.v ?? 0));
  const at = (k: number) => 4 + (k / Math.max(1, xs.length - 1)) * 92;
  const y = (v: number) => 94 - (v / Math.max(1e-9, max)) * 82;
  const pts = xs.flatMap((p, k) => (p.v === null ? [] : [{ k, v: p.v }]));
  const best = pts.filter((p) => p.k < xs.length - 1).sort((p, q) => q.v - p.v)[0]?.k ?? -1;
  return (
    <span aria-hidden className={"relative block h-32"}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
        <path d="M0 94H100" stroke="#d3dae3" vectorEffect="non-scaling-stroke" />
        <path d={`M0 ${y(f.level.now)}H100`} stroke="#8b9bb0" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <path d={pts.map((p, i) => `${i ? "L" : "M"}${at(p.k)} ${y(p.v)}`).join(" ")} stroke="#4c84be" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
      {pts.map((p) => <span key={p.k} className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${p.k === best ? "size-2.5 border-2 border-[#5a9a70] bg-white" : "size-2 bg-[#4c84be]"}`} style={{ left: `${at(p.k)}%`, top: `${y(p.v)}%` }} />)}
      {pts.map((p) => <span key={p.k} className={`absolute -translate-x-1/2 -translate-y-[150%] text-xs ${p.k === best ? "font-semibold text-good-text" : ""}`} style={{ left: `${at(p.k)}%`, top: `${y(p.v)}%` }}>{Math.round(p.v * 100)}%</span>)}
    </span>
  );
}

/** The funnel's steps across, in order; pipeline creation is what they add up to. */
const STEPS = [["sql", "Lead → SQL"], ["sqo", "SQL → SQO"], ["win", "Win rate"], ["pipe", "Pipeline created"]] as const;
const GRID = "grid grid-cols-2 gap-2 md:grid-cols-[72px_repeat(4,minmax(0,1fr))_minmax(0,1.5fr)] md:gap-x-3";
const stepOf = (f: Fix) => pickOf(f)?.step ?? (f.step === "created" ? "pipe" : f.step);

/** The funnel as arrows. Picking a step compares the segments there, and the one picked shows its evidence. */
export function FixGrid({ arrows, title, subtitle, takeaway, fixes: given, rows, group, segments, goals, advice, closes }: { /** The funnel drawn as arrows, first on the page. */ arrows: ArrowsProps; /** The headline and action on our advice; a changed plan writes its own. */ title: string; subtitle: string; takeaway?: string; /** What each segment's AEs can close with none, one, two… of the plan's hires; null for a source. */ closes: Record<string, number[]> | null; segments: WhatIfSegment[]; /** New ARR the FY27 plan needs from each segment; null for a source, which the plan has no target for. */ goals: Record<string, number> | null; /** The fixes the planner advises. */ advice: Picked[] | null; fixes: Fix[]; rows: FunnelRow[]; /** The group the arrows show. */ group: string }) {
  const { sp, edit } = useLiveParams();
  const inView = (xs: Picked[]) => xs.filter((p) => segments.some((y) => y.key === p.group));
  // The page opens with the planner's fixes. A source has no plan, so nothing is picked there.
  const planned = !advice ? [] : sp.get("b") !== null ? readPicks(sp.get("b")) : advice;
  const picks = inView(planned);
  // Each fix is worth what it adds to the plan as it is ticked now.
  const values = new Map(segments.map((s) => [s.key, closes ? stepValues(s, closes[s.key], picks, given.flatMap((f) => pickOf(f) ?? []), advice ?? []) : null]));
  const fixes = given.map((f) => { const p = pickOf(f); const v = values.get(f.group); return v && p ? { ...f, worth: Math.max(0, v.get(p.step) ?? 0) } : f; });
  const ranked = fixes.filter((f) => f.worth > 1000).sort((a, b) => b.worth - a.worth || (b.feeds ?? 0) - (a.feeds ?? 0));
  const bySize = [...fixes].sort((a, b) => b.worth - a.worth || (b.feeds ?? 0) - (a.feeds ?? 0));
  const on = fixes.find((f) => f.id === sp.get("fix")) ?? ranked.find((f) => f.group === group) ?? bySize[0];
  const most = Math.max(1, ...fixes.map((f) => f.worth));
  const applied = (f: Fix) => { const p = pickOf(f); return !!p && picks.some((y) => y.group === p.group && y.step === p.step); };
  const toggle = (f: Fix) => {
    const p = pickOf(f);
    if (!p) return;
    const rest = planned.filter((y) => y.group !== p.group || y.step !== p.step);
    // Kept in the advised order, so ticking a fix back in returns to the same plan.
    const rank = (y: { group: string; step: string }) => { const k = (advice ?? []).findIndex((z) => z.group === y.group && z.step === y.step); return k < 0 ? 99 : k; };
    const next = (applied(f) ? rest : [...rest, p]).sort((x, y) => rank(x) - rank(y));
    edit({ b: advice && next.length === advice.length && next.every((y) => rank(y) < 99) ? null : writePicks(next), fix: f.id });
  };
  /** What each segment lands at today's pace and with its planned fixes, against its own goal. */
  const roads = segments.map((s) => { const cap = closes?.[s.key]; const feeds = landed([s], picks); const start = Math.min(cap?.[0] ?? Infinity, landed([s], [])); const end = Math.min(cap?.at(-1) ?? Infinity, feeds); const goal = goals?.[s.key] ?? null; return { s, start, end, goal, full: !!cap && feeds > cap.at(-1)!, own: ranked.filter((f) => f.group === s.key && applied(f)) }; });
    /** Open deals that have sat in their stage longer than three in four others there, most dollars first. */
  const slowOf = (key: string) => (rows.find((r) => r.group === key)?.stages ?? []).flatMap((s) => s.open.filter((d) => d.days > s.usual).map((d) => ({ ...d, stage: s.name, usual: s.usual }))).sort((p, q) => q.amount - p.amount);
  const worth = (xs: { amount: number }[]) => xs.reduce((n, d) => n + d.amount, 0);
  // A changed plan rewrites the headline, so it never quotes a fix that is no longer there.
  const own = !!advice && sp.get("b") !== null;
  const [ends, goalAll] = [roads.reduce((n, r) => n + r.end, 0), roads.reduce((n, r) => n + (r.goal ?? 0), 0)];
  const advised = segments.reduce((n, s) => n + Math.min(closes?.[s.key].at(-1) ?? Infinity, landed([s], advice ?? [])), 0);
  const missing = ranked.filter((f) => !applied(f) && f.worth > 1000)[0];
  const slow = on ? slowOf(on.group) : [];
  /** Why the picked step is worth fixing, opened under its own row. */
  const evidence = on && (
        <div aria-live="polite" className="grid min-w-0 gap-x-10 gap-y-5 rounded-xl bg-[#f6f7f9] p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <div>
            <h3 className="text-base font-semibold">{on.name}: {on.now}, {on.was ? `${on.step === "created" ? "was" : "best"} ${on.was}` : "at its best"}</h3>
            <p className="mt-2 text-sm">{on.todo}</p>
            <p className="mt-2 text-sm text-ink-2">{on.owner}.</p>
            {advice && <button type="button" aria-pressed={applied(on)} onClick={() => toggle(on)} className={`mt-3 text-sm ${segment(applied(on))}`}>{applied(on) ? "✓ In the plan. Remove" : on.worth > 1000 ? `Add to the plan: +${usd(on.worth)}` : "Add to the plan anyway"}</button>}
            <p className="mt-3 text-xs text-ink-2">{advice ? (on.worth > 1000 ? `Adds ${usd(on.worth)} a year to the plan: ${applied(on) ? "counted in the plan's order" : "on top of what is ticked"}.` : `Would feed ${usd(on.feeds ?? 0)} more a year, but ${on.group} AEs are already full.`) : `+${usd(on.worth)} a year.`} {on.basis}</p>
          </div>
          <div className="min-w-0">
            {on.step !== "created" && <div className="mb-5">
              <h4 className="font-semibold">By quarter: {on.now} over 12 months (dashed){on.was ? `, best finished quarter ${on.was}` : ""}</h4>
              <div role="img" aria-label={on.trend.map((p) => `${p.label} ${p.v === null ? "too few to count" : `${Math.round(p.v * 100)}% of ${p.n}`}`).join(", ")} className="mt-3 rounded-lg bg-white px-2 pt-3"><Trend f={on} /><span aria-hidden className="relative block h-9 text-xs">{on.trend.map((p, k) => <span key={p.label} className="absolute -translate-x-1/2 whitespace-nowrap text-center" style={{ left: `${4 + (k / (on.trend.length - 1)) * 92}%` }}>{p.label.split(" ")[0]}<span className="block text-ink-2">{p.v === null ? "too few" : k === on.trend.length - 1 ? `of ${p.n} so far` : `of ${p.n}`}</span></span>)}</span></div>
            </div>}
            {on.proof}
            {on.step === "win" && slow.length > 0 && <div id="velocity" className="mt-5">
              <h4 className="font-semibold">{slow.length} open {on.group} deal{slow.length === 1 ? " is" : "s are"} slow for {slow.length === 1 ? "its" : "their"} stage, {usd(worth(slow))}</h4>
              <ul className="mt-1.5">{slow.slice(0, 5).map((d) => <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_64px] gap-x-3 border-t border-black/[.07] py-1.5 sm:grid-cols-[minmax(0,1fr)_190px_64px]"><span className="min-w-0"><Link className="font-medium text-link hover:underline" href={`/deals/${d.id}`}>{d.name}</Link> <span className="text-xs text-ink-2">{d.owner.split(" ")[0]}</span></span><span className="max-sm:col-span-2 max-sm:row-start-2 max-sm:text-xs"><span className="font-medium text-[#a32020]">{d.days} days</span> in {d.stage}, usually {d.usual}</span><span className="text-right">{usd(d.amount)}</span></li>)}</ul>
              <p className="mt-1 text-xs text-ink-2">{slow.length > 5 ? `${slow.length - 5} more, ${usd(worth(slow.slice(5)))}. ` : ""}Each needs a dated next step this week, or a new close date.</p>
            </div>}
          </div>
        </div>
  );
  return (
    <Section
      title={own ? `With ${picks.length ? `your ${picks.length} fix${picks.length === 1 ? "" : "es"}` : "no fixes"}, ${group === "All" ? "new logos land" : `${group} lands`} ${usd(ends)} of ${usd(goalAll)}${Math.abs(ends - advised) > 1000 ? `, ${usd(Math.abs(ends - advised))} ${ends > advised ? "more" : "less"} than on our advice` : ", the same as on our advice"}` : title}
      subtitle={subtitle}
      takeaway={own ? `Do: ${missing ? `add ${missing.name} back first: it is worth ${usd(missing.worth)} a year` : "take this plan to the segment managers, as every step that adds something is in it"}.` : takeaway}
    >
    <FunnelArrows {...arrows} />
    <div id="fixes" className="scroll-mt-20">
      <div className="tabular text-sm">
        <div className="mt-6 border-t border-[#e4e6ea] pt-4">
          <h3 className="text-base font-semibold">What each fix adds a year{advice ? " to the FY27 plan" : ""}, by segment and step</h3>
          <p className="mt-1 text-xs text-ink-2">{advice ? "Tick a fix to plan it, or pick it for its evidence." : "Pick a step for its evidence."} Darker = worth more.{advice ? " Ticked fixes count in the same order as in the FY27 plan, so they add up." : ""}{closes && <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">{([["h-2.5 w-3 bg-[#8b9bb0]", "Today's pace"], ["h-2.5 w-3 bg-[#7fa8da]", "Ticked fixes"], ["h-2.5 w-3 bg-[#257de0]", "Hires"], ["h-2.5 w-3 bg-[#cf6a6b]/15", "Short of goal"]] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={c} />{l}</span>)}</span>}</p>
          <div aria-hidden className={`mt-3 pb-1.5 text-xs text-ink-2 max-md:hidden ${GRID}`}><span />{STEPS.map(([k, l]) => <span key={k}>{l}</span>)}{closes && <span>Lands in the FY27 plan</span>}</div>
          <div className="space-y-2 max-md:mt-3 max-md:space-y-4">{roads.map(({ s, full, goal, end }) => { const cap = closes?.[s.key].at(-1); return (
            <section key={s.key} aria-label={s.key} className={GRID}>
              <h4 className="self-center text-base font-semibold max-md:col-span-2">{s.key}</h4>
              {STEPS.map(([k, l]) => { const f = fixes.find((y) => y.group === s.key && stepOf(y) === k); if (!f) return <span key={k} className="rounded-lg border border-black/10 px-3 py-2 text-xs text-ink-2"><span className="md:hidden">{l}. </span>Too few to say</span>; const here = f === on; const heat = f.worth / most; const big = f.worth > 1000; return (
                <div key={k} className={`relative rounded-lg border ${here ? "border-[#257de0] ring-1 ring-[#257de0]" : "border-black/10 hover:border-black/40"}`} style={{ background: big ? `rgb(76 132 190 / ${(0.08 + heat * 0.34).toFixed(2)})` : "#fff" }}>
                  <button type="button" aria-pressed={here} aria-label={`${f.name}: ${f.now} now, ${big ? `adds ${usd(f.worth)}` : "adds nothing now"}`} onClick={() => edit({ fix: f.id })} className="block size-full px-3 py-2 text-left">
                    <span className="block text-xs text-ink-2 md:hidden">{l}</span>
                    <strong className={`block text-base font-semibold ${big ? "" : "text-ink-2"}`}>{big ? `+${usd(f.worth)}` : "$0"}</strong>
                    <span className="block pr-5 text-xs">{f.now.replace(" a week", "/wk")}{f.was ? <span className="text-ink-2">, {k === "pipe" ? "was" : "best"} {f.was.replace(" a week", "/wk").replace(/ in .*/, "")}</span> : <span className="text-ink-2">, at its best</span>}</span>
                  </button>
                  {advice && pickOf(f) && <input type="checkbox" checked={applied(f)} aria-label={`Plan ${f.name}`} onChange={() => toggle(f)} className="absolute right-2.5 top-2.5 size-4 accent-[#257de0]" />}
                </div>
              ); })}
              {cap !== undefined && (() => { const start = Math.min(cap, landed([s], [])); const top = Math.max(end, goal ?? 0); const px = (v: number) => `${(v / Math.max(1, top)) * 100}%`; const met = goal !== null && end >= goal * 0.985; let at = start; return <div className="self-center max-md:col-span-2">
                <p className="flex items-baseline justify-between gap-3"><span><strong className="text-base font-semibold">{usd(end)}</strong>{goal !== null && <span className="text-xs text-ink-2"> of {usd(goal)}</span>}</span><span className={`text-xs font-medium ${met ? "text-good-text" : "text-[#a32020]"}`}>{met ? "Goal reached" : `${usd((goal ?? cap) - end)} short`}</span></p>
                <span role="img" aria-label={`${s.key} lands ${usd(end)}, ${usd(start)} of it at today's pace`} className="relative my-1 block h-3.5 bg-[#cf6a6b]/15"><span className="absolute inset-y-0 left-0 bg-[#8b9bb0]" style={{ width: px(start) }} />{bySize.filter((y) => y.group === s.key && applied(y) && y.worth > 1000).map((y) => { const from = at; at = Math.min(end, at + y.worth); return <span key={y.id} title={`${y.name}: +${usd(y.worth)}`} className="absolute inset-y-0 border-l-2 border-white bg-[#7fa8da]" style={{ left: px(from), width: `calc(${px(at)} - ${px(from)})` }} />; })}{end - at > 1000 && <span title="The plan's hires" className="absolute inset-y-0 border-l-2 border-white bg-[#257de0]" style={{ left: px(at), width: `calc(${px(end)} - ${px(at)})` }} />}</span>
                <span className="block text-xs text-ink-2">{full ? "These fixes fill every AE" : "Its AEs have room for more pipeline"}</span></div>; })()}
            </section>
          ); })}</div>
          <div className="mt-4">{evidence}</div>
        </div>
        {goals && <p className="mt-4"><Link href={`/planner?b=${writePicks(planned)}`} className="font-medium text-link hover:underline max-md:py-1">Use these fixes in the FY27 plan →</Link></p>}
      </div>
    </div>
    </Section>
  );
}
