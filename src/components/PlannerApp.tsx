"use client";
import Link from "next/link";
import { useMemo } from "react";
import { pct, ratioX, shortDate, usd } from "@/lib/format";
import {
  
  hireRungs,
  PAYBACK_LIMIT,
  evaluateTriggers,
  runPlan,
  withoutHires,
  scenarioInputs,
  SCENARIOS,
  SEGS,
  type ExistingAe,
  type PlannerInputs,
  type ScenarioName,
  type Seg,
  type TriggerActuals,
} from "@/lib/planner";
import { useLiveParams } from "@/lib/useLiveParams";
import type { ArrOutlook } from "@/lib/arrOutlook";
import { ASSUMPTIONS, GROSS_MARGIN } from "@/lib/assumptions";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { segment as segmentButton } from "@/lib/controls";
import type { newLogoPace } from "@/lib/analysis";
import type { PlanFix } from "@/lib/funnelFixes";
import { advisePicks, landed, readPicks, writePicks, type Picked, type WhatIfSegment } from "@/lib/funnelWhatIf";
import { InfoTip, Section } from "./ui";

interface Pace {
  pace: number;
  elapsed: number;
  rows: { repId: string; repName: string; segment: string; won: number; quota: number; pace: number }[];
}

type Knob = { key: string; field: keyof PlannerInputs; label: string; min: number; max: number; step: number; fmt: (v: number) => string; /** Where the default comes from, when no FY26 actual exists. */ from?: string; metric?: Parameters<typeof InfoTip>[0]["metric"] };
const KNOBS: Knob[] = [
  { key: "target", field: "targetArr", label: "Target ARR", min: 15e6, max: 25e6, step: 5e5, fmt: (v) => usd(v), from: "Board plan: $20.00M" },
  { key: "nrr", field: "nrr", label: "Net retention goal", min: 0.95, max: 1.3, step: 0.01, fmt: (v) => pct(v), metric: "nrr" },
  { key: "af", field: "attainmentFactor", label: "Expected attainment", min: 0.6, max: 1, step: 0.01, fmt: (v) => pct(v), metric: "attainmentFactor" },
  { key: "qm", field: "quotaMultiple", label: "Quota-to-OTE ratio", min: 3, max: 6, step: 0.25, fmt: (v) => `${v.toFixed(2)}x`, metric: "quotaMultiple", from: "Current comp plan: 4.00x" },
  { key: "attr", field: "attritionAnnual", label: "AE attrition (annual)", min: 0, max: 0.35, step: 0.01, fmt: (v) => pct(v) },
  { key: "lag", field: "backfillLagMonths", label: "Backfill lag (months)", min: 1, max: 6, step: 1, fmt: (v) => `${v} mo` },
  { key: "start", field: "firstStart", label: "First hires start", min: 1, max: 6, step: 1, fmt: (v) => ["Jan", "Feb", "Mar", "Apr", "May", "Jun"][v - 1] },
];

/** The drivers on sliders. */
const DRIVERS = ["target", "nrr", "af"];
/** Planning assumptions with no FY26 actual behind them: stated on the page, not offered as sliders. Links that set them still work. */
const QUIET = ["qm", "attr", "lag", "start"];

/** One cost basis on the whole page: OTE with benefits, tax and tools. */
const LOADED = 1.25;
const supportOte = (p: { seHires: number; csmHires: number }) => (p.seHires * ASSUMPTIONS.seOte.value + p.csmHires * ASSUMPTIONS.csmOte.value) * LOADED;
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
/** How a scenario changes one Base driver, and back again, so its slider can show the scenario's own value. */
const shiftOf = (name: ScenarioName, field: keyof PlannerInputs) => {
  const d = name === "Base" ? null : (ASSUMPTIONS.scenarios.value[name] as Partial<Record<keyof PlannerInputs, number>>)[field];
  if (!d) return { to: (v: number) => v, from: (v: number) => v };
  return field === "targetArr" ? { to: (v: number) => v * (1 + d), from: (v: number) => Math.round(v / (1 + d)) } : { to: (v: number) => +(v + d).toFixed(4), from: (v: number) => +(v - d).toFixed(4) };
};
/** Offers go out on a working day: a weekend date moves back to Friday. */
const workday = (iso: string) => { const t = new Date(Date.parse(iso)); const d = t.getUTCDay(); return new Date(+t - (d === 6 ? 1 : d === 0 ? 2 : 0) * 86_400_000).toISOString().slice(0, 10); };

const ORDER = ["met", "near", "not met"];

/** The calendar runs from November 2026 to December 2027. */
const MONTHS14 = ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const CAL = "grid grid-cols-[16px_minmax(0,1fr)_92px] items-center gap-x-3 gap-y-1.5 px-2 md:grid-cols-[16px_290px_minmax(0,1fr)_76px_92px]";
const PLAN = "grid grid-cols-[16px_minmax(0,1fr)_92px] items-center gap-x-3 gap-y-1 px-2 md:grid-cols-[16px_260px_minmax(0,1fr)_84px_92px]";

/** Same order as the buttons above; all three fit on a phone. */
const COLS: ScenarioName[] = ["Conservative", "Base", "Stretch"];

