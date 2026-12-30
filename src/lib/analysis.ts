/**
 * Metrics for the Analysis hub: funnel conversion and velocity, pipeline creation, sales efficiency
 * (win rate, deal size, cycle, attainment distribution, ramp, magic number, CAC payback) and
 * revenue retention (ARR bridge, NRR/GRR, expansion pipeline, churn risk).
 * Everything is computed from the workbook; the only planning input used is gross margin.
 */
import { GROSS_MARGIN } from "./assumptions";
import type { Dataset, Opportunity, Segment } from "./dataset";
import { CURRENT_QUARTER, daysBetween, NEW_LOGO_SOURCES, quarterOf, SEGMENTS, SNAPSHOT } from "./metrics";

export { GROSS_MARGIN };
export const WINDOW_START = "2025-11-01"; // trailing-12-month window used by the Retention sheet
export const FY26_QUARTERS = ["Q1 FY2026", "Q2 FY2026", "Q3 FY2026", "Q4 FY2026"] as const;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const ratio = (a: number, b: number) => (b ? a / b : null);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const isNewLogo = (o: Opportunity) => o.type === "New Logo";

// ---------------------------------------------------------------- funnel
export interface FunnelRow {
  key: string;
  leads: number;
  sqls: number;
  sqos: number;
  closedSqos: number;
  won: number;
  wonAmount: number;
  leadToSql: number | null;
  sqlToSqo: number | null;
  winRate: number | null;
  leadToWon: number | null;
}

/** Lead → SQL → SQO → won, new logo, by source or by segment. SQL→SQO uses SQLs that have resolved. */
export function fullFunnel(ds: Dataset, by: "source" | "segment"): FunnelRow[] {
  const keys: string[] = by === "source" ? [...NEW_LOGO_SOURCES] : [...SEGMENTS];
  const oppById = new Map(ds.opportunities.map((o) => [o.oppId, o]));
  const rows = keys.map((key) => {
    const leads = ds.leads.filter((l) => (by === "source" ? l.source === key : l.segment === key));
    const opps = leads.map((l) => (l.oppId ? oppById.get(l.oppId) : undefined)).filter((o): o is Opportunity => !!o && isNewLogo(o));
    const resolved = opps.filter((o) => o.isSqo || o.isClosed);
    const sqos = opps.filter((o) => o.isSqo);
    const closed = sqos.filter((o) => o.isClosed);
    const won = closed.filter((o) => o.isWon);
    return {
      key,
      leads: leads.length,
      sqls: opps.length,
      sqos: sqos.length,
      closedSqos: closed.length,
      won: won.length,
      wonAmount: sum(won.map((o) => o.amount)),
      leadToSql: ratio(opps.length, leads.length),
      sqlToSqo: ratio(resolved.filter((o) => o.isSqo).length, resolved.length),
      winRate: ratio(won.length, closed.length),
      leadToWon: ratio(won.length, leads.length),
    };
  });
  const t = (f: (r: FunnelRow) => number) => sum(rows.map(f));
  const total: FunnelRow = {
    key: "Total",
    leads: t((r) => r.leads),
    sqls: t((r) => r.sqls),
    sqos: t((r) => r.sqos),
    closedSqos: t((r) => r.closedSqos),
    won: t((r) => r.won),
    wonAmount: t((r) => r.wonAmount),
    leadToSql: ratio(t((r) => r.sqls), t((r) => r.leads)),
    sqlToSqo: null,
    winRate: ratio(t((r) => r.won), t((r) => r.closedSqos)),
    leadToWon: ratio(t((r) => r.won), t((r) => r.leads)),
  };
  const allOpps = ds.opportunities.filter((o) => isNewLogo(o) && (o.isSqo || o.isClosed));
  total.sqlToSqo = ratio(allOpps.filter((o) => o.isSqo).length, allOpps.length);
  return [...rows, total];
}

