/**
 * Deterministic risk rules. Each rule states its trigger and threshold, quantifies $ at stake,
 * and carries a specific recommendation with an owner and timing. The UI shows the rule text verbatim.
 */
import type { Dataset, Opportunity } from "./dataset";
import { atRiskDeals, dataQualitySummary, dealQuality } from "./dataQuality";
import { consistencyFlags } from "./dqReview";
import { pct, shortDate, usd } from "./format";
import { creationPace, slippedDeals, winRateForecast } from "./history";
import { dealsHref, oneOnOne } from "./links";
import { MANAGERS, managerOf } from "./team";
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
  stageShort,
  weekOfQuarter, outboundPace } from "./metrics";

export interface Risk {
  id: string;
  title: string;
  scope: string;
  /** "quarter" = threatens this quarter's number (ranked first); "structural" = fix in the plan. */
  horizon: "quarter" | "structural";
  /** Ranking value. Quarter risks: expected $ at risk this quarter. Structural: $ affected. */
  impact: number;
  impactLabel: string;
  finding: string;
  /** One short "metric vs target" line for the WBR card. */
  evidence: string;
  /** The same reason in words, for the first screen of the review. */
  why: string;
  rule: string;
  recommendation: string;
  /** One imperative line for the WBR card; the full recommendation stays alongside it. */
  action: string;
  owner: string;
  timing: string;
  evidenceHref: string;
  evidenceLabel: string;
  /** What the card's link opens. */
  cta: string;
}

