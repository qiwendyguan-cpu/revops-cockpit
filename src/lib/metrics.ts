/**
 * RevOps metrics. Pure functions over the Dataset: no I/O, so they're easy to check from a script.
 * Every definition here should match the Glossary sheet. If you change one, change both.
 */
import type { Dataset, Opportunity, Rep, Segment, Source } from "./dataset";

export const SNAPSHOT = "2026-11-13";
export const CURRENT_QUARTER = "Q4 FY2026";
export const QUARTER_START = "2026-10-01";
export const QUARTER_END = "2026-12-31";
export const COVERAGE_TARGET = 3;
export const SEGMENTS: Segment[] = ["SMB", "MM", "ENT"];
export const NEW_LOGO_SOURCES: Exclude<Source, "Expansion">[] = ["Inbound", "Outbound", "Partner"];
export const ALL_SOURCES: Source[] = ["Inbound", "Outbound", "Partner", "Expansion"];

/** Probability that an open deal at this stage closes (expected-value forecast). */
export const STAGE_PROB: Record<string, number> = {
  "0 - SQL": 0.05,
  "1 - Qualified": 0.1,
  "2 - Demo": 0.25,
  "3 - Validation/POC": 0.5,
  "4 - Proposal/Negotiation": 0.75,
};
/** Months before a new AE carries quota, by segment (matches the Assumptions sheet). */
const RAMP_DAYS: Record<Segment, number> = { SMB: 60, MM: 60, ENT: 90 };

const DAY = 86_400_000;
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const quarterOf = (d: string) => `Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1} FY${d.slice(0, 4)}`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const ratio = (n: number, d: number) => (d > 0 ? n / d : null);

export const weekOfQuarter = () => Math.floor(daysBetween(QUARTER_START, SNAPSHOT) / 7) + 1;
export const weeksLeftInQuarter = () => Math.ceil(daysBetween(SNAPSHOT, QUARTER_END) / 7);

// ---------- filters ----------
const isNewLogo = (o: Opportunity) => o.type === "New Logo";
/** Open pipeline = SQOs (stage 1-4) not yet closed. Stage 0 SQLs are tracked but excluded. */
export const isOpenPipeline = (o: Opportunity) => o.isSqo && !o.isClosed;
const inQuarter = (o: Opportunity, q = CURRENT_QUARTER) => quarterOf(o.closeDate) === q;
/** An SQL whose qualification outcome is known (became an SQO, or was closed out). */
const isResolvedSql = (o: Opportunity) => o.isSqo || o.isClosed;

// ---------- forecast & coverage ----------
export interface ForecastRollup {
  quota: number;
  won: number;
  openPipeline: number;
  gap: number;
  coverage: number | null;
  commit: number; // won + open Commit
  bestCase: number; // commit + open Best Case
  expected: number; // won + sum(open x stage probability)
  dealsOpen: number;
}

/** A deal as of one point in time. Lets the same roll-up run on today's values and last week's. */
export interface DealView {
  oppId: string;
  amount: number;
  stage: string;
  closeDate: string;
  forecastCategory: string;
  isWon: boolean;
  isOpenSqo: boolean;
}

export const viewNow = (o: Opportunity): DealView | null =>
  o.type !== "New Logo"
    ? null
    : {
        oppId: o.oppId,
        amount: o.amount,
        stage: o.stage,
        closeDate: o.closeDate,
        forecastCategory: o.forecastCategory,
        isWon: o.isWon,
        isOpenSqo: isOpenPipeline(o),
      };

/** The deal as it stood one week before the snapshot (null if it didn't exist). */
export const viewPrev = (o: Opportunity): DealView | null =>
  o.type !== "New Logo" || !o.prev
    ? null
    : {
        oppId: o.oppId,
        amount: o.prev.amount,
        stage: o.prev.stage,
        closeDate: o.prev.closeDate,
        forecastCategory: o.prev.forecastCategory,
        isWon: o.prev.stage === "Closed Won",
        isOpenSqo: o.prev.stage in STAGE_PROB && o.prev.stage !== "0 - SQL",
      };

