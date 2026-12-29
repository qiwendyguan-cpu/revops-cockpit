import type { Metadata } from "next";
import Link from "next/link";
import { FunnelArrows, type FunnelGroup } from "@/components/FunnelArrows";
import { PageHeader, Pill, Section, SimpleTable } from "@/components/ui";
import { StackedBars } from "@/components/charts";
import { dealSizeAndCycle, fullFunnel, lossReasons, pipelineCreatedByWeek, stageAge, velocity } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { performanceByUseCase } from "@/lib/growth";
import { dealsHref } from "@/lib/links";
import { SEGMENTS, stageFunnel } from "@/lib/metrics";
import { managerOf } from "@/lib/team";

export const metadata: Metadata = { title: "Funnel & velocity" };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const stageShort = (s: string) => s.replace(/^\d - /, "");

export default async function FunnelPage() {
  const ds = await getDataset();
  const bySource = fullFunnel(ds, "source");
  const bySegment = fullFunnel(ds, "segment");
  const src = bySource.filter((r) => r.key !== "Total");
  const best = [...src].sort((a, b) => (b.leadToWon ?? 0) - (a.leadToWon ?? 0))[0];
  const rest = src.filter((r) => r.key !== best.key);
  const all = stageFunnel(ds);
  const segFunnels = SEGMENTS.map((s) => ({ s, f: stageFunnel(ds, (o) => o.segment === s) }));
  const worst = all.steps.reduce((a, b) => ((b.rate ?? 1) < (a.rate ?? 1) ? b : a));
  const reasons = lossReasons(ds, worst.stage);
  const useCases = performanceByUseCase(ds);
  const sizes = dealSizeAndCycle(ds);
  const weeks = pipelineCreatedByWeek(ds, 13);
  const weekTotal = (r: Record<string, string | number>) => ["Inbound", "Outbound", "Partner", "Expansion"].reduce((a, k) => a + Number(r[k]), 0);
  const recent = avg(weeks.slice(-4).map(weekTotal));
  const before = avg(weeks.slice(0, -4).map(weekTotal));
  const created = SEGMENTS.map((s) => {
    const now = avg(weeks.slice(-4).map((x) => Number(x[s])));
    const prior = avg(weeks.slice(0, -4).map((x) => Number(x[s])));
    return { s, now, prior, change: prior ? now / prior - 1 : null };
  });
  const falling = created.filter((c) => (c.change ?? 0) < -0.1);
  const vel = velocity(ds);
  const ages = stageAge(ds);
  const stuck = ages.reduce((a, b) => a + b.stuck, 0);
  const smb = vel.find((v) => v.segment === "SMB")!;
  const ent = vel.find((v) => v.segment === "ENT")!;

  const toGroup = (r: (typeof bySource)[number], by?: "source" | "segment"): FunnelGroup => ({
    ...r,
    key: r.key === "Total" ? "All" : r.key,
    href: dealsHref({ ...(by ? { [by]: r.key } : {}), type: "New Logo", status: "won", title: `${r.key === "Total" ? "All" : r.key} new-logo deals won` }),
  });
  const groups: FunnelGroup[] = [
    toGroup(bySource.at(-1)!),
    ...bySource.slice(0, -1).map((r) => toGroup(r, "source")),
    ...bySegment.slice(0, -1).map((r) => toGroup(r, "segment")),
  ];
  const funnelRows = (rows: typeof bySource, by: "source" | "segment") =>
    rows.map((r) => [
      r.key === "Total" ? <strong key="t">Total</strong> : (
        <Link key={r.key} className="text-link hover:underline" href={dealsHref({ [by]: r.key, type: "New Logo", title: `${r.key} new-logo deals` })}>
          {r.key}
        </Link>
      ),
      r.leads.toLocaleString("en-US"),
      pct(r.leadToSql),
      pct(r.sqlToSqo),
      pct(r.winRate),
      <strong key="w">{pct(r.leadToWon, 1)}</strong>,
      usd(r.wonAmount),
    ]);
  const head = ["", "Leads", { label: "Lead → SQL", metric: "leadToSql" as const }, { label: "SQL → SQO", metric: "sqlToSqo" as const }, { label: "Win rate", metric: "winRate" as const }, { label: "Lead → won", metric: "leadToWon" as const }, "Won ARR"];

  return (
    <>
      <PageHeader title="Funnel & velocity" lead="Where leads turn into revenue, where deals stall, how long each step takes, and whether enough new pipeline is coming in. New logo, FY2026 to date." />
      <div className="space-y-4">
        <Section
          id="funnel"
          title={`${best.key} leads become wins at ${pct(best.leadToWon, 1)}, against ${rest.map((r) => `${pct(r.leadToWon, 1)} ${r.key.toLowerCase()}`).join(" and ")}`}
          subtitle="Lead → SQL → SQO → won, by source and by segment. SQL → SQO counts SQLs that have been qualified or closed."
          takeaway={`${best.key} is ${pct(src.find((r) => r.key === best.key)!.leads / bySource.at(-1)!.leads)} of leads but converts best at every step; more ${best.key.toLowerCase()} volume is the cheapest pipeline.`}
        >
          <FunnelArrows groups={groups} />
          <h3 className="mt-6 text-sm font-medium">By source, then by segment</h3>
          <SimpleTable head={head} rows={[...funnelRows(bySource.slice(0, -1), "source"), ...funnelRows(bySegment, "segment")]} />
        </Section>

        <Section
          id="stages"
          title={`Most deals are lost leaving ${stageShort(worst.stage)}: only ${pct(worst.rate)} move on`}
          subtitle={`Stage-to-stage conversion of ${all.deals} closed new-logo SQOs. The last step is the move to Closed Won.`}
          takeaway={`Do: agree written success criteria before a deal enters ${stageShort(worst.stage)}, starting with the top reason (${reasons[0]?.reason ?? "none recorded"}). Owner: each segment manager, from the next deal review.`}
        >
          <SimpleTable
            head={["Stage", "Reached", "Move on (all)", ...SEGMENTS.map((s) => `${s}`), "Lost here"]}
            rows={all.steps.map((st, k) => [
              stageShort(st.stage),
              st.reached,
              st === worst ? <Pill key="w" tone="bad">{pct(st.rate)}</Pill> : pct(st.rate),
              ...segFunnels.map(({ s, f }) => <span key={s}>{pct(f.steps[k].rate)}</span>),
              st.lostHere,
            ])}
          />
          <div className="mt-5 grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">Why deals are lost at {stageShort(worst.stage)}</h3>
              <SimpleTable
                head={["Loss reason", "Deals", "Share"]}
                rows={reasons.map((r) => [
                  <Link key="r" className="text-link hover:underline" href={dealsHref({ ids: r.ids, title: `Lost at ${stageShort(worst.stage)}: ${r.reason}` })}>{r.reason}</Link>,
                  r.deals,
                  pct(r.share),
                ])}
              />
            </div>
            <div>
              <h3 className="text-sm font-medium">Win rate by use case</h3>
              <SimpleTable
                head={["Use case", { label: "Win rate", metric: "winRate" as const }, "Closed SQOs", { label: "Avg. deal", metric: "avgDeal" as const }]}
                rows={useCases.map((u) => [u.useCase, pct(u.winRate), u.closed, usd(u.avgDeal)])}
              />
            </div>
          </div>
        </Section>

        <Section
          id="velocity"
          title={`Enterprise takes ${ent.leadToClose} days from lead to close, ${((ent.leadToClose ?? 0) / Math.max(1, smb.leadToClose ?? 1)).toFixed(1)}x SMB; ${stuck} open deals have sat in their stage longer than usual`}
          subtitle="Median days per step for won new-logo deals, and how long open deals have been in their current stage."
          takeaway={`Do: clear the ${stuck} stuck deals in the next deal reviews: a dated next step, or close them out. Owner: each segment manager.`}
        >
          <div className="grid gap-6 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <h3 className="text-sm font-medium">Days per step and deal size (won deals)</h3>
              <SimpleTable
                head={["Segment", "Lead → SQL", "SQL → SQO", { label: "SQO → close", metric: "velocityDays" as const }, "Lead → close", { label: "Avg. deal", metric: "avgDeal" as const }]}
                rows={vel.map((v) => [v.segment, v.leadToSql ?? "–", v.sqlToSqo ?? "–", v.sqoToClose ?? "–", <strong key="t">{v.leadToClose ?? "–"}</strong>, usd(sizes.find((d) => d.segment === v.segment)?.avgDeal ?? null)])}
              />
            </div>
            <div className="lg:col-span-2">
              <h3 className="text-sm font-medium">Open deals: days in current stage</h3>
              <SimpleTable
                head={["Stage", "Open", { label: "Median", metric: "stageMedian" as const }, "Stuck"]}
                rows={ages.map((a) => [
                  stageShort(a.stage),
                  a.open,
                  a.median ?? "–",
                  a.stuck ? <Link key="s" className="hit min-w-6 justify-end text-link hover:underline" href={dealsHref({ flag: "stale", status: "open", title: "Open deals stale in their stage" })}>{a.stuck}</Link> : "0",
                ])}
              />
            </div>
          </div>
        </Section>

        <Section
          id="created"
          title={`New pipeline is running at ${usd(recent)} a week over the last 4 weeks, ${recent >= before ? "up" : "down"} ${pct(Math.abs(recent / Math.max(1, before) - 1))} on the 9 weeks before`}
          subtitle="SQO amount created per week, by the date each deal became an SQO. What is created now closes one to two quarters out."
          takeaway={falling.length ? `Do: rebuild ${falling.map((c) => c.s).join(" and ")} pipeline creation for next quarter. Owner: ${falling.map((c) => managerOf(c.s)).join(" and ")}, plan by the next weekly review.` : undefined}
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
            head={["Segment", "Change", "Last 4 weeks (avg)", "9 weeks before (avg)"]}
            rows={created.map((c) => [
              c.s,
              c.change === null ? "–" : <Pill key="c" tone={c.change >= 0 ? "good" : c.change >= -0.3 ? "warn" : "bad"}>{`${c.change >= 0 ? "+" : "−"}${pct(Math.abs(c.change))}`}</Pill>,
              usd(c.now),
              usd(c.prior),
            ])}
          />
        </Section>
      </div>
    </>
  );
}