/** Median days for each funnel step, new logo, by segment. */
export function velocity(ds: Dataset) {
  const leadByOpp = new Map(ds.leads.filter((l) => l.oppId).map((l) => [l.oppId!, l]));
  return SEGMENTS.map((segment) => {
    const opps = ds.opportunities.filter((o) => isNewLogo(o) && o.segment === segment);
    const leadToSql = opps.filter((o) => leadByOpp.has(o.oppId)).map((o) => daysBetween(leadByOpp.get(o.oppId)!.createdDate, o.createdDate));
    const sqlToSqo = opps.filter((o) => o.sqoDate).map((o) => daysBetween(o.createdDate, o.sqoDate!));
    const won = opps.filter((o) => o.isWon && o.sqoDate);
    const sqoToClose = won.map((o) => daysBetween(o.sqoDate!, o.closeDate));
    const total = won.map((o) => daysBetween(leadByOpp.get(o.oppId)?.createdDate ?? o.createdDate, o.closeDate));
    return { segment, leadToSql: median(leadToSql.filter((d) => d >= 0)), sqlToSqo: median(sqlToSqo), sqoToClose: median(sqoToClose), leadToClose: median(total), wonDeals: won.length };
  });
}

/** Days open deals have sat in their current stage: median and 75th percentile, with the count above p75. */
export function stageAge(ds: Dataset) {
  const stages = ["1 - Qualified", "2 - Demo", "3 - Validation/POC", "4 - Proposal/Negotiation"];
  return stages.map((stage) => {
    const xs = ds.opportunities.filter((o) => !o.isClosed && o.stage === stage && o.stageEnteredDate).map((o) => daysBetween(o.stageEnteredDate!, SNAPSHOT));
    const s = [...xs].sort((a, b) => a - b);
    const p75 = s.length ? s[Math.floor(0.75 * (s.length - 1))] : null;
    return { stage, open: xs.length, median: median(xs), p75, stuck: p75 === null ? 0 : xs.filter((d) => d > p75).length };
  });
}

/** Why new-logo SQOs were lost at one stage, most common first. */
export function lossReasons(ds: Dataset, stage: string) {
  const lost = ds.opportunities.filter((o) => isNewLogo(o) && o.isSqo && o.isClosed && !o.isWon && o.lostAtStage === stage);
  const m = new Map<string, Opportunity[]>();
  for (const o of lost) m.set(o.lossReason ?? "Not recorded", [...(m.get(o.lossReason ?? "Not recorded") ?? []), o]);
  return [...m.entries()]
    .map(([reason, xs]) => ({ reason, deals: xs.length, share: xs.length / lost.length, amount: sum(xs.map((o) => o.amount)), ids: xs.map((o) => o.oppId) }))
    .sort((a, b) => b.deals - a.deals);
}

// ---------------------------------------------------------------- pipeline creation
const weekStart = (d: string) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); // Monday
  return t.toISOString().slice(0, 10);
};

/** SQO pipeline ($) created per week for the last `weeks` weeks, by source and by segment. */
export function pipelineCreatedByWeek(ds: Dataset, weeks = 13) {
  const last = weekStart(SNAPSHOT);
  const starts: string[] = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const t = new Date(last + "T00:00:00Z");
    t.setUTCDate(t.getUTCDate() - 7 * k);
    starts.push(t.toISOString().slice(0, 10));
  }
  const sqo = ds.opportunities.filter((o) => o.sqoDate && weekStart(o.sqoDate) >= starts[0]);
  return starts.map((ws) => {
    const inWeek = sqo.filter((o) => weekStart(o.sqoDate!) === ws);
    const row: Record<string, string | number> = { label: `${Number(ws.slice(5, 7))}/${Number(ws.slice(8, 10))}`, week: ws };
    for (const s of ["Inbound", "Outbound", "Partner", "Expansion"]) row[s] = sum(inWeek.filter((o) => o.source === s).map((o) => o.amount));
    for (const s of SEGMENTS) row[s] = sum(inWeek.filter((o) => o.segment === s && isNewLogo(o)).map((o) => o.amount));
    return row;
  });
}

/** Deals pushed 2+ times, grouped by owner: who keeps moving close dates. */
export function repeatPushers(ds: Dataset) {
  const open = ds.opportunities.filter((o) => !o.isClosed && o.isSqo && o.closeDatePushes >= 2);
  const byOwner = new Map<string, Opportunity[]>();
  for (const o of open) byOwner.set(o.ownerName, [...(byOwner.get(o.ownerName) ?? []), o]);
  return [...byOwner.entries()]
    .map(([owner, deals]) => ({ owner, ownerId: deals[0].ownerId, deals: deals.length, amount: sum(deals.map((d) => d.amount)), maxPushes: Math.max(...deals.map((d) => d.closeDatePushes)), ids: deals.map((d) => d.oppId) }))
    .sort((a, b) => b.deals - a.deals || b.amount - a.amount);
}

