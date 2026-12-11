"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { dealPayout, DEFAULT_COMP, drawSchedule, guardrails, payoutAt, payoutCurve, planBasics, recoverableDraw, rollingVsQuarterly, type CompInputs, type MathLine } from "@/lib/comp";
import { pct, usd } from "@/lib/format";
import { GroupedBars, PayoutChart } from "./charts";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { InfoTip, Pill, Section, SimpleTable, SourceNote, TableView, Disclosure } from "./ui";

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
  { key: "mpk", field: "multiProductKicker", label: "Multi-product kicker", min: 0, max: 0.05, step: 0.005, fmt: (v) => pct(v, 1) },
  { key: "myk", field: "multiYearKicker", label: "Multi-year kicker", min: 0, max: 0.06, step: 0.005, fmt: (v) => pct(v, 1) },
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

  const [acv, setAcv] = useState(80_000);
  const [years, setYears] = useState(3);
  const [multi, setMulti] = useState(true);
  const [certified, setCertified] = useState(true);

  const b = planBasics(c);
  const curve = payoutCurve(c);
  const at = payoutAt(c, att);
  const deal = dealPayout(c, acv, years, multi);
  const rvq = rollingVsQuarterly(c, rep.bookings);
  const owen = reps.find((r) => r.ramp) ?? rep;
  const draw = drawSchedule({ ...c, ote: owen.ote }, certified, owen.ramp?.sqos ?? 0, owen.ramp?.target ?? 6);

  // Share of FY26 elapsed at the snapshot: an AE is on pace when bookings ÷ annual quota ≥ this.
  const yearElapsed = Math.min(1, daysBetween("2026-01-01", SNAPSHOT) / 365);
  // Team cost of sales: every AE on a plan design (own OTE), paid on FY26 bookings to date.
  const teamOn = (design: CompInputs) =>
    reps.map((r) => {
      const rc = { ...design, ote: r.ote };
      const booked = r.bookings.reduce((a, x) => a + x, 0);
      const q = planBasics(rc).quota;
      return { r, booked, attainment: booked / q, commission: payoutAt(rc, booked / q).commission };
    });
  const options = [
    { name: "Your design", design: c },
    { name: "Default plan (4x, 50/50, 2x accel.)", design: { ...DEFAULT_COMP, ote: c.ote } },
    { name: "Tighter: 5x quota, 1.5x accel.", design: { ...DEFAULT_COMP, ote: c.ote, quotaMultiple: 5, acceleratorMultiple: 1.5 } },
  ].map((o) => {
    const t = teamOn(o.design);
    const booked = t.reduce((a, x) => a + x.booked, 0);
    const comm = t.reduce((a, x) => a + x.commission, 0);
    return { ...o, commission: comm, cos: comm / Math.max(1, booked), above: t.filter((x) => x.attainment >= yearElapsed).length };
  });
  const draws = recoverableDraw({ ...c, ote: owen.ote });
  const team = reps.map((r) => {
    const rc = { ...c, ote: r.ote };
    const booked = r.bookings.reduce((a, x) => a + x, 0);
    const q = planBasics(rc).quota;
    return { r, booked, attainment: booked / q, commission: payoutAt(rc, booked / q).commission };
  });
  const teamBooked = team.reduce((a, t) => a + t.booked, 0);
  const costOfSales = team.reduce((a, t) => a + t.commission, 0) / Math.max(1, teamBooked);
  const rails = guardrails(c, costOfSales);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="order-2">
        <Section title="Plan design" subtitle="Changes are kept in the URL.">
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

        <div className="order-1 space-y-4 lg:col-span-2">
          <Section
            title={`At ${pct(att)} of quota, ${rep.repName.split(" ")[0]} earns ${usd(b.base + at.commission)}`}
            subtitle="Total pay and commission across 0–200% attainment. Drag the slider to see the math at any point."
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

      <Disclosure summary={`What the plan costs: ${pct(costOfSales, 1)} of new ARR in variable pay, with guardrail checks`}>
      <Section title={`Variable cost of sales: ${pct(costOfSales, 1)} of new ARR`} subtitle="Every AE on this plan design, paid on FY26 bookings to date (annualized quota, so ramping AEs look low).">
        <div className="mb-4 flex flex-wrap gap-2">
          {rails.map((g) => (
            <Pill key={g.label} tone={g.ok ? "good" : "bad"}>
              {g.label}: {g.detail}
            </Pill>
          ))}
        </div>
        <SimpleTable rightFrom={2} head={["AE", "Segment", { label: "Booked FY26", metric: "bookings" }, { label: "Attainment", metric: "projectedAttainment" }, { label: "Commission", metric: "commission" }]} rows={team.map((t) => [t.r.repName, t.r.segment, usd(t.booked), pct(t.attainment), usd(t.commission)])} />
        <SourceNote>Cost of sales here is AE variable pay only. Fully loaded cost of sales also includes base pay, SDRs, SEs and managers.</SourceNote>
      </Section>
      </Disclosure>
      <Disclosure summary="Plan design choices: quarterly vs rolling quota, deal kickers, new-hire draws, plan options">
      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title={
            Math.abs(rvq.quarterlyTotal - rvq.rollingTotal) < 1
              ? "Rolling and quarterly quota pay the same for these bookings"
              : `Rolling quota pays ${usd(Math.abs(rvq.quarterlyTotal - rvq.rollingTotal))} ${rvq.rollingTotal < rvq.quarterlyTotal ? "less" : "more"} than quarterly for the same bookings`
          }
          subtitle={`${rep.repName}'s actual FY26 new-logo bookings by quarter (Q4 to date). Quarterly plans pay the accelerator on any quarter above its quota, even after a missed quarter.`}
          takeaway="A rolling (cumulative) quota stops sandbagging and deal-shifting between quarters: there is no prize for pushing a deal into a quarter that is already over plan."
        >
          <GroupedBars
            label="Commission by quarter under quarterly and rolling quota"
            data={rvq.rows.map((r) => ({ label: r.quarter, quarterly: r.quarterly, rolling: r.rolling }))}
            keys={[
              { key: "quarterly", name: "Quarterly quota", color: "#9ec5f2" },
              { key: "rolling", name: "Rolling quota", color: "#257de0" },
            ]}
          />
          <SimpleTable head={["Quarter", { label: "Booked", metric: "bookings" }, { label: "Quarterly plan", metric: "commission" }, { label: "Rolling plan", metric: "commission" }]} rows={[...rvq.rows.map((r) => [r.quarter, usd(r.booked), usd(r.quarterly), usd(r.rolling)]), ["Total", usd(rep.bookings.reduce((a, x) => a + x, 0)), usd(rvq.quarterlyTotal), usd(rvq.rollingTotal)]]} />
          <MathTable lines={rvq.math} />
        </Section>

        <Section title={`One deal: ${usd(deal.total)} commission`} subtitle="Kickers reward the deals the company wants more of: multi-product and multi-year.">
          <div className="grid grid-cols-3 gap-3 text-sm">
            <label className="text-xs font-medium">
              ACV
              <input type="number" min={5000} step={5000} value={acv} onChange={(e) => setAcv(Math.max(0, Number(e.target.value)))} className="mt-1 w-full rounded-md border border-black/15 px-2 py-1 text-sm" />
            </label>
            <label className="text-xs font-medium">
              Contract years
              <select value={years} onChange={(e) => setYears(Number(e.target.value))} className="mt-1 w-full rounded-md border border-black/15 bg-white px-2 py-1 text-sm">
                {[1, 2, 3].map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <label className="flex items-end gap-2 text-xs font-medium">
              <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
              Multi-product
            </label>
          </div>
          <MathTable lines={[...deal.math, { label: "Total for this deal", formula: "sum", value: deal.total }]} />

          <h3 className="mt-6 text-sm font-semibold">New-hire draw: {owen.repName} (ramping, {owen.ramp?.sqos ?? 0} of {owen.ramp?.target ?? 6} SQOs)</h3>
          <p className="mt-1 text-xs text-ink-2">Unconditional draws pay new hires regardless of activity. A conditional draw pays for certification and qualified opportunities, so the draw buys the behaviour that leads to pipeline.</p>
          <label className="mt-2 flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" checked={certified} onChange={(e) => setCertified(e.target.checked)} /> Certified by sales management
          </label>
          <div className="mt-2 flex gap-4 text-sm">
            <div>Unconditional: <span className="font-semibold">{usd(draw.unconditional, { exact: true })}</span></div>
            <div>Conditional: <span className="font-semibold">{usd(draw.conditional, { exact: true })}</span></div>
          </div>
          <MathTable lines={draw.math} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title={`A recoverable draw claws back ${usd(draws.totalNonRecoverable - draws.totalRecoverable)} over six months`}
          subtitle={`${owen.repName}'s plan: the same ${usd(draws.rows.reduce((a, r) => a + r.draw, 0))} unconditional draw as above (months 1–2 full, month 3 half), with commission ramping 0 → 100% of quota pace by month 6. Recoverable: unearned draw is repaid from later commission. Non-recoverable: the AE keeps it.`}
        >
          <SimpleTable
            head={["Month", { label: "Draw", metric: "draw" }, { label: "Commission earned", metric: "commission" }, "Paid (recoverable)", "Balance owed", "Paid (non-recoverable)"]}
            rows={[
              ...draws.rows.map((r) => [`M${r.month}`, usd(r.draw, { exact: true }), usd(r.earned, { exact: true }), usd(r.paidRecoverable, { exact: true }), usd(r.balance, { exact: true }), usd(r.paidNonRecoverable, { exact: true })]),
              [<strong key="t">Total</strong>, "", "", <strong key="r">{usd(draws.totalRecoverable, { exact: true })}</strong>, usd(draws.unrecovered, { exact: true }), <strong key="n">{usd(draws.totalNonRecoverable, { exact: true })}</strong>],
            ]}
          />
          <SourceNote>Recoverable protects the company if the hire doesn&apos;t ramp; non-recoverable is easier to recruit with. The conditional draw above is a third option: pay for certification and SQOs.</SourceNote>
        </Section>
        <Section
          title={`${options[0].name} costs ${pct(options[0].cos, 1)} of new ARR; the tighter plan ${pct(options[2].cos, 1)}`}
          subtitle="Variable cost of sales for the same FY26 bookings under three plan designs."
        >
          <SimpleTable
            head={["Plan", { label: "Commission", metric: "commission" }, { label: "Cost of sales", metric: "costOfSales" }, "AEs on pace for quota"]}
            rows={options.map((o) => [o.name, usd(o.commission), <Pill key={o.name} tone={o.cos <= 0.15 ? "good" : "bad"}>{pct(o.cos, 1)}</Pill>, `${o.above} of ${reps.length}`])}
          />
          <SourceNote>{`Guardrail: variable cost of sales ≤ 15% of new ARR. On pace = FY26 bookings at or above the share of annual quota for the ${pct(yearElapsed)} of the year gone. Raising quota lowers cost but also the number of reps who make plan, which drives attrition.`}</SourceNote>
        </Section>
      </div>

      </Disclosure>
    </div>
  );
}
