import type { Metadata } from "next";
import Link from "next/link";
import { StackedBars, WaterfallChart } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable } from "@/components/ui";
import { arrBridge, churnRisk, efficiencyByQuarter, expansionPipeline, GROSS_MARGIN, retentionSummary } from "@/lib/analysis";
import { ASSUMPTIONS } from "@/lib/assumptions";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { governanceGap, whitespace } from "@/lib/growth";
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
  const accountOwner = new Map(ds.accounts.map((a) => [a.accountId, a.ownerId]));
  const repName = (id: string | null | undefined) => ds.reps.find((r) => r.repId === id)?.repName ?? "–";
  const amOf = (accountId: string) => repName(accountOwner.get(accountId));
  const ws = whitespace(ds);
  const gov = governanceGap(ds);
  const eff = efficiencyByQuarter(ds);
  const done = eff.filter((e) => !e.partial);
  const avgMagic = done.reduce((a, e) => a + (e.magicNumber ?? 0), 0) / done.length;
  const avgPayback = done.reduce((a, e) => a + (e.cacPaybackMonths ?? 0), 0) / done.length;
  const planNrr = Number(ASSUMPTIONS.nrr?.value ?? 1.15);
  const planGrr = Number(ASSUMPTIONS.grr?.value ?? 0.88);

  return (
    <>
      <PageHeader title="Revenue & retention" lead="Which renewals need attention, how much of the base we kept, where expansion comes from next, and what each dollar of spend buys." />
      <div className="space-y-4">
        <Section
          id="churn-risk"
          title={`${usd(riskTotal)} of ARR renews in the next 180 days at low health; ${worstRisk.segment} carries the most (${pct(worstRisk.shareOfArr, 1)} of its ARR)`}
          subtitle="Active customers who renew in the next 180 days with a health score under 50."
          takeaway={`Do: open the renewal conversation on these ${risk.accounts.length} accounts. Owner: the AM on each, first call within two weeks.`}
        >
          <div className="grid gap-6 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <h3 className="text-sm font-medium">By segment</h3>
              <SimpleTable
                head={["Segment", "Accounts", { label: "ARR at risk", metric: "churnRisk" }, "Share of ARR"]}
                rows={risk.bySegment.map((r) => [r.segment, r.atRisk, usd(r.arrAtRisk), pct(r.shareOfArr, 1)])}
              />
            </div>
            <div className="lg:col-span-3">
              <h3 className="text-sm font-medium">Largest renewals at risk</h3>
              <SimpleTable
                head={["Account", { label: "Health", metric: "healthScore" }, "ARR", "Renews", "AM"]}
                rows={risk.accounts.slice(0, 8).map((r) => [
                  <span key="a">{r.accountName} <span className="text-xs text-ink-2">{r.segment}</span></span>,
                  <Pill key="h" tone="bad">{r.healthScore}</Pill>,
                  usd(r.arrNow),
                  shortDate(r.renewalDate!),
                  amOf(r.accountId),
                ])}
              />
            </div>
          </div>
        </Section>

        <Section
          id="bridge"
          title={`ARR grew from ${usd(b.start)} to ${usd(b.today)} in 12 months: ${usd(b.newLogo)} new logo, ${usd(b.expansion)} expansion, ${usd(b.contraction + b.churn)} lost`}
          subtitle={`Nov 1, 2025 → ${shortDate("2026-11-13")}. Retention covers customers we had on Nov 1, 2025, including those who churned since.`}
          takeaway={`NRR runs well above the plan's ${pct(planNrr)} because this year's ${usd(all.expansion)} of expansion landed on a small starting book (${usd(all.start)}); as the base grows, that rate won't hold, so the plan keeps ${pct(planNrr)}. GRR (${pct(all.grr)}) is close to the plan's ${pct(planGrr)}.`}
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
          <h3 className="mt-5 text-sm font-medium">What we kept: net retention {pct(all.nrr)}, gross retention {pct(all.grr)}; {worstGrr.segment} keeps the least</h3>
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
          subtitle="Open expansion deals, account managers against quota to date, and the cross-sell still to open: each customer's next likely product at its segment's list price."
          takeaway={`Do: run a Governance play for regulated customers. ${gov.want} of ${gov.customers} fintech, healthtech and government customers in MM and ENT want it and ${gov.own} own it: ${usd(gov.value)} of ARR. Owner: the AMs, launched with Q1 planning.`}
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
                head={["AM", "Attainment", "Won", "Quota to date"]}
                rows={exp.ams.map((a) => [
                  <span key="n">{a.repName} <span className="text-xs text-ink-2">{a.segment}</span></span>,
                  <Pill key="t" tone={(a.attainment ?? 0) >= 0.97 ? "good" : (a.attainment ?? 0) >= 0.85 ? "warn" : "bad"}>{pct(a.attainment)}</Pill>,
                  usd(a.won),
                  usd(a.quota),
                ])}
              />
            </div>
          </div>
          <h3 className="mt-5 text-sm font-medium">Cross-sell opportunity: {usd(ws.total)} by product and segment</h3>
          <StackedBars
            label="Cross-sell opportunity by product and segment"
            data={ws.byProduct}
            keys={[
              { key: "SMB", name: "SMB", color: "#8b9bb0" },
              { key: "MM", name: "MM", color: "#5b7a9d" },
              { key: "ENT", name: "ENT", color: "#2f4d6e" },
            ]}
          />
          <h3 className="mt-5 text-sm font-medium">Largest cross-sell accounts</h3>
          <SimpleTable
            rightFrom={3}
            head={["Account", "Next product", "AM", "Opportunity", "ARR now"]}
            rows={ws.top.slice(0, 8).map((r) => [
              <span key="a">{r.accountName} <span className="text-xs text-ink-2">{r.segment}</span></span>,
              r.interest,
              repName(r.ownerId),
              usd(r.value),
              usd(r.currentArr),
            ])}
          />
        </Section>


        <Section
          id="spend"
          title={`Each $1 of sales and marketing spend bought $${avgMagic.toFixed(2)} of net new ARR on average in Q1–Q3; CAC pays back in ${Math.round(avgPayback)} months`}
          subtitle={`Magic number = net new ARR ÷ prior-quarter spend. Payback uses a ${pct(GROSS_MARGIN)} gross margin. Above 0.75 and under 18 months are healthy.`}
        >
          <SimpleTable
            head={["Quarter", { label: "Magic number", metric: "magicNumber" }, { label: "CAC payback (mo.)", metric: "cacPayback" }, { label: "Net new ARR", metric: "netNewArr" }, "Prior-quarter spend"]}
            rows={eff.map((e) => [
              e.partial ? `${e.quarter} (to date)` : e.quarter,
              e.partial ? <span key="m" className="text-ink-2">{e.magicNumber?.toFixed(2)}</span> : <Pill key="m" tone={(e.magicNumber ?? 0) >= 0.75 ? "good" : (e.magicNumber ?? 0) >= 0.5 ? "warn" : "bad"}>{e.magicNumber?.toFixed(2)}</Pill>,
              e.partial ? <span key="c" className="text-ink-2">{Math.round(e.cacPaybackMonths ?? 0)}</span> : <Pill key="c" tone={(e.cacPaybackMonths ?? 99) <= 18 ? "good" : (e.cacPaybackMonths ?? 99) <= 24 ? "warn" : "bad"}>{Math.round(e.cacPaybackMonths ?? 0)}</Pill>,
              usd(e.net),
              usd(e.priorSpend),
            ])}
          />
        </Section>
      </div>
    </>
  );
}
