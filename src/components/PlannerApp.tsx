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
import { CapacityChart, TornadoChart, WaterfallChart } from "./charts";
import { InfoTip, Pill, Section, SimpleTable, SourceNote, TableView } from "./ui";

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
      {/* Scenario comparison */}
      <Section
        title={`${scenario} plan: hire ${plan.totalHires} AE${plan.totalHires === 1 ? "" : "s"}, ${plan.seHires} SE${plan.seHires === 1 ? "" : "s"} and ${plan.csmHires} CSM${plan.csmHires === 1 ? "" : "s"}`}
        subtitle="Three scenarios side by side. Conservative and Stretch move a few drivers from Base; the triggers below say which one to switch to."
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
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-ink-2">Driver / output</th>
                {SCENARIOS.map((n) => (
                  <th key={n} scope="col" className={`px-3 py-2 text-right text-xs font-medium ${n === scenario ? "text-ink" : "text-ink-2"}`}>{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Target ARR", (n: ScenarioName) => usd(scenarioInputs(base, n).targetArr)],
                  ["Net dollar retention", (n: ScenarioName) => pct(scenarioInputs(base, n).nrr)],
                  ["Attainment factor", (n: ScenarioName) => pct(scenarioInputs(base, n).attainmentFactor)],
                  ["AE attrition", (n: ScenarioName) => pct(scenarioInputs(base, n).attritionAnnual)],
                  ["New-logo ARR needed", (n: ScenarioName) => usd(plans[n].newLogoNeeded)],
                  ["Quota to allocate", (n: ScenarioName) => usd(plans[n].quotaToAllocate)],
                  ["AE hires", (n: ScenarioName) => String(plans[n].totalHires)],
                  ["SE hires", (n: ScenarioName) => String(plans[n].seHires)],
                  ["CSM hires", (n: ScenarioName) => String(plans[n].csmHires)],
                  ["New AE OTE added", (n: ScenarioName) => usd(plans[n].hireCostOte)],
                ] as [string, (n: ScenarioName) => string][]
              ).map(([label, f], k) => (
                <tr key={label} className={`border-b border-black/5 ${k === 4 ? "border-t border-black/15" : ""}`}>
                  <td className="px-3 py-1.5">{label}</td>
                  {SCENARIOS.map((n) => (
                    <td key={n} className={`px-3 py-1.5 text-right ${n === scenario ? "font-semibold" : ""}`}>{f(n)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Drivers */}
        <Section title="Drivers" subtitle="Base values come from the data where they can (marked). Changes apply to all three scenarios.">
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
              <li>Attainment factor {pct(defaults.attainmentFactor)}: FY26 pace of fully ramped AEs (table below).</li>
              <li>ACV: average won new-logo deal, SMB {usd(defaults.acv.SMB)}, MM {usd(defaults.acv.MM)}, ENT {usd(defaults.acv.ENT)}.</li>
              <li>OTE from the Reps sheet: SMB {usd(defaults.ote.SMB)}, MM {usd(defaults.ote.MM)}, ENT {usd(defaults.ote.ENT)} (San Francisco).</li>
              <li>NRR 115%, GRR 88%, attrition 15%, quota ÷ OTE 4x: planning assumptions from the GTM notes, not data.</li>
            </ul>
          </div>
        </Section>

        <div className="space-y-4 lg:col-span-2">
          <Section
            title={`${usd(plan.newLogoNeeded)} must come from new logos`}
            subtitle={`Existing customers carry ${usd(inputs.startArr)} to ${usd(plan.fromExisting)} at ${pct(inputs.nrr)} NRR. Quota is over-allocated by ${ratioX(plan.overallocation, 2)} because only ${pct(inputs.attainmentFactor)} of quota is typically attained.`}
          >
            <WaterfallChart height={220} label="ARR bridge from FY26 to the FY27 target" data={bridge} />
            <TableView>
              <SimpleTable head={["Step", "ARR"]} rows={[["FY26 ending ARR", usd(inputs.startArr)], ["Churn (1 − GRR)", `−${usd(plan.churn)}`], ["Expansion (NRR − GRR)", usd(plan.expansion)], ["New logo needed", usd(plan.newLogoNeeded)], ["Quota to allocate", usd(plan.quotaToAllocate)], ["FY27 target", usd(inputs.targetArr)]]} />
            </TableView>
          </Section>

          <Section
            title={plan.feasible ? "Capacity covers quota once hires ramp" : "Hiring can't close the gap at this pace"}
            subtitle="Quota capacity by quarter: today's AEs after expected attrition and lagged backfills, plus planned hires as they ramp."
            takeaway={`Hires start ramping at 0% for two months (three in ENT), so a Q3 hire adds little to FY27. Hire by the dates below${plan.hireBy.length ? `; the first offer must go out by ${shortDate(plan.hireBy[0].offerBy)}` : ""}.`}
          >
            <CapacityChart label="Quota capacity by quarter against quota needed" data={capData} />
            <TableView>
              <SimpleTable head={["Quarter", "Today's AEs", "Hires", "Needed"]} rows={capData.map((d) => [d.label, usd(d.existing), usd(d.hires), usd(d.needed)])} />
            </TableView>
          </Section>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Hiring plan by segment" subtitle="Start date = month the AE starts; offers go out 45 days earlier.">
          <SimpleTable
            rightFrom={4}
            head={["Segment", "Quota needed", "Today's AEs cover", "AE hires", "Ending AEs"]}
            rows={plan.segments.map((s) => [s.segment, usd(s.quotaNeeded), usd(s.existingCapacity), s.hires, s.endHeadcount])}
          />
          {plan.hireBy.length > 0 && (
            <div className="mt-4">
              <SimpleTable rightFrom={9} head={["Segment", "Start month", "Offer by", "AEs"]} rows={plan.hireBy.map((h) => [h.segment, h.month, shortDate(h.offerBy), String(h.count)])} />
            </div>
          )}
          <SourceNote>
            SEs at 1 per {inputs.aesPerSe} MM/ENT AEs ({plan.seNeeded} needed, {inputs.currentSes} today). CSMs by book size: {SEGS.map((s) => `${s} ${inputs.logosPerCsm[s]} logos`).join(", ")} per CSM ({plan.csmNeeded} needed, {inputs.currentCsms} today).
          </SourceNote>
        </Section>

        <Section title="When to switch scenarios" subtitle="Triggers agreed before the year starts, checked against today's actuals.">
          <table className="tabular w-full text-sm">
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
          <SourceNote>Coverage is near the Conservative trigger: watch it in the next two WBRs before committing the Base hiring plan.</SourceNote>
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Which assumption matters most" subtitle="Quota capacity still to hire for, when each driver moves ±10% (others held).">
          <TornadoChart label="Sensitivity of the capacity gap to each driver" data={tornado} />
          <TableView>
            <SimpleTable head={["Driver", "−10%", "+10%"]} rows={tornado.map((t) => [t.driver, usd(t.low), usd(t.high)])} />
          </TableView>
        </Section>
        <Section title={`Attainment factor ${pct(pace.pace)}: FY26 pace of ramped AEs`} subtitle={`Won new-logo ARR ÷ quota pro-rated for ${pct(pace.elapsed)} of the year elapsed.`}>
          <SimpleTable rightFrom={2} head={["AE", "Segment", "Won", "Pro-rated quota", "Pace"]} rows={pace.rows.map((r) => [r.repName, r.segment, usd(r.won), usd(r.quota), pct(r.pace)])} />
        </Section>
      </div>
    </div>
  );
}
