import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WaterfallChart } from "@/components/charts";
import { ChartLinks, PageHeader, Pill, Section, SimpleTable, Th } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { delta, pct, ratioX, shortDate, usd } from "@/lib/format";
import { backtest, creationPace, slippedDeals, waterfall, WATERFALL_STEPS, type WaterfallStep } from "@/lib/history";
import { dealsHref } from "@/lib/links";
import { repScorecard, SEGMENTS } from "@/lib/metrics";
import { buildWbr } from "@/lib/wbr";

export const metadata: Metadata = { title: "Pipeline & forecast" };
const SMALL_SAMPLE = 15;

/** A number that drills to the deals behind it. */
function L({ href, children, strong }: { href: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <Link className={`text-link hover:underline ${strong ? "font-medium" : ""}`} href={href}>
      {children}
    </Link>
  );
}

export default function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  return (
    <>
      <PageHeader
        title="Pipeline & forecast"
        lead="Where Q4 lands, which segment is short, what moved this week, and which AEs need attention. Every number links to its deals."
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
  const left = slipped.filter((d) => d.leftQuarter);
  const reps = repScorecard(ds);
  const segName = (x: string) => ({ SMB: "SMB", MM: "Mid-Market", ENT: "Enterprise" })[x] ?? x;

  const openQ4 = (segment?: string) => dealsHref({ segment, status: "open", type: "New Logo", quarter: "current", title: `${segment ?? "All"} open Q4 deals the forecast weights` });

  return (
    <div className="space-y-4">
      {/* Forecast */}
      <Section
        id="forecast"
        title={`Q4 lands at ${usd(w.forecast.value)} (range ${usd(w.forecast.low)}–${usd(w.forecast.high)}) against ${usd(w.quota)}`}
        subtitle={`${delta(w.forecast.change)} vs last week. Forecast = won + open Q4 SQOs × segment win rate; the range applies the best and worst Q1–Q3 misses (average ${pct(w.forecast.backtestMeanAbsErr)}).`}
        takeaway={`Managers commit ${usd(w.commit.now)} (won included); the model expects ${usd(w.forecast.value)} because it also counts Best Case and Pipeline deals at their win rate. ${(() => { const g = [...w.segments].sort((a, b) => (b.winRateForecast - b.commit) - (a.winRateForecast - a.commit))[0]; return `${g.segment} has the widest gap (${usd(g.winRateForecast - g.commit)}): ask its manager which uncommitted deals are real.`; })()}`}
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Segment</Th>
                <Th right metric="forecastRange">Forecast</Th>
                <Th right metric="projectedAttainment">% of quota</Th>
                <Th right metric="quota">Quota</Th>
                <Th right metric="won">Won</Th>
                <Th right metric="commit">Commit (incl. won)</Th>
                <Th right metric="bestCase">Best Case</Th>
              </tr>
            </thead>
            <tbody>
              {w.segments.map((s) => {
                const att = s.winRateForecast / s.quota;
                return (
                  <tr key={s.segment} className="border-b border-black/5">
                    <td className="px-3 py-1.5 font-medium">{s.segment}</td>
                    <td className="px-3 py-1.5 text-right"><L strong href={openQ4(s.segment)}>{usd(s.winRateForecast)}</L></td>
                    <td className="px-3 py-1.5 text-right">
                      <Pill tone={att >= 0.97 ? "good" : att >= 0.85 ? "warn" : "bad"}>{pct(att)}</Pill>
                    </td>
                    <td className="px-3 py-1.5 text-right">{usd(s.quota)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-link hover:underline" href={dealsHref({ segment: s.segment, status: "won", type: "New Logo", quarter: "current", title: `${s.segment} closed won this quarter` })}>
                        {usd(s.won)}
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-link hover:underline" href={dealsHref({ segment: s.segment, forecast: "commit", type: "New Logo", quarter: "current", title: `${s.segment} Commit (won + open Commit)` })}>{usd(s.commit)}</Link>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <L href={dealsHref({ segment: s.segment, forecast: "bestcase", type: "New Logo", quarter: "current", title: `${s.segment} Best Case (won + Commit + Best Case)` })}>{usd(s.bestCase)}</L>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-black/20 font-semibold">
                <td className="px-3 py-1.5">Total</td>
                <td className="px-3 py-1.5 text-right"><L href={openQ4()}>{usd(w.forecast.value)}</L></td>
                <td className="px-3 py-1.5 text-right">{pct(w.forecast.attainment)}</td>
                <td className="px-3 py-1.5 text-right">{usd(w.quota)}</td>
                <td className="px-3 py-1.5 text-right"><L href={dealsHref({ status: "won", type: "New Logo", quarter: "current", title: "Closed won this quarter" })}>{usd(w.won.now)}</L></td>
                <td className="px-3 py-1.5 text-right">
                  <Link className="text-link hover:underline" href={dealsHref({ forecast: "commit", type: "New Logo", quarter: "current", title: "Commit (won + open Commit)" })}>{usd(w.commit.now)}</Link>
                </td>
                <td className="px-3 py-1.5 text-right">
                  <L href={dealsHref({ forecast: "bestcase", type: "New Logo", quarter: "current", title: "Best Case (won + Commit + Best Case)" })}>{usd(w.bestCase.now)}</L>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <h3 id="accuracy" className="mt-6 scroll-mt-20 text-sm font-medium">How close this forecast came in past quarters</h3>
        <SimpleTable
          head={["Quarter", { label: "Forecast miss", metric: "forecastAccuracy" }, "Forecast at week 7", "Actual", "CRM stage forecast miss"]}
          rows={backtest(ds).map((b) => [b.quarter, pct(b.winRateError), usd(b.winRateForecastAtWeek7), usd(b.actual), pct(b.error)])}
        />
      </Section>

      {/* Coverage */}
      <Section
        id="coverage"
        title={(() => {
          const below = w.segments.filter((x) => (x.coverage ?? 0) < 3).map((x) => x.segment);
          return below.length === 0 ? "Every segment is at or above 3x coverage" : below.length === 1 ? `${segName(below[0])} is the only segment below 3x coverage` : `${below.join(" and ")} are below 3x coverage`;
        })()}
        subtitle="Open Q4 new-logo SQO pipeline ÷ remaining gap to quota. Required = 1 ÷ the segment's historical SQO win rate."
        takeaway={[
          ...w.segments
            .filter((x) => (x.coverage ?? 0) >= 3 && (x.requiredCoverage ?? 0) > (x.coverage ?? 0))
            .map((x) => `${segName(x.segment)} clears 3x but its win rate says it needs about ${ratioX(x.requiredCoverage)}.`),
          `Pipeline created now rarely closes this quarter, so a thin segment is fixed by working its late-stage deals now and building pipeline for Q1.`,
        ].join(" ")}
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Segment</Th>
                <Th right metric="coverage">Coverage</Th>
                <Th right metric="requiredCoverage">Required</Th>
                <Th right metric="gap">Gap</Th>
                <Th right metric="openPipeline">Open pipeline</Th>
                <Th right metric="createdPerWeek">Q4 pipeline added / week</Th>
              </tr>
            </thead>
            <tbody>
              {w.segments.map((s) => {
                const pace = creationPace(ds, s.gap, s.openPipeline, 3, s.segment as never);
                const closed = ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === s.segment && o.isSqo && o.isClosed).length;
                return (
                  <tr key={s.segment} className="border-b border-black/5">
                    <td className="px-3 py-1.5 font-medium">{s.segment}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Pill tone={(s.coverage ?? 0) >= Math.max(3, s.requiredCoverage ?? 3) ? "good" : (s.coverage ?? 0) >= 0.85 * Math.max(3, s.requiredCoverage ?? 3) ? "warn" : "bad"}>{ratioX(s.coverage)}</Pill>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {ratioX(s.requiredCoverage)}
                      {closed < SMALL_SAMPLE && <span className="ml-1 text-xs text-ink-2">(n={closed}, small sample)</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right">{usd(s.gap)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Link className="text-link hover:underline" href={openQ4(s.segment)}>
                        {usd(s.openPipeline)}
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-right">{usd(pace.runRate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      {/* What moved: waterfall plus the slipped deals */}
      <Section
        id="waterfall"
        title={`What moved this week${seg ? ` (${seg})` : ""}: ${usd(wf.start)} → ${usd(wf.end)}`}
        subtitle={`Q4 new-logo SQO pipeline, ${shortDate("2026-11-06")} → ${shortDate(w.asOf)}. Reconciles to the dollar. Click a bar for its deals.`}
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
        {step && (
          <div className="mt-3">
            <SimpleTable
              rightFrom={3}
              head={["Deal", "Owner", { label: "Stage now", metric: "stage" }, { label: "Amount", metric: "amount" }, { label: "Close date (Nov 6 → 13)", metric: "closeDate" }]}
              rows={stepDeals.map((id) => {
                const o = byId.get(id)!;
                return [
                  <Link key={id} className="text-link hover:underline" href={`/deals/${id}`}>{o.accountName}</Link>,
                  o.ownerName,
                  o.isWon ? "Won" : o.isClosed ? "Lost" : o.stage.slice(4),
                  usd(o.amount),
                  o.prev && o.prev.closeDate !== o.closeDate ? `${shortDate(o.prev.closeDate)} → ${shortDate(o.closeDate)}` : shortDate(o.closeDate),
                ];
              })}
            />
            <Link className="mt-2 inline-block text-xs font-medium text-link hover:underline" href={dealsHref({ ids: stepDeals, quarter: undefined, title: `${step} this week${seg ? ` · ${seg}` : ""}` })}>
              Open these {stepDeals.length} deals in deal inspection →
            </Link>
          </div>
        )}
        <p id="slipped" className="mt-4 scroll-mt-20 text-sm">
          <span className="font-medium">{left.length} deals worth {usd(left.reduce((x, d) => x + (d.opp.prev?.amount ?? d.opp.amount), 0))} (last week&apos;s amounts) slipped out of Q4.</span>{" "}
          <Link className="text-link hover:underline" href={dealsHref({ ids: left.map((d) => d.opp.oppId), title: "Deals that slipped out of Q4 this week" })}>See them →</Link>{" "}
          <span className="text-ink-2">{slipped.length - left.length} more pushed their date but stay in Q4.</span>
        </p>
      </Section>

      {/* Reps */}
      <Section
        id="reps"
        title={(() => {
          // Same rules as the WBR risk cards, so both pages name the same AEs.
          const need = reps.filter((r) => r.flags.includes("Loose qualification") || r.flags.includes("Behind ramp"));
          return need.length ? `${need.map((r) => r.repName).join(" and ")} need attention` : "No AE needs special attention this week";
        })()}
        subtitle="Q4 new-logo, per AE. The forecast uses the same win-rate method as the headline."
        takeaway="Tyler Brooks qualifies far more SQLs than peers and wins far fewer, so that pipeline overstates what will close. Owen Patel is behind the ramp target for SQOs."
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>AE</Th>
                <Th right metric="quota">Q4 quota</Th>
                <Th right metric="won">Won</Th>
                <Th right metric="coverage">Coverage</Th>
                <Th right metric="repForecast">Forecast</Th>
                <Th right metric="projectedAttainment">% of quota</Th>
                <Th>Flags</Th>
              </tr>
            </thead>
            <tbody>
              {reps.map((r) => (
                <tr key={r.repId} className="border-b border-black/5">
                  <td className="px-3 py-1.5 font-medium">
                    <Link className="text-link hover:underline" href={dealsHref({ owner: r.repId, type: "New Logo", quarter: "current", title: `${r.repName}: Q4 new-logo deals` })}>
                      {r.repName}
                    </Link>
                    <span className="ml-1 text-xs text-ink-2">{r.segment}</span>
                  </td>
                  <td className="px-3 py-1.5 text-right">{usd(r.quota)}</td>
                  <td className="px-3 py-1.5 text-right"><L href={dealsHref({ owner: r.repId, status: "won", type: "New Logo", quarter: "current", title: `${r.repName}: won this quarter` })}>{usd(r.won)}</L></td>
                  <td className="px-3 py-1.5 text-right">
                    <Pill tone={(r.coverage ?? 0) >= 3 ? "good" : (r.coverage ?? 0) >= 2 ? "warn" : "bad"}>{ratioX(r.coverage)}</Pill>
                  </td>
                  <td className="px-3 py-1.5 text-right"><L strong href={dealsHref({ owner: r.repId, status: "open", type: "New Logo", quarter: "current", title: `${r.repName}: open Q4 pipeline` })}>{usd(r.winRateForecast)}</L></td>
                  <td className="px-3 py-1.5 text-right">
                    {r.flags.includes("Loose qualification") ? (
                      // The forecast applies the segment win rate; this AE wins far less, so the % is overstated.
                      <Pill tone="warn" title="Uses the segment win rate; this AE wins far less, so the real figure is lower.">{pct(r.projectedAttainment)} · overstated</Pill>
                    ) : (
                      <Pill tone={(r.projectedAttainment ?? 0) >= 0.97 ? "good" : (r.projectedAttainment ?? 0) >= 0.85 ? "warn" : "bad"}>{pct(r.projectedAttainment)}</Pill>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <div className="flex flex-wrap gap-1">
                      {r.flags.map((f) => (
                        <Pill key={f} tone={f === "Loose qualification" || f === "Behind ramp" ? "bad" : "warn"}>{f}</Pill>
                      ))}
                    </div>
                    {r.flags.includes("Loose qualification") && (
                      <div className="mt-0.5 text-xs text-ink-2">
                        qualifies {pct(r.conv.sqlToSqo)} of SQLs, wins {pct(r.conv.winRate)}
                      </div>
                    )}
                    {r.ramp && r.flags.includes("Behind ramp") && (
                      <div className="mt-0.5 text-xs text-ink-2">
                        {r.ramp.sqos} of {r.ramp.target} ramp SQOs
                      </div>
                    )}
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
