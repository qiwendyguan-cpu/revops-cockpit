import type { Metadata } from "next";
import Link from "next/link";
import { WaterfallChart } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { arrBridge, churnRisk, expansionPipeline, retentionSummary } from "@/lib/analysis";
import { ASSUMPTIONS } from "@/lib/assumptions";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { SEGMENTS } from "@/lib/metrics";

export const metadata: Metadata = { title: "Revenue & retention" };

export default async function RetentionPage() {
  const ds = await getDataset();
  const b = arrBridge(ds);
  const all = retentionSummary(ds);
  const segs = SEGMENTS.map((s) => retentionSummary(ds, s));
  const worstGrr = [...segs].sort((a, c) => (a.grr ?? 1) - (c.grr ?? 1))[0];
  const exp = expansionPipeline(ds);
  const risk = churnRisk(ds);
  const riskTotal = risk.bySegment.reduce((a, r) => a + r.arrAtRisk, 0);
  const worstRisk = [...risk.bySegment].sort((a, c) => (c.shareOfArr ?? 0) - (a.shareOfArr ?? 0))[0];
  const planNrr = Number(ASSUMPTIONS.nrr?.value ?? 1.15);
  const planGrr = Number(ASSUMPTIONS.grr?.value ?? 0.88);

  return (
    <>
      <PageHeader title="Revenue & retention" lead="Where ARR came from over the last 12 months, how much of the base we kept, what expansion is in flight, and which renewals are at risk." />
      <div className="space-y-4">
        <Section
          id="bridge"
          title={`ARR grew from ${usd(b.start)} to ${usd(b.today)} in 12 months: ${usd(b.newLogo)} new logo, ${usd(b.expansion)} expansion, ${usd(b.contraction + b.churn)} lost`}
          subtitle={`Nov 1, 2025 → ${shortDate("2026-11-13")}. Start = ARR of customers on Nov 1, 2025; the bridge reconciles to today's ARR.`}
        >
          <WaterfallChart
            label="ARR bridge over the trailing 12 months"
            data={[
              { name: "ARR a year ago", value: b.start, kind: "total" },
              { name: "New logo", value: b.newLogo, kind: "in" },
              { name: "Expansion", value: b.expansion, kind: "in" },
              { name: "Contraction", value: -b.contraction, kind: "out" },
              { name: "Churn", value: -b.churn, kind: "out" },
              { name: "ARR today", value: b.today, kind: "total" },
            ]}
          />
          <SourceNote>Reconciles: {usd(b.end, { exact: true })} from the bridge vs {usd(b.today, { exact: true })} in the Accounts sheet.</SourceNote>
        </Section>

        <Section
          id="nrr"
          title={`Net retention is ${pct(all.nrr)} and gross retention ${pct(all.grr)}; ${worstGrr.segment} keeps the least (${pct(worstGrr.grr)})`}
          subtitle="Trailing 12 months, customers who were customers on Nov 1, 2025 (including those who churned since)."
          takeaway={`NRR runs well above the plan's ${pct(planNrr)} because this year's ${usd(all.expansion)} of expansion landed on a small starting book (${usd(all.start)}); as the base grows, that rate won't hold, so the plan keeps ${pct(planNrr)}. GRR (${pct(all.grr)}) is close to the plan's ${pct(planGrr)}.`}
        >
          <SimpleTable
            head={["Segment", "ARR a year ago", "Expansion", "Contraction + churn", { label: "NRR", metric: "nrr" }, { label: "GRR", metric: "grr" }, { label: "Logo retention", metric: "logoRetention" }]}
            rows={[...segs, all].map((r) => [
              r.segment === "All" ? <strong key="a">All</strong> : r.segment,
              usd(r.start),
              usd(r.expansion),
              usd(r.contraction + r.churn),
              pct(r.nrr),
              <Pill key="g" tone={(r.grr ?? 0) >= 0.9 ? "good" : (r.grr ?? 0) >= 0.85 ? "warn" : "bad"}>{pct(r.grr)}</Pill>,
              `${pct(r.logoRetention)} (${r.churnedCustomers} lost)`,
            ])}
          />
        </Section>

        <Section
          id="expansion"
          title={`${usd(exp.total)} of expansion pipeline is open; ${exp.ams.filter((a) => (a.attainment ?? 0) < 0.85).map((a) => a.repName).join(" and ") || "no AM"} ${exp.ams.filter((a) => (a.attainment ?? 0) < 0.85).length === 1 ? "is" : "are"} behind on expansion quota`}
          subtitle="Open expansion SQOs by segment, and each account manager's FY2026 expansion bookings against quota to date."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">Open expansion pipeline</h3>
              <SimpleTable
                head={["Segment", "Deals", { label: "Open pipeline", metric: "expansionPipeline" }, "Closing in Q4"]}
                rows={exp.bySegment.map((s) => [
                  s.segment,
                  s.deals,
                  <Link key="p" className="text-link hover:underline" href={dealsHref({ segment: s.segment, type: "Expansion", status: "open", title: `${s.segment} open expansion pipeline` })}>{usd(s.amount)}</Link>,
                  usd(s.closingQ4),
                ])}
              />
            </div>
            <div>
              <h3 className="text-sm font-medium">Account managers, FY2026 to date</h3>
              <SimpleTable
                head={["AM", "Expansion won", "Quota to date", "Attainment", "Open pipeline"]}
                rows={exp.ams.map((a) => [
                  `${a.repName} (${a.segment})`,
                  usd(a.won),
                  usd(a.quota),
                  <Pill key="t" tone={(a.attainment ?? 0) >= 0.97 ? "good" : (a.attainment ?? 0) >= 0.85 ? "warn" : "bad"}>{pct(a.attainment)}</Pill>,
                  usd(a.openPipeline),
                ])}
              />
            </div>
          </div>
        </Section>

        <Section
          id="churn-risk"
          title={`${usd(riskTotal)} of ARR renews in the next 180 days at low health; ${worstRisk.segment} carries the most (${pct(worstRisk.shareOfArr, 1)} of its ARR)`}
          subtitle="Active customers with a renewal before the horizon and a health score under 50."
          takeaway={`Start renewal conversations on these ${risk.accounts.length} accounts now; ${worstRisk.segment} churn also drives its lower GRR.`}
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">By segment</h3>
              <SimpleTable
                head={["Segment", "Customers", "At risk", { label: "ARR at risk", metric: "churnRisk" }, "Share of ARR"]}
                rows={risk.bySegment.map((r) => [r.segment, r.customers, r.atRisk, usd(r.arrAtRisk), pct(r.shareOfArr, 1)])}
              />
            </div>
            <div>
              <h3 className="text-sm font-medium">Largest renewals at risk</h3>
              <SimpleTable
                head={["Account", "Segment", "ARR", "Renews", { label: "Health", metric: "healthScore" }]}
                rows={risk.accounts.slice(0, 8).map((r) => [r.accountName, r.segment, usd(r.arrNow), shortDate(r.renewalDate!), <Pill key="h" tone="bad">{r.healthScore}</Pill>])}
              />
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}
