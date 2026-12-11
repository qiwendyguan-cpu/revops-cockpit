/**
 * Deterministic risk rules. Each rule states its trigger and threshold, quantifies $ at stake,
 * and carries a specific recommendation with an owner and timing. The UI shows the rule text verbatim.
 */
import type { Dataset, Opportunity } from "./dataset";
import { dataQualitySummary, dealQuality } from "./dataQuality";
import { pct, shortDate, usd } from "./format";
import { creationPace, slippedDeals, winRateForecast } from "./history";
import { dealsHref } from "./links";
import {
  conversion,
  CURRENT_QUARTER,
  daysBetween,
  quarterOf,
  STAGE_PROB,
  funnelBySource,
  repScorecard,
  segmentCoverage,
  SNAPSHOT,
  weekOfQuarter, outboundPace, segmentWinRates } from "./metrics";

export interface Risk {
  id: string;
  title: string;
  scope: string;
  /** "quarter" = threatens this quarter's number (ranked first); "structural" = fix in the plan. */
  horizon: "quarter" | "structural";
  /** Ranking value. Quarter risks: expected $ at risk this quarter. Structural: $ affected. */
  impact: number;
  impactLabel: string;
  /** Short label with no figure, for card pills where the page is at its number budget. */
  tag: string;
  finding: string;
  rule: string;
  recommendation: string;
  /** One imperative line for the WBR card (no figures; the card's pill carries the number). */
  action: string;
  owner: string;
  timing: string;
  evidenceHref: string;
  evidenceLabel: string;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const RULES = {
  coverage: { threshold: 2.5, fromWeek: 6 },
  looseQual: { qualPts: 0.2, winPts: 0.1 },
  ramp: { share: 0.7 },
  slip: { minTotal: 100_000 },
  partner: { winLift: 1.25, maxShare: 0.15, targetShare: 0.2 },
  junk: { maxShare: 0.25 },
} as const;

export function computeRisks(ds: Dataset): Risk[] {
  const risks: Risk[] = [];
  const week = weekOfQuarter();
  const newLogo = ds.opportunities.filter((o) => o.type === "New Logo");

  // 1. Segment coverage short of threshold
  for (const s of segmentCoverage(ds)) {
    if (week < RULES.coverage.fromWeek || s.coverage === null || s.coverage >= RULES.coverage.threshold) continue;
    const pace = creationPace(ds, s.gap, s.openPipeline, 3, s.segment);
    const shortBy = Math.max(0, s.quota - winRateForecast(ds, s.segment));
    const { before, after } = outboundPace(ds, s.segment);
    const late = newLogo.filter(
      (o) => o.segment === s.segment && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === CURRENT_QUARTER && (o.stage.startsWith("3") || o.stage.startsWith("4")),
    );
    risks.push({
      id: `coverage-${s.segment}`,
      tag: "Coverage gap",
      title: `${s.segment} pipeline can't cover the Q4 gap`,
      scope: `${s.segment} segment · new logo`,
      horizon: "quarter",
      impact: shortBy,
      impactLabel: `${usd(shortBy)} expected short of quota (win-rate method)`,
      finding: `${s.segment} coverage is ${s.coverage.toFixed(1)}x on a ${usd(s.gap)} gap (target 3x). ${s.segment} outbound fell from ${before.toFixed(1)} to ${after.toFixed(1)} new opps a month after mid-July.`,
      rule: `Fires when a segment's coverage < ${RULES.coverage.threshold}x from week ${RULES.coverage.fromWeek} (now week ${week}).`,
      recommendation: `This quarter: inspect the ${late.length} late-stage ${s.segment} deals (${usd(sum(late.map((o) => o.amount)))}) deal by deal, put an executive sponsor on each, and pull forward any Q1 deal ready to sign. New pipeline won't close in Q4, so restart ${s.segment} outbound now for Q1 (it has created ${usd(pace.runRate)}/week of SQOs over the last 4 weeks).`,
      action: `Review each late-stage ${s.segment} deal with an executive sponsor; pull Q1 deals forward`,
      owner: `${s.segment} sales manager (deals) + SDR lead (outbound)`,
      timing: "Deal reviews this week; checkpoint Nov 27",
      evidenceHref: dealsHref({ ids: late.map((o) => o.oppId), title: `The ${late.length} late-stage ${s.segment} deals closing this quarter` }),
      evidenceLabel: `${s.dealsOpen} open ${s.segment} deals`,
    });
  }

  // 2. Loose qualification
  const reps = repScorecard(ds);
  for (const r of reps.filter((x) => x.flags.includes("Loose qualification"))) {
    const team = conversion(newLogo.filter((o) => o.ownerId !== r.repId));
    const haircut = 1 - (r.conv.winRate ?? 0) / (team.winRate ?? 1);
    const q4Open = newLogo.filter((o) => o.ownerId === r.repId && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === CURRENT_QUARTER);
    const overstated = sum(q4Open.map((o) => o.amount * (STAGE_PROB[o.stage] ?? 0))) * haircut;
    const sdr = newLogo.filter((o) => o.ownerId === r.repId);
    const topSdr = Object.entries(
      sdr.reduce<Record<string, number>>((a, o) => ((a[o.sdrId ?? "none"] = (a[o.sdrId ?? "none"] ?? 0) + 1), a), {}),
    ).sort((a, b) => b[1] - a[1])[0];
    risks.push({
      id: `loose-${r.repId}`,
      tag: "Overstated",
      title: `${r.repName}'s pipeline is likely overstated`,
      scope: `${r.repName} (${r.segment} AE)`,
      horizon: "quarter",
      impact: overstated,
      impactLabel: `${usd(overstated)} of Q4 forecast likely overstated`,
      finding: `Qualifies ${pct(r.conv.sqlToSqo)} of SQLs vs ${pct(team.sqlToSqo)} for the team, but wins ${pct(r.conv.winRate)} of SQOs vs ${pct(team.winRate)}. ${Math.round((topSdr[1] / sdr.length) * 100)}% of the deals come from one SDR (${topSdr[0]}).`,
      rule: `Fires when a rep's SQL→SQO rate is ≥ ${RULES.looseQual.qualPts * 100} pts above the team AND their win rate is ≥ ${RULES.looseQual.winPts * 100} pts below.`,
      recommendation: `Re-review ${r.repName.split(" ")[0]}'s ${r.dealsOpen} open SQOs against MEDDPICC exit criteria in this week's 1:1; route ${topSdr[0]}'s meetings round-robin instead of to one AE.`,
      action: `Re-qualify ${r.repName.split(" ")[0]}'s open pipeline in this week's 1:1`,
      owner: `${r.segment} sales manager`,
      timing: "This week",
      evidenceHref: dealsHref({ owner: r.repId, type: "New Logo", status: "open", quarter: "current", title: `${r.repName}: open Q4 new-logo SQOs` }),
      evidenceLabel: `${r.repName.split(" ")[0]}'s deals`,
    });
  }

  // 3. Behind ramp
  for (const r of reps.filter((x) => x.flags.includes("Behind ramp") && x.ramp)) {
    const acv = sum(newLogo.filter((o) => o.segment === r.segment && o.isWon).map((o) => o.amount)) /
      Math.max(1, newLogo.filter((o) => o.segment === r.segment && o.isWon).length);
    const missing = (r.ramp!.target - r.ramp!.sqos) * acv;
    risks.push({
      id: `ramp-${r.repId}`,
      tag: "Behind ramp",
      title: `${r.repName} is behind ramp`,
      scope: `${r.repName} (${r.segment} AE, day ${r.daysSinceHire})`,
      horizon: "structural",
      impact: missing,
      impactLabel: `${usd(missing)} of pipeline not yet built`,
      finding: `${r.ramp!.sqos} SQO${r.ramp!.sqos === 1 ? "" : "s"} vs a ramp target of ${r.ramp!.target} by day ${r.daysSinceHire}. Quota starts next month at 50%.`,
      rule: `Fires when a rep in their first 180 days holds < ${RULES.ramp.share * 100}% of their ramp SQO target.`,
      recommendation: `Tie the rest of the draw to qualified opportunities (conditional draw); route the next 4 ${r.segment} inbound leads to ${r.repName.split(" ")[0]} and pair with a tenured AE on discovery calls.`,
      action: `Tie the rest of ${r.repName.split(" ")[0]}'s draw to qualified opportunities`,
      owner: `${r.segment} sales manager`,
      timing: "Next 30 days",
      evidenceHref: dealsHref({ owner: r.repId, type: "New Logo", sqo: "1", title: `${r.repName}: SQOs so far (ramp target ${r.ramp!.target})` }),
      evidenceLabel: `${r.repName.split(" ")[0]}'s deals`,
    });
  }

  // 4. Slipped deals
  const slipped = slippedDeals(ds).filter((s) => s.leftQuarter);
  const slippedTotal = sum(slipped.map((s) => s.opp.amount));
  const wrAll = segmentWinRates(ds);
  const slippedPrev = sum(slipped.map((s) => s.opp.prev!.amount));
  const slippedEv = sum(slipped.map((s) => s.opp.prev!.amount * wrAll[s.opp.segment]));
  if (slippedTotal >= RULES.slip.minTotal) {
    risks.push({
      id: "slipped",
      tag: "Slipped",
      title: `${slipped.length} deals slipped out of Q4 this week`,
      scope: "All segments",
      horizon: "quarter",
      impact: slippedEv,
      impactLabel: `${usd(slippedEv)} out of the Q4 forecast`,
      finding: `${slipped.length} deals worth ${usd(slippedPrev)} last week (${usd(slippedTotal)} today) moved their close date out of Q4; ${slipped.filter((s) => s.opp.closeDatePushes >= 2).length} have now been pushed 2+ times. At our win rates that takes ${usd(slippedEv)} out of the forecast.`,
      rule: `Fires when deals worth ≥ ${usd(RULES.slip.minTotal)} move out of the quarter in one week.`,
      recommendation: "In Thursday's forecast call, each owner gives the reason and a dated next step; managers join the next customer call on any deal pushed 2+ times.",
      action: "Get a reason and a dated next step on each slipped deal",
      owner: "Sales managers",
      timing: "This Thursday",
      evidenceHref: dealsHref({ slipped: "1", type: "New Logo", title: "Deals that slipped out of Q4 this week" }),
      evidenceLabel: `${slipped.length} slipped deals`,
    });
  }

  // 5. Partner channel under-invested
  const funnel = funnelBySource(ds);
  const partner = funnel.find((f) => f.source === "Partner")!;
  const other = conversion(newLogo.filter((o) => o.source !== "Partner"));
  if (
    partner.conv.winRate !== null && other.winRate !== null &&
    partner.conv.winRate >= RULES.partner.winLift * other.winRate && partner.shareOfNewLogoOpps < RULES.partner.maxShare
  ) {
    const annualSqls = newLogo.filter((o) => o.createdDate >= "2025-11-14").length;
    const shifted = (RULES.partner.targetShare - partner.shareOfNewLogoOpps) * annualSqls;
    const sqoRate = partner.conv.sqlToSqo ?? 0.5;
    const lift = shifted * sqoRate * (partner.conv.winRate - other.winRate) * (partner.avgWonAmount ?? 0);
    risks.push({
      id: "partner",
      tag: "Under-invested",
      title: "Partner deals win more but get the least investment",
      scope: "Partner source · all segments",
      horizon: "structural",
      impact: lift,
      impactLabel: `≈${usd(lift)}/yr upside`,
      finding: `Partner-sourced deals win ${pct(partner.conv.winRate)} vs ${pct(other.winRate)} for other sources and close in ${Math.round(partner.avgWonCycleDays ?? 0)} days, yet they are ${pct(partner.shareOfNewLogoOpps)} of new-logo opportunities.`,
      rule: `Fires when partner win rate ≥ ${RULES.partner.winLift}x other sources and partner share < ${RULES.partner.maxShare * 100}%.`,
      recommendation: `Set a partner-sourced target of ${RULES.partner.targetShare * 100}% of new-logo opps in the FY27 plan; start co-selling with the warehouse and cloud-marketplace partners on open ENT deals.`,
      action: "Set a partner-sourced target in the FY27 plan",
      owner: "Head of Partnerships + RevOps",
      timing: "FY27 planning (December)",
      evidenceHref: dealsHref({ source: "Partner", type: "New Logo", title: "Partner-sourced new-logo deals" }),
      evidenceLabel: "Partner deals",
    });
  }

  // 6. Junk data concentrated in a few reps
  const dq = dataQualitySummary(ds);
  const junkReps = dq.byRep.filter((r) => r.junkShare > RULES.junk.maxShare).sort((a, b) => b.junkShare - a.junkShare);
  if (junkReps.length) {
    const atRisk = sum(junkReps.map((r) => r.openAtRisk));
    risks.push({
      id: "junk",
      tag: "Unverified data",
      title: "Late-stage forecast rests on placeholder data",
      scope: junkReps.map((r) => r.ownerName).join(", "),
      horizon: "structural",
      impact: atRisk,
      impactLabel: `${usd(atRisk)} of stage 3–4 pipeline unverified`,
      finding: `${junkReps.map((r) => `${r.ownerName.split(" ")[0]} ${pct(r.junkShare)}`).join(", ")}: share of MEDDPICC fields filled with placeholders (everyone else ≤ ${pct(Math.max(...dq.byRep.filter((r) => r.junkShare <= RULES.junk.maxShare).map((r) => r.junkShare)))}).`,
      rule: `Fires when a rep's junk share of entered MEDDPICC fields > ${RULES.junk.maxShare * 100}%.`,
      recommendation: "Block stage moves when a required field is a placeholder; pre-fill Metrics, Pain and Champion from call notes so reps only confirm; review these reps' stage 3–4 deals first.",
      action: "Coach the placeholder-heavy reps; block placeholders at save",
      owner: "RevOps + sales managers",
      timing: "FY27 planning; inspect their stage 3–4 deals in forecast calls until then",
      evidenceHref: "/data-quality",
      evidenceLabel: "Data quality by rep",
    });
  }

  // This quarter's risks first (by expected $ at risk), then structural ones (by $ affected).
  return risks.sort((a, b) => (a.horizon === b.horizon ? b.impact - a.impact : a.horizon === "quarter" ? -1 : 1));
}

// ---------- deal-level flags ----------
export interface DealFlag {
  code: "stale" | "pushed" | "moved" | "slipped" | "default-amount" | "meddpicc";
  label: string;
  reason: string;
}

export function stageAgeP75(ds: Dataset): Record<string, number> {
  const byStage: Record<string, number[]> = {};
  for (const o of ds.opportunities) {
    if (o.isClosed || !o.stageEnteredDate) continue;
    (byStage[o.stage] ??= []).push(daysBetween(o.stageEnteredDate, SNAPSHOT));
  }
  return Object.fromEntries(
    Object.entries(byStage).map(([s, xs]) => {
      const sorted = [...xs].sort((a, b) => a - b);
      return [s, sorted[Math.floor(0.75 * (sorted.length - 1))]];
    }),
  );
}

export function dealFlags(o: Opportunity, p75: Record<string, number>): DealFlag[] {
  if (o.isClosed) return [];
  const flags: DealFlag[] = [];
  if (o.stageEnteredDate && p75[o.stage] !== undefined) {
    const age = daysBetween(o.stageEnteredDate, SNAPSHOT);
    if (age > p75[o.stage]) flags.push({ code: "stale", label: "Stale in stage", reason: `${age} days in ${o.stage.slice(4)}; 75% of deals move within ${p75[o.stage]} days.` });
  }
  if (o.closeDatePushes >= 2) flags.push({ code: "pushed", label: `Pushed ${o.closeDatePushes}x`, reason: `Close date has moved out ${o.closeDatePushes} times.` });
  if (o.prev && o.prev.closeDate < o.closeDate) {
    const left = quarterOf(o.prev.closeDate) === CURRENT_QUARTER && quarterOf(o.closeDate) !== CURRENT_QUARTER;
    flags.push(
      left
        ? { code: "slipped", label: "Slipped out of Q4", reason: `Close date moved out of the quarter, from ${shortDate(o.prev.closeDate)} to ${shortDate(o.closeDate)}.` }
        : { code: "moved", label: "Pushed this week", reason: `Close date moved from ${shortDate(o.prev.closeDate)} to ${shortDate(o.closeDate)}, still in the same quarter.` },
    );
  }
  if (o.isSqo && o.amountSource.startsWith("Default") && !o.stage.startsWith("1")) {
    flags.push({ code: "default-amount", label: "Default amount", reason: "Still carries the segment default value after discovery." });
  }
  const q = dealQuality(o);
  if (q.junk + q.missing > 0) {
    flags.push({ code: "meddpicc", label: `MEDDPICC ${q.ok}/${q.required.length}`, reason: `${q.junk} placeholder and ${q.missing} blank required field(s) for this stage.` });
  }
  return flags;
}
