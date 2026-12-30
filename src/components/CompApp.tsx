"use client";
import Link from "next/link";
import { useState } from "react";
import { MANAGERS } from "@/lib/team";
import { useLiveParams } from "@/lib/useLiveParams";
import { DEFAULT_COMP, fy27Commission, payoutAt, planBasics, type CompInputs, type Seat } from "@/lib/comp";
import { pct, usd } from "@/lib/format";
import { daysBetween, SNAPSHOT } from "@/lib/metrics";
import { segment as segmentButton } from "@/lib/controls";
import { Section } from "./ui";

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
];
const SEGS = ["SMB", "MM", "ENT"] as const;
const CLEAR = Object.fromEntries([...KNOBS.map((k) => k.key), ...SEGS.map((g) => `q_${g}`)].concat("floor", "lq").map((k) => [k, null]));
const GRID = "grid grid-cols-3 items-center gap-x-2 gap-y-1.5 px-2 @min-[33rem]:grid-cols-[104px_56px_repeat(3,minmax(0,1fr))_104px] @min-[33rem]:gap-x-2 @min-[50rem]:grid-cols-[150px_80px_repeat(3,minmax(0,1fr))_230px] @min-[50rem]:gap-x-4";

export function CompApp({ reps, team: fy27 }: { reps: CompRep[]; team: { /** New ARR each segment sells on today's pipeline, and on the plan. */ today: Record<string, number>; planned: Record<string, number>; keep: Record<string, number>; hires: { segment: string; ote: number; share: number; firm: boolean }[] } }) {
  const { sp, edit } = useLiveParams();
  /** The reader's own plan, kept while they look at another one. */
  const [saved, setSaved] = useState<Record<string, string | null> | null>(null);
  const rep = reps.find((r) => r.repId === sp.get("rep")) ?? reps.find((r) => r.segment === "MM")!;
  const c: CompInputs = { ...DEFAULT_COMP, ote: rep.ote };
  for (const k of KNOBS) {
    const v = sp.get(k.key);
    if (v !== null && Number.isFinite(Number(v))) (c[k.field] as number) = Math.min(k.max, Math.max(k.min, Number(v)));
  }
  // Only the hires the planner advises get a letter.
  const hires = fy27.hires.filter((h) => h.firm);
  const onHold = fy27.hires.length - hires.length;
  // Each segment can carry its own quota; ?qm= sets all three.
  const own = Object.fromEntries(SEGS.map((g) => { const v = Number(sp.get(`q_${g}`)); return [g, v >= 2 && v <= 7 ? v : c.quotaMultiple]; })) as Record<string, number>;
  // One AE's own quota wins over the segment's; it sits in the same map under their id.
  const letters = Object.fromEntries((sp.get("lq") ?? "").split(",").map((x) => x.split(":")).filter(([id, v]) => id && Number(v) >= 2 && Number(v) <= 7).map(([id, v]) => [id, Number(v)]));
  Object.assign(own, letters);
  c.quotaMultiple = own[rep.repId] ?? own[rep.segment];
  // A floor tops pay up to a share of OTE when commission falls short. Below 55% it adds nothing to a 50% base.
  const floorIn = Number(sp.get("floor") ?? 0);
  const floor = floorIn >= 0.55 && floorIn <= 0.9 ? floorIn : 0;
  const set = (key: string, value: string | null) => edit({ [key]: value });


  // Team cost of sales: every AE on a plan design (own OTE), paid on FY26 bookings annualized to a full year,
  // so attainment and accelerators reflect a whole plan year rather than ~87% of one.
  const yearElapsed = Math.min(1, daysBetween("2026-01-01", SNAPSHOT) / 365);
  const teamOn = (design: CompInputs, multiples?: Record<string, number>) =>
    reps.map((r) => {
      const rc = { ...design, ote: r.ote, quotaMultiple: multiples?.[r.segment] ?? design.quotaMultiple };
      const booked = r.bookings.reduce((a, x) => a + x, 0) / yearElapsed;
      const q = planBasics(rc).quota;
      return { r, booked, attainment: booked / q, commission: payoutAt(rc, booked / q).commission };
    });
  const isDefault = KNOBS.every((k) => k.key === "qm" || c[k.field] === DEFAULT_COMP[k.field]) && SEGS.every((g) => own[g] === 4) && !floor && !Object.keys(letters).length;
  const baseTeam = teamOn(DEFAULT_COMP);
  // FY27: today's AEs after attrition, plus the hires the planner approves, each selling as in FY26. Hires and AEs still ramping count at the team average.
  const judged = baseTeam.filter((t) => !t.r.ramp);
  const mean = judged.reduce((a, t) => a + t.booked, 0) / Math.max(1, judged.reduce((a, t) => a + t.booked / t.attainment, 0));
  const seats: (Seat & { segment: string; id: string; name: string; ramping: boolean })[] = [
    ...baseTeam.map((t) => ({ id: t.r.repId, name: t.r.repName, ramping: !!t.r.ramp, segment: t.r.segment, ote: t.r.ote, share: fy27.keep[t.r.segment] ?? 1, index: t.r.ramp ? 1 : t.attainment / mean, hire: false })),
    ...hires.map((h, k) => { const same = hires.filter((y) => y.segment === h.segment); return { ...h, id: `new${k}`, name: `New ${h.segment} AE${same.length > 1 ? ` ${same.indexOf(h) + 1}` : ""}`, ramping: false, index: 1, hire: true }; }),
  ];
  /** Quota handed out: each seat's quota for the part of the year it is filled. */
  const handed = (g: string | null, q: Record<string, number>, who: typeof seats) => who.filter((x) => !g || x.segment === g).reduce((a, x) => a + x.share * x.ote * (q[x.id] ?? q[x.segment]), 0);
  type Levels = Record<string, number>;
  const flat = (v: number): Levels => Object.fromEntries(SEGS.map((g) => [g, v]));
  /** The level that makes a segment's AEs add up to what the planner says it sells. */
  const levels = (sells: Record<string, number>, who: typeof seats): Levels => Object.fromEntries(SEGS.map((g) => [g, (sells[g] ?? 0) / Math.max(1, fy27Commission({ ...DEFAULT_COMP }, who.filter((x) => x.segment === g), 1).arr)]));
  const staff = seats.filter((x) => !x.hire);
  const CASES = [
    { id: "today", name: "Today's pipeline", note: "today's AEs, no fixes", who: staff, l: levels(fy27.today, staff) },
    { id: "plan", name: "The FY27 plan", note: "the planner's fixes and hires", who: seats, l: levels(fy27.planned, seats) },
    { id: "strong", name: "A strong year", note: "each segment at 110% of quota", who: seats, l: flat(1.1) },
  ];
  const chosen = CASES.find((x) => x.id === sp.get("yr")) ?? CASES[1];
  const need = Math.ceil(0.6 * chosen.who.length);
  type Cost = { commission: number; arr: number; atQuota: number };
  /** Every seat at its own quota, added up. */
  const add = (xs: Cost[]) => { const t = xs.reduce((a, x) => ({ commission: a.commission + x.commission, arr: a.arr + x.arr, atQuota: a.atQuota + x.atQuota }), { commission: 0, arr: 0, atQuota: 0 }); return { ...t, share: t.commission / Math.max(1, t.arr) }; };
  const cost = (q: Record<string, number>, k: { who: typeof seats; l: Levels }, design = c) => add(k.who.map((x) => fy27Commission({ ...design, quotaMultiple: q[x.id] ?? q[x.segment] }, [x], k.l[x.segment])));
  const all = (m: number) => Object.fromEntries(SEGS.map((g) => [g, m])) as Record<string, number>;
  const passes = (x: { share: number; atQuota: number }) => x.share <= 0.15 && x.atQuota >= need;
  const sel = cost(own, chosen);
  const cur = cost(all(4), chosen, DEFAULT_COMP);
  const pick = (q: Record<string, number>) => edit({ qm: null, att: null, ...Object.fromEntries(SEGS.map((g) => [`q_${g}`, q[g] === 4 ? null : String(q[g])])) });
  // Every seat for a full year at this sales level: what it books, and what it earns on today's plan and on this one.
  const peopleAt = (k: { who: typeof seats; l: Levels }) => k.who.map((x) => {
    const booked = k.l[x.segment] * x.index * 4 * x.ote;
    const on = (d: CompInputs, m: number, fl = 0) => { const rc = { ...d, ote: x.ote, quotaMultiple: m }; const reach = booked / planBasics(rc).quota; return { reach, pay: Math.max(fl * x.ote, planBasics(rc).base + payoutAt(rc, reach).commission) }; };
    return { ...x, booked, was: on(DEFAULT_COMP, 4), now: on(c, own[x.id] ?? own[x.segment], floor) };
  });
  const people = peopleAt(chosen);
  /** What the plan costs beyond today's: base pay and commission, for the part of the year each seat works. */
  const extra = people.reduce((a, x) => a + x.share * (x.now.pay - x.was.pay), 0);


  const terms = KNOBS.filter((k) => k.key !== "qm").map((k) => ({ id: `c-${k.key}`, label: k.key === "mix" ? "Base / variable pay" : "Accelerator past quota", was: k.fmt(DEFAULT_COMP[k.field] as number), now: k.fmt(c[k.field] as number), min: k.min, max: k.max, step: k.step, value: c[k.field] as number, set: (y: number) => set(k.key, String(y)) }));
  const oteOf = (g: string) => chosen.who.find((x) => x.segment === g)?.ote ?? 0;
  const [quotaAll, sellsAll] = [handed(null, own, chosen.who), sel.arr];
  const quotaPlan = handed(null, own, seats);
  const same = (p: Record<string, number>, q: Record<string, number>) => [...new Set([...Object.keys(p), ...Object.keys(q)])].every((g) => p[g] === q[g]);
  /** One plan in one sales case, on every line the decision turns on. */
  const judge = (q: Record<string, number>, d: CompInputs, fl = 0) => {
    const payOn = (k: { who: typeof seats; l: Levels }) => k.who.map((x) => { const rc = { ...d, ote: x.ote, quotaMultiple: q[x.id] ?? q[x.segment] }; const booked = k.l[x.segment] * x.index * 4 * x.ote; return { x, earned: planBasics(rc).base + payoutAt(rc, booked / planBasics(rc).quota).commission }; }).map((y) => ({ ...y, pay: Math.max(y.earned, fl * y.x.ote), top: Math.max(0, fl * y.x.ote - y.earned) }));
    const raw = cost(q, chosen, d);
    // A top-up is paid like commission, so it counts toward the 15% limit.
    const topUp = payOn(chosen).reduce((n, y) => n + y.x.share * y.top, 0);
    const k = { ...raw, share: (raw.commission + topUp) / Math.max(1, raw.arr) };
    /** Commission and top-ups as a share of sales in every case, so the verdict never depends on the case shown. */
    const shares = CASES.map((y) => { const z = cost(q, y, d); return { y, v: (z.commission + payOn(y).reduce((n, p) => n + p.x.share * p.top, 0)) / Math.max(1, z.arr) }; });
    const over = shares.filter((s) => s.v > 0.1505);
    const topToday = payOn(CASES[0]).reduce((n, y) => n + y.x.share * y.top, 0);
    const odd = (f: (v: number) => boolean) => [...SEGS.filter((g) => f(q[g])), ...seats.filter((x) => q[x.id] !== undefined && f(q[x.id])).map((x) => x.name.split(" ")[0] === "New" ? x.name : x.name.split(" ")[0])];
    const [under4, over6] = [odd((v) => v < 4), odd((v) => v > 6)];
    const bad = [under4.length ? `${SEGS.every((g) => q[g] < 4) ? "quota" : `${under4.join(" and ")} quota`} below 4x` : "", over6.length ? "quota above 6x" : "", d.baseShare < 0.4 || d.baseShare > 0.6 ? `base pay ${pct(d.baseShare)}` : "", over.length ? `commission reaches ${pct(Math.max(...over.map((s) => s.v)), 1)}${over.length === 3 ? " in every case" : " " + ( `if ${over.map((s) => ({ today: "pipeline stays as it is", plan: "the FY27 plan holds", strong: "the year is strong" })[s.y.id as "today"]).join(" or ")}`)} (the limit is 15%)` : ""].filter(Boolean);
    /** Breaks only the 15% limit, and only if pipeline stays as it is: the CFO can grant that for a year. */
    const waive = bad.length === 1 && over.length === 1 && over[0].y.id === "today";
    return { ...k, q, d, bad, waive, topUp, topToday, budget: payOn(chosen).reduce((n, y) => n + y.x.share * y.pay, 0), low: payOn(CASES[0]).filter((y) => y.pay / y.x.ote < 0.8).map((y) => y.x.name.split(" ")[0]) };
  };
  const [keep, yours] = [judge(all(4), DEFAULT_COMP), judge(own, c, floor)];
  const safe = judge(all(4), DEFAULT_COMP, 0.8);
  /** Commission with the floor's top-ups, as a share of sales, if pipeline stays as today: the case the floor is for. */
  const flatShare = (() => { const raw = cost(all(4), CASES[0], DEFAULT_COMP); return (raw.commission + safe.topToday) / Math.max(1, raw.arr); })();
  // Every allowed plan: quota 4x to 6x and base pay 40 to 60%. Most AEs at quota, then fewest under 80% of OTE if pipeline stays put, then cheapest.
  // A higher quota never gets more AEs there, so 4x is always among the best and only the pay mix is left to choose.
  const best = [0.4, 0.45, 0.5, 0.55, 0.6].map((m) => judge(all(4), { ...DEFAULT_COMP, baseShare: m })).filter((v) => !v.bad.length).sort((p, q) => q.atQuota - p.atQuota || p.low.length - q.low.length || p.budget - q.budget)[0] ?? keep;
  const helps = best.low.length < keep.low.length;
  const mixOf = (v: number) => `${Math.round(v * 100)}/${Math.round((1 - v) * 100)}`;
  /** What a seat costs the budget: its full-year pay, for the part of the year it is filled. */
  const cases = CASES.map((x) => { const xs = peopleAt(x); return { ...x, xs, cost: cost(own, x), was: cost(all(4), x, DEFAULT_COMP), budget: xs.reduce((n, y) => n + y.share * y.now.pay, 0), budgetWas: xs.reduce((n, y) => n + y.share * y.was.pay, 0) }; });
  // A fixed axis from 40% to 170% of OTE, so a slider moves the dots and never the scale.
  /** Each AE's pay in every sales case, as a share of OTE. */
  const seat = people.find((x) => x.id === sp.get("rep")) ?? people.find((x) => x.id === rep.repId) ?? people[0];
  c.ote = seat.ote;
  c.quotaMultiple = own[seat.id] ?? own[seat.segment];
  const b = planBasics(c);
  // The calculator opens where that AE lands at this sales level, so it matches their row.
  const paceAtt = Math.min(3, seat.now.reach);
  const att = Math.min(3, Math.max(0, Number(sp.get("att") ?? paceAtt) || 0));
  const topUpAt = (v: number) => Math.max(0, floor * seat.ote - b.base - payoutAt(c, v).commission);
  const at = payoutAt(c, att);
  const payNow = b.base + at.commission + topUpAt(att);
  const delta = (v: number) => `${v > 0 ? "+" : "−"}${usd(Math.abs(v))}`;
  const and = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");
  const asToday = { ...DEFAULT_COMP, ote: seat.ote };
  const payAsToday = planBasics(asToday).base + payoutAt(asToday, (att * b.quota) / planBasics(asToday).quota).commission;
  /** The picked AE's pay at every level of sales, drawn beside the sliders that bend it. */
  const panel = () => {
    const reachMax = Math.max(att, ...people.map((q) => q.now.reach));
    const X = Math.max(1.6, Math.min(3, Math.ceil(reachMax * 5) / 5));
    const payAt = (v: number) => b.base + payoutAt(c, v).commission + topUpAt(v);
    const todayAt = (v: number) => planBasics(asToday).base + payoutAt(asToday, (v * b.quota) / planBasics(asToday).quota).commission;
    const Y = Math.ceil((Math.max(payAt(X), todayAt(X)) / seat.ote) * 2) / 2 * seat.ote;
    const [x, y] = [(v: number) => (Math.min(X, v) / X) * 100, (v: number) => 100 - (v / Y) * 100];
    const ticks = Array.from({ length: Math.round((Y / seat.ote) * 2) + 1 }, (_, k) => k / 2);
    const steps = Array.from({ length: 81 }, (_, k) => (k * X) / 80);
    const path = (f: (v: number) => number) => steps.map((v, k) => `${k ? "L" : "M"}${x(v).toFixed(2)} ${y(f(v)).toFixed(2)}`).join(" ");
    /** Pay as a share of OTE depends only on the share of quota sold, so every AE sits on the one line. */
    const dots = [...people].sort((p, q) => p.now.reach - q.now.reach);
    const parts = at.math.filter((m) => !/^(Bookings|Total)/.test(m.label));
    return (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h3 aria-live="polite" className="text-base font-semibold">At {pct(att)} of quota, {seat.name} earns {usd(payNow)}{!isDefault && Math.abs(payNow - payAsToday) > 500 && <span className="font-normal text-ink-2">, {usd(payAsToday)} on today&apos;s plan</span>}</h3>
          <span role="group" aria-label={`${seat.name}'s quota`} className="flex items-center gap-2"><span className="text-ink-2">Quota</span><button type="button" aria-label={`Lower ${seat.name}'s quota`} disabled={(own[seat.id] ?? own[seat.segment]) <= 2} onClick={() => nudge(seat, -0.25)} className={segmentButton(false)}>−</button><strong aria-live="polite" className="font-semibold">{usd(b.quota)}</strong><button type="button" aria-label={`Raise ${seat.name}'s quota`} disabled={(own[seat.id] ?? own[seat.segment]) >= 7} onClick={() => nudge(seat, 0.25)} className={segmentButton(false)}>+</button></span>
        </div>
        <div className="mt-3 grid grid-cols-[44px_minmax(0,1fr)] gap-x-2">
          <span aria-hidden className="relative text-right text-xs text-ink-2">{ticks.map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(v * seat.ote)}%` }}>{pct(v)}</span>)}</span>
          <div role="img" aria-label={`Pay against quota for ${seat.name}: ${[0.8, 1, 1.2, 1.5].map((v) => `${usd(payAt(v))} at ${pct(v)}`).join(", ")}`} className="relative h-56">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none">
              {ticks.map((v) => <path key={v} d={`M0 ${y(v * seat.ote)}H100`} stroke="#e4e6ea" vectorEffect="non-scaling-stroke" />)}
              <path d={`M0 ${y(seat.ote * 0.8)}H100`} stroke="#c24a4b" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
              <path d={`M${x(1)} 0V100`} stroke="#0f1729" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              {!isDefault && <path d={path(todayAt)} stroke="#8b9bb0" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
              <path d={path(payAt)} stroke="#257de0" strokeWidth="3" vectorEffect="non-scaling-stroke" />
              <path d={`M${x(att)} ${y(payNow)}V100`} stroke="#257de0" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="absolute left-1 -translate-y-full pb-0.5 text-xs text-[#a32020]" style={{ top: `${y(seat.ote * 0.8)}%` }}>80% of OTE</span>
            <span className="absolute top-0 pl-1.5 text-xs font-medium" style={{ left: `${x(1)}%` }}>Quota, {usd(b.quota)}</span>
            {dots.map((d) => { const v = d.now.pay / d.ote; const mine = d.id === seat.id; return <button key={d.id} type="button" title={`${d.name}: ${pct(d.now.reach)} of quota, ${pct(v)} of OTE`} aria-label={`${d.name}: ${pct(d.now.reach)} of quota, ${pct(v)} of OTE`} aria-pressed={mine} onClick={() => edit({ rep: d.id, att: null })} className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${mine ? "z-10 size-4" : "size-3 hover:ring-ink/40"}`} style={{ left: `${x(d.now.reach)}%`, top: `${100 - ((v * seat.ote) / Y) * 100}%`, background: v < 0.795 ? "#c24a4b" : d.now.reach >= 0.995 ? "#5a9a70" : mine ? "#257de0" : "#8b9bb0" }} />; })}
            {dots.filter((d, k) => d.id === seat.id || ((k === 0 || k === dots.length - 1) && Math.abs(d.now.reach - seat.now.reach) > 0.25)).map((d) => <span key={d.id} aria-hidden className={`pointer-events-none absolute whitespace-nowrap text-xs ${d.id === seat.id ? "font-semibold" : "text-ink-2"} ${d.now.reach / X > 0.7 ? "-translate-x-full pr-3" : "pl-3"}`} style={{ left: `${x(d.now.reach)}%`, top: `calc(${100 - ((d.now.pay / d.ote) * seat.ote / Y) * 100}% + 4px)` }}>{d.name.replace(/^New /, "New ").split(" ").slice(0, d.name.startsWith("New") ? 2 : 1).join(" ")}</span>)}
            <span className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#257de0] bg-white" style={{ left: `${x(att)}%`, top: `${y(payNow)}%` }} />
          </div>
          <span /><input type="range" min={0} max={X} step={0.01} value={Math.min(X, att)} aria-label="Share of quota sold" aria-valuetext={`${pct(att)} of quota: ${usd(payNow)}`} onChange={(e) => set("att", e.target.value)} className="-mx-2 mt-1 w-[calc(100%+16px)] accent-[#257de0]" />
          <span /><span aria-hidden className="relative h-4 text-xs text-ink-2">{[0, 0.25, 0.5, 0.75, 1].map((q) => q * X).map((v) => <span key={v} className={`absolute ${v === 0.75 * X ? "max-sm:hidden" : ""} ${v === 0 ? "" : v === X ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${x(v)}%` }}>{pct(v)}</span>)}</span>
        </div>
        <p className="mt-2 text-xs text-ink-2">{usd(b.base)} base{parts.map((m) => ` + ${m.formula} (${usd(m.value)})`).join("")}{topUpAt(att) > 0 ? ` + ${usd(topUpAt(att))} floor top-up` : ""} = <strong className="font-semibold text-ink">{usd(payNow)}</strong>. Drag to any level of sales.</p>
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2"><span>Up = pay, share of OTE. Across = share of quota.</span><span>Each dot is an AE in the case &quot;{chosen.name.toLowerCase().replace("fy27", "FY27")}&quot;; pick one.</span>{!isDefault && <span className="flex items-center gap-1.5"><span aria-hidden className="w-4 border-t-2 border-dashed border-[#8b9bb0]" />Today&apos;s plan</span>}</p>
      </div>
    );
  };

  const sliders = Object.fromEntries([...KNOBS.map((k) => k.key), ...SEGS.map((g) => `q_${g}`), "floor", "lq"].map((k) => [k, sp.get(k)]));
  const plain = same(own, all(4)) && c.acceleratorMultiple === DEFAULT_COMP.acceleratorMultiple;
  const onBest = plain && !isDefault && !floor && c.baseShare === best.d.baseShare;
  const onSafe = plain && floor === 0.8 && c.baseShare === DEFAULT_COMP.baseShare;
  const custom = !isDefault && !onBest && !onSafe;
  /** Loads a plan into the sliders, and keeps the reader's own to come back to. */
  const load = (p: Record<string, string | null>) => { if (custom) setSaved(sliders); edit({ ...CLEAR, ...p }); };
  type Plan = { q: Record<string, number>; d: CompInputs; fl: number };
  /** A plan as it sits in the link. */
  const planIn = (get: (k: string) => string | null): Plan => {
    const d: CompInputs = { ...DEFAULT_COMP };
    for (const k of KNOBS) { const v = get(k.key); if (v !== null && Number.isFinite(Number(v))) (d[k.field] as number) = Math.min(k.max, Math.max(k.min, Number(v))); }
    const q: Record<string, number> = Object.fromEntries(SEGS.map((g) => { const v = Number(get(`q_${g}`)); return [g, v >= 2 && v <= 7 ? v : d.quotaMultiple]; }));
    for (const x of (get("lq") ?? "").split(",")) { const [id, v] = x.split(":"); if (id && Number(v) >= 2 && Number(v) <= 7) q[id] = Number(v); }
    const f = Number(get("floor") ?? 0);
    return { q, d, fl: f >= 0.55 && f <= 0.9 ? f : 0 };
  };
  /** One plan in one sales case: what it pays, who falls short, who gets there. */
  const cell = (p: Plan, k: (typeof CASES)[number]) => {
    const xs = k.who.map((x) => { const rc = { ...p.d, ote: x.ote, quotaMultiple: p.q[x.id] ?? p.q[x.segment] }; const booked = k.l[x.segment] * x.index * 4 * x.ote; const reach = booked / planBasics(rc).quota; return { x, reach, pay: Math.max(p.fl * x.ote, planBasics(rc).base + payoutAt(rc, reach).commission) }; });
    return { pay: xs.reduce((n, y) => n + y.x.share * y.pay, 0), low: xs.filter((y) => y.pay / y.x.ote < 0.795).length, hit: xs.filter((y) => y.reach >= 0.995).length, of: xs.length };
  };
  const mineNow = custom ? planIn((k) => sp.get(k)) : saved ? planIn((k) => saved[k] ?? null) : null;
  const presets = [
    { name: "Today's plan", note: "4x quota, 50/50 pay, no floor", on: isDefault, plan: planIn(() => null), use: {} as Record<string, string | null> },
    { name: "80% pay floor", note: flatShare > 0.1505 ? `needs an exception: commission is ${pct(flatShare, 1)} if pipeline stays as it is` : "today's plan, topped up to 80% of OTE", on: onSafe, plan: planIn((k) => (k === "floor" ? "0.8" : null)), use: { floor: "0.8" } as Record<string, string | null> },
    ...(helps ? [{ name: `${mixOf(best.d.baseShare)} pay`, note: "more base, less commission", on: onBest, plan: planIn((k) => (k === "mix" ? String(best.d.baseShare) : null)), use: { mix: String(best.d.baseShare) } as Record<string, string | null> }] : []),
    ...(mineNow ? [{ name: "My plan", note: custom && yours.bad.length ? `breaks a rule: ${and(yours.bad)}` : "from the sliders", on: custom, plan: mineNow, use: custom ? null : saved }] : []),
  ];
  /** The sales case this plan moves pay in the most, for a plan that changes nothing in the case shown. */
  const swing = cases.map((k) => ({ k, d: k.budget - k.budgetWas })).sort((p, q) => Math.abs(q.d) - Math.abs(p.d))[0];
  const now0 = presets[0];
  /** Moves one AE's quota by a quarter turn of their OTE; back at the segment's level the letter is standard again. */
  const nudge = (x: (typeof people)[number], by: number) => { const v = Math.min(7, Math.max(2, (own[x.id] ?? own[x.segment]) + by)); const next = { ...letters, [x.id]: v }; if (v === own[x.segment]) delete next[x.id]; edit({ att: null, lq: Object.keys(next).length ? Object.entries(next).map((y) => y.join(":")).join(",") : null }); };
  /** What each AE sells if pipeline stays as today, as a share of the quota in their letter. */
  const flatCase = new Map(cases[0].xs.map((x) => [x.id, x.now]));
  const bareCase = new Map(cases[0].xs.map((x) => [x.id, x.was]));
  /** Whether a letter can go: hires get theirs with the offer, and AEs who would fall short of 80% of OTE wait for the floor. */
  const letter = (x: (typeof people)[number]) => { const m = own[x.id] ?? own[x.segment]; const t0 = flatCase.get(x.id); return m < 4 || m > 6 ? { text: "Hold", why: m < 4 ? "under 4x OTE" : "over 6x OTE", bad: true } : x.hire ? { text: "With the offer", why: `${pct(x.share)} of a year`, bad: false } : t0 && t0.pay / x.ote < 0.795 ? { text: "Hold for the floor", why: x.now.pay / x.ote < 0.795 ? "under 80% of OTE" : "under 80% if flat", bad: true } : floor && bareCase.get(x.id) && bareCase.get(x.id)!.pay / x.ote < 0.795 ? { text: "Hold", why: "until the floor is approved", bad: true } : { text: "Ready", why: x.ramping ? "still ramping" : "", bad: false }; };
  const status = people.map(letter);
  const lifted = people.filter((x) => x.now.pay - x.was.pay > 500).length;
  const nobodyPast = people.every((x) => x.now.reach <= 1);

  return (
    <div className="space-y-4">
      {/* 1. What it costs: the CFO view */}
      <Section
        title={isDefault
          ? `Keep 4x: ${keep.atQuota ? `${keep.atQuota} of ${chosen.who.length} AEs reach quota, and no allowed quota gets more there` : `no allowed quota gets any AE to target on ${chosen.id === "today" ? "today's pipeline" : chosen.id === "plan" ? "the FY27 plan" : "a strong year"}`}${keep.low.length > safe.low.length ? `. An 80% pay floor would protect ${keep.low.length - safe.low.length} AEs if pipeline stays as it is, for ${usd(safe.topToday)}` : ""}`
          : `${onBest ? `${mixOf(c.baseShare)} pay` : onSafe ? "An 80% pay floor" : "Your plan"} ${Math.abs(extra) < 500 ? (Math.abs(swing.d) > 500 ? `costs the same as today's here, but ${usd(Math.abs(swing.d))} ${swing.d > 0 ? "more" : "less"} in the case "${swing.k.name.toLowerCase()}"` : "costs the same as today's") : `costs ${usd(Math.abs(extra))} ${extra > 0 ? "more" : "less"} on ${chosen.id === "today" ? "today's pipeline" : chosen.id === "plan" ? "the FY27 plan" : "a strong year"}`}, and ${yours.low.length === keep.low.length ? `leaves ${yours.low.length} AEs` : `${yours.low.length < keep.low.length ? "cuts" : "raises"} the AEs`} under 80% of OTE${yours.low.length === keep.low.length ? "" : ` from ${keep.low.length} to ${yours.low.length}`} if pipeline stays as it is${yours.bad.length ? `. It breaks ${yours.bad.length === 1 ? "a rule" : `${yours.bad.length} rules`}: ${and(yours.bad)}` : ""}`}
        subtitle={`Three sales cases, each built by segment from the hiring planner: today's pipeline with today's AEs; the plan with its fixes and ${hires.length} hires, including any that wait for pipeline${onHold ? ` (the ${onHold} on hold are left out)` : ""}; and 110% of quota everywhere. A segment's sales are shared by each AE's FY26 level; hires and AEs still ramping, like Owen, count at the team average. Quota handed out counts only the part of the year each AE works. Sales stay the same whatever the quota, so every quota is tested on the same results. Pay is for a full year; the budget and commission totals count only the part of the year each AE works. A healthy team has 60–70% of AEs at quota.`}
        takeaway={`Do: ${isDefault || onBest || onSafe
          ? `${chosen.id === "strong" ? `set aside ${usd(cases[2].was.commission - cases[1].was.commission)} more commission than the plan needs, in case the team sells ${usd(cases[2].cost.arr)}` : `close the gap with pipeline, not a lower quota: the plan rests on ${usd(cases[1].cost.arr)} of sales, not on the ${usd(quotaPlan)} of quota in the letters`}.${keep.low.length > safe.low.length ? ` Ask the CFO for the pay floor before letters go out on December 15: it keeps ${and(keep.low)} at 80% of OTE or more, for ${usd(CASES[1].id === chosen.id ? safe.topUp : safe.topToday)} if ${CASES[1].id === chosen.id ? "the plan works" : "pipeline stays as today"}.${flatShare > 0.1505 ? ` If pipeline stays as today, commission reaches ${pct(flatShare, 1)} of sales against the 15% limit, so ask for a one-year exception with it.` : ""}` : ""}`
          : `${yours.waive ? `ask the CFO for a one-year exception with this plan: ${yours.bad[0]}` : yours.bad.length ? `don't send this plan: ${and(yours.bad)}` : sel.atQuota < cur.atQuota ? "don't send this plan: fewer AEs reach quota" : yours.low.length < keep.low.length || sel.atQuota > cur.atQuota ? "take this trade to the CFO" : extra < -500 ? "weigh the saving against the AEs who lose pay: this moves nobody to quota" : lifted ? `keep today's plan: this one raises pay for ${lifted} AE${lifted === 1 ? "" : "s"} but moves nobody to quota` : Math.abs(swing.d) > 500 ? "keep today's plan: this one only changes pay in the best sales case and moves nobody to quota" : "keep today's plan: this one changes nobody's pay"}.`} Owner: ${MANAGERS.RevOps}, with the CFO.`}
      >
        <div className="tabular text-sm">
          <div className="min-w-0">
          <h3 className="font-semibold">What each plan pays in each sales case: pick a box to see it AE by AE</h3>
          <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 md:grid-cols-[170px_repeat(3,minmax(0,1fr))]">
            <span className="max-md:hidden" />
            {CASES.map((k) => <span key={k.id} className="px-1 text-xs text-ink-2"><span className="block font-semibold text-ink">{k.name}</span>{usd(cases.find((y) => y.id === k.id)!.cost.arr)} of sales<span className="max-md:hidden">, {k.note}</span></span>)}
            {presets.map((p) => <div key={p.name} role="group" aria-label={p.name} className="contents">
              <span className="self-center max-md:col-span-3 max-md:mt-1"><span className="font-semibold">{p.name}</span><span className={`block text-xs ${/^(breaks|needs)/.test(p.note) ? "font-medium text-[#a32020]" : "text-ink-2"}`}>{p.note.replace(/^./, (x) => x.toUpperCase())}</span></span>
              {CASES.map((k) => { const v = cell(p.plan, k); const d = v.pay - cell(now0.plan, k).pay; const here = p.on && k.id === chosen.id; return (
                <button key={k.id} type="button" aria-pressed={here} aria-label={`${p.name}, ${k.name}: ${usd(v.pay)} of pay, ${v.low} of ${v.of} AEs under 80% of OTE`} onClick={() => { const c0 = { yr: k.id === "plan" ? null : k.id, att: null }; if (p.on || !p.use) edit(c0); else { if (custom) setSaved(sliders); edit({ ...CLEAR, ...p.use, ...c0 }); } }} className={`rounded-lg border px-3 py-2.5 text-left max-sm:px-2 ${here ? "border-[#257de0] bg-[#e9f2fc] ring-1 ring-[#257de0]" : "border-black/15 bg-white hover:border-black/45"}`}>
                  <span className="flex flex-wrap items-baseline gap-x-2"><span className="text-lg font-semibold">{usd(v.pay)}</span>{p !== now0 && <span className="text-xs text-ink-2">{Math.abs(d) < 500 ? "same" : delta(d)}</span>}</span>
                  <span aria-hidden className="mt-1.5 flex gap-px">{Array.from({ length: v.of }, (_, i) => <span key={i} className={`h-2 max-w-3 flex-1 ${i < v.low ? "bg-[#cf6a6b]" : i >= v.of - v.hit ? "bg-[#5a9a70]" : "bg-[#c3ccd9]"}`} />)}</span>
                  <span className={`mt-1 block text-xs ${v.low ? "font-medium text-[#a32020]" : "text-ink-2"}`}>{v.low ? `${v.low} of ${v.of} under 80%` : "all above 80%"}<span className="font-normal text-ink-2 max-sm:hidden">, {v.hit} at quota</span></span>
                </button>
              ); })}
            </div>)}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2"><span>Base pay and commission. Each small block is an AE:</span>{([["bg-[#cf6a6b]", "under 80% of OTE"], ["bg-[#c3ccd9]", "between"], ["bg-[#5a9a70]", "at quota"]] as const).map(([k, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={`size-2 ${k}`} />{l}</span>)}<span>Commission here is {pct(yours.share, 1)} of sales; the limit is 15%.</span></p>
        <div className="mt-6 space-y-6">
        <aside aria-label="Pay curve and plan terms" className="tabular grid min-w-0 gap-x-10 gap-y-5 rounded-xl border border-[#b9d3f0] px-4 py-4 text-sm lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          {panel()}
          <div className="max-lg:border-t max-lg:border-black/10 max-lg:pt-4">
            <div className="flex items-baseline justify-between gap-3"><h3 className="font-semibold">Build your own plan <span className="font-normal text-ink-2">It joins the plans above</span></h3>{!isDefault && <button type="button" onClick={() => load({})} className="hit text-xs font-medium text-link hover:underline">Reset</button>}</div>
            <div className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2">
              {SEGS.map((g) => <div key={g}><p className="flex justify-between gap-3"><label htmlFor={`q-${g}`}>{g} quota</label><span className={own[g] !== 4 ? "font-semibold text-[#1b5fae]" : "font-medium"}>{usd(own[g] * oteOf(g))}, {+own[g].toFixed(2)}x OTE</span></p><input id={`q-${g}`} type="range" min={2} max={6} step={0.25} value={Math.min(6, own[g])} aria-valuetext={`${own[g]}x, ${usd(own[g] * oteOf(g))}`} onChange={(e) => pick({ ...own, [g]: Number(e.target.value) })} className="mt-1 block w-full accent-[#257de0]" /></div>)}
              {terms.map((x) => <div key={x.id}><p className="flex justify-between gap-3"><label htmlFor={x.id}>{x.label}</label><span className={x.now !== x.was ? "font-semibold text-[#1b5fae]" : "font-medium"}>{x.now}</span></p><input id={x.id} type="range" min={x.min} max={x.max} step={x.step} value={x.value} aria-valuetext={x.now} onChange={(e) => x.set(Number(e.target.value))} className="mt-1 block w-full accent-[#257de0]" />{x.id === "c-acc" && nobodyPast && <p className="text-xs text-ink-2">No AE passes quota in this sales case.</p>}</div>)}
              <div><p className="flex justify-between gap-3"><label htmlFor="c-floor">Pay floor, share of OTE</label><span className={floor ? "font-semibold text-[#1b5fae]" : "font-medium"}>{floor ? pct(floor) : "None"}</span></p><input id="c-floor" type="range" min={0.5} max={0.9} step={0.05} value={floor || 0.5} aria-valuetext={floor ? pct(floor) : "None"} onChange={(e) => set("floor", Number(e.target.value) < 0.55 ? null : e.target.value)} className="mt-1 block w-full accent-[#257de0]" /></div>
            </div>
          </div>
        </aside>
        <div id="pay" className="@container tabular min-w-0 scroll-mt-20 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h3 className="font-semibold">FY27 quota letters: {status.filter((s) => s.text === "Ready").length} ready to send on December 15</h3>
            <p className="text-xs text-ink-2">Pay for a full year, as a share of OTE. Pick an AE for the curve.</p>
          </div>
          <div aria-hidden className={`mt-3 text-xs text-ink-2 @max-[33rem]:hidden ${GRID}`}><span>AE</span><span className="text-right">Quota</span>{CASES.map((k) => <span key={k.id} className={`text-center ${k.id === chosen.id ? "font-semibold text-ink" : ""}`}>{k.name}</span>)}<span>Letter</span></div>
          {SEGS.map((g) => {
            const xs = people.filter((x) => x.segment === g).sort((x, y) => y.booked / y.ote - x.booked / x.ote);
            return (
              <section key={g} aria-label={g} className="mt-1">
                <h4 className="flex flex-wrap justify-between gap-x-4 bg-[#f6f7f9] px-2 py-1.5 text-xs"><span className="font-semibold">{g}</span><span className="text-ink-2">{xs.filter((x) => x.now.reach >= 0.995).length} of {xs.length} at quota</span></h4>
                <ul>
                  {xs.map((x) => {
                    const open = x === seat;
                    const s = letter(x);
                    const m = own[x.id] ?? own[x.segment];
                    return (
                      <li key={x.id} className="border-b border-black/[.06]">
                        <div className={`${GRID} py-1.5 ${open ? "bg-[#e9f2fc]" : ""}`}>
                          <button type="button" aria-pressed={open} aria-label={`${x.name}: show the pay curve and change the quota`} onClick={() => edit({ rep: x.id, att: null })} className="hit text-left font-medium text-link hover:underline @max-[33rem]:col-span-2">{x.name}</button>
                          <span className={`text-right font-semibold @max-[33rem]:col-start-3 @max-[33rem]:row-start-1 ${letters[x.id] ? "text-[#1b5fae]" : ""}`}>{usd(m * x.ote)}</span>
                          {CASES.map((k) => { const y = cases.find((q) => q.id === k.id)!.xs.find((q) => q.id === x.id); if (!y) return <span key={k.id} className="self-stretch rounded bg-[#f6f7f9] py-1 content-center text-center text-xs text-ink-2">not hired</span>; const v = y.now.pay / x.ote; return <span key={k.id} className={`rounded py-1 text-center @min-[50rem]:flex @min-[50rem]:justify-center @min-[50rem]:gap-x-2 ${v < 0.795 ? "bg-[#cf6a6b]/25" : y.now.reach >= 0.995 ? "bg-[#a9c9b4]/60" : "bg-[#f1f3f6]"} ${k.id === chosen.id ? "ring-1 ring-black/25" : ""}`}><span className="sr-only">{k.name}: </span><strong className="font-semibold">{pct(v)}</strong><span className="block text-xs text-ink-2">{usd(y.now.pay)}</span></span>; })}
                          <span className="@max-[33rem]:col-span-3 @min-[50rem]:flex @min-[50rem]:flex-wrap @min-[50rem]:items-baseline @min-[50rem]:gap-x-2"><span className={`font-medium ${s.bad ? "text-[#a32020]" : ""}`}>{s.text}</span>{s.why && <span className="block text-xs text-ink-2">{s.why}</span>}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          <p className="mt-2 px-2 text-xs text-ink-2">The letters hand out <strong className="font-semibold text-ink">{usd(quotaAll)}</strong> of quota for <strong className="font-semibold text-ink">{usd(sellsAll)}</strong> of likely sales, for the part of the year each AE works. Quota and pay in the rows are for a full year. Under 80% of OTE, AEs start to leave.</p>
        </div>
        </div>
          </div>
        </div>
        {!isDefault && SEGS.every((g) => own[g] === own[SEGS[0]]) && passes(sel) && <Link className="mt-3 inline-block text-sm font-medium text-link hover:underline" href={`/planner?qm=${own[SEGS[0]]}`}>Use {+own[SEGS[0]].toFixed(2)}x in the hiring plan →</Link>}
      </Section>
    </div>
  );
}