// ---------------------------------------------------------------- sales efficiency
export interface WinRateRow { key: string; closed: number; won: number; winRate: number | null }
const winRows = (keys: string[], pick: (o: Opportunity) => string, opps: Opportunity[]): WinRateRow[] =>
  keys.map((key) => {
    const closed = opps.filter((o) => pick(o) === key);
    const won = closed.filter((o) => o.isWon).length;
    return { key, closed: closed.length, won, winRate: ratio(won, closed.length) };
  });

/** SQO win rate (closed new-logo SQOs) by segment, source and AE. */
export function winRates(ds: Dataset) {
  const closed = ds.opportunities.filter((o) => isNewLogo(o) && o.isSqo && o.isClosed);
  const aes = ds.reps.filter((r) => r.role === "AE");
  return {
    segment: winRows([...SEGMENTS], (o) => o.segment, closed),
    source: winRows([...NEW_LOGO_SOURCES], (o) => o.source, closed),
    rep: winRows(aes.map((r) => r.repName), (o) => o.ownerName, closed),
    team: ratio(closed.filter((o) => o.isWon).length, closed.length),
  };
}

/** Average and median won deal size, and median sales cycle (created → close), FY2026 new logo. */
export function dealSizeAndCycle(ds: Dataset) {
  return SEGMENTS.map((segment) => {
    const won = ds.opportunities.filter((o) => isNewLogo(o) && o.isWon && o.segment === segment && o.closeDate >= "2026-01-01");
    return {
      segment,
      won: won.length,
      avgDeal: won.length ? sum(won.map((o) => o.amount)) / won.length : null,
      medianDeal: median(won.map((o) => o.amount)),
      medianCycle: median(won.map((o) => daysBetween(o.createdDate, o.closeDate))),
    };
  });
}

/** Share of the current quarter that has elapsed. */
const q4Elapsed = () => Math.min(1, Math.max(0, daysBetween("2026-10-01", SNAPSHOT) / 92));

/**
 * FY2026 quota attainment per AE: won new-logo ARR ÷ quota to date (Q1–Q3 in full, Q4 pro-rated).
 * Uses the ramped quota from the Quotas sheet, so new hires are measured against their ramp.
 */
export function attainmentDistribution(ds: Dataset) {
  const aes = ds.reps.filter((r) => r.role === "AE");
  const rows = aes.map((r) => {
    const quota = sum(
      ds.quotas.filter((q) => q.repId === r.repId && q.quarter.endsWith("FY2026")).map((q) => (q.quarter === CURRENT_QUARTER ? q.quota * q4Elapsed() : q.quota)),
    );
    const won = sum(ds.opportunities.filter((o) => isNewLogo(o) && o.isWon && o.ownerId === r.repId && o.closeDate >= "2026-01-01").map((o) => o.amount));
    return { repId: r.repId, repName: r.repName, segment: r.segment, hireDate: r.hireDate, quota, won, attainment: quota ? won / quota : null };
  });
  const bands = [
    { label: "Under 50%", lo: -1, hi: 0.5 },
    { label: "50–74%", lo: 0.5, hi: 0.75 },
    { label: "75–99%", lo: 0.75, hi: 0.995 },
    { label: "100%+", lo: 0.995, hi: Infinity },
  ].map((b) => ({ label: b.label, reps: rows.filter((r) => r.attainment !== null && r.attainment >= b.lo && r.attainment < b.hi).map((r) => r.repName) }));
  const measured = rows.filter((r) => r.attainment !== null);
  return { rows, bands, atOrAbove: measured.filter((r) => r.attainment! >= 0.995).length, measured: measured.length };
}

/**
 * Ramp: days from hire to first SQO and first win for AEs hired in the data window, and productivity
 * of AEs hired before it (ramped for all of FY2026): annualized FY2026 new-logo ARR per AE and per $ of OTE.
 */
