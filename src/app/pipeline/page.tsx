import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BacktestChart, CountLine, CoverageChart, SourceStackChart, WaterfallChart } from "@/components/charts";
import { ManagerCalls } from "@/components/ManagerCalls";
import { InfoTip, PageHeader, Pill, Section, SimpleTable, SourceNote, TableView, Th } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { monthLabel, pct, ratioX, shortDate, usd } from "@/lib/format";
import { categoryMigration, creationPace, slippedDeals, waterfall, WATERFALL_STEPS, type WaterfallStep } from "@/lib/history";
import { dealsHref } from "@/lib/links";
import { funnelBySource, pipelineCreatedByMonth, repScorecard, SEGMENTS } from "@/lib/metrics";
import { buildWbr } from "@/lib/wbr";

export const metadata: Metadata = { title: "Pipeline & forecast" };
const SMALL_SAMPLE = 30;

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
  const zQual = zOf(reps.map((r) => r.conv.sqlToSqo));
  const zWin = zOf(reps.map((r) => r.conv.winRate));
  const zCell = (z: number | null) =>
    z === null ? "–" : <span className={Math.abs(z) >= 1.5 ? "font-semibold text-[#a32020]" : "text-ink-2"}>{z >= 0 ? "+" : "−"}{Math.abs(z).toFixed(1)}</span>;

  const created = pipelineCreatedByMonth(ds).map((m) => ({ label: monthLabel(m.month), ...m.bySource }));
  const entOutbound = [...new Set(ds.opportunities.map((o) => o.createdDate.slice(0, 7)))]
    .sort()
    .filter((m) => m >= "2025-11" && m <= "2026-11")
    .map((m) => ({
      label: monthLabel(m),
      value: ds.opportunities.filter((o) => o.segment === "ENT" && o.source === "Outbound" && o.type === "New Logo" && o.createdDate.startsWith(m)).length,
    }));

  return (
    <div className="space-y-4">
      {/* Forecast */}
      <Section
        id="forecast"
        title={`Q4 lands at ${usd(w.forecast.value)} (range ${usd(w.forecast.low)}–${usd(w.forecast.high)}) against ${usd(w.quota)}`}
        subtitle="Three views of the same quarter: what reps call (commit / best case), what the CRM stages imply, and what history says deals like these actually close at."
        takeaway={`Trust the win-rate method: rebuilt at week 7 of Q1–Q3 it was within ±${pct(w.forecast.backtestMeanAbsErr)} of actual. The stage-probability number (${usd(w.stageForecast.value)}) ran ${pct(w.stageForecast.backtestMeanErr)} high on average, so the CRM stages are too optimistic.`}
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
                    <td className="px-3 py-1.5 text-right">{usd(s.stageForecast)}</td>
                    <td className="px-3 py-1.5 text-right font-medium">{usd(s.winRateForecast)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Pill tone={att >= 0.97 ? "good" : att >= 0.85 ? "warn" : "bad"}>{pct(att)}</Pill>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-black/20 font-semibold">
                <td className="px-3 py-1.5">Total</td>
                <td className="px-3 py-1.5 text-right">{usd(w.quota)}</td>
                <td className="px-3 py-1.5 text-right">{usd(w.won.now)}</td>
                <td className="px-3 py-1.5 text-right">
                  <Link className="text-series-1 hover:underline" href={dealsHref({ forecast: "commit", type: "New Logo", quarter: "current", title: "Commit (won + open Commit)" })}>{usd(w.commit.now)}</Link>
                </td>
                <td className="px-3 py-1.5 text-right">
                  <Link className="text-series-1 hover:underline" href={dealsHref({ forecast: "bestcase", type: "New Logo", quarter: "current", title: "Best case (won + Commit + Best Case)" })}>{usd(w.bestCase.now)}</Link>
                </td>
                <td className="px-3 py-1.5 text-right">{usd(w.stageForecast.value)}</td>
                <td className="px-3 py-1.5 text-right">{usd(w.forecast.value)}</td>
                <td className="px-3 py-1.5 text-right">{pct(w.forecast.attainment)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <SourceNote>Win-rate forecast = closed won + Σ open Q4 SQO amount × the segment&apos;s historical SQO win rate.</SourceNote>

        <h3 className="mt-6 text-sm font-semibold">Managers call {usd(w.commit.now)} in Commit; the model says {usd(w.forecast.value)}</h3>
        <ManagerCalls rows={w.segments.map((s) => ({ segment: s.segment, quota: s.quota, model: s.winRateForecast, commit: s.commit }))} />
        <p className={`mt-3 rounded-md px-3 py-2 text-sm ${w.reach.reachable ? "bg-[#fff4d6]" : "bg-[#fde8e8]"}`}>
          <span className="font-medium">Is quota still reachable? {w.reach.reachable ? "Yes, but only at our best pace." : "Not at any pace we have achieved."}</span> Closing the {usd(w.gap.now)} gap needs {usd(w.reach.neededPerWeek)} of bookings a week for the last {w.weeksLeft} weeks. The best 6-week finish of Q1–Q3 averaged {usd(w.reach.bestPacePerWeek)} a week.
        </p>

        <h3 className="mt-6 text-sm font-semibold">Backtest: the stage-probability method ran high every quarter; the win-rate method stayed within ±{pct(w.forecast.backtestMeanAbsErr)}</h3>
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
        title="Enterprise is the only segment below 3x coverage"
        subtitle="Open Q4 new-logo SQO pipeline ÷ remaining gap to quota. Required coverage = 1 ÷ the segment's historical SQO win rate."
        takeaway="Mid-Market clears 3x but its win rate implies it needs about 4.8x, so the flat 3x target hides a second gap. Enterprise needs pipeline created this week to close in-quarter; with a 120-day cycle, most of the fix belongs in Q1."
      >
        <CoverageChart
          label="Coverage by segment against the 3x target"
          data={w.segments.map((s) => ({ segment: s.segment, coverage: s.coverage ?? 0, required: s.requiredCoverage }))}
          hrefs={Object.fromEntries(w.segments.map((s) => [s.segment, dealsHref({ segment: s.segment, status: "open", type: "New Logo", quarter: "current", title: `${s.segment} open Q4 pipeline` })]))}
        />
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
                    <td className="px-3 py-1.5 text-right">{usd(s.gap)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-series-1 hover:underline" href={dealsHref({ segment: s.segment, status: "open", type: "New Logo", quarter: "current", title: `${s.segment} open Q4 pipeline` })}>
                        {usd(s.openPipeline)}
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Pill tone={(s.coverage ?? 0) >= 3 ? "good" : (s.coverage ?? 0) >= 2.5 ? "warn" : "bad"}>{ratioX(s.coverage)}</Pill>
                    </td>
                    <td className="px-3 py-1.5 text-right text-ink-2">{ratioX(s.coveragePrev)}</td>
                    <td className="px-3 py-1.5 text-right">
                      {ratioX(s.requiredCoverage)}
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
            head={["Deal", "Owner", "Segment", { label: "Amount", metric: "amount" }, { label: "Close date moved (Nov 6 → 13)", metric: "slipped" }, "Days pushed", "Times pushed"]}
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
        title="Partner deals convert best but are 12% of pipeline"
        subtitle="New-logo funnel by source, all of FY2026 (Nov 2025 – Nov 2026)."
        takeaway="Partner leads become SQLs at about 1.5x the inbound rate, win more often and close two to three weeks faster. Enterprise outbound creation fell sharply after mid-July, which is why Enterprise coverage is thin now."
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
                  <td className="px-3 py-1.5 text-right">{pct(f.conv.sqlToSqo)}</td>
                  <td className="px-3 py-1.5 text-right">
                    {pct(f.conv.winRate)}
                    {f.conv.closedSqos < SMALL_SAMPLE && <span className="ml-1 text-[11px] text-ink-2">(n={f.conv.closedSqos})</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right">{f.avgWonCycleDays ? Math.round(f.avgWonCycleDays) : "–"}</td>
                  <td className="px-3 py-1.5 text-right">{usd(f.avgWonAmount)}</td>
                  <td className="px-3 py-1.5 text-right">{pct(f.shareOfNewLogoOpps)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">October was the biggest creation month; partner adds the least every month</h3>
            <SourceStackChart label="Pipeline created by month, stacked by source" data={created} />
            <TableView>
              <SimpleTable head={["Month", "Inbound", "Outbound", "Partner", "Expansion"]} rows={created.map((c) => [c.label, usd(c.Inbound), usd(c.Outbound), usd(c.Partner), usd(c.Expansion)])} />
            </TableView>
            <SourceNote>November is a partial month (to Nov 13).</SourceNote>
          </div>
          <div>
            <h3 className="text-sm font-semibold">Enterprise outbound creation fell to about 1–2 opps a month after July</h3>
            <CountLine label="Enterprise outbound opportunities created per month" name="ENT outbound opps" data={entOutbound} />
            <TableView>
              <SimpleTable head={["Month", "Opps"]} rows={entOutbound.map((m) => [m.label, m.value])} />
            </TableView>
          </div>
        </div>
      </Section>

      {/* Reps */}
      <Section
        id="reps"
        title="Tyler Brooks is a statistical outlier on both qualification and win rate"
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
                <Th right metric="coverage">Coverage</Th>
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
                  <td className="px-3 py-1.5 text-right">{usd(r.won)}</td>
                  <td className="px-3 py-1.5 text-right">{usd(r.openPipeline)}</td>
                  <td className="px-3 py-1.5 text-right">{ratioX(r.coverage)}</td>
                  <td className="px-3 py-1.5 text-right">{pct(r.projectedAttainment)}</td>
                  <td className="px-3 py-1.5 text-right">
                    {pct(r.conv.sqlToSqo)} <span className="text-[11px] text-ink-2">({r.conv.sqls})</span>
                  </td>
                  <td className="px-3 py-1.5 text-right">{zCell(zQual(r.conv.sqlToSqo))}</td>
                  <td className="px-3 py-1.5 text-right">
                    {pct(r.conv.winRate)} <span className={`text-[11px] ${r.conv.closedSqos < 15 ? "text-[#7a5300]" : "text-ink-2"}`}>({r.conv.closedSqos}{r.conv.closedSqos < 15 ? ", small" : ""})</span>
                  </td>
                  <td className="px-3 py-1.5 text-right">{zCell(zWin(r.conv.winRate))}</td>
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
