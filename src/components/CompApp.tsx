"use client";
import Link from "next/link";
import { oneOnOne } from "@/lib/links";
import { useState } from "react";
import { useLiveParams } from "@/lib/useLiveParams";
import { DEFAULT_COMP, drawSchedule, guardrails, payoutAt, payoutCurve, planBasics, recoverableDraw, rollingVsQuarterly, type CompInputs, type MathLine } from "@/lib/comp";
import { pct, usd } from "@/lib/format";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { PayoutChart} from "./charts";
import { AttBar, InfoTip, Section, SimpleTable, SourceNote } from "./ui";

export interface CompRep {
  repId: string;
  repName: string;
  segment: string;
  ote: number;
  hireDate: string;
  bookings: number[];
  ramp: { sqos: number; target: number } | null;
}

const KNOBS: { key: string; field: keyof CompInputs; label: string; min: number; max: number; step: number; fmt: (v: number) => string }[] = [
  { key: "mix", field: "baseShare", label: "Base share of OTE", min: 0.3, max: 0.7, step: 0.05, fmt: (v) => `${Math.round(v * 100)}/${Math.round((1 - v) * 100)}` },
  { key: "qm", field: "quotaMultiple", label: "Quota-to-OTE ratio", min: 3, max: 7, step: 0.25, fmt: (v) => `${v.toFixed(2)}x` },
  { key: "acc", field: "acceleratorMultiple", label: "Accelerator above 100%", min: 1, max: 3, step: 0.25, fmt: (v) => `${v.toFixed(2)}x` },
  { key: "racc", field: "rollingAcceleratorMultiple", label: "In-year accelerator", min: 1, max: 2.5, step: 0.25, fmt: (v) => `${v.toFixed(2)}x` },
];

