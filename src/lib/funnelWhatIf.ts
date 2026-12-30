/** Funnel what-if maths, shared by the page (server) and the sliders (browser). */
export interface WhatIfSegment { key: string; leads: number; leadToSql: number; sqlToSqo: number; winRate: number; deal: number; /** New ARR won in the last 12 months. */ wonAmount: number; /** Pipeline at the last 4 weeks' pace as a share of the 12-month average. */ pace: number }

export type Lift = { sql: number; sqo: number; win: number };
export const NONE: Lift = { sql: 0, sqo: 0, win: 0 };

/** A fix picked in the grid: one step of one segment (or source), and how far it moves. Pipeline is a share of its average. */
export interface Picked { group: string; step: "sql" | "sqo" | "win" | "pipe"; by: number }
/** A fix as a pick for the link: which step it moves, and by how much. */
export const pickOf = (f: { group: string; tryIt: Record<string, string> | null }): Picked | null => { const e = Object.entries(f.tryIt ?? {}).find(([k]) => k.startsWith("u_")); return e ? { group: f.group, step: e[0].slice(2) as Picked["step"], by: Number(e[1]) } : null; };
/** "ENT.win.0.10,MM.sql.0.04" in the link. */
export const readPicks = (v: string | null): Picked[] => (v ?? "").split(",").flatMap((x) => { const [group, step, ...n] = x.split("."); const by = Number(n.join(".")); return group && ["sql", "sqo", "win", "pipe"].includes(step) && Number.isFinite(by) && by >= 0 ? [{ group, step: step as Picked["step"], by: step === "pipe" ? Math.min(1.5, Math.max(0.3, by)) : Math.min(MAX_LIFT, by) }] : []; });
export const writePicks = (xs: Picked[]) => (xs.length ? xs.map((x) => `${x.group}.${x.step}.${x.by}`).join(",") : "none");

/** New ARR a year at today's pace, with the picked fixes in place. Every pick can only add. */
export const landed = (segs: WhatIfSegment[], picks: Picked[]) => segs.reduce((a, s) => {
  const own = picks.filter((p) => p.group === s.key);
  const times = (rate: number, step: Picked["step"]) => (rate ? Math.min(1, rate + own.filter((p) => p.step === step).reduce((n, p) => n + p.by, 0)) / rate : 1);
  return a + s.wonAmount * times(s.leadToSql, "sql") * times(s.sqlToSqo, "sqo") * times(s.winRate, "win") * (own.some((p) => p.step === "pipe") ? 1 : s.pace);
}, 0);

/** The fixes to plan for: in each segment the fewest, largest first, that feed what its AEs can close. */
export const advisePicks = (segs: WhatIfSegment[], fixes: { pick: Picked }[], closes: Record<string, number>) => segs.flatMap((s) => {
  const out: Picked[] = [];
  for (const f of fixes.filter((x) => x.pick.group === s.key)) { if (landed([s], out) >= (closes[s.key] ?? 0) * 0.985) break; out.push(f.pick); }
  return out;
});

/**
 * What each fix adds to what a segment lands, counted in the planner's order so the ticked ones add up: advised steps
 * first, then whichever adds most at that point, with the plan's hires taking their turn. `closes[k]` is what the AEs can
 * close with the first k hires. A fix that isn't ticked shows what it would add last.
 */
export function stepValues(s: WhatIfSegment, closes: number[], picks: Picked[], others: Picked[], advice: Picked[] = picks) {
  type Item = { id: string; fix?: Picked; hire?: boolean };
  const lands = (xs: Item[]) => Math.min(closes[Math.min(closes.length - 1, xs.filter((x) => x.hire).length)], landed([s], xs.flatMap((x) => x.fix ?? [])));
  const own = picks.filter((p) => p.group === s.key);
  const ticked = (p: Picked) => own.find((x) => x.step === p.step);
  const all = [...own, ...others.filter((p) => p.group === s.key && !ticked(p))];
  const hires: Item[] = closes.slice(1).map((_, k) => ({ id: `${s.key}-hire-${k}`, hire: true }));
  const first = (x: Item) => Number(!!x.hire || advice.some((p) => p.group === s.key && p.step === x.fix?.step));
  let wait: Item[] = [...all.map((p) => ({ id: p.step, fix: p })), ...hires];
  const line: Item[] = [];
  while (wait.length) { const next = [...wait].sort((p, q) => first(q) - first(p) || lands([...line, q]) - lands([...line, p]) || p.id.localeCompare(q.id))[0]; line.push(next); wait = wait.filter((x) => x !== next); }
  const out = new Map<Picked["step"], number>();
  let have: Item[] = [];
  let got = lands([]);
  for (const x of line.filter((y) => y.hire || ticked(y.fix!))) { have = [...have, x]; const v = Math.max(0, lands(have) - got); if (x.fix) out.set(x.fix.step, v); got += v; }
  for (const x of line) if (x.fix && !out.has(x.fix.step)) out.set(x.fix.step, lands([...have, x]) - got);
  return out;
}

const run = (segs: WhatIfSegment[], l: Lift) => {
  const out = { sqls: 0, sqos: 0, won: 0, arr: 0 };
  for (const s of segs) {
    const sqls = s.leads * Math.min(1, s.leadToSql + l.sql);
    const sqos = sqls * Math.min(1, s.sqlToSqo + l.sqo);
    const won = sqos * Math.min(1, s.winRate + l.win);
    out.sqls += sqls; out.sqos += sqos; out.won += won; out.arr += won * s.deal;
  }
  return out;
};

/** How many times larger each stage gets at the new rates. Applied to the real counts, so there is one baseline: what happened. */
export function funnelTimes(segs: WhatIfSegment[], l: Lift) {
  const a = run(segs, NONE);
  const b = run(segs, l);
  const r = (k: keyof typeof a) => (a[k] ? b[k] / a[k] : 1);
  return { sqls: r("sqls"), sqos: r("sqos"), won: r("won"), arr: r("arr") };
}

export interface Lever {
  key: keyof Lift;
  param: string;
  label: string;
  /** Today's rate. */
  today: number;
  /** Its best finished quarter; null when none has enough records. */
  best: { quarter: string; rate: number } | null;
  /** The rise that gets there, and the ARR it would have added with the other steps unchanged. */
  lift: number;
  worth: number;
}

export const MAX_LIFT = 0.2;
const SHAPE: Pick<Lever, "key" | "param" | "label">[] = [
  { key: "sql", param: "u_sql", label: "Lead → SQL" },
  { key: "sqo", param: "u_sqo", label: "SQL → SQO" },
  { key: "win", param: "u_win", label: "Win rate" },
];

/** Every step in funnel order, sized by going back to its own best quarter: a rate the team has already reached once. */
export function levers(segs: WhatIfSegment[], wonAmount: number, today: Lift, best: Record<keyof Lift, { quarter: string; rate: number } | null>): Lever[] {
  return SHAPE.map((l) => {
    const b = best[l.key];
    const up = b ? b.rate - today[l.key] : 0;
    // Whole points, as the slider moves, so the button and the slider give the same figure.
    const lift = up >= 0.005 ? Math.min(MAX_LIFT, Math.round(up * 100) / 100) : 0;
    return { ...l, today: today[l.key], best: b, lift, worth: wonAmount * (funnelTimes(segs, { ...NONE, [l.key]: lift }).arr - 1) };
  });
}