/** The next weekly forecast call after the as-of date. */
const nextThursday = () => {
  const d = new Date(`${SNAPSHOT}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (((4 - d.getUTCDay() + 7) % 7) || 7));
  return d.toISOString().slice(0, 10);
};

/** "Thursday, Nov 19", or a day before it. */
/** The date of the next forecast call. */
export const CALL_DATE = nextThursday();
const callDay = (before = 0) => {
  const d = new Date(`${nextThursday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - before);
  return `${d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}, ${shortDate(d.toISOString().slice(0, 10)).split(",")[0]}`;
};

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
    const late = ds.opportunities.filter(
      (o) => o.type === "New Logo" && o.segment === s.segment && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === CURRENT_QUARTER && (o.stage.startsWith("3") || o.stage.startsWith("4")),
    );
    const lead = [...late].sort((a, b) => b.amount - a.amount).slice(0, 3).map((o) => o.accountName);
    // Commit deals due to sign before the forecast call come first: they are the soonest test of the number.
    // An account with a second deal that slipped is named with its deal ID, so the two risks don't seem to disagree.
    const twice = new Set(slippedDeals(ds).filter((x) => x.leftQuarter).map((x) => x.opp.accountName));
    const named = (o: Opportunity) => (twice.has(o.accountName) ? `${o.accountName} (${o.oppId})` : o.accountName);
    const commits = late.filter((o) => o.forecastCategory === "Commit");
    const due = commits.filter((o) => o.closeDate <= CALL_DATE).sort((a, b) => a.closeDate.localeCompare(b.closeDate)).slice(0, 2);
    // The other Commit deals close later, so they need a plan rather than a signature.
    const later = commits.filter((o) => o.closeDate > CALL_DATE).sort((a, b) => b.amount - a.amount).slice(0, 2);
    // A Commit deal with half its fields unknown is qualified or moved out before anyone asks for a signature.
    const loose = (o: Opportunity) => { const q = dealQuality(o); return q.ok / Math.max(1, q.required.length) <= 0.5; };
    const weak = [...due, ...later].filter(loose).map(named);
    const sign = due.filter((o) => !loose(o)).map(named);
    const plan = later.filter((o) => !loose(o)).map(named);
    const steps = [
      weak.length ? `qualify ${weak.join(" and ")} by Wednesday, or move ${weak.length > 1 ? "them" : "it"} out of Commit` : "",
      sign.length ? `get ${sign.join(" and ")} signed by Wednesday` : "",
      plan.length ? `bring a close plan for ${plan.join(" and ")} Thursday` : "",
    ].filter(Boolean).join("; ");
    risks.push({
      id: `coverage-${s.segment}`,
      action: lead.length > 2 ? steps ? steps.charAt(0).toUpperCase() + steps.slice(1) : `Bring close plans for ${lead.join(", ").replace(/, ([^,]*)$/, " and $1")} Thursday` : `Close plan and an executive sponsor on each late-stage ${s.segment} deal`,
      title: `${s.segment} pipeline can't cover the Q4 gap`,
      scope: `${s.segment} segment · new logo`,
      horizon: "quarter",
      impact: shortBy,
      impactLabel: `${usd(shortBy)} short (${s.segment}'s part of the Q4 gap)`,
      finding: `${s.segment} coverage is ${s.coverage.toFixed(1)}x on a ${usd(s.gap)} gap, ${usd(pace.shortfall)} of pipeline short of 3x (target 3x; historical win rate implies ${s.requiredCoverage?.toFixed(1)}x). ${s.segment} outbound fell from ${before.toFixed(1)} to ${after.toFixed(1)} new opps a month after mid-July.`,
      why: `${s.segment} has ${usd(s.openPipeline)} open against ${usd(s.gap)} still to close (${s.coverage.toFixed(1)}x); at past win rates it needs ${s.requiredCoverage?.toFixed(1) ?? "3.0"}x`,
      evidence: `Coverage ${s.coverage.toFixed(1)}x vs ${s.requiredCoverage?.toFixed(1) ?? "3.0"}x needed`,
      rule: `Fires when a segment's coverage < ${RULES.coverage.threshold}x from week ${RULES.coverage.fromWeek} (now week ${week}).`,
      recommendation: `This quarter: run a close plan on the ${late.length} late-stage ${s.segment} deals, with an executive sponsor on each, and pull forward any Q1 deal ready to sign. New pipeline won't close in Q4, so rebuilding ${s.segment} outbound belongs in the Q1 plan.`,
      owner: managerOf(s.segment),
      timing: callDay(),
      evidenceHref: dealsHref({ ids: late.map((o) => o.oppId), title: `The ${late.length} late-stage ${s.segment} deals closing this quarter` }),
      evidenceLabel: `late-stage ${s.segment} deals`,
      cta: "See the deals",
    });
  }

  // 2. Loose qualification
  const reps = repScorecard(ds);
  for (const r of reps.filter((x) => x.flags.includes("Loose qualification"))) {
    const team = conversion(newLogo.filter((o) => o.ownerId !== r.repId));
    const haircut = 1 - (r.conv.winRate ?? 0) / (team.winRate ?? 1);
    const overstated = r.winRateForecast > r.won ? (r.winRateForecast - r.won) * haircut : 0;
    const sdr = newLogo.filter((o) => o.ownerId === r.repId);
    const topSdr = Object.entries(
      sdr.reduce<Record<string, number>>((a, o) => ((a[o.sdrId ?? "none"] = (a[o.sdrId ?? "none"] ?? 0) + 1), a), {}),
    ).sort((a, b) => b[1] - a[1])[0];
    risks.push({
      id: `loose-${r.repId}`,
      action: `Re-qualify ${r.repName.split(" ")[0]}'s open pipeline in this week's 1:1`,
      title: `${r.repName}'s forecast is likely overstated`,
      scope: `${r.repName} (${r.segment} AE)`,
      horizon: "quarter",
      impact: overstated,
      impactLabel: `${usd(overstated)} overstated (Q4 forecast)`,
      finding: `Qualifies ${pct(r.conv.sqlToSqo)} of SQLs vs ${pct(team.sqlToSqo)} for the other AEs, but wins ${pct(r.conv.winRate)} of SQOs vs ${pct(team.winRate)}. ${Math.round((topSdr[1] / sdr.length) * 100)}% of the deals come from one SDR (${topSdr[0]}).`,
      why: `Wins ${pct(r.conv.winRate)} of qualified deals vs ${pct(team.winRate)} for the other AEs, after qualifying ${pct(r.conv.sqlToSqo)} of SQLs vs ${pct(team.sqlToSqo)}`,
      evidence: `Wins ${pct(r.conv.winRate)} of SQOs vs ${pct(team.winRate)} for the other AEs`,
      rule: `Fires when a rep's SQL→SQO rate is ≥ ${RULES.looseQual.qualPts * 100} pts above the team AND their win rate is ≥ ${RULES.looseQual.winPts * 100} pts below.`,
      recommendation: `Re-review ${r.repName.split(" ")[0]}'s ${r.dealsOpen} open SQOs against MEDDPICC exit criteria in this week's 1:1; route ${topSdr[0]}'s meetings round-robin instead of to one AE.`,
      owner: managerOf(r.segment),
      timing: callDay(1),
      evidenceHref: oneOnOne(r.repId, r.repName),
      evidenceLabel: `${r.repName.split(" ")[0]}'s deals`,
      cta: `Open ${r.repName.split(" ")[0]}'s 1:1`,
    });
  }

  // 3. Behind ramp
  for (const r of reps.filter((x) => x.flags.includes("Behind ramp") && x.ramp)) {
    const acv = sum(newLogo.filter((o) => o.segment === r.segment && o.isWon).map((o) => o.amount)) /
      Math.max(1, newLogo.filter((o) => o.segment === r.segment && o.isWon).length);
    const missing = (r.ramp!.target - r.ramp!.sqos) * acv;
    risks.push({
      id: `ramp-${r.repId}`,
      action: `Agree a 30-day plan for ${r.repName.split(" ")[0]}'s missing SQOs`,
      title: `${r.repName} is behind ramp`,
      scope: `${r.repName} (${r.segment} AE, day ${r.daysSinceHire})`,
      horizon: "structural",
      impact: missing,
      impactLabel: `${usd(missing)} of pipeline not yet built`,
      finding: `${r.ramp!.sqos} SQO${r.ramp!.sqos === 1 ? "" : "s"} vs a ramp target of ${r.ramp!.target} by day ${r.daysSinceHire}. Q4 quota is already set at ${Math.round((ds.quotas.find((q) => q.repId === r.repId && q.quarter === CURRENT_QUARTER)?.rampPct ?? 0.5) * 100)}% ramp (${usd(r.quota)}).`,
      why: "Too few qualified deals for the time in seat",
      evidence: `${r.ramp!.sqos} of ${r.ramp!.target} ramp SQOs`,
      rule: `Fires when a rep in their first 180 days holds < ${RULES.ramp.share * 100}% of their ramp SQO target.`,
      recommendation: `Tie the rest of the draw to qualified opportunities (conditional draw); route the next 4 ${r.segment} inbound leads to ${r.repName.split(" ")[0]} and pair with a tenured AE on discovery calls.`,
      owner: managerOf(r.segment),
      timing: callDay(-1),
      evidenceHref: dealsHref({ owner: r.repId, type: "New Logo", sqo: "1", title: `${r.repName}: SQOs so far (ramp target ${r.ramp!.target})` }),
      evidenceLabel: `${r.repName.split(" ")[0]}'s deals`,
      cta: `See ${r.repName.split(" ")[0]}'s SQOs`,
    });
  }

  // 4. Slipped deals
  const slipped = slippedDeals(ds).filter((s) => s.leftQuarter);
  // An account can have another deal in play this quarter, so the deal ID says which one slipped.
  const biggest = [...slipped].sort((a, b) => b.opp.amount - a.opp.amount).map((s) => `${s.opp.accountName} (${s.opp.oppId})`);
  const slippedPrev = sum(slipped.map((s) => s.opp.prev!.amount)); // last week's amounts, same basis as the waterfall
  const slippedEv = sum(slipped.map((s) => s.opp.prev!.amount * (STAGE_PROB[s.opp.prev!.stage] ?? 0)));
  if (slippedPrev >= RULES.slip.minTotal) {
    risks.push({
      id: "slipped",
      action: `Get a reason and a dated next step on each slipped deal${biggest.length > 1 ? `, starting with the two largest: ${biggest[0]} and ${biggest[1]}` : ""}`,
      title: "Deals slipped out of Q4 this week",
      scope: "All segments",
      horizon: "quarter",
      impact: slippedEv,
      impactLabel: `${usd(slippedPrev)} at last week's amounts, ${usd(sum(slipped.map((s) => s.opp.amount)))} today`,
      finding: `${slipped.length} open deals moved their close date out of Q4 in the last 7 days; ${slipped.filter((s) => s.opp.closeDatePushes >= 2).length} have now been pushed 2+ times.`,
      why: slipped.some((s) => s.opp.closeDatePushes >= 2) ? "Some have been pushed more than once" : "Close dates moved in the last seven days",
      evidence: `${slipped.filter((s) => s.opp.closeDatePushes >= 2).length} of ${slipped.length} pushed 2+ times`,
      rule: `Fires when deals worth ≥ ${usd(RULES.slip.minTotal)} move out of the quarter in one week.`,
      recommendation: "In Thursday's forecast call, each owner gives the reason and a dated next step; managers join the next customer call on any deal pushed 2+ times.",
      owner: [...new Set(slipped.map((s) => s.opp.segment))].map(managerOf).join(", "),
      timing: callDay(),
      evidenceHref: dealsHref({ slipped: "1", type: "New Logo", title: "Deals that slipped out of Q4 this week" }),
      evidenceLabel: `${slipped.length} slipped deals`,
      cta: "See the deals",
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
      action: "Set a partner-sourced target in the FY27 plan",
      title: "Partner deals win more but get the least investment",
      scope: "Partner source · all segments",
      horizon: "structural",
      impact: lift,
      impactLabel: `≈${usd(lift)}/yr upside`,
      finding: `Partner-sourced deals win ${pct(partner.conv.winRate)} vs ${pct(other.winRate)} for other sources and close in ${Math.round(partner.avgWonCycleDays ?? 0)} days, yet they are ${pct(partner.shareOfNewLogoOpps)} of new-logo opportunities.`,
      why: "Wins more often than any other source",
      evidence: `Wins ${pct(partner.conv.winRate)} vs ${pct(other.winRate)} for other sources`,
      rule: `Fires when partner win rate ≥ ${RULES.partner.winLift}x other sources and partner share < ${RULES.partner.maxShare * 100}%.`,
      recommendation: `Set a partner-sourced target of ${RULES.partner.targetShare * 100}% of new-logo opps in the FY27 plan; start co-selling with the warehouse and cloud-marketplace partners on open ENT deals.`,
      owner: `${MANAGERS.Partnerships} (Partnerships) + RevOps`,
      timing: "FY27 planning (December)",
      evidenceHref: "/analysis/funnel?show=Partner",
      evidenceLabel: "Partner deals",
      cta: "See how partner leads convert",
    });
  }

  // 6. Junk data concentrated in a few reps
  const dq = dataQualitySummary(ds);
  const junkReps = dq.byRep.filter((r) => r.junkShare > RULES.junk.maxShare).sort((a, b) => b.junkShare - a.junkShare);
  if (junkReps.length) {
    const atRisk = sum(junkReps.map((r) => r.openAtRisk));
    risks.push({
      id: "junk",
      action: `Get ${junkReps.map((r) => r.ownerName.split(" ")[0]).join(", ").replace(/, ([^,]*)$/, " and $1")} to fill in the missing deal fields; block placeholders at save`,
      title: "Late-stage forecast rests on placeholder data",
      scope: junkReps.map((r) => r.ownerName).join(", "),
      horizon: "structural",
      impact: atRisk,
      impactLabel: `${usd(atRisk)} of stage 3–4 pipeline unverified`,
      finding: `${junkReps.map((r) => `${r.ownerName.split(" ")[0]} ${pct(r.junkShare)}`).join(", ")}: share of MEDDPICC fields filled with placeholders (everyone else ≤ ${pct(Math.max(...dq.byRep.filter((r) => r.junkShare <= RULES.junk.maxShare).map((r) => r.junkShare)))}).`,
      why: "Required fields say TBD or similar",
      evidence: `${junkReps.length} reps above ${RULES.junk.maxShare * 100}% placeholders`,
      rule: `Fires when a rep's junk share of entered MEDDPICC fields > ${RULES.junk.maxShare * 100}%.`,
      recommendation: "Block stage moves when a required field is a placeholder; pre-fill Metrics, Pain and Champion from call notes so reps only confirm; review these reps' stage 3–4 deals first.",
      owner: "RevOps, with each rep's manager",
      timing: "Before next forecast call",
      evidenceHref: dealsHref({ ids: atRiskDeals(ds, junkReps.map((r) => r.ownerId)).map((o) => o.oppId), title: `${junkReps.map((r) => r.ownerName.split(" ")[0]).join(", ").replace(/, ([^,]*)$/, " and $1")}: late-stage deals with missing answers` }),
      evidenceLabel: "late-stage deals with placeholder fields",
      cta: "See the deals",
    });
  }

  // This quarter's risks first (by expected $ at risk), then structural ones (by $ affected).
  return risks.sort((a, b) => (a.horizon === b.horizon ? b.impact - a.impact : a.horizon === "quarter" ? -1 : 1));
}