function MathTable({ lines }: { lines: MathLine[] }) {
  return (
    <table className="tabular mt-2 w-full text-sm">
      <tbody>
        {lines.map((l, k) => (
          <tr key={l.label} className={`border-b border-black/5 ${k === lines.length - 1 ? "font-semibold" : ""}`}>
            <td className="py-1 pr-2">{l.label}</td>
            <td className="py-1 pr-2 text-xs text-ink-2">{l.formula}</td>
            <td className="py-1 text-right">{l.label.toLowerCase().includes("rate") ? pct(l.value, 2) : l.label.startsWith("SQOs") ? l.value : usd(l.value, { exact: true })}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CompApp({ reps }: { reps: CompRep[] }) {
  const { sp, edit } = useLiveParams();
  const rep = reps.find((r) => r.repId === sp.get("rep")) ?? reps.find((r) => r.segment === "MM")!;
  const c: CompInputs = { ...DEFAULT_COMP, ote: rep.ote };
  for (const k of KNOBS) {
    const v = sp.get(k.key);
    if (v !== null && Number.isFinite(Number(v))) (c[k.field] as number) = Math.min(k.max, Math.max(k.min, Number(v)));
  }
  const att = Math.min(2, Math.max(0, Number(sp.get("att") ?? 1.2)));
  const set = (key: string, value: string | null) => edit({ [key]: value });

  const [certified, setCertified] = useState(true);

  const b = planBasics(c);
  const curve = payoutCurve(c);
  const at = payoutAt(c, att);
  const rvq = rollingVsQuarterly(c, rep.bookings);
  const owen = reps.find((r) => r.ramp) ?? rep;
  const draw = drawSchedule({ ...c, ote: owen.ote }, certified, owen.ramp?.sqos ?? 0, owen.ramp?.target ?? 6);

  // Team cost of sales: every AE on a plan design (own OTE), paid on FY26 bookings annualized to a full year,
  // so attainment and accelerators reflect a whole plan year rather than ~87% of one.
  const yearElapsed = Math.min(1, daysBetween("2026-01-01", SNAPSHOT) / 365);
  const teamOn = (design: CompInputs) =>
    reps.map((r) => {
      const rc = { ...design, ote: r.ote };
      const booked = r.bookings.reduce((a, x) => a + x, 0) / yearElapsed;
      const q = planBasics(rc).quota;
      return { r, booked, attainment: booked / q, commission: payoutAt(rc, booked / q).commission };
    });
  const options = [
    { name: "Your design", design: c },
    { name: "Default plan (4x, 50/50, 2x accel.)", design: { ...DEFAULT_COMP, ote: c.ote } },
    { name: "Lower: 3x quota", design: { ...c, quotaMultiple: 3 } },
    { name: "Tighter: 5x quota, 1.5x accel.", design: { ...DEFAULT_COMP, ote: c.ote, quotaMultiple: 5, acceleratorMultiple: 1.5 } },
  ].map((o) => {
    const t = teamOn(o.design);
    const booked = t.reduce((a, x) => a + x.booked, 0);
    const comm = t.reduce((a, x) => a + x.commission, 0);
    return { ...o, commission: comm, cos: comm / Math.max(1, booked), above: t.filter((x) => x.attainment >= 0.995).length };
  });
  const draws = recoverableDraw({ ...c, ote: owen.ote });
  const team = reps.map((r) => {
    const rc = { ...c, ote: r.ote };
    const booked = r.bookings.reduce((a, x) => a + x, 0) / yearElapsed;
    const q = planBasics(rc).quota;
    return { r, booked, attainment: booked / q, commission: payoutAt(rc, booked / q).commission };
  });
  const reached = team.filter((t) => t.attainment >= 0.995).length;
  // Always five rows: a custom ratio takes the place of its nearest neighbour (never 4x, the current plan), so the page doesn't jump under the slider.
  const standard = [3, 3.5, 4, 5, 6];
  const nearest = standard.filter((m) => m !== 4).sort((x, y) => Math.abs(x - c.quotaMultiple) - Math.abs(y - c.quotaMultiple))[0];
  const quotaRows = standard.includes(c.quotaMultiple) ? standard : standard.map((m) => (m === nearest ? c.quotaMultiple : m)).sort((x, y) => x - y);
  const isDefault = KNOBS.every((k) => c[k.field] === DEFAULT_COMP[k.field]);
  const baseTeam = teamOn(DEFAULT_COMP);
  const reachedDelta = reached - baseTeam.filter((t) => t.attainment >= 0.995).length;
  const delta = team.reduce((a, t) => a + t.commission, 0) - baseTeam.reduce((a, t) => a + t.commission, 0);
  const teamBooked = team.reduce((a, t) => a + t.booked, 0);
  const costOfSales = team.reduce((a, t) => a + t.commission, 0) / Math.max(1, teamBooked);
  const atPlan = reps.reduce((a, r) => {
    const rc = { ...c, ote: r.ote };
    return { commission: a.commission + payoutAt(rc, 1).commission, quota: a.quota + planBasics(rc).quota };
  }, { commission: 0, quota: 0 });
  const teamCommission = team.reduce((a, t) => a + t.commission, 0);
  const rails = guardrails(c, costOfSales);
  // The nearest cheaper quota is the fair comparison: 3x costs more for the same number of AEs.
  const at35 = teamOn({ ...c, quotaMultiple: 3.5 });
  const reached35 = at35.filter((t) => t.attainment >= 0.995).length;
  const extra35 = at35.reduce((a, t) => a + t.commission, 0) - teamCommission;

  return (
    <div className="space-y-4">
      {/* 1. What one AE earns: the design on the left, the pay on the right */}
      <Section
        title={`At ${pct(att)} of quota, ${rep.repName.split(" ")[0]} earns ${usd(b.base + at.commission)}`}
        subtitle={`At the same attainment: ${(["SMB", "MM", "ENT"] as const).flatMap((s) => { const r = reps.find((x) => x.segment === s); if (!r) return []; const rc = { ...c, ote: r.ote }; return [`${s} ${usd(planBasics(rc).base + payoutAt(rc, att).commission)}`]; }).join(", ")}. The attainment slider moves this card; the plan sliders move the whole page.`}
      >
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-3">
          <div className="order-2 lg:order-1 lg:border-r lg:border-black/10 lg:pr-8">
            <h3 className="mb-3 text-sm font-semibold">Plan design</h3>
          <label htmlFor="rep" className="text-xs font-medium">AE (sets OTE and bookings)</label>
          <select id="rep" value={rep.repId} onChange={(e) => set("rep", e.target.value)} className="mt-1 w-full rounded-md border border-black/15 bg-white px-2 py-1.5 text-sm">
            {reps.map((r) => (
              <option key={r.repId} value={r.repId}>
                {r.repName} · {r.segment} · OTE {usd(r.ote)}
              </option>
            ))}
          </select>
          {/* On a phone the pay is a screen away, so it follows the sliders. */}
          <p aria-live="polite" className="tabular sticky top-14 z-10 -mx-5 mt-3 border-b border-black/10 bg-white px-5 py-2 text-sm font-medium lg:hidden">At {pct(att)}: {usd(b.base + at.commission)} total pay</p>
          <div className="mt-4 space-y-4">
            {KNOBS.map((k) => (
              <div key={k.key}>
                <div className="flex justify-between text-xs">
                  <label htmlFor={`c-${k.key}`} className="font-medium">{k.label}{k.key === "racc" && <InfoTip metric="inYearAccelerator" />}</label>
                  <span className="tabular">{k.fmt(c[k.field] as number)}</span>
                </div>
                <input id={`c-${k.key}`} type="range" min={k.min} max={k.max} step={k.step} value={c[k.field] as number} aria-valuetext={k.fmt(c[k.field] as number)} onChange={(e) => set(k.key, e.target.value)} className="mt-1 w-full accent-[#257de0]" />
              </div>
            ))}
          </div>
        {!isDefault && (
          <p aria-live="polite" className="tabular mt-4 text-sm">
            <span className="font-medium">Against the current plan: </span>
            {reachedDelta === 0 ? "the same number of AEs" : `${Math.abs(reachedDelta)} ${reachedDelta > 0 ? "more" : "fewer"} AE${Math.abs(reachedDelta) === 1 ? "" : "s"}`} at quota, {delta < 0 ? "−" : "+"}{usd(Math.abs(delta))} of commission.{" "}
            <button type="button" onClick={() => edit(Object.fromEntries(KNOBS.map((k) => [k.key, null])))} className="font-medium text-link hover:underline">Reset to the current plan</button>{c.quotaMultiple !== DEFAULT_COMP.quotaMultiple && c.quotaMultiple <= 6 && <> · <Link className="font-medium text-link hover:underline" href={`/planner?qm=${c.quotaMultiple}`}>Use {c.quotaMultiple.toFixed(2)}x in the hiring plan →</Link></>}
          </p>
        )}
          <dl className="tabular mt-5 grid grid-cols-2 gap-x-10 gap-y-1 border-t border-black/10 pt-4 text-sm">
            <dt className="text-ink-2">OTE</dt>
            <dd className="text-right">{usd(c.ote)}</dd>
            <dt className="text-ink-2">Base / variable</dt>
            <dd className="text-right">{usd(b.base)} / {usd(b.variable)}</dd>
            <dt className="text-ink-2">Annual quota <InfoTip metric="quota" /></dt>
            <dd className="text-right">{usd(b.quota)}</dd>
            <dt className="text-ink-2">Base rate</dt>
            <dd className="text-right">{pct(b.baseRate, 2)}</dd>
            <dt className="text-ink-2">Rate above quota</dt>
            <dd className="text-right">{pct(b.accelRate, 2)}</dd>
          </dl>
          </div>
          <div className="order-1 lg:order-2 lg:col-span-2">
            <PayoutChart label="Payout curve from 0 to 200 percent attainment" data={curve} marker={att} />
            <label htmlFor="att" className="mb-2 mt-2 block text-xs font-medium">Attainment: {pct(att)}</label>
            {/* Inset to the plot area, so the thumb sits under the marker */}
            <div className="pl-14 pr-[76px]"><input id="att" type="range" min={0} max={2} step={0.05} value={att} aria-valuetext={pct(att)} onChange={(e) => set("att", e.target.value)} className="w-full accent-[#257de0]" /></div>
            <MathTable lines={[...at.math, { label: "Total pay (base + commission)", formula: `${usd(b.base)} base`, value: b.base + at.commission }]} />
          </div>
        </div>
      </Section>

      {/* 2. What it costs: the CFO view */}
      <Section
        title={c.quotaMultiple === 4 && options[2].above <= team.length / 2 ? `Keep quota at 4x OTE: even at 3.5x, only ${reached35} of ${team.length} AEs reach quota, for ${usd(extra35)} more commission` : `${reached} of ${team.length} AEs reach quota on this design, for ${pct(costOfSales, 1)} of new ARR`}
        subtitle={`${c.quotaMultiple === 4 && options[2].above <= team.length / 2 ? `${reached} of ${team.length} reach it on this design, for ${usd(teamCommission)} of commission, or ${pct(costOfSales, 1)} of new ARR` : `Commission is ${usd(teamCommission)}`}. The risk: AEs who keep missing leave. Based on FY26 bookings scaled to a full year.`}
        takeaway={`Do: ${costOfSales > 0.15 ? "bring cost under 15% of new ARR first" : c.quotaMultiple !== 4 ? `compare this ${+c.quotaMultiple.toFixed(2)}x design with the 4x row before changing quota: it puts ${reached} of ${team.length} AEs at quota for ${pct(costOfSales, 1)} of new ARR` : options[2].above <= team.length / 2 ? `keep quota at 4x and fix pipeline and win rate first; move to 3.5x if fewer than half are on pace by mid-year` : `test a 3x quota: ${options[2].above} of ${reps.length} AEs reach it, for ${pct(options[2].cos, 1)} of new ARR`}. Owner: RevOps with the CFO, before FY27 letters go out.`}
      >
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <div>
        <h3 className="text-sm font-semibold">What a different quota does</h3>
        <SimpleTable
          rightFrom={1}
          phoneHide={[2, 4]}
          head={["Quota to OTE", "At quota", "Commission", "Change", "% of ARR"]}
          highlight={quotaRows.indexOf(c.quotaMultiple)}
          rows={quotaRows.map((m) => {
            const t = teamOn({ ...c, quotaMultiple: m });
            const comm = t.reduce((a, x) => a + x.commission, 0);
            const cells = [`${m}x${m === c.quotaMultiple ? " (this design)" : ""}`, `${t.filter((x) => x.attainment >= 0.995).length} of ${t.length}`, usd(comm), m === c.quotaMultiple ? "–" : `${comm < teamCommission ? "−" : "+"}${usd(Math.abs(comm - teamCommission))}`, pct(comm / Math.max(1, t.reduce((a, x) => a + x.booked, 0)), 1)];
            return m === c.quotaMultiple ? cells.map((x) => <strong key={x}>{x}</strong>) : cells;
          })}
        />
        <h3 className="mt-6 text-sm font-semibold">Plan checks</h3>
        <dl className="mt-1 divide-y divide-black/5 text-sm">
          {rails.map((g) => (
            <div key={g.label} className="flex items-center justify-between gap-3 py-1.5">
              <dt className="min-w-0 flex-1">{g.label}</dt>
              <dd className="tabular shrink-0 whitespace-nowrap font-medium">
                <span className={g.ok ? "text-good-text" : "text-[#a32020]"}><span aria-hidden>{g.ok ? "✓" : "✕"}</span><span className="sr-only">{g.ok ? "Within the range: " : "Outside the range: "}</span></span> {g.detail}
              </dd>
            </div>
          ))}
        </dl>
        </div>
          <div>
            <h3 className="text-sm font-semibold">By AE on this design</h3>
            <SimpleTable rightFrom={1} phoneHide={[2, 3]} head={["AE", "Pace (line = quota)", { label: "Commission", metric: "commission" }, { label: "Bookings", metric: "bookings" }]} rows={[...team].sort((x, y) => y.attainment - x.attainment).map((t) => [<span key="n"><Link className="text-link hover:underline" href={oneOnOne(t.r.repId, t.r.repName)}>{t.r.repName}</Link>{t.r.hireDate >= "2026-01-01" && <span title="Hired this year">*</span>}<span className="block text-xs text-ink-2 sm:hidden">{usd(t.commission)} commission</span></span>, <AttBar key="a" value={t.attainment} tone={t.attainment < 0.5 ? "bad" : "good"} />, usd(t.commission), usd(t.booked)])} />
          </div>
        </div>
        <SourceNote>✕ is under 50%. If every AE hit 100%, commission would be {usd(atPlan.commission)}, or {pct(atPlan.commission / atPlan.quota, 1)} of new ARR. * Hired this year: the quota here is a full year with no ramp, so they read higher on Rep performance.</SourceNote>
      </Section>

      {/* 3. Plan rules that change behaviour */}
      <Section
        title="Two plan rules to adopt for FY27: a rolling quota and a conditional draw"
        subtitle="Both take away a reason to game the plan."
        takeaway="Do: write both rules into the FY27 comp plan. Owner: RevOps, before the next AE starts."
      >
        <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">Rolling quota: no reward for pushing a deal into next quarter</h3>
            <p className="mb-2 mt-0.5 text-xs text-ink-2">{Math.abs(rvq.quarterlyTotal - rvq.rollingTotal) < 1 ? "Same pay" : `${usd(Math.abs(rvq.quarterlyTotal - rvq.rollingTotal))} ${rvq.rollingTotal < rvq.quarterlyTotal ? "less" : "more"}`} for {rep.repName.split(" ")[0]} on the same bookings.</p>
            <SimpleTable
              head={["", "Quarterly", "Rolling", "Difference"]}
              rows={rvq.rows.filter((r) => !r.quarter.startsWith("Q4")).map((r) => {
                const d = r.rolling - r.quarterly;
                return [r.quarter.slice(0, 2), usd(r.quarterly), usd(r.rolling), Math.abs(d) < 500 ? "–" : <strong key="d">{d < 0 ? "−" : "+"}{usd(Math.abs(d))}</strong>];
              })}
            />
          </div>
          <div>
            <h3 className="text-sm font-semibold">Conditional draw: pays {owen.repName.split(" ")[0]} for ramp, not for time</h3>
            <p className="mt-0.5 text-xs text-ink-2">{owen.ramp?.sqos ?? 0} of {owen.ramp?.target ?? 6} ramp SQOs so far. Made recoverable, it claws back {usd(draws.totalNonRecoverable - draws.totalRecoverable)} over six months if the hire doesn&apos;t ramp.</p>
            <label className="mt-2 flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" className="check" checked={certified} onChange={(e) => setCertified(e.target.checked)} /> Sales manager has confirmed the SQOs
            </label>
            <MathTable lines={[{ label: "Unconditional draw", formula: "paid whatever the ramp", value: draw.unconditional }, draw.math[draw.math.length - 1]]} />
          </div>
        </div>
      </Section>
    </div>
  );
}
