/**
 * The company dictionary: one definition per metric, used by every tile, table header and the Glossary page.
 * Ops owns this file. If a formula in metrics.ts changes, its definition here changes in the same commit.
 */
export interface MetricDef {
  label: string;
  definition: string;
  /** Where the number comes from in code, so a reviewer can trace it. */
  source: string;
}

export const METRICS = {
  quota: {
    label: "Quota",
    definition: "Sum of AE new-logo quotas for the quarter, after ramp. Quota = 4x OTE per year; new hires carry 0% → 50% → 100% as they ramp.",
    source: "Quotas sheet · metrics.ts companyForecast()",
  },
  won: {
    label: "Closed won",
    definition: "New-logo deals marked Closed Won with a close date in the quarter. Signed order-form amount.",
    source: "metrics.ts rollup()",
  },
  gap: {
    label: "Gap to quota",
    definition: "Quota − closed won (never below zero). The amount still to close this quarter.",
    source: "metrics.ts rollup()",
  },
  openPipeline: {
    label: "Open pipeline",
    definition: "Open SQOs (stages 1–4) closing in the quarter. Stage 0 SQLs are tracked but not counted as pipeline.",
    source: "metrics.ts isOpenPipeline()",
  },
  coverage: {
    label: "Coverage",
    definition: "Open pipeline ÷ gap to quota (the remaining gap, not total quota). Target 3x: at a ~31% SQO win rate, $3 of pipeline closes about $1.",
    source: "metrics.ts rollup()",
  },
  requiredCoverage: {
    label: "Required coverage",
    definition: "1 ÷ historical SQO win rate for the segment. The coverage that, at past win rates, closes the gap.",
    source: "metrics.ts segmentCoverage()",
  },
  commit: {
    label: "Commit",
    definition: "Closed won + open deals the rep has put in the Commit category (expects to close this quarter).",
    source: "metrics.ts rollup()",
  },
  bestCase: {
    label: "Best case",
    definition: "Commit + open deals in Best Case (could close this quarter with help).",
    source: "metrics.ts rollup()",
  },
  expected: {
    label: "Expected value",
    definition: "Closed won + Σ (open amount × stage probability). Stage probabilities: SQL 5%, Qualified 10%, Demo 25%, Validation/POC 50%, Proposal 75%.",
    source: "metrics.ts STAGE_PROB, rollup()",
  },
  forecastRange: {
    label: "Forecast range",
    definition: "Expected value adjusted by the best and worst week-7 forecast errors in Q1–Q3 (reconstructed backtest).",
    source: "history.ts backtest()",
  },
  projectedAttainment: {
    label: "Projected attainment",
    definition: "Expected value ÷ quota. Below 80% flags 'Likely miss'.",
    source: "metrics.ts repScorecard()",
  },
  sqlToSqo: {
    label: "SQL → SQO rate",
    definition: "SQOs ÷ SQLs whose outcome is known (qualified, or closed out). Open stage-0 SQLs are excluded.",
    source: "metrics.ts conversion()",
  },
  winRate: {
    label: "SQO win rate",
    definition: "Closed Won ÷ all closed SQOs (won + lost). Disqualified SQLs are excluded.",
    source: "metrics.ts conversion()",
  },
  leadToSql: {
    label: "Lead → SQL rate",
    definition: "Leads that converted to an SQL (have an opportunity) ÷ all leads from that source.",
    source: "metrics.ts funnelBySource()",
  },
  cycle: {
    label: "Sales cycle",
    definition: "Average days from opportunity creation to Closed Won.",
    source: "metrics.ts funnelBySource()",
  },
  acv: {
    label: "ACV",
    definition: "Average contract value of Closed Won new-logo deals (annual recurring value).",
    source: "metrics.ts funnelBySource()",
  },
  rampTarget: {
    label: "Ramp SQO target",
    definition: "SQOs a new AE should hold by now: (3 × full quarterly quota ÷ segment ACV) × share of ramp elapsed (60 days SMB/MM, 90 days ENT). Below 70% flags 'Behind ramp'.",
    source: "metrics.ts repScorecard()",
  },
  waterfall: {
    label: "Pipeline waterfall",
    definition: "How Q4 open pipeline moved in the last 7 days: start (last week) + new SQOs + pulled in ± amount changes − won − lost − pushed out = end (today).",
    source: "history.ts waterfall()",
  },
  slipped: {
    label: "Slipped deal",
    definition: "An open SQO whose close date moved out of the current quarter in the last 7 days.",
    source: "history.ts slippedDeals()",
  },
  stageAge: {
    label: "Stage age",
    definition: "Days since the deal entered its current stage. Flagged when above the 75th percentile for that stage.",
    source: "risks.ts dealFlags()",
  },
  junkValue: {
    label: "Junk value",
    definition: "A required field filled only to pass validation: 'N/A', 'tbd', '-', single characters, keyboard mashes.",
    source: "dataQuality.ts isJunk()",
  },
  completeness: {
    label: "MEDDPICC completeness",
    definition: "Required fields for the deal's stage holding a real value ÷ required fields. Stage 1: Metrics, Pain. Stage 2: + Champion, Economic Buyer. Stage 3: + Decision Criteria, Decision Process. Stage 4: all eight.",
    source: "dataQuality.ts",
  },
  dqScore: {
    label: "Data quality score",
    definition: "Share of required MEDDPICC fields, across all open and closed SQOs, that hold a real value (not blank, not junk).",
    source: "dataQuality.ts dataQualitySummary()",
  },
  icpScore: {
    label: "ICP score",
    definition: "0–100 fit score: base 20 + industry fit + CRM fit + size fit + recent funding (+10) − recent layoffs (−15). A ≥ 70, B ≥ 45, C < 45.",
    source: "territory.ts scoreAccount()",
  },
  bookBalance: {
    label: "Book balance (CV)",
    definition: "Coefficient of variation of total ICP points per AE within a segment. Lower is fairer; above 20% suggests rebalancing.",
    source: "territory.ts bookBalance()",
  },
  nrr: {
    label: "Net dollar retention",
    definition: "(Starting ARR − churn − downgrades + expansion) ÷ starting ARR, over 12 months.",
    source: "planner.ts",
  },
  grr: {
    label: "Gross revenue retention",
    definition: "(Starting ARR − churn − downgrades) ÷ starting ARR. Ignores expansion, so it can't exceed 100%.",
    source: "planner.ts",
  },
  attainmentFactor: {
    label: "Plan attainment factor",
    definition: "Share of allocated quota the team is expected to close. Quota to allocate = new-logo ARR needed ÷ this factor, so the plan doesn't assume every rep hits 100%.",
    source: "planner.ts",
  },
  overallocation: {
    label: "Quota over-allocation",
    definition: "Total quota allocated ÷ new-logo ARR the company needs. Typically 1.2–1.4x.",
    source: "planner.ts",
  },
  quotaMultiple: {
    label: "Quota ÷ OTE",
    definition: "Annual quota as a multiple of on-target earnings. 4–6x is typical: closer to 4 early-stage, 6 once product-market fit is proven.",
    source: "comp.ts",
  },
  costOfSales: {
    label: "Variable cost of sales",
    definition: "Total commissions paid ÷ new ARR booked. Shows what each dollar of bookings costs in variable comp.",
    source: "comp.ts",
  },
} satisfies Record<string, MetricDef>;

export type MetricKey = keyof typeof METRICS;
