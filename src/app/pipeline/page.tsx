import { ScrollArea } from "@/components/ScrollArea";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { ScrollToHash } from "@/components/ScrollToHash";
import { WaterfallChart } from "@/components/charts";
import { AttBar, attTone, CellBar, ChartLinks, PageHeader, Pill, Section, SimpleTable, SourceNote, Th, ZeroBar } from "@/components/ui";
import { repCoaching } from "@/lib/coach";
import { segment } from "@/lib/controls";
import { getDataset } from "@/lib/data";
import { atRiskDeals, dataQualitySummary } from "@/lib/dataQuality";
import { pct, ratioX, shortDate, usd } from "@/lib/format";
import { backtest, segmentWinRates, slippedDeals, waterfall, WATERFALL_STEPS, type WaterfallStep } from "@/lib/history";
import { dealsHref, oneOnOne } from "@/lib/links";
import { CURRENT_QUARTER, quarterOf, repScorecard, SEGMENTS } from "@/lib/metrics";
import { MANAGERS } from "@/lib/team";
import { buildWbr } from "@/lib/wbr";

export const metadata: Metadata = { title: "Pipeline & forecast" };
const miss = (v: number) => (Math.abs(v) < 0.005 ? "On target" : `${pct(Math.abs(v))} ${v >= 0 ? "high" : "low"}`);

/** A number that drills to the deals behind it. */
function L({ href, children, strong }: { href: string; children: React.ReactNode; strong?: boolean }) {
  // Nothing behind a zero, so it isn't a link.
  if (children === "$0") return <>{children}</>;
  // A figure gets the number-link style; names and text links stay blue.
  const quiet = typeof children === "string" && /^[−-]?\$/.test(children);
  return (
    <Link className={quiet ? "num-link" : `text-link hover:underline ${strong ? "font-medium" : ""}`} href={href}>
      {children}
    </Link>
  );
}

/** Running level after each waterfall step, to choose where the axis starts. */
function waterfallLevels(data: { value: number; kind: string }[]) {
  let run = 0;
  return data.map((d) => (run = d.kind === "total" ? d.value : run + d.value));
}

