/**
 * Sales activity, onboarding handoff, and customer segmentation / account growth.
 * Pure functions over the Dataset (Activities, Onboarding, Products and Accounts sheets).
 */
import type { Dataset, Segment } from "./dataset";
import { SEGMENTS, SNAPSHOT } from "./metrics";

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

// ---------------------------------------------------------------- activity
/** Full weeks used for per-rep averages: the 12 weeks before the snapshot week. */
export const ACTIVITY_WEEKS = 12;
const snapshotWeek = (() => {
  const d = new Date(Date.parse(SNAPSHOT));
  return addDays(SNAPSHOT, -((d.getUTCDay() + 6) % 7));
})();
export const ACTIVITY_FROM = addDays(snapshotWeek, -7 * ACTIVITY_WEEKS);

export type ActivityFlag = "Logging gap" | "Effort gap" | "Ramping" | null;

/** AEs: average weekly activity vs segment peers, and SQOs created per 10 meetings held. */
export function aeActivity(ds: Dataset) {
  const aes = ds.reps.filter((r) => r.role === "AE");
  const rows = aes.map((rep) => {
    const wk = ds.activities.filter((a) => a.repId === rep.repId && a.weekStart >= ACTIVITY_FROM && a.weekStart < snapshotWeek);
    const n = wk.length || 1;
    const calls = wk.reduce((s, a) => s + a.calls, 0) / n;
    const emails = wk.reduce((s, a) => s + a.emails, 0) / n;
    const meetings = wk.reduce((s, a) => s + a.meetingsHeld, 0) / n;
    const meetingsTotal = wk.reduce((s, a) => s + a.meetingsHeld, 0);
    const sqos = ds.opportunities.filter(
      (o) => o.ownerId === rep.repId && o.type === "New Logo" && o.sqoDate && o.sqoDate >= ACTIVITY_FROM && o.sqoDate < snapshotWeek,
    ).length;
    return {
      repId: rep.repId,
      repName: rep.repName,
      segment: rep.segment as Segment,
      hireDate: rep.hireDate,
      weeks: wk.length,
      calls,
      emails,
      meetings,
      total: calls + emails + meetings,
      sqos,
      sqosPer10Meetings: meetingsTotal ? (sqos / meetingsTotal) * 10 : null,
    };
  });
  return rows.map((r) => {
    const peers = rows.filter((p) => p.segment === r.segment && p.repId !== r.repId && p.weeks >= ACTIVITY_WEEKS);
    const peerTotal = median(peers.map((p) => p.total));
    const peerSqos = median(peers.map((p) => p.sqos));
    const vsPeers = peerTotal ? r.total / peerTotal : null;
    const ramping = days(r.hireDate, SNAPSHOT) < 120;
    let flag: ActivityFlag = null;
    if (ramping) flag = "Ramping";
    else if (vsPeers !== null && vsPeers < 0.7) flag = peerSqos && r.sqos >= 0.8 * peerSqos ? "Logging gap" : "Effort gap";
    return { ...r, peerTotal, peerSqos, vsPeers, flag };
  });
}

/** SDRs: meetings booked vs held over the same window. */
export function sdrMeetings(ds: Dataset) {
  return ds.reps
    .filter((r) => r.role === "SDR")
    .map((rep) => {
      const wk = ds.activities.filter((a) => a.repId === rep.repId && a.weekStart >= ACTIVITY_FROM && a.weekStart < snapshotWeek);
      const booked = wk.reduce((s, a) => s + a.meetingsBooked, 0);
      const held = wk.reduce((s, a) => s + a.meetingsHeld, 0);
      return { repId: rep.repId, repName: rep.repName, segment: rep.segment, booked, held, heldRate: booked ? held / booked : null };
    });
}

// ---------------------------------------------------------------- onboarding
export function onboardingBySegment(ds: Dataset) {
  return SEGMENTS.map((segment) => {
    const rows = ds.onboarding.filter((o) => o.segment === segment);
    const live = rows.filter((o) => o.daysToGoLive !== null);
    const target = rows[0]?.targetDays ?? 0;
    return {
      segment,
      deals: rows.length,
      live: live.length,
      target,
      medianDays: median(live.map((o) => o.daysToGoLive!)),
      onTime: live.length ? live.filter((o) => o.daysToGoLive! <= o.targetDays).length / live.length : null,
      open: rows.length - live.length,
    };
  });
}

export function handoffImpact(ds: Dataset) {
  return [true, false].map((complete) => {
    const rows = ds.onboarding.filter((o) => o.handoffComplete === complete);
    const live = rows.filter((o) => o.daysToGoLive !== null);
    return {
      complete,
      deals: rows.length,
      medianDaysVsTarget: median(live.map((o) => o.daysToGoLive! / o.targetDays)),
      onTime: live.length ? live.filter((o) => o.daysToGoLive! <= o.targetDays).length / live.length : null,
      stalled: rows.filter((o) => o.status === "Stalled").length,
    };
  });
}

export function handoffByAe(ds: Dataset) {
  const ids = [...new Set(ds.onboarding.map((o) => o.aeId))];
  return ids
    .map((id) => {
      const rows = ds.onboarding.filter((o) => o.aeId === id);
      return {
        repId: id,
        repName: ds.reps.find((r) => r.repId === id)?.repName ?? id,
        deals: rows.length,
        missing: rows.filter((o) => !o.handoffComplete).map((o) => o.oppId),
        complete: rows.filter((o) => o.handoffComplete).length,
        rate: rows.length ? rows.filter((o) => o.handoffComplete).length / rows.length : null,
      };
    })
    .sort((a, b) => (a.rate ?? 1) - (b.rate ?? 1));
}

