import { Fragment } from "react";
import { stageShort } from "@/lib/metrics";
import { ScrollArea } from "@/components/ScrollArea";
import type { Metadata } from "next";
import Link from "next/link";
import { CellBar, PageHeader, Section, SourceNote, Th } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { DqReview } from "@/components/DqReview";
import { atRiskDeals, dataQualitySummary, dqTrend, hygiene, isJunk } from "@/lib/dataQuality";
import { MEDDPICC_FIELDS } from "@/lib/dataset";
import { pct, usd } from "@/lib/format";
import { dealsHref, oneOnOne } from "@/lib/links";

export const metadata: Metadata = { title: "Data quality & AI" };

export default async function DataQualityPage() {
  const ds = await getDataset();
  const hy = hygiene(ds);
  const trend = dqTrend(ds);
  const firstQ = trend.slice(0, 3);
  const lastQ = trend.slice(-3);
  const avg = (xs: typeof trend) => xs.reduce((a, r) => a + r.score * r.deals, 0) / Math.max(1, xs.reduce((a, r) => a + r.deals, 0));
  const dq = dataQualitySummary(ds);
  const reps = [...dq.byRep].sort((a, b) => b.junkShare - a.junkShare);
  const worst = reps.filter((r) => r.junkShare > 0.25);
  const good = reps.filter((r) => r.junkShare <= 0.25);
  const goodJunk = good.reduce((a, r) => a + r.junk, 0) / Math.max(1, good.reduce((a, r) => a + r.ok + r.junk, 0));
  const atRisk = worst.reduce((a, r) => a + r.openAtRisk, 0);
  const atRiskIds = atRiskDeals(ds, worst.map((r) => r.ownerId)).map((o) => o.oppId);
  const total = (k: "ok" | "junk" | "required") => reps.reduce((a, r) => a + r[k], 0);
  const allJunk = total("junk") / Math.max(1, total("ok") + total("junk"));
  const allDone = total("ok") / Math.max(1, total("required"));
  const issues = new Set(dq.dealsWithIssues);
  const gaps = (owner: string) => ds.opportunities.filter((o) => o.ownerId === owner && issues.has(o.oppId)).length;
  const thinnest = [...dq.byStage].sort((a, b) => (a.completeness ?? 1) - (b.completeness ?? 1))[0];
  // Most common placeholder values, so the rule can be audited.
  const counts = new Map<string, number>();
  for (const o of ds.opportunities) for (const f of MEDDPICC_FIELDS) {
    const v = o.meddpicc[f];
    if (v && isJunk(v)) counts.set(v.trim(), (counts.get(v.trim()) ?? 0) + 1);
  }
  const junkValues = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);


  return (
    <>
      <PageHeader
        title="Data quality & AI governance"
        lead="Which deal fields can't be trusted, whose they are, and what rests on them."
      />

      <div className="space-y-4">
      {/* 1. Who: placeholder-heavy reps */}
      <Section
        title={`${worst.map((r) => r.ownerName.split(" ")[0]).join(", ").replace(/, ([^,]*)$/, " and $1")} fill ${pct(Math.min(...worst.map((r) => r.junkShare)))}–${pct(Math.max(...worst.map((r) => r.junkShare)))} of fields with placeholders; ${usd(atRisk)} of late-stage pipeline rests on them`}
        subtitle={`Placeholders: the share of filled-in fields that say TBD, N/A or similar. Everyone else is at or under ${pct(Math.max(...reps.filter((r) => r.junkShare <= 0.25).map((r) => r.junkShare)))}.`}
        takeaway={`Do: inspect the ${atRiskIds.length} late-stage deals (${usd(atRisk)}) by hand in the next forecast call, and block placeholders at save. Owner: RevOps for the block, each rep's manager for the coaching.`}
      >
        <ScrollArea label="Data quality by owner">
          <table className="phone-2 tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Owner</Th>
                <Th right metric="placeholderShare" className="max-sm:[&_button]:hidden">Placeholders (line = 25% limit)</Th>
                <Th right metric="stageAtRisk">Late-stage $ with gaps</Th>
                <Th right metric="dqDeals">Deals with gaps</Th>
                <Th right metric="completeness">Completeness</Th>
              </tr>
            </thead>
            <tbody>
              {worst.map((r, i) => (
                <Fragment key={r.ownerId}>
                <tr className="border-b border-black/5">
                  <td className="h-9 px-2 py-1 sm:px-3 font-medium">
                    <Link className="text-link hover:underline" href={ds.reps.find((x) => x.repId === r.ownerId)?.role === "AE" ? oneOnOne(r.ownerId, r.ownerName) : dealsHref({ owner: r.ownerId, title: `${r.ownerName}: all deals` })}>
                      {r.ownerName}
                    </Link>
                    {(() => {
                      const role = ds.reps.find((x) => x.repId === r.ownerId)?.role;
                      return role && role !== "AE" ? <span className="ml-1 hidden text-xs font-normal text-ink-2 sm:inline">{role}</span> : null;
                    })()}
                    {r.openAtRisk > 0 && <span className="block text-xs font-normal text-ink-2 sm:hidden">{usd(r.openAtRisk)} late-stage</span>}
                  </td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right"><CellBar value={r.junkShare} max={1} target={0.25} lowerIsBetter tone={r.junkShare > 0.25 ? "bad" : "neutral"} text={pct(r.junkShare)} /></td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right">{r.openAtRisk > 0 ? <Link className="num-link" href={dealsHref({ ids: atRiskDeals(ds, [r.ownerId]).map((o) => o.oppId), title: `${r.ownerName}: late-stage deals with placeholders` })}>{usd(r.openAtRisk)}</Link> : usd(0)}</td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right"><Link className="num-link" href={dealsHref({ owner: r.ownerId, dq: "issues", title: `${r.ownerName}: deals with MEDDPICC gaps` })}>{gaps(r.ownerId)}</Link></td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right">{pct(r.completeness)}</td>
                </tr>
                {i === worst.length - 1 && worst.length > 1 && (
                  <tr className="border-b border-black/10 font-semibold">
                    <td className="h-9 px-2 py-1 sm:px-3">These {worst.length}<span className="block text-xs font-normal text-ink-2 sm:hidden">{usd(atRisk)} late-stage</span></td>
                    <td className="h-9 px-2 py-1" />
                    <td className="h-9 px-2 py-1 text-right sm:px-3">{usd(atRisk)}</td>
                    <td className="h-9 px-2 py-1 text-right sm:px-3">{worst.reduce((a, x) => a + gaps(x.ownerId), 0)}</td>
                    <td className="h-9 px-2 py-1" />
                  </tr>
                )}
                </Fragment>
              ))}
              {good.length > 0 && (
                <tr className="border-b border-black/5">
                  <td className="h-9 px-2 py-1 sm:px-3"><Link className="text-link hover:underline" href={dealsHref({ ids: good.flatMap((r) => ds.opportunities.filter((o) => o.ownerId === r.ownerId && issues.has(o.oppId)).map((o) => o.oppId)), title: `Deals with MEDDPICC gaps, other ${good.length} owners` })}>Other {good.length} owners</Link><span className="block text-xs text-ink-2 sm:hidden">{usd(good.reduce((a, r) => a + r.openAtRisk, 0))} late-stage</span></td>
                  <td className="h-9 px-2 py-1 text-right sm:px-3"><CellBar value={goodJunk} max={1} target={0.25} text={pct(goodJunk)} /></td>
                  <td className="h-9 px-2 py-1 text-right sm:px-3">{usd(good.reduce((a, r) => a + r.openAtRisk, 0))}</td>
                  <td className="h-9 px-2 py-1 text-right sm:px-3">{good.reduce((a, r) => a + gaps(r.ownerId), 0)}</td>
                  <td className="h-9 px-2 py-1 text-right sm:px-3">{pct(good.reduce((a, r) => a + r.ok, 0) / Math.max(1, good.reduce((a, r) => a + r.required, 0)))}</td>
                </tr>
              )}
              <tr className="font-medium">
                <td className="h-9 px-2 py-1 sm:px-3">All owners</td>
                <td className="h-9 px-2 py-1 text-right sm:px-3">{pct(allJunk)}</td>
                <td className="h-9 px-2 py-1 text-right sm:px-3">{usd(reps.reduce((a, r) => a + r.openAtRisk, 0))}</td>
                <td className="h-9 px-2 py-1 text-right sm:px-3">{reps.reduce((a, r) => a + gaps(r.ownerId), 0)}</td>
                <td className="h-9 px-2 py-1 text-right sm:px-3">{pct(allDone)}</td>
              </tr>
            </tbody>
          </table>
        </ScrollArea>
        <ul id="trend" className="mt-4 list-disc scroll-mt-20 space-y-1 pl-4 text-sm">
          <li>{stageShort(thinnest.stage)} is the least complete stage, at {pct(thinnest.completeness)}: require usable fields before a deal enters it.</li>
          <li>The score {avg(lastQ) < avg(firstQ) - 0.02 ? "is slipping" : avg(lastQ) > avg(firstQ) + 0.02 ? "is improving" : "is flat"} over the year ({pct(avg(firstQ))} → {pct(avg(lastQ))}).</li>
          <li>No single field is the problem: every one is {pct(Math.min(...dq.byField.map((f) => f.ok / Math.max(1, f.required))))}–{pct(Math.max(...dq.byField.map((f) => f.ok / Math.max(1, f.required))))} usable.</li>
        </ul>
        <SourceNote>
          {`Placeholder rule: two characters or fewer, or a word such as ${junkValues.slice(0, 3).map(([v]) => v).join(", ")}. `}
          {hy.pastDue + hy.junkAmount === 0
            ? "Hygiene rules: no open deal has a past-due close date or a placeholder amount."
            : `Hygiene rules: ${hy.pastDue} open deals have a past-due close date and ${hy.junkAmount} late-stage deals carry a default amount.`}{" "}
          {hy.pastDue > 0 && (
            <Link className="text-link hover:underline" href={dealsHref({ hygiene: "pastdue", title: "Open deals with a past close date" })}>Past-due deals →</Link>
          )}{" "}
          {hy.junkAmount > 0 && (
            <Link className="text-link hover:underline" href={dealsHref({ hygiene: "amount", title: "Late-stage deals on a default amount" })}>Default-amount deals →</Link>
          )}
        </SourceNote>
      </Section>

      {/* 3. AI second opinion */}
      <Section
        id="ai-review"
        title="Deal fields that don't add up"
        subtitle="A second opinion on fields that pass the placeholder rule but contradict the deal. A person accepts or rejects each flag."
        takeaway="Do: run this before each forecast call and ask the owner about every flag you accept. Owner: RevOps, every Wednesday."
      >
        <DqReview />
      </Section>

      </div>
    </>
  );
}
