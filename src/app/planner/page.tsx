import type { Metadata } from "next";
import { Suspense } from "react";
import { PlannerApp } from "@/components/PlannerApp";
import { PageHeader } from "@/components/ui";
import { pipelineCreatedByWeek, retentionSummary, winRates } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { segmentCoverage, SEGMENTS } from "@/lib/metrics";
import { plannerContext } from "@/lib/planDefaults";

export const metadata: Metadata = { title: "Capacity & quota plan" };

export default function PlannerPage({ searchParams }: PageProps<"/planner">) {
  return (
    <>
      <PageHeader
        title="FY2027 capacity & quota plan"
        lead="Who to hire, and by when, to reach the FY27 ARR target."
      />
      <Suspense fallback={<p className="text-sm text-ink-2">Loading planner…</p>}>
        <PlannerBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Reading searchParams makes this render per request, so the full plan is in the first HTML response. */
async function PlannerBody({ searchParams }: { searchParams: PageProps<"/planner">["searchParams"] }) {
  await searchParams;
  const ds = await getDataset();
  const ctx = plannerContext(ds);
  const created = pipelineCreatedByWeek(ds, 4).reduce((a, w) => a + SEGMENTS.reduce((b, s) => b + Number(w[s]), 0), 0) / 4;
  return <PlannerApp defaults={ctx.defaults} existing={ctx.existing} customers={ctx.customers} actuals={ctx.actuals} pace={ctx.pace} fy26NewLogo={ctx.fy26NewLogo} winRate={winRates(ds).team ?? 0.25} createdPerWeek={created} fy26Nrr={retentionSummary(ds).nrr ?? 0} segWin={Object.fromEntries(segmentCoverage(ds).map((s) => [s.segment, 1 / (s.requiredCoverage ?? 3)])) as Record<"SMB" | "MM" | "ENT", number>} />;
}
