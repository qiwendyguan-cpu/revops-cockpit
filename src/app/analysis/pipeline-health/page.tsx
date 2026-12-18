import type { Metadata } from "next";
import Link from "next/link";
import { StackedBars } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { pipelineCreatedByWeek, repeatPushers } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, ratioX, usd } from "@/lib/format";
import { backtest, slippedDeals, waterfall } from "@/lib/history";
import { dealsHref } from "@/lib/links";
import { SEGMENTS } from "@/lib/metrics";
import { buildWbr } from "@/lib/wbr";

export const metadata: Metadata = { title: "Pipeline health" };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

export default async function PipelineHealthPage() {
  const ds = await getDataset();
  const w = buildWbr(ds);
  const wf = waterfall(ds);
  const weeks = pipelineCreatedByWeek(ds, 13);
  const total = (r: Record<string, string | number>) => ["Inbound", "Outbound", "Partner", "Expansion"].reduce((a, k) => a + Number(r[k]), 0);
  const recent = avg(weeks.slice(-4).map(total));
  const before = avg(weeks.slice(0, -4).map(total));
  const bt = backtest(ds);
  const commit = w.commit.now;
  const slipped = slippedDeals(ds).filter((s) => s.leftQuarter);
  const pushers = repeatPushers(ds);
  const below = w.segments.filter((s) => (s.coverage ?? 0) < Math.max(3, s.requiredCoverage ?? 3));

  return (
    <>
      <PageHeader title="Pipeline health" lead="Is there enough pipeline, is it being built fast enough, and can we trust the forecast built on it? Q4 FY2026, new logo unless noted." />
      <div className="space-y-4">
        <Section
          id="coverage"
          title={below.length ? `${below.map((s) => s.segment).join(" and ")} ${below.length === 1 ? "is below the coverage its win rate needs" : "are below the coverage their win rates need"}` : "Every segment has the coverage its win rate needs"}
          subtitle="Coverage = open Q4 SQO pipeline ÷ remaining quota. The flat target is 3x; the real target is 1 ÷ the segment's win rate."
          takeaway={`Pipeline moved from ${usd(wf.start)} to ${usd(wf.end)} this week.`}
        >
          <SimpleTable
            head={["Segment", { label: "Coverage", metric: "coverage" }, { label: "Needed (1 ÷ win rate)", metric: "requiredCoverage" }, { label: "Gap to quota", metric: "gap" }, { label: "Open pipeline", metric: "openPipeline" }, "Short of needed"]}
            rows={w.segments.map((s) => {
              const need = Math.max(3, s.requiredCoverage ?? 3);
              const ok = (s.coverage ?? 0) >= need;
              return [
                s.segment,
                <Pill key="c" tone={ok ? "good" : (s.coverage ?? 0) >= 0.85 * need ? "warn" : "bad"}>{ratioX(s.coverage)}</Pill>,
                ratioX(s.requiredCoverage),
                usd(s.gap),
                <Link key="o" className="text-link hover:underline" href={dealsHref({ segment: s.segment, status: "open", type: "New Logo", quarter: "current", title: `${s.segment} open Q4 pipeline` })}>{usd(s.openPipeline)}</Link>,
                ok ? "–" : usd(need * s.gap - s.openPipeline),
              ];
            })}
          />
          <p className="mt-3 text-sm">
            <Link href="/pipeline#waterfall" className="hit font-medium text-link hover:underline">What moved this week: added, pulled in, pushed and lost →</Link>
          </p>
        </Section>

        <Section
          id="created"
          title={`New pipeline is running at ${usd(recent)} a week over the last 4 weeks, ${recent >= before ? "up" : "down"} ${pct(Math.abs(recent / Math.max(1, before) - 1))} on the 9 weeks before`}
          subtitle="SQO amount created per week, by the date each deal became an SQO. This is the leading indicator: what is created now closes one to two quarters out."
        >
          <StackedBars
            label="Pipeline created per week by source"
            data={weeks}
            keys={[
              { key: "Inbound", name: "Inbound", color: "#257de0" },
              { key: "Outbound", name: "Outbound", color: "#f47230" },
              { key: "Partner", name: "Partner", color: "#00b894" },
              { key: "Expansion", name: "Expansion", color: "#f2a600" },
            ]}
          />
          <h3 className="mt-4 text-sm font-medium">New-logo pipeline created per week, by segment</h3>
          <SimpleTable
            head={["Segment", "Last 4 weeks (avg)", "9 weeks before (avg)", "Change"]}
            rows={SEGMENTS.map((s) => {
              const r = avg(weeks.slice(-4).map((x) => Number(x[s])));
              const b = avg(weeks.slice(0, -4).map((x) => Number(x[s])));
              return [s, usd(r), usd(b), b ? <Pill key="c" tone={r >= b ? "good" : r >= 0.7 * b ? "warn" : "bad"}>{`${r >= b ? "+" : "−"}${pct(Math.abs(r / b - 1))}`}</Pill> : "–"];
            })}
          />
        </Section>

        <Section
          id="forecast"
          title={`Our forecast missed by ${pct(w.forecast.backtestMeanAbsErr)} on average in Q1–Q3; managers' Commit sits ${usd(w.forecast.value - commit)} under the model`}
          subtitle="Accuracy: each past quarter's forecast rebuilt at week 7, against what closed. Then this quarter's three numbers side by side."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">Forecast accuracy by quarter</h3>
              <SimpleTable
                head={["Quarter", "Actual", "Win-rate forecast", { label: "Miss", metric: "forecastAccuracy" }, "CRM stage forecast", "Miss"]}
                rows={bt.map((b) => [b.quarter, usd(b.actual), usd(b.winRateForecastAtWeek7), pct(b.winRateError), usd(b.forecastAtWeek7), pct(b.error)])}
              />
            </div>
            <div>
              <h3 className="text-sm font-medium">Commit vs Best Case vs model, Q4</h3>
              <SimpleTable
                head={["Segment", { label: "Commit", metric: "commit" }, { label: "Best Case", metric: "bestCase" }, { label: "Model", metric: "forecastRange" }, "Model − Commit"]}
                rows={[
                  ...w.segments.map((s) => [s.segment, usd(s.commit), usd(s.bestCase), usd(s.winRateForecast), usd(s.winRateForecast - s.commit)]),
                  [<strong key="t">Total</strong>, usd(commit), usd(w.bestCase.now), usd(w.forecast.value), usd(w.forecast.value - commit)],
                ]}
              />
              <SourceNote>Commit and Best Case include closed won. Best Case is the reps&apos; ceiling; the model sits between because it weights every open deal by its segment&apos;s win rate.</SourceNote>
            </div>
          </div>
        </Section>

        <Section
          id="slipped"
          title={`${slipped.length} deals slipped out of Q4 this week; ${pushers.filter((p) => p.deals >= 2).length} reps have two or more deals pushed twice`}
          subtitle="Repeat pushers: open SQOs whose close date has moved out two or more times, by owner. A pattern points to qualification, not timing."
        >
          <SimpleTable
            head={["Owner", "Deals pushed 2+ times", "Amount", "Most pushes", ""]}
            rows={pushers.slice(0, 8).map((p) => [
              p.owner,
              p.deals,
              usd(p.amount),
              p.maxPushes,
              <Link key="d" className="text-link hover:underline" href={dealsHref({ ids: p.ids, title: `${p.owner}: deals pushed 2+ times` })}>deals</Link>,
            ])}
          />
          <p className="mt-3 text-sm">
            <Link href={dealsHref({ slipped: "1", type: "New Logo", title: "Deals that slipped out of Q4 this week" })} className="hit font-medium text-link hover:underline">
              The {slipped.length} deals that left Q4 this week →
            </Link>
          </p>
        </Section>
      </div>
    </>
  );
}
