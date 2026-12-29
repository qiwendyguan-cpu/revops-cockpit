"use client";
import { ScrollArea } from "./ScrollArea";
import Link from "next/link";
import { Fragment, useMemo } from "react";
import { pct, ratioX, shortDate, usd } from "@/lib/format";
import {
  evaluateTriggers,
  runPlan,
  scenarioInputs,
  SCENARIOS,
  SEGS,
  type ExistingAe,
  type PlannerInputs,
  type ScenarioName,
  type Seg,
  type TriggerActuals,
  q1WithDelay,
} from "@/lib/planner";
import { segment as segmentButton } from "@/lib/controls";
import { useLiveParams } from "@/lib/useLiveParams";
import { CapacityChart } from "./charts";
import { ASSUMPTIONS, GROSS_MARGIN } from "@/lib/assumptions";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { CellBar, InfoTip, Pill, Section, SimpleTable, SourceNote } from "./ui";

interface Pace {
  pace: number;
  elapsed: number;
  rows: { repId: string; repName: string; segment: string; won: number; quota: number; pace: number }[];
}

type Knob = { key: string; field: keyof PlannerInputs; label: string; min: number; max: number; step: number; fmt: (v: number) => string; /** Where the default comes from, when no FY26 actual exists. */ from?: string; metric?: Parameters<typeof InfoTip>[0]["metric"] };
const KNOBS: Knob[] = [
  { key: "target", field: "targetArr", label: "Target ARR", min: 15e6, max: 25e6, step: 5e5, fmt: (v) => usd(v), from: "Board plan" },
  { key: "nrr", field: "nrr", label: "Net dollar retention", min: 0.95, max: 1.3, step: 0.01, fmt: (v) => pct(v), metric: "nrr" },
  { key: "af", field: "attainmentFactor", label: "Expected attainment", min: 0.6, max: 1, step: 0.01, fmt: (v) => pct(v), metric: "attainmentFactor" },
  { key: "qm", field: "quotaMultiple", label: "Quota-to-OTE ratio", min: 3, max: 6, step: 0.25, fmt: (v) => `${v.toFixed(2)}x`, metric: "quotaMultiple", from: "Current comp plan: 4.00x" },
  { key: "attr", field: "attritionAnnual", label: "AE attrition (annual)", min: 0, max: 0.35, step: 0.01, fmt: (v) => pct(v), from: "Planning assumption" },
  { key: "lag", field: "backfillLagMonths", label: "Backfill lag (months)", min: 1, max: 6, step: 1, fmt: (v) => `${v} mo`, from: "Planning assumption" },
  { key: "start", field: "firstStart", label: "First AE start month", min: 1, max: 6, step: 1, fmt: (v) => ["Jan", "Feb", "Mar", "Apr", "May", "Jun"][v - 1], from: "Planning assumption" },
];

const supportOte = (p: { seHires: number; csmHires: number }) => p.seHires * ASSUMPTIONS.seOte.value + p.csmHires * ASSUMPTIONS.csmOte.value;
const totalOte = (p: { seHires: number; csmHires: number; hireCostOte: number }) => p.hireCostOte + supportOte(p);

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "no more");
const ORDER = ["met", "near", "not met"];

/** Same order as the buttons above; all three fit on a phone. */
const COLS: ScenarioName[] = ["Conservative", "Base", "Stretch"];

