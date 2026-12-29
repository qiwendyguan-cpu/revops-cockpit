import type { Metadata } from "next";
import Link from "next/link";
import { FunnelArrows, type FunnelGroup } from "@/components/FunnelArrows";
import { CellBar, PageHeader, Pill, Section, SimpleTable } from "@/components/ui";
import { StackedBars } from "@/components/charts";
import { SEGMENT } from "@/lib/palette";
import { dealSizeAndCycle, fullFunnel, lossReasons, pipelineCreatedByWeek, stageAge, velocity } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { SEGMENTS, stageFunnel } from "@/lib/metrics";
import { MANAGERS, managerOf } from "@/lib/team";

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
  const sizes = dealSizeAndCycle(ds);
  const weeks = pipelineCreatedByWeek(ds, 13);
  const weekTotal = (r: Record<string, string | number>) => SEGMENTS.reduce((a, k) => a + Number(r[k]), 0);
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

  const stuckLink = (stage: string) => {
    const a = ages.find((x) => x.stage === stage);
    return a?.stuck ? <Link key="s" className="hit min-w-6 justify-end text-link hover:underline" href={dealsHref({ flag: "stale", status: "open", stage: a.stage, title: `${a.stuck} deals stuck in ${stageShort(a.stage)}` })}>{a.stuck}</Link> : "0";
  };
  const managers = SEGMENTS.map((s) => `${MANAGERS[s]} (${s})`).join(", ");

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
      <CellBar key="w" value={r.leadToWon ?? 0} max={0.12} tone={r.key === best.key ? "good" : "neutral"} text={pct(r.leadToWon, 1)} />,
      r.leads.toLocaleString("en-US"),
      pct(r.leadToSql),
      pct(r.sqlToSqo),
      pct(r.winRate),
      usd(r.wonAmount),
    ]);
  const head = ["", { label: "Lead → won", metric: "leadToWon" as const }, "Leads", { label: "Lead → SQL", metric: "leadToSql" as const }, { label: "SQL → SQO", metric: "sqlToSqo" as const }, { label: "Win rate", metric: "winRate" as const }, "Won ARR"];

  return (
    <>
      <PageHeader title="Funnel & velocity" lead="Where deals are won, lost and stuck. New logo, FY2026 to date." />
      <div className="space-y-4">
        <Section
          id="funnel"
          title={`${best.key} leads become wins at ${pct(best.leadToWon, 1)}, against ${rest.map((r) => `${pct(r.leadToWon, 1)} ${r.key.toLowerCase()}`).join(" and ")}`}
          subtitle="From lead to won deal. Pick a source or segment; arrow size is not to scale."
          takeaway={`Do: set a ${best.key.toLowerCase()}-sourced target in the FY27 plan; it is ${pct(src.find((r) => r.key === best.key)!.leads / bySource.at(-1)!.leads)} of leads but converts best at every step. Owner: ${MANAGERS.Partnerships}, with Q1 planning.`}
        >
          <FunnelArrows groups={groups} />
          <h3 className="mt-6 text-sm font-medium">Conversion by source and by segment</h3>
          <SimpleTable head={head} rows={[[<span key="s" className="text-xs font-medium text-ink-2">By source</span>], ...funnelRows([...bySource.slice(0, -1)].sort((a, b) => (b.leadToWon ?? 0) - (a.leadToWon ?? 0)), "source"), [<span key="g" className="text-xs font-medium text-ink-2">By segment</span>], ...funnelRows(bySegment, "segment")]} />
        </Section>

        <Section
          id="stages"
          title={`${stageShort(worst.stage)} has the lowest pass rate: ${pct(worst.rate)} of deals move on`}
          subtitle={`Stage-to-stage conversion of ${all.deals} closed new-logo SQOs. The last step is the move to Closed Won.`}
          takeaway={`Do: agree written success criteria before a deal enters ${stageShort(worst.stage)}, starting with the top reason (${reasons[0]?.reason ?? "none recorded"}). Owner: ${managers}, from the next deal review.`}
        >
          <SimpleTable
            head={["Stage", "Move on (all)", ...SEGMENTS.map((s) => `${s}`), "Lost here", "Stuck now"]}
            rows={all.steps.map((st, k) => [
              stageShort(st.stage),
              <CellBar key="b" value={st.rate ?? 0} max={1} tone={st === worst ? "bad" : "neutral"} text={pct(st.rate)} />,
              ...segFunnels.map(({ s, f }) => <span key={s}>{pct(f.steps[k].rate)}</span>),
              st.lostHere,
              stuckLink(st.stage),
            ])}
          />
          <h3 className="mt-5 text-sm font-medium">Why {reasons.reduce((a, r) => a + r.deals, 0)} deals were lost at {stageShort(worst.stage)}</h3>
          <ul className="mt-2 grid max-w-xl gap-y-1.5 text-sm">
            {reasons.map((r) => (
              <li key={r.reason} className="flex items-center gap-3">
                <Link className="hit w-32 shrink-0 text-link sm:w-44 hover:underline" href={dealsHref({ ids: r.ids, title: `Lost at ${stageShort(worst.stage)}: ${r.reason}` })}>{r.reason}</Link>
                <span aria-hidden className="min-w-0 flex-1"><span className={`block h-2.5 rounded-sm ${r === reasons[0] ? "bg-[#4c5b73]" : "bg-[#c3ccd9]"}`} style={{ width: `${(r.deals / reasons[0].deals) * 100}%` }} /></span>
                <span className="tabular w-6 shrink-0 text-right">{r.deals}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="velocity"
          title={`Enterprise takes ${ent.leadToClose} days from lead to close, ${((ent.leadToClose ?? 0) / Math.max(1, smb.leadToClose ?? 1)).toFixed(1)}x SMB; ${stuck} open deals have sat in their stage longer than usual`}
          subtitle="Median days per step for won new-logo deals, from first touch to signature. The stage table above links the stuck deals."
          takeaway={`Do: clear the ${stuck} stuck deals in the next deal reviews: a dated next step, or close them out. Owner: ${managers}.`}
        >
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-medium">Days per step and deal size (won deals)</h3>
              <SimpleTable
                head={["Segment", "Lead → close", "Lead → SQL", "SQL → SQO", { label: "SQO → close", metric: "velocityDays" as const }, { label: "Avg. deal", metric: "avgDeal" as const }]}
                rows={vel.map((v) => [v.segment, <CellBar key="t" value={v.leadToClose ?? 0} max={140} text={`${v.leadToClose ?? "–"}`} />, v.leadToSql ?? "–", v.sqlToSqo ?? "–", v.sqoToClose ?? "–", usd(sizes.find((d) => d.segment === v.segment)?.avgDeal ?? null)])}
              />
            </div>
          </div>
        </Section>

        <Section
          id="created"
          title={`New-logo pipeline is running at ${usd(recent)} a week over the last 4 weeks, ${recent >= before ? "up" : "down"} ${pct(Math.abs(recent / Math.max(1, before) - 1))} on the 9 weeks before`}
          subtitle={`New deals by the week they qualified. Dashed lines show each period's average.`}
          takeaway={falling.length ? `Do: rebuild ${falling.map((c) => c.s).join(" and ")} pipeline creation for next quarter. Owner: ${falling.map((c) => managerOf(c.s)).join(" and ")}, plan by the next weekly review.` : undefined}
        >
          <StackedBars
            label="New-logo pipeline created per week by segment"
            averages={[
              { from: String(weeks[0].label), to: String(weeks[8].label), y: before, name: "9 weeks before" },
              { from: String(weeks[9].label), to: String(weeks[12].label), y: recent, name: "Last 4 weeks", shade: true },
            ]}
            data={weeks}
            keys={[
              { key: "SMB", name: "SMB", color: SEGMENT.SMB },
              { key: "MM", name: "MM", color: SEGMENT.MM },
              { key: "ENT", name: "ENT", color: SEGMENT.ENT },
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
