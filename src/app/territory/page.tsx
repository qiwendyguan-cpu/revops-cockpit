import { shortDate } from "@/lib/format";
import type { Metadata } from "next";
import { Suspense } from "react";
import { TerritoryApp } from "@/components/TerritoryApp";
import { PageHeader } from "@/components/ui";
import { attainmentDrivers } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { daysBetween, quarterOf, repScorecard, SNAPSHOT } from "@/lib/metrics";
import { fy27Team } from "@/lib/planDefaults";
import type { ScoredInput } from "@/lib/territory";

export const metadata: Metadata = { title: "Accounts & territory" };

export default async function TerritoryPage() {
  const ds = await getDataset();
  const accounts: ScoredInput[] = ds.accounts
    .filter((a) => a.type === "Prospect" || a.type === "Customer")
    .map((a) => {
      const sqos = ds.opportunities.filter((o) => o.accountId === a.accountId && o.type === "New Logo" && o.isSqo && o.isClosed);
      const every = ds.opportunities.filter((o) => o.accountId === a.accountId && o.type === "New Logo");
      const lost = every.filter((o) => o.isClosed && !o.isWon).sort((x, y) => y.closeDate.localeCompare(x.closeDate));
      const leads = ds.leads.filter((l) => l.accountId === a.accountId).length;
      return {
        past: every.some((o) => !o.isClosed) ? "open deal" : lost.length ? `lost ${lost.length} deal${lost.length === 1 ? "" : "s"}, last ${shortDate(lost[0].closeDate).split(",")[0]}` : leads ? `${leads} lead${leads === 1 ? "" : "s"}, no deal yet` : "no leads yet",
        accountId: a.accountId,
        accountName: a.accountName,
        segment: a.segment,
        industry: a.industry,
        employees: a.employees,
        crm: a.crm,
        recentFunding: a.recentFunding,
        recentLayoffs: a.recentLayoffs,
        ownerId: a.ownerId,
        type: a.type,
        hasOpenDeal: ds.opportunities.some((o) => o.accountId === a.accountId && !o.isClosed),
        lostRecently: lost.filter((o) => daysBetween(o.closeDate, SNAPSHOT) <= 90)[0]?.closeDate,
        closedSqos: sqos.length,
        wonSqos: sqos.filter((o) => o.isWon).length,
      };
    });
  /** New ARR an AE won from inbound and partner leads in the last 12 months. */
  const inbound = (id: string) => ds.opportunities.filter((o) => o.ownerId === id && o.type === "New Logo" && o.isWon && (o.source === "Inbound" || o.source === "Partner") && daysBetween(o.closeDate, SNAPSHOT) <= 365).reduce((n, o) => n + o.amount, 0);
  /** Share of an AE's decided new-logo deals they won; null under 10. */
  const winOf = (id: string) => { const xs = ds.opportunities.filter((o) => o.ownerId === id && o.type === "New Logo" && o.isSqo && o.isClosed); return xs.length >= 10 ? xs.filter((o) => o.isWon).length / xs.length : null; };
  const segWin = Object.fromEntries((["SMB", "MM", "ENT"] as const).map((x) => { const xs = ds.opportunities.filter((o) => o.type === "New Logo" && o.isSqo && o.isClosed && o.segment === x); return [x, xs.filter((o) => o.isWon).length / Math.max(1, xs.length)]; })) as Record<"SMB" | "MM" | "ENT", number>;
  const q4 = new Map(repScorecard(ds).map((r) => [r.repId, r.projectedAttainment]));
  const aes = ds.reps.filter((r) => r.role === "AE").map((r) => ({ repId: r.repId, repName: r.repName, segment: r.segment as "SMB" | "MM" | "ENT", quota: r.annualQuota ?? 0, q4: q4.get(r.repId) ?? null, inbound: inbound(r.repId), win: winOf(r.repId) }));
  const planned = fy27Team(ds).hires;
  const hires = planned.map((h) => { const same = planned.filter((x) => x.segment === h.segment && x.firm === h.firm); return { repId: h.id, repName: `New ${h.segment} AE${same.length > 1 ? ` ${same.indexOf(h) + 1}` : ""}`, segment: h.segment, quota: aes.find((x) => x.segment === h.segment)?.quota ?? 0, start: h.month, firm: h.firm }; });
  // What each AE is likely to sell in FY27 as a share of quota, worked out as on the comp page: the segment's planned sales, shared by FY26 level.
  const team = fy27Team(ds);
  const yearElapsed = Math.min(1, daysBetween("2026-01-01", SNAPSHOT) / 365);
  const ramping = new Set(repScorecard(ds).filter((r) => r.ramp).map((r) => r.repId));
  const sellers = ds.reps.filter((r) => r.role === "AE").map((r) => ({ id: r.repId, segment: r.segment as "SMB" | "MM" | "ENT", ote: r.ote, booked: ds.opportunities.filter((o) => o.ownerId === r.repId && o.isWon && o.type === "New Logo" && /FY2026$/.test(quarterOf(o.closeDate))).reduce((n, o) => n + o.amount, 0) / yearElapsed }));
  const judged = sellers.filter((x) => !ramping.has(x.id));
  const mean = judged.reduce((n, x) => n + x.booked, 0) / Math.max(1, judged.reduce((n, x) => n + 4 * x.ote, 0));
  const indexOf = (x: (typeof sellers)[number]) => (ramping.has(x.id) ? 1 : x.booked / (4 * x.ote) / mean);
  const firmHires = team.hires.filter((h) => h.firm);
  const levelOf = (g: "SMB" | "MM" | "ENT") => team.planned[g] / Math.max(1, sellers.filter((x) => x.segment === g).reduce((n, x) => n + indexOf(x) * 4 * x.ote * (team.keep[g] ?? 1), 0) + firmHires.filter((h) => h.segment === g).reduce((n, h) => n + 4 * h.ote * h.share, 0));
  const likely = Object.fromEntries([...sellers.map((x) => [x.id, levelOf(x.segment) * indexOf(x)]), ...team.hires.map((h) => [h.id, levelOf(h.segment)])]) as Record<string, number>;
  /** What cost each AE the most this year, as on the reps page. */
  const main = Object.fromEntries(attainmentDrivers(ds).map((d) => [d.repId, d.main ?? null])) as Record<string, string | null>;
  const won = ds.opportunities.filter((o) => o.type === "New Logo" && o.isWon);
  const deal = Object.fromEntries((["SMB", "MM", "ENT"] as const).map((x) => { const xs = won.filter((o) => o.segment === x); return [x, xs.reduce((a, o) => a + o.amount, 0) / Math.max(1, xs.length)]; })) as Record<"SMB" | "MM" | "ENT", number>;
  /** New-logo deals qualified a month over the last 90 days, by segment. */
  const books = Object.fromEntries((["SMB", "MM", "ENT"] as const).map((x) => [x, ds.opportunities.filter((o) => o.type === "New Logo" && o.segment === x && o.sqoDate && daysBetween(o.sqoDate, SNAPSHOT) >= 0 && daysBetween(o.sqoDate, SNAPSHOT) < 90).length / 3])) as Record<"SMB" | "MM" | "ENT", number>;
  return (
    <>
      <PageHeader
        title="Accounts & territory"
        lead="Are the books fair, and which accounts should move?"
      />
      <div className="space-y-4">
      <Suspense fallback={<p className="text-sm text-ink-2">Loading territories…</p>}>
        <TerritoryApp accounts={accounts} aes={aes} hires={hires} likely={likely} main={main} deal={deal} segWin={segWin} pace={books} />
      </Suspense>
      </div>
    </>
  );
}
