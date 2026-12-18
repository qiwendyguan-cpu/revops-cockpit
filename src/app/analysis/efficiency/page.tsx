import type { Metadata } from "next";
import Link from "next/link";
import { CountBars } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { attainmentDistribution, dealSizeAndCycle, efficiencyByQuarter, GROSS_MARGIN, rampAndProductivity, winRates } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";

export const metadata: Metadata = { title: "Sales efficiency" };

export default async function EfficiencyPage() {
  const ds = await getDataset();
  const wr = winRates(ds);
  const bestSrc = [...wr.source].sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0))[0];
  const reps = wr.rep.filter((r) => r.closed >= 15);
  const lowRep = [...reps].sort((a, b) => (a.winRate ?? 1) - (b.winRate ?? 1))[0];
  const deals = dealSizeAndCycle(ds);
  const dist = attainmentDistribution(ds);
  const ramp = rampAndProductivity(ds);
  const eff = efficiencyByQuarter(ds);
  const done = eff.filter((e) => !e.partial);
  const avgMagic = done.reduce((a, e) => a + (e.magicNumber ?? 0), 0) / done.length;
  const avgPayback = done.reduce((a, e) => a + (e.cacPaybackMonths ?? 0), 0) / done.length;
  const repId = (name: string) => ds.reps.find((r) => r.repName === name)?.repId;
  const wrTable = (title: string, rows: typeof wr.segment, link?: (k: string) => string | undefined) => (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <SimpleTable
        head={["", { label: "Win rate", metric: "winRate" }, "Won / closed"]}
        rows={rows.map((r) => {
          const href = link?.(r.key);
          return [
            href ? <Link key={r.key} className="text-link hover:underline" href={href}>{r.key}</Link> : r.key,
            r.closed < 15 && r.closed > 0 ? <span key="w">{pct(r.winRate)} <span className="text-xs text-ink-2">(small n)</span></span> : pct(r.winRate),
            `${r.won} / ${r.closed}`,
          ];
        })}
      />
    </div>
  );

  return (
    <>
      <PageHeader title="Sales efficiency" lead="How well the team converts, how much each rep produces, and what each dollar of sales and marketing spend buys. New logo unless noted." />
      <div className="space-y-4">
        <Section
          id="win-rate"
          title={`The team wins ${pct(wr.team)} of SQOs; ${bestSrc.key.toLowerCase()} deals win ${pct(bestSrc.winRate)}, ${lowRep.key} ${pct(lowRep.winRate)}`}
          subtitle="Closed won ÷ all closed SQOs, FY2026 to date. Reps with fewer than 15 closed SQOs are marked as a small sample."
        >
          <div className="grid gap-6 lg:grid-cols-3">
            {wrTable("By segment", wr.segment, (k) => dealsHref({ segment: k, type: "New Logo", status: "closed", title: `${k} closed SQOs` }))}
            {wrTable("By source", wr.source, (k) => dealsHref({ source: k, type: "New Logo", status: "closed", title: `${k} closed SQOs` }))}
            {wrTable("By AE", wr.rep.filter((r) => r.closed > 0), (k) => { const id = repId(k); return id ? dealsHref({ owner: id, type: "New Logo", status: "closed", title: `${k}: closed SQOs` }) : undefined; })}
          </div>
        </Section>

        <Section
          id="deal-size"
          title={`Enterprise deals average ${usd(deals[2].avgDeal)} and take ${deals[2].medianCycle} days; SMB ${usd(deals[0].avgDeal)} in ${deals[0].medianCycle} days`}
          subtitle="FY2026 closed-won new-logo deals. Cycle = days from opportunity creation to close (median)."
        >
          <SimpleTable
            head={["Segment", "Deals won", { label: "Average deal", metric: "avgDeal" }, "Median deal", { label: "Median cycle (days)", metric: "cycle" }, "ARR per cycle day"]}
            rows={deals.map((d) => [d.segment, d.won, usd(d.avgDeal), usd(d.medianDeal), d.medianCycle ?? "–", d.avgDeal && d.medianCycle ? usd(d.avgDeal / d.medianCycle) : "–"])}
          />
        </Section>

        <Section
          id="attainment"
          title={`${dist.atOrAbove} of ${dist.measured} AEs ${dist.atOrAbove === 1 ? "is" : "are"} at quota for FY2026 to date; a healthy team has 60–70% there`}
          subtitle="FY2026 bookings ÷ quota to date, using each AE's ramped quota. Then how fast new hires ramp and what a ramped AE produces."
          takeaway={`Ramped AEs book about ${usd(ramp.avgAnnualized)} a year each, ${ramp.productivity?.toFixed(1)}x their OTE. With so few reps at quota, the plan's quota per AE is set above what the team delivers: lower quotas or more AEs, not tougher accelerators.`}
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">AEs by FY2026 attainment</h3>
              <CountBars label="Number of AEs in each attainment band" name="AEs" data={dist.bands.map((b) => ({ label: b.label, value: b.reps.length }))} highlight="100%+" />
              <ul className="mt-2 space-y-1 text-xs text-ink-2">
                {dist.bands.filter((b) => b.reps.length).map((b) => (
                  <li key={b.label}><span className="font-medium text-ink">{b.label}:</span> {b.reps.join(", ")}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-medium">Ramp of AEs hired this year</h3>
              <SimpleTable
                head={["AE", "Hired", "1st SQO (days)", "1st win (days)"]}
                rows={ramp.newHires.map((h) => [`${h.repName} (${h.segment})`, shortDate(h.hireDate), h.daysToFirstSqo ?? "–", h.daysToFirstWin ?? <span key="n" className="text-ink-2">none yet ({h.tenureDays} days in)</span>])}
              />
              <SourceNote>Ramp quota: 0% for the first two months (three in ENT), 50% in the next, then 100%.</SourceNote>
            </div>
          </div>
        </Section>

        <Section
          id="spend"
          title={`Each $1 of sales and marketing spend bought $${avgMagic.toFixed(2)} of net new ARR on average in Q1–Q3; CAC pays back in ${Math.round(avgPayback)} months`}
          subtitle={`Magic number = net new ARR ÷ prior-quarter S&M spend. CAC payback = prior-quarter S&M ÷ (new ARR × ${pct(GROSS_MARGIN)} gross margin ÷ 12). Q4 is to date.`}
        >
          <SimpleTable
            head={["Quarter", { label: "Net new ARR", metric: "netNewArr" }, "Prior-Q S&M", { label: "Magic number", metric: "magicNumber" }, { label: "Payback (mo.)", metric: "cacPayback" }]}
            rows={eff.map((e) => [
              e.partial ? `${e.quarter} (to date)` : e.quarter,
              usd(e.net),
              usd(e.priorSpend),
              e.partial ? <span key="m" className="text-ink-2">{e.magicNumber?.toFixed(2)}</span> : <Pill key="m" tone={(e.magicNumber ?? 0) >= 0.75 ? "good" : (e.magicNumber ?? 0) >= 0.5 ? "warn" : "bad"}>{e.magicNumber?.toFixed(2)}</Pill>,
              e.partial ? <span key="c" className="text-ink-2">{Math.round(e.cacPaybackMonths ?? 0)}</span> : <Pill key="c" tone={(e.cacPaybackMonths ?? 99) <= 18 ? "good" : (e.cacPaybackMonths ?? 99) <= 24 ? "warn" : "bad"}>{Math.round(e.cacPaybackMonths ?? 0)}</Pill>,
            ])}
          />
          <SourceNote>Spend comes from the Spend sheet; net new ARR = new logo + expansion − contraction − churn in the quarter. A magic number above 0.75 is efficient; above 1 says invest more.</SourceNote>
        </Section>
      </div>
    </>
  );
}
