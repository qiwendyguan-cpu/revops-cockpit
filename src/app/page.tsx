import Link from "next/link";
import { Narrative } from "@/components/Narrative";
import { Delta, GroupLabel, KpiTile, PageHeader, Pill, Section, type Tone } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { delta, pct, ratioX, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { buildWbr } from "@/lib/wbr";
import { templateNarrative } from "@/lib/narrative";

export default async function Home() {
  const ds = await getDataset();
  const w = buildWbr(ds);
  const tone: Tone = w.status === "on track" ? "good" : w.status === "at risk" ? "warn" : "bad";
  const quarterRisks = w.risks.filter((r) => r.horizon === "quarter").slice(0, 3);
  const structural = w.risks.filter((r) => r.horizon === "structural");

  return (
    <>
      <PageHeader
        title="Weekly business review"
        lead={`${w.quarter}, week ${w.week} of 13 (${w.weeksLeft} weeks left). New-logo bookings only; expansion is tracked against the account managers' quota.`}
      />

      {/* 1. Answer first */}
      <GroupLabel>Q4 forecast</GroupLabel>
      <section aria-labelledby="verdict" className="rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={tone}>Q4 {w.status}</Pill>
          <span className="text-xs text-ink-2">Win-rate forecast</span>
        </div>
        <h2 id="verdict" className="mt-3 text-xl font-medium leading-snug tracking-tight sm:text-[24px]">
          We land Q4 at about {usd(w.forecast.value)} against a {usd(w.quota)} quota ({pct(w.forecast.attainment)}), {usd(w.shortfall)} short.
        </h2>
        <p className="mt-2 text-sm text-ink-2">
          <Delta text={delta(w.forecast.change)} good={w.forecast.change >= 0} /> vs last week · likely {usd(w.forecast.low)}–{usd(w.forecast.high)}.{" "}
          <Link href="/pipeline#forecast" className="font-medium text-series-1 hover:underline">
            How the forecast is built →
          </Link>
        </p>
      </section>

      {/* 2. What to do this week */}
      <GroupLabel className="mt-7">This week: top risks and who acts</GroupLabel>
      <div className="grid gap-4 lg:grid-cols-3">
        {quarterRisks.map((r, k) => (
          <article key={r.id} className="flex flex-col rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-2">Risk {k + 1}</span>
              <Pill tone="bad" title={`${r.impactLabel}. Why it fired: ${r.rule}`}>{r.impactLabel.split(" (")[0]}</Pill>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{r.title}</h3>
            <p className="mt-2 text-sm">
              <span className="font-medium">Do: </span>
              {r.action}
            </p>
            <p className="mt-1 text-xs text-ink-2">
              {r.owner} · {r.timing}
            </p>
            <p className="mt-3 border-t border-black/5 pt-2 text-xs text-ink-2">{r.finding}</p>
            <Link href={r.evidenceHref} className="mt-auto pt-3 text-xs font-medium text-series-1 hover:underline">
              See the deals →
            </Link>
          </article>
        ))}
      </div>

      {/* 3. Tiles with week-over-week change */}
      <GroupLabel className="mt-7">Key numbers vs last week</GroupLabel>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiTile metric="won" value={usd(w.won.now)} deltaText={delta(w.won.now - w.won.prev)} deltaGood={w.won.now >= w.won.prev} href={dealsHref({ status: "won", type: "New Logo", quarter: "current", title: "Closed won this quarter" })} />
        <KpiTile metric="commit" value={usd(w.commit.now)} deltaText={delta(w.commit.now - w.commit.prev)} deltaGood={w.commit.now >= w.commit.prev} href={dealsHref({ forecast: "commit", type: "New Logo", quarter: "current", title: "Commit: closed won + open Commit deals" })} />
        <KpiTile metric="openPipeline" value={usd(w.openPipeline.now)} deltaText={delta(w.openPipeline.now - w.openPipeline.prev)} deltaGood={w.openPipeline.now >= w.openPipeline.prev} href="/pipeline#waterfall" hrefLabel="What moved" />
        <KpiTile metric="coverage" value={ratioX(w.coverage.now)} deltaText={delta((w.coverage.now ?? 0) - (w.coverage.prev ?? 0), "x")} deltaGood={(w.coverage.now ?? 0) >= (w.coverage.prev ?? 0)} href="/pipeline#coverage" hrefLabel="See deals by segment" />
      </div>

      {/* 4. For leadership, and what to fix next year */}
      <GroupLabel className="mt-7">Summary for leadership, and what to fix in next year&apos;s plan</GroupLabel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Narrative wbr={w} fallback={templateNarrative(w)} />
        <Section title="Fix in the plan, not this quarter" subtitle="These won't move Q4, but they shape next year's plan, comp and territories.">
          <ul className="divide-y divide-black/5">
            {structural.map((r) => (
              <li key={r.id} className="py-3 first:pt-0">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium">{r.title}</p>
                  <Link href={r.evidenceHref} className="shrink-0 text-xs font-medium text-series-1 hover:underline">
                    See the deals →
                  </Link>
                </div>
                <p className="mt-1 text-sm">
                  <span className="font-medium">Do: </span>
                  {r.action} <span className="text-xs text-ink-2">({r.owner}, {r.timing})</span>
                </p>
                <p className="mt-0.5 text-xs text-ink-2">{r.impactLabel}. {r.finding}</p>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </>
  );
}