export function PlannerApp({ defaults, existing, customers, actuals, fy26NewLogo, pipeline: made, segs, fixes, fy26Nrr, spend, outlook }: { /** Qualified pipeline now, and what it turns into. */ pipeline: ReturnType<typeof newLogoPace>; segs: WhatIfSegment[]; /** Funnel fixes the plan can count on, largest first. */ fixes: PlanFix[]; /** What today's customers do over the next 12 months, as on the retention page. */ outlook: ArrOutlook; /** What new spend returns today, and the rule that pauses hiring. */ spend: string; /** Net dollar retention over the last 12 months. */ fy26Nrr: number; defaults: PlannerInputs; existing: ExistingAe[]; customers: Record<Seg, number>; actuals: TriggerActuals; pace: Pace; fy26NewLogo: number; }) {
  const { sp, edit } = useLiveParams();
  const scenario = (SCENARIOS as string[]).includes(sp.get("s") ?? "") ? (sp.get("s") as ScenarioName) : "Base";

  /** Moving a driver tests the plan as it stands. The hires and fixes change only when the reader asks for a new plan. */
  const moved = DRIVERS.some((k) => sp.get(k) !== null);
  const replanned = moved && sp.get("re") === "1";
  const stressed = moved && !replanned;
  const [base, ground] = useMemo(() => {
    const read = (skip: string[]) => {
      const i: PlannerInputs = { ...defaults };
      for (const k of KNOBS) {
        const v = sp.get(k.key);
        if (!skip.includes(k.key) && v !== null && Number.isFinite(Number(v))) (i[k.field] as number) = Math.min(k.max, Math.max(k.min, Number(v)));
      }
      // A bigger quota doesn't make an AE sell more: the same sales are a smaller share of it, so the need to hire stays.
      i.attainmentFactor *= defaults.quotaMultiple / i.quotaMultiple;
      return i;
    };
    return [read([]), read(sp.get("re") === "1" ? [] : DRIVERS)];
  }, [sp, defaults]);

  const plans = useMemo(() => Object.fromEntries(SCENARIOS.map((n) => [n, runPlan(scenarioInputs(ground, n), existing, customers)])) as Record<ScenarioName, ReturnType<typeof runPlan>>, [ground, existing, customers]);
  const [inputs, planIn] = [scenarioInputs(base, scenario), scenarioInputs(ground, scenario)];
  const full = plans[scenario];
  /** What the drivers as set now ask of each segment. */
  const asks = useMemo(() => runPlan(scenarioInputs(base, scenario), existing, customers), [base, scenario, existing, customers]);
  const triggers = evaluateTriggers(actuals);
  const changed = KNOBS.some((k) => sp.get(k.key) !== null);
  const set = (key: string, value: string | null) => edit({ [key]: value });
  const and = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");

  // Hires every scenario needs don't wait for the month-end check of the signals.
  const monthEndIso = new Date(Date.UTC(Number(SNAPSHOT.slice(0, 4)), Number(SNAPSHOT.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const checkDay = shortDate(monthEndIso).split(",")[0];
  const paying = (n: ScenarioName) => { const i = scenarioInputs(ground, n); return hireRungs(plans[n], i, () => true).filter((x) => x.pays); };
  const inEvery = (h: { id: string; segment: Seg }) => Number(h.id.slice(h.segment.length)) <= Math.min(...COLS.map((n) => paying(n).filter((x) => x.segment === h.segment).length));
  const rungs = hireRungs(full, planIn, inEvery);
  const advised = rungs.filter((h) => h.pays).length;
  // Each hire can be switched on its own. The link holds only the ones changed from our advice.
  const flipped = (sp.get("flip") ?? "").split(",").filter((id) => rungs.some((h) => h.id === id));
  const isOn = (h: { id: string; pays: boolean }) => h.pays !== flipped.includes(h.id);
  const flip = (id: string) => { const next = flipped.includes(id) ? flipped.filter((x) => x !== id) : [...flipped, id]; edit({ flip: next.length ? next.join(",") : null }); };
  const onAdvice = !flipped.length;
  const planOf = (xs: typeof rungs) => withoutHires(full, planIn, rungs.filter((h) => !xs.includes(h)).map((h) => h.id));
  const planAt = (k: number) => planOf(rungs.slice(0, k));
  const best = planAt(advised);
  const hireName = (h: { id: string; segment: Seg }) => `${h.segment} AE${rungs.filter((x) => x.segment === h.segment).length > 1 ? ` ${h.id.slice(h.segment.length)}` : ""}`;
  const base0 = asks.fromExisting;
  /** What the hires cost. An SE today's team already needs is not theirs. */

  const already = planAt(0).seHires;
  const monthsText = (m: number | null) => (m === null ? "never" : m > 60 ? "over 5 years" : `${m} months`);


  const later = rungs.slice(0, advised).filter((h) => !inEvery(h));
  const firstOffer = rungs.slice(0, advised).filter(inEvery).map((h) => workday(h.offerBy)).sort()[0];
  const late = !!firstOffer && daysBetween(SNAPSHOT, firstOffer) < 0;
  const offerDay = firstOffer ? new Date(Date.parse(firstOffer)).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }) : "";
  const goIf = scenario === "Stretch" ? `Q4 is heading for ${pct(ASSUMPTIONS.triggers.value.projectedAttainmentAbove)} of quota or coverage reaches ${ASSUMPTIONS.triggers.value.coverageAbove}x` : `ENT win rate is at least ${pct(ASSUMPTIONS.triggers.value.entWinRateBelow)} and coverage ${ASSUMPTIONS.triggers.value.coverageBelow}x`;

  // Pipeline is the other limit: AEs can only close what is created. The picks and the maths are the funnel page's own.
  const segOf = (p: typeof best, g: Seg) => p.segments.find((x) => x.segment === g)!;
  const needOf = (g: Seg) => segOf(asks, g).quotaNeeded * inputs.attainmentFactor;
  const closesOf = (p: typeof best, g: Seg, i = inputs) => segOf(p, g).capacity * i.attainmentFactor;
  const feedsOf = (g: Seg, xs: Picked[]) => landed(segs.filter((s) => s.key === g), xs);
  /** How much of the ticked fixes' gain comes true: all, half or none. Our advice and its dates never move with it. */
  const share = sp.get("fw") === "0.5" ? 0.5 : sp.get("fw") === "0" ? 0 : 1;
  const feedsAt = (g: Seg, xs: Picked[], w = share) => { const none = feedsOf(g, []); return none + w * (feedsOf(g, xs) - none); };
  /** What a segment lands: the lower of what its AEs can close and what its pipeline feeds. */
  const landsOf = (g: Seg, p: typeof best, xs: Picked[], w = share) => Math.min(closesOf(p, g), feedsAt(g, xs, w));
  const allLand = (p: typeof best, xs: Picked[], w = share) => SEGS.reduce((a, g) => a + landsOf(g, p, xs, w), 0);
  const enough = advisePicks(segs, fixes, Object.fromEntries(SEGS.map((g) => [g, Math.min(segOf(full, g).quotaNeeded * planIn.attainmentFactor, closesOf(best, g, planIn))])));
  // A link that carries our own advice is still our advice.
  const linked = sp.get("b") === null || readPicks(sp.get("b")).map((p) => `${p.group}.${p.step}`).sort().join() === enough.map((p) => `${p.group}.${p.step}`).sort().join() ? null : sp.get("b");
  const picks = linked === null ? enough : readPicks(linked).filter((p) => segs.some((s) => s.key === p.group));
  const picked = (f: PlanFix) => picks.some((p) => p.group === f.pick.group && p.step === f.pick.step);
  const toggleFix = (f: PlanFix) => {
    const next = picked(f) ? picks.filter((p) => p.group !== f.pick.group || p.step !== f.pick.step) : [...picks, f.pick];
    const id = (xs: Picked[]) => xs.map((p) => `${p.group}.${p.step}`).sort().join();
    // Back at our advice, the link and the headline are the default again.
    edit({ b: id(next) === id(enough) ? null : writePicks(next) });
  };
  /** Weekly pipeline that keeps a segment's AEs of today busy: below it a new one has nothing to work. */
  const weekly = (g: Seg) => { const m = made.segments.find((x) => x.segment === g)!; const today = closesOf(planAt(0), g); const better = feedsOf(g, picks.filter((p) => p.step !== "pipe")) / Math.max(1, feedsOf(g, [])); return { now: m.now, gate: (today / Math.max(1, m.lands * better)) * m.now, ready: m.lands >= today }; };

  /** A hire that waits for a funnel fix never goes out when no fix works. */
  const stuck = (h: { id: string; segment: Seg; pays: boolean }) => share === 0 && h.pays && !weekly(h.segment).ready;
  const chosen = rungs.filter((h) => isOn(h) && !stuck(h));
  const plan = planOf(chosen);
  /** The team each outcome ends up with, whichever outcome is on show. */
  const planFor = (w: number) => planOf(rungs.filter((h) => isOn(h) && !(w === 0 && h.pays && !weekly(h.segment).ready)));

  /** What has to happen before a segment can use another AE: enough pipeline, or the win rate the plan counts on. */
  const trigger = (g: Seg) => {
    const { now, gate } = weekly(g);
    const rate = fixes.find((x) => x.pick.group === g && x.pick.step === "win" && picked(x));
    return rate && now >= gate ? { brief: `the ${g} win rate recovers`, full: `the ${g} win rate is back near ${rate.from.split("best ")[1]} (now ${rate.from.split(",")[0]})` } : { brief: `${g} pipeline recovers`, full: `${g} pipeline averages ${usd(gate)} a week (now ${usd(now)})` };
  };

  const reset = () => edit({ ...Object.fromEntries(KNOBS.map((k) => [k.key, null])), b: null, flip: null, re: null, fw: null });
  const f = (t: (typeof triggers)[number], v: number) => (t.format === "pct" ? pct(v) : ratioX(v));
  const fired = triggers.filter((t) => t.status === "met");
  const signals = (n: ScenarioName) => triggers.filter((t) => t.scenario === n).sort((x, y) => ORDER.indexOf(x.status) - ORDER.indexOf(y.status));
  const names = (xs: typeof rungs) => and(SEGS.map((g) => ({ g, n: xs.filter((h) => h.segment === g).length })).filter((x) => x.n).map((x) => `${x.n} ${x.g}`));

  const advice = rungs.slice(0, advised);
  const sure = advice.filter(inEvery);
  const [ready, blocked] = [sure.filter((h) => weekly(h.segment).ready), sure.filter((h) => !weekly(h.segment).ready && !stuck(h))];
  const extra = chosen.filter((h) => !h.pays);
  /** Existing customers: what they will bring that we can already see. */
  const seen = inputs.startArr - outlook.losing + outlook.inSight;
  const toFind = Math.max(0, base0 - seen);
  const newLands = allLand(plan, picks);
  const lands = seen + newLands;
  const rows = [...SEGS].reverse().map((g) => {
    const [need, closes, own, feeds, pace] = [needOf(g), closesOf(plan, g), closesOf(planAt(0), g), feedsAt(g, picks), feedsOf(g, [])];
    const gets = Math.min(closes, feeds);
    return { g, need, closes, own, feeds, pace, gets, limit: gets >= need * 0.985 ? null : feeds < closes ? "pipeline" as const : "AEs" as const };
  });
  /** CSMs follow the customers the plan really lands, not the ones it aims for. */
  const csmAt = (w: number) => Math.max(0, Math.ceil(SEGS.reduce((n, g) => n + (customers[g] + Math.max(0, segOf(asks, g).newLogos - customers[g]) * Math.min(1, landsOf(g, planFor(w), picks, w) / Math.max(1, needOf(g)))) / inputs.logosPerCsm[g], 0)) - inputs.currentCsms);
  const csms = csmAt(share);
  const anyway = and([already ? count(already, "SE") : "", csms ? count(csms, "CSM") : ""].filter(Boolean));
  const anywayOte = supportOte({ seHires: already, csmHires: csms });
  /** Segments whose AEs have less than half the pipeline they need, and no hire waiting on a check. */
  const starved = rows.filter((r) => r.pace < r.own * 0.5 && !later.some((h) => h.segment === r.g));
  const worst = [...rows].sort((a, b) => (b.need - b.gets) - (a.need - a.gets))[0];
  type Step = { id: string; g: Seg; fix?: PlanFix; hire?: (typeof rungs)[number] };
  const all: Step[] = [...fixes.map((x) => ({ id: x.id, g: x.pick.group as Seg, fix: x })), ...rungs.map((h) => ({ id: h.id, g: h.segment, hire: h }))];
  const landWith = (xs: Step[]) => seen + allLand(planOf(xs.flatMap((x) => (x.hire ? [x.hire] : []))), xs.flatMap((x) => (x.fix ? [x.fix.pick] : [])));
  const ticked = (s: Step) => (s.fix ? picked(s.fix) : chosen.includes(s.hire!));
  const inAdvice = (s: Step) => (s.fix ? enough.some((p) => p.group === s.fix!.pick.group && p.step === s.fix!.pick.step) : s.hire!.pays);
  /** What each step is worth to the plan as ticked: what it loses without a ticked one, or gains with another. The funnel page counts it the same way. */
  const onNow = all.filter(ticked);
  const steps = all.map((s) => { const on = ticked(s); return { ...s, on, adds: Math.max(0, on ? lands - landWith(onNow.filter((x) => x.id !== s.id)) : landWith([...onNow, s]) - lands) }; });
  const off = steps.filter((s) => !s.on).sort((p, q) => q.adds - p.adds);
  /** Why a step adds nothing: its segment is held back by the other limit. */
  const hireCost = chosen.reduce((n, h) => n + h.cost * LOADED, 0);
  const gap = inputs.targetArr - lands;
  /** The same hires and fixes on our own drivers, to read a changed one against. */
  const calm = planIn.startArr - outlook.losing + outlook.inSight + SEGS.reduce((a, g) => a + Math.min(closesOf(plan, g, planIn), feedsAt(g, picks)), 0);
  /** What we would advise if the drivers as set now were the plan. */
  const redo = (() => {
    if (!stressed) return null;
    const xs = hireRungs(asks, inputs, () => true);
    const pays = xs.filter((h) => h.pays);
    const p = withoutHires(asks, inputs, xs.filter((h) => !h.pays).map((h) => h.id));
    const b = advisePicks(segs, fixes, Object.fromEntries(SEGS.map((g) => [g, Math.min(needOf(g), closesOf(p, g))])));
    const by = (list: { segment: Seg }[], g: Seg) => list.filter((h) => h.segment === g).length;
    const diff = SEGS.map((g) => ({ g, d: by(pays, g) - by(chosen, g) })).filter((x) => x.d);
    const cost = pays.reduce((n, h) => n + h.cost * LOADED, 0) - hireCost;
    return { diff, cost, lands: seen + allLand(p, b), text: diff.length ? and(diff.map((x) => `${x.d > 0 ? "add" : "drop"} ${Math.abs(x.d)} ${x.g} AE${Math.abs(x.d) === 1 ? "" : "s"}`)) : "keep the same hires" };
  })();
  /** The waterfall: every ticked step in order, each starting where the one above ends, so the rows add up to what lands. */
  const flow = (() => {
    let at = seen;
    let have: Step[] = [];
    return rows.map((r) => {
      const mine = steps.filter((s) => s.g === r.g && (inAdvice(s) || s.on || s.adds > 1000));
      const start = at;
      const now = Math.min(r.pace, r.own);
      let got = now;
      const landsNow = (xs: Step[]) => landsOf(r.g, planOf(xs.flatMap((x) => (x.hire ? [x.hire] : []))), xs.flatMap((x) => (x.fix ? [x.fix.pick] : [])));
      // The order is set by our advice and never by the ticks, so a row stays where it was clicked.
      const line: typeof mine = [];
      let wait = mine;
      while (wait.length) { const next = [...wait].sort((p, q) => Number(inAdvice(q)) - Number(inAdvice(p)) || landsNow([...line, q]) - landsNow([...line, p]) || p.id.localeCompare(q.id))[0]; line.push(next); wait = wait.filter((x) => x !== next); }
      const bars: { s: (typeof steps)[number]; from: number; v: number }[] = [];
      for (const s of line) {
        if (!s.on) { bars.push({ s, from: 0, v: 0 }); continue; }
        have = [...have, s];
        const v = Math.max(0, landsNow(have) - got);
        bars.push({ s, from: start + got, v });
        got += v;
      }
      at = start + got;
      return { r, start, now, bars };
    });
  })();
  /** Hires worth a row: those advised or ticked, and the first one held in each segment. */
  const calendar = flow.flatMap((x) => x.bars.filter((y) => y.s.hire)).concat(steps.filter((s) => s.hire && !flow.some((x) => x.bars.some((y) => y.s.id === s.id))).map((s) => ({ s, from: 0, v: 0 }))).filter(({ s }, _, xs) => s.hire!.pays || s.on || xs.filter((x) => x.s.g === s.g && !x.s.hire!.pays && !x.s.on)[0].s === s).sort((p, q) => Number(q.s.hire!.pays) - Number(p.s.hire!.pays) || Number(weekly(q.s.g).ready) - Number(weekly(p.s.g).ready) || p.s.id.localeCompare(q.s.id));
  /** Months since November 2026 on the calendar's axis. */
  const monthAt = (m: string) => MONTHS14.indexOf(m.slice(0, 3), 2);
  const OUTCOMES = [[1, "Every ticked fix works"], [0.5, "Half the gain"], [0, "No fix works"]] as const;
  /** ARR at each quarter's end: customers move evenly to what is in sight, new logos land as the AEs' capacity comes on. */
  const roads = OUTCOMES.map(([w, l]) => {
    const p = planFor(w);
    const by = SEGS.map((g) => { const x = segOf(p, g); const sum = x.capacityByQuarter.reduce((n, v) => n + v, 0); return x.capacityByQuarter.map((v) => (v / Math.max(1, sum)) * landsOf(g, p, picks, w)); });
    let at = inputs.startArr;
    return { w, l, q: [0, 1, 2, 3].map((k) => (at += (seen - inputs.startArr) / 4 + by.reduce((n, y) => n + y[k], 0))) };
  });
  const road = roads.find((r) => r.w === share)!;
  const paceAt = (m: number) => inputs.startArr + ((inputs.targetArr - inputs.startArr) * m) / 12;
  const [rLo, rHi] = [Math.min(inputs.startArr, ...roads.flatMap((r) => r.q)) - 5e5, Math.max(inputs.targetArr, ...roads.map((r) => r.q[3])) + 5e5];
  const ry = (v: number) => 100 - ((v - rLo) / (rHi - rLo)) * 100;
  /** Months into 2027, on the calendar's axis. */
  const rx = (m: number) => ((m + 2) / 14) * 100;
  const levels = [10e6, 15e6, 20e6].filter((v) => v > rLo && v < rHi);
  /** The target split by source, each against its own goal. */
  const sources = [
    { id: "cust", g: null, name: "Existing customers", note: toFind > 10_000 ? <>Renewals, expansion and offers in sight</> : <>In sight covers the goal</>, now: seen, fix: 0, hire: 0, goal: base0 },
    ...flow.map(({ r, now, bars }) => ({ id: r.g as string, g: r.g as Seg | null, name: `${r.g} new logos`, note: <>{r.need - r.gets > 10_000 ? (r.limit === "pipeline" ? "Still short of pipeline" : r.pace < r.own && picks.some((p) => p.group === r.g) ? "Fixes fill every AE" : "Short of AEs") : "Goal reached"}</>, now, fix: bars.filter((x) => x.s.fix).reduce((n, x) => n + x.v, 0), hire: bars.filter((x) => x.s.hire).reduce((n, x) => n + x.v, 0), goal: r.need })),
  ];
  const widest = Math.max(1, ...sources.map((q) => Math.max(q.goal, q.now + q.fix + q.hire)));
  /** When a hire's offer goes out, in the words of the list. */
  const whenOf = (h: (typeof rungs)[number]) => (!h.pays ? "hold" : !inEvery(h) ? `after the ${checkDay} check` : weekly(h.segment).ready ? `offer by ${shortDate(workday(h.offerBy)).split(",")[0]}` : `offer once ${trigger(h.segment).full}`);
  /** People the plan needs beside its AEs. They bring no ARR of their own, so they carry a cost and a rule. */
  const support = [
    ...(already ? [{ id: "se", who: count(already, "SE"), when: `Now: today's AEs need 1 for every ${inputs.aesPerSe} in MM and ENT`, cost: supportOte({ seHires: already, csmHires: 0 }) }] : []),
    ...(csms ? [{ id: "csm", who: count(csms, "CSM"), when: `One at a time as customers sign: 1 for every ${and(SEGS.map((x) => `${inputs.logosPerCsm[x]} ${x}`))}`, cost: supportOte({ seHires: 0, csmHires: csms }) }] : []),
  ];
  const fixesText = (n: number) => `${n} funnel fix${n === 1 ? "" : "es"}`;
  const team = (xs: typeof rungs) => `${names(xs)} AE${xs.length === 1 ? "" : "s"}`;

  return (
    <div className="space-y-4">
      {/* 1. The decision: which offers to approve, with the assumptions beside it */}
      <Section
        title={(share === 1 || redo ? "" : share === 0 ? "If no fix works: " : "If half the gain arrives: ") + (redo ? `With these drivers the plan lands ${usd(lands)} of ${usd(inputs.targetArr)}${Math.abs(lands - calm) > 1000 ? `, ${usd(Math.abs(lands - calm))} ${lands < calm ? "less" : "more"} than with ours` : ", the same as with ours"}` : onAdvice && linked === null
          ? `${advised === 0 ? (rungs.length ? `Make no AE hires yet: none pays back within ${PAYBACK_LIMIT} months. ` : lands < inputs.targetArr - 10_000 ? "Make no AE hires: pipeline is short, not people. " : "No AE hires needed. ") : `Hire ${[ready.length ? `${team(ready)} now` : "", blocked.length ? `${team(blocked)} once ${and([...new Set(blocked.map((h) => h.segment))].map((g) => trigger(g).brief))}` : "", later.length ? `${team(later)} after the ${checkDay} check` : ""].filter(Boolean).join(ready.length && blocked.length && later.length ? ", " : " and ")}: `}${advised === 0 ? "The" : "the"} plan ${picks.length ? `then lands` : "lands"} ${usd(lands)} of ${usd(inputs.targetArr)}`
          : `Your plan, ${chosen.length ? count(chosen.length, "hire") : "no hires"} and ${picks.length ? fixesText(picks.length) : "no fixes"}, lands ${usd(lands)} of ${usd(inputs.targetArr)}${worst.limit ? `; ${worst.g} is ${usd(worst.need - worst.gets)} short, held back by ${worst.limit === "pipeline" ? "pipeline" : "too few AEs"}` : ""}`)}
        subtitle={`Ticked steps are counted in order: in each segment the steps we advise come first, the one that adds most at that point next. An unticked step shows what it would add last. Half the gain = each segment's pipeline rises by half of what the ticked fixes promise. Moving a driver keeps the hires and fixes as they are; a new plan is made only on request. The plan asks existing customers to grow from ${usd(inputs.startArr)} to ${usd(base0)}, so ${usd(asks.newLogoNeeded)} must come from new logos, ${ratioX(asks.newLogoNeeded / Math.max(1, fy26NewLogo), 1)} FY26's annualized ${usd(fy26NewLogo)}. Each hire is credited with the gap it closes in its own segment, after today's AEs and the hires above it. Payback is its loaded cost, with any SE it needs, against the gross margin on that ARR. What a segment lands is the lower of two: what its AEs can close, and what its pipeline feeds. Pipeline feeds = the segment's weekly pipeline over the last 4 weeks, times the share of its pipeline dollars that became ARR in 12 months, plus the fixes ticked; the funnel page uses the same figure. Payback assumes the AE has all the pipeline they can work, so it can be sooner than the ARR the step adds here suggests. In sight = open expansion deals and offers at their past win rates. A higher quota doesn't change hiring, because AEs sell the same and reach a smaller share of it.${scenario === "Base" && !fired.length ? ` No signal to leave Base has fired; the closest: ${and(triggers.filter((t) => t.status === "near").map((t) => `${t.label} (${f(t, t.actual)}, switches ${t.direction === "below" ? "under" : "at"} ${f(t, t.threshold)})`)) || "far off"}. Next check: ${checkDay}.` : ""} Fixed: full quota from month 4 (ENT month 5); 1 SE per ${inputs.aesPerSe} MM and ENT AEs; ${SEGS.map((x) => `${inputs.logosPerCsm[x]} ${x}`).join(", ")} customers per CSM; loaded cost 1.25x OTE; ${pct(GROSS_MARGIN)} gross margin; ${pct(inputs.attritionAnnual)} AE attrition a year, refilled in ${inputs.backfillLagMonths} months.`}
        takeaway={redo ? `Do: ${!redo.diff.length ? `keep the hires as they are, as a new plan would make the same ones` : redo.lands - redo.cost > lands + 10_000 ? `weigh a new plan: ${redo.text}, for ${usd(Math.abs(redo.cost))} a year ${redo.cost >= 0 ? "more" : "less"}, and it lands ${usd(redo.lands)}` : `keep the hires as they are: a new plan would ${redo.text} and land ${redo.lands < lands - 10_000 ? `${usd(lands - redo.lands)} less` : redo.lands > lands + 10_000 ? `${usd(redo.lands - lands)} more, for ${usd(redo.cost)} a year` : "about the same"}`}. Owner: the CRO, with the CFO.` : onAdvice && linked === null
          ? `Do: ${scenario === "Base" || advised === 0 ? "" : `only if we switch to ${scenario}: `}${[
              ready.length ? `get CFO approval for ${team(ready)}, ${late ? "for a February start, as the first offer date has passed" : `offer out by ${offerDay}`}${anyway ? `, and for ${anyway} with it (${usd(ready.reduce((n, h) => n + h.cost * LOADED, 0) + anywayOte)} a year in all)` : ""}` : advised === 0 ? "send no AE offers" : "",
              blocked.length ? `Offer ${team(blocked)} once ${and([...new Set(blocked.map((h) => h.segment))].map((g) => trigger(g).full))}` : "",
              later.length ? `Release ${team(later)} after the ${checkDay} check, if ${goIf}` : "",
              starved.length ? `In ${and(starved.map((r) => r.g))}, fix the funnel before adding anyone: today's pipeline feeds ${and(starved.map((r) => pct(r.pace / r.own)))} of what today's AEs can close` : "",
            ].filter(Boolean).join(". ")}. Owner: the CRO, with the CFO.`
          : `Do: ${[extra.length ? `drop ${and(extra.map(hireName))}: ${extra.length === 1 ? "it doesn't" : "they don't"} pay back within ${PAYBACK_LIMIT} months` : "", ...(() => { const gone = off.filter((s) => s.adds > 10_000 && (s.fix ? enough.some((p) => p.group === s.fix!.pick.group && p.step === s.fix!.pick.step) : s.hire!.pays)); return gone.length ? [`add back ${gone[0].fix ? gone[0].fix.name : hireName(gone[0].hire!)}, the largest step left out: it adds ${usd(gone[0].adds)}`] : []; })()].filter(Boolean).join(". Also ") || "hold this plan against our advice, then pick one"}. Owner: the CRO, with the CFO.`}
        actions={
          <div role="group" aria-label="Scenario" className="flex flex-wrap gap-1.5 text-xs">
            {COLS.map((n) => <button key={n} type="button" aria-pressed={n === scenario} onClick={() => edit({ s: n === "Base" ? null : n, flip: null, re: null, ...Object.fromEntries(DRIVERS.map((k) => [k, null])) })} className={segmentButton(n === scenario)}>{n}<span className="ml-1 max-sm:hidden">{usd(scenarioInputs(ground, n).targetArr)}</span></button>)}
          </div>
        }
      >
        {(scenario !== "Base" || fired.length > 0) && <p className="tabular mb-4 text-xs text-ink-2">
          {scenario === "Base"
            ? <><strong className="font-semibold text-[#a32020]">A signal to move to {fired[0].scenario} has fired: </strong>{fired.map((t) => `${t.label} ${f(t, t.actual)}`).join(", ")}.</>
            : <><strong className="font-semibold text-ink">Switch to {scenario} if any one is true: </strong>{signals(scenario).map((t) => `${t.label} ${t.direction === "below" ? "under" : "at least"} ${f(t, t.threshold)} (now ${f(t, t.actual)})`).join("; ")}.</>}
        </p>}
        <div className="flex flex-col">
          <div aria-live="polite" className="tabular">
            <h3 className="text-base font-semibold">{share === 0 ? "If no fix works" : share === 0.5 ? "If half the gain arrives" : "If every ticked fix works"}, the plan {road.q[1] < paceAt(6) - 50_000 ? `is ${usd(paceAt(6) - road.q[1])} behind an even pace by June` : "keeps pace to June"} and ends {gap > 10_000 ? `${usd(gap)} short` : "on target"}</h3>
            <div className={`${CAL} mt-3 !items-stretch !px-0`}>
              <div role="group" aria-label="How well the funnel fixes work" className="col-span-full grid content-center gap-2 max-md:grid-cols-3 md:col-span-2">
                {roads.map(({ w, l, q }) => { const on = w === share; return <button key={w} type="button" aria-pressed={on} onClick={() => edit({ fw: w === 1 ? null : String(w) })} className={`rounded-lg border px-3 py-2 text-left max-md:px-2 md:flex md:items-baseline md:justify-between md:gap-3 ${on ? "border-[#257de0] bg-[#e9f2fc] ring-1 ring-[#257de0]" : "border-black/15 bg-white hover:border-black/45"}`}><span className="block text-sm font-medium max-md:text-xs">{l}</span><strong className="text-lg font-semibold max-md:text-base">{usd(q[3])}</strong></button>; })}
              </div>
              <div role="img" aria-label={`ARR landed by quarter end: ${road.q.map((v, k) => `Q${k + 1} ${usd(v)}`).join(", ")}; target ${usd(inputs.targetArr)}`} className="relative h-52 max-md:col-span-full">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none">
                  {levels.map((v) => <path key={v} d={`M0 ${ry(v)}H100`} stroke="#e4e6ea" vectorEffect="non-scaling-stroke" />)}
                  <path d={`M${rx(0)} ${ry(inputs.startArr)}L100 ${ry(inputs.targetArr)}`} stroke="#0f1729" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
                  {[...roads].sort((p, q) => Number(p.w === share) - Number(q.w === share)).map(({ w, q }) => <path key={w} d={`M${rx(0)} ${ry(inputs.startArr)}${q.map((v, k) => `L${rx((k + 1) * 3)} ${ry(v)}`).join("")}`} stroke={w === share ? "#257de0" : "#b9c6d6"} strokeWidth={w === share ? 3 : 2} vectorEffect="non-scaling-stroke" />)}
                </svg>
                {levels.map((v) => <span key={v} aria-hidden className="absolute left-0 -translate-y-full text-xs text-ink-2" style={{ top: `${ry(v)}%` }}>${v / 1e6}M</span>)}
                <span aria-hidden className="absolute -translate-x-full -translate-y-full whitespace-nowrap pr-2 text-xs font-medium" style={{ left: `${rx(9)}%`, top: `${ry(paceAt(9))}%` }}>Even pace to {usd(inputs.targetArr)}</span>
                {road.q.map((v, k) => <span key={k} aria-hidden className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#257de0] ring-2 ring-white" style={{ left: `${rx((k + 1) * 3)}%`, top: `${ry(v)}%` }} />)}
              </div>
              <div aria-hidden className="relative max-md:hidden md:col-span-2">{gap > 10_000 && <span className="absolute left-0 w-1.5 border-y border-r border-[#c24a4b]" style={{ top: `${ry(inputs.targetArr)}%`, height: `${ry(lands) - ry(inputs.targetArr)}%` }} />}<span className="absolute left-3.5 -translate-y-1/2 whitespace-nowrap font-semibold" style={{ top: `${ry(inputs.targetArr)}%` }}>{usd(inputs.targetArr)}</span>{gap > 10_000 && <span className="absolute left-3.5 -translate-y-1/2 whitespace-nowrap text-sm text-[#a32020]" style={{ top: `${Math.max(ry(inputs.targetArr) + 11, (ry(lands) + ry(inputs.targetArr)) / 2)}%` }}>{usd(gap)} short</span>}</div>
            </div>
            <div className={`${CAL} mt-1 !px-0 text-xs`}><span className="max-md:hidden md:col-span-2 text-right text-ink-2">Landed by quarter end</span><span className="grid max-md:col-span-full" style={{ gridTemplateColumns: "2fr 3fr 3fr 3fr 3fr" }}><span />{road.q.map((v, k) => { const d = v - paceAt((k + 1) * 3); return <span key={k} className="text-right"><span className="text-ink-2">Q{k + 1} </span><strong className="font-semibold">{usd(v)}</strong><span className={`block ${d < -50_000 ? "text-[#a32020]" : "text-ink-2"}`}>{Math.abs(d) < 50_000 ? "on pace" : `${usd(Math.abs(d))} ${d < 0 ? "behind" : "ahead"}`}</span></span>; })}</span></div>
          </div>
          <div className="mt-4 rounded-xl bg-[#f6f7f9] p-4 max-lg:order-last">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="text-sm font-semibold">Test the plan{scenario === "Base" ? "" : ` in ${scenario}`} <span className="font-normal text-ink-2">The hires and fixes stay as they are</span></h3><span className="flex gap-4 text-xs">{base.quotaMultiple !== defaults.quotaMultiple && <Link className="font-medium text-link hover:underline" href={`/comp?qm=${base.quotaMultiple}`}>See AE pay at {base.quotaMultiple.toFixed(2)}x →</Link>}{changed && <button type="button" onClick={reset} className="font-medium text-link hover:underline">Reset</button>}</span></div>
            <div className="mt-3 grid gap-x-10 gap-y-4 sm:grid-cols-3">
              {KNOBS.filter((k) => !QUIET.includes(k.key) && (k.key !== "nrr" || sp.get("nrr") !== null)).map((k) => {
              const v = inputs[k.field] as number;
              const conv = shiftOf(scenario, k.field);
              const id = `knob-${k.key}`;
              return (
                <div key={k.key}>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={id} className="font-medium">
                      {k.label}
                      {k.metric && <InfoTip metric={k.metric} />}
                    </label>
                    <span className="tabular">{k.fmt(defaults[k.field] as number) !== k.fmt(v) && <span className="text-ink-2">Base {k.fmt(defaults[k.field] as number)} · </span>}<span className="font-medium">{k.fmt(v)}</span></span>
                  </div>
                  <input id={id} type="range" min={k.min} max={k.max} step={k.step} value={v} aria-valuetext={k.fmt(v)} onChange={(e) => { const next = Math.min(k.max, Math.max(k.min, conv.from(Number(e.target.value)))); set(k.key, Math.abs(next - (defaults[k.field] as number)) < k.step / 2 ? null : String(next)); }} className="mt-1 w-full accent-[#257de0]" />
                  <p className="text-xs text-ink-2">{k.key === "nrr" ? <>Last 12 months: {pct(fy26Nrr)} (<Link className="text-link hover:underline max-sm:inline-block max-sm:py-1" href="/analysis/retention#bridge">source</Link>)</> : k.key === "af" ? <>FY26 actual, ramped AEs: {pct(actuals.ytdAttainmentPace)}. <Link className="text-link hover:underline max-sm:inline-block max-sm:py-1" href="/analysis/reps#attainment">See each AE</Link></> : k.key === "start" ? "Later starts close less in FY27" : k.from}</p>
                </div>
              );
            })}
            </div>
            {redo && <div aria-live="polite" className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-black/10 pt-3 text-sm">
              <p><strong className="font-semibold">A new plan would {redo.text}.</strong> {Math.abs(redo.cost) > 1000 ? `${usd(Math.abs(redo.cost))} a year ${redo.cost > 0 ? "more" : "less"} in hires. ` : ""}It lands {usd(redo.lands)}, against {usd(lands)} now{!redo.diff.length && Math.abs(redo.lands - lands) > 10_000 ? ", because it picks other fixes" : ""}.</p>
              <button type="button" onClick={() => edit({ re: "1", b: null, flip: null })} className={segmentButton(false)}>Re-plan with these drivers</button>
            </div>}
            {replanned && <p aria-live="polite" className="mt-3 border-t border-black/10 pt-3 text-sm">These hires are planned for your drivers. <button type="button" onClick={() => edit({ re: null, b: null, flip: null })} className="hit font-medium text-link hover:underline">Back to the approved hires</button></p>}
          </div>
          <div className="tabular text-sm">
            <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h3 className="text-base font-semibold">What gets us from {usd(inputs.startArr)} to {usd(lands)}: tick a fix or a hire to add or drop it</h3>
              <span className="flex flex-wrap gap-x-5 text-xs">{(linked !== null || !onAdvice) && <button type="button" onClick={() => edit({ b: null, flip: null })} className="hit font-medium text-link hover:underline">Back to our advice</button>}<Link className="font-medium text-link hover:underline max-sm:py-1" href={`/analysis/funnel?b=${writePicks(picks)}`}>Evidence for the fixes →</Link></span>
            </div>
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">{([["bg-[#8b9bb0]", "In sight today"], ["bg-[#7fa8da]", "Funnel fixes"], ["bg-[#257de0]", "Hires"], ["border border-dashed border-[#c24a4b] bg-[#cf6a6b]/10", "No source yet"]] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-4 ${c}`} />{l}</span>)}</p>
            <div aria-hidden className={`${PLAN} mt-2 border-b border-black/10 pb-1.5 text-xs text-ink-2 max-md:hidden`}><span className="col-span-2" /><span>When</span><span className="text-right">Cost a year</span><span className="text-right">ARR in FY27</span></div>
            {sources.map((q) => { const bars = q.g ? flow.find((x) => x.r.g === q.g)!.bars.filter((x) => (x.s.fix ? x.s.on || x.s.adds > 1000 : calendar.some((y) => y.s.id === x.s.id))) : []; const rest = q.g ? calendar.filter((y) => y.s.g === q.g && !bars.some((x) => x.s.id === y.s.id)) : []; return (
              <section key={q.id} aria-label={q.name}>
                <h4 className={`${PLAN} bg-[#f6f7f9] py-2`}><span className="col-span-2 font-semibold max-md:col-span-2">{q.name}</span>
                  <span aria-hidden className="relative block h-6 max-md:order-last max-md:col-span-full max-md:h-4 md:col-span-2">{([[0, q.now, "bg-[#8b9bb0]"], [q.now, q.fix, "bg-[#7fa8da]"], [q.now + q.fix, q.hire, "bg-[#257de0]"], [q.now + q.fix + q.hire, Math.max(0, q.goal - q.now - q.fix - q.hire), "border border-dashed border-[#c24a4b] bg-[#cf6a6b]/10"]] as const).map(([from, v, tone], k) => v > 10_000 && <span key={k} className={`absolute inset-y-0.5 ${tone}`} style={{ left: `${(from / widest) * 100}%`, width: `max(2px, ${(v / widest) * 100}%)` }} />)}</span>
                  <span className="text-right"><strong className="font-semibold">{usd(q.now + q.fix + q.hire)}</strong><span className={`block text-xs font-normal ${q.goal - q.now - q.fix - q.hire > 10_000 ? "text-[#a32020]" : "text-ink-2"}`}>of {usd(q.goal)}</span></span></h4>
                {!q.g ? <p className="px-2 py-2 text-xs text-ink-2">{usd(outlook.losing)} likely lost, {usd(outlook.inSight)} of deals and offers in sight. {toFind > 10_000 ? `${usd(toFind)} has no source yet. ` : ""}<Link className="font-medium text-link hover:underline max-sm:py-1" href="/analysis/retention#bridge">Goals for existing customers →</Link></p> : <ul>
                  {[...bars, ...rest].map(({ s, v }) => { const h = s.hire; const add = s.on ? v : s.adds; return <li key={s.id} className="border-b border-black/[.07]"><label className={`${PLAN} cursor-pointer py-1.5 hover:bg-[#f6f7f9]`}>
                    <input type="checkbox" checked={s.on} disabled={!!h && stuck(h)} onChange={() => (h ? flip(h.id) : toggleFix(s.fix!))} className="size-4 accent-[#257de0]" />
                    <span className="min-w-0"><span className={`font-medium ${s.on ? "" : "text-ink-2"}`}>{h ? `Hire ${hireName(h)}` : `Fix ${s.fix!.name.replace(`${q.g} `, "")}`}</span><span className="block text-xs text-ink-2">{h ? `Pays back in ${monthsText(h.months)} with a full pipeline` : `${s.fix!.from}. ${s.fix!.owner}`}</span></span>
                    <span className="text-xs max-md:col-span-2 max-md:col-start-2 max-md:row-start-2">{h ? h.pays ? <><span className={`font-medium ${inEvery(h) && weekly(h.segment).ready ? "" : "text-[#8a5a00]"}`}>{whenOf(h).replace(/^./, (x) => x.toUpperCase())}</span><span className="block text-ink-2">Full quota from {MONTHS14[Math.min(13, monthAt(h.month) + ASSUMPTIONS.ramp.value[h.segment].length)]} at the earliest</span></> : <><span className="font-medium text-[#a32020]">Hold</span><span className="block text-ink-2">Look again once {trigger(h.segment).full}</span></> : <span className="text-ink-2">Starts now</span>}</span>
                    <span className={`text-right max-md:hidden ${s.on ? "" : "text-ink-2"}`}>{h ? usd(h.cost * LOADED) : ""}</span>
                    <span className={`text-right ${s.on ? "font-medium" : "text-ink-2"}`}>{add > 1000 ? `+${usd(add)}` : "$0"}{!s.on && <span className="block text-xs">if added</span>}{h && <span className="block text-xs font-normal text-ink-2 md:hidden">{usd(h.cost * LOADED)} a year</span>}</span>
                  </label></li>; })}
                </ul>}
              </section>
            ); })}
            {support.length > 0 && <section aria-label="Support hires"><h4 className="bg-[#f6f7f9] px-2 py-2 font-semibold">Support hires</h4>
              {support.map((p) => <div key={p.id} className={`${PLAN} border-b border-black/[.07] py-1.5`}><span /><span className="font-medium">{p.who}</span><span className="text-xs text-ink-2 max-md:col-span-2 max-md:col-start-2 max-md:row-start-2">{p.id === "csm" && csmAt(0) < csms ? <><span className="font-medium text-ink">{csmAt(0) ? `${csmAt(0)} now` : "None now"}; {csms - csmAt(0)} more only as the fixes bring customers.</span> </> : ""}{p.when}</span><span className="text-right max-md:hidden">{usd(p.cost)}</span><span className="text-right text-xs text-ink-2"><span className="max-md:hidden">no ARR of their own</span><span className="md:hidden">{usd(p.cost)} a year</span></span></div>)}
            </section>}
            <div className={`${PLAN} border-t-2 border-ink/70 py-2.5 text-base`}><strong className="col-span-2 font-semibold">The plan lands</strong><span className="text-sm max-md:order-last max-md:col-span-full">{gap > 10_000 ? <span className="font-medium text-[#a32020]">{usd(gap)} of {usd(inputs.targetArr)} has no source yet</span> : "Every dollar has a source"}</span><span className="text-right text-sm max-md:hidden">{usd(hireCost + support.reduce((n, p) => n + p.cost, 0))}</span><strong className="text-right font-semibold">{usd(lands)}</strong></div>
          </div>
        </div>
        <p id="spend" className="mt-2 scroll-mt-20 text-sm"><span className="font-medium">When to pause: </span>{spend}</p>
      </Section>

    </div>
  );
}
