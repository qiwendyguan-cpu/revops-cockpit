/**
 * Every planning assumption in one place, with where it comes from. The planner, its triggers and the
 * /planner "Assumptions" table all read from here. Values derived from data live in planDefaults.ts and are
 * labeled there; these are the judgment calls.
 */
export type Seg = "SMB" | "MM" | "ENT";

/** Assumptions sheet: subscription gross margin. */
export const GROSS_MARGIN = 0.78;

export const ASSUMPTIONS = {
  targetArr: { value: 20_000_000, label: "FY27 ending ARR target", source: "Board plan ($10M → $20M)" },
  nrr: { value: 1.15, label: "Net dollar retention", source: "GTM planning notes (115%)" },
  grr: { value: 0.88, label: "Gross dollar retention", source: "GTM planning notes (88%)" },
  quotaMultiple: { value: 4, label: "Quota-to-OTE ratio", source: "GTM notes: earlier-stage companies sit nearer 4x than 5x" },
  attritionAnnual: { value: 0.15, label: "AE attrition (annual)", source: "Planning assumption" },
  backfillLagMonths: { value: 3, label: "Backfill lag (months to replace a leaver)", source: "Planning assumption" },
  maxHiresPerMonth: { value: 2, label: "Max AE starts per segment per month", source: "Recruiting capacity" },
  offerLeadDays: { value: 45, label: "Offer lead time before start (days)", source: "Recruiting: notice periods" },
  mix: { value: { SMB: 0.2, MM: 0.45, ENT: 0.35 } as Record<Seg, number>, label: "New-logo ARR mix by segment", source: "FY27 segment strategy" },
  ramp: {
    value: { SMB: [0, 0, 0.5], MM: [0, 0, 0.5], ENT: [0, 0, 0, 0.5] } as Record<Seg, number[]>,
    label: "Ramp (share of quota by month of tenure, then 100%)",
    source: "GTM notes: SMB/MM 0, 0, 50%; ENT 0, 0, 0, 50%",
  },
  aesPerSe: { value: 3, label: "MM/ENT AEs per solutions engineer", source: "GTM notes" },
  seOte: { value: 220_000, label: "SE on-target earnings", source: "Planning assumption" },
  csmOte: { value: 130_000, label: "CSM on-target earnings", source: "Planning assumption" },
  currentSes: { value: 2, label: "Solutions engineers today", source: "Org chart" },
  logosPerCsm: { value: { SMB: 60, MM: 25, ENT: 10 } as Record<Seg, number>, label: "Customers per CSM", source: "CS coverage model" },
  scenarios: {
    value: {
      Conservative: { targetArr: -0.1, nrr: -0.04, attainmentFactor: -0.05, attritionAnnual: 0.05 },
      Stretch: { targetArr: 0.1, nrr: 0.03, attainmentFactor: 0.03, attritionAnnual: 0 },
    },
    label: "Scenario moves vs Base (target ARR relative; others in points)",
    source: "Planning assumption",
  },
  triggers: {
    value: {
      entWinRateBelow: 0.22,
      coverageBelow: 2.5,
      attainmentPaceBelow: 0.65,
      projectedAttainmentAbove: 1.0,
      coverageAbove: 3.5,
      partnerShareAbove: 0.2,
    },
    label: "Scenario switch triggers",
    source: "Agreed with Finance before the year",
  },
} as const;
