/** Planner and comp defaults derived from the dataset, so assumptions trace back to data instead of being typed in. */
import type { Dataset } from "./dataset";
import { companyForecast, conversion, daysBetween, funnelBySource, segmentCoverage, SNAPSHOT } from "./metrics";
import { ASSUMPTIONS } from "./assumptions";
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

  const customers = Object.fromEntries(
    SEGS.map((s) => [s, ds.accounts.filter((a) => a.type === "Customer" && a.segment === s).length]),
  ) as Record<Seg, number>;
  // Assume today's CS team is staffed to today's book, so CSM hires reflect new logos only.
  const csmsToday = Math.ceil(SEGS.reduce((a, s) => a + customers[s] / ASSUMPTIONS.logosPerCsm.value[s], 0));
  const defaults: PlannerInputs = {
    startArr,
    targetArr: ASSUMPTIONS.targetArr.value,
    nrr: ASSUMPTIONS.nrr.value,
    grr: ASSUMPTIONS.grr.value,
    attainmentFactor: Math.round(pace.pace * 100) / 100,
    quotaMultiple: ASSUMPTIONS.quotaMultiple.value,
    attritionAnnual: ASSUMPTIONS.attritionAnnual.value,
    backfillLagMonths: ASSUMPTIONS.backfillLagMonths.value,
    maxHiresPerMonth: ASSUMPTIONS.maxHiresPerMonth.value,
    firstStart: 1,
    mix: { ...ASSUMPTIONS.mix.value },
    ote,
    acv,
    aesPerSe: ASSUMPTIONS.aesPerSe.value,
    logosPerCsm: { ...ASSUMPTIONS.logosPerCsm.value },
    currentSes: ASSUMPTIONS.currentSes.value,
    currentCsms: csmsToday,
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


  const f = companyForecast(ds);
  const ent = conversion(ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === "ENT")).winRate ?? 0;
  const actuals: TriggerActuals = {
    entWinRate: ent,
    q4Coverage: f.coverage ?? 0,
    ytdAttainmentPace: pace.pace,
    q4ProjectedAttainment: f.quota ? winRateForecast(ds) / f.quota : 0,
    partnerShare: funnelBySource(ds).find((x) => x.source === "Partner")?.shareOfNewLogoOpps ?? 0,
  };
  // FY26 new-logo bookings to date, annualized, so the FY27 need can be read against today's run-rate.
  const fy26Won = ds.opportunities.filter((o) => o.type === "New Logo" && o.isWon && o.closeDate.startsWith("2026")).reduce((a, o) => a + o.amount, 0);
  const fy26NewLogo = fy26Won / Math.max(0.01, pace.elapsed);
  return { defaults, existing, customers, actuals, pace, fy26NewLogo, segments: segmentCoverage(ds) };
}
