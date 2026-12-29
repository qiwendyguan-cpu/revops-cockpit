import type { Metadata } from "next";
import Link from "next/link";
import { WaterfallChart } from "@/components/charts";
import { AttBar, CellBar, PageHeader, Pill, Section, SimpleTable, SourceNote, Watch, ZeroBar } from "@/components/ui";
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
  const weak = segs.filter((r) => (r.grr ?? 1) < 0.9);
  const exp = expansionPipeline(ds);
  const risk = churnRisk(ds);
  const riskTotal = risk.bySegment.reduce((a, r) => a + r.arrAtRisk, 0);
  const renewals = [...risk.accounts].sort((x, y) => (x.renewalDate ?? "").localeCompare(y.renewalDate ?? ""));
  const later = renewals.slice(8);
  const accountOwner = new Map(ds.accounts.map((a) => [a.accountId, a.ownerId]));
  const repName = (id: string | null | undefined) => ds.reps.find((r) => r.repId === id)?.repName ?? "–";
  const amOf = (accountId: string) => repName(accountOwner.get(accountId));
  const ws = whitespace(ds);
  const gov = governanceGap(ds);
  const eff = efficiencyByQuarter(ds);
  const done = eff.filter((e) => !e.partial);
  const avgMagic = done.reduce((a, e) => a + (e.magicNumber ?? 0), 0) / done.length;
  const avgPayback = done.reduce((a, e) => a + (e.cacPaybackMonths ?? 0), 0) / done.length;
  const topProduct = ws.byProduct.map((x) => ({ product: String(x.label), total: Number(x.SMB) + Number(x.MM) + Number(x.ENT) })).sort((x, y) => y.total - x.total)[0];
  const low = done.reduce((a, e) => ((e.magicNumber ?? 9) < (a.magicNumber ?? 9) ? e : a));
  const planNrr = Number(ASSUMPTIONS.nrr?.value ?? 1.15);

  const lost = ds.retention.filter((r) => r.churnedArr > 0).sort((x, y) => y.churnedArr - x.churnedArr);
  const lowest = [...renewals].slice(0, 8).sort((a, c) => (a.healthScore ?? 100) - (c.healthScore ?? 100))[0];

  return (
    <>
      <PageHeader title="Revenue & retention" lead="Which renewals need a call, how much of the base we kept, and where expansion comes next." />
      <div className="space-y-4">
        <Section
          id="churn-risk"
          title={`${risk.accounts.length} low-health customers renew in the next 180 days; ${renewals[0].accountName} is first${renewals.every((r) => r.arrNow <= renewals[0].arrNow) ? " and largest" : ""}`}
          subtitle={`${usd(riskTotal)} of ARR with a health score under 50: ${[...risk.bySegment].filter((x) => x.arrAtRisk > 0).sort((a, c) => c.arrAtRisk - a.arrAtRisk).map((x) => `${x.segment} ${usd(x.arrAtRisk)}`).join(", ")}.`}
          takeaway={`Do: open the renewal conversation on these ${risk.accounts.length} accounts, soonest first. Owner: ${[...new Set(risk.accounts.map((r) => amOf(r.accountId)))].join(" and ")} (AMs), ${renewals[0].accountName} (renews ${shortDate(renewals[0].renewalDate!).split(",")[0]}) by November 17, the rest by November 27.`}
        >
          <SimpleTable
            leftCols={[4]}
            phoneHide={[3, 4]}
            head={["Account", "Renews", "ARR", { label: "Health (of 100)", metric: "healthScore" }, "AM"]}
            rows={renewals.slice(0, 8)
              .map((r) => {
                const ids = ds.opportunities.filter((o) => o.accountId === r.accountId).map((o) => o.oppId);
                return [
                  <span key="a">{ids.length ? <Link className="text-link hover:underline" href={dealsHref({ ids, title: `${r.accountName}: all deals` })}>{r.accountName}</Link> : r.accountName} <span className="text-xs text-ink-2">{r.segment}</span><span className="block text-xs text-ink-2 sm:hidden">Health {r.healthScore} of 100</span></span>,
                  shortDate(r.renewalDate!).split(",")[0],
                  <span key="h"><span className="sm:hidden">{usd(r.arrNow)}</span><span className="hidden sm:inline"><CellBar value={r.arrNow} max={Math.max(...renewals.slice(0, 8).map((x) => x.arrNow))} strong={r === renewals[0]} text={usd(r.arrNow)} /></span></span>,
                  r === lowest ? <span key="s"><span className="text-xs text-ink-2">lowest </span><strong>{r.healthScore ?? "–"}</strong></span> : String(r.healthScore ?? "–"),
                  amOf(r.accountId),
                ];
              })}
          />
          {later.length > 0 && <SourceNote>The {Math.min(8, renewals.length)} soonest of {renewals.length}. The other {later.length} renew by {shortDate(later.at(-1)!.renewalDate!)} and hold {usd(later.reduce((a, r) => a + r.arrNow, 0))}. <Link className="text-link hover:underline" href={dealsHref({ ids: ds.opportunities.filter((o) => later.some((r) => r.accountId === o.accountId)).map((o) => o.oppId), title: `Deals of the other ${later.length} low-health customers` })}>See their deals →</Link> A name without a link has no deal on record.</SourceNote>}
        </Section>

        <Section
          id="bridge"
          title={`ARR grew from ${usd(b.start)} to ${usd(b.today)} in 12 months${weak.length ? `, but ${weak.map((r) => r.segment).join(" and ")} miss${weak.length === 1 ? "es" : ""} the 90% retention goal` : ""}`}
          subtitle={`Nov 1, 2025 → ${shortDate("2026-11-13")}. Retention covers customers we had on Nov 1, 2025, including those who churned since. Gross bars run to 10 points either side of the goal.`}
          takeaway={weak.length ? `Do: find what the lost ${weak.map((r) => r.segment).join(" and ")} customers had in common, and set a 90% gross retention goal for each in the FY27 plan. Owner: ${exp.ams.map((a) => a.repName).join(" and ")} (AMs), by the December planning review.` : undefined}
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
          <h3 className="mt-6 text-sm font-semibold">What we kept: net dollar retention {pct(all.nrr)}, gross retention {pct(all.grr)}; {worstGrr.segment} keeps the least</h3>
          <SimpleTable
            phoneHide={[3, 4, 5]}
            head={["Segment", { label: "Gross (line = 90% goal)", metric: "grr" }, { label: "Net", metric: "nrr" }, { label: "Customers kept", metric: "logoRetention" }, "Customers lost", "ARR lost"]}
            rows={[...segs, all].map((r) => [
              <span key="a">{r.segment === "All" ? <strong>All</strong> : r.segment}<span className="block text-xs text-ink-2 sm:hidden">lost {usd(r.contraction + r.churn)}</span></span>,
              <ZeroBar key="g" value={(r.grr ?? 0) - 0.9} max={0.1} text={Math.round((r.grr ?? 0) * 100) >= 90 ? pct(r.grr) : Math.round((r.grr ?? 0) * 100) >= 85 ? <Watch>{pct(r.grr)}</Watch> : <Pill tone="bad">{pct(r.grr)}</Pill>} />,
              pct(r.nrr),
              pct(r.logoRetention),
              r.churnedCustomers,
              usd(r.contraction + r.churn),
            ])}
          />
          <h3 className="mt-5 text-sm font-semibold">Largest customers lost</h3>
          <ul className="tabular mt-1 grid gap-x-10 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {lost.slice(0, 6).map((r) => (
              <li key={r.accountId} className="flex justify-between gap-3 border-b border-black/5 py-1.5"><span>{r.accountName.replace(/ \(former\)$/, "")} <span className="text-xs text-ink-2">{r.segment}</span></span>{usd(r.churnedArr)}</li>
            ))}
          </ul>
          <SourceNote>{lost.length > 6 && `The other ${lost.length - 6} paid ${usd(lost.slice(6).reduce((x, r) => x + r.churnedArr, 0))}. `}The plan assumes {pct(planNrr)} net dollar retention because this year&apos;s expansion came on a small starting book.</SourceNote>
        </Section>

        <Section
          id="expansion"
          title={`${usd(exp.total)} of expansion pipeline is open; ${exp.ams.filter((a) => (a.attainment ?? 0) < 0.85).map((a) => a.repName).join(" and ") || "no AM"} ${exp.ams.filter((a) => (a.attainment ?? 0) < 0.85).length === 1 ? "is" : "are"} behind on expansion quota`}
          subtitle={<>Open pipeline: {exp.bySegment.map((s, k) => <span key={s.segment}>{k ? ", " : ""}<Link className="text-link hover:underline" href={dealsHref({ segment: s.segment, type: "Expansion", status: "open", title: `${s.segment} open expansion pipeline` })}>{s.segment} {usd(s.amount)}</Link></span>)}. Cross-sell = each customer&apos;s next likely product at list price.</>}
          takeaway={`Do: offer Governance to the ${gov.want} regulated MM and ENT customers likely to need it, ${usd(gov.value)} of ARR. Owner: ${exp.ams.map((a) => a.repName).join(" and ")} (AMs), launched with Q1 planning.`}
        >
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold">Account managers, FY2026 to date</h3>
              <SimpleTable
                wrap
                phoneHide={[3]} head={["AM", "Attainment (line = 100%)", "Won", "Quota"]}
                rows={exp.ams.map((a) => [
                  <span key="n">{a.repName} <span className="text-xs text-ink-2">{a.segment}</span></span>,
                  <AttBar key="t" value={a.attainment} />,
                  usd(a.won),
                  usd(a.quota),
                ])}
              />
            </div>
            <div>
          <h3 className="mt-8 border-t border-[#e4e6ea] pt-5 text-sm font-semibold">{topProduct.product} is the largest cross-sell: {usd(topProduct.total)} of {usd(ws.total)}</h3>
          {(() => {
            const rows = [...ws.byProduct].map((p) => ({ product: String(p.label), SMB: Number(p.SMB), MM: Number(p.MM), ENT: Number(p.ENT), total: Number(p.SMB) + Number(p.MM) + Number(p.ENT) })).sort((x, y) => y.total - x.total);
            const top = (k: "SMB" | "MM" | "ENT") => Math.max(...rows.map((r) => r[k]));
            return (
              <SimpleTable
                phoneHide={[2, 3, 4]}
                head={["Product", "Total", "ENT", "MM", "SMB"]}
                rows={rows.map((r, k) => [
                  <span key="p">{r.product}<span className="block w-[150px] text-xs text-ink-2 sm:hidden">ENT {usd(r.ENT)}, MM {usd(r.MM)}, SMB {usd(r.SMB)}</span></span>,
                  <CellBar key="t" value={r.total} max={rows[0].total} strong={k === 0} text={usd(r.total)} />,
                  ...(["ENT", "MM", "SMB"] as const).map((g) => <span key={g} className={r[g] > 0 && r[g] === top(g) ? "font-semibold" : ""}>{r[g] > 0 ? usd(r[g]) : "–"}</span>),
                ])}
              />
            );
          })()}
          <div className="hidden sm:block"><SourceNote>Bold = the largest product in that segment.</SourceNote></div>
            </div>
          </div>
        </Section>


        <Section
          id="spend"
          title={`Blended CAC pays back in ${Math.round(avgPayback)} months`}
          subtitle={`Q1–Q3 average. Planning benchmark: payback under 18 months and a magic number above 0.75. Gross margin is assumed at ${pct(GROSS_MARGIN)}.`}
          takeaway={`Do: release FY27 hiring spend in stages, and pause if a quarter falls below 0.75; the lowest this year was ${low.quarter.slice(0, 2)} at ${low.magicNumber?.toFixed(2)}. Owner: the CFO with RevOps, re-checked each quarter.`}
        >
          <SimpleTable
            phoneHide={[2, 3, 4]}
            head={["Quarter", { label: "Payback, months (line = 18)", metric: "cacPayback" }, { label: "Magic number", metric: "magicNumber" }, { label: "Net new ARR", metric: "netNewArr" }, "Prior-quarter spend"]}
            rows={done.map((e) => [
              <span key="q">{e.quarter}<span className="block text-xs text-ink-2 sm:hidden">magic number {e.magicNumber?.toFixed(2)}</span></span>,
              <CellBar key="c" value={e.cacPaybackMonths ?? 0} max={36} target={18} lowerIsBetter tone={(e.cacPaybackMonths ?? 99) <= 18 ? "neutral" : (e.cacPaybackMonths ?? 99) <= 24 ? "warn" : "bad"} text={String(Math.round(e.cacPaybackMonths ?? 0))} />,
              (e.magicNumber ?? 0) >= 0.75 ? e.magicNumber?.toFixed(2) : (e.magicNumber ?? 0) >= 0.5 ? <Watch key="m">{e.magicNumber?.toFixed(2)}</Watch> : <Pill key="m" tone="bad">{e.magicNumber?.toFixed(2)}</Pill>,
              usd(e.net),
              usd(e.priorSpend),
            ]).concat([[<span key="q"><strong>Q1–Q3 average</strong><span className="block text-xs text-ink-2 sm:hidden">magic number {avgMagic.toFixed(2)}</span></span>, <CellBar key="c" value={avgPayback} max={36} target={18} lowerIsBetter text={<strong>{Math.round(avgPayback)}</strong>} />, <strong key="m">{avgMagic.toFixed(2)}</strong>, ...[(e: (typeof done)[number]) => e.net, (e: (typeof done)[number]) => e.priorSpend].map((f) => usd(done.reduce((x, e) => x + f(e), 0) / done.length))]])}
          />
        </Section>
      </div>
    </>
  );
}
