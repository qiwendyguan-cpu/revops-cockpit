import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/BackLink";
import { PageHeader, Pill, Th } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { repeatPushers } from "@/lib/analysis";
import { applyDealFilters, parseDealFilters } from "@/lib/dealQuery";
import { repCoaching } from "@/lib/coach";
import type { Opportunity } from "@/lib/dataset";
import { pct, ratioX, shortDate, usd } from "@/lib/format";
import { dealsHref, type DealFilters } from "@/lib/links";
import { CURRENT_QUARTER, quarterOf, SEGMENTS } from "@/lib/metrics";
import { dealFlags, stageAgeP75 } from "@/lib/risks";
import { MANAGERS } from "@/lib/team";

export const metadata: Metadata = { title: "Deal inspection" };
const PAGE = 150;
const STAGE_SHORT: Record<string, string> = { "0 - SQL": "SQL", "1 - Qualified": "Qualified", "2 - Demo": "Demo", "3 - Validation/POC": "POC", "4 - Proposal/Negotiation": "Proposal" };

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
  const sp = await searchParams;
  // A bare /deals opens on the deals that matter this week; ?all=1 shows every deal.
  const isBare = Object.keys(sp).length === 0;
  const f = isBare ? { status: "open", quarter: "current", type: "New Logo", title: "Open Q4 new-logo deals" } as ReturnType<typeof parseDealFilters> : parseDealFilters(sp);
  const ds = await getDataset();
  const p75 = stageAgeP75(ds);
  const moving = (o: Opportunity) => dealFlags(o, p75).some((x) => x.code === "stale" || x.code === "pushed" || x.code === "slipped");
  const settled = (o: Opportunity) => (o.isWon ? 1 : o.isClosed ? 2 : 0);
  // The default list opens with the deals that need a look; a drill keeps its largest deals first.
  const deals = applyDealFilters(ds, f).sort((a, b) => (isBare ? Number(moving(b)) - Number(moving(a)) : f.owner ? settled(a) - settled(b) : 0) || b.amount - a.amount);
  const flagged = deals.filter(moving).length;
  const rep = f.owner ? repCoaching(ds).find((r) => r.repId === f.owner) : undefined;
  // "Close late-stage deals" lists the deals nearest to signing; other points list the flagged ones.
  const closing = rep?.coach.text === "Close late-stage deals";
  const top = rep ? ds.opportunities.filter((o) => o.ownerId === rep.repId && !o.isClosed && o.isSqo && (closing ? quarterOf(o.closeDate) === CURRENT_QUARTER && /^[34]/.test(o.stage) : dealFlags(o, p75).length > 0)).sort((a, b) => (closing ? a.closeDate.localeCompare(b.closeDate) : Number(moving(b)) - Number(moving(a))) || b.amount - a.amount).slice(0, 3) : [];
  const total = deals.reduce((a, o) => a + o.amount, 0);
  const repName = (id: string) => ds.reps.find((r) => r.repId === id)?.repName ?? id;
  const active = (Object.keys(LABELS) as (keyof DealFilters)[]).filter((k) => f[k] !== undefined);
  const without = (k: keyof DealFilters) => {
    const href = dealsHref({ ...f, [k]: undefined, title: undefined });
    return href === "/deals" ? "/deals?all=1" : href;
  };
  const valueLabel = (k: keyof DealFilters) =>
    k === "owner" ? repName(f.owner!) : k === "quarter" ? "Q4 FY2026" : k === "ids" ? `${f.ids!.length} selected` : k === "slipped" ? "yes" : String(f[k]);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-ink-2">
        <BackLink fallback="/pipeline" />
      </nav>
      <PageHeader
        title={isBare ? `${flagged} of ${deals.length} open Q4 deals are stale, pushed or slipped` : (f.title ?? (rep && !f.ids ? `${rep.repName}: ${f.quarter ? "Q4 " : ""}${f.type === "New Logo" ? "new-logo " : ""}deals` : `${deals.length} deal${deals.length === 1 ? " matches" : "s match"} these filters`))}
        lead={`${usd(total)} across ${deals.length} deal${deals.length === 1 ? "" : "s"}${isBare ? "; the flagged ones come first" : flagged ? `; ${flagged} stale, pushed or slipped` : ""}.`}
      />

      {rep && (
        <section aria-label={`1:1 with ${rep.repName}`} className="mb-4 rounded-xl border border-[#e4e6ea] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <h2 className="text-[16px] font-semibold">For the 1:1 with {rep.repName.split(" ")[0]}: {rep.coach.text.charAt(0).toLowerCase() + rep.coach.text.slice(1)}</h2>
          <p className="mt-1 text-sm">{rep.coach.ask} <span className="text-ink-2">({MANAGERS[rep.segment]}, this week)</span></p>
          <dl className="tabular mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            {[
              ["FY26 attainment", pct(rep.attainment)],
              ["Q4 forecast, % of quota", pct(rep.score?.projectedAttainment ?? null)],
              ["Coverage", ratioX(rep.score?.coverage ?? null)],
              ["Win rate", rep.win?.closed ? pct(rep.win.winRate) : "–"],
              ["Meetings a week", rep.act ? rep.act.meetings.toFixed(1) : "–"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-ink-2">{k}</dt>
                <dd className="text-[16px] font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {top.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-medium">Deals to ask about first</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {top.map((o) => (
                  <li key={o.oppId}>
                    <Link className="font-medium text-link hover:underline" href={`/deals/${o.oppId}`}>{o.accountName}</Link> <span className="tabular">{usd(o.amount)}</span>
                    <span className="text-ink-2">: {closing ? `${STAGE_SHORT[o.stage]}, closes ${shortDate(o.closeDate)}. ` : quarterOf(o.closeDate) !== CURRENT_QUARTER ? "Now closes after Q4. " : ""}{dealFlags(o, p75)[0]?.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <div className="rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-ink-2">Filters:</span>
          {active.length === 0 && <span className="text-ink-2">none (all deals)</span>}
          {active.map((k) => (
            <Link key={k} href={without(k)} className="rounded-full border border-black/15 px-2.5 py-1 hover:border-black/40" aria-label={`Remove filter ${LABELS[k]}`}>
              {LABELS[k]}: {valueLabel(k)} <span aria-hidden>×</span>
            </Link>
          ))}
          {active.length > 0 && (
            <Link href="/deals?all=1" className="hit text-link hover:underline">
              Clear all
            </Link>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
          <span className="font-medium text-ink-2">Show:</span>
          {(
            [
              ...SEGMENTS.map((s) => [s, { segment: s }] as [string, DealFilters]),
              ["Open", { status: "open" }],
              ["Closing Q4", { quarter: "current" }],
              ["Commit", { forecast: "commit" }],
              ["Stale", { flag: "stale" }],
              ["Pushed 2+ times", { flag: "pushed" }],
              ["MEDDPICC gaps", { dq: "issues" }],
            ] as [string, DealFilters][]
          ).map(([label, patch]) => {
            const k = Object.keys(patch)[0] as keyof DealFilters;
            const on = f[k] === patch[k];
            // Quick filters work on the whole list, so they drop a drill's hand-picked deals.
            const next = { ...f, ids: undefined, title: undefined, ...(k === "forecast" ? { status: undefined } : {}), ...(on ? { [k]: undefined } : patch) };
            const href = dealsHref(next);
            return (
              <Link key={label} aria-current={on ? "true" : undefined} href={href === "/deals" ? "/deals?all=1" : href} className={`hit rounded-md px-1.5 py-0.5 ${on ? "bg-ink font-medium text-white" : "text-link hover:underline"}`}>
                {label}
              </Link>
            );
          })}
          <Link className="hit px-1.5 text-link hover:underline" href="/deals?all=1">All deals</Link>
        </div>
        {f.flag === "pushed" && (
          <div id="repeat-pushers" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-medium text-ink-2">By owner:</span>
            {repeatPushers(ds).slice(0, 8).map((p) => (
              <Link key={p.owner} className="hit text-link hover:underline" href={dealsHref({ ids: p.ids, title: `${p.owner}: deals pushed 2+ times` })}>
                {p.owner} ({p.deals})
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        {deals.length === 0 ? (
          <p className="p-6 text-sm text-ink-2">No deals match these filters. <Link href="/deals?all=1" className="text-link hover:underline">Clear filters</Link></p>
        ) : (
          <table className="tabular w-full min-w-[300px] sm:min-w-[640px] text-sm">
            <caption className="sr-only">Deals matching the filters, largest first</caption>
            <thead className="border-b border-black/10">
              <tr>
                <Th>Account</Th>
                <Th right metric="amount">Amount</Th>
                <Th>Owner</Th>
                <Th metric="stage">Stage</Th>
                <Th right metric="closeDate">Close date</Th>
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
                    <td className="h-9 px-2 py-1 sm:px-3">
                      <Link href={`/deals/${o.oppId}`} className="font-medium text-link hover:underline">{o.accountName}</Link>
                      <div className="text-xs text-ink-2 sm:whitespace-nowrap">{o.oppId} · {o.segment} · {o.source}</div>
                      {flags.length > 0 && <div className="mt-1 text-xs text-[#a32020] sm:hidden">{flags.slice(0, 2).map((x) => x.label).join(" · ")}</div>}
                    </td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right">
                      {usd(o.amount, { exact: true })}
                      {amtChanged && <div className="whitespace-nowrap text-xs text-ink-2">was {usd(o.prev!.amount, { exact: true })}</div>}
                    </td>
                    <td className="whitespace-nowrap h-9 px-2 py-1 sm:px-3">{o.ownerName}</td>
                    <td className="h-9 px-2 py-1 sm:px-3">
                      <span className="whitespace-nowrap">{o.isWon ? "Won" : o.isClosed ? "Lost" : STAGE_SHORT[o.stage] ?? o.stage}</span>
                      {o.prev && o.prev.stage !== o.stage && <div className="whitespace-nowrap text-xs text-ink-2">was {STAGE_SHORT[o.prev.stage] ?? o.prev.stage.slice(4)}</div>}
                      {!o.prev && <div className="text-xs text-ink-2">created {shortDate(o.createdDate)}</div>}
                      {!o.isClosed && <div className="whitespace-nowrap text-xs text-ink-2">{o.forecastCategory}</div>}
                    </td>
                    <td className="h-9 px-2 py-1 sm:px-3 text-right">
                      <span className="whitespace-nowrap">{shortDate(o.closeDate)}</span>
                      {dateChanged && <div className="whitespace-nowrap text-xs text-[#a32020]">was {shortDate(o.prev!.closeDate).split(",")[0]}</div>}
                    </td>
                    <td className="h-9 px-2 py-1 sm:px-3">
                      <div className="flex flex-wrap gap-1">
                        {flags.map((x) => (
                          <Pill key={x.code} tone={x.code === "meddpicc" || x.code === "default-amount" || x.code === "fit" || x.label === "Pushed this week" ? "warn" : "bad"} title={x.reason}>{x.label}</Pill>
                        ))}
                      </div>
                      {flags[0] && <div className="mt-0.5 hidden text-xs text-ink-2 sm:block">{flags[0].reason}</div>}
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
