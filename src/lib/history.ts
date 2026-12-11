/**
 * Change over time. The dataset stores one prior snapshot per deal (values as of 7 days before the snapshot),
 * which is enough for week-over-week deltas, a weekly waterfall and slipped deals.
 * The forecast backtest is RECONSTRUCTED from deal dates (no stored weekly history): see backtest().
 */
import type { Dataset, Opportunity, Segment } from "./dataset";
import {
  CURRENT_QUARTER,
  QUARTER_END,
  SNAPSHOT,
  STAGE_PROB,
  daysBetween,
  quarterOf,
  viewNow,
  viewPrev,
  type DealView,
} from "./metrics";

export const PRIOR_WEEK = "2026-11-06";
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// ---------- weekly pipeline waterfall ----------
export type WaterfallStep = "Created" | "Pulled in" | "Increased" | "Decreased" | "Won" | "Lost" | "Pushed out";
export const WATERFALL_STEPS: WaterfallStep[] = ["Created", "Pulled in", "Increased", "Decreased", "Won", "Lost", "Pushed out"];
const INFLOW = new Set<WaterfallStep>(["Created", "Pulled in", "Increased"]);

export interface Waterfall {
  start: number;
  end: number;
  steps: { step: WaterfallStep; amount: number; signed: number; oppIds: string[] }[];
  reconciles: boolean;
}

const inQ = (v: DealView | null) => v !== null && v.isOpenSqo && quarterOf(v.closeDate) === CURRENT_QUARTER;

/** Q4 new-logo open pipeline, last week → today, decomposed. Start + inflows − outflows = end, to the dollar. */
export function waterfall(ds: Dataset, segment?: Segment): Waterfall {
  const opps = ds.opportunities.filter((o) => o.type === "New Logo" && (!segment || o.segment === segment));
  const acc = new Map<WaterfallStep, { amount: number; oppIds: string[] }>(WATERFALL_STEPS.map((s) => [s, { amount: 0, oppIds: [] }]));
  const add = (s: WaterfallStep, amount: number, id: string) => {
    const a = acc.get(s)!;
    a.amount += amount;
    a.oppIds.push(id);
  };
  let start = 0;
  let end = 0;
  for (const o of opps) {
    const prev = viewPrev(o);
    const now = viewNow(o)!;
    const wasIn = inQ(prev);
    const isIn = inQ(now);
    if (wasIn) start += prev!.amount;
    if (isIn) end += now.amount;
    if (wasIn && isIn) {
      const d = now.amount - prev!.amount;
      if (d > 0) add("Increased", d, o.oppId);
      if (d < 0) add("Decreased", -d, o.oppId);
    } else if (wasIn && !isIn) {
      if (o.isWon) add("Won", prev!.amount, o.oppId);
      else if (o.isClosed) add("Lost", prev!.amount, o.oppId);
      else add("Pushed out", prev!.amount, o.oppId);
    } else if (!wasIn && isIn) {
      const prevWasOpenSqoOtherQuarter = prev !== null && prev.isOpenSqo;
      add(prevWasOpenSqoOtherQuarter ? "Pulled in" : "Created", now.amount, o.oppId);
    }
  }
  const steps = WATERFALL_STEPS.map((step) => {
    const a = acc.get(step)!;
    return { step, amount: a.amount, signed: INFLOW.has(step) ? a.amount : -a.amount, oppIds: a.oppIds };
  });
  return { start, end, steps, reconciles: Math.round(start + sum(steps.map((s) => s.signed))) === Math.round(end) };
}

// ---------- slipped and pushed deals ----------
export interface SlippedDeal {
  opp: Opportunity;
  fromDate: string;
  toDate: string;
  daysPushed: number;
  leftQuarter: boolean;
}