export function rollupViews(quota: number, views: (DealView | null)[], q = CURRENT_QUARTER): ForecastRollup {
  const inQ = views.filter((v): v is DealView => v !== null && quarterOf(v.closeDate) === q);
  const won = sum(inQ.filter((v) => v.isWon).map((v) => v.amount));
  const open = inQ.filter((v) => v.isOpenSqo);
  const openPipeline = sum(open.map((v) => v.amount));
  const commitOpen = sum(open.filter((v) => v.forecastCategory === "Commit").map((v) => v.amount));
  const bestOpen = sum(open.filter((v) => v.forecastCategory === "Best Case").map((v) => v.amount));
  const gap = Math.max(0, quota - won);
  return {
    quota,
    won,
    openPipeline,
    gap,
    coverage: gap > 0 ? openPipeline / gap : null,
    commit: won + commitOpen,
    bestCase: won + commitOpen + bestOpen,
    expected: won + sum(open.map((v) => v.amount * (STAGE_PROB[v.stage] ?? 0))),
    dealsOpen: open.length,
  };
}

function rollup(quota: number, opps: Opportunity[], when: "now" | "prev" = "now"): ForecastRollup {
  return rollupViews(quota, opps.map(when === "now" ? viewNow : viewPrev));
}

const aeQuota = (ds: Dataset, filter: (q: Dataset["quotas"][number]) => boolean) =>
  sum(ds.quotas.filter((q) => q.role === "AE" && q.quarter === CURRENT_QUARTER && filter(q)).map((q) => q.quota));

/** New-logo forecast for the current quarter, company-wide. */
export function companyForecast(ds: Dataset, when: "now" | "prev" = "now"): ForecastRollup {
  return rollup(aeQuota(ds, () => true), ds.opportunities, when);
}

export interface SegmentRollup extends ForecastRollup {
  segment: Segment;
  prev: ForecastRollup;
  /** Historical SQO win rate for the segment and the coverage it implies (1 / win rate). */
  winRate: number | null;
  requiredCoverage: number | null;
}

export function segmentCoverage(ds: Dataset): SegmentRollup[] {
  return SEGMENTS.map((segment) => {
    const opps = ds.opportunities.filter((o) => o.segment === segment);
    const quota = aeQuota(ds, (q) => q.segment === segment);
    const winRate = conversion(opps.filter(isNewLogo)).winRate;
    return {
      segment,
      ...rollup(quota, opps),
      prev: rollup(quota, opps, "prev"),
      winRate,
      requiredCoverage: winRate ? 1 / winRate : null,
    };
  });
}

// ---------- conversion ----------
export interface Conversion {
  sqls: number;
  sqos: number;
  sqlToSqo: number | null;
  closedSqos: number;
  wonSqos: number;
  winRate: number | null;
}

export function conversion(opps: Opportunity[]): Conversion {
  const resolved = opps.filter(isResolvedSql);
  const closedSqos = opps.filter((o) => o.isSqo && o.isClosed);
  const won = closedSqos.filter((o) => o.isWon).length;
  const sqos = resolved.filter((o) => o.isSqo).length;
  return {
    sqls: resolved.length,
    sqos,
    sqlToSqo: ratio(sqos, resolved.length),
    closedSqos: closedSqos.length,
    wonSqos: won,
    winRate: ratio(won, closedSqos.length),
  };
}

// ---------- rep scorecard ----------
export type RepFlag = "Pipeline short" | "Likely miss" | "Loose qualification" | "Behind ramp";

export interface RepScore extends ForecastRollup {
  repId: string;
  repName: string;
  segment: Segment;
  hireDate: string;
  daysSinceHire: number;
  projectedAttainment: number | null;
  conv: Conversion;
  ramp: { sqos: number; target: number } | null;
  flags: RepFlag[];
}