// ---------- deal-level flags ----------
export interface DealFlag {
  code: "stale" | "pushed" | "slipped" | "default-amount" | "meddpicc" | "fit";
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
    if (age > p75[o.stage]) flags.push({ code: "stale", label: "Stale in stage", reason: `${age} days in ${stageShort(o.stage)}; usually ${p75[o.stage]} or less.` });
  }
  if (o.closeDatePushes >= 2) flags.push({ code: "pushed", label: `Pushed ${o.closeDatePushes}x`, reason: `Close date has moved out ${o.closeDatePushes} times${o.prev && o.prev.closeDate > o.closeDate ? `; this week it was pulled in, from ${shortDate(o.prev.closeDate)} to ${shortDate(o.closeDate)}` : ""}.` });
  if (o.prev && o.prev.closeDate < o.closeDate) flags.push({ code: "slipped", label: quarterOf(o.prev.closeDate) !== quarterOf(o.closeDate) ? "Slipped a quarter" : "Pushed this week", reason: `Close date moved from ${shortDate(o.prev.closeDate)} to ${shortDate(o.closeDate)}.` });
  if (o.isSqo && o.amountSource.startsWith("Default") && !o.stage.startsWith("1")) {
    flags.push({ code: "default-amount", label: "Default amount", reason: "Still carries the segment default value after discovery." });
  }
  const q = dealQuality(o);
  if (q.junk + q.missing > 0) {
    flags.push({ code: "meddpicc", label: `MEDDPICC ${q.ok}/${q.required.length}`, reason: `${[q.junk ? `${q.junk} placeholder${q.junk === 1 ? "" : "s"}` : "", q.missing ? `${q.missing} blank` : ""].filter(Boolean).join(", ")}.` });
  }
  // Same consistency checks as the data-quality second opinion: filled fields that contradict the deal.
  const misfit = consistencyFlags([o]);
  if (misfit.length) {
    flags.push({ code: "fit", label: `Check ${misfit[0].field.toLowerCase()}`, reason: `${misfit.length === 1 ? misfit[0].reason : misfit.map((f) => `${f.field}: ${f.reason}`).join(" ")} (Not yet reviewed.)` });
  }
  return flags;
}