export function PlannerApp({ defaults, existing, customers, actuals, fy26NewLogo, winRate: pastWinRate, createdPerWeek, fy26Nrr, segWin }: { /** Past SQO win rate by segment. */ segWin: Record<Seg, number>; /** Net dollar retention over the last 12 months. */ fy26Nrr: number; defaults: PlannerInputs; existing: ExistingAe[]; customers: Record<Seg, number>; actuals: TriggerActuals; pace: Pace; fy26NewLogo: number; winRate: number; /** SQO pipeline created a week, last four weeks. */ createdPerWeek: number }) {
  const { sp, edit } = useLiveParams();
  const scenario = (SCENARIOS as string[]).includes(sp.get("s") ?? "") ? (sp.get("s") as ScenarioName) : "Base";

  const base = useMemo(() => {
    const i: PlannerInputs = { ...defaults };
    for (const k of KNOBS) {
      const v = sp.get(k.key);
      if (v !== null && Number.isFinite(Number(v))) (i[k.field] as number) = Math.min(k.max, Math.max(k.min, Number(v)));
    }
    return i;
  }, [sp, defaults]);

  const plans = useMemo(() => Object.fromEntries(SCENARIOS.map((n) => [n, runPlan(scenarioInputs(base, n), existing, customers)])) as Record<ScenarioName, ReturnType<typeof runPlan>>, [base, existing, customers]);
  const inputs = scenarioInputs(base, scenario);
  const plan = plans[scenario];
  const triggers = evaluateTriggers(actuals);
  const start = useMemo(() => runPlan(scenarioInputs(defaults, scenario), existing, customers), [defaults, scenario, existing, customers]);
  const changed = KNOBS.some((k) => sp.get(k.key) !== null) || sp.get("wr") !== null;

  const set = (key: string, value: string | null) => edit({ [key]: value });

  const sum = (f: (s: (typeof plan.segments)[number]) => number) => plan.segments.reduce((a, s) => a + f(s), 0);

  const fallback: ScenarioName | null = scenario === "Stretch" ? "Base" : scenario === "Base" ? "Conservative" : null;
  // Which driver changes the hiring plan most: one plausible miss on each, everything else held.
  const moves = ([
    ["Attainment 5 pts lower", { attainmentFactor: inputs.attainmentFactor - 0.05 }],
    ["NDR 5 pts lower", { nrr: inputs.nrr - 0.05 }],
    ["Target $1M higher", { targetArr: inputs.targetArr + 1e6 }],
  ] as [string, Partial<PlannerInputs>][])
    .map(([label, patch]) => { const p = runPlan({ ...inputs, ...patch }, existing, customers); return { label, hires: p.totalHires - plan.totalHires, ote: totalOte(p) - totalOte(plan) }; })
    .sort((x, y) => y.ote - x.ote);

  // A late start doesn't change the hires; it costs Q1 capacity.
  const lateCost = plan.totalHires ? plan.segments.reduce((a, s) => a + s.capacityByQuarter[0], 0) - q1WithDelay(plan, inputs, 1) : 0;

  const late = plan.hireBy.length > 0 && daysBetween(SNAPSHOT, plan.hireBy[0].offerBy) < 0;
  // Reqs the Conservative plan needs too are safe to open first; the rest can wait for the signals.
  const safe = (seg: string) => Math.min(plans.Conservative.segments.find((x) => x.segment === seg)?.hires ?? 0, plan.segments.find((x) => x.segment === seg)?.hires ?? 0);
  const firm = scenario === "Conservative" ? [] : plan.segments.filter((x) => safe(x.segment) > 0).map((x) => `${safe(x.segment)} ${x.segment}`);
  const gated = scenario === "Conservative" ? [] : plan.segments.filter((x) => x.hires > safe(x.segment)).map((x) => `${x.hires - safe(x.segment)} ${x.segment}`);
  const firmCount = firm.length ? plan.segments.reduce((a, x) => a + safe(x.segment), 0) : 0;
  const firmOte = firm.length ? plan.segments.reduce((a, x) => a + safe(x.segment) * inputs.ote[x.segment], 0) : 0;
  // AE pay that lands in FY27: each hire counts from its start month; gated offers start about half a month later.
  const inYear = plan.hireBy.reduce((a, h) => a + h.count * inputs.ote[h.segment] * ((12 - (Number(h.startDate.slice(5, 7)) - 1)) / 12), 0);
  // Offers that wait for the month-end signal check start later than the plan's month.
  const monthEnd = new Date(Date.UTC(Number(SNAPSHOT.slice(0, 4)), Number(SNAPSHOT.slice(5, 7)), 0));
  const held = firm.length && gated.length ? shortDate(monthEnd.toISOString().slice(0, 10)).split(",")[0] : null;
  const winRate = Math.min(0.5, Math.max(0.15, Number(sp.get("wr") ?? pastWinRate) || pastWinRate));
  // Each segment needs pipeline at its own win rate; the slider moves all three by the same points.
  const shift = winRate - pastWinRate;
  const pipeNeed = (p: typeof plan) => { const q = p.segments.reduce((a, x) => a + x.quotaNeeded, 0) || 1; return p.segments.reduce((a, x) => a + ((x.quotaNeeded / q) * p.newLogoNeeded) / Math.max(0.05, segWin[x.segment] + shift), 0); };
  const rates = SEGS.map((x) => `${x} ${pct(Math.max(0.05, segWin[x] + shift))}`).join(", ");
  const weeklyNeed = pipeNeed(plan) / 52;


  const newArr = sum((s) => s.capacity - s.existingCapacity) * inputs.attainmentFactor;
  const capData = [0, 1, 2, 3].map((q) => {
    const existingCap = plan.segments.reduce((a, s) => a + s.existingByQuarter[q], 0);
    const total = plan.segments.reduce((a, s) => a + s.capacityByQuarter[q], 0);
    return { label: `Q${q + 1} FY27`, existing: existingCap, hires: total - existingCap, needed: plan.quotaToAllocate / 4 };
  });

  return (
    <div className="space-y-4">
      {/* 1. The answer: who to hire, by when, at what cost, beside the drivers that change it */}
      <div className="grid gap-4 lg:grid-cols-3">
      <div className="grid lg:col-span-2">
      <Section
        title={plan.totalHires === 0 ? `Today's AEs cover the target: no AE hires${plan.seHires + plan.csmHires ? `, ${plan.seHires} SE${plan.seHires === 1 ? "" : "s"} and ${plan.csmHires} CSM${plan.csmHires === 1 ? "" : "s"}` : ""}` : `${scenario} plan: hire ${plan.totalHires} AE${plan.totalHires === 1 ? "" : "s"}, ${plan.seHires} SE${plan.seHires === 1 ? "" : "s"} and ${plan.csmHires} CSM${plan.csmHires === 1 ? "" : "s"}`}
        subtitle={`${plan.totalHires ? `Offers go out ${ASSUMPTIONS.offerLeadDays.value} days before each start month. ` : ""}The plan needs ${usd(plan.newLogoNeeded)} of new-logo ARR, ${ratioX(plan.newLogoNeeded / Math.max(1, fy26NewLogo), 1)} FY26's annualized ${usd(fy26NewLogo)}.`}
        takeaway={`Do: ${scenario === "Base" || (firm.length && gated.length) ? "" : `only if we switch to ${scenario}, `}${late ? "plan on a February start, as the first offer date has passed, and get" : "get"} CFO approval for ${firm.length && gated.length ? `${firmCount} AE offers (${firm.join(", ")}; ${usd(firmOte)} of OTE) that every scenario needs,` : `${usd(totalOte(plan))} of new OTE${plan.totalHires ? "" : ` for ${plan.seHires} SE${plan.seHires === 1 ? "" : "s"} and ${plan.csmHires} CSM${plan.csmHires === 1 ? "" : "s"}`}`}${plan.hireBy.length && !late ? ` by ${new Date(Date.parse(plan.hireBy[0].offerBy)).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })}` : ""}.${firm.length && gated.length ? `\nOn ${held}: decide the other ${plan.totalHires - firmCount === 1 ? "AE" : `${plan.totalHires - firmCount} AEs`}${plan.seHires ? ` and the SE${plan.seHires === 1 ? "" : "s"}` : ""}. Go if ${scenario === "Stretch" ? `Q4 is heading for ${pct(ASSUMPTIONS.triggers.value.projectedAttainmentAbove)} of quota or coverage reaches ${ASSUMPTIONS.triggers.value.coverageAbove}x` : `ENT win rate is at least ${pct(ASSUMPTIONS.triggers.value.entWinRateBelow)} and coverage ${ASSUMPTIONS.triggers.value.coverageBelow}x`}.${plan.csmHires ? `\nCSMs: hire each one as customers pass ${SEGS.map((x) => `${inputs.logosPerCsm[x]} ${x}`).join(", ").replace(/, ([^,]*)$/, " or $1")} per CSM.` : ""}` : ""} Owner: the CRO, with the CFO.`}
        actions={
          <div role="group" aria-label="Scenario" className="flex gap-1.5 text-xs">
            {SCENARIOS.map((n) => (
              <button key={n} type="button" aria-pressed={scenario === n} onClick={() => set("s", n === "Base" ? null : n)} className={segmentButton(scenario === n)}>
                {n}
              </button>
            ))}
          </div>
        }
      >
        {changed && (
          <p aria-live="polite" className="tabular mb-3 text-sm">
            <span className="font-medium">Against the default drivers: </span>
            {plan.totalHires === start.totalHires && Math.abs(totalOte(plan) - totalOte(start)) < 1 ? "no change in hires or OTE." : `${signed(plan.totalHires - start.totalHires)} AE${Math.abs(plan.totalHires - start.totalHires) === 1 ? "" : "s"}, ${totalOte(plan) < totalOte(start) ? "−" : "+"}${usd(Math.abs(totalOte(plan) - totalOte(start)))} of OTE.`}
            {base.quotaMultiple !== defaults.quotaMultiple && <> <Link className="font-medium text-link hover:underline" href={`/comp?qm=${base.quotaMultiple}`}>See AE pay at {base.quotaMultiple.toFixed(2)}x →</Link></>}
          </p>
        )}
        <SimpleTable
          rightFrom={1}
          phoneHide={[2, 3, 5]}
          head={["Segment", "Hires", "Quota needed", { label: "Covered today", metric: "capacityToday" }, "Gap", "Start (offers out)"]}
          rows={[...plan.segments.map((s) => [
            <span key="s">{s.segment}<span className="block text-xs text-ink-2">{usd(inputs.ote[s.segment] * inputs.quotaMultiple)} quota per AE</span>{s.hires > 0 && <span className="block text-xs text-ink-2 sm:hidden">{held ? (safe(s.segment) ? (safe(s.segment) < s.hires ? `${safe(s.segment)} now, ${s.hires - safe(s.segment)} after ${held}` : "offers now") : `offers after ${held}`) : "offers now"}</span>}</span>,
            <strong key="h">{s.hires}</strong>,
            usd(s.quotaNeeded),
            usd(s.existingCapacity),
            usd(Math.max(0, s.quotaNeeded - s.existingCapacity)),
            (() => {
              const starts = plan.hireBy.filter((h) => h.segment === s.segment);
              if (!starts.length) return "–";
              const now = safe(s.segment);
              return (
                <span key="m" className="inline-block max-w-[132px] whitespace-normal">
                  {starts.map((h) => h.count === s.hires ? `${held && !now ? "mid-" : ""}${h.month}` : `${h.count} in ${h.month.slice(0, 3)}`).join(", ")}
                  <span className="block text-xs text-ink-2">{held && now < s.hires ? (now ? `${now} now, ${s.hires - now} after ${held}` : `after ${held}`) : `offers by ${shortDate(starts[0].offerBy).split(",")[0]}`}</span>
                </span>
              );
            })(),
          ]), [
            <strong key="t">All AEs</strong>,
            <strong key="h">{plan.totalHires}</strong>,
            <strong key="q">{usd(sum((s) => s.quotaNeeded))}</strong>,
            <strong key="c">{usd(sum((s) => s.existingCapacity))}</strong>,
            <strong key="g">{usd(sum((s) => Math.max(0, s.quotaNeeded - s.existingCapacity)))}</strong>,
            "",
          ], ...([["SEs", plan.seHires, plan.seNeeded, inputs.currentSes], ["CSMs", plan.csmHires, plan.csmNeeded, inputs.currentCsms]] as const).filter(([, n]) => n > 0).map(([name, n, need, have]) => [
            <span key="s">{name}<span className="block text-xs text-ink-2 sm:hidden">need {need}, have {have}</span></span>,
            <strong key="h">{n}</strong>,
            `${need} ${name}`,
            `${have} ${name}`,
            `${n} ${n === 1 ? name.slice(0, -1) : name}`,
            held ? <span key="m" className="text-xs text-ink-2">{name === "CSMs" ? "as customers grow" : `after ${held}`}</span> : <span key="m" className="text-xs text-ink-2">with this approval</span>,
          ])]}
        />
        {totalOte(plan) > 0 && (
          <dl className="mt-4 grid gap-x-4 border-t border-[#e4e6ea] pt-4 text-sm sm:grid-cols-[160px_1fr] sm:gap-y-2 max-sm:[&>dd]:mt-0.5 max-sm:[&>dt:not(:first-child)]:mt-3">
            <dt className="font-medium">What it costs</dt>
            <dd>{usd(totalOte(plan))} of OTE a year, {usd(totalOte(plan) * 1.25)} fully loaded.{plan.totalHires > 0 && ` AEs are ${usd(plan.hireCostOte)} of it, ${usd(inYear) === usd(plan.hireCostOte) ? "all" : usd(inYear)} in FY27.`}</dd>
            {newArr > 0 && (
              <>
                <dt className="font-medium">What it buys</dt>
                <dd>About {usd(newArr)} of new ARR, which pays back these hires&apos; own cost in {Math.ceil((totalOte(plan) * 1.25) / ((newArr * GROSS_MARGIN) / 12))} months at {pct(GROSS_MARGIN)} gross margin.</dd>
              </>
            )}
            {plan.totalHires > 0 && (
              <>
                <dt className="font-medium">Without the hires</dt>
                <dd>About {usd(sum((s) => Math.max(0, s.quotaNeeded - s.existingCapacity)) * inputs.attainmentFactor)} of new-logo ARR at risk: today&apos;s AEs would have to average {pct(plan.newLogoNeeded / Math.max(1, sum((x) => x.existingCapacity)))} of quota, not {pct(inputs.attainmentFactor)}.</dd>
              </>
            )}
            {plan.totalHires > 0 && fallback && (
              <>
                <dt className="font-medium">If the CFO says no</dt>
                <dd>Fall back to {fallback}: {plans[fallback].totalHires} AEs, {usd(totalOte(plans[fallback]))} of OTE. The target drops from {usd(inputs.targetArr)} to {usd(scenarioInputs(base, fallback).targetArr)} of ARR.</dd>
              </>
            )}
          </dl>
        )}
            <div className="mt-4 border-t border-[#e4e6ea] pt-4">
              <h3 className="text-sm font-semibold">What moves the plan most</h3>
              <dl className="tabular mt-1 divide-y divide-black/5 text-sm">
                {moves.map((m) => (
                  <div key={m.label} className="flex justify-between gap-3 py-1.5">
                    <dt>{m.label}</dt>
                    <dd className="whitespace-nowrap text-right">{m.hires === 0 ? "No change" : `${signed(m.hires)} AE${Math.abs(m.hires) === 1 ? "" : "s"}`}{Math.abs(m.ote) >= 1 && <span className="text-xs text-ink-2">{m.hires === 0 ? "" : ", "}{m.ote < 0 ? "−" : "+"}{usd(Math.abs(m.ote))} OTE</span>}</dd>
                  </div>
                ))}
                {lateCost > 0 && (
                  <div className="flex justify-between gap-3 py-1.5">
                    <dt>Hires a month late</dt>
                    <dd className="whitespace-nowrap text-right">−{usd(lateCost)}<span className="text-xs text-ink-2"> Q1 capacity</span></dd>
                  </div>
                )}
              </dl>
            </div>
      </Section>
      </div>
        <div className="grid lg:self-start">
        <Section title="Drivers" subtitle={scenario === "Base" ? "All three scenarios follow these." : `${scenario} shifts these Base values.`}>
          <div className="space-y-4">
            <div className="space-y-4">
            {/* On a phone the plan is a screen away, so its answer follows the sliders. */}
            <p aria-live="polite" className="tabular sticky top-14 z-10 -mx-5 border-b border-black/10 bg-white px-5 py-2 text-sm font-medium lg:hidden">{scenario}: {plan.totalHires} AEs, {plan.seHires} SEs, {plan.csmHires} CSMs</p>
            {KNOBS.map((k) => {
              const v = base[k.field] as number;
              const id = `knob-${k.key}`;
              return (
                <div key={k.key}>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={id} className="font-medium">
                      {k.label}
                      {k.metric && <InfoTip metric={k.metric} />}
                    </label>
                    <span className="tabular">{k.fmt(v)}{scenario !== "Base" && k.fmt(inputs[k.field] as number) !== k.fmt(v) && <span className="text-ink-2"> · {scenario} {k.fmt(inputs[k.field] as number)}</span>}</span>
                  </div>
                  <input id={id} type="range" min={k.min} max={k.max} step={k.step} value={v} aria-valuetext={k.fmt(v)} onChange={(e) => set(k.key, e.target.value)} className="mt-1 w-full accent-[#257de0]" />
                  <p className="text-xs text-ink-2">{k.key === "nrr" ? <>Last 12 months: {pct(fy26Nrr)}, from a small base (<Link className="text-link hover:underline" href="/analysis/retention#bridge">source</Link>)</> : k.key === "af" ? <>FY26 actual, ramped AEs: {pct(actuals.ytdAttainmentPace)} (<Link className="text-link hover:underline" href="/analysis/reps#attainment">source</Link>)</> : k.from}</p>
                </div>
              );
            })}
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="knob-wr" className="font-medium">Win rate<InfoTip metric="winRate" /></label>
                <span className="tabular">{pct(winRate)}</span>
              </div>
              <input id="knob-wr" type="range" min={0.15} max={0.5} step={0.01} value={winRate} aria-valuetext={pct(winRate)} onChange={(e) => set("wr", e.target.value)} className="mt-1 w-full accent-[#257de0]" />
              <p className="text-xs text-ink-2">Past win rate: {pct(pastWinRate)} (<Link className="text-link hover:underline" href="/analysis/funnel">source</Link>). Moves every segment&apos;s rate by the same points; changes the pipeline needed, not the hires.</p>
            </div>
            </div>
            {changed && (
              <button type="button" onClick={() => edit({ ...Object.fromEntries(KNOBS.map((k) => [k.key, null])), wr: null })} className="text-xs font-medium text-link hover:underline">
                Reset drivers to data defaults
              </button>
            )}
            <p className="relative z-20 border-t border-[#e4e6ea] bg-white pt-4 text-xs text-ink-2"><span className="font-medium text-ink">Fixed: </span>full quota from month 4 (ENT month 5); 1 SE per {inputs.aesPerSe} MM and ENT AEs; {SEGS.map((x) => `${inputs.logosPerCsm[x]} ${x}`).join(", ")} customers per CSM; loaded cost 1.25x OTE; {pct(GROSS_MARGIN)} gross margin.</p>
          </div>
        </Section>
        </div>
      </div>

      {/* 2. How the plan adds up */}
      <Section
        title={`${usd(plan.newLogoNeeded)} must come from new logos; ${plan.feasible ? plan.totalHires && capData.some((d) => d.existing + d.hires < d.needed - 1000) ? "capacity covers it once hires ramp" : plan.totalHires ? "capacity covers it all year" : "today's capacity covers it" : "hiring can't close the gap at this pace"}`}
        subtitle={`At segment win rates (${rates}) the plan needs ${usd(weeklyNeed)} of new qualified pipeline a week, against ${usd(createdPerWeek)} now.`}
        takeaway={weeklyNeed > createdPerWeek ? `Do: agree who adds the missing ${usd(weeklyNeed - createdPerWeek)} of qualified pipeline a week, split across AE outbound, SDRs and partners.${capData[0].existing + capData[0].hires < capData[0].needed - 1000 ? ` Move ${usd(capData[0].needed - capData[0].existing - capData[0].hires)} of Q1 target into later quarters, as new hires are still ramping.` : ""} Owner: Lena Park, Sam Ortiz and Grace Liu, with Ben Carter (SDRs) and Nadia Reyes (partners), by December 1.` : undefined}
      >
        <h3 className="text-sm font-semibold">Quota capacity by quarter vs quota needed</h3>
        <CapacityChart label="Quota capacity by quarter against quota needed" data={capData} />
        <SourceNote>Existing customers grow to {usd(plan.fromExisting)} at {pct(inputs.nrr)} net dollar retention. Quota assigned is {ratioX(plan.overallocation, 2)} the new-logo target, because we expect {pct(inputs.attainmentFactor)} attainment.</SourceNote>
      </Section>

      {/* 3. Scenarios and drivers */}
          <Section title={plans.Stretch.totalHires === 0 ? "No scenario needs new AEs at this target" : `Stretch needs ${plans.Stretch.totalHires} AEs, Base ${plans.Base.totalHires} and Conservative ${plans.Conservative.totalHires}`} takeaway={held && triggers.some((t) => t.status === "near") ? `Do: check the close switch signals on ${held} before releasing the other offers. Owner: RevOps with the CFO.` : undefined}>
            <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
            <div>
            <ScrollArea label="Scenarios">
              <table data-pad className="tabular w-full text-[13px] sm:text-sm">
                <thead className="border-b border-black/10">
                  <tr>
                    <th scope="col" className="py-2 pr-1 sm:pr-3 text-left text-xs font-medium text-ink-2">Scenario</th>
                    {COLS.map((n) => (
                      <th key={n} scope="col" className={`px-1 py-2 sm:px-3 text-right text-xs font-medium ${n === scenario ? "bg-[#257de0]/10 text-ink" : "text-ink-2"}`}>
                        {n}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["AE hires", (n: ScenarioName) => plans[n].totalHires, (v: number) => String(v)],
                      ["SE hires", (n: ScenarioName) => plans[n].seHires, (v: number) => String(v)],
                      ["CSM hires", (n: ScenarioName) => plans[n].csmHires, (v: number) => String(v)],
                      ["Fully loaded cost a year", (n: ScenarioName) => totalOte(plans[n]) * 1.25, (v: number) => usd(v)],
                      ["Hire payback, months", (n: ScenarioName) => { const gain = plans[n].segments.reduce((a, x) => a + x.capacity - x.existingCapacity, 0) * scenarioInputs(base, n).attainmentFactor; return gain > 0 ? Math.ceil((totalOte(plans[n]) * 1.25) / ((gain * GROSS_MARGIN) / 12)) : 0; }, (v: number) => (v ? String(v) : "–")],
                      ["New-logo ARR needed", (n: ScenarioName) => plans[n].newLogoNeeded, (v: number) => usd(v)],
                      ["Qualified pipeline needed", (n: ScenarioName) => pipeNeed(plans[n]), (v: number) => usd(v)],
                      ["Target ARR", (n: ScenarioName) => scenarioInputs(base, n).targetArr, (v: number) => usd(v)],
                      ["Net dollar retention", (n: ScenarioName) => scenarioInputs(base, n).nrr, (v: number) => pct(v)],
                      ["Expected attainment", (n: ScenarioName) => scenarioInputs(base, n).attainmentFactor, (v: number) => pct(v)],
                      ["AE attrition", (n: ScenarioName) => scenarioInputs(base, n).attritionAnnual, (v: number) => pct(v)],
                    ] as [string, (n: ScenarioName) => number, (v: number) => string][]
                  ).map(([label, f, fmt], k) => (
                    <Fragment key={label}>
                      {(k === 0 || k === 7) && (
                        <tr>
                          <th scope="colgroup" className="pb-1 pt-3 text-left text-xs font-medium text-ink-2">{k === 0 ? "Results" : "Assumptions"}</th>
                          {COLS.map((n) => <td key={n} className={n === scenario ? "bg-[#257de0]/10" : ""} />)}
                        </tr>
                      )}
                    <tr className="border-b border-black/5">
                      <td className="h-9 py-1 pr-1 sm:pr-3">{label}</td>
                      {COLS.map((n) => (
                        <td key={n} className={`h-9 px-1 py-1 sm:px-3 text-right ${n === scenario ? "bg-[#257de0]/10 font-semibold" : ""}`}>
                          <span className="sm:hidden">{fmt(f(n)).replace(/(\.\d)\dM$/, "$1M")}</span><span className="hidden sm:inline">{fmt(f(n))}</span>
                        </td>
                      ))}
                    </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
            <p className="mt-2 text-xs text-ink-2">Hire payback counts the new hires&apos; cost only. Qualified pipeline needed = each segment&apos;s new-logo ARR ÷ its win rate.</p>
            </div>
            <div>
            <h3 className="text-sm font-semibold">
              {(() => {
                const met = triggers.filter((t) => t.status === "met");
                const near = triggers.filter((t) => t.status === "near");
                return met.length ? `Switch signal fired: ${met.map((t) => t.label).join(", ")}` : near.length ? `Stay on Base for now; ${near.length} switch signal${near.length === 1 ? " is" : "s are"} close` : "Stay on Base: no switch signal is close";
              })()}
            </h3>
            <p className="mt-0.5 text-xs text-ink-2">Closest first, checked at each month-end.</p>
            <ScrollArea label="Switch signals" className="mt-2">
              <table className="tabular w-full text-sm">
                <thead className="border-b border-black/10">
                  <tr>
                    <th scope="col" className="px-2 py-2 sm:px-3 text-left text-xs font-medium text-ink-2">Move to</th>
                    <th scope="col" className="px-2 py-2 sm:px-3 text-right text-xs font-medium text-ink-2">Today <span className="max-sm:block">(line = switch point)</span></th>
                    <th scope="col" className="hidden px-2 py-2 text-right text-xs font-medium text-ink-2 sm:table-cell sm:px-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...triggers].sort((x, y) => ORDER.indexOf(x.status) - ORDER.indexOf(y.status)).map((t) => {
                    const f = (v: number) => (t.format === "pct" ? pct(v) : ratioX(v));
                    // How far today is from firing, in the unit of the signal.
                    const gap = (x: typeof t) => { const d = Math.abs(x.actual - x.threshold); const n = x.format === "pct" ? `${Math.round(d * 100)} ${Math.round(d * 100) === 1 ? "pt" : "pts"}` : ratioX(d); return x.status === "met" ? "fired" : `${n} ${x.direction === "below" ? "above" : "below"}`; };
                    const status = (x: typeof t) => <Pill tone={x.status === "met" ? (x.scenario === "Conservative" ? "bad" : "good") : x.status === "near" ? "warn" : "neutral"}>{x.status === "met" ? "Triggered" : x.status === "near" ? "Within 10%" : "Not triggered"}</Pill>;
                    return (
                      <tr key={t.scenario + t.label} className="border-b border-black/5">
                        <td className="h-9 px-2 py-1 sm:px-3">{t.scenario}<span className="block text-xs text-ink-2">if <Link className="!inline text-link hover:underline" href={/coverage|win rate/i.test(t.label) ? "/pipeline#coverage" : /partner/i.test(t.label) ? "/analysis/funnel" : /pace|FY26/i.test(t.label) ? "/analysis/reps#attainment" : "/pipeline#forecast"}>{t.label}</Link> {t.direction === "below" ? "<" : "≥"} {f(t.threshold)}</span><span className="mt-1 block sm:hidden">{status(t)}</span></td>
                        <td className="h-9 px-2 py-1 sm:px-3 text-right"><CellBar value={t.actual} max={t.threshold * 1.5} target={t.threshold} text={f(t.actual)} /><span className="block text-xs text-ink-2">{gap(t)}</span></td>
                        <td className="hidden h-9 px-2 py-1 text-right sm:table-cell sm:px-3">{status(t)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollArea>
            </div>
            </div>
          </Section>
    </div>
  );
}
