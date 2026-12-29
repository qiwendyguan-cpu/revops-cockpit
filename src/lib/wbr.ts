/**
 * The weekly business review in one object. The WBR page, the pipeline page headline and the AI narrative
 * all read this, so the numbers on every surface are the same numbers (and the AI sees only these).
 */
import type { Dataset } from "./dataset";
import { backtest, creationPace, forecastRange, reachability, slippedDeals, waterfall, winRateForecast, winRateForecastPrev } from "./history";
import { companyForecast, CURRENT_QUARTER, segmentCoverage, SNAPSHOT, weekOfQuarter, weeksLeftInQuarter } from "./metrics";
import { computeRisks } from "./risks";

export function buildWbr(ds: Dataset) {
  const now = companyForecast(ds, "now");
  const prev = companyForecast(ds, "prev");
  const bt = backtest(ds);
  const forecast = winRateForecast(ds);
  const range = forecastRange(forecast, bt, "winRate");
  const stageRange = forecastRange(now.expected, bt, "stage");
  const forecastPrev = winRateForecastPrev(ds);
  const segs = segmentCoverage(ds);
  const wf = waterfall(ds);
  const slipped = slippedDeals(ds);
  const risks = computeRisks(ds);
  const attainment = now.quota ? forecast / now.quota : 0;
  const status: "on track" | "at risk" | "off track" = attainment >= 0.97 ? "on track" : attainment >= 0.85 ? "at risk" : "off track";
  const stageMethodMeanErr = bt.reduce((a, r) => a + r.error, 0) / bt.length;
  return {
    asOf: SNAPSHOT,
    quarter: CURRENT_QUARTER,
    week: weekOfQuarter(),
    weeksLeft: weeksLeftInQuarter(),
    quota: now.quota,
    won: { now: now.won, prev: prev.won },
    forecast: { method: "win rate", value: forecast, prev: forecastPrev, change: forecast - forecastPrev, low: range.low, high: range.high, attainment, backtestMeanAbsErr: range.meanAbsErr, backtestMaxAbsErr: Math.max(...bt.map((r) => Math.abs(r.winRateError))) },
    stageForecast: { value: now.expected, prev: prev.expected, low: stageRange.low, high: stageRange.high, backtestMeanErr: stageMethodMeanErr, backtestMinErr: Math.min(...bt.map((r) => r.error)) },
    commit: { now: now.commit, prev: prev.commit },
    bestCase: { now: now.bestCase, prev: prev.bestCase },
    openPipeline: { now: now.openPipeline, prev: prev.openPipeline },
    gap: { now: now.gap, prev: prev.gap },
    coverage: { now: now.coverage, prev: prev.coverage },
    status,
    shortfall: Math.max(0, now.quota - forecast),
    reach: reachability(ds, now.quota, now.won, weeksLeftInQuarter()),
    segments: segs.map((s) => ({
      segment: s.segment,
      quota: s.quota,
      won: s.won,
      commit: s.commit,
      bestCase: s.bestCase,
      stageForecast: s.expected,
      openPipeline: s.openPipeline,
      gap: s.gap,
      coverage: s.coverage,
      coveragePrev: s.prev.coverage,
      requiredCoverage: s.requiredCoverage,
      winRateForecast: winRateForecast(ds, s.segment),
      winRateForecastPrev: winRateForecastPrev(ds, s.segment),
      pace: (({ requiredPerWeek, runRate, shortfall }) => ({ requiredPerWeek, runRate, shortfall }))(creationPace(ds, s.gap, s.openPipeline, 3, s.segment)),
    })),
    waterfall: { start: wf.start, end: wf.end, steps: wf.steps.map((s) => ({ step: s.step, amount: s.amount, deals: s.oppIds.length })), reconciles: wf.reconciles },
    slipped: { count: slipped.length, leftQuarter: slipped.filter((s) => s.leftQuarter).length, leftQuarterAmount: slipped.filter((s) => s.leftQuarter).reduce((a, s) => a + s.opp.amount, 0) },
    backtest: bt.map((r) => ({ quarter: r.quarter, stageForecast: r.forecastAtWeek7, winRateForecast: r.winRateForecastAtWeek7, actual: r.actual, stageError: r.error, winRateError: r.winRateError })),
    risks: risks.map((r) => ({ id: r.id, title: r.title, rule: r.rule, horizon: r.horizon, impact: r.impact, impactLabel: r.impactLabel, finding: r.finding, evidence: r.evidence, why: r.why, recommendation: r.recommendation, action: r.action, owner: r.owner, timing: r.timing, evidenceHref: r.evidenceHref, evidenceLabel: r.evidenceLabel, cta: r.cta })),
  };
}

export type Wbr = ReturnType<typeof buildWbr>;