/** New-logo open SQOs whose close date moved later in the past 7 days. leftQuarter = moved out of Q4. */
export function slippedDeals(ds: Dataset): SlippedDeal[] {
  return ds.opportunities
    .filter((o) => o.type === "New Logo" && o.isSqo && !o.isClosed && o.prev && viewPrev(o)?.isOpenSqo && o.prev.closeDate < o.closeDate)
    .map((o) => ({
      opp: o,
      fromDate: o.prev!.closeDate,
      toDate: o.closeDate,
      daysPushed: daysBetween(o.prev!.closeDate, o.closeDate),
      leftQuarter: quarterOf(o.prev!.closeDate) === CURRENT_QUARTER && quarterOf(o.closeDate) !== CURRENT_QUARTER,
    }))
    .sort((a, b) => Number(b.leftQuarter) - Number(a.leftQuarter) || b.opp.amount - a.opp.amount);
}

// ---------- reconstructed backtest ----------
const STAGE_BOUNDS: [number, string][] = [
  [0.25, "1 - Qualified"],
  [0.5, "2 - Demo"],
  [0.75, "3 - Validation/POC"],
  [Infinity, "4 - Proposal/Negotiation"],
];

export interface BacktestRow {
  quarter: string;
  asOf: string;
  forecastAtWeek7: number; // stage-probability method
  winRateForecastAtWeek7: number; // historical win-rate method
  commitProxyAtWeek7: number;
  actual: number;
  error: number; // (stage-probability forecast − actual) / actual
  winRateError: number;
}

/**
 * For Q1–Q3 FY2026, rebuild what the expected-value forecast would have said at the start of week 7,
 * using each deal's SQO and close dates (stage inferred from how far through its cycle it was).
 * Caveat (shown in the UI): it uses final close dates, so it can't see deals that slipped out, and it
 * flatters the forecast. It is a reconstruction, not stored history.
 */
export function backtest(ds: Dataset): BacktestRow[] {
  const quarters = [
    { q: "Q1 FY2026", start: "2026-01-01" },
    { q: "Q2 FY2026", start: "2026-04-01" },
    { q: "Q3 FY2026", start: "2026-07-01" },
  ];
  const newLogo = ds.opportunities.filter((o) => o.type === "New Logo" && o.isClosed);
  const wr = segmentWinRates(ds);
  return quarters.map(({ q, start }) => {
    const asOf = new Date(Date.parse(start) + 42 * 86_400_000).toISOString().slice(0, 10);
    const inQ = newLogo.filter((o) => quarterOf(o.closeDate) === q);
    const actual = sum(inQ.filter((o) => o.isWon).map((o) => o.amount));
    const wonBy = sum(inQ.filter((o) => o.isWon && o.closeDate <= asOf).map((o) => o.amount));
    let ev = 0;
    let evWin = 0;
    let commit = 0;
    for (const o of inQ) {
      if (!o.sqoDate || o.sqoDate > asOf || o.closeDate <= asOf) continue;
      const frac = daysBetween(o.sqoDate, asOf) / Math.max(1, daysBetween(o.sqoDate, o.closeDate));
      const stage = STAGE_BOUNDS.find(([b]) => frac < b)![1];
      ev += o.amount * STAGE_PROB[stage];
      evWin += o.amount * (wr[o.segment] ?? 0);
      if (stage === "4 - Proposal/Negotiation") commit += o.amount;
    }
    const forecastAtWeek7 = wonBy + ev;
    const winRateForecastAtWeek7 = wonBy + evWin;
    return {
      quarter: q,
      asOf,
      forecastAtWeek7,
      winRateForecastAtWeek7,
      commitProxyAtWeek7: wonBy + commit,
      actual,
      error: actual > 0 ? (forecastAtWeek7 - actual) / actual : 0,
      winRateError: actual > 0 ? (winRateForecastAtWeek7 - actual) / actual : 0,
    };
  });
}

/** SQO win rate (count) by segment across all closed new-logo SQOs. Used by the win-rate forecast method. */
export function segmentWinRates(ds: Dataset): Record<Segment, number> {
  const out = {} as Record<Segment, number>;
  for (const s of ["SMB", "MM", "ENT"] as Segment[]) {
    const closed = ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === s && o.isSqo && o.isClosed);
    out[s] = closed.filter((o) => o.isWon).length / Math.max(1, closed.length);
  }
  return out;
}

