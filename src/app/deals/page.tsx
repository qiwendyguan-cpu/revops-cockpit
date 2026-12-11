import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/BackLink";
import { PageHeader, Pill, Th } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { applyDealFilters, parseDealFilters } from "@/lib/dealQuery";
import { shortDate, usd } from "@/lib/format";
import { dealsHref, type DealFilters } from "@/lib/links";
import { SEGMENTS } from "@/lib/metrics";
import { dealFlags, stageAgeP75 } from "@/lib/risks";

export const metadata: Metadata = { title: "Deal inspection" };
const PAGE = 150;

export default function DealsPage({ searchParams }: PageProps<"/deals">) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-2">Loading deals…</p>}>
      <DealsBody searchParams={searchParams} />
    </Suspense>
  );
}

const LABELS: Partial<Record<keyof DealFilters, string>> = {
  segment: "Segment",
  owner: "Owner",
  source: "Source",
  stage: "Stage",
  type: "Type",
  status: "Status",
  quarter: "Close quarter",
  slipped: "Slipped out of Q4",
  flag: "Flag",
  dq: "Data quality",
  hygiene: "Hygiene",
  forecast: "Forecast roll-up",
  created: "Created in",
  sqoMonth: "Became SQO in",
  lostAt: "Lost at stage",
  sqo: "Reached SQO",
  ids: "Deals",
};

