"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { DEFAULT_COMP, drawSchedule, guardrails, payoutAt, payoutCurve, planBasics, recoverableDraw, rollingVsQuarterly, type CompInputs, type MathLine } from "@/lib/comp";
import { pct, usd } from "@/lib/format";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { GroupedBars, PayoutChart, NEUTRAL } from "./charts";
import { Attainment, InfoTip, Pill, Section, SimpleTable, TableView } from "./ui";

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
  { key: "qm", field: "quotaMultiple", label: "Quota ÷ OTE", min: 3, max: 7, step: 0.25, fmt: (v) => `${v.toFixed(2)}x` },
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
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const rep = reps.find((r) => r.repId === sp.get("rep")) ?? reps.find((r) => r.segment === "MM")!;
  const c: CompInputs = { ...DEFAULT_COMP, ote: rep.ote };
  for (const k of KNOBS) {
    const v = sp.get(k.key);
    if (v !== null && Number.isFinite(Number(v))) (c[k.field] as number) = Math.min(k.max, Math.max(k.min, Number(v)));
  }
  const att = Math.min(2, Math.max(0, Number(sp.get("att") ?? 1.2)));
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (value === null) next.delete(key);
    else next.set(key, value);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };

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
    { name: "Lower: 3.75x quota", design: { ...DEFAULT_COMP, ote: c.ote, quotaMultiple: 3.75 } },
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
  const teamBooked = team.reduce((a, t) => a + t.booked, 0);
  const costOfSales = team.reduce((a, t) => a + t.commission, 0) / Math.max(1, teamBooked);
  const rails = guardrails(c, costOfSales);

  return (
    <div className="space-y-4">
      {/* 1. What it costs: the CFO view */}
      <Section
        title={`${team.filter((t) => t.attainment >= 0.995).length} of ${team.length} AEs reach quota on this design; commission costs ${usd(team.reduce((a, t) => a + t.commission, 0))}, or ${pct(costOfSales, 1)} of new ARR`}
        subtitle={`Every AE paid on FY26 bookings, scaled to a full year. AE variable pay only.`}
        takeaway={`Do: ${costOfSales <= 0.15 ? `decide whether to go below the 4x quota guardrail. At 3.75x, ${options[2].above} of ${reps.length} AEs reach quota for ${pct(options[2].cos, 1)} of new ARR` : "bring cost under 15% of new ARR first"}; a tighter 5x plan costs ${pct(options[3].cos, 1)} and gets ${options[3].above} there. Owner: RevOps with the CFO, before FY27 letters go out.`}
      >
        <div className="mb-4 flex flex-wrap gap-2">
          {rails.map((g) => (
            <Pill key={g.label} tone={g.ok ? "good" : "bad"} wrap>
              {g.label}: {g.detail}
            </Pill>
          ))}
        </div>
        <div>
          <div>
            <h3 className="text-sm font-medium">By AE on this design</h3>
            <SimpleTable rightFrom={1} head={["AE", "Attainment (full-year pace)", { label: "Commission", metric: "commission" }, { label: "Bookings, full-year pace", metric: "bookings" }]} rows={[...team].sort((x, y) => y.attainment - x.attainment).map((t) => [t.r.repName, <Attainment key="a" value={t.attainment} text={pct(t.attainment)} />, usd(t.commission), usd(t.booked)])} />
          </div>
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="order-2 lg:order-1">
        <Section title="Plan design">
          <label htmlFor="rep" className="text-xs font-medium">AE (sets OTE and bookings)</label>
          <select id="rep" value={rep.repId} onChange={(e) => set("rep", e.target.value)} className="mt-1 w-full rounded-md border border-black/15 bg-white px-2 py-1.5 text-sm">
            {reps.map((r) => (
              <option key={r.repId} value={r.repId}>
                {r.repName} · {r.segment} · OTE {usd(r.ote)}
              </option>
            ))}
          </select>
          <div className="mt-4 space-y-4">
            {KNOBS.map((k) => (
              <div key={k.key}>
                <div className="flex justify-between text-xs">
                  <label htmlFor={`c-${k.key}`} className="font-medium">{k.label}</label>
                  <span className="tabular">{k.fmt(c[k.field] as number)}</span>
                </div>
                <input id={`c-${k.key}`} type="range" min={k.min} max={k.max} step={k.step} value={c[k.field] as number} onChange={(e) => set(k.key, e.target.value)} className="mt-1 w-full accent-[#257de0]" />
              </div>
            ))}
          </div>
          <dl className="tabular mt-5 grid grid-cols-2 gap-y-1 border-t border-black/10 pt-3 text-sm">
            <dt className="text-ink-2">OTE</dt>
            <dd className="text-right">{usd(c.ote)}</dd>
            <dt className="text-ink-2">Base / variable</dt>
            <dd className="text-right">{usd(b.base)} / {usd(b.variable)}</dd>
            <dt className="text-ink-2">Annual quota <InfoTip metric="quotaMultiple" /></dt>
            <dd className="text-right">{usd(b.quota)}</dd>
            <dt className="text-ink-2">Base rate</dt>
            <dd className="text-right">{pct(b.baseRate, 2)}</dd>
            <dt className="text-ink-2">Rate above quota</dt>
            <dd className="text-right">{pct(b.accelRate, 2)}</dd>
          </dl>
        </Section>
        </div>

        <div className="order-1 space-y-4 lg:order-2 lg:col-span-2">
          <Section
            title={`At ${pct(att)} of quota, ${rep.repName.split(" ")[0]} earns ${usd(b.base + at.commission)}`}
            subtitle="Move the attainment slider to see the pay at any point."
          >
            <PayoutChart label="Payout curve from 0 to 200 percent attainment" data={curve} marker={att} />
            <label htmlFor="att" className="mt-2 block text-xs font-medium">Attainment: {pct(att)}</label>
            <input id="att" type="range" min={0} max={2} step={0.05} value={att} onChange={(e) => set("att", e.target.value)} className="w-full accent-[#257de0]" />
            <MathTable lines={[...at.math, { label: "Total pay (base + commission)", formula: `${usd(b.base)} base + commission`, value: b.base + at.commission }]} />
            <TableView>
              <SimpleTable head={["Attainment", { label: "Commission", metric: "commission" }, "Total pay"]} rows={curve.filter((_, k) => k % 2 === 0).map((p) => [pct(p.attainment), usd(p.commission), usd(p.totalPay)])} />
            </TableView>
          </Section>
        </div>
      </div>

      {/* 3. Plan rules that change behaviour */}
      <div className="grid gap-4 lg:grid-cols-2">
      <Section
        title={
          Math.abs(rvq.quarterlyTotal - rvq.rollingTotal) < 1
            ? "Rolling and quarterly quota pay the same for these bookings"
            : `Rolling quota pays ${usd(Math.abs(rvq.quarterlyTotal - rvq.rollingTotal))} ${rvq.rollingTotal < rvq.quarterlyTotal ? "less" : "more"} than quarterly for the same bookings`
        }
                takeaway="Do: use a rolling quota for FY27, so nobody gains by pushing a deal into the next quarter. Owner: RevOps, with the comp plan."
      >
        <div>
          <div>
            <h3 className="text-sm font-medium">Commission by quarter for {rep.repName}, Q1 to Q3</h3>
            <GroupedBars
              label="Commission by quarter under quarterly and rolling quota"
              data={rvq.rows.filter((r) => !r.quarter.startsWith("Q4")).map((r) => ({ label: r.quarter.slice(0, 2), quarterly: r.quarterly, rolling: r.rolling }))}
              keys={[
                { key: "quarterly", name: "Quarterly quota", color: NEUTRAL.muted },
                { key: "rolling", name: "Rolling quota", color: NEUTRAL.strong },
              ]}
            />
          </div>
        </div>
      </Section>
      <Section
        title={`A conditional draw pays ${owen.repName.split(" ")[0]} for ramp, not for time`}
        subtitle={`New-hire draw: ${owen.ramp?.sqos ?? 0} of ${owen.ramp?.target ?? 6} ramp SQOs so far.`}
        takeaway={`Do: tie the draw to certification and qualified opportunities. Made recoverable, it claws back ${usd(draws.totalNonRecoverable - draws.totalRecoverable)} over six months if the hire doesn't ramp. Owner: RevOps, before the next AE starts.`}
      >
          <div>
            <label className="mt-2 flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={certified} onChange={(e) => setCertified(e.target.checked)} /> Certified by sales management
            </label>
            <div className="mt-2 flex gap-4 text-sm">
              <div>Unconditional: <span className="font-semibold">{usd(draw.unconditional, { exact: true })}</span></div>
              <div>Conditional: <span className="font-semibold">{usd(draw.conditional, { exact: true })}</span></div>
            </div>
            <MathTable lines={draw.math} />
          </div>
      </Section>
      </div>

    </div>
  );
}