/** Forecast by the win-rate method: closed won + Σ open amount × segment win rate. */
export function winRateForecast(ds: Dataset, segment?: Segment): number {
  const wr = segmentWinRates(ds);
  const opps = ds.opportunities.filter(
    (o) => o.type === "New Logo" && (!segment || o.segment === segment) && quarterOf(o.closeDate) === CURRENT_QUARTER,
  );
  const won = sum(opps.filter((o) => o.isWon).map((o) => o.amount));
  return won + sum(opps.filter((o) => o.isSqo && !o.isClosed).map((o) => o.amount * wr[o.segment]));
}

/** Win-rate forecast as it stood last week (deal values one week earlier, same win rates). */
export function winRateForecastPrev(ds: Dataset, segment?: Segment): number {
  const wr = segmentWinRates(ds);
  let total = 0;
  for (const o of ds.opportunities) {
    if (segment && o.segment !== segment) continue;
    const v = viewPrev(o);
    if (!v || quarterOf(v.closeDate) !== CURRENT_QUARTER) continue;
    if (v.isWon) total += v.amount;
    else if (v.isOpenSqo) total += v.amount * wr[o.segment];
  }
  return total;
}

export const CATEGORY_ORDER = ["Commit", "Best Case", "Pipeline", "Omitted", "Won", "Lost", "Left Q4"] as const;
export type CategoryState = (typeof CATEGORY_ORDER)[number];

/** Q4 new-logo deals by forecast category last week (rows) → today (columns), with deal ids per cell. */
export function categoryMigration(ds: Dataset) {
  const state = (v: DealView | null): CategoryState | null => {
    if (!v) return null;
    if (v.isWon) return quarterOf(v.closeDate) === CURRENT_QUARTER ? "Won" : null;
    if (v.stage === "Closed Lost") return quarterOf(v.closeDate) === CURRENT_QUARTER ? "Lost" : null;
    if (!v.isOpenSqo) return null;
    if (quarterOf(v.closeDate) !== CURRENT_QUARTER) return "Left Q4";
    return (CATEGORY_ORDER as readonly string[]).includes(v.forecastCategory) ? (v.forecastCategory as CategoryState) : "Pipeline";
  };
  const cells = new Map<string, { ids: string[]; amount: number }>();
  for (const o of ds.opportunities) {
    if (o.type !== "New Logo" || !o.prev) continue;
    const before = state(viewPrev(o));
    if (!before || before === "Won" || before === "Lost" || before === "Left Q4") continue;
    let after = state(viewNow(o));
    if (!after) after = o.isClosed ? (o.isWon ? "Won" : "Lost") : "Left Q4";
    const key = `${before}→${after}`;
    const c = cells.get(key) ?? { ids: [], amount: 0 };
    c.ids.push(o.oppId);
    c.amount += o.prev.amount;
    cells.set(key, c);
  }
  return { rows: ["Commit", "Best Case", "Pipeline", "Omitted"] as CategoryState[], cols: [...CATEGORY_ORDER], cells };
}

/**
 * Is quota still reachable? Compares the weekly bookings needed for the rest of the quarter with the best
 * pace the team has ever sustained over the same number of closing weeks (Q1–Q3).
 */
