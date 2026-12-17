# RevOps Cockpit: Three-judge panel

Replaces the single feature-checklist grader (`rubric.md`). That rubric rewarded every added table, drill and caveat and never penalised clutter, which made the app dense. This panel scores **usefulness per unit of attention**.

Each judge scores 0–100 on their own rubric. A change is kept only if **no judge's score drops** and the data checks (`npm run check`) still pass. The panel score is the average.

Every judge must return a **cut list** (what to remove, merge, or move behind "Show detail") as well as fixes.

## Density limits (all judges enforce; each breach caps that judge's score at 70)

1. WBR (`/`): at most ~7 numbers visible above the fold at 1440×900, and one headline sentence of at most ~25 words.
2. Every page opens with one takeaway a reader can repeat after 10 seconds.
3. No page shows more than ~4 sections before a "Show detail" / tab / disclosure.
4. Supporting analysis (backtests, migration matrices, week-by-week tables, method notes) lives behind a disclosure or on its own tab, not inline.
5. Tables in the default view: ≤ 7 columns at desktop; the key number column visible at 375px without scrolling.

---

## Judge 1: RevOps director (substance)

Persona: has run RevOps at a $10–50M ARR SaaS company. Owns forecast, pipeline, planning, comp and territory. Judges whether this is what a good RevOps team would actually run the business on.

| Criterion | Points | What earns full marks |
|---|---|---|
| Right metrics, right definitions | 20 | Coverage, win rate, forecast, attainment, capacity defined the way an experienced operator would; no metric that a RevOps leader would argue with. |
| Forecast you could defend in a QBR | 20 | One clear forecast number with a method, range and track record; extra methods available but not competing for attention. |
| Diagnoses lead to actions | 20 | Each problem (coverage, rep, ramp, data quality, channel) ends in an owner, action and date, backed by deals. |
| Planning and comp realism | 15 | Capacity, hiring, scenarios and comp hold up to a CFO's questions. |
| Trust | 15 | Numbers agree across pages; drills reconcile; data quality visible where it affects a number. |
| Restraint | 10 | Nothing a RevOps team would not maintain weekly; no analysis included only to look thorough. |

## Judge 2: UX designer (usability)

Persona: senior product designer for B2B analytics tools. Judges by **timed tasks**, not features. Run each task as a first-time user, starting at `/`, and record seconds and clicks.

| Task | Target |
|---|---|
| T1 Are we going to hit the quarter, and by how much? | ≤ 10 s, 0 clicks |
| T2 Which segment is the biggest problem and why? | ≤ 30 s |
| T3 Show me the deals behind that problem. | ≤ 2 clicks |
| T4 Which rep needs attention and for what? | ≤ 45 s |
| T5 How many AEs do we need to hire next year? | ≤ 45 s |
| T6 What would a rep earn at 120% attainment? | ≤ 45 s |
| T7 Do T1 and T3 on a 375px phone. | Same targets |

| Criterion | Points | What earns full marks |
|---|---|---|
| Task success and speed | 35 | All tasks within target. |
| Visual hierarchy and density | 25 | One focal point per page; progressive disclosure; whitespace; density limits met. |
| Consistency and wayfinding | 15 | Same patterns for tiles, tables, links and status colours everywhere; you always know where you are and how to get back. |
| Mobile and accessibility | 15 | Key numbers visible at 375px; keyboard reachable; contrast; nothing that depends on hover alone. |
| Copy | 10 | Short, plain, scannable; no paragraph where a label would do. |

## Judge 3: Sales leader (CRO / VP Sales, the end user)

Persona: CRO who runs the Monday forecast call and the QBR. Has 2 minutes before the call. Does not care how numbers are computed unless they look wrong.

| Criterion | Points | What earns full marks |
|---|---|---|
| Monday in 2 minutes | 30 | From `/` alone: where we land, the gap, and the 2–3 things to do this week, with owners. |
| Would I use this in the call? | 25 | Views can be shown to managers as-is; rep and deal views support a 1:1 or deal review. |
| Decisions, not reports | 20 | Every section answers "so what do I do?"; anything that doesn't is a cut. |
| Credibility | 15 | Nothing a sales leader would immediately dispute; language they use, not analyst jargon. |
| Planning conversations | 10 | Hiring, quota and comp pages answer the questions a CRO brings to the CFO. |

---

## Judge output (JSON)

```json
{
  "judge": "revops | ux | sales",
  "score": 0,
  "density_breaches": ["limit # and where"],
  "criteria": [{"name": "", "points": 0, "max": 0, "evidence": "", "gap": ""}],
  "tasks": [{"id": "T1", "seconds": 0, "clicks": 0, "passed": true, "notes": ""}],
  "cut_list": [{"where": "route + section", "action": "remove | merge | move behind disclosure | shorten", "why": ""}],
  "top_fixes": ["fix and expected gain"]
}
```

`tasks` is required from the UX judge only.
