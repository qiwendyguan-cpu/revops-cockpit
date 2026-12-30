import { bestQuarters, fullFunnel, newLogoPace } from "./analysis";
import type { Dataset } from "./dataset";
import { pct, usd } from "./format";
import { landed, levers, type Picked, type WhatIfSegment } from "./funnelWhatIf";
import { managerOf } from "./team";

/** A funnel fix the plan can count on: the same cell, size and link value as on the funnel page. */
export interface PlanFix { id: string; pick: Picked; name: string; from: string; owner: string; worth: number }

export function whatIfSegments(ds: Dataset): WhatIfSegment[] {
  const pace = newLogoPace(ds);
  return fullFunnel(ds, "segment").slice(0, -1).map((r) => { const p = pace.segments.find((s) => s.segment === r.key)!; return { key: r.key, leads: r.leads, leadToSql: r.leadToSql ?? 0, sqlToSqo: r.sqlToSqo ?? 0, winRate: r.winRate ?? 0, deal: r.won ? r.wonAmount / r.won : 0, wonAmount: r.wonAmount, pace: p.now / Math.max(1, p.year) }; });
}

/** Every segment fix, largest first. Sized one at a time at today's pace. */
export function planFixes(ds: Dataset): PlanFix[] {
  const segs = whatIfSegments(ds);
  const pace = newLogoPace(ds);
  const base = landed(segs, []);
  return segs.flatMap((s) => {
    const p = pace.segments.find((x) => x.segment === s.key)!;
    const steps = levers([s], s.wonAmount, { sql: s.leadToSql, sqo: s.sqlToSqo, win: s.winRate }, bestQuarters(ds, (x) => x.segment === s.key));
    const owner = managerOf(s.key).replace(/ \(.*/, "");
    return [
      ...(s.pace < 0.95 ? [{ pick: { group: s.key, step: "pipe" as const, by: 1 }, name: `${s.key} pipeline creation`, from: `${usd(p.now)} a week, was ${usd(p.year)}`, owner: `${owner}, Ben Carter` }] : []),
      ...steps.filter((l) => l.lift > 0).map((l) => ({ pick: { group: s.key, step: l.key, by: l.lift }, name: `${s.key} ${l.key === "win" ? "win rate" : l.label}`, from: `${pct(l.today)}, best ${pct(l.today + l.lift)}`, owner })),
    ].map((f) => ({ ...f, id: `${f.pick.group}.${f.pick.step}`, worth: landed(segs, [f.pick]) - base }));
  }).filter((f) => f.worth > 1000).sort((a, b) => b.worth - a.worth);
}
