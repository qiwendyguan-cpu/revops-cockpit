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
    definition: "Open pipeline ÷ gap to quota (the remaining gap, not total quota). Needed = 1 ÷ the segment's past SQO win rate, and never under 3x.",
    source: "metrics.ts rollup()",
  },
  requiredCoverage: {
    label: "Required coverage",
    definition: "1 ÷ historical SQO win rate for the segment. The coverage that, at past win rates, closes the gap. Never set under 3x.",
    source: "metrics.ts segmentCoverage()",
  },
  inYearAccelerator: {
    label: "In-year accelerator",
    definition: "Under a rolling quota, the multiple of the base rate paid on bookings above the cumulative quota for the year so far.",
    source: "comp.ts rollingVsQuarterly()",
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
    definition: "Closed won + Σ (open amount × stage probability). Stage probabilities: SQL 5%, Qualified 10%, Demo 25%, POC 50%, Proposal 75%.",
    source: "metrics.ts STAGE_PROB, rollup()",
  },
  forecastRange: {
    label: "Forecast",
    definition: "Closed won + each open Q4 SQO × its segment's past win rate. The range around it applies this method's best and worst misses at week 7 of Q1–Q3.",
    source: "history.ts winRateForecast(), forecastRange(…, \"winRate\")",
  },
  coaching: {
    label: "What to work on",
    definition: "The first thing to coach, from the AE's numbers. \"Fix activity logging\" = activity under 70% of peers with normal pipeline, so the CRM is missing it. \"Review recent losses\" = win rate under three-quarters of the team's.",
    source: "coach.ts",
  },
  projectedAttainment: {
    label: "% of quota (projected attainment)",
    definition: "Forecast ÷ quota, the same method as the headline: closed won + open Q4 SQOs × the segment's historical win rate. 97% and up is on track, 75–96% is watch, below that is at risk.",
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
    definition: "Days from the first lead to Closed Won, as a median of won new-logo deals. Funnel & velocity splits it by step.",
    source: "metrics.ts funnelBySource()",
  },
  acv: {
    label: "ACV",
    definition: "Annual contract value: what a customer pays a year. Averages here cover Closed Won new-logo deals.",
    source: "metrics.ts funnelBySource()",
  },
  exitCriteria: {
    label: "Exit criteria",
    definition: "What a deal must show before it moves to the next stage: every MEDDPICC field required at its stage is filled in with a real answer, not a placeholder.",
    source: "dataQuality.ts dealQuality()",
  },
  capacityToday: {
    label: "Covered today",
    definition: "The quota today's AEs can carry over FY27, after ramp and expected attrition. The rest has to come from new hires.",
    source: "planner.ts",
  },
  rampTarget: {
    label: "Ramp SQO target",
    definition: "SQOs a new AE should hold by now: (3 × full quarterly quota ÷ segment ACV) × share of ramp elapsed (60 days SMB/MM, 90 days ENT). Below 70% flags 'Behind ramp'.",
    source: "metrics.ts repScorecard()",
  },
  waterfall: {
    label: "Pipeline waterfall",
    definition: "How Q4 open pipeline moved in the last 7 days: start (last week) + new SQOs + pulled in ± amount changes − won − lost − slipped out = end (today).",
    source: "history.ts waterfall()",
  },
  slipped: {
    label: "Slipped deal",
    definition: "An open SQO whose close date moved out of the current quarter in the last 7 days.",
    source: "history.ts slippedDeals()",
  },
  stageAge: {
    label: "Stage age",
    definition: "Days since the deal entered its current stage. Flagged as stale when longer than 75% of the deals open at that stage today.",
    source: "risks.ts dealFlags()",
  },
  junkValue: {
    label: "Placeholder",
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
    definition: "How unevenly fit points are spread across the AEs in a segment (the coefficient of variation: standard deviation ÷ average). Lower is fairer; a segment spread above 20% suggests moving accounts.",
    source: "territory.ts bookBalance()",
  },
  nrr: {
    label: "Net dollar retention",
    definition: "(Starting ARR − churn − downgrades + expansion) ÷ starting ARR, over 12 months. Actuals come from the customer ARR records; the planner uses a separate planning assumption.",
    source: "analysis.ts retentionSummary(); planner.ts",
  },
  grr: {
    label: "Gross revenue retention",
    definition: "(Starting ARR − churn − downgrades) ÷ starting ARR. Ignores expansion, so it can't exceed 100%.",
    source: "analysis.ts retentionSummary(); planner.ts",
  },
  attainmentFactor: {
    label: "Expected attainment",
    definition: "Share of allocated quota the team is expected to close. Quota to allocate = new-logo ARR needed ÷ this factor, so the plan doesn't assume every rep hits 100%.",
    source: "planner.ts",
  },
  overallocation: {
    label: "Quota over-allocation",
    definition: "Total quota allocated ÷ new-logo ARR the company needs. Typically 1.2–1.4x.",
    source: "planner.ts",
  },
  quotaMultiple: {
    label: "Quota-to-OTE ratio",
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
  createdPerWeek: {
    label: "Q4 pipeline added / week",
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
  amount: {
    label: "Amount",
    definition: "Deal value in ARR (annual contract value). Until discovery it carries the segment default; after that, the rep's estimate; at close, the signed amount.",
    source: "Opportunities.amount",
  },
  stage: {
    label: "Stage",
    definition: "Sales stage: 0 SQL, 1 Qualified, 2 Demo, 3 POC, 4 Proposal, then Closed Won or Closed Lost. Stages 1–4 are SQOs (open pipeline).",
    source: "Opportunities.stage",
  },
  closeDate: {
    label: "Close date",
    definition: "The rep's expected (or actual) signing date. A later date than last week shows as pushed; moving out of the quarter counts as slipped.",
    source: "Opportunities.close_date",
  },
  forecastCategory: {
    label: "Forecast category",
    definition: "The rep's call: Commit (will close this quarter), Best Case (could close), Pipeline (early), Omitted (not in forecast), Closed.",
    source: "Opportunities.forecast_category",
  },
  dealFlags: {
    label: "Flags",
    definition: "Rule-based warnings on a deal: stale in stage (longer there than 75% of open deals at that stage), pushed 2+ times, slipped out of Q4 or pushed this week, default amount after discovery, missing or placeholder MEDDPICC fields. MEDDPICC 3/6 means 3 of the 6 fields due by that stage are filled in; more fall due as a deal moves on. Weakly qualified = half or fewer are filled in.",
    source: "risks.ts dealFlags()",
  },
  draw: {
    label: "Draw",
    definition: "Commission advanced to a new AE before they can earn it. Recoverable draws are paid back from later commission; non-recoverable draws are kept.",
    source: "comp.ts drawSchedule(), recoverableDraw()",
  },
  assumption: {
    label: "Planning assumption",
    definition: "A judgment input to the plan (not measured from data). Each one is stated with its source.",
    source: "assumptions.ts",
  },
  bookings: {
    label: "Bookings",
    definition: "Closed-won new-logo ARR credited to the AE in the period.",
    source: "Opportunities (Closed Won, New Logo)",
  },
  commission: {
    label: "Commission",
    definition: "Variable pay earned: bookings up to quota × base rate, plus bookings above quota × accelerated rate.",
    source: "comp.ts payoutAt()",
  },
  pastDue: {
    label: "Past-due close date",
    definition: "An open deal whose close date is before the as-of date. The forecast treats it as closing in a period that has already ended.",
    source: "dataQuality.ts hygiene()",
  },
  junkAmount: {
    label: "Placeholder amount",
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
    definition: "This AE's ICP points ÷ the segment average, minus 1. Within 15% either way is balanced.",
    source: "territory.ts bookBalance()",
  },
  closedSqos: {
    label: "Closed SQOs",
    definition: "Opportunities that reached SQO and then closed won or lost. The denominator of win rate.",
    source: "metrics.ts conversion()",
  },
  repForecast: {
    label: "Forecast",
    definition: "Closed won this quarter + each open Q4 SQO × the segment's historical SQO win rate. The range applies the method's best and worst Q1–Q3 backtest errors.",
    source: "metrics.ts repScorecard()",
  },
  timesPushed: {
    label: "Times pushed",
    definition: "How many times this deal's close date has moved later since it became an SQO.",
    source: "Opportunities.close_date_pushes",
  },
  stageAtRisk: {
    label: "Late-stage, placeholder or blank",
    definition: "Open pipeline at POC or Proposal whose required MEDDPICC fields include a placeholder or a blank. This is the forecast dollars resting on unverifiable qualification.",
    source: "dataQuality.ts dataQualitySummary()",
  },
  leadToWon: {
    label: "Lead → won rate",
    definition: "New-logo deals won ÷ all leads in the group. The end-to-end yield of the funnel.",
    source: "analysis.ts fullFunnel()",
  },
  velocityDays: {
    label: "Days per step (median)",
    definition: "Median days between funnel steps: lead created → SQL created → SQO date → closed won. New logo only.",
    source: "analysis.ts velocity()",
  },
  stageMedian: {
    label: "Days in stage (median)",
    definition: "Median days open deals have sat in their current stage, as of the snapshot. Stale = longer than 75% of deals at that stage.",
    source: "analysis.ts stageAge()",
  },
  weeklyCreated: {
    label: "Pipeline created per week",
    definition: "SQO amount created each week (by the date the deal became an SQO), by source and by segment. A leading indicator of bookings one to two quarters out.",
    source: "analysis.ts pipelineCreatedByWeek()",
  },
  stageMethod: {
    label: "CRM stage-probability forecast",
    definition: "What the CRM shows out of the box: closed won + each open deal × a fixed probability for its stage (10% Qualified, 25% Demo, 50% POC, 75% Proposal). Shown to compare with our forecast.",
    source: "history.ts backtest()",
  },
  forecastAccuracy: {
    label: "Forecast accuracy",
    definition: "Forecast rebuilt at week 7 of a past quarter ÷ what actually closed, minus 1. Negative = the forecast was low.",
    source: "history.ts backtest()",
  },
  avgDeal: {
    label: "Average deal size",
    definition: "Average amount of FY2026 closed-won new-logo deals.",
    source: "analysis.ts dealSizeAndCycle()",
  },
  attainmentFy: {
    label: "FY2026 attainment",
    definition: "FY2026 new-logo bookings ÷ quota to date (Q1–Q3 in full, Q4 pro-rated), using each AE's ramped quota. 99.5% and above counts as at quota. The comp plan modeler shows a full-year version instead: bookings scaled to 12 months ÷ a full, unramped quota.",
    source: "analysis.ts attainmentDistribution()",
  },
  productivity: {
    label: "Productivity per ramped AE",
    definition: "FY2026 new-logo bookings annualized, per AE hired before the data window. Also shown per $1 of OTE.",
    source: "analysis.ts rampAndProductivity()",
  },
  magicNumber: {
    label: "Magic number",
    definition: "Net new ARR in a quarter ÷ sales & marketing spend in the prior quarter. Above 0.75 is efficient; above 1 means invest more.",
    source: "analysis.ts efficiencyByQuarter()",
  },
  cacPayback: {
    label: "CAC payback",
    definition: "Months of gross profit to recover acquisition cost: prior-quarter S&M ÷ (new-logo + expansion ARR × gross margin ÷ 12). Under 18 months is healthy.",
    source: "analysis.ts efficiencyByQuarter()",
  },
  arr: {
    label: "Total ARR",
    definition: "Annual recurring revenue from every current customer, as of the snapshot date.",
    source: "Customer ARR records, analysis.ts arrBridge()",
  },
  netNewArr: {
    label: "Net new ARR",
    definition: "New-logo ARR + expansion ARR − contraction − churn in the period.",
    source: "analysis.ts efficiencyByQuarter()",
  },
  logoRetention: {
    label: "Customers kept (logo retention)",
    definition: "Customers at the start of the 12 months who are still customers ÷ customers at the start.",
    source: "analysis.ts retentionSummary()",
  },
  expansionPipeline: {
    label: "Expansion pipeline",
    definition: "Open expansion SQOs (upsell and cross-sell to existing customers), owned by account managers.",
    source: "analysis.ts expansionPipeline()",
  },
  churnRisk: {
    label: "Renewals at risk",
    definition: "ARR of active customers who renew in the next 180 days and have a health score under 50.",
    source: "analysis.ts churnRisk()",
  },
  healthScore: {
    label: "Health score",
    definition: "0–100, taken as supplied on the customer record; the app does not calculate it. Under 50 = at risk.",
    source: "Customer ARR records",
  },
} satisfies Record<string, MetricDef>;

export type MetricKey = keyof typeof METRICS;

/** The same source in plain words, for the Glossary and the tooltips. */
const SOURCES: [RegExp, string][] = [
  [/funnelBySource|fullFunnel|Leads/, "CRM leads and opportunities"],
  [/slippedDeals|waterfall|prev_/, "CRM opportunities, this week and last week"],
  [/retentionSummary|churnRisk|Customer ARR/, "Customer ARR records"],
  [/efficiencyByQuarter/, "Customer ARR records and sales and marketing spend"],
  [/dataQuality/, "Fields on CRM deals"],
  [/territory/, "CRM accounts"],
  [/planner|assumptions/, "Capacity plan drivers and assumptions"],
  [/comp\.ts/, "Comp plan design"],
  [/repScorecard|segmentCoverage|attainment|rampAnd|companyForecast|Quotas|coach|history|rollup/i, "CRM opportunities and quotas"],
];
export const sourceOf = (m: MetricDef) => SOURCES.find(([re]) => re.test(m.source))?.[1] ?? "CRM opportunities";
