# RevOps Cockpit: Grading Rubric (for a hill-climbing loop)

Purpose: score the app, fix the lowest-scoring criterion (by weighted gap), and re-score. Every level is meant to be checkable by **looking at the running app (route + screenshot) or the code (file path)**. The exemplars and patterns are sourced in `tools.md`.

**Modules:** M1 Weekly Business Review (WBR, landing page) · M2 Pipeline & Forecast · M3 Capacity & Quota · M4 Data Quality + Glossary + AI · M5 Comp Plan Modeler · M6 Accounts & Territory

**Scale:** each criterion is scored 0–4 (integers only). Weighted score = (score / 4) × weight. Maximum is 100.

**Common terms used in the levels:**
- *Tile*: a KPI number card.
- *Definition*: a plain-language formula plus inclusion rules (e.g. "Coverage = open pipeline in quarter ÷ (quota − closed won)").
- *Drill*: a click that opens the filtered deal or account rows behind a number.
- *Δ*: change versus a prior snapshot (week over week unless stated).

---

## Weights summary

| # | Group | Criterion | Weight | Modules |
|---|---|---|---|---|
| 1 | Insight & decision | Answer-first WBR | 10 | M1 |
| 2 | Insight & decision | Risk → recommendation → evidence chain | 9 | M1, M2, M4 |
| 3 | Pipeline & forecast rigor | Forecast triangulation & calibration | 10 | M1, M2 |
| 4 | Pipeline & forecast rigor | Change over time (pipeline movement) | 9 | M1, M2 |
| 5 | Pipeline & forecast rigor | Coverage, funnel & conversion diagnostics | 8 | M2 |
| 6 | Pipeline & forecast rigor | Drill-to-deal inspection | 8 | M1, M2, M6 |
| 7 | Planning & modeling | Capacity & quota realism | 9 | M3 |
| 8 | Planning & modeling | Scenarios with drivers & triggers | 7 | M3 (M5, M2) |
| 9 | Planning & modeling | Comp plan modeling & payout transparency | 6 | M5 |
| 10 | Planning & modeling | Account scoring & book balance | 5 | M6 |
| 11 | Data trust & definitions | Definitions, lineage & data quality | 8 | M4 (all) |
| 12 | AI usefulness | AI that explains, cites and is governed | 6 | M4, M1 |
| 13 | UX & presentation | Two-minute legibility & craft | 5 | All |
| | | **Total** | **100** | |

---

## Group A: Insight & decision (19)

### 1. Answer-first WBR (weight 10) · M1
**Why it matters:** A hiring manager has about 2 minutes. The best tools open on the number, the target and the gap. HubSpot's forecast shows Goal, Closed Won, Gap and coverage of the gap (https://knowledge.hubspot.com/forecast/use-the-forecast-tool). Clari shows Plan, AI Projection and Commit together (https://www.salesloft.com/platform/sales-forecasting-software).

| Score | Observable descriptor |
|---|---|
| 0 | The landing route (`/`) shows no forecast number, or it is a module menu or splash page. |
| 1 | Forecast or closed-won appears, but without the quarter target or gap. Or the key number is below the first viewport at 1440×900. |
| 2 | Above the fold at 1440×900: a forecast figure, the target and the gap ($ and %). Risks are listed but have no linked evidence or recommendation. No as-of date. |
| 3 | Score 2, plus: a one-sentence headline verdict (e.g. "Tracking 92% of Q3 target; ENT commit short by $0.4M"); exactly 3 ranked risks, each with a recommendation; an "as of <date/week>" stamp; and Δ versus last week on the headline number. |
| 4 | Score 3, plus: each risk links to a pre-filtered evidence view (route with query params); the headline reconciles to the M2 forecast to the dollar (same function or shared selector in the code); and the page is fully understandable with no clicks. A reviewer can state the verdict, the biggest risk and the ask after reading the page for 30 seconds. |

### 2. Risk → recommendation → evidence chain (weight 9) · M1, M2, M4
**Why it matters:** Gong's warnings come with mitigation suggestions (https://help.gong.io/docs/review-your-pipeline-on-a-deal-board). Clari places risk next to a create-task action (https://www.salesloft.com/platform/pipeline-inspection-software). Average tools flag risk without saying what to do.

