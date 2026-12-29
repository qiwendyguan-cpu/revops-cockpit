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
          subtitle={`Stage-to-stage conversion of ${all.deals} closed new-logo SQOs. The last step is the move to Closed Won. Shaded = lowest in its segment.`}
          takeaway={`Do: agree written success criteria before a deal enters ${stageShort(worst.stage)}, starting with the top reason (${reasons[0]?.reason ?? "none recorded"}). Owner: ${managers}, from the next deal review.`}
        >
          <SimpleTable
            head={["Stage", "Move on (all)", ...SEGMENTS.map((s) => `${s}`), "Lost here", "Stuck now"]}
            rows={all.steps.map((st, k) => [
              stageShort(st.stage),
              <CellBar key="b" value={st.rate ?? 0} max={1} tone={st === worst ? "bad" : "neutral"} text={pct(st.rate)} />,
              ...segFunnels.map(({ s, f }) => <span key={s} className={f.steps[k].rate === Math.min(...f.steps.map((x) => x.rate ?? 1)) ? "rounded bg-[#fff4d6] px-1.5 py-0.5 font-medium" : ""}>{pct(f.steps[k].rate)}</span>),
              st.lostHere,
              stuckLink(st.stage),
            ])}
          />
          <h3 className="mt-5 text-sm font-medium">Why {reasons.reduce((a, r) => a + r.deals, 0)} deals were lost at {stageShort(worst.stage)}</h3>
          <p className="mt-1 text-sm">
            {reasons[0].deals / reasons.reduce((a, r) => a + r.deals, 0) < 0.33 ? "No single reason dominates: " : "Most common first: "}
            {reasons.map((r, k) => (
              <span key={r.reason}>
                {k > 0 && ", "}
                <Link className="text-link hover:underline" href={dealsHref({ ids: r.ids, title: `Lost at ${stageShort(worst.stage)}: ${r.reason}` })}>{r.reason.toLowerCase()}</Link> {r.deals}
              </span>
            ))}.
          </p>
        </Section>

        <Section
          id="velocity"
          title={`Enterprise takes ${ent.leadToClose} days from lead to close, ${((ent.leadToClose ?? 0) / Math.max(1, smb.leadToClose ?? 1)).toFixed(1)}x SMB; ${stuck} open deals have sat in their stage longer than usual`}
          subtitle="Median days per step for won new-logo deals, from first touch to signature. The stage table above links the stuck deals."
          takeaway={`Do: clear the ${stuck} stuck deals by the next forecast call: a dated next step, or close them out. Owner: ${managers}.`}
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
          subtitle={`New deals by the week they qualified. Dashed lines are averages; the last 4 weeks are shaded. All three share one scale.`}
          takeaway={falling.length ? `Do: rebuild ${falling.map((c) => c.s).join(" and ")} pipeline creation for next quarter. Owner: ${falling.map((c) => managerOf(c.s)).join(" and ")}, plan by the next weekly review.` : undefined}
        >
          {/* One chart per segment on a shared axis, so the segment that fell is visible */}
          <div className="grid gap-x-6 gap-y-5 lg:grid-cols-3">
            {[...created].reverse().map((c) => (
              <div key={c.s}>
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  {c.s}
                  {c.change !== null && <Pill tone={c.change >= 0 ? "good" : c.change >= -0.3 ? "warn" : "bad"}>{`${c.change >= 0 ? "+" : "−"}${pct(Math.abs(c.change))}`}</Pill>}
                </h3>
                <StackedBars
                  label={`${c.s} new-logo pipeline created per week: ${usd(c.prior)} a week before, ${usd(c.now)} in the last 4 weeks`}
                  height={190}
                  legend={false}
                  max={Math.max(...weeks.flatMap((x) => SEGMENTS.map((k) => Number(x[k]))))}
                  averages={[
                    { from: String(weeks[0].label), to: String(weeks[8].label), y: c.prior, name: "9 weeks before" },
                    { from: String(weeks[9].label), to: String(weeks[12].label), y: c.now, name: "Last 4 weeks", shade: true },
                  ]}
                  data={weeks}
                  keys={[{ key: c.s, name: c.s, color: SEGMENT[c.s] }]}
                />
              </div>
            ))}
          </div>
        </Section>
      </div>
    </>
  );
}
