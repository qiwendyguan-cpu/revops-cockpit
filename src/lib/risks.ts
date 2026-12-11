/**
 * Deterministic risk rules. Each rule states its trigger and threshold, quantifies $ at stake,
 * and carries a specific recommendation with an owner and timing. The UI shows the rule text verbatim.
 */
import type { Dataset, Opportunity } from "./dataset";
import { dataQualitySummary, dealQuality } from "./dataQuality";
import { pct, shortDate, usd } from "./format";
import { creationPace, slippedDeals, winRateForecast } from "./history";
import { dealsHref } from "./links";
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
  offTrack: { tenureDays: 180 },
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
      finding: `${s.segment} coverage is ${s.coverage.toFixed(1)}x on a ${usd(s.gap)} gap; at ${s.segment}'s win rate it needs ${s.requiredCoverage ? s.requiredCoverage.toFixed(1) : "3"}x (the company floor is 3x). ${s.segment} outbound fell from ${before.toFixed(1)} to ${after.toFixed(1)} new opps a month after mid-July.`,
      rule: `Fires when a segment's coverage < ${RULES.coverage.threshold}x from week ${RULES.coverage.fromWeek} (now week ${week}).`,
      recommendation: `This quarter: inspect the ${late.length} late-stage ${s.segment} deals (${usd(sum(late.map((o) => o.amount)))}) deal by deal, put an executive sponsor on each, and pull forward any Q1 deal ready to sign. New pipeline won't close in Q4, so restart ${s.segment} outbound now for Q1 (it has created ${usd(pace.runRate)}/week of SQOs over the last 4 weeks).`,
      action: `Review each late-stage ${s.segment} deal with an executive sponsor; pull Q1 deals forward`,
      owner: `${managerOf(s.segment)} for the deals; ${MANAGERS.SDR} (SDR lead) for outbound`,
      timing: "Deal reviews this week; checkpoint Nov 27",
      evidenceHref: dealsHref({ ids: late.map((o) => o.oppId), title: `The ${late.length} late-stage ${s.segment} deals closing this quarter` }),
      evidenceLabel: `The ${late.length} late-stage deals`,
    });
  }

  // 2. AEs off track: loose qualification (pipeline overstated) or a tenured AE forecast to miss
  const reps = repScorecard(ds);
  const loose = reps.filter((x) => x.flags.includes("Loose qualification"));
  const miss = reps
    .filter((x) => x.flags.includes("Likely miss") && x.daysSinceHire >= RULES.offTrack.tenureDays && !loose.includes(x))
    .sort((a, b) => (a.projectedAttainment ?? 0) - (b.projectedAttainment ?? 0));
  if (loose.length + miss.length) {
    type RepRow = (typeof reps)[number];
    const team = (r: RepRow) => conversion(newLogo.filter((o) => o.ownerId !== r.repId));
    const overstatedOf = (r: RepRow) => {
      const haircut = 1 - (r.conv.winRate ?? 0) / (team(r).winRate ?? 1);
      const q4Open = newLogo.filter((o) => o.ownerId === r.repId && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === CURRENT_QUARTER);
      return sum(q4Open.map((o) => o.amount * (STAGE_PROB[o.stage] ?? 0))) * haircut;
    };
    const topSdrOf = (r: RepRow) => {
      const mine = newLogo.filter((o) => o.ownerId === r.repId);
      const [id, n] = Object.entries(mine.reduce<Record<string, number>>((a, o) => ((a[o.sdrId ?? "none"] = (a[o.sdrId ?? "none"] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0];
      return { id: ds.reps.find((x) => x.repId === id)?.repName ?? id, share: n / mine.length };
    };
    // A segment that already carries a coverage risk has its reps' shortfall counted there.
    const coveredSegs = new Set(risks.filter((r) => r.id.startsWith("coverage-")).map((r) => r.id.slice("coverage-".length)));
    const overstated = sum(loose.map(overstatedOf));
    const missGap = sum(miss.filter((r) => !coveredSegs.has(r.segment)).map((r) => Math.max(0, r.quota - r.winRateForecast)));
    const first = (r: { repName: string }) => r.repName.split(" ")[0];
    const names = (xs: { repName: string }[]) => {
      const f = xs.map(first);
      return f.length <= 2 ? f.join(" and ") : `${f.slice(0, -1).join(", ")} and ${f[f.length - 1]}`;
    };
    const all = [...loose, ...miss];
    const q4Ids = newLogo
      .filter((o) => all.some((r) => r.repId === o.ownerId) && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === CURRENT_QUARTER)
      .map((o) => o.oppId);
    const segs = [...new Set(all.map((r) => r.segment))];
    const count = ["One AE needs", "Two AEs need", "Three AEs need", "Four AEs need", "Five AEs need"][all.length - 1] ?? `${all.length} AEs need`;
    const action = [loose.length ? `Re-qualify ${names(loose)}'s pipeline` : "", miss.length ? `build close plans with ${names(miss)}` : ""].filter(Boolean).join("; ");
    risks.push({
      id: "reps",
      tag: "AEs off track",
      title: `${count} a plan in this week's 1:1s`,
      scope: all.map((r) => `${r.repName} (${r.segment})`).join(", "),
      horizon: "quarter",
      impact: overstated + missGap,
      impactLabel: `${usd(overstated + missGap)} of Q4 forecast overstated or missing with these AEs${coveredSegs.size ? ` (the ${[...coveredSegs].join(", ")} shortfall is counted in the coverage card)` : ""}`,
      finding: [
        ...loose.map(
          (r) =>
            `${r.repName} qualifies ${pct(r.conv.sqlToSqo)} of SQLs vs ${pct(team(r).sqlToSqo)} for the team but wins ${pct(r.conv.winRate)} vs ${pct(team(r).winRate)}, and ${Math.round(topSdrOf(r).share * 100)}% of those deals come from one SDR (${topSdrOf(r).id}): about ${usd(overstatedOf(r))} of the forecast is likely overstated.`,
        ),
        miss.length ? `${miss.map((r) => `${r.repName} (${pct(r.projectedAttainment)})`).join(", ").replace(/, ([^,]*)$/, " and $1")} ${miss.length > 1 ? "are" : "is"} forecast well short of quota${miss.every((r) => r.won === 0) ? `, ${miss.length > 1 ? "none with a deal" : "with no deal"} won this quarter` : ""}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      rule: `Fires for an AE whose SQL→SQO rate is ≥ ${RULES.looseQual.qualPts * 100} pts above the team while their win rate is ≥ ${RULES.looseQual.winPts * 100} pts below, or a tenured AE (${RULES.offTrack.tenureDays}+ days) forecast under 80% of quota. Ramping AEs fall under the ramp rule.`,
      recommendation: [
        ...loose.map((r) => `Re-review ${first(r)}'s ${r.dealsOpen} open SQOs against MEDDPICC exit criteria and route ${topSdrOf(r).id}'s meetings round-robin.`),
        miss.length ? `With ${names(miss)}, build a deal-by-deal close plan for each Q4 deal at stage 3 or later, and agree which Q1 deals can be pulled forward.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      action: action.charAt(0).toUpperCase() + action.slice(1),
      owner: segs.map((s) => managerOf(s)).join(" and "),
      timing: "1:1s this week",
      evidenceHref: dealsHref({ ids: q4Ids, title: `Open Q4 deals of ${names(all)}` }),
      evidenceLabel: `Their ${q4Ids.length} open Q4 deals`,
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
      owner: managerOf(r.segment),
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
      owner: `${MANAGERS.SMB}, ${MANAGERS.MM}, ${MANAGERS.ENT} (each deal's manager)`,
      timing: "This Thursday",
      evidenceHref: dealsHref({ slipped: "1", type: "New Logo", title: "Deals that slipped out of Q4 this week" }),
      evidenceLabel: `The ${slipped.length} slipped deals`,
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
      owner: `${MANAGERS.Partnerships} (Partnerships) + RevOps`,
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
      owner: "RevOps, with each rep's manager",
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
