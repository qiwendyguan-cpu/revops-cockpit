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
  sensitivity,
  type ExistingAe,
  type PlannerInputs,
  type ScenarioName,
  type Seg,
  type TriggerActuals,
} from "@/lib/planner";
import { CapacityChart, WaterfallChart } from "./charts";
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
  { key: "af", field: "attainmentFactor", label: "Attainment factor", min: 0.6, max: 1, step: 0.01, fmt: (v) => pct(v), metric: "attainmentFactor" },
  { key: "qm", field: "quotaMultiple", label: "Quota ÷ OTE", min: 3, max: 6, step: 0.25, fmt: (v) => `${v.toFixed(2)}x`, metric: "quotaMultiple" },
  { key: "attr", field: "attritionAnnual", label: "AE attrition (annual)", min: 0, max: 0.35, step: 0.01, fmt: (v) => pct(v) },
  { key: "lag", field: "backfillLagMonths", label: "Backfill lag (months)", min: 1, max: 6, step: 1, fmt: (v) => `${v} mo` },
];

export function PlannerApp({ defaults, existing, customers, actuals, pace }: { defaults: PlannerInputs; existing: ExistingAe[]; customers: Record<Seg, number>; actuals: TriggerActuals; pace: Pace }) {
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
  const tornado = useMemo(() => sensitivity(inputs, existing, customers), [inputs, existing, customers]);
  const triggers = evaluateTriggers(actuals);
  const changed = KNOBS.some((k) => sp.get(k.key) !== null);

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (value === null) next.delete(key);
    else next.set(key, value);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };

  const bridge = [
    { name: "FY26 ARR", value: inputs.startArr, kind: "total" as const },
    { name: "Churn", value: -plan.churn, kind: "out" as const },
    { name: "Expansion", value: plan.expansion, kind: "in" as const },
    { name: "New logo", value: plan.newLogoNeeded, kind: "in" as const },
    { name: "FY27 target", value: inputs.targetArr, kind: "total" as const },
  ];

  const capData = [0, 1, 2, 3].map((q) => {
    const existingCap = plan.segments.reduce((a, s) => a + s.existingByQuarter[q], 0);
    const total = plan.segments.reduce((a, s) => a + s.capacityByQuarter[q], 0);
    return { label: `Q${q + 1} FY27`, existing: existingCap, hires: total - existingCap, needed: plan.quotaToAllocate / 4 };
  });

  return (
    <div className="space-y-4">
      {/* 1. The answer: who to hire, by when, at what cost */}
      <Section
        title={`${scenario} plan: hire ${plan.totalHires} AE${plan.totalHires === 1 ? "" : "s"}, ${plan.seHires} SE${plan.seHires === 1 ? "" : "s"} and ${plan.csmHires} CSM${plan.csmHires === 1 ? "" : "s"}`}
        subtitle={(() => {
          const days = plan.hireBy.length ? daysBetween(SNAPSHOT, plan.hireBy[0].offerBy) : null;
          const base = `Each AE starts in the month shown; offers go out ${ASSUMPTIONS.offerLeadDays.value} days earlier.`;
          if (days === null) return base;
          if (days < 0) return `${base} The first offer date has passed: the January start is already at risk, so plan on February.`;
          if (days <= 14) return `${base} At risk: the first offers are due in ${days} day${days === 1 ? "" : "s"}. Open the reqs this week, or the January starts slip to February.`;
          return base;
        })()}
        takeaway={`The CFO ask: ${usd(plan.hireCostOte)} of new AE OTE for ${usd(plan.newLogoNeeded)} of new-logo ARR${plan.hireBy.length ? `, with the first offers out by ${shortDate(plan.hireBy[0].offerBy)}` : ""}.`}
        actions={
          <div role="tablist" aria-label="Scenario" className="flex gap-1 text-xs">
            {SCENARIOS.map((n) => (
              <button key={n} role="tab" aria-selected={scenario === n} onClick={() => set("s", n === "Base" ? null : n)} className={`rounded-md border px-2.5 py-1 ${scenario === n ? "border-ink bg-ink text-white" : "border-black/15"}`}>
                {n}
              </button>
            ))}
          </div>
        }
      >
        <SimpleTable
          rightFrom={1}
          head={["Segment", { label: "Quota needed", metric: "quota" }, { label: "Today's AEs cover", metric: "rampTarget" }, "AE hires", "Start · offer by"]}
          rows={plan.segments.map((s) => [
            s.segment,
            usd(s.quotaNeeded),
            usd(s.existingCapacity),
            s.hires,
            plan.hireBy.filter((h) => h.segment === s.segment).map((h) => `${h.count} in ${h.month} · offer by ${shortDate(h.offerBy)}`).join("; ") || "–",
          ])}
        />
        <SourceNote>
          SEs at 1 per {inputs.aesPerSe} MM/ENT AEs ({plan.seNeeded} needed, {inputs.currentSes} today). CSMs by book size: {SEGS.map((s) => `${s} ${inputs.logosPerCsm[s]} logos`).join(", ")} per CSM ({plan.csmNeeded} needed, {inputs.currentCsms} today).
        </SourceNote>
      </Section>

      {/* 2. How the plan adds up */}
      <Section
        title={`${usd(plan.newLogoNeeded)} must come from new logos; ${plan.feasible ? "capacity covers it once hires ramp" : "hiring can't close the gap at this pace"}`}
        subtitle={`Existing customers carry ${usd(inputs.startArr)} to ${usd(plan.fromExisting)} at ${pct(inputs.nrr)} NRR. Quota is over-allocated ${ratioX(plan.overallocation, 2)} because only ${pct(inputs.attainmentFactor)} of quota is typically attained. Hires ramp at 0% for two months (three in ENT), so a Q3 hire adds little to FY27.`}
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium">FY26 ARR to the FY27 target</h3>
            <WaterfallChart height={220} label="ARR bridge from FY26 to the FY27 target" data={bridge} />
          </div>
          <div>
            <h3 className="text-sm font-medium">Quota capacity by quarter vs quota needed</h3>
            <CapacityChart label="Quota capacity by quarter against quota needed" data={capData} />
          </div>
        </div>
      </Section>

      {/* 3. Scenarios and drivers */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Drivers" subtitle="Changes apply to all three scenarios and stay in the URL.">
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
              <button type="button" onClick={() => router.replace(path + (scenario !== "Base" ? `?s=${scenario}` : ""), { scroll: false })} className="text-xs font-medium text-series-1 hover:underline">
                Reset drivers to data defaults
              </button>
            )}
          </div>
          <div className="mt-5 border-t border-black/10 pt-3 text-xs text-ink-2">
            <p className="font-medium text-ink">Where the defaults come from</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>Starting ARR {usd(defaults.startArr)}: sum of current customer ARR.</li>
              <li>Attainment factor {pct(defaults.attainmentFactor)}: FY26 won ÷ pro-rated quota across {pace.rows.length} fully ramped AEs.</li>
              <li>ACV: average won new-logo deal, SMB {usd(defaults.acv.SMB)}, MM {usd(defaults.acv.MM)}, ENT {usd(defaults.acv.ENT)}.</li>
              <li>OTE from the Reps sheet: SMB {usd(defaults.ote.SMB)}, MM {usd(defaults.ote.MM)}, ENT {usd(defaults.ote.ENT)} (San Francisco).</li>
              <li>NRR, GRR, attrition and quota ÷ OTE are planning assumptions from the GTM notes, not data. {tornado[0] ? `${tornado[0].driver} moves the hiring need most.` : ""}</li>
            </ul>
          </div>
        </Section>

        <div className="lg:col-span-2">
          <Section title="Conservative, Base and Stretch side by side" subtitle="Conservative and Stretch move a few drivers from Base.">
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-max text-sm">
                <thead className="border-b border-black/10">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-ink-2">Driver / output</th>
                    {SCENARIOS.map((n) => (
                      <th key={n} scope="col" className={`px-3 py-2 text-right text-xs font-medium ${n === scenario ? "text-ink" : "text-ink-2"}`}>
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
                      ["Attainment factor", (n: ScenarioName) => scenarioInputs(base, n).attainmentFactor, (v: number) => pct(v)],
                      ["AE attrition", (n: ScenarioName) => scenarioInputs(base, n).attritionAnnual, (v: number) => pct(v)],
                      ["New-logo ARR needed", (n: ScenarioName) => plans[n].newLogoNeeded, (v: number) => usd(v)],
                      ["AE hires", (n: ScenarioName) => plans[n].totalHires, (v: number) => String(v)],
                      ["New AE OTE added", (n: ScenarioName) => plans[n].hireCostOte, (v: number) => usd(v)],
                    ] as [string, (n: ScenarioName) => number, (v: number) => string][]
                  ).map(([label, f, fmt], k) => (
                    <tr key={label} className={`border-b border-black/5 ${k === 4 ? "border-t border-black/15" : ""}`}>
                      <td className="px-3 py-1.5">{label}</td>
                      {SCENARIOS.map((n) => (
                        <td key={n} className={`px-3 py-1.5 text-right ${n === scenario ? "font-semibold" : ""}`}>
                          {fmt(f(n))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 className="mt-6 text-sm font-medium">
              {(() => {
                const met = triggers.filter((t) => t.status === "met");
                const near = triggers.filter((t) => t.status === "near");
                return met.length ? `Switch signal fired: ${met.map((t) => t.label).join(", ")}` : near.length ? `Stay on Base for now; ${near.length} switch signal${near.length === 1 ? " is" : "s are"} close` : "Stay on Base: no switch signal is close";
              })()}
            </h3>
            <p className="mt-0.5 text-xs text-ink-2">Triggers agreed before the year starts, checked against today&apos;s actuals.</p>
            <div className="mt-2 overflow-x-auto">
              <table className="tabular w-full min-w-max text-sm">
                <thead className="border-b border-black/10">
                  <tr>
                    <th scope="col" className="px-2 py-2 text-left text-xs font-medium text-ink-2">Move to</th>
                    <th scope="col" className="px-2 py-2 text-left text-xs font-medium text-ink-2">If</th>
                    <th scope="col" className="px-2 py-2 text-right text-xs font-medium text-ink-2">Today</th>
                    <th scope="col" className="px-2 py-2 text-right text-xs font-medium text-ink-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {triggers.map((t) => {
                    const f = (v: number) => (t.format === "pct" ? pct(v) : ratioX(v));
                    return (
                      <tr key={t.scenario + t.label} className="border-b border-black/5">
                        <td className="px-2 py-1.5">{t.scenario}</td>
                        <td className="px-2 py-1.5">{t.label} {t.direction === "below" ? "<" : "≥"} {f(t.threshold)}</td>
                        <td className="px-2 py-1.5 text-right">{f(t.actual)}</td>
                        <td className="px-2 py-1.5 text-right">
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
