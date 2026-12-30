import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { StackedBars } from "@/components/charts";
import type { FunnelGroup } from "@/components/FunnelArrows";
import { FixGrid, type Fix, type FunnelRow } from "@/components/FixList";
import { FunnelViews } from "@/components/FunnelViews";
import { CellBar, PageHeader, SimpleTable } from "@/components/ui";
import { bestQuarters, quarterRates, stepDays, fullFunnel, lossReasons, pipelineCreatedByWeek } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { applyDealFilters } from "@/lib/dealQuery";
import { pct, usd } from "@/lib/format";
import { advisePicks, levers as sizeLevers, pickOf, stepValues, type WhatIfSegment } from "@/lib/funnelWhatIf";
import { dealsHref } from "@/lib/links";
import { daysBetween, funnelBySource, OPEN_STAGES, SNAPSHOT, stageFunnel, stageShort } from "@/lib/metrics";
import { plannerContext } from "@/lib/planDefaults";
import { planFixes, whatIfSegments } from "@/lib/funnelFixes";
import { hireRungs, runPlan, withoutHires } from "@/lib/planner";
import { RULES, stageAgeP75 } from "@/lib/risks";
import { MANAGERS, managerOf } from "@/lib/team";

export const metadata: Metadata = { title: "Funnel & velocity" };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
/** One habit per stage that stops deals dying there. */
const STAGE_FIX: Record<string, string> = {
  Qualified: "Confirm the problem, the buyer and a date before booking a demo.",
  Demo: "Run each demo on the customer's own use case, with the economic buyer in the room.",
  POC: "Agree written success criteria before a POC starts.",
  Proposal: "Confirm the paper process and who signs before a proposal goes out.",
};

