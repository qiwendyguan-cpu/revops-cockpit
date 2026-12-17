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
    definition: "The win-rate forecast (won + open Q4 SQOs × segment win rate), widened by that method's best and worst week-7 errors in Q1–Q3 (reconstructed backtest). The headline uses this method; the stage-probability forecast is shown for comparison.",
    source: "history.ts winRateForecast(), forecastRange(…, \"winRate\")",
  },
  projectedAttainment: {
    label: "Projected attainment",
    definition: "Win-rate forecast ÷ quota, the same method as the headline: closed won + open Q4 SQOs × the segment's historical win rate. Below 80% flags 'Likely miss'. Pills: ≥ 97% on track, ≥ 85% watch, below that at risk.",
    source: "metrics.ts repScorecard(), history.ts winRateForecast()",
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
  priorWeek: {
    label: "Last week",
    definition: "The same measure computed on every deal's values as of Nov 6, 2026 (one week before the snapshot). Deals created this week count as zero.",
    source: "Opportunities prev_* columns · metrics.ts viewPrev()",
  },
  neededPerWeek: {
    label: "Pipeline needed / week",
    definition: "Pipeline short of 3x coverage ÷ weeks left until week 9. After week 9, newly created pipeline rarely closes in-quarter.",
    source: "history.ts creationPace()",
  },
  createdPerWeek: {
    label: "Created / week",
    definition: "New-logo SQO pipeline closing this quarter that became an SQO in the last 4 weeks, ÷ 4.",
    source: "history.ts creationPace()",
  },
  leads: {
    label: "Leads",
    definition: "Leads created in the window (Nov 2025 – Nov 2026), by original source.",
    source: "Leads sheet · metrics.ts funnelBySource()",
  },
  shareOfOpps: {
    label: "Share of opps",
    definition: "This source's new-logo opportunities ÷ all new-logo opportunities in the window.",
    source: "metrics.ts funnelBySource()",
  },
  zScore: {
    label: "Outlier (z)",
    definition: "How many standard deviations a rep's rate sits from the AE average. |z| ≥ 1.5 is flagged. Rates on fewer than 15 deals are marked small-sample.",
    source: "pipeline page · repOutliers()",
  },
  amount: {
    label: "Amount",
    definition: "Deal value in ARR (annual contract value). Until discovery it carries the segment default; after that, the rep's estimate; at close, the signed amount.",
    source: "Opportunities.amount",
  },
  stage: {
    label: "Stage",
    definition: "Sales stage: 0 SQL, 1 Qualified, 2 Demo, 3 Validation/POC, 4 Proposal/Negotiation, then Closed Won or Closed Lost. Stages 1–4 are SQOs (open pipeline).",
    source: "Opportunities.stage",
  },
  closeDate: {
    label: "Close date",
    definition: "The rep's expected (or actual) signing date. A later date than last week means the deal slipped.",
    source: "Opportunities.close_date",
  },
  forecastCategory: {
    label: "Forecast category",
    definition: "The rep's call: Commit (will close this quarter), Best Case (could close), Pipeline (early), Omitted (not in forecast), Closed.",
    source: "Opportunities.forecast_category",
  },
  dealFlags: {
    label: "Flags",
    definition: "Rule-based warnings on a deal: stale in stage (older than 75% of deals at that stage), pushed 2+ times, slipped this week, default amount after discovery, missing or placeholder MEDDPICC fields. The first flag's reason shows under the flags; the deal page lists all of them.",
    source: "risks.ts dealFlags()",
  },
  categoryMigration: {
    label: "Forecast-category migration",
    definition: "Q4 new-logo deals by their forecast category last week (rows) and today (columns), valued at last week's amount. Healthy weeks move down-and-right into Won; Commit → Lost or Left Q4 is the warning sign.",
    source: "history.ts categoryMigration()",
  },
  managerCall: {
    label: "Manager call",
    definition: "The number each segment manager commits to Finance for the quarter, entered on this page. Compared with the model forecast to show where judgment and data disagree.",
    source: "Entered by the manager (saved in this browser)",
  },
  draw: {
    label: "Draw",
    definition: "Commission advanced to a new AE before they can earn it. Recoverable draws are paid back from later commission; non-recoverable draws are kept.",
    source: "comp.ts drawSchedule(), recoverableDraw()",
  },
  assumption: {
    label: "Planning assumption",
    definition: "A judgment input to the plan (not measured from data). All live in src/lib/assumptions.ts with their source.",
    source: "assumptions.ts",
  },
  bookings: {
    label: "Bookings",
    definition: "Closed-won new-logo ARR credited to the AE in the period.",
    source: "Opportunities (Closed Won, New Logo)",
  },
  commission: {
    label: "Commission",
    definition: "Variable pay earned: bookings up to quota × base rate, plus bookings above quota × accelerated rate, plus kickers.",
    source: "comp.ts payoutAt()",
  },
  pastDue: {
    label: "Past-due close date",
    definition: "An open deal whose close date is before the as-of date. The forecast treats it as closing in a period that has already ended.",
    source: "dataQuality.ts hygiene()",
  },
  junkAmount: {
    label: "Junk amount",
    definition: "An open SQO at stage 2 or later that still carries the segment default amount, or an amount under $1,000.",
    source: "dataQuality.ts hygiene()",
  },
  placeholderShare: {
    label: "Placeholder share",
    definition: "Required MEDDPICC fields filled with a placeholder (n/a, tbd, '-', '?', ≤ 2 characters…) ÷ required fields filled. High share = fields filled to pass validation, not to qualify.",
    source: "dataQuality.ts isJunk()",
  },
  blankRequired: {
    label: "Blank",
    definition: "Required MEDDPICC fields left empty for the deal's stage.",
    source: "dataQuality.ts REQUIRED_BY_STAGE",
  },
  dqDeals: {
    label: "Deals",
    definition: "Deals at stage 1 or later (open or closed) where MEDDPICC fields are required.",
    source: "dataQuality.ts dataQualitySummary()",
  },
  usable: {
    label: "Usable",
    definition: "Required fields that are filled with a real answer (not blank, not a placeholder) ÷ required fields.",
    source: "dataQuality.ts dealQuality()",
  },
  icpTier: {
    label: "ICP tier",
    definition: "A ≥ 70 points, B ≥ 45, C below. Points come from the weighted ICP formula above.",
    source: "territory.ts scoreAccount()",
  },
  prospects: {
    label: "Prospects",
    definition: "Accounts in the AE's book with no closed-won deal yet.",
    source: "territory.ts bookBalance()",
  },
  icpPoints: {
    label: "ICP points",
    definition: "Sum of ICP scores across the AE's prospects: a measure of book quality, not just size.",
    source: "territory.ts bookBalance()",
  },
  vsAvg: {
    label: "vs avg",
    definition: "This AE's ICP points ÷ the segment average, minus 1. ±10% is balanced.",
    source: "territory.ts bookBalance()",
  },
  closedSqos: {
    label: "Closed SQOs",
    definition: "Opportunities that reached SQO and then closed won or lost. The denominator of win rate.",
    source: "metrics.ts conversion()",
  },
  repForecast: {
    label: "Win-rate forecast",
    definition: "Closed won this quarter + each open Q4 SQO × the segment's historical SQO win rate. The range applies the method's best and worst Q1–Q3 backtest errors.",
    source: "metrics.ts repScorecard()",
  },
  closingsNeeded: {
    label: "Needed / week after",
    definition: "Bookings still needed to hit quota after that week (quota − closed won to date) ÷ weeks left in the quarter. This is closed-won dollars, not pipeline.",
    source: "history.ts reachability()",
  },
  bestPaceEver: {
    label: "Best pace ever, same stretch",
    definition: "The highest weekly bookings any of Q1–Q3 sustained over its final N weeks, where N is the weeks left at that point in Q4.",
    source: "history.ts reachability()",
  },
  callMinusModel: {
    label: "Call − model",
    definition: "Manager call minus the win-rate forecast. More than 10% apart in either direction is highlighted for discussion on the forecast call.",
    source: "ManagerCalls.tsx",
  },
  daysPushed: {
    label: "Days pushed",
    definition: "Days the close date moved later this week (Nov 6 → Nov 13).",
    source: "history.ts slippedDeals()",
  },
  timesPushed: {
    label: "Times pushed",
    definition: "How many times this deal's close date has moved later since it became an SQO.",
    source: "Opportunities.close_date_pushes",
  },
  stageAtRisk: {
    label: "Open stage 3–4 at risk",
    definition: "Open pipeline at Validation/POC or Proposal whose required MEDDPICC fields include a placeholder or a blank. This is the forecast dollars resting on unverifiable qualification.",
    source: "dataQuality.ts dataQualitySummary()",
  },
  stageConversion: {
    label: "Stage conversion",
    definition: "Of closed new-logo SQOs that reached a stage, the share that reached the next one. Won deals passed every stage; lost deals stop at the stage recorded when they were lost.",
    source: "metrics.ts stageFunnel()",
  },
} satisfies Record<string, MetricDef>;

export type MetricKey = keyof typeof METRICS;
