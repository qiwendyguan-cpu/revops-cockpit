/**
 * FY2027 capacity & quota planner. Pure functions (runs in the browser for live what-ifs).
 * Top-down: target ARR → how much comes from existing customers (NDR) → new-logo ARR needed → quota to allocate.
 * Bottom-up: existing AEs (with ramp and attrition) + new hires → quota-bearing capacity by month.
 */
import { ASSUMPTIONS } from "./assumptions";
export type Seg = "SMB" | "MM" | "ENT";
export const SEGS: Seg[] = ["SMB", "MM", "ENT"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface PlannerInputs {
  startArr: number;
  targetArr: number;
  nrr: number;
  grr: number;
  attainmentFactor: number;
  quotaMultiple: number;
  attritionAnnual: number;
  backfillLagMonths: number;
  /** Months added to the ramp, to test a slower one. */
  rampExtra?: number;
  maxHiresPerMonth: number;
  /** Month the first new AE can start (1 = January). */
  firstStart: number;
  mix: Record<Seg, number>;
  ote: Record<Seg, number>;
  acv: Record<Seg, number>;
  aesPerSe: number;
  logosPerCsm: Record<Seg, number>;
  currentSes: number;
  currentCsms: number;
}

/** Existing AE as of plan start: months of tenure on Jan 1 2027. */
export interface ExistingAe {
  name: string;
  segment: Seg;
  tenureMonthsAtStart: number;
}

/** Share of full quota by month of tenure (0 = first month). Matches the dataset's ramp. */
export const RAMP: Record<Seg, number[]> = ASSUMPTIONS.ramp.value as Record<Seg, number[]>;
const ramp = (seg: Seg, t: number, extra = 0) => rampAt(seg, t < 0 ? t : Math.max(0, t - extra));
const rampAt = (seg: Seg, tenure: number) => (tenure < 0 ? 0 : tenure < RAMP[seg].length ? RAMP[seg][tenure] : 1);

export interface SegmentPlan {
  segment: Seg;
  quotaNeeded: number;
  quotaPerAe: number;
  existingCapacity: number;
  capacity: number;
  hiresByMonth: number[];
  hires: number;
  hiresByQuarter: number[];
  capacityByQuarter: number[];
  existingByQuarter: number[];
  neededByQuarter: number[];
  endHeadcount: number;
  newLogos: number;
}

export interface PlanResult {
  churn: number;
  expansion: number;
  fromExisting: number;
  newLogoNeeded: number;
  quotaToAllocate: number;
  overallocation: number;
  segments: SegmentPlan[];
  totalHires: number;
  endAes: number;
  seNeeded: number;
  seHires: number;
  csmNeeded: number;
  csmHires: number;
  hireCostOte: number;
  hireBy: { segment: Seg; month: string; startDate: string; offerBy: string; count: number }[];
  feasible: boolean;
}

function survival(months: number, attr: number) {
  return Math.pow(1 - attr / 12, Math.max(0, months));
}

/** Expected quota capacity of one AE per month, including attrition and lagged backfill (backfill ramps from zero). */
function aeMonthly(seg: Seg, monthlyQuota: number, tenureAtStart: number, startMonth: number, i: PlannerInputs): number[] {
  const out = Array(12).fill(0);
  const hazard = i.attritionAnnual / 12;
  for (let m = 0; m < 12; m++) {
    if (m < startMonth) continue;
    const t = m - startMonth;
    out[m] += monthlyQuota * ramp(seg, tenureAtStart + t, i.rampExtra) * survival(t, i.attritionAnnual);
    // Expected backfills: someone leaving in month d is replaced at d + lag, then ramps.
    for (let d = startMonth; d < m; d++) {
      const leftAtD = survival(d - startMonth, i.attritionAnnual) * hazard;
      const backfillStart = d + 1 + i.backfillLagMonths;
      if (m >= backfillStart) out[m] += leftAtD * monthlyQuota * ramp(seg, m - backfillStart, i.rampExtra);
    }
  }
  return out;
}

const quarterSums = (xs: number[]) => [0, 1, 2, 3].map((q) => xs.slice(q * 3, q * 3 + 3).reduce((a, b) => a + b, 0));

export function runPlan(i: PlannerInputs, existing: ExistingAe[], existingCustomers: Record<Seg, number>): PlanResult {
  const fromExisting = i.startArr * i.nrr;
  const churn = i.startArr * (1 - i.grr);
  const expansion = i.startArr * (i.nrr - i.grr);
  const newLogoNeeded = Math.max(0, i.targetArr - fromExisting);
  const quotaToAllocate = newLogoNeeded / i.attainmentFactor;

  const segments: SegmentPlan[] = SEGS.map((seg) => {
    const quotaPerAe = i.ote[seg] * i.quotaMultiple;
    const monthly = quotaPerAe / 12;
    const quotaNeeded = quotaToAllocate * i.mix[seg];
    const base = Array(12).fill(0);
    for (const ae of existing.filter((a) => a.segment === seg)) {
      aeMonthly(seg, monthly, ae.tenureMonthsAtStart, 0, i).forEach((v, m) => (base[m] += v));
    }
    const hiresByMonth = Array(12).fill(0);
    const cap = [...base];
    const total = () => cap.reduce((a, b) => a + b, 0);
    let guard = 0;
    while (total() < quotaNeeded && guard++ < 60) {
      const m = hiresByMonth.findIndex((h, k) => k >= i.firstStart - 1 && h < i.maxHiresPerMonth);
      if (m < 0) break;
      hiresByMonth[m]++;
      aeMonthly(seg, monthly, 0, m, i).forEach((v, k) => (cap[k] += v));
    }
    const hires = hiresByMonth.reduce((a, b) => a + b, 0);
    const existingCount = existing.filter((a) => a.segment === seg).length;
    return {
      segment: seg,
      quotaNeeded,
      quotaPerAe,
      existingCapacity: base.reduce((a, b) => a + b, 0),
      capacity: total(),
      hiresByMonth,
      hires,
      hiresByQuarter: quarterSums(hiresByMonth),
      capacityByQuarter: quarterSums(cap),
      existingByQuarter: quarterSums(base),
      neededByQuarter: [0, 1, 2, 3].map(() => quotaNeeded / 4),
      endHeadcount: existingCount + hires,
      newLogos: (newLogoNeeded * i.mix[seg]) / i.acv[seg] + existingCustomers[seg],
    };
  });

  const totalHires = segments.reduce((a, s) => a + s.hires, 0);
  const endAes = segments.reduce((a, s) => a + s.endHeadcount, 0);
  const seNeeded = Math.ceil(segments.filter((s) => s.segment !== "SMB").reduce((a, s) => a + s.endHeadcount, 0) / i.aesPerSe);
  const csmNeeded = Math.ceil(segments.reduce((a, s) => a + s.newLogos / i.logosPerCsm[s.segment], 0));
  const hireBy = segments.flatMap((s) =>
    s.hiresByMonth
      .map((count, m) => ({ count, m }))
      .filter((x) => x.count > 0)
      .map(({ count, m }) => {
        const start = `2027-${String(m + 1).padStart(2, "0")}-01`;
        const offer = new Date(Date.parse(start) - ASSUMPTIONS.offerLeadDays.value * 86_400_000).toISOString().slice(0, 10);
        return { segment: s.segment, month: `${MONTHS[m]} 2027`, startDate: start, offerBy: offer, count };
      }),
  );
  return {
    churn,
    expansion,
    fromExisting,
    newLogoNeeded,
    quotaToAllocate,
    overallocation: newLogoNeeded > 0 ? quotaToAllocate / newLogoNeeded : 0,
    segments,
    totalHires,
    endAes,
    seNeeded,
    seHires: Math.max(0, seNeeded - i.currentSes),
    csmNeeded,
    csmHires: Math.max(0, csmNeeded - i.currentCsms),
    hireCostOte: segments.reduce((a, s) => a + s.hires * i.ote[s.segment], 0),
    hireBy,
    feasible: segments.every((s) => s.capacity >= s.quotaNeeded - 1),
  };
}

/** Q1 quota capacity if every planned hire starts this many months later. */
export function q1WithDelay(plan: PlanResult, i: PlannerInputs, months: number): number {
  return plan.segments.reduce((total, s) => {
    const late = s.hiresByMonth.reduce((a, count, m) => (count && m + months < 12 ? a + count * quarterSums(aeMonthly(s.segment, s.quotaPerAe / 12, 0, m + months, i))[0] : a), 0);
    return total + s.existingByQuarter[0] + late;
  }, 0);
}

// ---------- scenarios ----------
export type ScenarioName = "Conservative" | "Base" | "Stretch";
export const SCENARIOS: ScenarioName[] = ["Conservative", "Base", "Stretch"];

/** Scenario = base inputs with a few drivers moved. Layered like the mentor's plan: each adds on the one before. */
export function scenarioInputs(base: PlannerInputs, name: ScenarioName): PlannerInputs {
  if (name === "Conservative") {
    const d = ASSUMPTIONS.scenarios.value.Conservative;
    return { ...base, targetArr: base.targetArr * (1 + d.targetArr), nrr: base.nrr + d.nrr, attainmentFactor: base.attainmentFactor + d.attainmentFactor, attritionAnnual: base.attritionAnnual + d.attritionAnnual };
  }
  if (name === "Stretch") {
    const d = ASSUMPTIONS.scenarios.value.Stretch;
    return { ...base, targetArr: base.targetArr * (1 + d.targetArr), nrr: base.nrr + d.nrr, attainmentFactor: base.attainmentFactor + d.attainmentFactor, attritionAnnual: base.attritionAnnual + d.attritionAnnual };
  }
  return base;
}

export interface TriggerActuals {
  entWinRate: number;
  q4Coverage: number;
  ytdAttainmentPace: number;
  q4ProjectedAttainment: number;
  partnerShare: number;
}

export interface Trigger {
  scenario: "Conservative" | "Stretch";
  label: string;
  actual: number;
  threshold: number;
  direction: "below" | "above";
  format: "pct" | "x";
  status: "met" | "near" | "not met";
}

/** Switch rules set in advance (decide before the quarter, not after). Status compares today's actuals. */
export function evaluateTriggers(a: TriggerActuals): Trigger[] {
  const t = (scenario: Trigger["scenario"], label: string, actual: number, threshold: number, direction: Trigger["direction"], format: Trigger["format"]): Trigger => {
    const met = direction === "below" ? actual < threshold : actual >= threshold;
    const near = !met && Math.abs(actual - threshold) / threshold <= 0.1;
    return { scenario, label, actual, threshold, direction, format, status: met ? "met" : near ? "near" : "not met" };
  };
  return [
    t("Conservative", "ENT SQO win rate", a.entWinRate, ASSUMPTIONS.triggers.value.entWinRateBelow, "below", "pct"),
    t("Conservative", "Q4 coverage of remaining gap", a.q4Coverage, ASSUMPTIONS.triggers.value.coverageBelow, "below", "x"),
    t("Conservative", "FY26 attainment pace (ramped AEs)", a.ytdAttainmentPace, ASSUMPTIONS.triggers.value.attainmentPaceBelow, "below", "pct"),
    t("Stretch", "Q4 projected attainment", a.q4ProjectedAttainment, ASSUMPTIONS.triggers.value.projectedAttainmentAbove, "above", "pct"),
    t("Stretch", "Q4 coverage of remaining gap", a.q4Coverage, ASSUMPTIONS.triggers.value.coverageAbove, "above", "x"),
    t("Stretch", "Partner share of new-logo opps", a.partnerShare, ASSUMPTIONS.triggers.value.partnerShareAbove, "above", "pct"),
  ];
}

// ---------- sensitivity ----------
export interface Sensitivity {
  driver: string;
  low: number;
  high: number;
}

/** Quota capacity still to hire for: quota to allocate − capacity of today's AEs (after ramp and attrition). */
export function capacityGap(i: PlannerInputs, existing: ExistingAe[], customers: Record<Seg, number>): number {
  const p = runPlan(i, existing, customers);
  return p.segments.reduce((a, s) => a + Math.max(0, s.quotaNeeded - s.existingCapacity), 0);
}

/** Each driver moved ±10% (relative); effect on the capacity gap ($ of quota to hire for). Sorted for a tornado chart. */
export function sensitivity(i: PlannerInputs, existing: ExistingAe[], customers: Record<Seg, number>): Sensitivity[] {
  const base = capacityGap(i, existing, customers);
  const drivers: { driver: string; apply: (x: PlannerInputs, f: number) => PlannerInputs }[] = [
    { driver: "Target ARR", apply: (x, f) => ({ ...x, targetArr: x.targetArr * f }) },
    { driver: "Net dollar retention", apply: (x, f) => ({ ...x, nrr: x.nrr * f }) },
    { driver: "Attainment factor", apply: (x, f) => ({ ...x, attainmentFactor: x.attainmentFactor * f }) },
    { driver: "Quota-to-OTE ratio", apply: (x, f) => ({ ...x, quotaMultiple: x.quotaMultiple * f }) },
    { driver: "AE attrition", apply: (x, f) => ({ ...x, attritionAnnual: x.attritionAnnual * f }) },
  ];
  return drivers
    .map(({ driver, apply }) => ({
      driver,
      low: capacityGap(apply(i, 0.9), existing, customers) - base,
      high: capacityGap(apply(i, 1.1), existing, customers) - base,
    }))
    .sort((a, b) => Math.max(Math.abs(b.low), Math.abs(b.high)) - Math.max(Math.abs(a.low), Math.abs(a.high)));
}