export function repScorecard(ds: Dataset): RepScore[] {
  const aes = ds.reps.filter((r): r is Rep & { segment: Segment } => r.role === "AE");
  const newLogo = ds.opportunities.filter(isNewLogo);
  const avgWonAcv = Object.fromEntries(
    SEGMENTS.map((s) => {
      const won = newLogo.filter((o) => o.segment === s && o.isWon);
      return [s, sum(won.map((o) => o.amount)) / Math.max(1, won.length)];
    }),
  ) as Record<Segment, number>;

  return aes.map((r) => {
    const mine = newLogo.filter((o) => o.ownerId === r.repId);
    const others = newLogo.filter((o) => o.ownerId !== r.repId);
    const quota = aeQuota(ds, (q) => q.repId === r.repId);
    const roll = rollup(quota, mine);
    const conv = conversion(mine);
    const team = conversion(others);
    const daysSinceHire = daysBetween(r.hireDate, SNAPSHOT);

    // Ramp: by the time quota starts, an AE should hold 3x a full quarter's quota in SQOs.
    let ramp: RepScore["ramp"] = null;
    if (daysSinceHire < 180) {
      const fullQuarter = (ds.quotas.find((q) => q.repId === r.repId)?.annualQuota ?? 0) / 4;
      const sqosAtQuotaStart = (COVERAGE_TARGET * fullQuarter) / avgWonAcv[r.segment];
      const progress = Math.min(1, daysSinceHire / RAMP_DAYS[r.segment]);
      ramp = { sqos: mine.filter((o) => o.isSqo).length, target: Math.round(sqosAtQuotaStart * progress) };
    }

    const flags: RepFlag[] = [];
    const projectedAttainment = ratio(roll.expected, roll.quota);
    if (roll.coverage !== null && roll.coverage < 2) flags.push("Pipeline short");
    if (projectedAttainment !== null && projectedAttainment < 0.8) flags.push("Likely miss");
    if (
      conv.sqlToSqo !== null && team.sqlToSqo !== null && conv.winRate !== null && team.winRate !== null &&
      conv.sqlToSqo - team.sqlToSqo >= 0.2 && team.winRate - conv.winRate >= 0.1
    )
      flags.push("Loose qualification");
    if (ramp && ramp.sqos < 0.7 * ramp.target) flags.push("Behind ramp");

    return {
      repId: r.repId,
      repName: r.repName,
      segment: r.segment,
      hireDate: r.hireDate,
      daysSinceHire,
      ...roll,
      projectedAttainment,
      conv,
      ramp,
      flags,
    };
  });
}

// ---------- funnel by source ----------
export interface SourceFunnel {
  source: Exclude<Source, "Expansion">;
  leads: number;
  sqls: number;
  leadToSql: number | null;
  conv: Conversion;
  avgWonCycleDays: number | null;
  avgWonAmount: number | null;
  shareOfNewLogoOpps: number;
}

export function funnelBySource(ds: Dataset): SourceFunnel[] {
  const newLogo = ds.opportunities.filter(isNewLogo);
  return NEW_LOGO_SOURCES.map((source) => {
    const leads = ds.leads.filter((l) => l.source === source);
    const sqls = leads.filter((l) => l.oppId).length;
    const opps = newLogo.filter((o) => o.source === source);
    const won = opps.filter((o) => o.isWon);
    return {
      source,
      leads: leads.length,
      sqls,
      leadToSql: ratio(sqls, leads.length),
      conv: conversion(opps),
      avgWonCycleDays: won.length ? sum(won.map((o) => daysBetween(o.createdDate, o.closeDate))) / won.length : null,
      avgWonAmount: won.length ? sum(won.map((o) => o.amount)) / won.length : null,
      shareOfNewLogoOpps: opps.length / Math.max(1, newLogo.length),
    };
  });
}

// ---------- pipeline creation over time ----------
export interface MonthlyCreation {
  month: string; // YYYY-MM
  bySource: Record<Source, number>;
}

/** SQO pipeline ($) created per month, by source. Uses the SQO date. */
export function pipelineCreatedByMonth(ds: Dataset): MonthlyCreation[] {
  const months: string[] = [];
  for (let d = new Date(Date.UTC(2025, 11, 1)); d <= new Date(SNAPSHOT); d.setUTCMonth(d.getUTCMonth() + 1)) {
    months.push(d.toISOString().slice(0, 7));
  }
  return months.map((month) => {
    const bySource = Object.fromEntries(ALL_SOURCES.map((s) => [s, 0])) as Record<Source, number>;
    for (const o of ds.opportunities) {
      if (o.sqoDate && o.sqoDate.slice(0, 7) === month) bySource[o.source] += o.amount;
    }
    return { month, bySource };
  });
}

/** Open pipeline ($, SQO stage 1-4) by segment x source, for the composition view. */
export function openPipelineMix(ds: Dataset): { segment: Segment; bySource: Record<Source, number> }[] {
  return SEGMENTS.map((segment) => {
    const bySource = Object.fromEntries(ALL_SOURCES.map((s) => [s, 0])) as Record<Source, number>;
    for (const o of ds.opportunities) {
      if (o.segment === segment && isOpenPipeline(o)) bySource[o.source] += o.amount;
    }
    return { segment, bySource };
  });
}
