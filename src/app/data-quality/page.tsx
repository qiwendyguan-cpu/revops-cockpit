import type { Metadata } from "next";
import Link from "next/link";
import { CountLine } from "@/components/charts";
import { KpiTile, PageHeader, Pill, Section, SimpleTable, SourceNote, Th } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { DqReview } from "@/components/DqReview";
import { atRiskDeals, dataQualitySummary, dqTrend, hygiene, isJunk } from "@/lib/dataQuality";
import { MEDDPICC_FIELDS } from "@/lib/dataset";
import { monthLabel, pct, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";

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
  const atRisk = worst.reduce((a, r) => a + r.openAtRisk, 0);
  const atRiskIds = atRiskDeals(ds, worst.map((r) => r.ownerId)).map((o) => o.oppId);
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
        lead="Who enters placeholder MEDDPICC data, where the gaps are, and how much late-stage pipeline rests on it."
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile metric="dqScore" value={pct(dq.dqScore)} sub={<span>{dq.ok.toLocaleString()} of {dq.required.toLocaleString()} required fields usable</span>} />
        <KpiTile metric="placeholderShare" label="Placeholder share" value={pct(dq.junkShare)} sub={<span>of fields that were filled in</span>} />
        <KpiTile metric="stageAtRisk" label="Pipeline at risk" value={usd(atRisk)} sub={<span>open stage 3–4 pipeline of the {worst.length} placeholder-heavy reps</span>} href={dealsHref({ ids: atRiskIds, title: `Open stage 3–4 deals with MEDDPICC gaps (${worst.map((r) => r.ownerName.split(" ")[0]).join(", ")})` })} hrefLabel={`See the ${atRiskIds.length} deals`} />
        <KpiTile metric="completeness" label="Deals with gaps" value={String(dq.dealsWithIssues.length)} sub={<span>missing or placeholder required fields</span>} href={dealsHref({ dq: "issues", title: "All deals with MEDDPICC gaps" })} />
      </div>

      {/* 1. Who: placeholder-heavy reps */}
      <Section
        title={`${worst.map((r) => r.ownerName.split(" ")[0]).join(", ")} enter placeholders in ${worst.map((r) => pct(r.junkShare)).join(" / ")} of fields`}
        subtitle={`Placeholder share = placeholder values ÷ fields filled in. Everyone else stays at or under ${pct(Math.max(...reps.filter((r) => r.junkShare <= 0.25).map((r) => r.junkShare)))}, so this is habit, not the form.`}
        takeaway="Fix it at the source: make the fields required at stage entry with a picklist where possible, coach these three reps, and reject placeholders at save. Until then, their stage 3–4 deals get a manual inspection in forecast calls."
      >
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-max text-sm">
            <thead className="border-b border-black/10">
              <tr>
                <Th>Owner</Th>
                <Th right metric="dqDeals">Deals</Th>
                <Th right metric="completeness">Completeness</Th>
                <Th right metric="placeholderShare">Placeholder share</Th>
                <Th right metric="blankRequired">Blank</Th>
                <Th right metric="stageAtRisk">Open stage 3–4 at risk</Th>
              </tr>
            </thead>
            <tbody>
              {reps.map((r) => (
                <tr key={r.ownerId} className="border-b border-black/5">
                  <td className="px-3 py-1.5 font-medium">
                    <Link className="text-series-1 hover:underline" href={dealsHref({ owner: r.ownerId, dq: "issues", title: `${r.ownerName}: deals with MEDDPICC gaps` })}>
                      {r.ownerName}
                    </Link>
                    {(() => {
                      const role = ds.reps.find((x) => x.repId === r.ownerId)?.role;
                      return role && role !== "AE" ? <span className="ml-1 text-[11px] font-normal text-ink-2">{role === "AM" ? "account manager" : role}</span> : null;
                    })()}
                  </td>
                  <td className="px-3 py-1.5 text-right">{r.deals}</td>
                  <td className="px-3 py-1.5 text-right">{pct(r.completeness)}</td>
                  <td className="px-3 py-1.5 text-right">{r.junkShare > 0.25 ? <Pill tone="bad">{pct(r.junkShare)}</Pill> : pct(r.junkShare)}</td>
                  <td className="px-3 py-1.5 text-right">{r.missing}</td>
                  <td className="px-3 py-1.5 text-right">{usd(r.openAtRisk)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* 2. Where and when */}
      <Section
        id="trend"
        title={`Late stages are the least complete, and the score ${avg(lastQ) < avg(firstQ) - 0.02 ? "is slipping" : avg(lastQ) > avg(firstQ) + 0.02 ? "is improving" : "is flat"}: ${pct(avg(firstQ))} → ${pct(avg(lastQ))} over the year`}
        subtitle="Score = usable required MEDDPICC fields ÷ required fields. The CRM keeps no field history, so a deal's SQO month stands in for when its data was entered."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium">By stage</h3>
            <SimpleTable
              head={["Stage", { label: "Deals", metric: "dqDeals" }, { label: "Completeness", metric: "completeness" }]}
              rows={dq.byStage.map((s) => [s.stage, s.deals, pct(s.completeness)])}
            />
          </div>
          <div>
            <h3 className="text-sm font-medium">By field</h3>
            <SimpleTable head={["Field", { label: "Usable", metric: "usable" }, { label: "Placeholder", metric: "placeholderShare" }, { label: "Blank", metric: "blankRequired" }]} rows={dq.byField.map((f) => [f.field, pct(f.ok / Math.max(1, f.required)), f.junk, f.missing])} />
          </div>
        </div>
        <h3 className="mt-6 text-sm font-medium">Score by the month deals became SQOs</h3>
        <CountLine label="Data-quality score by SQO month" name="Score (%)" data={trend.map((r) => ({ label: monthLabel(r.month), value: Math.round(r.score * 100) }))} />
        <SourceNote>
          {hy.pastDue + hy.junkAmount === 0
            ? "Hygiene rules: no open deal has a past-due close date or a placeholder amount."
            : `Hygiene rules: ${hy.pastDue} open deals have a past-due close date and ${hy.junkAmount} late-stage deals carry a default amount.`}{" "}
          {hy.pastDue > 0 && (
            <Link className="text-series-1 hover:underline" href={dealsHref({ hygiene: "pastdue", title: "Open deals with a past close date" })}>Past-due deals →</Link>
          )}{" "}
          {hy.junkAmount > 0 && (
            <Link className="text-series-1 hover:underline" href={dealsHref({ hygiene: "amount", title: "Late-stage deals on a default amount" })}>Default-amount deals →</Link>
          )}
        </SourceNote>
      </Section>

      {/* 3. AI second opinion */}
      <Section
        id="ai-review"
        title="Second opinion: fields that pass the rule but contradict the deal"
        subtitle="The placeholder rule can't tell whether a filled field is believable. This review proposes flags with a reason; a person accepts or rejects each one."
      >
        <DqReview />
      </Section>

      {/* 4. How the rules and the AI summary work */}
      <Section title="How the rules and the AI summary are kept honest">
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>
            <span className="font-medium">Placeholder rule.</span> A value counts as a placeholder if it is two characters or fewer or a placeholder word such as{" "}
            {junkValues.slice(0, 5).map(([v], i) => (
              <span key={v}>
                {i > 0 && ", "}
                <code>{v}</code>
              </span>
            ))}
            . A rule, not a model, so every flag can be explained and disputed.
          </li>
          <li><span className="font-medium">Leadership summary.</span> The server builds one payload from the same numbers as the WBR; every $, % and x figure in the summary is checked against it, and a person accepts or rejects it. Without an API key a labelled template summary is shown.</li>
        </ul>
      </Section>
    </>
  );
}
