"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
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
} from "@/lib/planner";
import { segment as segmentButton } from "@/lib/controls";
import { CapacityChart } from "./charts";
import { ASSUMPTIONS } from "@/lib/assumptions";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { InfoTip, Pill, Section, SimpleTable, SourceNote } from "./ui";

interface Pace {
  pace: number;
  elapsed: number;
  rows: { repId: string; repName: string; segment: string; won: number; quota: number; pace: number }[];
}

type Knob = { key: string; field: keyof PlannerInputs; label: string; min: number; max: number; step: number; fmt: (v: number) => string; metric?: Parameters<typeof InfoTip>[0]["metric"] };
const KNOBS: Knob[] = [
  { key: "target", field: "targetArr", label: "Target ARR", min: 15e6, max: 25e6, step: 5e5, fmt: (v) => usd(v) },
  { key: "nrr", field: "nrr", label: "Net dollar retention", min: 0.95, max: 1.3, step: 0.01, fmt: (v) => pct(v), metric: "nrr" },
  { key: "grr", field: "grr", label: "Gross retention", min: 0.75, max: 0.98, step: 0.01, fmt: (v) => pct(v), metric: "grr" },
  { key: "af", field: "attainmentFactor", label: "Expected attainment", min: 0.6, max: 1, step: 0.01, fmt: (v) => pct(v), metric: "attainmentFactor" },
  { key: "qm", field: "quotaMultiple", label: "Quota ÷ OTE", min: 3, max: 6, step: 0.25, fmt: (v) => `${v.toFixed(2)}x`, metric: "quotaMultiple" },
  { key: "attr", field: "attritionAnnual", label: "AE attrition (annual)", min: 0, max: 0.35, step: 0.01, fmt: (v) => pct(v) },
  { key: "lag", field: "backfillLagMonths", label: "Backfill lag (months)", min: 1, max: 6, step: 1, fmt: (v) => `${v} mo` },
];

const supportOte = (p: { seHires: number; csmHires: number }) => p.seHires * ASSUMPTIONS.seOte.value + p.csmHires * ASSUMPTIONS.csmOte.value;
const totalOte = (p: { seHires: number; csmHires: number; hireCostOte: number }) => p.hireCostOte + supportOte(p);

/** The recommended plan first, so it stays visible on a phone. */
const COLS: ScenarioName[] = ["Base", "Conservative", "Stretch"];