export default function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  return (
    <>
      <PageHeader
        title="Pipeline & forecast"
        lead="Where Q4 lands, who is short and what moved this week. Underlined numbers open their deals."
      />
      <Suspense fallback={<p className="text-sm text-ink-2">Loading pipeline…</p>}>
        <PipelineBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function PipelineBody({ searchParams }: { searchParams: PageProps<"/pipeline">["searchParams"] }) {
  const sp = await searchParams;
  const ds = await getDataset();
  const w = buildWbr(ds);
  const step = (WATERFALL_STEPS as string[]).includes(String(sp.step)) ? (sp.step as WaterfallStep) : null;
  const seg = SEGMENTS.includes(sp.segment as never) ? (sp.segment as (typeof SEGMENTS)[number]) : undefined;
  const wf = waterfall(ds, seg);
  const wfData = [
    { name: "Last week", value: wf.start, kind: "total" as const },
    // In a segment view, a step where nothing moved is named below instead of drawn as an empty slot.
    ...wf.steps.filter((x) => !seg || x.amount).map((s) => {
      const inflow = ["Created", "Pulled in", "Increased"].includes(s.step);
      return { name: s.step, value: inflow ? s.amount : -s.amount, kind: (inflow ? "in" : s.step === "Won" ? "won" : "out") as "in" | "out" | "won", note: `${s.oppIds.length} deal${s.oppIds.length === 1 ? "" : "s"}` };
    }),
    { name: "Today", value: wf.end, kind: "total" as const },
  ];
  const stepDeals = step ? wf.steps.find((s) => s.step === step)!.oppIds : [];
  const byId = new Map(ds.opportunities.map((o) => [o.oppId, o]));
  const slipped = slippedDeals(ds);
  const left = slipped.filter((d) => d.leftQuarter && (!seg || d.opp.segment === seg));
  const stayed = slipped.filter((d) => !d.leftQuarter && (!seg || d.opp.segment === seg)).length;
  const lostSegs = [...new Set((wf.steps.find((s) => s.step === "Lost")?.oppIds ?? []).map((id) => ds.opportunities.find((o) => o.oppId === id)!.segment))];
  const leftSegs = [...new Set(left.map((d) => d.opp.segment))];
  const people = (xs: string[]) => xs.map((x) => MANAGERS[x]).join(", ").replace(/, ([^,]*)$/, " and $1");
  const coached = repCoaching(ds);
  const nextDeal = new Map(coached.map((r) => [r.repId, r.next]));
  const todo = new Map(coached.map((r) => [r.repId, r.todo]));
  const coach = new Map(coached.map((r) => [r.repId, r.coach]));
  const rank = new Map(coached.map((r, k) => [r.repId, k]));
  const aes = [...repScorecard(ds)].sort((a, b) => (rank.get(a.repId) ?? 99) - (rank.get(b.repId) ?? 99));
  // The full team is on Rep performance; this page lists who needs a conversation.
  const focus = aes.filter((r) => (r.projectedAttainment ?? 0) < 0.75 || r.flags.length > 0);
  const pushedOut = wf.steps.find((s) => s.step === "Slipped out");
  const moved = wf.end - wf.start;
  const low = Math.min(...waterfallLevels(wfData));
  const axisFrom = low > 0.6 * wf.start ? Math.floor(low / 5e5) * 5e5 : 0;

  const record = backtest(ds);
  const span = (xs: number[]) => { const a = xs.map(Math.abs); return `${pct(Math.min(...a))}–${pct(Math.max(...a))}`; };
  const loose = w.risks.filter((x) => x.id.startsWith("loose-"));
  const overstated = loose.reduce((a, x) => a + (x.impact ?? 0), 0);
  const looseNames = aes.filter((r) => loose.some((x) => x.id === `loose-${r.repId}`)).map((r) => r.repName.split(" ")[0]).join(" and ");
  /** Thursday's forecast call: deals that close before it need their answer sooner. */
  const CALL = "2026-11-19";
  // With no slip to name, the title and the dark bar pick the biggest change.
  const biggest = [...wf.steps].sort((x, y) => y.amount - x.amount)[0];
  // The same quota %, after taking the overstated part out of the forecast.
  const nearer = (id: string, att: number | null, forecast: number) => (att ?? 0) * (1 - (loose.find((x) => x.id === `loose-${id}`)?.impact ?? 0) / Math.max(1, forecast));
  const shaky = atRiskDeals(ds, dataQualitySummary(ds).byRep.filter((r) => r.junkShare > 0.25).map((r) => r.ownerId));
  const need = (x: { requiredCoverage: number | null }) => Math.max(3, x.requiredCoverage ?? 3);
  const byShortfall = [...w.segments].sort((x, y) => (x.coverage ?? 0) / need(x) - (y.coverage ?? 0) / need(y));
  const commitDeals = (segment: string) => ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === segment && !o.isClosed && o.forecastCategory === "Commit" && quarterOf(o.closeDate) === CURRENT_QUARTER).sort((x, y) => y.amount - x.amount);
  const noQ1 = byShortfall.filter((x) => (x.coverage ?? 0) >= need(x) && !ds.opportunities.some((o) => o.type === "New Logo" && o.segment === x.segment && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === "Q1 FY2027"));
  const behind = [...w.segments].sort((x, y) => x.winRateForecast / x.quota - y.winRateForecast / y.quota)[0];
  // The segment whose forecast leans most on Best Case, and the deals that decide it.
  const leaning = [...w.segments].sort((x, y) => y.winRateForecast - y.commit - (x.winRateForecast - x.commit))[0].segment;
  const bestCase = ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === leaning && o.isSqo && !o.isClosed && o.forecastCategory === "Best Case" && quarterOf(o.closeDate) === CURRENT_QUARTER).sort((x, y) => y.amount - x.amount).slice(0, 3);
  // An account with two open deals needs the deal ID, or a deal to close reads like the one that slipped.
  const openNames = ds.opportunities.filter((o) => o.type === "New Logo" && !o.isClosed).map((o) => o.accountName);
  const repeats = new Set(openNames.filter((n, k) => openNames.indexOf(n) !== k));
  const day = (d: string) => shortDate(d).split(",")[0];
  const joined = (xs: typeof bestCase) => xs.map((o, k) => <Fragment key={o.oppId}>{k ? (k === xs.length - 1 ? " and " : ", ") : ""}<Link className="text-link hover:underline" href={`/deals/${o.oppId}`}>{o.accountName}</Link> ({repeats.has(o.accountName) ? `${o.oppId}, ` : ""}{usd(o.amount)}, closes {day(o.closeDate)})</Fragment>);
  // The step from won to forecast, by CRM category: the same sum as the headline.
  const wr = segmentWinRates(ds);
  const open = ds.opportunities.filter((o) => o.type === "New Logo" && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === CURRENT_QUARTER);
  const fromOpen = (c: "Commit" | "Best Case" | "Pipeline") => open.filter((o) => (c === "Pipeline" ? o.forecastCategory !== "Commit" && o.forecastCategory !== "Best Case" : o.forecastCategory === c)).reduce((a, o) => a + o.amount * wr[o.segment], 0);
  const openQ4 = (segment?: string) => dealsHref({ segment, status: "open", type: "New Logo", quarter: "current", title: `${segment ?? "All"} open Q4 deals in the forecast` });

  return (
    <div className="space-y-4">
      {/* Forecast */}
      <Section
        id="forecast"
        title={`Q4 lands at ${usd(w.forecast.value)}, ${w.forecast.value < w.quota ? `${usd(w.quota - w.forecast.value)} short of` : `${usd(w.forecast.value - w.quota)} over`} the ${usd(w.quota)} quota`}
        takeaway={`Do: start with ${behind.segment}, at ${pct(behind.winRateForecast / behind.quota)} of quota${(behind.coverage ?? 0) < need(behind) ? ` with ${ratioX(behind.coverage)} coverage against the ${ratioX(need(behind))} it needs` : ""}.`}
      >
        <ScrollArea label="Forecast by segment">
          <table className="phone-2 tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Segment</Th>
                <Th right metric="projectedAttainment">% of quota (line = 100%)</Th>
                <Th right metric="forecastRange">Forecast</Th>
                <Th right metric="quota">Quota</Th>
                <Th right metric="won">Won</Th>
                <Th right metric="commit">Commit (incl. won)</Th>
                <Th right metric="bestCase">Best Case (incl. Commit)</Th>
              </tr>
            </thead>
            <tbody>
              {[...w.segments].sort((x, y) => x.winRateForecast / x.quota - y.winRateForecast / y.quota).map((s) => {
                const att = s.winRateForecast / s.quota;
                return (
                  <tr key={s.segment} className="border-b border-black/5">
                    <td className="h-9 px-2 py-1 sm:px-3 font-medium">{s.segment}<span className="block text-xs font-normal text-ink-2 sm:hidden"><L href={openQ4(s.segment)}>{usd(s.winRateForecast)}</L> of {usd(s.quota)}</span></td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right">
                      <AttBar value={att} />
                    </td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right"><L strong href={openQ4(s.segment)}>{usd(s.winRateForecast)}</L></td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right">{usd(s.quota)}</td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right">
                      <L href={dealsHref({ segment: s.segment, status: "won", type: "New Logo", quarter: "current", title: `${s.segment} closed won this quarter` })}>{usd(s.won)}</L>
                    </td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right">
                      <L href={dealsHref({ segment: s.segment, forecast: "commit", type: "New Logo", quarter: "current", title: `${s.segment} Commit (won + open Commit)` })}>{usd(s.commit)}</L>
                    </td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right">
                      <L href={dealsHref({ segment: s.segment, forecast: "bestcase", type: "New Logo", quarter: "current", title: `${s.segment} Best Case (won + Commit + Best Case)` })}>{usd(s.bestCase)}</L>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-black/20 font-semibold">
                <td className="h-9 px-2 py-1 sm:px-3">Total<span className="block text-xs font-normal text-ink-2 sm:hidden"><L href={openQ4()}>{usd(w.forecast.value)}</L> of {usd(w.quota)}</span></td>
                <td className="h-9 px-2 py-1 sm:px-3 text-right"><AttBar value={w.forecast.attainment} range={[w.forecast.low / w.quota, w.forecast.high / w.quota]} /></td>
                <td className="h-9 px-2 py-1 sm:px-3 text-right"><L strong href={openQ4()}>{usd(w.forecast.value)}</L></td>
                <td className="h-9 px-2 py-1 sm:px-3 text-right">{usd(w.quota)}</td>
                <td className="h-9 px-2 py-1 sm:px-3 text-right"><L href={dealsHref({ status: "won", type: "New Logo", quarter: "current", title: "Closed won this quarter" })}>{usd(w.won.now)}</L></td>
                <td className="h-9 px-2 py-1 sm:px-3 text-right">
                  <L href={dealsHref({ forecast: "commit", type: "New Logo", quarter: "current", title: "Commit (won + open Commit)" })}>{usd(w.commit.now)}</L>
                </td>
                <td className="h-9 px-2 py-1 sm:px-3 text-right">
                  <L href={dealsHref({ forecast: "bestcase", type: "New Logo", quarter: "current", title: "Best Case (won + Commit + Best Case)" })}>{usd(w.bestCase.now)}</L>
                </td>
              </tr>
            </tbody>
          </table>
        </ScrollArea>
        <p className="mt-3 text-sm">{usd(w.won.now)} won + {(["Commit", "Best Case", "Pipeline"] as const).map((c, k) => <Fragment key={c}>{k > 0 && " + "}{usd(fromOpen(c))} from open {c}</Fragment>)} = {usd(w.forecast.value)}. <span className="text-ink-2">Each open deal counts at its segment&apos;s past win rate.</span></p>
        <p className="mt-2 text-sm">The range is {usd(w.forecast.low)}–{usd(w.forecast.high)}{w.forecast.high < w.quota ? `, so even the top misses quota by ${usd(w.quota - w.forecast.high)}` : ""}.{overstated > 0 && ` Without ${looseNames}'s overstated ${usd(overstated)}, the forecast is ${usd(w.forecast.value - overstated)}${w.forecast.value - overstated < w.forecast.low ? ", below that range" : ""}.`} <span className="text-ink-2">The range (the bracket on the Total bar) applies this method&apos;s best and worst miss at week 7, Q1–Q3.</span></p>
        <h3 className="mt-6 text-sm font-semibold">Three asks for Thursday&apos;s call</h3>
        <p className="mt-0.5 text-xs text-ink-2">Deals that close before Thursday, {day(CALL)} need their answer on Monday.</p>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-sm max-sm:space-y-2 max-sm:leading-6 max-sm:[&_a]:py-1">
          {w.segments.filter((x) => x.commit > x.winRateForecast * 1.05).map((x) => (
            <li key={x.segment}><span className="font-medium">{MANAGERS[x.segment]}</span> defends {joined(commitDeals(x.segment))}: at {x.segment}&apos;s {pct(wr[x.segment])} win rate, that {usd(commitDeals(x.segment).reduce((a, o) => a + o.amount, 0))} is worth about {usd(commitDeals(x.segment).reduce((a, o) => a + o.amount * wr[x.segment], 0))}.</li>
          ))}
          <li><span className="font-medium">{MANAGERS[leaning]}</span> says which of {joined(bestCase)} are real.</li>
          <li><span className="font-medium">{[...new Set(shaky.map((o) => o.ownerName.split(" ")[0]))].sort().join(", ").replace(/, ([^,]*)$/, " and $1")}</span> fill in the missing qualification fields behind <Link className="text-link hover:underline" href={dealsHref({ ids: shaky.map((o) => o.oppId), title: "Late-stage deals resting on placeholder fields" })}>{usd(shaky.reduce((x, o) => x + o.amount, 0))} of late-stage pipeline</Link> by Thursday.</li>
        </ul>
      </Section>

      {/* Coverage */}
      <Section
        id="coverage"
        title={(() => {
          const short = byShortfall.filter((x) => (x.coverage ?? 0) < need(x));
          const dry = short.filter((x) => x.pace.runRate < 500).map((x) => x.segment);
          return short.length ? `${short.map((x) => x.segment).join(" and ")} ${short.length === 1 ? "is" : "are"} short of pipeline${dry.length ? `; ${dry.join(" and ")} added none for Q4 in the last month` : ""}` : "Every segment has the coverage it needs";
        })()}
        subtitle={`Q4 pipeline added a week over the last month: ${byShortfall.map((s) => `${s.segment} ${usd(s.pace.runRate)}`).join(", ")}.`}
        takeaway={`Do: ${byShortfall.filter((x) => (x.coverage ?? 0) < need(x)).map((x) => `${MANAGERS[x.segment]} (${x.segment})`).join(" and ")} bring a Q1 pipeline plan by Friday, November 20, as pipeline created now rarely closes in Q4.${noQ1.length ? ` So ${noQ1.length === 1 ? "does" : "do"} ${noQ1.map((x) => `${MANAGERS[x.segment]} (${x.segment})`).join(" and ")}, with no Q1 pipeline yet.` : ""}`}
      >
        <ScrollArea label="Coverage by segment">
          <table className="phone-2 tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Segment</Th>
                <Th right metric="coverage">Coverage (line = needed)</Th>
                <Th right metric="requiredCoverage">Needed</Th>
                <Th right metric="winRate">Past win rate</Th>
                <Th right metric="openPipeline">Open Q4 pipeline</Th>
                <Th right>Open Q1 FY27 pipeline</Th>
              </tr>
            </thead>
            <tbody>
              {byShortfall.map((s) => {
                const closed = ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === s.segment && o.isSqo && o.isClosed).length;
                const next = ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === s.segment && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === "Q1 FY2027");
                const ratio = (s.coverage ?? 0) / need(s);
                return (
                  <tr key={s.segment} className="h-9 border-b border-black/5 hover:bg-[#f6f7f9]">
                    <td className="px-2 py-1 font-medium sm:px-3">{s.segment}<span className="block text-xs font-normal text-ink-2 sm:hidden">needs {ratioX(need(s))}, <L href={openQ4(s.segment)}>{usd(s.openPipeline)}</L> open</span></td>
                    <td className="px-2 py-1 text-right sm:px-3">
                      <CellBar value={s.coverage ?? 0} max={5} target={need(s)} tone={ratio >= 1 ? "neutral" : ratio >= 0.85 ? "warn" : "bad"} text={ratioX(s.coverage)} />
                    </td>
                    <td className="px-2 py-1 text-right sm:px-3">{ratioX(need(s))}</td>
                    <td className="px-2 py-1 text-right sm:px-3">{pct(1 / (s.requiredCoverage ?? 3))} <span className="text-xs text-ink-2">of {closed}</span></td>
                    <td className="px-2 py-1 text-right sm:px-3"><L href={openQ4(s.segment)}>{usd(s.openPipeline)}</L></td>
                    <td className="px-2 py-1 text-right sm:px-3">
                      {next.length ? <L href={dealsHref({ ids: next.map((o) => o.oppId), title: `${s.segment} open pipeline closing in Q1 FY2027` })}>{usd(next.reduce((x, o) => x + o.amount, 0))}</L> : usd(0)}
                    </td>
                  </tr>
                );
              })}
              {(() => {
                const next = ds.opportunities.filter((o) => o.type === "New Logo" && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === "Q1 FY2027");
                return (
                  <tr className="h-9 font-semibold">
                    <td className="px-2 py-1 sm:px-3">Total</td>
                    <td className="px-2 py-1 text-right sm:px-3">{ratioX(w.coverage.now)}</td>
                    <td className="px-2 py-1 text-right sm:px-3">–</td>
                    <td className="px-2 py-1 text-right sm:px-3">–</td>
                    <td className="px-2 py-1 text-right sm:px-3"><L href={openQ4()}>{usd(w.openPipeline.now)}</L></td>
                    <td className="px-2 py-1 text-right sm:px-3">{next.length ? <L href={dealsHref({ ids: next.map((o) => o.oppId), title: "Open pipeline closing in Q1 FY2027" })}>{usd(next.reduce((x, o) => x + o.amount, 0))}</L> : usd(0)}</td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </ScrollArea>
        <SourceNote>{`Open Q4 pipeline ÷ what's left of quota. Needed = 1 ÷ the segment's past win rate, and never under 3x. Win rates: SQOs closed since Nov 2025.${slipped.filter((d) => d.leftQuarter && quarterOf(d.opp.closeDate) === "Q1 FY2027").length ? ` ${usd(slipped.filter((d) => d.leftQuarter && quarterOf(d.opp.closeDate) === "Q1 FY2027").reduce((a, d) => a + d.opp.amount, 0))} of the Q1 pipeline slipped out of Q4 this week.` : ""}`}</SourceNote>
      </Section>

      {/* Reps */}
      <Section
        id="reps"
        title={(() => {
          const miss = aes.filter((r) => attTone(r.projectedAttainment) === "bad").length;
          const over = aes.filter((r) => r.flags.includes("Loose qualification")).map((r) => r.repName.split(" ")[0]);
          const by = loose.reduce((a, x) => a + (x.impact ?? 0), 0);
          return `${miss} AEs are heading for under 75% of Q4 quota${over.length ? `; ${over.join(" and ")}'s forecast is overstated${by ? ` by ${usd(by)}` : ""}` : ""}`;
        })()}
        subtitle="Forecast uses the same past-win-rate method as the headline, so the headline still includes any overstated part."
        takeaway={`Do: ${[...new Set(aes.filter((r) => attTone(r.projectedAttainment) === "bad" || r.flags.includes("Loose qualification")).map((r) => r.segment))].map((x) => `${MANAGERS[x]} (${x})`).join(", ")} take these into this week's 1:1s. Click a name for that AE's 1:1 view.`}
      >
        <ScrollArea label="AEs">
          <table className="phone-2 tabular w-full min-w-max sm:max-[1359px]:min-w-0 text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>AE</Th>
                <Th right metric="projectedAttainment">Forecast, % of quota (line = 100%)</Th>
                <Th className="hidden sm:table-cell">What to work on</Th>
                <Th right metric="repForecast">Forecast</Th>
                <Th right metric="commit">Commit</Th>
              </tr>
            </thead>
            <tbody>
              {focus.map((r, k) => (
                <Fragment key={r.repId}>
                {focus[0].flags.includes("Loose qualification") && (k === 0 || (!r.flags.includes("Loose qualification") && focus[k - 1].flags.includes("Loose qualification"))) && <tr className="border-b border-black/5 bg-[#f6f7f9]"><th scope="colgroup" colSpan={5} className="!pl-3 px-2 py-1.5 text-left text-xs font-semibold sm:px-3">{k === 0 ? "Forecast in doubt" : "Furthest from quota"}</th></tr>}
                <tr className="h-9 border-b border-black/5 hover:bg-[#f6f7f9]">
                  <td className="px-2 py-1 font-medium sm:whitespace-nowrap sm:px-3">
                    <L strong href={oneOnOne(r.repId, r.repName)}>{r.repName}</L>
                    <span className="ml-1 text-xs text-ink-2">{r.segment}</span>
                    <span className="block w-[150px] text-xs font-normal text-ink-2 sm:hidden">{todo.get(r.repId)}{r.flags.includes("Loose qualification") ? `; !\u00a0overstated, nearer ${pct(nearer(r.repId, r.projectedAttainment, r.winRateForecast))}` : ""}. Forecast {usd(r.winRateForecast)}</span>
                  </td>
                  <td className="px-2 py-1 text-right sm:px-3">
                    <AttBar value={r.projectedAttainment} tone={r.flags.includes("Loose qualification") ? "good" : undefined} />
                  </td>
                  <td className="hidden px-2 py-1 sm:table-cell sm:px-3">
                    {coach.get(r.repId)?.tone === "good" ? <span className="text-ink-2">{todo.get(r.repId)}</span> : <L href={nextDeal.get(r.repId) ? `/deals/${nextDeal.get(r.repId)!.oppId}` : coach.get(r.repId)?.text === "Review recent losses" ? dealsHref({ owner: r.repId, status: "lost", type: "New Logo", title: `${r.repName}: lost deals` }) : oneOnOne(r.repId, r.repName)}>{todo.get(r.repId)}</L>}
                    {nextDeal.get(r.repId) && <span className="text-xs text-ink-2"> ({repeats.has(nextDeal.get(r.repId)!.accountName) ? `${nextDeal.get(r.repId)!.oppId}, ` : ""}{usd(nextDeal.get(r.repId)!.amount)})</span>}
                    {r.flags.includes("Loose qualification") && <> <Pill tone="warn" title={`The forecast uses the segment win rate; this AE wins ${pct(r.conv.winRate)} of SQOs.`}>Overstated: nearer {pct(nearer(r.repId, r.projectedAttainment, r.winRateForecast))}</Pill></>}
                    {r.ramp && r.flags.includes("Behind ramp") && <span className="text-xs text-ink-2"> ({r.ramp.sqos} of {r.ramp.target} SQOs)</span>}
                  </td>
                  <td className="px-2 py-1 text-right sm:px-3"><L href={dealsHref({ owner: r.repId, status: "open", type: "New Logo", quarter: "current", title: `${r.repName}: open Q4 pipeline` })}>{usd(r.winRateForecast)}</L></td>
                  <td className="px-2 py-1 text-right sm:px-3"><L href={dealsHref({ owner: r.repId, forecast: "commit", type: "New Logo", quarter: "current", title: `${r.repName}: Commit (won + open Commit)` })}>{usd(r.commit)}</L></td>
                </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </ScrollArea>
        {focus.length < aes.length && <p className="mt-3 text-sm [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center"><L href="/analysis/reps">See all {aes.length} AEs →</L></p>}
      </Section>

      <ScrollToHash />
      {/* What moved: waterfall plus the slipped deals */}
      <Section
        id="waterfall"
        title={`${seg ?? "Q4"} pipeline ${moved < 0 ? "fell" : "grew"} ${usd(Math.abs(moved))} this week${pushedOut?.amount ? `; ${usd(pushedOut.amount)} slipped out of Q4${!seg && leftSegs.length === 1 ? `, all ${leftSegs[0]}` : ""}` : biggest?.amount ? `; biggest change: ${biggest.step.toLowerCase()}, ${usd(biggest.amount)}` : ""}`}
        subtitle={`Open Q4 new-logo pipeline, ${shortDate("2026-11-06")} to ${shortDate(w.asOf)}. Click a bar for its deals.`}
        takeaway={left.length || lostSegs.length ? `Do: before Thursday's forecast call, ${[left.length ? `${people(leftSegs)} ${leftSegs.length === 1 ? "gets" : "get"} a reason and a dated next step on each slipped deal` : "", lostSegs.length ? `${people(lostSegs)} ${lostSegs.length === 1 ? "logs" : "log"} a loss reason on each lost deal` : ""].filter(Boolean).join("; ")}.` : undefined}
        actions={
          <nav aria-label="Segment filter" className="flex gap-1.5 text-xs">
            {[undefined, ...SEGMENTS].map((s) => (
              <Link key={s ?? "all"} href={`/pipeline${s || step ? `?${new URLSearchParams({ ...(s ? { segment: s } : {}), ...(step ? { step } : {}) })}` : ""}#waterfall`} aria-current={seg === s ? "true" : undefined} className={segment(seg === s)}>
                {s ?? "All"}
              </Link>
            ))}
          </nav>
        }
      >
        <WaterfallChart
          data={wfData}
          axisFrom={axisFrom}
          emphasis={pushedOut?.amount ? "Slipped out" : biggest?.amount ? biggest.step : undefined}
          label="Waterfall of pipeline change this week"
          hrefs={Object.fromEntries(wf.steps.map((x) => [x.step, `/pipeline?${new URLSearchParams({ ...(seg ? { segment: seg } : {}), step: x.step })}#waterfall`]))}
        />
        <ChartLinks label="Deals behind" current={step ? `${step} (${stepDeals.length})` : undefined} links={wf.steps.filter((x) => x.oppIds.length > 0).map((x) => ({ label: `${x.step} (${x.oppIds.length})`, href: `/pipeline?${new URLSearchParams({ ...(seg ? { segment: seg } : {}), step: x.step })}#waterfall` }))} />
        {step && stepDeals.length > 0 && (
          <div className="mt-3">
            <SimpleTable
              rightFrom={3}
              phoneHide={[1, 2]}
              head={["Deal", "Owner", { label: "Stage now", metric: "stage" }, { label: "Amount", metric: "amount" }, { label: "Close date (Nov 6 → 13)", metric: "closeDate" }]}
              rows={[...stepDeals].sort((x, y) => byId.get(y)!.amount - byId.get(x)!.amount).map((id) => {
                const o = byId.get(id)!;
                return [
                  <Link key={id} className="text-link hover:underline" href={`/deals/${id}`}>{o.accountName}{repeats.has(o.accountName) && ` (${id})`}</Link>,
                  o.ownerName,
                  o.isWon ? "Won" : o.isClosed ? "Lost" : o.stage.slice(4),
                  usd(o.amount),
                  o.prev && o.prev.closeDate !== o.closeDate ? `${shortDate(o.prev.closeDate)} → ${shortDate(o.closeDate)}` : shortDate(o.closeDate),
                ];
              })}
            />
            <Link className="mt-2 inline-block text-xs font-medium text-link hover:underline" href={dealsHref({ ids: stepDeals, quarter: undefined, title: `${step} this week${seg ? ` · ${seg}` : ""}` })}>
              Open these {stepDeals.length} deals →
            </Link>
            {step === "Slipped out" && <p className="mt-1 text-xs text-ink-2">Amounts are today&apos;s; last week these deals were {usd(stepDeals.reduce((x, id) => x + (byId.get(id)!.prev?.amount ?? byId.get(id)!.amount), 0))}.</p>}
          </div>
        )}
        <p id="slipped" className="mt-2 scroll-mt-20 text-xs text-ink-2">{[axisFrom > 0 ? `The axis starts at $${axisFrom / 1e6}M, so compare the changes, not the size of the totals.` : "", seg && wf.steps.some((x) => !x.amount) ? `No change from: ${wf.steps.filter((x) => !x.amount).map((x) => x.step.toLowerCase()).join(", ")}.` : "", stayed > 0 ? `${stayed} more ${stayed === 1 ? "deal" : "deals"} pushed the date but ${stayed === 1 ? "stays" : "stay"} in Q4.` : ""].filter(Boolean).join(" ")}</p>
      </Section>

      {/* Track record */}
      <Section
        id="accuracy"
        title="Track record: we missed by less than the CRM's stage probabilities"
        subtitle="Both forecasts are rebuilt from what the CRM showed at week 7 of each quarter."
      >
        <p className="mb-3 max-w-[115ch] text-sm">Our method missed by {span(record.map((b) => b.winRateError))}; the CRM&apos;s by {span(record.map((b) => b.error))}. <span className="text-ink-2">The line is the actual; bars run to 60% either side.</span></p>
        <SimpleTable
          phoneHide={[2, 3]}
          leftCols={[1]}
          head={["Quarter", { label: "Forecast error at week 7", metric: "forecastAccuracy" }, "Our forecast", "Actual"]}
          rows={record.map((b) => [
            <span key="q">{b.quarter}</span>,
            <span key="f" className="inline-flex flex-col items-end gap-1 py-1.5">
              {([["Ours", b.winRateError], ["CRM", b.error]] as const).map(([who, v]) => (
                <span key={who} className="inline-flex items-center"><span className="mr-2 inline-block w-8 text-left text-xs text-ink-2">{who}</span><ZeroBar wide strong={who === "Ours"} value={v} max={0.6} text={miss(v)} /></span>
              ))}
            </span>,
            usd(b.winRateForecastAtWeek7),
            usd(b.actual),
          ])}
        />
      </Section>
    </div>
  );
}
