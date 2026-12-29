import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/BackLink";
import { InfoTip, Pill, Section, SimpleTable } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { dealQuality } from "@/lib/dataQuality";
import { pct, shortDate, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { daysBetween, SNAPSHOT, STAGE_PROB } from "@/lib/metrics";
import { consistencyFlags } from "@/lib/dqReview";
import { dealFlags, stageAgeP75 } from "@/lib/risks";
import { MANAGERS } from "@/lib/team";

export async function generateStaticParams() {
  const ds = await getDataset();
  return ds.opportunities.map((o) => ({ id: o.oppId }));
}

export async function generateMetadata({ params }: PageProps<"/deals/[id]">): Promise<Metadata> {
  const { id } = await params;
  const ds = await getDataset();
  const o = ds.opportunities.find((x) => x.oppId === id);
  return { title: o ? `${o.accountName} (${o.oppId})` : "Deal not found" };
}

export default async function DealPage({ params }: PageProps<"/deals/[id]">) {
  const { id } = await params;
  const ds = await getDataset();
  const o = ds.opportunities.find((x) => x.oppId === id);
  if (!o) notFound();
  const p75 = stageAgeP75(ds);
  const flags = dealFlags(o, p75);
  const q = dealQuality(o);
  const acct = ds.accounts.find((a) => a.accountId === o.accountId);
  const others = ds.opportunities.filter((x) => x.accountId === o.accountId && x.oppId !== o.oppId);
  const age = o.stageEnteredDate ? daysBetween(o.stageEnteredDate, SNAPSHOT) : null;
  const status = o.isWon ? "Won" : o.isClosed ? "Lost" : o.isSqo ? "Open SQO" : "SQL (not qualified)";
  const misfit = new Set(consistencyFlags([o]).map((f) => f.field));
  // One next step for the deal review, built from the flags: what to ask the owner, who asks, by when.
  const first = o.ownerName.split(" ")[0];
  const gaps = q.fields.filter((f) => f.status !== "ok").map((f) => f.field);
  const pulledIn = !!o.prev && o.closeDate < o.prev.closeDate;
  const asks = [
    flags.some((f) => f.code === "stale") && `what moves it out of ${o.stage.replace(/^\d - /, "")} this week`,
    flags.some((f) => f.code === "pushed" || f.code === "slipped") && (pulledIn ? `what changed to bring the close date in from ${shortDate(o.prev!.closeDate)} to ${shortDate(o.closeDate)}` : "why the close date keeps moving, and the next dated step with the buyer"),
    gaps.length > 0 && `fill in ${gaps.join(" and ")}`,
    misfit.size > 0 && `confirm the ${[...misfit].join(" and ").toLowerCase()}`,
    flags.some((f) => f.code === "default-amount") && "confirm the amount with the buyer",
  ].filter(Boolean) as string[];
  const nextStep = !o.isClosed && asks.length > 0;
  const stageName = (x: string) => x.slice(4).split("/")[0];
  const row = (label: string, prev: string, now: string) => [label, prev, <span key={label} className={prev !== now && prev !== "–" ? "rounded bg-[#fff4d6] px-1.5 py-0.5 font-semibold" : ""}>{now}</span>];

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-ink-2">
        <BackLink fallback={dealsHref({ owner: o.ownerId, title: `${o.ownerName}: all deals` })} label="Back to list" /> ·{" "}
        <Link href={dealsHref({ owner: o.ownerId, title: `${o.ownerName}: all deals` })} className="hit hover:underline">All of {o.ownerName}&apos;s deals</Link>
      </nav>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">{o.accountName}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {o.oppId} · {o.type} · {o.segment} · {o.source} ({o.sourceDetail}) · {o.useCase} · owner {o.ownerName}
          </p>
          {acct && (
            <p className="mt-0.5 text-sm text-ink-2">
              {acct.industry} · {acct.employees.toLocaleString("en-US")} employees · {acct.crm} · ICP score {acct.icpScore} <InfoTip metric="icpScore" />
              {acct.currentArr > 0 && <> · current ARR {usd(acct.currentArr)}</>}
              {others.length > 0 && (
                <>
                  {" "}· other deals:{" "}
                  {others.map((x, i) => (
                    <span key={x.oppId}>
                      {i > 0 && ", "}
                      <Link href={`/deals/${x.oppId}`} className="text-link hover:underline">{x.oppId}</Link> ({x.isWon ? "won" : x.isClosed ? "lost" : "open"}, {usd(x.amount)})
                    </span>
                  ))}
                </>
              )}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <div className="tabular text-[22px] font-semibold">{usd(o.amount, { exact: true })}</div>
          <Pill tone={o.isWon ? "good" : "neutral"}>{status}</Pill>
        </div>
      </header>

      {flags.length > 0 && (
        <div className="mb-4 rounded-xl border border-[#e4e6ea] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          {nextStep && (
            <>
            <h2 className="text-[16px] font-semibold">Ask {first} before Thursday&apos;s forecast call</h2>
            <p className="mt-0.5 text-xs text-ink-2">Owner: {MANAGERS[o.segment] ?? "Manager"}</p>
            <ul className="mb-4 mt-2 list-disc pl-5 text-sm">
              {asks.map((x) => <li key={x}>{x.charAt(0).toUpperCase() + x.slice(1)}</li>)}
            </ul>
            </>
          )}
          <h2 className="text-sm font-medium">Why this deal is flagged</h2>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {flags.map((f) => (
              <li key={f.code}>
                <span className="font-medium">{f.label}:</span> {f.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Last week vs today" subtitle={`Values on Nov 6 and ${shortDate(SNAPSHOT)}. Highlighted = changed that week.`}>
          <SimpleTable
            rightFrom={1}
            wrap
            head={["Field", "Nov 6", "Nov 13"]}
            rows={
              o.prev
                ? [
                    row("Stage", stageName(o.prev.stage), o.isClosed ? status : stageName(o.stage)),
                    row("Amount", usd(o.prev.amount, { exact: true }), usd(o.amount, { exact: true })),
                    row("Close date", shortDate(o.prev.closeDate), shortDate(o.closeDate)),
                    row("Forecast", o.prev.forecastCategory, o.forecastCategory),
                  ]
                : [["Created this week", "–", shortDate(o.createdDate)]]
            }
          />
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-ink-2">Created</dt>
            <dd>{shortDate(o.createdDate)}</dd>
            <dt className="text-ink-2">Qualified (SQO)</dt>
            <dd>{shortDate(o.sqoDate)}</dd>
            <dt className="text-ink-2">
              Days in stage <InfoTip metric="stageAge" />
            </dt>
            <dd>{age !== null ? `${age} (75% of open deals here: ${p75[o.stage] ?? "–"} or fewer)` : "–"}</dd>
            <dt className="text-ink-2">Close date pushes</dt>
            <dd>{o.closeDatePushes}</dd>
            <dt className="text-ink-2">Stage probability</dt>
            <dd>{o.isClosed ? "–" : pct(STAGE_PROB[o.stage] ?? 0)}</dd>
            <dt className="text-ink-2">Amount source</dt>
            <dd>{o.amountSource}</dd>
            {o.lossReason && (
              <>
                <dt className="text-ink-2">Loss reason</dt>
                <dd>{o.lossReason}{o.competitor ? ` (${o.competitor})` : ""}</dd>
              </>
            )}
          </dl>
        </Section>

        <Section
          title={`MEDDPICC: ${q.ok} of ${q.required.length} required fields usable`}
          subtitle="Required fields depend on stage. Placeholders like “TBD” or “n/a” count as junk."
        >
          {q.required.length === 0 ? (
            <p className="text-sm text-ink-2">No MEDDPICC fields are required at this stage.</p>
          ) : (
            <SimpleTable
              rightFrom={9}
              wrap
              head={["Field", "Status", "Value"]}
              rows={[...q.fields].sort((x, y) => Number(x.status === "ok" && !misfit.has(x.field)) - Number(y.status === "ok" && !misfit.has(y.field))).map((f) => [
                f.field,
                f.status === "ok" && misfit.has(f.field) ? (
                  <Pill key={f.field} tone="warn">Check</Pill>
                ) : (
                  <Pill key={f.field} tone={f.status === "ok" ? "good" : f.status === "junk" ? "bad" : "warn"}>{f.status === "ok" ? "OK" : f.status === "junk" ? "Placeholder" : "Blank"}</Pill>
                ),
                <span key="v" className="text-ink-2">{f.value ?? "–"}</span>,
              ])}
            />
          )}
        </Section>
      </div>

    </>
  );
}