export function PlannerApp({ defaults, existing, customers, actuals, pace, fy26NewLogo, winRate }: { defaults: PlannerInputs; existing: ExistingAe[]; customers: Record<Seg, number>; actuals: TriggerActuals; pace: Pace; fy26NewLogo: number; winRate: number }) {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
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
  const changed = KNOBS.some((k) => sp.get(k.key) !== null);

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (value === null) next.delete(key);
    else next.set(key, value);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };

  const capData = [0, 1, 2, 3].map((q) => {
    const existingCap = plan.segments.reduce((a, s) => a + s.existingByQuarter[q], 0);
    const total = plan.segments.reduce((a, s) => a + s.capacityByQuarter[q], 0);
    return { label: `Q${q + 1} FY27`, existing: existingCap, hires: total - existingCap, needed: plan.quotaToAllocate / 4 };
  });

  return (
    <div className="space-y-4">
      {/* 1. The answer: who to hire, by when, at what cost */}
      <Section
        title={plan.totalHires === 0 ? "Today's AEs cover the target; no AE hires needed" : `${scenario} plan: hire ${plan.totalHires} AE${plan.totalHires === 1 ? "" : "s"}, ${plan.seHires} SE${plan.seHires === 1 ? "" : "s"} and ${plan.csmHires} CSM${plan.csmHires === 1 ? "" : "s"}`}
        subtitle={`Each AE starts in the month shown; offers go out ${ASSUMPTIONS.offerLeadDays.value} days earlier. The plan needs ${usd(plan.newLogoNeeded)} of new-logo ARR, ${ratioX(plan.newLogoNeeded / Math.max(1, fy26NewLogo), 1)} FY26's annualized ${usd(fy26NewLogo)}.`}
        takeaway={`Do: ${(() => {
          const days = plan.hireBy.length ? daysBetween(SNAPSHOT, plan.hireBy[0].offerBy) : null;
          return days === null ? "" : days < 0 ? "plan on a February start, as the first offer date has passed, and " : days <= 14 ? `open the reqs this week, as the first offers are due in ${days} day${days === 1 ? "" : "s"}, and ` : "";
        })()}ask the CFO for ${usd(totalOte(plan))} of new OTE: ${plan.totalHires ? `${usd(plan.hireCostOte)} for AEs and ` : ""}${usd(supportOte(plan))} for SEs and CSMs${plan.hireBy.length ? `. Owner: the CRO, approved before the first offers go out on ${shortDate(plan.hireBy[0].offerBy)}` : ""}.`}
        actions={
          <div role="tablist" aria-label="Scenario" className="flex gap-1 text-xs">
            {SCENARIOS.map((n) => (
              <button key={n} role="tab" aria-selected={scenario === n} onClick={() => set("s", n === "Base" ? null : n)} className={segmentButton(scenario === n)}>
                {n}
              </button>
            ))}
          </div>
        }
      >
        <SimpleTable
          rightFrom={1}
          head={["Segment", "AE hires", "Offer by", "Start", { label: "Quota needed", metric: "quota" }, { label: "Today's AEs cover", metric: "capacityToday" }]}
          rows={[...plan.segments.map((s) => [
            s.segment,
            <strong key="h">{s.hires}</strong>,
            plan.hireBy.filter((h) => h.segment === s.segment).map((h) => shortDate(h.offerBy)).join(", ") || "–",
            plan.hireBy.filter((h) => h.segment === s.segment).map((h) => (h.count === s.hires ? h.month : `${h.count} in ${h.month}`)).join(", ") || "–",
            usd(s.quotaNeeded),
            usd(s.existingCapacity),
          ]), [
            <strong key="t">Total</strong>,
            <strong key="h">{plan.totalHires}</strong>,
            "",
            "",
            <strong key="q">{usd(plan.segments.reduce((a, s) => a + s.quotaNeeded, 0))}</strong>,
            <strong key="c">{usd(plan.segments.reduce((a, s) => a + s.existingCapacity, 0))}</strong>,
          ]]}
        />
        {plan.totalHires > 0 && <p className="mt-3 text-sm"><span className="font-medium">Without these hires: </span>today&apos;s AEs cover {usd(plan.segments.reduce((a, s) => a + s.existingCapacity, 0))} of the {usd(plan.segments.reduce((a, s) => a + s.quotaNeeded, 0))} of quota needed.</p>}
        {scenario === "Base" && plan.totalHires > 0 && <p className="mt-1 text-sm"><span className="font-medium">If the CFO says no: </span>the Conservative plan is {plans.Conservative.totalHires} AEs and {usd(totalOte(plans.Conservative))} of OTE.</p>}
        <SourceNote>
          OTE assumed at {usd(ASSUMPTIONS.seOte.value)} per SE and {usd(ASSUMPTIONS.csmOte.value)} per CSM. SEs at 1 per {inputs.aesPerSe} MM/ENT AEs ({plan.seNeeded} needed, {inputs.currentSes} today). CSMs by book size: {SEGS.map((s) => `${s} ${inputs.logosPerCsm[s]} logos`).join(", ")} per CSM ({plan.csmNeeded} needed, {inputs.currentCsms} today).
        </SourceNote>
      </Section>

      {/* 2. How the plan adds up */}
      <Section
        title={`${usd(plan.newLogoNeeded)} must come from new logos; ${plan.feasible ? plan.totalHires ? "capacity covers it once hires ramp" : "today's capacity covers it" : "hiring can't close the gap at this pace"}`}
        subtitle={`Existing customers carry ${usd(inputs.startArr)} to ${usd(plan.fromExisting)} at ${pct(inputs.nrr)} NRR. We assign ${ratioX(plan.overallocation, 2)} the target because reps typically land at ${pct(inputs.attainmentFactor)}. New hires carry no quota for two months (three in ENT).`}
      >
        <h3 className="text-sm font-medium">Quota capacity by quarter vs quota needed</h3>
        <CapacityChart label="Quota capacity by quarter against quota needed" data={capData} />
      </Section>

      {/* 3. Scenarios and drivers */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Drivers" subtitle="Changes apply to all three scenarios.">
          <div className="space-y-4">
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
                    <span className="tabular">{k.fmt(v)}</span>
                  </div>
                  <input id={id} type="range" min={k.min} max={k.max} step={k.step} value={v} onChange={(e) => set(k.key, e.target.value)} className="mt-1 w-full accent-[#257de0]" />
                </div>
              );
            })}
            {changed && (
              <button type="button" onClick={() => router.replace(path + (scenario !== "Base" ? `?s=${scenario}` : ""), { scroll: false })} className="text-xs font-medium text-link hover:underline">
                Reset drivers to data defaults
              </button>
            )}
          </div>
          <p className="mt-5 border-t border-black/10 pt-3 text-xs text-ink-2">
            Defaults come from the data (ARR, ACV, OTE, expected attainment {pct(defaults.attainmentFactor)} from {pace.rows.length} ramped AEs). The rest are planning assumptions.
          </p>
        </Section>

        <div className="lg:col-span-2">
          <Section title="Base, Conservative and Stretch, and when to switch">
            <div className="overflow-x-auto">
              <table className="tabular w-full text-[13px] sm:text-sm">
                <thead className="border-b border-black/10">
                  <tr>
                    <th scope="col" className="px-1 py-2 sm:px-3 text-left text-xs font-medium text-ink-2">Driver / output</th>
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
                      ["Target ARR", (n: ScenarioName) => scenarioInputs(base, n).targetArr, (v: number) => usd(v)],
                      ["Net dollar retention", (n: ScenarioName) => scenarioInputs(base, n).nrr, (v: number) => pct(v)],
                      ["Expected attainment", (n: ScenarioName) => scenarioInputs(base, n).attainmentFactor, (v: number) => pct(v)],
                      ["AE attrition", (n: ScenarioName) => scenarioInputs(base, n).attritionAnnual, (v: number) => pct(v)],
                      ["New-logo ARR needed", (n: ScenarioName) => plans[n].newLogoNeeded, (v: number) => usd(v)],
                      ["SQO pipeline needed", (n: ScenarioName) => plans[n].newLogoNeeded / winRate, (v: number) => usd(v)],
                      ["AE hires", (n: ScenarioName) => plans[n].totalHires, (v: number) => String(v)],
                      ["SE hires", (n: ScenarioName) => plans[n].seHires, (v: number) => String(v)],
                      ["CSM hires", (n: ScenarioName) => plans[n].csmHires, (v: number) => String(v)],
                      ["New AE OTE", (n: ScenarioName) => plans[n].hireCostOte, (v: number) => usd(v)],
                      ["New SE + CSM OTE", (n: ScenarioName) => supportOte(plans[n]), (v: number) => usd(v)],
                      ["Total new OTE", (n: ScenarioName) => totalOte(plans[n]), (v: number) => usd(v)],
                    ] as [string, (n: ScenarioName) => number, (v: number) => string][]
                  ).map(([label, f, fmt], k) => (
                    <tr key={label} className={`border-b border-black/5 ${k === 4 ? "border-t border-black/15" : ""}`}>
                      <td className="h-9 px-1 py-1 sm:px-3">{label}</td>
                      {COLS.map((n) => (
                        <td key={n} className={`h-9 px-1 py-1 sm:px-3 text-right ${n === scenario ? "bg-[#257de0]/10 font-semibold" : ""}`}>
                          {fmt(f(n))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-ink-2">SQO pipeline needed = new-logo ARR ÷ the past win rate of {pct(winRate)}.</p>
            <h3 className="mt-6 text-sm font-medium">
              {(() => {
                const met = triggers.filter((t) => t.status === "met");
                const near = triggers.filter((t) => t.status === "near");
                return met.length ? `Switch signal fired: ${met.map((t) => t.label).join(", ")}` : near.length ? `Stay on Base for now; ${near.length} switch signal${near.length === 1 ? " is" : "s are"} close` : "Stay on Base: no switch signal is close";
              })()}
            </h3>
            <p className="mt-0.5 text-xs text-ink-2">Switch triggers agreed before the year starts; only those fired or within 10% are listed.</p>
            <div className="mt-2 overflow-x-auto">
              <table className="tabular w-full text-sm">
                <thead className="border-b border-black/10">
                  <tr>
                    <th scope="col" className="px-2 py-2 sm:px-3 text-left text-xs font-medium text-ink-2">Move to</th>
                    <th scope="col" className="px-2 py-2 sm:px-3 text-right text-xs font-medium text-ink-2">Today</th>
                    <th scope="col" className="px-2 py-2 sm:px-3 text-right text-xs font-medium text-ink-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {triggers.filter((t) => t.status !== "not met").map((t) => {
                    const f = (v: number) => (t.format === "pct" ? pct(v) : ratioX(v));
                    return (
                      <tr key={t.scenario + t.label} className="border-b border-black/5">
                        <td className="h-9 px-2 py-1 sm:px-3">{t.scenario}<span className="block text-xs text-ink-2">if {t.label} {t.direction === "below" ? "<" : "≥"} {f(t.threshold)}</span></td>
                        <td className="h-9 px-2 py-1 sm:px-3 text-right">{f(t.actual)}</td>
                        <td className="h-9 px-2 py-1 sm:px-3 text-right">
                          <Pill tone={t.status === "met" ? (t.scenario === "Conservative" ? "bad" : "good") : t.status === "near" ? "warn" : "neutral"}>{t.status === "met" ? "Triggered" : t.status === "near" ? "Within 10%" : "Not triggered"}</Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
