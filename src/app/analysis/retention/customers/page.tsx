import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Section, SimpleTable, SourceNote } from "@/components/ui";
import { retentionSummary } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { shortDate, usd } from "@/lib/format";
import { governanceGap } from "@/lib/growth";
import { SEGMENTS } from "@/lib/metrics";

export const metadata: Metadata = { title: "Customer list" };

export default function CustomersPage({ searchParams }: PageProps<"/analysis/retention/customers">) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-2">Loading customers…</p>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}

/** The customers behind an action on Revenue & retention: those we lost, or those to offer Governance. */
async function Body({ searchParams }: { searchParams: PageProps<"/analysis/retention/customers">["searchParams"] }) {
  const { list } = await searchParams;
  const ds = await getDataset();
  const am = (accountId: string) => {
    const owner = ds.accounts.find((a) => a.accountId === accountId)?.ownerId;
    return ds.reps.find((r) => r.repId === owner)?.repName ?? "–";
  };
  const back = <Link className="hit font-medium text-link hover:underline" href={`/analysis/retention#${list === "governance" ? "expansion" : "bridge"}`}>← Revenue &amp; retention</Link>;

  if (list === "governance") {
    const { accounts, value } = governanceGap(ds);
    return (
      <>
        <nav aria-label="Back" className="mb-2 text-xs">{back}</nav>
        <PageHeader title={`${accounts.length} regulated customers to offer Governance`} lead={`${usd(value)} of ARR at list price. MM and ENT customers in fintech, healthtech and government whose likely next product is Governance.`} />
        <Section title="Start with the largest" subtitle="Largest Governance value first, then current ARR.">
          <SimpleTable
            leftCols={[4]}
            phoneHide={[2, 3, 4]}
            head={["Account", "Governance ARR", "ARR today", "Industry", "AM"]}
            wrap
            rows={accounts.map(({ a, value: v }) => [
              <span key="a">{a.accountName} <span className="text-xs text-ink-2">{a.segment}</span><span className="block text-xs text-ink-2 sm:hidden">{a.industry} · {usd(a.currentArr)} today · {am(a.accountId)}</span></span>,
              usd(v),
              usd(a.currentArr),
              a.industry,
              am(a.accountId),
            ])}
          />
        </Section>
      </>
    );
  }

  const weak = SEGMENTS.filter((s) => (retentionSummary(ds, s).grr ?? 1) < 0.9);
  const lost = ds.retention.filter((r) => r.status === "Churned" && weak.includes(r.segment)).sort((a, b) => b.churnedArr - a.churnedArr);
  return (
    <>
      <nav aria-label="Back" className="mb-2 text-xs">{back}</nav>
      <PageHeader title={`${lost.length} ${weak.join(" and ")} customers lost in 12 months, ${usd(lost.reduce((a, r) => a + r.churnedArr, 0))} of ARR`} lead="Look for what they had in common, and agree one fix per segment." />
      <Section title="Start with the largest" subtitle="Largest ARR lost first.">
        <SimpleTable
          wrap
          phoneHide={[2, 3]}
          head={["Account", "ARR lost", "Left", "Customer since"]}
          rows={lost.map((r) => [
            <span key="a">{r.accountName.replace(" (former)", "")} <span className="text-xs text-ink-2">{r.segment}</span><span className="block text-xs text-ink-2 sm:hidden">{r.churnDate ? `left ${shortDate(r.churnDate)}` : ""}</span></span>,
            usd(r.churnedArr),
            r.churnDate ? shortDate(r.churnDate) : "–",
            r.customerSince ? shortDate(r.customerSince) : "–",
          ])}
        />
        <SourceNote>The data holds no churn reason, so ask the AMs for one. ARR lost here is churn only; the retention table also counts downgrades.</SourceNote>
      </Section>
    </>
  );
}
