import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerPlan } from "@/components/CustomerPlan";
import { PageHeader } from "@/components/ui";
import { arrBridge, expansionPipeline, renewalCalendar, retentionSummary } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { openOnboardings } from "@/lib/growth";
import { arrOutlook } from "@/lib/arrOutlook";
import { daysBetween, SEGMENTS, SNAPSHOT } from "@/lib/metrics";
import { plannerContext } from "@/lib/planDefaults";

export const metadata: Metadata = { title: "Revenue & retention" };

export default async function RetentionPage() {
  const ds = await getDataset();
  const b = arrBridge(ds);
  const all = retentionSummary(ds);
  const segs = SEGMENTS.map((s) => retentionSummary(ds, s));
  const exp = expansionPipeline(ds);
  const calendar = renewalCalendar(ds);
  const rowsAll = calendar.flatMap((m) => m.rows);
  const in90 = new Date(Date.parse(SNAPSHOT) + 90 * 86_400_000).toISOString().slice(0, 10);
  const products = new Map(ds.accounts.map((a) => [a.accountId, a]));
  /** What the account record shows, most worrying first. */
  const signals = (r: (typeof rowsAll)[number]) => {
    const a = products.get(r.accountId);
    return [r.contractionArr > 0 && `cut ${usd(r.contractionArr)} of spend`, a?.recentLayoffs && "had layoffs", !r.expansionArr && "nothing added in 12 months", a?.productsOwned?.length === 1 && "one product"].filter(Boolean).slice(0, 2).join(", ");
  };
  const accountOwner = new Map(ds.accounts.map((a) => [a.accountId, a.ownerId]));
  const repName = (id: string | null | undefined) => ds.reps.find((r) => r.repId === id)?.repName ?? "–";
  const amOf = (accountId: string) => repName(accountOwner.get(accountId));
  /** Which renewals need a call. */
  const playOf = (r: (typeof rowsAll)[number]): "save" | "secure" | null => {
    const h = r.healthScore ?? 100;
    if (h < 50) return "save";
    return h < 60 && r.renewalDate! <= in90 ? "secure" : null;
  };

  // The next 12 months, on the same basis as the hiring plan.
  const look = arrOutlook(ds);
  const plan = plannerContext(ds).defaults;
  const target = plan.startArr * plan.nrr;
  const arrOf = (seg: string) => ds.accounts.filter((a) => a.segment === seg).reduce((n, a) => n + a.currentArr, 0);
  const road = segs.map((s) => ({ key: s.segment, arr: arrOf(s.segment), rate: look.lossRate[s.segment as keyof typeof look.lossRate] ?? 0, grr: s.grr, nrr: s.nrr }));
  const customers = ds.accounts.filter((a) => a.currentArr > 0).map((a) => ({ id: a.accountId, segment: a.segment, arr: a.currentArr, am: amOf(a.accountId), name: a.accountName, ...(() => { const k = ds.retention.find((x) => x.accountId === a.accountId); return { renews: k?.renewalDate && k.renewalDate >= SNAPSHOT ? k.renewalDate : null, health: k?.healthScore ?? null }; })() }));
  const stuck = new Set(openOnboardings(ds).filter((o) => o.status === "Stalled").map((o) => o.accountId ?? ds.opportunities.find((x) => x.oppId === o.oppId)!.accountId));
  const inWindow = (r: (typeof rowsAll)[number]) => r.renewalDate! <= in90;
  const asCustomer = (r: (typeof rowsAll)[number]) => ({ id: r.accountId, segment: r.segment, arr: r.arrNow, am: amOf(r.accountId) });
  const ams = exp.ams.map((a) => ({ name: a.repName, attainment: a.attainment, open: a.openPipeline, sold: ds.opportunities.filter((o) => o.ownerId === a.repId && o.type === "Expansion" && o.isWon && daysBetween(o.closeDate, SNAPSHOT) <= 365).reduce((n, o) => n + o.amount, 0), openHref: dealsHref({ owner: a.repId, type: "Expansion", status: "open", title: `${a.repName}: open expansion deals` }) }));
  const dealsLink = (accountId: string, name: string) => { const ids = ds.opportunities.filter((o) => o.accountId === accountId).map((o) => o.oppId); return ids.length ? dealsHref({ ids, title: `${name}: all deals` }) : null; };

  return (
    <>
      <PageHeader title="Revenue & retention" lead="How much of the base we keep, which renewals need a call, and what to sell next." />
      {/* Both ids are linked from the weekly review and the planner. */}
      <div id="bridge" className="scroll-mt-20"><div id="churn-risk" className="scroll-mt-20 space-y-4">
        <Suspense fallback={<p className="text-sm text-ink-2">Loading customers…</p>}>
          <CustomerPlan
            today={b.today} target={target} segments={road} customers={customers}
            renewals={rowsAll.filter((r) => playOf(r) && inWindow(r)).map((r) => ({ ...asCustomer(r), name: r.accountName, date: r.renewalDate!, health: r.healthScore, why: signals(r), href: dealsLink(r.accountId, r.accountName) }))}
            later={rowsAll.filter((r) => playOf(r) && !inWindow(r)).map(asCustomer)}
            stalled={customers.filter((c) => stuck.has(c.id))}
            offers={look.offers.map((r) => ({ id: r.accountId, name: r.accountName, segment: r.segment, product: r.interest, value: r.value, am: amOf(r.accountId), ...(() => { const k = ds.retention.find((x) => x.accountId === r.accountId); return { renews: k?.renewalDate && k.renewalDate > SNAPSHOT ? k.renewalDate : null, health: k?.healthScore ?? null }; })(), href: dealsLink(r.accountId, r.accountName) }))}
            open={look.open * look.openWin} offerWin={look.offerWin} ams={ams} sold={look.sold} kept={all.nrr}
            subtitle={`A renewal needs a call when it falls within 90 days and health is under 60. The notes are facts from the account record; the data holds no reason for a low score. Customers won in the last 12 months have no health score yet. Likely losses = each segment's loss rate over the last 12 months (Nov 1, 2025 to ${shortDate(SNAPSHOT)}) on today's ARR; it doesn't use health scores. The hiring plan assumes ${pct(plan.nrr)} net dollar retention on ${usd(plan.startArr)}. In sight = ${usd(look.open)} of open expansion deals at the ${pct(look.openWin)} win rate of qualified ones, plus ${usd(look.offered)} of products to offer at list price and the ${pct(look.offerWin)} win rate of every expansion deal. Gross and net retention cover the customers we had 12 months ago. Net dollar retention over those 12 months was ${pct(all.nrr)}, gross retention ${pct(all.grr)}. A renewal you call counts as its outcome; the rest stay at the segment's loss rate.`}
          />
        </Suspense>
      </div></div>
    </>
  );
}