/** Deals not live yet, oldest first. */
export function openOnboardings(ds: Dataset) {
  return ds.onboarding
    .filter((o) => o.status !== "Live")
    .map((o) => ({ ...o, daysSinceClose: days(o.closeDate, SNAPSHOT) }))
    .sort((a, b) => b.daysSinceClose / b.targetDays - a.daysSinceClose / a.targetDays);
}

export function blockerCounts(ds: Dataset) {
  const m = new Map<string, number>();
  for (const o of ds.onboarding) if (o.blocker) m.set(o.blocker, (m.get(o.blocker) ?? 0) + 1);
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

// ---------------------------------------------------------------- segmentation & account growth
export const ADD_ONS = ["Real-time CDC", "Reverse ETL", "Governance"] as const;

const customers = (ds: Dataset) => ds.accounts.filter((a) => a.type === "Customer");
const price = (ds: Dataset, product: string, segment: Segment) =>
  ds.products.find((p) => p.product === product && p.segment === segment)?.listArr ?? 0;

/** Whitespace = list ARR of each customer's next likely product (product_interest), by product and segment. */
export function whitespace(ds: Dataset) {
  const rows = customers(ds)
    .filter((a) => a.productInterest)
    .map((a) => ({
      accountId: a.accountId,
      accountName: a.accountName,
      segment: a.segment,
      industry: a.industry,
      ownerId: a.ownerId,
      currentArr: a.currentArr,
      owned: a.productsOwned,
      interest: a.productInterest!,
      value: price(ds, a.productInterest!, a.segment),
    }));
  const byProduct = ADD_ONS.map((product) => {
    const out: Record<string, number | string> = { label: product };
    for (const s of SEGMENTS) out[s] = rows.filter((r) => r.interest === product && r.segment === s).reduce((t, r) => t + r.value, 0);
    return out;
  });
  const total = rows.reduce((t, r) => t + r.value, 0);
  const top = [...rows].sort((a, b) => b.value - a.value || b.currentArr - a.currentArr).slice(0, 12);
  return { rows, byProduct, total, top };
}

/** Regulated industries' interest in Governance vs ownership (MM + ENT). */
export function governanceGap(ds: Dataset) {
  const reg = customers(ds).filter((a) => ["Fintech", "Healthtech", "Government"].includes(a.industry) && a.segment !== "SMB");
  const want = reg.filter((a) => a.productInterest === "Governance");
  return {
    customers: reg.length,
    own: reg.filter((a) => a.productsOwned.includes("Governance")).length,
    want: want.length,
    accounts: want.map((a) => ({ a, value: price(ds, "Governance", a.segment) })).sort((x, y) => y.value - x.value || y.a.currentArr - x.a.currentArr),
    value: want.reduce((t, a) => t + price(ds, "Governance", a.segment), 0),
  };
}

/** New-logo win rate, average deal and open pipeline by use case. */
export function performanceByUseCase(ds: Dataset) {
  const ucs = [...new Set(ds.opportunities.map((o) => o.useCase))];
  return ucs
    .map((useCase) => {
      const nl = ds.opportunities.filter((o) => o.useCase === useCase && o.type === "New Logo");
      const closed = nl.filter((o) => o.isClosed && o.sqoDate);
      const won = closed.filter((o) => o.isWon);
      const open = nl.filter((o) => o.isSqo && !o.isClosed);
      return {
        useCase,
        closed: closed.length,
        won: won.length,
        winRate: closed.length ? won.length / closed.length : null,
        avgDeal: won.length ? won.reduce((s, o) => s + o.amount, 0) / won.length : null,
        openPipeline: open.reduce((s, o) => s + o.amount, 0),
      };
    })
    .sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0));
}

/** Every won customer as a share of the segment's go-live target: finished ones at go-live, open ones at today. */
export function goLiveSpread(ds: Dataset) {
  return ds.onboarding.map((o) => ({
    id: o.oppId,
    aeId: o.aeId,
    name: o.accountName,
    segment: o.segment,
    complete: o.handoffComplete,
    live: o.daysToGoLive !== null,
    ratio: (o.daysToGoLive ?? days(o.closeDate, SNAPSHOT)) / o.targetDays,
  }));
}

/** Late-stage new-logo deals due this quarter: the next handoffs, riskiest AE record first. */
export function nextHandoffs(ds: Dataset, quarterEnd: string) {
  const byAe = new Map(handoffByAe(ds).map((a) => [a.repId, a]));
  const target = new Map(onboardingBySegment(ds).map((s) => [s.segment, s.target]));
  // The AM who takes most of that segment's customers.
  const am = (segment: string) => {
    const n = new Map<string, number>();
    for (const o of ds.onboarding.filter((x) => x.segment === segment)) n.set(o.amId, (n.get(o.amId) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  };
  return ds.opportunities
    .filter((o) => o.type === "New Logo" && !o.isClosed && /^4/.test(o.stage) && o.closeDate <= quarterEnd)
    .map((o) => ({ oppId: o.oppId, name: o.accountName, segment: o.segment, aeId: o.ownerId, amId: am(o.segment), amount: o.amount, closeDate: o.closeDate, liveBy: addDays(o.closeDate, target.get(o.segment) ?? 30), rate: byAe.get(o.ownerId)?.rate ?? null, deals: byAe.get(o.ownerId)?.deals ?? 0 }))
    .sort((a, b) => (a.rate ?? 1) - (b.rate ?? 1) || a.closeDate.localeCompare(b.closeDate));
}
