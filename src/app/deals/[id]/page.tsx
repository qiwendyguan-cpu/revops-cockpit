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
import { dealFlags, stageAgeP75 } from "@/lib/risks";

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
  // Questions a manager asks in the forecast call: one per flag, then one per unusable MEDDPICC field.
  const FIELD_Q: Record<string, string> = {
    Metrics: "What number will the buyer measure success by?",
    "Economic Buyer": "Who signs, and have we met them?",
    "Decision Criteria": "What will they compare us on, in their words?",
    "Decision Process": "What are the steps from here to signature, with dates?",
    "Paper Process": "Who handles legal, security and procurement, and how long do they take?",
    "Identify Pain": "What breaks for them if they do nothing this quarter?",
    Champion: "Who is selling this for us inside the account, and what do they gain?",
    Competition: "Who else are they evaluating, including doing nothing?",
  };
  const questions: { q: string; why: string }[] = [
    ...flags.flatMap((f) => {
      switch (f.code) {
        case "stale": return [{ q: `What has to happen for this to leave ${o.stage.slice(4)}, and by what date?`, why: f.reason }];
        case "pushed": return [{ q: "What is different about the new close date, given the earlier ones slipped?", why: f.reason }];
        case "slipped":
        case "moved": return [{ q: "What happened this week that moved the close date?", why: f.reason }];
        case "default-amount": return [{ q: "What price has the buyer actually seen?", why: f.reason }];
        default: return [];
      }
    }),
    ...q.fields.filter((x) => x.status !== "ok").map((x) => ({ q: FIELD_Q[x.field] ?? `What do we know about ${x.field}?`, why: `${x.field} is ${x.status === "junk" ? `a placeholder ("${x.value}")` : "blank"}` })),
  ];
  const lastChange = o.prev && (o.prev.stage !== o.stage || o.prev.closeDate !== o.closeDate || o.prev.amount !== o.amount || o.prev.forecastCategory !== o.forecastCategory)
    ? "this week (see the table below)"
    : o.stageEnteredDate
      ? `entered ${o.stage.slice(4)} on ${shortDate(o.stageEnteredDate)} (${age} days ago)`
      : `created ${shortDate(o.createdDate)}`;
  const row = (label: string, prev: string, now: string) => [label, prev, <span key={label} className={prev !== now && prev !== "–" ? "font-semibold" : ""}>{now}</span>];

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-ink-2">
        <BackLink fallback={dealsHref({ owner: o.ownerId, title: `${o.ownerName}: all deals` })} label="Back to list" /> ·{" "}
        <Link href={dealsHref({ owner: o.ownerId, title: `${o.ownerName}: all deals` })} className="hover:underline">All of {o.ownerName}&apos;s deals</Link>
      </nav>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{o.accountName}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {o.oppId} · {o.type} · {o.segment} · {o.source} ({o.sourceDetail}) · {o.useCase} · owner {o.ownerName}
          </p>
        </div>
        <div className="text-right">
          <div className="tabular text-2xl font-semibold">{usd(o.amount, { exact: true })}</div>
          <Pill tone={o.isWon ? "good" : o.isClosed ? "neutral" : "warn"}>{status}</Pill>
        </div>
      </header>

      {!o.isClosed && (
        <div className={`mb-4 rounded-lg border p-4 ${flags.length ? "border-[#f18a59]/50 bg-[#fff6f1]" : "border-black/10 bg-white"}`}>
          <h2 className="text-sm font-semibold">{questions.length ? `${questions.length} question${questions.length === 1 ? "" : "s"} for ${o.ownerName.split(" ")[0]} before the forecast call` : "Nothing flagged on this deal"}</h2>
          <p className="mt-0.5 text-xs text-ink-2">
            Last recorded change: {lastChange}. The CRM extract has no activity log, so stage moves and field edits are the activity signal.
          </p>
          {questions.length > 0 && (
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {questions.map((x) => (
                <li key={x.q}>
                  {x.q} <span className="text-xs text-ink-2">({x.why})</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Last week vs today" subtitle={`Values on Nov 6 and ${shortDate(SNAPSHOT)}. Bold = changed during that week.`}>
          <SimpleTable
            rightFrom={1}
            wrap
            head={["Field", "Nov 6", "Nov 13"]}
            rows={
              o.prev
                ? [
                    row("Stage", o.prev.stage, o.stage),
                    row("Amount", usd(o.prev.amount, { exact: true }), usd(o.amount, { exact: true })),
                    row("Close date", shortDate(o.prev.closeDate), shortDate(o.closeDate)),
                    row("Forecast category", o.prev.forecastCategory, o.forecastCategory),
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
            <dd>{age !== null ? `${age} (75% of deals move within ${p75[o.stage] ?? "–"})` : "–"}</dd>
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
              head={["Field", "Status", "Value"]}
              rows={q.fields.map((f) => [
                f.field,
                <Pill key={f.field} tone={f.status === "ok" ? "good" : f.status === "junk" ? "bad" : "warn"}>{f.status === "ok" ? "OK" : f.status === "junk" ? "Placeholder" : "Blank"}</Pill>,
                <span key="v" className="text-ink-2">{f.value ?? "–"}</span>,
              ])}
            />
          )}
        </Section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Section title="Account">
          {acct && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-ink-2">Industry</dt>
              <dd>{acct.industry}</dd>
              <dt className="text-ink-2">Employees</dt>
              <dd>{acct.employees.toLocaleString("en-US")}</dd>
              <dt className="text-ink-2">CRM</dt>
              <dd>{acct.crm}</dd>
              <dt className="text-ink-2">
                ICP score <InfoTip metric="icpScore" />
              </dt>
              <dd>{acct.icpScore}</dd>
              <dt className="text-ink-2">Current ARR</dt>
              <dd>{usd(acct.currentArr)}</dd>
            </dl>
          )}
        </Section>
        <Section title={`Other deals at ${o.accountName}`}>
          {others.length === 0 ? (
            <p className="text-sm text-ink-2">None.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {others.map((x) => (
                <li key={x.oppId}>
                  <Link href={`/deals/${x.oppId}`} className="text-series-1 hover:underline">{x.oppId}</Link> · {x.type} · {usd(x.amount)} · {x.isWon ? "Won" : x.isClosed ? "Lost" : x.stage} · {shortDate(x.closeDate)}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
