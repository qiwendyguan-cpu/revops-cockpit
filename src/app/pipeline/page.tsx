import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BacktestChart, CountLine, CoverageChart, SourceStackChart, WaterfallChart } from "@/components/charts";
import { ManagerCalls } from "@/components/ManagerCalls";
import { ChartLinks, InfoTip, PageHeader, Pill, Section, SimpleTable, SourceNote, TableView, Th } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { monthLabel, pct, ratioX, shortDate, usd } from "@/lib/format";
import { categoryMigration, creationPace, slippedDeals, waterfall, WATERFALL_STEPS, type WaterfallStep } from "@/lib/history";
import { dealsHref } from "@/lib/links";
import { funnelBySource, pipelineCreatedByMonth, outboundPace, repScorecard, SEGMENTS, stageFunnel } from "@/lib/metrics";
import { buildWbr } from "@/lib/wbr";

export const metadata: Metadata = { title: "Pipeline & forecast" };
const SMALL_SAMPLE = 15;

/** A number that drills to the deals behind it. */
function L({ href, children, strong }: { href: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <Link className={`text-series-1 hover:underline ${strong ? "font-medium" : ""}`} href={href}>
      {children}
    </Link>
  );
}

export default function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  return (
    <>
      <PageHeader
        title="Pipeline & forecast"
        lead="Where Q4 lands, how confident we are, what moved this week, and which segments, sources and reps explain it. Every number links to the deals behind it."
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
    ...wf.steps.map((s) => {
      const inflow = ["Created", "Pulled in", "Increased"].includes(s.step);
      return { name: s.step, value: inflow ? s.amount : -s.amount, kind: (inflow ? "in" : "out") as "in" | "out" };
    }),
    { name: "Today", value: wf.end, kind: "total" as const },
  ];
  const stepDeals = step ? wf.steps.find((s) => s.step === step)!.oppIds : [];
  const byId = new Map(ds.opportunities.map((o) => [o.oppId, o]));
  const slipped = slippedDeals(ds);
  const funnel = funnelBySource(ds);
  const reps = repScorecard(ds);
  const mig = categoryMigration(ds);
  const zOf = (vals: (number | null)[]) => {
    const xs = vals.filter((v): v is number => v !== null);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
    return (v: number | null) => (v === null || !sd ? null : (v - mean) / sd);
  };
  // z-scores use only reps with enough deals; small samples are shown but not scored.
  const zQual = zOf(reps.map((r) => (r.conv.sqls >= SMALL_SAMPLE ? r.conv.sqlToSqo : null)));
  const zWin = zOf(reps.map((r) => (r.conv.closedSqos >= SMALL_SAMPLE ? r.conv.winRate : null)));
  const zCell = (z: number | null) =>
    z === null ? "–" : <span className={Math.abs(z) >= 1.5 ? "font-semibold text-[#a32020]" : "text-ink-2"}>{z >= 0 ? "+" : "−"}{Math.abs(z).toFixed(1)}</span>;

  const createdRaw = pipelineCreatedByMonth(ds);
  const funnelAll = stageFunnel(ds);
  const funnelSeg = SEGMENTS.map((sg) => ({ seg: sg, f: stageFunnel(ds, (o) => o.segment === sg) }));
  const outlierRep = reps.find((r) => r.flags.includes("Loose qualification"));
  const funnelRep = outlierRep ? stageFunnel(ds, (o) => o.ownerId === outlierRep.repId) : null;
  const funnelRest = outlierRep ? stageFunnel(ds, (o) => o.ownerId !== outlierRep.repId) : null;
  const worstStep = funnelAll.steps.reduce((a, b) => ((b.rate ?? 1) < (a.rate ?? 1) ? b : a));
  const stageShort = (st: string) => st.replace(/^\d - /, "");
  const fs = Object.fromEntries(funnel.map((f) => [f.source, f])) as Record<string, (typeof funnel)[number] | undefined>;
  const segName = (x: string) => ({ SMB: "SMB", MM: "Mid-Market", ENT: "Enterprise" })[x] ?? x;
  const entPace = outboundPace(ds, "ENT");
  const entBefore = entPace.before.toFixed(1);
  const entAfter = entPace.after.toFixed(1);
  const created = createdRaw.map((m) => ({ label: monthLabel(m.month), ...m.bySource }));
  const entOutboundMonths = [...new Set(ds.opportunities.map((o) => o.createdDate.slice(0, 7)))]
    .sort()
    .filter((m) => m >= "2025-11" && m <= "2026-11");
  const entOutbound = entOutboundMonths
    .map((m) => ({
      label: monthLabel(m),
      value: ds.opportunities.filter((o) => o.segment === "ENT" && o.source === "Outbound" && o.type === "New Logo" && o.createdDate.startsWith(m)).length,
    }));

  const openQ4 = (segment?: string) => dealsHref({ segment, status: "open", type: "New Logo", quarter: "current", title: `${segment ?? "All"} open Q4 deals the forecast weights` });

  return (
    <div className="space-y-4">
      {/* Forecast */}
      <Section
        id="forecast"
        title={`Q4 lands at ${usd(w.forecast.value)} (range ${usd(w.forecast.low)}–${usd(w.forecast.high)}) against ${usd(w.quota)}`}
        subtitle="Three views of the same quarter: what reps call (commit / best case), what the CRM stages imply, and what history says deals like these actually close at."
        takeaway={`Trust the win-rate method: rebuilt at week 7 of Q1–Q3 it missed actual by ${pct(w.forecast.backtestMeanAbsErr)} on average (worst quarter ${pct(w.forecast.backtestMaxAbsErr)}). The stage-probability number (${usd(w.stageForecast.value)}) ran ${pct(w.stageForecast.backtestMeanErr)} high on average${w.stageForecast.backtestMinErr > 0 ? ", and high in every quarter" : ""}, so the CRM stages are too optimistic.`}
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Segment</Th>
                <Th right metric="quota">Quota</Th>
                <Th right metric="won">Won</Th>
                <Th right metric="commit">Commit</Th>
                <Th right metric="bestCase">Best case</Th>
                <Th right metric="expected">Stage-prob.</Th>
                <Th right metric="forecastRange">Win-rate forecast</Th>
                <Th right metric="projectedAttainment">% of quota</Th>
              </tr>
            </thead>
            <tbody>
              {w.segments.map((s) => {
                const att = s.winRateForecast / s.quota;
                return (
                  <tr key={s.segment} className="border-b border-black/5">
                    <td className="px-3 py-1.5 font-medium">{s.segment}</td>
                    <td className="px-3 py-1.5 text-right">{usd(s.quota)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-series-1 hover:underline" href={dealsHref({ segment: s.segment, status: "won", type: "New Logo", quarter: "current", title: `${s.segment} closed won this quarter` })}>
                        {usd(s.won)}
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-series-1 hover:underline" href={dealsHref({ segment: s.segment, forecast: "commit", type: "New Logo", quarter: "current", title: `${s.segment} Commit (won + open Commit)` })}>{usd(s.commit)}</Link>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-series-1 hover:underline" href={dealsHref({ segment: s.segment, forecast: "bestcase", type: "New Logo", quarter: "current", title: `${s.segment} Best case (won + Commit + Best Case)` })}>{usd(s.bestCase)}</Link>
                    </td>
                    <td className="px-3 py-1.5 text-right"><L href={openQ4(s.segment)}>{usd(s.stageForecast)}</L></td>
                    <td className="px-3 py-1.5 text-right"><L strong href={openQ4(s.segment)}>{usd(s.winRateForecast)}</L></td>
                    <td className="px-3 py-1.5 text-right">
                      <Pill tone={att >= 0.97 ? "good" : att >= 0.85 ? "warn" : "bad"}>{pct(att)}</Pill>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-black/20 font-semibold">
                <td className="px-3 py-1.5">Total</td>
                <td className="px-3 py-1.5 text-right">{usd(w.quota)}</td>
                <td className="px-3 py-1.5 text-right"><L href={dealsHref({ status: "won", type: "New Logo", quarter: "current", title: "Closed won this quarter" })}>{usd(w.won.now)}</L></td>
                <td className="px-3 py-1.5 text-right">
                  <Link className="text-series-1 hover:underline" href={dealsHref({ forecast: "commit", type: "New Logo", quarter: "current", title: "Commit (won + open Commit)" })}>{usd(w.commit.now)}</Link>
                </td>
                <td className="px-3 py-1.5 text-right">
                  <Link className="text-series-1 hover:underline" href={dealsHref({ forecast: "bestcase", type: "New Logo", quarter: "current", title: "Best case (won + Commit + Best Case)" })}>{usd(w.bestCase.now)}</Link>
                </td>
                <td className="px-3 py-1.5 text-right"><L href={openQ4()}>{usd(w.stageForecast.value)}</L></td>
                <td className="px-3 py-1.5 text-right"><L href={openQ4()}>{usd(w.forecast.value)}</L></td>
                <td className="px-3 py-1.5 text-right">{pct(w.forecast.attainment)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <SourceNote>Win-rate forecast = closed won + Σ open Q4 SQO amount × the segment&apos;s historical SQO win rate.</SourceNote>

        <h3 className="mt-6 text-sm font-semibold">Managers call {usd(w.commit.now)} in Commit; the model says {usd(w.forecast.value)}</h3>
        <ManagerCalls rows={w.segments.map((s) => ({ segment: s.segment, quota: s.quota, model: s.winRateForecast, commit: s.commit }))} />
        <div className={`mt-3 rounded-md px-3 py-2 text-sm ${w.reach.reachable ? "bg-[#fff4d6]" : "bg-[#fde8e8]"}`}>
          <p>
            <span className="font-medium">
              {w.reach.unreachableSince ? `Quota has been out of reach since week ${w.reach.unreachableSince.week}.` : "Quota is still reachable, at our best pace."}
            </span>{" "}
            Each week below asks: given what had closed, what weekly pace did the rest of the quarter need, and has any past quarter sustained that pace over the same number of closing weeks? Q4 quota ({usd(w.quota)}) is {pct(w.quota / w.reach.bestQuarter.won - 1)} above our best quarter ({w.reach.bestQuarter.quarter}, {usd(w.reach.bestQuarter.won)}), so the plan was set out of reach.
          </p>
          <SimpleTable
            head={["Week ending", { label: "Won to date", metric: "won" }, { label: "Needed / week after", metric: "closingsNeeded" }, { label: "Best pace ever, same stretch", metric: "bestPaceEver" }, "Reachable?"]}
            rows={w.reach.byWeek.map((b) => [
              `W${b.week} · ${shortDate(b.end)}`,
              usd(b.wonBy),
              usd(b.neededPerWeek),
              usd(b.bestPace),
              <Pill key={b.week} tone={b.reachable ? "good" : "bad"}>{b.reachable ? "Yes" : "No"}</Pill>,
            ])}
          />
        </div>

        <h3 className="mt-6 text-sm font-semibold">Backtest: the stage-probability method ran {pct(w.stageForecast.backtestMeanErr)} high on average; the win-rate method missed by {pct(w.forecast.backtestMeanAbsErr)} (worst {pct(w.forecast.backtestMaxAbsErr)})</h3>
        <BacktestChart
          label="Backtest of two forecast methods against actual bookings for Q1 to Q3"
          data={w.backtest.map((b) => ({ quarter: b.quarter.slice(0, 2), stage: b.stageForecast, winRate: b.winRateForecast, actual: b.actual }))}
        />
        <TableView>
          <SimpleTable
            head={["Quarter", "Stage-prob. forecast", "Error", "Win-rate forecast", "Error", "Actual"]}
            rows={w.backtest.map((b) => [b.quarter, usd(b.stageForecast), pct(b.stageError), usd(b.winRateForecast), pct(b.winRateError), usd(b.actual)])}
          />
        </TableView>
        <SourceNote>
          Reconstructed, not stored history: each deal&apos;s stage at week 7 is inferred from how far through its cycle it was, and it uses final close dates (so it can&apos;t see deals that slipped out). Win rates are measured over the full year, including the quarter being tested, which flatters that method. Treat the band as a guide, not a guarantee.
        </SourceNote>
      </Section>

      {/* Coverage */}
      <Section
        id="coverage"
        title={(() => {
          const below = w.segments.filter((x) => (x.coverage ?? 0) < 3).map((x) => x.segment);
          return below.length === 0 ? "Every segment is at or above 3x coverage" : below.length === 1 ? `${segName(below[0])} is the only segment below 3x coverage` : `${below.join(" and ")} are below 3x coverage`;
        })()}
        subtitle="Open Q4 new-logo SQO pipeline ÷ remaining gap to quota. Required coverage = 1 ÷ the segment's historical SQO win rate."
        takeaway={[
          ...w.segments
            .filter((x) => (x.coverage ?? 0) >= 3 && (x.requiredCoverage ?? 0) > (x.coverage ?? 0))
            .map((x) => `${segName(x.segment)} clears 3x but its win rate implies it needs about ${ratioX(x.requiredCoverage)}, so the flat 3x target hides a second gap.`),
          `Pipeline created now rarely closes this quarter, so most of the fix for a thin segment belongs in next quarter's plan.`,
        ].join(" ")}
      >
        <CoverageChart
          label="Coverage by segment against the 3x target"
          data={w.segments.map((s) => ({ segment: s.segment, coverage: s.coverage ?? 0, required: s.requiredCoverage }))}
          hrefs={Object.fromEntries(w.segments.map((s) => [s.segment, dealsHref({ segment: s.segment, status: "open", type: "New Logo", quarter: "current", title: `${s.segment} open Q4 pipeline` })]))}
        />
        <ChartLinks label="Open pipeline" links={w.segments.map((s) => ({ label: `${s.segment} ${ratioX(s.coverage)}`, href: openQ4(s.segment) }))} />
        <div className="mt-3 overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Segment</Th>
                <Th right metric="gap">Gap</Th>
                <Th right metric="openPipeline">Open pipeline</Th>
                <Th right metric="coverage">Coverage</Th>
                <Th right metric="priorWeek">Last week</Th>
                <Th right metric="requiredCoverage">Required</Th>
                <Th right metric="neededPerWeek">Pipeline needed / week</Th>
                <Th right metric="createdPerWeek">Created / week (last 4)</Th>
              </tr>
            </thead>
            <tbody>
              {w.segments.map((s) => {
                const pace = creationPace(ds, s.gap, s.openPipeline, 3, s.segment as never);
                const closed = ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === s.segment && o.isSqo && o.isClosed).length;
                return (
                  <tr key={s.segment} className="border-b border-black/5">
                    <td className="px-3 py-1.5 font-medium">{s.segment}</td>
                    <td className="px-3 py-1.5 text-right"><L href={dealsHref({ segment: s.segment, status: "won", type: "New Logo", quarter: "current", title: `${s.segment} won so far (gap = quota − won)` })}>{usd(s.gap)}</L></td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-series-1 hover:underline" href={dealsHref({ segment: s.segment, status: "open", type: "New Logo", quarter: "current", title: `${s.segment} open Q4 pipeline` })}>
                        {usd(s.openPipeline)}
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Link href={openQ4(s.segment)} className="hover:opacity-80">
                        <Pill tone={(s.coverage ?? 0) >= Math.max(3, s.requiredCoverage ?? 3) ? "good" : (s.coverage ?? 0) >= 0.85 * Math.max(3, s.requiredCoverage ?? 3) ? "warn" : "bad"}>{ratioX(s.coverage)}</Pill>
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-right text-ink-2"><L href={`/pipeline?segment=${s.segment}#waterfall`}>{ratioX(s.coveragePrev)}</L></td>
                    <td className="px-3 py-1.5 text-right">
                      <L href={dealsHref({ segment: s.segment, status: "closed", type: "New Logo", title: `${s.segment} closed SQOs (required coverage = 1 ÷ win rate)` })}>{ratioX(s.requiredCoverage)}</L>
                      {closed < SMALL_SAMPLE && <span className="ml-1 text-[11px] text-ink-2">(n={closed}, small sample)</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right">{pace.shortfall > 0 ? usd(pace.requiredPerWeek) : "–"}</td>
                    <td className="px-3 py-1.5 text-right">{usd(pace.runRate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <SourceNote>&quot;Pipeline needed / week&quot; = pipeline short of 3x ÷ weeks left until week 9, after which new pipeline rarely closes in-quarter.</SourceNote>
      </Section>

      {/* Waterfall */}
      <Section
        id="waterfall"
        title={`What moved this week${seg ? ` (${seg})` : ""}: ${usd(wf.start)} → ${usd(wf.end)}`}
        subtitle={`Q4 new-logo SQO pipeline, ${shortDate("2026-11-06")} → ${shortDate(w.asOf)}. Start + inflows − outflows = end, to the dollar (${wf.reconciles ? "reconciles" : "does not reconcile"}).`}
        actions={
          <nav aria-label="Segment filter" className="flex gap-1 text-xs">
            {[undefined, ...SEGMENTS].map((s) => (
              <Link key={s ?? "all"} href={`/pipeline${s ? `?segment=${s}` : ""}#waterfall`} aria-current={seg === s ? "true" : undefined} className={`rounded-md border px-2 py-1 ${seg === s ? "border-ink bg-ink text-white" : "border-black/15"}`}>
                {s ?? "All"}
              </Link>
            ))}
          </nav>
        }
      >
        <WaterfallChart
          data={wfData}
          label="Waterfall of pipeline change this week"
          hrefs={Object.fromEntries(wf.steps.map((x) => [x.step, `/pipeline?${new URLSearchParams({ ...(seg ? { segment: seg } : {}), step: x.step })}#waterfall`]))}
        />
        <ChartLinks label="Deals behind" links={wf.steps.filter((x) => x.oppIds.length > 0).map((x) => ({ label: `${x.step} (${x.oppIds.length})`, href: `/pipeline?${new URLSearchParams({ ...(seg ? { segment: seg } : {}), step: x.step })}#waterfall` }))} />
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {wf.steps.map((s) => (
            <Link
              key={s.step}
              href={`/pipeline?${new URLSearchParams({ ...(seg ? { segment: seg } : {}), step: s.step })}#waterfall`}
              className={`rounded-full border px-2.5 py-1 ${step === s.step ? "border-ink bg-ink text-white" : "border-black/15 hover:border-black/40"}`}
            >
              {s.step}: {usd(s.amount)} · {s.oppIds.length} deals
            </Link>
          ))}
        </div>
        {step && (
          <div className="mt-3 overflow-x-auto">
            <SimpleTable
              rightFrom={3}
              head={["Deal", "Owner", { label: "Stage now", metric: "stage" }, { label: "Amount Nov 6", metric: "amount" }, { label: "Amount Nov 13", metric: "amount" }, { label: "Close date (Nov 6 → 13)", metric: "closeDate" }]}
              rows={stepDeals.map((id) => {
                const o = byId.get(id)!;
                return [
                  <Link key={id} className="text-series-1 hover:underline" href={`/deals/${id}`}>{o.accountName}</Link>,
                  o.ownerName,
                  o.isWon ? "Won" : o.isClosed ? "Lost" : o.stage.slice(4),
                  o.prev ? usd(o.prev.amount) : "new",
                  usd(o.amount),
                  o.prev && o.prev.closeDate !== o.closeDate ? `${shortDate(o.prev.closeDate)} → ${shortDate(o.closeDate)}` : shortDate(o.closeDate),
                ];
              })}
            />
            <Link className="mt-2 inline-block text-xs font-medium text-series-1 hover:underline" href={dealsHref({ ids: stepDeals, quarter: undefined, title: `${step} this week${seg ? ` · ${seg}` : ""}` })}>
              Open these {stepDeals.length} deals in deal inspection →
            </Link>
          </div>
        )}
      </Section>

      {/* Category migration */}
      <Section
        id="migration"
        title={`${(mig.cells.get("Commit→Left Q4")?.ids.length ?? 0) + (mig.cells.get("Commit→Lost")?.ids.length ?? 0)} Commit deals fell out of the quarter this week`}
        subtitle="Q4 new-logo deals by forecast category last week (rows) → today (columns), valued at last week's amount. Click a cell for the deals."
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <caption className="sr-only">Forecast category last week versus today</caption>
            <thead className="border-b border-black/10">
              <tr>
                <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-ink-2">
                  Last week ↓ / Today → <InfoTip metric="categoryMigration" />
                </th>
                {mig.cols.map((c) => (
                  <th key={c} scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {mig.rows.map((r) => (
                <tr key={r} className="border-b border-black/5">
                  <th scope="row" className="px-3 py-1.5 text-left font-medium">{r}</th>
                  {mig.cols.map((c) => {
                    const cell = mig.cells.get(`${r}→${c}`);
                    const bad = (r === "Commit" || r === "Best Case") && (c === "Lost" || c === "Left Q4");
                    const good = c === "Won" || (r !== "Commit" && c === "Commit");
                    return (
                      <td key={c} className={`px-3 py-1.5 text-right ${cell && bad ? "bg-[#fde8e8]" : cell && good ? "bg-[#e7f6ea]" : ""}`}>
                        {cell ? (
                          <Link className="text-series-1 hover:underline" href={dealsHref({ ids: cell.ids, title: `${r} last week → ${c} today` })}>
                            {cell.ids.length} · {usd(cell.amount)}
                          </Link>
                        ) : (
                          <span className="text-ink-2">–</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <SourceNote>Red = deals that leadership was counting on and lost or pushed; green = upgrades and wins. The diagonal is deals that didn&apos;t change category.</SourceNote>
      </Section>

      {/* Slipped */}
      <Section
        id="slipped"
        title={`${slipped.filter((s) => s.leftQuarter).length} deals slipped out of Q4 this week`}
        subtitle={`${slipped.length} open deals pushed their close date in the last 7 days. Those that left the quarter are listed first.`}
      >
        <div className="overflow-x-auto">
          <SimpleTable
            rightFrom={3}
            head={["Deal", "Owner", "Segment", { label: "Amount", metric: "amount" }, { label: "Close date moved (Nov 6 → 13)", metric: "slipped" }, { label: "Days pushed", metric: "daysPushed" }, { label: "Times pushed", metric: "timesPushed" }]}
            rows={slipped.map((s) => [
              <Link key={s.opp.oppId} className="text-series-1 hover:underline" href={`/deals/${s.opp.oppId}`}>{s.opp.accountName}</Link>,
              s.opp.ownerName,
              s.opp.segment,
              usd(s.opp.amount),
              <span key="d" className={s.leftQuarter ? "font-medium text-[#a32020]" : ""}>{shortDate(s.fromDate)} → {shortDate(s.toDate)}</span>,
              s.daysPushed,
              s.opp.closeDatePushes,
            ])}
          />
        </div>
      </Section>

      {/* Sources */}
      <Section
        id="sources"
        title={`Partner deals ${(fs.Partner?.conv.winRate ?? 0) > Math.max(fs.Inbound?.conv.winRate ?? 0, fs.Outbound?.conv.winRate ?? 0) ? "win most often" : "convert well"} but are ${pct(fs.Partner?.shareOfNewLogoOpps)} of new-logo opps`}
        subtitle="New-logo funnel by source, all of FY2026 (Nov 2025 – Nov 2026)."
        takeaway={`Partner deals win ${pct(fs.Partner?.conv.winRate)} of closed SQOs vs ${pct(fs.Inbound?.conv.winRate)} inbound and ${pct(fs.Outbound?.conv.winRate)} outbound, and close in ${Math.round(fs.Partner?.avgWonCycleDays ?? 0)} days vs ${Math.round(fs.Inbound?.avgWonCycleDays ?? 0)} inbound. Enterprise outbound creation fell after mid-July (${entBefore} opps/month before, ${entAfter} after), which is why Enterprise coverage is thin now.`}
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Source</Th>
                <Th right metric="leads">Leads</Th>
                <Th right metric="leadToSql">Lead → SQL</Th>
                <Th right metric="sqlToSqo">SQL → SQO</Th>
                <Th right metric="winRate">Win rate</Th>
                <Th right metric="cycle">Cycle (days)</Th>
                <Th right metric="acv">Avg won</Th>
                <Th right metric="shareOfOpps">Share of opps</Th>
              </tr>
            </thead>
            <tbody>
              {funnel.map((f) => (
                <tr key={f.source} className="border-b border-black/5">
                  <td className="px-3 py-1.5 font-medium">
                    <Link className="text-series-1 hover:underline" href={dealsHref({ source: f.source, type: "New Logo", quarter: undefined, title: `${f.source} new-logo deals` })}>
                      {f.source}
                    </Link>
                  </td>
                  <td className="px-3 py-1.5 text-right">{f.leads}</td>
                  <td className="px-3 py-1.5 text-right">{pct(f.leadToSql)}</td>
                  <td className="px-3 py-1.5 text-right"><L href={dealsHref({ source: f.source, type: "New Logo", title: `${f.source} new-logo opportunities (SQL → SQO)` })}>{pct(f.conv.sqlToSqo)}</L></td>
                  <td className="px-3 py-1.5 text-right">
                    <L href={dealsHref({ source: f.source, type: "New Logo", status: "closed", title: `${f.source} closed SQOs (win rate)` })}>{pct(f.conv.winRate)}</L>
                    {f.conv.closedSqos < SMALL_SAMPLE && <span className="ml-1 text-[11px] text-ink-2">(n={f.conv.closedSqos})</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right">{f.avgWonCycleDays ? Math.round(f.avgWonCycleDays) : "–"}</td>
                  <td className="px-3 py-1.5 text-right"><L href={dealsHref({ source: f.source, type: "New Logo", status: "won", title: `${f.source} won deals` })}>{usd(f.avgWonAmount)}</L></td>
                  <td className="px-3 py-1.5 text-right">{pct(f.shareOfNewLogoOpps)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">
              {(() => {
                const tot = createdRaw.map((m) => ({ m: m.month, t: Object.values(m.bySource).reduce((a, b) => a + b, 0) }));
                const best = tot.reduce((a, b) => (b.t > a.t ? b : a));
                return `${monthLabel(best.m)} created the most pipeline (${usd(best.t)}); partner is the smallest source overall`;
              })()}
            </h3>
            <SourceStackChart label="SQO pipeline by the month each deal became an SQO, stacked by source" data={created} />
            <ChartLinks label="Deals that became SQOs in" links={createdRaw.map((m) => ({ label: monthLabel(m.month), href: dealsHref({ sqoMonth: m.month, title: `Deals that became SQOs in ${monthLabel(m.month)} (all sources)` }) }))} />
            <TableView>
              <SimpleTable head={["Month", "Inbound", "Outbound", "Partner", "Expansion"]} rows={created.map((c) => [c.label, usd(c.Inbound), usd(c.Outbound), usd(c.Partner), usd(c.Expansion)])} />
            </TableView>
            <SourceNote>November is a partial month (to Nov 13).</SourceNote>
          </div>
          <div>
            <h3 className="text-sm font-semibold">Enterprise outbound creation fell from {entBefore} to {entAfter} opps a month after mid-July</h3>
            <CountLine label="Enterprise outbound opportunities created per month" name="ENT outbound opps" data={entOutbound} />
            <ChartLinks label="ENT outbound created in" links={entOutboundMonths.map((m) => ({ label: monthLabel(m), href: dealsHref({ created: m, segment: "ENT", source: "Outbound", type: "New Logo", title: `ENT outbound opps created in ${monthLabel(m)}` }) }))} />
            <TableView>
              <SimpleTable head={["Month", "Opps"]} rows={entOutbound.map((m) => [m.label, m.value])} />
            </TableView>
          </div>
        </div>
      </Section>

      {/* Stage funnel */}
      <Section
        id="stages"
        title={`Most deals are lost leaving ${stageShort(worstStep.stage)}: only ${pct(worstStep.rate)} move on${funnelRep && funnelRest ? `; ${outlierRep!.repName}'s deals stall at Qualified (${pct(funnelRep.steps[0].rate)} advance vs ${pct(funnelRest.steps[0].rate)} for everyone else)` : ""}`}
        subtitle={`Closed new-logo SQOs (${funnelAll.deals} deals). Won deals passed every stage; lost deals stop at the stage they were lost in. Click a "lost" count for the deals.`}
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>From stage → next</Th>
                <Th right metric="stageConversion">All</Th>
                {funnelSeg.map((x) => (
                  <Th key={x.seg} right metric="stageConversion">{x.seg}</Th>
                ))}
                {funnelRep && <Th right metric="stageConversion">{outlierRep!.repName.split(" ")[0]}</Th>}
                {funnelRest && <Th right metric="stageConversion">Rest of team</Th>}
                <Th right>Lost here</Th>
              </tr>
            </thead>
            <tbody>
              {funnelAll.steps.map((st, k) => {
                const cell = (f: ReturnType<typeof stageFunnel> | null) =>
                  f ? (
                    <>
                      {pct(f.steps[k].rate)} <span className={`text-[11px] ${f.steps[k].reached < SMALL_SAMPLE ? "text-[#7a5300]" : "text-ink-2"}`}>({f.steps[k].reached}{f.steps[k].reached < SMALL_SAMPLE ? ", small" : ""})</span>
                    </>
                  ) : null;
                return (
                  <tr key={st.stage} className={`border-b border-black/5 ${st.stage === worstStep.stage ? "bg-[#fff4d6]" : ""}`}>
                    <td className="px-3 py-1.5 font-medium">{stageShort(st.stage)} → {k + 1 < funnelAll.steps.length ? stageShort(funnelAll.steps[k + 1].stage) : "Won"}</td>
                    <td className="px-3 py-1.5 text-right">{cell(funnelAll)}</td>
                    {funnelSeg.map((x) => (
                      <td key={x.seg} className="px-3 py-1.5 text-right">{cell(x.f)}</td>
                    ))}
                    {funnelRep && <td className="px-3 py-1.5 text-right">{cell(funnelRep)}</td>}
                    {funnelRest && <td className="px-3 py-1.5 text-right">{cell(funnelRest)}</td>}
                    <td className="px-3 py-1.5 text-right">
                      <L href={dealsHref({ lostAt: st.stage, type: "New Logo", status: "lost", title: `New-logo SQOs lost at ${stageShort(st.stage)}` })}>{st.lostHere}</L>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <SourceNote>(n) = deals that reached the stage. The highlighted row is the leakiest step. Stage at loss comes from the CRM&apos;s stage history on each lost deal.</SourceNote>
      </Section>

      {/* Reps */}
      <Section
        id="reps"
        title={(() => {
          const out = reps.filter((r) => Math.abs(zQual(r.conv.sqls >= SMALL_SAMPLE ? r.conv.sqlToSqo : null) ?? 0) >= 1.5 && Math.abs(zWin(r.conv.closedSqos >= SMALL_SAMPLE ? r.conv.winRate : null) ?? 0) >= 1.5);
          return out.length ? `${out.map((r) => r.repName).join(", ")} ${out.length === 1 ? "is a statistical outlier" : "are statistical outliers"} on both qualification and win rate` : "No AE is an outlier on both qualification and win rate";
        })()}
        subtitle="Q4 new-logo, per AE. z = standard deviations from the AE average (|z| ≥ 1.5 in red); n = deals behind each rate."
        takeaway="Tyler Brooks qualifies far more of his SQLs than peers and wins far fewer, so his pipeline overstates what will close. Owen Patel is behind his ramp target for SQOs."
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>AE</Th>
                <Th>Seg.</Th>
                <Th right metric="quota">Q4 quota</Th>
                <Th right metric="won">Won</Th>
                <Th right metric="openPipeline">Open</Th>
                <Th right metric="coverage">Coverage (3x target)</Th>
                <Th right metric="commit">Commit</Th>
                <Th right metric="repForecast">Win-rate forecast (range)</Th>
                <Th right metric="projectedAttainment">Projected</Th>
                <Th right metric="sqlToSqo">SQL → SQO (n)</Th>
                <Th right metric="zScore">z</Th>
                <Th right metric="winRate">Win rate (n)</Th>
                <Th right metric="zScore">z</Th>
                <Th right metric="rampTarget">Ramp</Th>
                <Th>Flags</Th>
              </tr>
            </thead>
            <tbody>
              {reps.map((r) => (
                <tr key={r.repId} className="border-b border-black/5">
                  <td className="px-3 py-1.5 font-medium">
                    <Link className="text-series-1 hover:underline" href={dealsHref({ owner: r.repId, type: "New Logo", quarter: undefined, title: `${r.repName}'s new-logo deals` })}>
                      {r.repName}
                    </Link>
                  </td>
                  <td className="px-3 py-1.5">{r.segment}</td>
                  <td className="px-3 py-1.5 text-right">{usd(r.quota)}</td>
                  <td className="px-3 py-1.5 text-right"><L href={dealsHref({ owner: r.repId, status: "won", type: "New Logo", quarter: "current", title: `${r.repName}: won this quarter` })}>{usd(r.won)}</L></td>
                  <td className="px-3 py-1.5 text-right"><L href={dealsHref({ owner: r.repId, status: "open", type: "New Logo", quarter: "current", title: `${r.repName}: open Q4 pipeline` })}>{usd(r.openPipeline)}</L></td>
                  <td className="px-3 py-1.5 text-right">
                    <Link href={dealsHref({ owner: r.repId, status: "open", type: "New Logo", quarter: "current", title: `${r.repName}: open Q4 pipeline (coverage)` })} className="hover:opacity-80">
                      <Pill tone={(r.coverage ?? 0) >= 3 ? "good" : (r.coverage ?? 0) >= 2 ? "warn" : "bad"}>{ratioX(r.coverage)}</Pill>
                    </Link>
                  </td>
                  <td className="px-3 py-1.5 text-right"><L href={dealsHref({ owner: r.repId, forecast: "commit", type: "New Logo", quarter: "current", title: `${r.repName}: Commit (won + open Commit)` })}>{usd(r.commit)}</L></td>
                  <td className="px-3 py-1.5 text-right">
                    <L strong href={dealsHref({ owner: r.repId, type: "New Logo", quarter: "current", title: `${r.repName}: Q4 deals behind the forecast` })}>{usd(r.winRateForecast)}</L>{" "}
                    <span className="text-[11px] text-ink-2">({usd(r.winRateForecast * (w.forecast.low / w.forecast.value))}–{usd(r.winRateForecast * (w.forecast.high / w.forecast.value))})</span>
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <Pill tone={(r.projectedAttainment ?? 0) >= 0.97 ? "good" : (r.projectedAttainment ?? 0) >= 0.85 ? "warn" : "bad"}>{pct(r.projectedAttainment)}</Pill>
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <L href={dealsHref({ owner: r.repId, type: "New Logo", title: `${r.repName}: SQLs and SQOs` })}>{pct(r.conv.sqlToSqo)}</L>{" "}
                    <span className={`text-[11px] ${r.conv.sqls < SMALL_SAMPLE ? "text-[#7a5300]" : "text-ink-2"}`}>({r.conv.sqls}{r.conv.sqls < SMALL_SAMPLE ? ", small" : ""})</span>
                  </td>
                  <td className="px-3 py-1.5 text-right">{r.conv.sqls < SMALL_SAMPLE ? <span className="text-[11px] text-ink-2">n/a</span> : zCell(zQual(r.conv.sqlToSqo))}</td>
                  <td className="px-3 py-1.5 text-right">
                    <L href={dealsHref({ owner: r.repId, type: "New Logo", status: "closed", title: `${r.repName}: closed SQOs (win rate)` })}>{pct(r.conv.winRate)}</L>{" "}
                    <span className={`text-[11px] ${r.conv.closedSqos < SMALL_SAMPLE ? "text-[#7a5300]" : "text-ink-2"}`}>({r.conv.closedSqos}{r.conv.closedSqos < SMALL_SAMPLE ? ", small" : ""})</span>
                  </td>
                  <td className="px-3 py-1.5 text-right">{r.conv.closedSqos < SMALL_SAMPLE ? <span className="text-[11px] text-ink-2">n/a</span> : zCell(zWin(r.conv.winRate))}</td>
                  <td className="px-3 py-1.5 text-right">{r.ramp ? `${r.ramp.sqos}/${r.ramp.target} SQOs` : "–"}</td>
                  <td className="px-3 py-1.5">
                    <div className="flex flex-wrap gap-1">
                      {r.flags.map((f) => (
                        <Pill key={f} tone={f === "Loose qualification" || f === "Behind ramp" ? "bad" : "warn"}>{f}</Pill>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
