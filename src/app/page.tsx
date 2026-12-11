import Link from "next/link";
import { WaterfallChart } from "@/components/charts";
import { Narrative } from "@/components/Narrative";
import { ChartLinks, Disclosure, PageHeader, Pill, type Tone } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, ratioX, usd } from "@/lib/format";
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
  const SEG_NAME: Record<string, string> = { SMB: "SMB", MM: "Mid-Market", ENT: "Enterprise" };
  const worstSeg = [...w.segments].sort((a, b) => b.quota - b.winRateForecast - (a.quota - a.winRateForecast))[0];
  const pushed = w.waterfall.steps.find((x) => x.step === "Pushed out")!;

  return (
    <>
      <PageHeader title="Weekly business review" lead={`${w.quarter}, week ${w.week} of 13 · new-logo bookings`} />

      {/* 1. Answer first: one sentence, one line */}
      <section aria-labelledby="verdict" className="rounded-lg border border-black/10 bg-white p-5">
        <Pill tone={tone}>Q4 {w.status}</Pill>
        <h2 id="verdict" className="mt-3 text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
          We land Q4 at about {usd(w.forecast.value)}, {usd(w.shortfall)} short of the {usd(w.quota)} quota.
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          {SEG_NAME[worstSeg.segment]} is the biggest gap.
        </p>
        <nav aria-label="Behind the forecast" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium">
          <Link className="text-series-1 hover:underline" href="/pipeline#forecast">Forecast by segment →</Link>
          <Link className="text-series-1 hover:underline" href={dealsHref({ forecast: "commit", type: "New Logo", quarter: "current", title: "Commit: closed won + open Commit deals" })}>Commit deals →</Link>
        </nav>
      </section>

      {/* 3. Three things to do this week */}
      <h2 className="mt-6 text-base font-semibold">This week</h2>
      <div className="mt-2 grid gap-4 lg:grid-cols-3">
        {quarterRisks.map((r, k) => (
          <article key={r.id} className="flex flex-col rounded-lg border border-black/10 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-2">{k + 1}</span>
              <span title={r.impactLabel}>
                <Pill tone="bad">{k === 0 ? `${r.tag}: ${r.impactLabel.split(" expected")[0]}` : r.tag}</Pill>
              </span>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{r.title}</h3>
            <p className="mt-2 text-sm">
              <span className="font-medium">Do: </span>
              {r.action}
            </p>
            <p className="mt-1 text-xs text-ink-2">
              {r.owner} · {r.timing}
            </p>
            <div className="mt-auto pt-3 text-xs">
              <Link href={r.evidenceHref} className="font-medium text-series-1 hover:underline">
                {r.evidenceLabel} →
              </Link>
              <details className="mt-2 text-ink-2">
                <summary className="cursor-pointer list-none hover:text-ink [&::-webkit-details-marker]:hidden">Why flagged, and the full plan ▸</summary>
                <p className="mt-1 text-[12px] font-medium text-ink">At stake: {r.impactLabel.split(" (")[0]}</p>
                <p className="mt-1 text-[12px]">{r.finding}</p>
                <p className="mt-1 text-[12px] text-ink">{r.recommendation}</p>
                <p className="mt-1 text-[11px]">Rule: {r.rule}</p>
              </details>
            </div>
          </article>
        ))}
      </div>

      {/* 4. Everything else, one click away */}
      <div className="mt-6 space-y-3">
        <Disclosure summary="How the forecast is built">
          <p className="text-sm text-ink-2">
            Likely range {usd(w.forecast.low)}–{usd(w.forecast.high)}. Forecast = closed won + each open Q4 opportunity × its segment&apos;s historical win rate. In Q1–Q3 this method was off by {pct(w.forecast.backtestMeanAbsErr)} on average ({pct(w.forecast.backtestMaxAbsErr)} worst); the CRM&apos;s stage-probability
            forecast ({usd(w.stageForecast.value)} today) ran {pct(w.stageForecast.backtestMeanErr)} high, so we don&apos;t lead with it. Last week this forecast was {usd(w.forecast.prev)} ({w.forecast.change >= 0 ? "up" : "down"} {usd(Math.abs(w.forecast.change))}); {usd(w.won.now - w.won.prev)} closed this week. Closed won is {usd(w.won.now)}, Commit (including won) {usd(w.commit.now)}, and open pipeline covers the remaining gap {ratioX(w.coverage.now)}. Why the forecast sits {usd(Math.abs(w.forecast.value - w.commit.now))} {w.forecast.value >= w.commit.now ? "above" : "below"} Commit: the model counts every open deal at its segment&apos;s win rate, so Best Case and Pipeline deals add expected value that Commit leaves out, while Commit deals are discounted to what such deals have historically closed.
          </p>
          <Link href="/pipeline#forecast" className="text-sm font-medium text-series-1 hover:underline">
            Forecast by segment and its track record →
          </Link>
        </Disclosure>
        <Disclosure summary="What moved in the pipeline this week">
          <p className="text-sm text-ink-2">
            {pushed.deals} deals ({usd(pushed.amount)} at last week&apos;s amounts) moved their close date into next quarter; the rest is deals closing, won or lost, which is normal this late in the quarter.
          </p>
          <WaterfallChart data={wfData} label="Waterfall of Q4 pipeline change from last week to today" hrefs={Object.fromEntries(w.waterfall.steps.map((x) => [x.step, `/pipeline?step=${encodeURIComponent(x.step)}#waterfall`]))} />
          <ChartLinks label="Deals behind" links={w.waterfall.steps.filter((x) => x.deals > 0).map((x) => ({ label: `${x.step} (${x.deals})`, href: `/pipeline?step=${encodeURIComponent(x.step)}#waterfall` }))} />
        </Disclosure>
        <Disclosure summary={`Fix in next year's plan (${structural.length})`}>
          <ul className="divide-y divide-black/5">
            {structural.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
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
        </Disclosure>
        <Disclosure summary="Summary for leadership (to paste into an email)">
          <Narrative wbr={w} fallback={templateNarrative(w)} />
        </Disclosure>
      </div>
    </>
  );
}
