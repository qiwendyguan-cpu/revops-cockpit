import { retentionSummary, expansionPipeline, arrBridge } from "./analysis";
import type { Dataset } from "./dataset";
import { whitespace } from "./growth";
import { SEGMENTS } from "./metrics";

const yearOn = (iso: string) => `${Number(iso.slice(0, 4)) + 1}${iso.slice(4)}`;

/**
 * What existing customers do over the next 12 months: what renews, what we would lose at each segment's loss rate over the
 * last 12 months, and the expansion already in sight. The retention page and the hiring plan both read it, so they agree.
 */
export function arrOutlook(ds: Dataset) {
  const lossRate = Object.fromEntries(SEGMENTS.map((s) => [s, 1 - (retentionSummary(ds, s).grr ?? 1)])) as Record<string, number>;
  const known = new Map(ds.retention.map((r) => [r.accountId, r]));
  const notLive = new Set(ds.onboarding.filter((o) => o.daysToGoLive === null).map((o) => o.accountId));
  // Customers won in the last 12 months have no renewal date on record: assume a 12-month term from signature.
  const fresh = ds.accounts.filter((a) => a.currentArr > 0 && !known.has(a.accountId)).flatMap((a) => {
    const signed = ds.opportunities.filter((o) => o.accountId === a.accountId && o.isWon && o.type === "New Logo").map((o) => o.closeDate).sort()[0];
    return signed ? [{ accountId: a.accountId, name: a.accountName, segment: a.segment, arr: a.currentArr, date: yearOn(signed), live: !notLive.has(a.accountId) }] : [];
  });
  const losing = ds.accounts.reduce((t, a) => t + a.currentArr * (lossRate[a.segment] ?? 0), 0);
  // Open deals are already qualified; an offer isn't, so it gets the lower rate of every expansion deal ever closed.
  const closed = ds.opportunities.filter((o) => o.type === "Expansion" && o.isClosed);
  const rate = (xs: typeof closed) => xs.filter((o) => o.isWon).length / Math.max(1, xs.length);
  const openWin = rate(closed.filter((o) => o.isSqo));
  const offerWin = rate(closed);
  const open = expansionPipeline(ds).total;
  const offers = whitespace(ds).rows.filter((r) => { const k = known.get(r.accountId); return k?.status === "Active" && k.healthScore !== null && k.healthScore >= 60 && !notLive.has(r.accountId); });
  const offered = offers.reduce((t, r) => t + r.value, 0);
  return { lossRate, fresh, losing, open, openWin, offered, offers, offerWin, inSight: open * openWin + offered * offerWin, sold: arrBridge(ds).expansion };
}
export type ArrOutlook = Pick<ReturnType<typeof arrOutlook>, "losing" | "inSight" | "sold">;
