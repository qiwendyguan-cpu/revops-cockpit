# RevOps Cockpit: Five-judge panel

Replaces the single feature-checklist grader (`rubric.md`). That rubric rewarded every added table, drill and caveat and never penalised clutter, which made the app dense. This panel scores **usefulness per unit of attention**.

Each judge scores 0–100 on their own rubric. A change is kept only if **no judge's score drops** and the data checks (`npm run check`) still pass. The panel score is the average.

Judges 4 and 5 joined on 2026-12-28. Their first scores set their baseline, so the keep rule applies to them from the round after. Don't compare a five-judge average with earlier three-judge averages.

**Who owns what**, so a problem is scored once: Judge 2 (UX) covers tasks, navigation, wording and accessibility; Judge 4 (data visualization) covers charts, tables and how numbers are shown; Judge 5 (visual) covers type, colour, spacing and polish.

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

## Judge 4: Data-visualization designer (charts and tables)

Persona: designs charts for analytics products and business reporting. Asks of every chart: what question does it answer, and would a table or one sentence answer it faster? Hovers, reads the axes and checks each chart at 375px. Judges how data is shown, not whether the values are plausible.

| Criterion | Points | What earns full marks |
|---|---|---|
| Right form for the question | 25 | Each chart type fits its question (trend, comparison, part of a whole, flow, spread). No chart where a sentence would do, and no table where a chart would show the pattern faster. |
| Honest and readable encoding | 25 | Bars start at zero or mark the break; labels show the value the mark represents (a waterfall step shows its change, not the running total); units and time periods are stated; nothing overlaps or is cut off. |
| The point is visible | 20 | The finding in the title can be seen in the chart within 5 seconds: sorted by what matters, key item highlighted, target or average shown for reference. |
| Colour with meaning | 15 | One colour means one thing across pages (source, segment, status); works for colour-blind readers; never the only signal. |
| Tables, interaction and small screens | 15 | Numbers right-aligned with consistent precision; sensible default sort; tooltips add detail rather than hold the message; charts and key columns still work at 375px. |

Also returns `charts`: one row for every chart and data table, with a verdict of keep, fix, replace or cut, and the exact change.

## Judge 5: Visual designer (look and polish)

Persona: product visual designer at a B2B SaaS company. The reference is Vitally's product UI: light-grey sidebar, breadcrumb bar, white rounded cards, Inter. The colour scheme does not have to match it. Judges from screenshots at 1440x900 and 375px, before reading any copy.

| Criterion | Points | What earns full marks |
|---|---|---|
| First impression | 20 | Looks like a finished, current SaaS product within 5 seconds, and fits the reference without copying its brand. |
| Typography | 20 | A small, consistent type scale; clear steps between page title, card title, label and body; comfortable line length and height. |
| Spacing and alignment | 20 | One spacing scale; card gaps, padding and column edges line up within and across pages; no cramped cards or large empty areas. |
| Colour and emphasis | 20 | A restrained palette; one emphasis per view; status colours used sparingly; borders and shadows consistent. |
| Component consistency and finish | 20 | Pills, buttons, links, icons, tables and empty states look the same everywhere, with hover, focus and selected states; nothing clipped, misaligned or left at a browser default. |

Also returns `screens`: for each page, the weakest visual area and the exact change (element, property, from, to).

---

## Judge output (JSON)

```json
{
  "judge": "revops | ux | sales | dataviz | visual",
  "score": 0,
  "density_breaches": ["limit # and where"],
  "criteria": [{"name": "", "points": 0, "max": 0, "evidence": "", "gap": ""}],
  "tasks": [{"id": "T1", "seconds": 0, "clicks": 0, "passed": true, "notes": ""}],
  "cut_list": [{"where": "route + section", "action": "remove | merge | move behind disclosure | shorten", "why": ""}],
  "top_fixes": ["fix and expected gain"],
  "charts": [{"where": "route + chart or table", "question": "", "verdict": "keep | fix | replace | cut", "change": ""}],
  "screens": [{"route": "", "weakest": "", "change": "element, property, from, to"}]
}
```

`tasks` is required from the UX judge only, `charts` from the data-visualization designer only, and `screens` from the visual designer only.