export function rampAndProductivity(ds: Dataset) {
  const aes = ds.reps.filter((r) => r.role === "AE");
  const firstDate = (repId: string, f: (o: Opportunity) => string | null) =>
    ds.opportunities.filter((o) => o.ownerId === repId && isNewLogo(o)).map(f).filter((d): d is string => !!d).sort()[0] ?? null;
  const newHires = aes
    .filter((r) => r.hireDate >= WINDOW_START)
    .map((r) => {
      const sqo = firstDate(r.repId, (o) => o.sqoDate);
      const win = firstDate(r.repId, (o) => (o.isWon ? o.closeDate : null));
      return { repName: r.repName, segment: r.segment, hireDate: r.hireDate, daysToFirstSqo: sqo ? daysBetween(r.hireDate, sqo) : null, daysToFirstWin: win ? daysBetween(r.hireDate, win) : null, tenureDays: daysBetween(r.hireDate, SNAPSHOT) };
    });
  const yearShare = daysBetween("2026-01-01", SNAPSHOT) / 365;
  const ramped = aes
    .filter((r) => r.hireDate < WINDOW_START)
    .map((r) => {
      const won = sum(ds.opportunities.filter((o) => isNewLogo(o) && o.isWon && o.ownerId === r.repId && o.closeDate >= "2026-01-01").map((o) => o.amount));
      return { repName: r.repName, segment: r.segment, annualized: won / yearShare, ote: r.ote };
    });
  return {
    newHires,
    ramped,
    avgAnnualized: ramped.length ? sum(ramped.map((r) => r.annualized)) / ramped.length : 0,
    productivity: ratio(sum(ramped.map((r) => r.annualized)), sum(ramped.map((r) => r.ote))), // new ARR per $1 of OTE
  };
}

/**
 * Magic number and CAC payback by quarter. Net new ARR = won new logo + won expansion − contraction − churn
 * in the quarter. Magic number = net new ARR ÷ prior-quarter S&M spend (ARR is already annual, so no ×4). CAC payback (months) =
 * prior-quarter S&M ÷ (gross new ARR × gross margin ÷ 12).
 */
export function efficiencyByQuarter(ds: Dataset) {
  const spend = new Map(ds.spend.map((s) => [s.quarter, s]));
  const prior: Record<string, string> = { "Q1 FY2026": "Q4 FY2025", "Q2 FY2026": "Q1 FY2026", "Q3 FY2026": "Q2 FY2026", "Q4 FY2026": "Q3 FY2026" };
  return FY26_QUARTERS.map((q) => {
    const won = ds.opportunities.filter((o) => o.isWon && quarterOf(o.closeDate) === q);
    const newLogo = sum(won.filter(isNewLogo).map((o) => o.amount));
    const expansion = sum(won.filter((o) => o.type === "Expansion").map((o) => o.amount));
    const contraction = sum(ds.retention.filter((r) => r.contractionDate && quarterOf(r.contractionDate) === q).map((r) => r.contractionArr));
    const churn = sum(ds.retention.filter((r) => r.churnDate && quarterOf(r.churnDate) === q).map((r) => r.churnedArr));
    const gross = newLogo + expansion;
    const net = gross - contraction - churn;
    const sm = spend.get(prior[q])?.totalSmSpend ?? 0;
    return {
      quarter: q,
      partial: q === CURRENT_QUARTER,
      newLogo,
      expansion,
      contraction,
      churn,
      net,
      priorSpend: sm,
      magicNumber: sm ? net / sm : null,
      cacPaybackMonths: gross ? sm / ((gross * GROSS_MARGIN) / 12) : null,
    };
  });
}

/** Average payback and magic number over the quarters that have finished. */
export function efficiencyAverage(ds: Dataset) {
  const done = efficiencyByQuarter(ds).filter((e) => !e.partial);
  return {
    magicNumber: sum(done.map((e) => e.magicNumber ?? 0)) / done.length,
    cacPaybackMonths: sum(done.map((e) => e.cacPaybackMonths ?? 0)) / done.length,
  };
}

