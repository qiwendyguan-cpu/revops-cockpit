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
import { ASSUMPTIONS } from "@/lib/assumptions";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { Disclosure, InfoTip, Pill, Section, SimpleTable, SourceNote, TableView } from "./ui";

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
      {/* Answer first: who to hire, by when */}
      <Section
        title={`${scenario} plan: hire ${((xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`))(plan.segments.filter((x) => x.hires > 0).map((x) => `${x.hires} ${x.segment}`)) || "no"} AE${plan.totalHires === 1 ? "" : "s"}, ${plan.seHires} SE${plan.seHires === 1 ? "" : "s"} and ${plan.csmHires} CSM${plan.csmHires === 1 ? "" : "s"}${plan.hireBy.length ? `; first offers out by ${shortDate(plan.hireBy[0].offerBy)}` : ""}`}
        subtitle={plan.hireBy.length && daysBetween(SNAPSHOT, plan.hireBy[0].offerBy) <= 14 ? `That is ${daysBetween(SNAPSHOT, plan.hireBy[0].offerBy)} days away: open the reqs this week or the January start slips.` : `Each AE starts in the month shown; offers go out ${ASSUMPTIONS.offerLeadDays.value} days earlier.`}
        actions={
          <div role="tablist" aria-label="Scenario" className="flex gap-1 text-xs">
            {SCENARIOS.map((n) => (
              <button key={n} role="tab" aria-selected={scenario === n} onClick={() => set("s", n === "Base" ? null : n)} className={`rounded-md border px-2.5 py-1 ${scenario === n ? "border-ink bg-ink text-white" : "border-black/15"}`}>
                {n}
              </button>
            ))}
          </div>
        }
        takeaway={(() => {
          const marginal = plan.segments.filter((x) => x.hires > 0 && x.gap < 0.35 * x.quotaPerAe * x.hires);
          const cost = plan.hireCostOte;
          const carried = plan.segments.reduce((a, x) => a + x.hires * x.quotaPerAe, 0);
          return [
            ...marginal.map((x) => `The ${x.segment} gap is ${usd(x.gap)}, about ${Math.round((x.gap / x.quotaPerAe) * 100)}% of one AE's ${usd(x.quotaPerAe)} quota: spread it across today's ${x.segment} AEs, and hire only if Q1 ${x.segment} pipeline beats plan.`),
            plan.totalHires ? `The ${plan.totalHires} AE hire${plan.totalHires === 1 ? "" : "s"} add ${usd(cost)} in OTE to carry ${usd(carried)} of quota at full ramp (${pct(cost / Math.max(1, carried))} cost of sales on the hires).` : "",
          ]
            .filter(Boolean)
            .join(" ");
        })()}
      >
        <SimpleTable
            rightFrom={1}
            mobileHide={[1, 2]}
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

      <Disclosure summary={`Compare scenarios and change the drivers (${scenario} shown)`}>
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
        </Section>
          <div className="lg:col-span-2">
            <Section title="Conservative, Base and Stretch side by side" subtitle="Conservative and Stretch move a few drivers from Base; the triggers below say when to switch.">
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-ink-2">Driver / output</th>
                {SCENARIOS.map((n) => (
                  <th key={n} scope="col" className={`px-3 py-2 text-right text-xs font-medium ${n === scenario ? "text-ink" : "text-ink-2 hidden sm:table-cell"}`}>
                  {n}
                  {n !== "Base" && <span className="font-normal"> (Δ vs Base)</span>}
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
                  ["Quota to allocate", (n: ScenarioName) => plans[n].quotaToAllocate, (v: number) => usd(v)],
                  ["AE hires", (n: ScenarioName) => plans[n].totalHires, (v: number) => String(v)],
                  ["SE hires", (n: ScenarioName) => plans[n].seHires, (v: number) => String(v)],
                  ["CSM hires", (n: ScenarioName) => plans[n].csmHires, (v: number) => String(v)],
                  ["New AE OTE added", (n: ScenarioName) => plans[n].hireCostOte, (v: number) => usd(v)],
                ] as [string, (n: ScenarioName) => number, (v: number) => string][]
              ).map(([label, f, fmt], k) => (
                <tr key={label} className={`border-b border-black/5 ${k === 4 ? "border-t border-black/15" : ""}`}>
                  <td className="px-3 py-1.5">{label}</td>
                  {SCENARIOS.map((n) => {
                    const d = f(n) - f("Base");
                    const pctLike = fmt(1).endsWith("%");
                    return (
                      <td key={n} className={`px-3 py-1.5 text-right ${n === scenario ? "font-semibold" : "hidden sm:table-cell"}`}>
                        {fmt(f(n))}
                        {n !== "Base" && (
                          <span className={`ml-1.5 text-[11px] font-normal ${Math.abs(d) < 1e-9 ? "text-ink-2" : "text-ink"}`}>
                            {Math.abs(d) < 1e-9 ? "(= base)" : `(${d > 0 ? "+" : "−"}${pctLike ? `${(Math.abs(d) * 100).toFixed(0)} pts` : fmt(Math.abs(d))})`}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
            </Section>
          </div>
        </div>
      </Disclosure>

      <Disclosure summary={(() => {
          const met = triggers.filter((t) => t.status === "met");
          const near = triggers.filter((t) => t.status === "near");
          if (met.length) return `Switch signal fired: ${met.map((t) => t.label).join(", ")}`;
          return near.length ? `Stay on Base for now; ${near.length} switch signal${near.length === 1 ? " is" : "s are"} close` : "Stay on Base: no switch signal is close";
        })()}>
      <Section
        title="When to switch scenario"
        subtitle="Triggers agreed before the year starts, checked against today's actuals."
      >
        <div className="overflow-x-auto">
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
        <SourceNote>Coverage is near the Conservative trigger: watch it in the next two WBRs before committing the Base hiring plan.</SourceNote>
      </Section>
      </Disclosure>

      <Disclosure summary="How the plan adds up: ARR bridge and capacity by quarter">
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
      </Disclosure>
      <Disclosure summary="Sensitivity: which driver moves the hiring need most">
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={`${tornado[0]?.driver ?? "Target ARR"} moves the hiring need most`} subtitle="Quota capacity still to hire for, when each driver moves ±10% (others held).">
          <TornadoChart label="Sensitivity of the capacity gap to each driver" data={tornado} />
          <TableView>
            <SimpleTable head={["Driver", "−10%", "+10%"]} rows={tornado.map((t) => [t.driver, usd(t.low), usd(t.high)])} />
          </TableView>
        </Section>
        <Section title={`Attainment factor ${pct(pace.pace)}: FY26 pace of ramped AEs`} subtitle={`Won new-logo ARR ÷ quota pro-rated for ${pct(pace.elapsed)} of the year elapsed.`}>
          <SimpleTable rightFrom={2} head={["AE", "Segment", { label: "Won", metric: "won" }, { label: "Pro-rated quota", metric: "quota" }, { label: "Pace", metric: "attainmentFactor" }]} rows={pace.rows.map((r) => [r.repName, r.segment, usd(r.won), usd(r.quota), pct(r.pace)])} />
        </Section>
      </div>

      </Disclosure>
      <Disclosure id="assumptions-detail" summary="Every assumption and where it comes from">
      <Section
        id="assumptions"
        title="Every assumption in this plan, and where it comes from"
        subtitle="Data-derived defaults are computed from the CRM data; judgment calls are kept in one place so Finance can review them together."
      >
        <SimpleTable
          rightFrom={9}
          head={["Assumption", "Value", { label: "Source", metric: "assumption" }]}
          rows={[
            ["Starting ARR", usd(defaults.startArr), "Data: sum of current customer ARR (Accounts sheet)"],
            ["Attainment factor", pct(defaults.attainmentFactor), "Data: FY26 pace of ramped AEs (table above)"],
            ["ACV by segment", SEGS.map((x) => `${x} ${usd(defaults.acv[x])}`).join(" · "), "Data: average won new-logo deal"],
            ["OTE by segment", SEGS.map((x) => `${x} ${usd(defaults.ote[x])}`).join(" · "), "Data: Reps sheet (San Francisco comp)"],
            ["Existing AEs and tenure", `${existing.length} AEs`, "Data: Reps sheet hire dates"],
            ["CSMs today", String(defaults.currentCsms), "Derived: today's book at the customers-per-CSM ratios"],
            ...Object.entries(ASSUMPTIONS).map(([key, a]) => {
              const num = (v: number) => (v >= 1000 ? usd(v) : v < 2 && key !== "quotaMultiple" ? pct(v) : String(v));
              const fmt = (v: unknown): string =>
                typeof v === "number"
                  ? num(v)
                  : Array.isArray(v)
                    ? v.map((x: number) => `${Math.round(x * 100)}%`).join("/")
                    : Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()} ${typeof x === "object" ? fmt(x) : typeof x === "number" ? (Math.abs(x) < 1 && key !== "logosPerCsm" ? `${x > 0 ? "+" : ""}${Math.round(x * 100)}${key === "scenarios" ? " pts" : "%"}` : String(x)) : String(x)}`).join(" · ");
              // When a driver on this page overrides the default, show both.
              const live = (inputs as unknown as Record<string, unknown>)[key];
              const changed = live !== undefined && JSON.stringify(live) !== JSON.stringify(a.value);
              return [
                a.label,
                <span key={key}>
                  {fmt(a.value)}
                  {changed && <span className="ml-1 font-semibold text-ink">→ now {fmt(live)}</span>}
                </span>,
                a.source,
              ];
            }),
          ]}
        />
      </Section>
      </Disclosure>
    </div>
  );
}