async function DealsBody({ searchParams }: { searchParams: PageProps<"/deals">["searchParams"] }) {
  const raw = await searchParams;
  const isDefault = Object.keys(raw).length === 0;
  const f = parseDealFilters(isDefault ? { status: "open", quarter: "current", type: "New Logo", title: "Open new-logo deals closing this quarter" } : raw);
  const ds = await getDataset();
  const deals = applyDealFilters(ds, f).sort((a, b) => b.amount - a.amount);
  const p75 = stageAgeP75(ds);
  const total = deals.reduce((a, o) => a + o.amount, 0);
  const repName = (id: string) => ds.reps.find((r) => r.repId === id)?.repName ?? id;
  const active = (Object.keys(LABELS) as (keyof DealFilters)[]).filter((k) => f[k] !== undefined);
  const without = (k: keyof DealFilters) => dealsHref({ ...f, [k]: undefined, title: undefined });
  const valueLabel = (k: keyof DealFilters) =>
    k === "owner" ? repName(f.owner!) : k === "quarter" ? "Q4 FY2026" : k === "ids" ? `${f.ids!.length} selected` : k === "slipped" ? "yes" : String(f[k]);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-ink-2">
        <BackLink fallback="/pipeline" /> · <Link href="/" className="hover:underline">WBR</Link> / <Link href="/pipeline" className="hover:underline">Pipeline</Link> / <span className="text-ink">Deals</span>
      </nav>
      <PageHeader
        title={f.title ?? "Deal inspection"}
        lead={(() => {
          const counts = { stale: 0, slipped: 0, moved: 0, meddpicc: 0 };
          for (const o of deals) for (const x of dealFlags(o, p75)) if (x.code in counts) counts[x.code as keyof typeof counts]++;
          const parts = [counts.stale && `${counts.stale} stale in stage`, counts.slipped && `${counts.slipped} slipped out of Q4 this week`, counts.moved && `${counts.moved} pushed within the quarter this week`, counts.meddpicc && `${counts.meddpicc} with MEDDPICC gaps`].filter(Boolean);
          return `${deals.length} deal${deals.length === 1 ? "" : "s"}, ${usd(total)}${parts.length ? `: ${parts.join(", ")}` : ""}.`;
        })()}
      />

      <div className="rounded-lg border border-black/10 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-ink-2">Filters:</span>
          {active.length === 0 && <span className="text-ink-2">none (all deals)</span>}
          {active.map((k) => (
            <Link key={k} href={without(k)} className="rounded-full border border-black/15 px-2.5 py-1 hover:border-black/40" aria-label={`Remove filter ${LABELS[k]}`}>
              {LABELS[k]}: {valueLabel(k)} <span aria-hidden>×</span>
            </Link>
          ))}
          {active.length > 0 && (
            <Link href="/deals?all=1" className="text-series-1 hover:underline">
              Show all deals
            </Link>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs">
          <span className="text-ink-2">Quick filters:</span>
          {SEGMENTS.map((s) => (
            <Link key={s} className="text-series-1 hover:underline" href={dealsHref({ ...f, segment: s, title: undefined })}>{s}</Link>
          ))}
          <Link className="text-series-1 hover:underline" href={dealsHref({ ...f, status: "open", title: undefined })}>Open</Link>
          <Link className="text-series-1 hover:underline" href={dealsHref({ ...f, quarter: "current", title: undefined })}>Closing Q4</Link>
          <Link className="text-series-1 hover:underline" href={dealsHref({ ...f, flag: "stale", title: undefined })}>Stale in stage</Link>
          <Link className="text-series-1 hover:underline" href={dealsHref({ ...f, flag: "pushed", title: undefined })}>Pushed 2+ times</Link>
          <Link className="text-series-1 hover:underline" href={dealsHref({ ...f, dq: "issues", title: undefined })}>MEDDPICC gaps</Link>
        </div>
        <p className="tabular mt-4 text-sm">
          <span className="text-2xl font-semibold">{usd(total)}</span> <span className="text-ink-2">across {deals.length} deals</span>
        </p>
      </div>

      <div className="mt-4 overflow-x-auto rounded-lg border border-black/10 bg-white">
        {deals.length === 0 ? (
          <p className="p-6 text-sm text-ink-2">No deals match these filters. <Link href="/deals?all=1" className="text-series-1 hover:underline">Show all deals</Link></p>
        ) : (
          <table className="tabular w-full min-w-max text-sm">
            <caption className="sr-only">Deals matching the filters, largest first</caption>
            <thead className="border-b border-black/10">
              <tr>
                <Th>Account</Th>
                <Th right metric="amount">Amount</Th>
                <Th metric="stage">Stage</Th>
                <Th right metric="closeDate">Close date</Th>
                <Th metric="forecastCategory">Category</Th>
                <Th>Owner</Th>
                <Th metric="dealFlags">Flags</Th>
              </tr>
            </thead>
            <tbody>
              {deals.slice(0, PAGE).map((o) => {
                const flags = dealFlags(o, p75);
                const amtChanged = o.prev && o.prev.amount !== o.amount;
                const dateChanged = o.prev && o.prev.closeDate !== o.closeDate;
                return (
                  <tr key={o.oppId} className="border-b border-black/5 hover:bg-black/[.02]">
                    <td className="px-3 py-1.5">
                      <Link href={`/deals/${o.oppId}`} className="font-medium text-series-1 hover:underline">{o.accountName}</Link>
                      <div className="text-[11px] text-ink-2">{o.segment} · {o.source} · {o.type}</div>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {usd(o.amount, { exact: true })}
                      {amtChanged && <div className="text-[11px] text-ink-2">was {usd(o.prev!.amount, { exact: true })} Nov 6</div>}
                      {!o.prev && <div className="text-[11px] text-ink-2">new this week</div>}
                    </td>
                    <td className="px-3 py-1.5">
                      {o.isWon ? "Won" : o.isClosed ? "Lost" : o.stage}
                      {o.prev && o.prev.stage !== o.stage && <div className="text-[11px] text-ink-2">was {o.prev.stage} (changed Nov 6–13)</div>}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {shortDate(o.closeDate)}
                      {dateChanged && <div className="text-[11px] text-[#a32020]">was {shortDate(o.prev!.closeDate)} (moved Nov 6–13)</div>}
                    </td>
                    <td className="px-3 py-1.5">{o.isClosed ? (o.isWon ? "Closed won" : "Closed lost") : o.forecastCategory}</td>
                    <td className="px-3 py-1.5">{o.ownerName}</td>
                    <td className="px-3 py-1.5">
                      <div className="flex max-w-[15rem] flex-wrap gap-1">
                        {flags.map((x) => (
                          <Pill key={x.code} tone={x.code === "meddpicc" || x.code === "default-amount" ? "warn" : "bad"} title={x.reason}>{x.label}</Pill>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {deals.length > PAGE && <p className="p-3 text-xs text-ink-2">Showing the largest {PAGE} of {deals.length} deals. The total above includes all of them.</p>}
      </div>
    </>
  );
}
