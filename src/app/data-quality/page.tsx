import type { Metadata } from "next";
import Link from "next/link";
import { CountLine } from "@/components/charts";
import { KpiTile, PageHeader, Pill, Section, SimpleTable, SourceNote, TableView, Th, Disclosure } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { DqReview } from "@/components/DqReview";
import { atRiskDeals, dataQualitySummary, dqTrend, hygiene, isJunk, REQUIRED_BY_STAGE } from "@/lib/dataQuality";
import { MEDDPICC_FIELDS } from "@/lib/dataset";
import { monthLabel, pct, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";

export const metadata: Metadata = { title: "Data quality" };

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
        title="Data quality"
        lead={`${usd(atRisk)} of late-stage pipeline rests on placeholder qualification data from ${worst.length} reps: coach ${worst.map((r) => r.ownerName.split(" ")[0]).join(", ")} before the next forecast call.`}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiTile metric="dqScore" value={pct(dq.dqScore)} sub={<span>{dq.ok.toLocaleString()} of {dq.required.toLocaleString()} required fields usable</span>} />
        <KpiTile metric="placeholderShare" label="Placeholder share" value={pct(dq.junkShare)} sub={<span>of fields that were filled in</span>} />
        <KpiTile metric="stageAtRisk" label="Pipeline at risk" value={usd(atRisk)} sub={<span>open stage 3–4 pipeline of the {worst.length} placeholder-heavy reps</span>} href={dealsHref({ ids: atRiskIds, title: `Open stage 3–4 deals with MEDDPICC gaps (${worst.map((r) => r.ownerName.split(" ")[0]).join(", ")})` })} hrefLabel={`See the ${atRiskIds.length} deals`} />
      </div>

      <div className="mt-4 space-y-4">
        <Section
          title={`${worst.map((r) => r.ownerName.split(" ")[0]).join(", ")} enter placeholders in ${worst.map((r) => pct(r.junkShare)).join(" / ")} of fields`}
          subtitle={`Placeholder share = placeholder values ÷ fields filled in. Everyone else stays at or under ${pct(Math.max(...reps.filter((r) => r.junkShare <= 0.25).map((r) => r.junkShare)))}, so this is habit, not the form.`}
          takeaway="Fix it at the source: make the fields required at stage entry with a picklist where possible, coach these three reps, and reject placeholders at save. Until then, their stage 3–4 deals get a manual inspection in forecast calls."
        >
          <div className="overflow-x-auto">
            <table className="mh-2 mh-3 mh-5 mh-7 tabular w-full min-w-max text-sm">
              <thead className="border-b border-black/10">
                <tr>
                  <Th>Owner</Th>
                  <Th right metric="dqDeals">Deals</Th>
                  <Th right metric="completeness">Completeness</Th>
                  <Th right metric="placeholderShare">Placeholder share</Th>
                  <Th right metric="blankRequired">Blank</Th>
                  <Th right metric="stageAtRisk">Open stage 3–4 at risk</Th>
                  <Th>Drill</Th>
                </tr>
              </thead>
              <tbody>
                {reps.map((r) => (
                  <tr key={r.ownerId} className="border-b border-black/5">
                    <td className="px-3 py-1.5 font-medium">
                      {r.ownerName}
                      {(() => {
                        const role = ds.reps.find((x) => x.repId === r.ownerId)?.role;
                        return role && role !== "AE" ? <span className="ml-1 text-[11px] font-normal text-ink-2">{role === "AM" ? "account manager (expansion)" : role}</span> : null;
                      })()}
                    </td>
                    <td className="px-3 py-1.5 text-right">{r.deals}</td>
                    <td className="px-3 py-1.5 text-right">{pct(r.completeness)}</td>
                    <td className="px-3 py-1.5 text-right">{r.junkShare > 0.25 ? <Pill tone="bad">{pct(r.junkShare)}</Pill> : pct(r.junkShare)}</td>
                    <td className="px-3 py-1.5 text-right">{r.missing}</td>
                    <td className="px-3 py-1.5 text-right">{usd(r.openAtRisk)}</td>
                    <td className="px-3 py-1.5">
                      <Link className="text-series-1 hover:underline" href={dealsHref({ owner: r.ownerId, dq: "issues", title: `${r.ownerName}: deals with MEDDPICC gaps` })}>
                        deals
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Disclosure id="trend-detail" summary="Is it getting better? Score by month">
        <Section
          id="trend"
          title={`Data-quality score ${avg(lastQ) < avg(firstQ) - 0.02 ? "is slipping" : avg(lastQ) > avg(firstQ) + 0.02 ? "is improving" : "is flat"}: ${pct(avg(firstQ))} for deals that became SQOs in ${monthLabel(trend[0]?.month ?? "2025-12")}–${monthLabel(firstQ.at(-1)?.month ?? "2026-02")}, ${pct(avg(lastQ))} for the last three months`}
          subtitle="Score = usable required MEDDPICC fields ÷ required fields, by the month the deal became an SQO. The CRM keeps no field history, so the SQO month stands in for when the data was entered."
        >
          <CountLine label="Data-quality score by SQO month" name="Score (%)" data={trend.map((r) => ({ label: monthLabel(r.month), value: Math.round(r.score * 100) }))} />
          <TableView>
            <SimpleTable head={["SQO month", { label: "Deals", metric: "dqDeals" }, { label: "Score", metric: "usable" }, { label: "Placeholder share", metric: "placeholderShare" }]} rows={trend.map((r) => [monthLabel(r.month), r.deals, pct(r.score), pct(r.junkShare)])} />
          </TableView>
        </Section>
        </Disclosure>
        <Disclosure id="ai-review-detail" summary="Second opinion: fields that pass the rule but contradict the deal">
        <Section
          id="ai-review"
          title="Second opinion: fields that pass the rule but contradict the deal"
          subtitle="The placeholder rule can't tell whether a filled field is believable. This review proposes flags with a reason; a person accepts or rejects each one. Shown apart from the rule flags above on purpose."
        >
          <DqReview />
        </Section>
        </Disclosure>
        <Disclosure summary="Where the gaps are: by stage and by field">
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Completeness by stage" subtitle="Required fields grow with stage. Late stages should be the most complete; here they are the least.">
            <SimpleTable
              head={["Stage", { label: "Deals", metric: "dqDeals" }, "Required fields", { label: "Usable", metric: "usable" }, { label: "Completeness", metric: "completeness" }]}
              rows={dq.byStage.map((s) => [s.stage, s.deals, s.required, s.ok, pct(s.completeness)])}
            />
            <SourceNote>
              Required: {Object.entries(REQUIRED_BY_STAGE).filter(([, f]) => f.length).map(([s, f]) => `${s.slice(4)} – ${f.length} fields`).join("; ")}.
            </SourceNote>
          </Section>
          <Section title="By field" subtitle="Where reps cut corners.">
            <SimpleTable head={["Field", "Required", { label: "Usable", metric: "usable" }, { label: "Placeholder", metric: "placeholderShare" }, { label: "Blank", metric: "blankRequired" }]} rows={dq.byField.map((f) => [f.field, f.required, pct(f.ok / Math.max(1, f.required)), f.junk, f.missing])} />
          </Section>
        </div>

        </Disclosure>
        <Disclosure summary={`Close-date and amount hygiene (${hy.pastDue + hy.junkAmount} issues)`}>
      <Section
        id="hygiene"
        title={`${hy.pastDue} open deals have a close date in the past; ${hy.junkAmount} late-stage deals still carry a default amount`}
        subtitle="Two hygiene rules outside MEDDPICC that distort the forecast directly. Click a count for the deals."
      >
        <SimpleTable
          empty="No open deal has a past-due close date or a placeholder amount. Both rules run on every refresh."
          head={["AE", "Open deals", { label: "Past-due close date", metric: "pastDue" }, "Value", { label: "Junk amount", metric: "junkAmount" }, "Value"]}
          rows={hy.byRep
            .filter((r) => r.pastDue + r.junkAmount > 0)
            .sort((a, b) => b.pastDue + b.junkAmount - (a.pastDue + a.junkAmount))
            .map((r) => [
              r.ownerName,
              r.open,
              r.pastDue ? <Link key="p" className="text-series-1 hover:underline" href={dealsHref({ owner: r.ownerId, hygiene: "pastdue", title: `${r.ownerName}: open deals with a past close date` })}>{r.pastDue}</Link> : "–",
              r.pastDue ? usd(r.pastDueAmount) : "–",
              r.junkAmount ? <Link key="j" className="text-series-1 hover:underline" href={dealsHref({ owner: r.ownerId, hygiene: "amount", title: `${r.ownerName}: late-stage deals on a default amount` })}>{r.junkAmount}</Link> : "–",
              r.junkAmount ? usd(r.junkAmountValue) : "–",
            ])}
        />
        <SourceNote>Rules: past-due = open and close date before Nov 13, 2026. Junk amount = open SQO past stage 1 with a segment-default amount or under $1,000.</SourceNote>
      </Section>
        </Disclosure>
        <Disclosure summary="How placeholders are detected, and how the AI summary is governed">
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="How a placeholder is detected" subtitle="A deterministic rule, not a model, so every flag can be explained and disputed.">
            <p className="text-sm">
              A value is a placeholder if it is two characters or fewer, or matches a placeholder word or punctuation run (n/a, TBD, none, test, asdf, ???, …). Most common values found:
            </p>
            <SimpleTable head={["Value", "Times"]} rows={junkValues.map(([v, n]) => [<code key={v}>{v}</code>, n])} />
            <SourceNote>A model can catch subtler junk (&quot;champion is the champion&quot;); here a rule keeps the score reproducible. The second-opinion review above is that pass: it proposes flags, and a person confirms each one.</SourceNote>
          </Section>
          <Section title="AI governance" subtitle="How the leadership summary on the WBR is kept honest.">
            <ul className="list-disc space-y-2 pl-5 text-sm">
              <li><span className="font-medium">Governed input.</span> The server builds one payload from the same functions that draw the WBR. The browser sends nothing to the model. &quot;View inputs&quot; shows the payload.</li>
              <li><span className="font-medium">Structured output with citations.</span> The model returns a headline, bullets and one decision, and each bullet lists the payload fields it used.</li>
              <li><span className="font-medium">Number check.</span> Every $, % and x figure in the summary is matched against the payload. Anything that doesn&apos;t match is shown in red.</li>
              <li><span className="font-medium">Human in the loop.</span> Accept or reject is recorded in the browser. Nothing the model writes changes a number in the app.</li>
              <li><span className="font-medium">Works without AI.</span> With no API key on the deployment, a rule-based template summary is shown and labeled as such.</li>
            </ul>
          </Section>
        </div>
        </Disclosure>
      </div>
    </>
  );
}