export function reachability(ds: Dataset, quota: number, won: number, weeksLeft: number) {
  const wonDeals = ds.opportunities.filter((o) => o.type === "New Logo" && o.isWon);
  const needed = Math.max(0, quota - won) / Math.max(1, weeksLeft);
  /** Best weekly bookings pace any past quarter (Q1–Q3) sustained over its final `weeks` weeks. */
  const bestPaceOver = (weeks: number) =>
    Math.max(
      ...["2026-03-31", "2026-06-30", "2026-09-30"].map((qEnd) => {
        const from = new Date(Date.parse(qEnd) - (7 * weeks - 1) * 86_400_000).toISOString().slice(0, 10);
        return sum(wonDeals.filter((o) => o.closeDate >= from && o.closeDate <= qEnd).map((o) => o.amount)) / weeks;
      }),
    );
  // Replay the quarter week by week: after each week, what weekly pace did the rest of the quarter need?
  const q4Won = wonDeals.filter((o) => quarterOf(o.closeDate) === CURRENT_QUARTER);
  const weeksElapsed = 13 - weeksLeft;
  const byWeek = Array.from({ length: weeksElapsed }, (_, k) => {
    const week = k + 1;
    const end = new Date(Date.parse("2026-10-01") + (7 * week - 1) * 86_400_000).toISOString().slice(0, 10);
    const wonBy = sum(q4Won.filter((o) => o.closeDate <= end).map((o) => o.amount));
    const left = 13 - week;
    const neededPerWeek = Math.max(0, quota - wonBy) / left;
    const bestPace = bestPaceOver(left);
    return { week, end, wonBy, neededPerWeek, bestPace, reachable: neededPerWeek <= bestPace };
  });
  // The week the plan became unreachable = first week after which it never became reachable again.
  let unreachableSince: (typeof byWeek)[number] | null = null;
  for (let k = byWeek.length - 1; k >= 0 && !byWeek[k].reachable; k--) unreachableSince = byWeek[k];
  const bestLate = bestPaceOver(weeksLeft);
  const quarterTotals = ["Q1 FY2026", "Q2 FY2026", "Q3 FY2026"].map((q) => ({ quarter: q, won: sum(wonDeals.filter((o) => quarterOf(o.closeDate) === q).map((o) => o.amount)) }));
  const bestQuarter = quarterTotals.reduce((a, b) => (b.won > a.won ? b : a));
  return { bestQuarter, neededPerWeek: needed, bestPacePerWeek: bestLate, reachable: needed <= bestLate, byWeek, unreachableSince };
}

/** A forecast with a low–high band from a method's historical error range. */
export function forecastRange(expected: number, rows: BacktestRow[], method: "stage" | "winRate" = "stage") {
  const errs = rows.map((r) => (method === "stage" ? r.error : r.winRateError));
  // If the forecast ran X% high historically, actual ≈ forecast / (1 + X).
  const low = expected / (1 + Math.max(...errs));
  const high = expected / (1 + Math.min(...errs));
  const meanAbsErr = sum(errs.map(Math.abs)) / errs.length;
  return { low: Math.min(low, high), high: Math.max(low, high), meanAbsErr };
}

// ---------- pipeline creation pace ----------
/**
 * To reach target coverage on the remaining gap by week 9, how much SQO pipeline closing this quarter
 * must be created per week, versus the recent run-rate (last 4 weeks of new SQOs closing this quarter).
 */
export function creationPace(ds: Dataset, gap: number, openPipeline: number, targetCoverage: number, segment?: Segment) {
  const opps = ds.opportunities.filter((o) => o.type === "New Logo" && (!segment || o.segment === segment));
  const fourWeeksAgo = new Date(Date.parse(SNAPSHOT) - 28 * 86_400_000).toISOString().slice(0, 10);
  const recent = opps.filter(
    (o) => o.sqoDate && o.sqoDate > fourWeeksAgo && o.sqoDate <= SNAPSHOT && quarterOf(o.closeDate) === CURRENT_QUARTER,
  );
  const runRate = sum(recent.map((o) => o.amount)) / 4;
  const weeksToWeek9 = Math.max(1, Math.round((Date.parse("2026-11-26") - Date.parse(SNAPSHOT)) / (7 * 86_400_000)));
  const shortfall = Math.max(0, targetCoverage * gap - openPipeline);
  return { requiredPerWeek: shortfall / weeksToWeek9, runRate, shortfall, weeksToWeek9, quarterEnd: QUARTER_END };
}