| Score | Observable descriptor |
|---|---|
| 0 | No risks or flags anywhere. |
| 1 | Risks are generic text ("pipeline is low") with no quantification and no owner. |
| 2 | Risks are quantified ($ at stake and segment, rep or source) but have no recommendation, or the recommendation is generic ("improve pipeline"). |
| 3 | Each risk has: $ impact, a named scope (segment/rep/source), a specific recommendation with an owner role and timing ("ENT AE pod: source $1.2M stage-2 by wk 6"), and a link to evidence. |
| 4 | Score 3, plus: risks are computed by deterministic rules visible in the code (e.g. `lib/risks.ts`) with thresholds shown in the UI; each risk shows its trigger rule ("fires when coverage < 2.5x at week 6"); and deal-level flags (e.g. single-threaded, slipped close date ≥2x, stage age > p75) appear inline on the deal tables with the reason on hover. |

---

## Group B: Pipeline & forecast rigor (35)

### 3. Forecast triangulation & calibration (weight 10) · M1, M2
**Why it matters:** Best-in-class tools show several forecast methods side by side and track accuracy. Clari shows AI projection against commit and reports accuracy by week (https://www.salesloft.com/platform/sales-forecasting-software). BoostUp keeps submission history (https://g2.com/products/boostup-ai/reviews). HubSpot shows the AI projection as a range (https://knowledge.hubspot.com/forecast/improve-forecasting-with-ai-projections).

| Score | Observable descriptor |
|---|---|
| 0 | No forecast, or a single "pipeline total" labeled as the forecast. |
| 1 | One method only (e.g. weighted pipeline), with no category breakdown. |
| 2 | Commit, best case and expected value (probability-weighted) are all shown for the quarter, but there are no cuts and the methods are not stated. |
| 3 | Score 2, plus: the method behind each number is stated (stage-probability vs. historical-conversion source); the forecasts are split by segment and rep (a roll-up table); and a range or band (low–high) is shown rather than a single point. |
| 4 | Score 3, plus: a backtest or calibration view, e.g. a chart of week-N forecast versus actual for ≥2 prior quarters, or "at week 6, EV has historically been within ±X%". A manager-call or override column sits beside the model, with the difference highlighted. The 6–8 week miss detection names the week the plan became unreachable at the current run-rate. |

### 4. Change over time / pipeline movement (weight 9) · M1, M2
**Why it matters:** Salesforce's waterfall and flow charts (https://trailhead.salesforce.com/content/learn/modules/sell-smarter-with-pipeline-inspection/understand-pipeline-health-with-metrics-and-charts), Gong's before-and-after values with timestamps (https://help.gong.io/docs/review-your-pipeline-on-a-deal-board) and HubSpot's dots and carets for changes (https://knowledge.hubspot.com/forecast/use-the-forecast-tool) all make "what changed" visible by default.

| Score | Observable descriptor |
|---|---|
| 0 | Single point-in-time snapshot. The dataset has no history or snapshot table. |
| 1 | A time-series line exists (e.g. pipeline by week), but there is no Δ decomposition and no Δ on the tiles. |
| 2 | Headline KPI tiles show WoW Δ (value and arrow), **or** a pipeline waterfall exists, but not both. |
| 3 | A pipeline waterfall for the quarter (start, created, pulled in, pushed out, increased, decreased, won, lost, end) that reconciles exactly; WoW Δ on all M1 tiles; and a "slipped deals" list (close date pushed out of the quarter) with the from and to dates. |
| 4 | Score 3, plus: a forecast-category flow view (e.g. Commit→Lost, Best Case→Commit) or category migration matrix; deal rows show the previous value, the current value and the change date for amount, stage and close date; and every waterfall bar drills to its deals. |

### 5. Coverage, funnel & conversion diagnostics (weight 8) · M2
**Why it matters:** Coverage should be measured against the *remaining gap*, not the total quota (HubSpot's coverage of gap, https://knowledge.hubspot.com/forecast/use-the-forecast-tool). Week-over-week coverage still needed is a core Clari view (https://www.salesloft.com/platform/pipeline-inspection-software).

| Score | Observable descriptor |
|---|---|
| 0 | No coverage or funnel metrics. |
| 1 | One overall coverage ratio, or a funnel without conversion rates. |
| 2 | Coverage by segment and by rep against a 3x line, and a stage funnel with stage-to-stage conversion. The coverage denominator is not stated, or it is total quota. |
| 3 | Score 2, plus: coverage is computed against the remaining gap and labeled as such; the funnel can be split by source (inbound/outbound/partner/expansion) with win rate, ACV and cycle time per source; and rep conversion outliers are flagged statistically (e.g. >1.5 SD from the team, or outside the IQR) with the n shown. |
| 4 | Score 3, plus: required versus actual pipeline creation by week ("need $X/wk to reach 3x by week 8; creating $Y"); the coverage target is adjusted by segment from historical win rate (e.g. ENT 4x, SMB 2.5x) with the derivation shown; and small-sample cells are greyed or annotated. |

### 6. Drill-to-deal inspection (weight 8) · M1, M2, M6
**Why it matters:** The Salesforce metrics bar filters the deal list on click (Trailhead URL above). HubSpot moves from a rep row to that rep's deals (https://knowledge.hubspot.com/forecast/use-the-forecast-tool). Gong links forecast changes to the deals behind them (https://www.gong.io/resources/webinars/product-tour-of-gong-forecast).

| Score | Observable descriptor |
|---|---|
| 0 | Numbers cannot be clicked. No deal table exists. |
| 1 | A separate unfiltered deal table exists, but numbers do not link to it. |
| 2 | Some numbers (≥3) drill to a filtered deal list, but the filter state is not in the URL, or there is no deal detail. |
| 3 | Every M1 and M2 KPI and chart segment drills to a filtered deal list. Filters are encoded in the URL (shareable). The deal detail view shows stage, amount, close date, owner, source, MEDDPICC completeness and stage age. |
| 4 | Score 3, plus: the deal detail shows a change history and risk reasons; the totals in a drilled list equal the clicked number (verified in a test such as `__tests__/drill-reconcile.test.ts`, or manually); and breadcrumbs or a back link return to the original view with state preserved. |

---

## Group C: Planning & modeling (27)

### 7. Capacity & quota realism (weight 9) · M3
**Why it matters:** Fullcast models ramp, relief and attrition, and warns that counting a Q3 hire at full quota overstates capacity (https://www.fullcast.com/content/capacity-planning-guide/). Pigment and Grafana reconcile bottom-up plans against top-down plans (https://www.pigment.com/customer-stories/grafana-labs).

| Score | Observable descriptor |
|---|---|
| 0 | No capacity model. |
| 1 | Headcount × quota = capacity, with no ramp. |
| 2 | Ramp curve applied (e.g. 0/25/50/75/100% by quarter) and hires by quarter, but no attrition, no top-down comparison, and no NDR or expansion split. |
| 3 | Top-down target ($10M→$20M, new plus expansion via NDR) is reconciled against bottom-up ramped capacity with the gap shown; quota over-allocation ratio (sum of rep quotas ÷ company target, e.g. 1.15x) is shown; the model includes attrition and backfill lag; and hires are shown by segment and quarter. |
| 4 | Score 3, plus: SE and CSM capacity ratios (e.g. AE:SE, ARR per CSM) produce their own hire counts; the productivity assumption is traced to the dataset (historical attainment of ramped reps); every input is editable in the UI or documented in one config file (e.g. `lib/assumptions.ts`) and labeled; and the output states the hire-by date required for each quarter's capacity. |

### 8. Scenarios with drivers & triggers (weight 7) · M3 (also M5, M2)
**Why it matters:** Runway compares scenarios side by side (https://runway.com/blog/a-new-way-to-plan-scenarios). Aviso has best and worst cases plus custom scenarios (https://www.aviso.com/blog/aviso-scenario-forecasting). Pigment tests scenarios before they go live (https://www.pigment.com/use-case/quota-planning).

| Score | Observable descriptor |
|---|---|
| 0 | No scenarios. |
| 1 | Scenarios are named but hard-coded outputs, with no visible drivers. |
| 2 | Conservative, base and stretch scenarios with 2–4 visible drivers (e.g. win rate, ramp, attrition, NDR). Results are shown one scenario at a time. |
| 3 | Side-by-side comparison of all three (table or chart) with Δ versus base; drivers are adjustable (sliders or inputs) and outputs recompute live; and the scenario state is in the URL. |
| 4 | Score 3, plus: each scenario has explicit **triggers** ("move to Conservative if Q2 ENT win rate < 18% or 2 AE departures"), and current actuals are evaluated against each trigger as green, amber or red; plus a sensitivity view (e.g. tornado chart: which driver ±10% moves ARR most). |

### 9. Comp plan modeling & payout transparency (weight 6) · M5
**Why it matters:** QuotaPath builds draws, ramps, accelerators and payouts by attainment (https://www.quotapath.com/sales-compensation). Spiff traces every calculation on the statement (https://trailhead.salesforce.com/content/learn/modules/commission-management-with-salesforce-spiff/explore-features-for-sales-teams). CaptivateIQ frames commission as a cost of sales (https://captivateiq.com/finance-accounting).

| Score | Observable descriptor |
|---|---|
| 0 | No comp module. |
| 1 | Static description of a plan, with no calculation. |
| 2 | Inputs for OTE, base/variable split, quota (shown as a multiple of OTE) and base rate produce a payout at one attainment level. |
| 3 | A payout curve from 0–200% attainment with accelerator tiers and kickers; conditional draws (recoverable versus non-recoverable) modeled over months; and rolling versus quarterly quota compared on the same rep scenario, with the payout difference shown. |
| 4 | Score 3, plus: a "show the math" trace for any payout (step-by-step lines like a Spiff statement); company-level cost of sales (total variable ÷ new ARR) under each plan option; and guardrail flags (e.g. quota/OTE outside 4–6x, or the effective rate at 100% differing from the base rate). |

### 10. Account scoring & book balance (weight 5) · M6
**Why it matters:** Common Room uses weighted, explainable scoring with a slider between fit and behavior (https://www.commonroom.io/product/lead-scoring/). Clay tiers accounts on ICP fit (https://www.clay.com/guides/ai-lead-enrichment). Pigment ties quota fairness to territory potential (https://www.pigment.com/blog/basics-of-sales-quota-planning).

| Score | Observable descriptor |
|---|---|
| 0 | No account view. |
| 1 | Account list with a score, but no explanation of the score. |
| 2 | ICP score with visible components and weights (e.g. employees, data-stack signals, funding), and tiers (A/B/C). |
| 3 | Score 2, plus: per-AE book balance shows # accounts, total ICP points or potential $, and tier mix, with deviation from the mean highlighted; and the score breakdown appears on hover or in the row. |
| 4 | Score 3, plus: weights are adjustable and the tiers and book balance recompute; a suggested rebalance (move N accounts from AE X to Y) shows the before and after spread (e.g. coefficient of variation); and the score is backtested against win rate by tier from the opportunity data. |

---

## Group D: Data trust & definitions (8)

### 11. Definitions, lineage & data quality (weight 8) · M4 (applies to all)
**Why it matters:** Looker's semantic layer defines each metric once and uses it everywhere (https://cloud.google.com/looker-modeling). Spiff stamps statements with the last recalculation time (https://trailhead.salesforce.com/es-MX/content/learn/modules/salesforce-spiff-statement-design/navigate-statements). Scratchpad flags missing next steps and expired close dates (https://scratchpad.com/crm-hygiene).

| Score | Observable descriptor |
|---|---|
| 0 | No glossary, and no data-quality view. |
| 1 | Glossary page exists, but KPIs elsewhere do not reference it. |
| 2 | Glossary with formula and inclusion rules for ≥10 metrics, plus a data-quality page listing missing fields. |
| 3 | Every KPI tile and table header across modules has a hover or info definition pulled from one shared source (e.g. `lib/metrics.ts` or `glossary.json`). The data-quality view shows missing required fields **by stage** (e.g. MEDDPICC completeness for Stage 3+), junk values (e.g. amount = 1, close date in the past on open deals), and counts by rep. |
| 4 | Score 3, plus: an "as of" stamp and data-source note on every page; a data-quality score trend over weeks; each DQ issue links to the affected deals; and metric code paths are single-sourced, so the same metric gives the same value on every page (spot-check 3 metrics across 2 pages). |

---

## Group E: AI usefulness (6)

### 12. AI that explains, cites and is governed (weight 6) · M4, M1
**Why it matters:** Glean's agents show their sources and require human approval (https://www.gend.co/blog/glean-agents-sales). Salesforce lets AI summarize why an approval is needed while rules decide (https://www.salesforce.com/sales/cpq/). Hex limits AI to governed definitions (https://learn.hex.tech/docs/explore-data/threads). Gong's AI flags suggested updates with a star (https://help.gong.io/docs/review-your-pipeline-on-a-deal-board).

| Score | Observable descriptor |
|---|---|
| 0 | No AI features. |
| 1 | AI text exists but is generic or lorem-like, or it is unlabeled as AI. |
| 2 | Claude writes the weekly forecast narrative from the actual computed numbers (the numbers in the text match the tiles). The text is labeled as AI-generated. |
| 3 | Score 2, plus: the narrative cites its figures with links or anchors to the source metric or deal list; the AI junk-value flags show a reason per flag and are visually separated from rule-based flags; and the prompt or inputs are inspectable (a "view inputs" panel or a documented prompt file). |
| 4 | Score 3, plus: the narrative is generated only from a structured payload of governed metrics (the code shows the payload; no raw-data dump); there is a guard against hallucinated numbers (a post-check that every $ or % in the output exists in the payload, with a visible pass/fail); AI suggestions are accept/reject, with the human decision recorded; and there is a graceful cached fallback when the API is unavailable. |

---

## Group F: UX & presentation (5)

### 13. Two-minute legibility & craft (weight 5) · All
**Why it matters:** Clari, Fullcast, CaptivateIQ and Common Room are all criticized for steep learning curves and confusing navigation (see `tools.md`). A portfolio piece must avoid that.

| Score | Observable descriptor |
|---|---|
| 0 | Broken routes, console errors on load, or unformatted numbers (e.g. 10234567.891). |
| 1 | Works, but has inconsistent number formats, no persistent navigation, or a landing page above 3s LCP on Vercel. |
| 2 | Consistent $K/$M and % formats, persistent navigation to all 6 modules, and no console errors. Charts have titles but some lack axis labels or units. |
| 3 | Score 2, plus: every chart has a takeaway title (a sentence, not "Pipeline by Stage"); color encodes meaning consistently (e.g. red = below plan everywhere); a "Synthetic data, fictional company" disclosure is visible; and the layout is usable at 1280px and on mobile without overflow. |
| 4 | Score 3, plus: a guided "2-minute tour" or "start here" path through M1→M2→M3; the Lighthouse accessibility score is ≥90; keyboard-navigable drills; and empty and loading states exist for every data view. |

---

## How to score

1. **Per module.** For each module, score only the criteria mapped to it (table above). Record the module score as the weighted percentage of its applicable criteria. This shows which module is dragging the total down.
2. **Overall.** Total = Σ (score_i / 4 × weight_i), out of 100. Where a criterion applies to several modules, score it on the **weakest** applicable module, unless the descriptor names a specific module.
3. **Evidence required for each score** (no evidence means a score of 0 for that level):
   - Route plus a screenshot (1440×900) for any UI claim, with query params if a drill is involved.
   - File path plus line range for any code claim (shared definitions, deterministic rules, AI guardrails, tests).
   - For reconciliation claims (drill totals equal the tile; the WBR headline equals the M2 forecast), record both numbers.
   - A level is awarded only if **all** of its descriptors hold. Partial means the lower level.
4. **Choosing what to fix next.** Fix the criterion with the largest `weight × (4 − score)`. Tie-breaks, in order: (a) a criterion that is visible on M1, since that is what the hiring manager sees first; (b) a lower current score; (c) higher weight; (d) the cheaper fix (fewer files touched).
5. **Regression.** It is a regression if any criterion drops ≥1 level, the total drops, a previously passing reconciliation or test fails, a new console error appears, or the M1 above-the-fold content loses an element counted at its current level. Revert or fix before moving on. One iteration may not trade a 1-level gain on one criterion for a 1-level loss on another unless the net weighted score rises by ≥2 points.
6. **Stability.** Score the same build twice. If the two scores differ, tighten the evidence notes rather than averaging.

---

## Realistic ceiling for a static, synthetic-data portfolio app

| Criterion | Ceiling issue | What full or partial credit looks like |
|---|---|---|
| 3 Forecast calibration | No real past quarters | Generate ≥4 synthetic historical quarters with weekly snapshots and backtest on them. Disclose that they are synthetic. This **counts as full credit (4)** if the method is real and labeled. |
| 4 Change over time | No live CRM history | Store weekly snapshots in the generator (`week_snapshot` table). Full credit is possible. |
| 6 Drill-to-deal: inline edit or CRM writeback | No CRM | Not required by the rubric. If added as a demo, it must be clearly labeled "local only". |
| 12 AI: accept/reject with recorded decision | No user accounts or persistence | localStorage or a session log counts. Live Claude calls on Vercel need a key. A cached narrative plus an on-demand "regenerate" button is acceptable. With the hallucination guard, this still reaches 4. |
| 2/12 Activity-based risk signals (calls, emails, champion engagement) | No conversation data | Use MEDDPICC fields, stage age and close-date pushes as proxies. Synthetic "last activity date" fields are fine if disclosed. Do not claim conversation intelligence. |
| 7 Productivity traced to data | Synthetic attainment | Derive it from the generated reps' history. It counts only if the generator encodes ramp and variance realistically, not as a flat constant. |
| 10 Backtest of ICP score | Synthetic correlation is circular | Cap at 3 unless the generator's win-propensity function is documented independently of the scoring weights, so the backtest is not just reading back the formula. |
| 13 Performance | Vercel cold start | Static generation or precomputed JSON keeps LCP low. Full credit is possible. |

Expected **ceiling ≈ 90–95/100**. The remaining points are things only a live system can earn: a real out-of-sample backtest, real activity signals, and real multi-user writeback. A mentor should treat a score of 85 or more as "best-in-class for a portfolio piece".
