import type { Metadata } from "next";
import { Suspense } from "react";
import { PlannerApp } from "@/components/PlannerApp";
import { PageHeader } from "@/components/ui";
import { efficiencyAverage, efficiencyByQuarter, newLogoPace, retentionSummary } from "@/lib/analysis";
import { arrOutlook } from "@/lib/arrOutlook";
import { getDataset } from "@/lib/data";
import { planFixes, whatIfSegments } from "@/lib/funnelFixes";
import { plannerContext } from "@/lib/planDefaults";

export const metadata: Metadata = { title: "Capacity & quota plan" };

export default function PlannerPage({ searchParams }: PageProps<"/planner">) {
  return (
    <>
      <PageHeader
        title="FY27 capacity & quota plan"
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
  const done = efficiencyByQuarter(ds).filter((e) => !e.partial);
  const { magicNumber: avgMagic, cacPaybackMonths: avgPayback } = efficiencyAverage(ds);
  const low = done.reduce((a, e) => ((e.magicNumber ?? 9) < (a.magicNumber ?? 9) ? e : a));
  const { losing, inSight, sold } = arrOutlook(ds);
  return (
    <div className="space-y-4">
      <PlannerApp spend={`stop releasing offers if a quarter's magic number falls below 0.75. This year it averaged ${avgMagic.toFixed(2)}, with a low of ${low.magicNumber?.toFixed(2)} in ${low.quarter.slice(0, 2)}, and blended CAC pays back in ${Math.round(avgPayback)} months.`} outlook={{ losing, inSight, sold }} defaults={ctx.defaults} existing={ctx.existing} customers={ctx.customers} actuals={ctx.actuals} pace={ctx.pace} fy26NewLogo={ctx.fy26NewLogo} pipeline={newLogoPace(ds)} segs={whatIfSegments(ds)} fixes={planFixes(ds)} fy26Nrr={retentionSummary(ds).nrr ?? 0} />
    </div>
  );
}