export default async function FunnelPage() {
  const ds = await getDataset();
  const bySource = fullFunnel(ds, "source");
  const bySegment = fullFunnel(ds, "segment");
  const total = { ...bySource.at(-1)!, key: "All" };
  const sources = bySource.slice(0, -1);
  const partnerShare = funnelBySource(ds).find((x) => x.source === "Partner")?.shareOfNewLogoOpps ?? 0;

  const usual = stageAgeP75(ds);
  type Row = (typeof bySource)[number];
  type By = "source" | "segment";
  const what = (r: Row): WhatIfSegment => ({ key: r.key, leads: r.leads, leadToSql: r.leadToSql ?? 0, sqlToSqo: r.sqlToSqo ?? 0, winRate: r.winRate ?? 0, deal: r.won ? r.wonAmount / r.won : 0, wonAmount: r.wonAmount, pace: ((p) => p.now / Math.max(1, p.year))(paceOf(year, [r.key])) });
  const today = (r: Row) => ({ sql: r.leadToSql ?? 0, sqo: r.sqlToSqo ?? 0, win: r.winRate ?? 0 });
  const only = (by: By, key: string) => (x: { source: string; segment: string }) => x[by] === key;
  const year = pipelineCreatedByWeek(ds, 52);
  const weeks = year.slice(-13);
  // What the FY27 plan needs from new logos, split as the plan splits quota.
  const ctx = plannerContext(ds);
  const fy27 = runPlan(ctx.defaults, ctx.existing, ctx.customers);
  // The page opens with the fixes the planner advises, so both tell one story.
  const rungs = hireRungs(fy27, ctx.defaults, () => true);
  const advisedTeam = withoutHires(fy27, ctx.defaults, rungs.filter((h) => !h.pays).map((h) => h.id));
  const advice = advisePicks(whatIfSegments(ds), planFixes(ds), Object.fromEntries(advisedTeam.segments.map((s) => [s.segment, Math.min(s.capacity, s.quotaNeeded) * ctx.defaults.attainmentFactor])));
  /** What each segment's AEs can close with none, one, two… of the plan's hires. */
  const closes = Object.fromEntries(fy27.segments.map((s) => { const mine = rungs.filter((h) => h.pays && h.segment === s.segment); return [s.segment, [0, ...mine.map((_, k) => k + 1)].map((k) => withoutHires(fy27, ctx.defaults, rungs.filter((h) => !mine.slice(0, k).includes(h)).map((h) => h.id)).segments.find((x) => x.segment === s.segment)!.capacity * ctx.defaults.attainmentFactor)]; }));
  const goalOf = (key: string) => { const x = fy27.segments.find((y) => y.segment === key); return key === "All" ? fy27.newLogoNeeded : x ? x.quotaNeeded * ctx.defaults.attainmentFactor : null; };
  /** Qualified pipeline a week: the last 4 weeks against the 12-month average, which is the pace the arrows show. */
  const paceOf = (rows: typeof year, keys: string[]) => { const w = rows.map((x) => keys.reduce((a, k) => a + Number(x[k]), 0)); return { now: avg(w.slice(-4)), year: avg(w) }; };

  /** Everything one group could fix, each sized as new ARR a year, with the evidence behind it. */
  const fixesFor = (r: Row, by: By): Fix[] => {
    const pick = only(by, r.key);
    const own = { ...ds, leads: ds.leads.filter(pick), opportunities: ds.opportunities.filter(pick) };
    const filter = { [by]: r.key };
    const owner = by === "segment" ? managerOf(r.key) : r.key === "Partner" ? MANAGERS.Partnerships : `${MANAGERS.RevOps} with the segment managers`;
    const steps = sizeLevers([what(r)], r.wonAmount, today(r), bestQuarters(ds, pick));

    const trends = quarterRates(ds, pick);

    // Pipeline creation: what the year loses if the last 4 weeks' pace holds.
    const pace = paceOf(year, [r.key]);
    const { now, year: prior } = pace;
    const ownYear = pipelineCreatedByWeek(own, 52);
    const parts = (by === "segment" ? ["Inbound", "Outbound", "Partner"] : ["ENT", "MM", "SMB"]).map((k) => ({ k, ...paceOf(ownYear, [k]) })).sort((a, b) => (a.now - a.year) - (b.now - b.year));
    const created: Fix = {
      trend: [],
      id: `${r.key}-created`, group: r.key, step: "created", tryIt: { show: r.key, u_pipe: "1" }, name: `${r.key} pipeline creation`, level: { now, best: prior }, was: `${usd(prior)} a week`, now: `${usd(now)} a week`,
      worth: r.wonAmount * Math.max(0, 1 - now / Math.max(1, prior)),
      todo: now >= prior ? `Nothing to fix: ${r.key} now creates ${usd(now)} of qualified pipeline a week, above its 12-month average of ${usd(prior)}.` : `Bring ${r.key} back to ${usd(prior)} of qualified pipeline a week, starting with ${parts[0].k}, down from ${usd(parts[0].year)} to ${usd(parts[0].now)}.`,
      owner: `${owner}${by === "segment" ? " with Ben Carter (SDRs)" : ""}, by November 20`,
      basis: `New ARR a year from creating the 12-month average again, instead of the last 4 weeks' pace. Win rate and deal size stay the same.`,
      proof: (
        <>
        <p className="mb-2 text-xs text-ink-2">Qualified pipeline created each week. Dashed lines are averages: {usd(prior)} over 12 months, then {usd(now)} in the last 4 weeks (shaded).</p>
        <StackedBars
          label={`${r.key} new-logo pipeline created per week: ${usd(prior)} a week over 12 months, ${usd(now)} in the last 4 weeks`}
          height={230}
          legend={false}
          averages={[
            { from: String(weeks[0].label), to: String(weeks[8].label), y: prior, name: "12-month average" },
            { from: String(weeks[9].label), to: String(weeks[12].label), y: now, name: "Last 4 weeks", shade: true },
          ]}
          data={weeks}
          keys={[{ key: r.key, name: r.key, color: "#6f7f96" }]}
        />
        <p className="mt-2 text-sm"><span className="font-medium">{now < prior ? "Where it fell: " : "By source: "}</span>{parts.map((x, k) => <Fragment key={x.k}>{k > 0 && "; "}{x.k} {usd(x.year)} → <span className={x.now < x.year * 0.9 ? "font-medium text-[#a32020]" : ""}>{usd(x.now)}</span></Fragment>)} a week.</p>
        </>
      ),
    };

    // Win rate: where deals stop, why, and what is stuck now.
    const stages = stageFunnel(own);
    const worst = stages.steps.reduce((a, b) => ((b.rate ?? 1) < (a.rate ?? 1) ? b : a));
    const mean = avg(stages.steps.map((x) => x.rate ?? 0));
    const reasons = lossReasons(own, worst.stage);
    const link = (n: number, f: Parameters<typeof applyDealFilters>[1], title: string) => (n && applyDealFilters(ds, f).length === n ? <Link key="l" className="num-link" href={dealsHref({ ...f, title })}>{n}</Link> : n);
    const stageProof = (
      <>
        <SimpleTable
          squeeze
          head={["Stage", `Move on (line = ${pct(mean)})`, "Lost here", "Slow"]}
          phoneHide={[3]}
          rows={stages.steps.map((st) => {
            const lost = { ...filter, lostAt: st.stage, status: "lost" as const, type: "New Logo" as const, sqo: "1" as const };
            const late = own.opportunities.filter((o) => o.type === "New Logo" && !o.isClosed && o.stage === st.stage && o.stageEnteredDate && daysBetween(o.stageEnteredDate, SNAPSHOT) > (usual[st.stage] ?? 0)).map((o) => o.oppId);
            return [
              stageShort(st.stage),
              <CellBar key="b" value={st.rate ?? 0} max={1} target={mean} reference strong={st === worst} text={pct(st.rate)} />,
              link(st.lostHere, lost, `${st.lostHere} ${r.key} deals lost at ${stageShort(st.stage)}`),
              late.length ? <Link key="s" className="num-link" href={dealsHref({ ids: late, title: `${late.length} slow ${r.key} deals in ${stageShort(st.stage)}` })}>{late.length}</Link> : 0,
            ];
          })}
        />
        {reasons.length > 0 && <p className="mt-3 text-sm max-sm:leading-6"><span className="font-medium">Why deals were lost at {stageShort(worst.stage)}: </span>{reasons.map((x, k) => <Fragment key={x.reason}>{k > 0 && ", "}<Link className="text-link hover:underline max-sm:py-1" href={dealsHref({ ids: x.ids, title: `${r.key}, lost at ${stageShort(worst.stage)}: ${x.reason}` })}>{x.reason}</Link> {x.deals}</Fragment>)}.</p>}
      </>
    );

    // The two early steps: the same rate split the other way.
    const other: By = by === "segment" ? "source" : "segment";
    const split = fullFunnel(own, other).slice(0, -1).filter((x) => x.leads > 0);
    const splitProof = (k: "leadToSql" | "sqlToSqo") => {
      const low = split.reduce((a, b) => ((b[k] ?? 1) < (a[k] ?? 1) ? b : a));
      return (
        <SimpleTable
          squeeze
          head={[other === "source" ? "Lead source" : "Segment", { label: k === "leadToSql" ? "Lead → SQL" : "SQL → SQO", metric: k }, k === "leadToSql" ? "Leads" : "SQLs"]}
          rows={split.map((x) => [x.key, <CellBar key="b" value={x[k] ?? 0} max={1} target={r[k] ?? 0} reference strong={x === low} text={pct(x[k])} />, (k === "leadToSql" ? x.leads : x.sqls).toLocaleString("en-US")])}
        />
      );
    };
    const lowest = (k: "leadToSql" | "sqlToSqo") => split.reduce((a, b) => ((b[k] ?? 1) < (a[k] ?? 1) ? b : a)).key;

    return [
      created,
      ...steps.map((l): Fix => ({
        id: `${r.key}-${l.key}`, group: r.key, step: l.key, tryIt: l.lift > 0 ? { show: r.key, [l.param]: l.lift.toFixed(2) } : null,
        name: `${r.key} ${l.key === "win" ? "win rate" : l.label}`,
        was: l.best ? `${pct(l.today + l.lift)} in ${l.best.quarter}` : "",
        trend: trends[l.key].map((x) => ({ label: x.quarter, v: x.rate, n: x.n })),
        now: pct(l.today), level: { now: l.today, best: l.today + l.lift },
        worth: l.worth * what(r).pace,
        todo: { win: STAGE_FIX[stageShort(worst.stage)] ?? "Review the lost deals with each manager.", sqo: `Agree what counts as an SQO, starting with ${lowest("sqlToSqo")}, where the fewest SQLs qualify.`, sql: `Reach every lead within a day, starting with ${lowest("leadToSql")}, where the fewest become an SQL.` }[l.key],
        owner: `${owner}, from November 16`,
        basis: `Today's pace with this step at its best finished quarter and the others unchanged.`,
        proof: l.key === "win" ? stageProof : splitProof(l.key === "sql" ? "leadToSql" : "sqlToSqo"),
      })),
    ];
  };

  /** A group's own funnel, and its open deals by stage with the days each has sat there. */
  const rowOf = (g: Row, by: By): FunnelRow => {
    const key = g.key;
    const mine = ds.opportunities.filter((o) => o.type === "New Logo" && o[by] === key);
    const stages = OPEN_STAGES.map((st) => ({ name: stageShort(st), usual: usual[st] ?? 0, open: mine.filter((o) => !o.isClosed && o.stage === st && o.stageEnteredDate).map((o) => ({ id: o.oppId, name: o.accountName, amount: o.amount, close: o.closeDate, owner: ds.reps.find((x) => x.repId === o.ownerId)?.repName ?? "", days: daysBetween(o.stageEnteredDate!, SNAPSHOT) })).sort((p, q) => q.amount - p.amount) }));
    return { group: key, stages };
  };

  // A segment's fix is worth what it adds to the FY27 plan, so this page and the planner give one number.
  const segmentFixes = bySegment.slice(0, -1).flatMap((x) => {
    const own = fixesFor(x, "segment");
    const values = stepValues(what(x), closes[x.key], advice, own.flatMap((f) => pickOf(f) ?? []), advice);
    return own.map((f): Fix => { const p = pickOf(f); return { ...f, feeds: f.worth, worth: p ? Math.max(0, values.get(p.step) ?? 0) : 0 }; });
  });

  /** The whole page for one group. Every figure and link below is that group's own. */
  const view = (r: Row, by?: By) => {
    const segments = by ? [what(r)] : bySegment.slice(0, -1).map(what);
    const levers = sizeLevers(segments, r.wonAmount, today(r), bestQuarters(ds, by ? only(by, r.key) : () => true));
    const group: FunnelGroup = { ...r, href: dealsHref({ ...(by ? { [by]: r.key } : {}), type: "New Logo", status: "won", title: `${r.key} new-logo deals won` }) };
    // A segment is always shown beside the others; a source stands alone.
    const segs = bySegment.slice(0, -1);
    const fixes = by === "source" ? fixesFor(r, by) : segmentFixes.filter((f) => !by || f.group === r.key);
    const rows = by === "source" ? [rowOf(r, by)] : segs.filter((x) => !by || x.key === r.key).map((x) => rowOf(x, "segment"));
    const mine = fixes.filter((f) => !by || f.group === r.key).sort((a, b) => b.worth - a.worth);
    const top = mine.find((f) => f.worth > 0);
    const full = by === "segment" && !top && r.wonAmount * what(r).pace >= closes[r.key][0];
    const next = mine[1]?.worth > 0 ? mine[1] : null;

    return (
        <div id="funnel" className="scroll-mt-20 space-y-4">
          <Suspense fallback={<p className="text-sm text-ink-2">Loading funnel…</p>}>
          <FixGrid
          title={full ? `${r.key} has enough pipeline: it feeds ${usd(r.wonAmount * what(r).pace)}, and today's AEs can close ${usd(closes[r.key][0])}` : top ? `Fix ${top.name} first: worth ${usd(top.worth)} of new ARR a year${next ? `, against ${usd(next.worth)} for ${next.name}` : ""}` : `${pct(r.leadToWon, 1)} of ${r.key} leads become a win, for ${usd(r.wonAmount)} of new ARR in 12 months`}
          subtitle="New-logo leads created Nov 2025 – Nov 2026; recent leads may still close. Win rate is of closed SQOs, and SQL → SQO of SQLs already decided, so open ones are left out. Arrow size is not to scale. Today's pace = the last 12 months of new ARR by segment, scaled by the last 4 weeks of qualified pipeline against the 12-month average. The planner starts from the same figure. Four weeks is a short time, so check it again each month. A rate is sized as the new ARR a year it would add at that pace, at its best finished quarter. A segment's fix is worth what it adds to what the FY27 plan lands, after what its AEs can close: what the plan loses without it, or gains with it. Fixes in a segment work together, so they add up to more than the total. A source has no plan, so its fixes are sized on pipeline alone. A deal is slow when it has sat in its stage longer than three in four open deals there, the same rule as on the deal page."
          takeaway={full ? `Do: leave this funnel alone and make the ${r.key} hire in the FY27 plan first; any fix here adds nothing until there are AEs to work it. Owner: ${managerOf(r.key)}.` : top ? `Do: ${top.todo.charAt(0).toLowerCase()}${top.todo.slice(1)}${r.key === "Partner" ? ` Set a partner-sourced target of ${RULES.partner.targetShare * 100}% of new-logo opportunities in the FY27 plan; today it is ${pct(partnerShare)}.` : ""} Owner: ${top.owner}.` : undefined}
          arrows={{ g: group, days: stepDays(ds, by ? only(by, r.key) : () => true), levers, pace: paceOf(year, by ? [r.key] : segs.map((x) => x.key)) }}
          fixes={fixes} rows={rows} group={r.key} segments={segments} goals={by === "source" ? null : Object.fromEntries(segments.map((s) => [s.key, goalOf(s.key) ?? 0]))} advice={by === "source" ? null : advice} closes={by === "source" ? null : closes}
          />
          </Suspense>
        </div>

    );
  };

  return (
    <>
      <PageHeader title="Funnel & velocity" lead="Which step to fix first in each segment, and how long deals take." />
      <Suspense fallback={<div className="space-y-4">{view(total)}</div>}>
        <FunnelViews views={[{ key: "All", node: view(total) }, ...sources.map((r) => ({ key: r.key, kind: "Source", node: view(r, "source") })), ...bySegment.slice(0, -1).map((r) => ({ key: r.key, kind: "Segment", node: view(r, "segment") }))]} />
      </Suspense>
    </>
  );
}
