import Link from "next/link";
import { WaterfallChart } from "@/components/charts";
import { Narrative } from "@/components/Narrative";
import { KpiTile, PageHeader, Pill, Section, SimpleTable, SourceNote, TableView, type Tone } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { delta, pct, ratioX, shortDate, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { buildWbr } from "@/lib/wbr";
import { templateNarrative } from "@/lib/narrative";

export default async function Home() {
  const ds = await getDataset();
  const w = buildWbr(ds);
  const tone: Tone = w.status === "on track" ? "good" : w.status === "at risk" ? "warn" : "bad";
  const quarterRisks = w.risks.filter((r) => r.horizon === "quarter").slice(0, 3);
  const structural = w.risks.filter((r) => r.horizon === "structural");
  const wfData = [
    { name: "Last week", value: w.waterfall.start, kind: "total" as const },
    ...w.waterfall.steps.map((s) => ({ name: s.step, value: ["Created", "Pulled in", "Increased"].includes(s.step) ? s.amount : -s.amount, kind: (["Created", "Pulled in", "Increased"].includes(s.step) ? "in" : "out") as "in" | "out" })),
    { name: "Today", value: w.waterfall.end, kind: "total" as const },
  ];
  const ent = w.segments.find((s) => s.segment === "ENT")!;

  return (
    <>
      <PageHeader
        title="Weekly business review"
        lead={`${w.quarter}, week ${w.week} of 13 (${w.weeksLeft} weeks left). New-logo bookings only; expansion is tracked against the account managers' quota.`}
      />

      {/* 1. Answer first */}
      <section aria-labelledby="verdict" className="rounded-lg border border-black/10 bg-white p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={tone}>Q4 {w.status}</Pill>
          <span className="text-xs text-ink-2">Forecast method: historical win rate (backtest error ±{pct(w.forecast.backtestMeanAbsErr)})</span>
        </div>
        <h2 id="verdict" className="mt-3 text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
          We land Q4 at about {usd(w.forecast.value)} against a {usd(w.quota)} quota ({pct(w.forecast.attainment)}), {usd(w.shortfall)} short.
        </h2>
        <p className="mt-2 max-w-3xl text-sm text-ink-2">
          Likely range {usd(w.forecast.low)}–{usd(w.forecast.high)}. The CRM&apos;s stage-probability forecast says {usd(w.stageForecast.value)}, but it ran{" "}
          {pct(w.stageForecast.backtestMeanErr)} high on average in Q1–Q3, so we don&apos;t lead with it. The biggest single driver is Enterprise:{" "}
          {ratioX(ent.coverage)} coverage against the 3x target.{" "}
          <Link href="/pipeline#forecast" className="font-medium text-series-1 hover:underline">
            How the forecast is built →
          </Link>
        </p>
      </section>

      {/* 2. Tiles with week-over-week change */}
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile metric="quota" value={usd(w.quota)} sub={<span>New logo, all AEs</span>} />
        <KpiTile metric="won" value={usd(w.won.now)} deltaText={delta(w.won.now - w.won.prev)} deltaGood={w.won.now >= w.won.prev} href={dealsHref({ status: "won", type: "New Logo", quarter: "current", title: "Closed won this quarter" })} />
        <KpiTile metric="commit" value={usd(w.commit.now)} deltaText={delta(w.commit.now - w.commit.prev)} deltaGood={w.commit.now >= w.commit.prev} />
        <KpiTile metric="openPipeline" value={usd(w.openPipeline.now)} deltaText={delta(w.openPipeline.now - w.openPipeline.prev)} deltaGood={w.openPipeline.now >= w.openPipeline.prev} href={dealsHref({ status: "open", type: "New Logo", quarter: "current", title: "Open Q4 new-logo pipeline" })} />
        <KpiTile metric="gap" value={usd(w.gap.now)} deltaText={delta(w.gap.now - w.gap.prev)} deltaGood={w.gap.now <= w.gap.prev} />
        <KpiTile metric="coverage" value={ratioX(w.coverage.now)} deltaText={delta((w.coverage.now ?? 0) - (w.coverage.prev ?? 0), "x")} deltaGood={(w.coverage.now ?? 0) >= (w.coverage.prev ?? 0)} sub={<span>target 3.0x</span>} />
      </div>

      {/* 3. Risks */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {quarterRisks.map((r, k) => (
          <article key={r.id} className="flex flex-col rounded-lg border border-black/10 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-2">Risk {k + 1} · this quarter</span>
              <Pill tone="bad">{r.impactLabel.split(" (")[0]}</Pill>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{r.title}</h3>
            <p className="mt-1 text-sm text-ink-2">{r.finding}</p>
            <p className="mt-3 text-sm">
              <span className="font-medium">Do: </span>
              {r.recommendation}
            </p>
            <p className="mt-1 text-xs text-ink-2">
              Owner: {r.owner} · By: {r.timing}
            </p>
            <Link href={r.evidenceHref} className="mt-auto pt-3 text-xs font-medium text-series-1 hover:underline">
              See the deals →
            </Link>
          </article>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Section
            title={`Q4 pipeline ${w.waterfall.end < w.waterfall.start ? "shrank" : "grew"} ${usd(Math.abs(w.waterfall.end - w.waterfall.start))} this week`}
            subtitle={`New-logo SQO pipeline closing in Q4, ${shortDate("2026-11-06")} → ${shortDate(w.asOf)}`}
            takeaway={`Won and lost deals leaving the pipeline is normal late in the quarter. The worry is "Pushed out": ${w.slipped.leftQuarter} deals (${usd(w.slipped.leftQuarterAmount)}) moved their close date into next quarter.`}
          >
            <WaterfallChart data={wfData} label="Waterfall of Q4 pipeline change from last week to today" />
            <TableView>
              <SimpleTable
                head={["Step", "Amount", "Deals", ""]}
                rows={[
                  ["Last week", usd(w.waterfall.start, { exact: true }), "", ""],
                  ...w.waterfall.steps.map((s) => [
                    s.step,
                    usd(s.amount, { exact: true }),
                    s.deals,
                    s.deals ? <Link key={s.step} className="text-series-1 hover:underline" href={`/pipeline?step=${encodeURIComponent(s.step)}#waterfall`}>deals</Link> : "",
                  ]),
                  ["Today", usd(w.waterfall.end, { exact: true }), "", ""],
                ]}
              />
              <SourceNote>Reconciles to the dollar: {w.waterfall.reconciles ? "yes" : "no"}.</SourceNote>
            </TableView>
          </Section>
        </div>
        <div className="lg:col-span-2">
          <Narrative wbr={w} fallback={templateNarrative(w)} />
        </div>
      </div>

      <div className="mt-4" />
      <Section title="Fix in the plan, not this quarter" subtitle="Structural issues: they won't move Q4, but they shape next year's plan and the comp/territory design." >
        <ul className="divide-y divide-black/5">
          {structural.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="max-w-3xl">
                <p className="text-sm font-medium">{r.title}</p>
                <p className="mt-0.5 text-sm text-ink-2">{r.finding}</p>
                <p className="mt-1 text-sm">
                  <span className="font-medium">Do: </span>
                  {r.recommendation} <span className="text-xs text-ink-2">({r.owner}, {r.timing})</span>
                </p>
              </div>
              <div className="text-right">
                <div className="text-sm font-semibold">{r.impactLabel}</div>
                <Link href={r.evidenceHref} className="text-xs font-medium text-series-1 hover:underline">
                  Evidence →
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
