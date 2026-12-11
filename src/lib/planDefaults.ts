/** Planner and comp defaults derived from the dataset, so assumptions trace back to data instead of being typed in. */
import type { Dataset } from "./dataset";
import { companyForecast, conversion, daysBetween, funnelBySource, segmentCoverage, SNAPSHOT } from "./metrics";
import { winRateForecast } from "./history";
import type { ExistingAe, PlannerInputs, Seg, TriggerActuals } from "./planner";

const SEGS: Seg[] = ["SMB", "MM", "ENT"];
const PLAN_START = "2027-01-01";

/** FY2026 attainment pace of AEs who were fully ramped all year: won ÷ (annual quota × share of year elapsed). */
export function rampedAttainmentPace(ds: Dataset) {
  const elapsed = (daysBetween("2026-01-01", SNAPSHOT) + 1) / 365;
  const ramped = ds.reps.filter((r) => r.role === "AE" && r.hireDate < "2025-10-01");
  const rows = ramped.map((r) => {
    const won = ds.opportunities
      .filter((o) => o.ownerId === r.repId && o.isWon && o.type === "New Logo" && o.closeDate.startsWith("2026"))
      .reduce((a, o) => a + o.amount, 0);
    const quota = (r.annualQuota ?? 0) * elapsed;
    return { repId: r.repId, repName: r.repName, segment: r.segment, won, quota, pace: quota ? won / quota : 0 };
  });
  const won = rows.reduce((a, r) => a + r.won, 0);
  const quota = rows.reduce((a, r) => a + r.quota, 0);
  return { pace: quota ? won / quota : 0, rows, elapsed };
}

export function plannerContext(ds: Dataset) {
  const newLogoWins = ds.opportunities.filter((o) => o.type === "New Logo" && o.isWon);
  const acv = Object.fromEntries(
    SEGS.map((s) => {
      const w = newLogoWins.filter((o) => o.segment === s);
      return [s, Math.round(w.reduce((a, o) => a + o.amount, 0) / Math.max(1, w.length) / 1000) * 1000];
    }),
  ) as Record<Seg, number>;
  const ote = Object.fromEntries(
    SEGS.map((s) => [s, ds.reps.find((r) => r.role === "AE" && r.segment === s)?.ote ?? 0]),
  ) as Record<Seg, number>;
  const pace = rampedAttainmentPace(ds);
  const startArr = Math.round(ds.accounts.reduce((a, x) => a + x.currentArr, 0) / 100_000) * 100_000;

  const defaults: PlannerInputs = {
    startArr,
    targetArr: 20_000_000,
    nrr: 1.15,
    grr: 0.88,
    attainmentFactor: Math.round(pace.pace * 100) / 100,
    quotaMultiple: 4,
    attritionAnnual: 0.15,
    backfillLagMonths: 3,
    maxHiresPerMonth: 2,
    mix: { SMB: 0.2, MM: 0.45, ENT: 0.35 },
    ote,
    acv,
    aesPerSe: 3,
    logosPerCsm: { SMB: 60, MM: 25, ENT: 10 },
    currentSes: 2,
    currentCsms: 6,
  };

  const existing: ExistingAe[] = ds.reps
    .filter((r) => r.role === "AE")
    .map((r) => ({
      name: r.repName,
      segment: r.segment as Seg,
      tenureMonthsAtStart:
        (Number(PLAN_START.slice(0, 4)) - Number(r.hireDate.slice(0, 4))) * 12 +
        (Number(PLAN_START.slice(5, 7)) - Number(r.hireDate.slice(5, 7))),
    }));

  const customers = Object.fromEntries(
    SEGS.map((s) => [s, ds.accounts.filter((a) => a.type === "Customer" && a.segment === s).length]),
  ) as Record<Seg, number>;

  const f = companyForecast(ds);
  const ent = conversion(ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === "ENT")).winRate ?? 0;
  const actuals: TriggerActuals = {
    entWinRate: ent,
    q4Coverage: f.coverage ?? 0,
    ytdAttainmentPace: pace.pace,
    q4ProjectedAttainment: f.quota ? winRateForecast(ds) / f.quota : 0,
    partnerShare: funnelBySource(ds).find((x) => x.source === "Partner")?.shareOfNewLogoOpps ?? 0,
  };
  return { defaults, existing, customers, actuals, pace, segments: segmentCoverage(ds) };
}