// ---------------------------------------------------------------- revenue & retention
export function retentionSummary(ds: Dataset, segment?: Segment) {
  const rows = ds.retention.filter((r) => !segment || r.segment === segment);
  const start = sum(rows.map((r) => r.arrStart));
  const expansion = sum(rows.map((r) => r.expansionArr));
  const contraction = sum(rows.map((r) => r.contractionArr));
  const churn = sum(rows.map((r) => r.churnedArr));
  return {
    segment: segment ?? "All",
    customersStart: rows.length,
    churnedCustomers: rows.filter((r) => r.status === "Churned").length,
    start,
    expansion,
    contraction,
    churn,
    nrr: start ? (start + expansion - contraction - churn) / start : null,
    grr: start ? (start - contraction - churn) / start : null,
    logoRetention: rows.length ? rows.filter((r) => r.status === "Active").length / rows.length : null,
  };
}

/** ARR bridge for the trailing 12 months: start → + new logo → + expansion → − contraction → − churn → today. */
export function arrBridge(ds: Dataset) {
  const inWindow = (o: Opportunity) => o.isWon && o.closeDate >= WINDOW_START && o.closeDate <= SNAPSHOT;
  const start = sum(ds.retention.map((r) => r.arrStart));
  const newLogo = sum(ds.opportunities.filter((o) => inWindow(o) && isNewLogo(o)).map((o) => o.amount));
  const expansion = sum(ds.opportunities.filter((o) => inWindow(o) && o.type === "Expansion").map((o) => o.amount));
  const contraction = sum(ds.retention.map((r) => r.contractionArr));
  const churn = sum(ds.retention.map((r) => r.churnedArr));
  const today = sum(ds.accounts.map((a) => a.currentArr));
  return { start, newLogo, expansion, contraction, churn, today, end: start + newLogo + expansion - contraction - churn };
}

/** Open expansion pipeline by segment, and each AM's FY2026 expansion bookings against quota to date. */
export function expansionPipeline(ds: Dataset) {
  const open = ds.opportunities.filter((o) => o.type === "Expansion" && o.isSqo && !o.isClosed);
  const bySegment = SEGMENTS.map((segment) => {
    const xs = open.filter((o) => o.segment === segment);
    return { segment, deals: xs.length, amount: sum(xs.map((o) => o.amount)), closingQ4: sum(xs.filter((o) => quarterOf(o.closeDate) === CURRENT_QUARTER).map((o) => o.amount)) };
  });
  const ams = ds.reps.filter((r) => r.role === "AM").map((r) => {
    const quota = sum(ds.quotas.filter((q) => q.repId === r.repId && q.quarter.endsWith("FY2026")).map((q) => (q.quarter === CURRENT_QUARTER ? q.quota * q4Elapsed() : q.quota)));
    const won = sum(ds.opportunities.filter((o) => o.type === "Expansion" && o.isWon && o.ownerId === r.repId && o.closeDate >= "2026-01-01").map((o) => o.amount));
    const pipe = sum(open.filter((o) => o.ownerId === r.repId).map((o) => o.amount));
    return { repId: r.repId, repName: r.repName, segment: r.segment, quota, won, attainment: quota ? won / quota : null, openPipeline: pipe };
  });
  return { bySegment, ams, total: sum(open.map((o) => o.amount)) };
}

/**
 * Churn risk: active customers whose renewal falls in the next 180 days and whose health score is
 * under 50. Health comes from the Retention sheet (usage and engagement signals in a real CRM).
 */
export function churnRisk(ds: Dataset) {
  const horizon = (() => {
    const t = new Date(SNAPSHOT + "T00:00:00Z");
    t.setUTCDate(t.getUTCDate() + 180);
    return t.toISOString().slice(0, 10);
  })();
  const active = ds.retention.filter((r) => r.status === "Active");
  const atRisk = active.filter((r) => r.renewalDate && r.renewalDate <= horizon && (r.healthScore ?? 100) < 50);
  const bySegment = SEGMENTS.map((segment) => {
    const seg = active.filter((r) => r.segment === segment);
    const risk = atRisk.filter((r) => r.segment === segment);
    const segArr = sum(seg.map((r) => r.arrNow));
    return { segment, customers: seg.length, atRisk: risk.length, arrAtRisk: sum(risk.map((r) => r.arrNow)), shareOfArr: ratio(sum(risk.map((r) => r.arrNow)), segArr) };
  });
  return { bySegment, accounts: [...atRisk].sort((a, b) => b.arrNow - a.arrNow), horizon };
}
