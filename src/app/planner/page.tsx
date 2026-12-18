import type { Metadata } from "next";
import { Suspense } from "react";
import { PlannerApp } from "@/components/PlannerApp";
import { PageHeader } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { plannerContext } from "@/lib/planDefaults";

export const metadata: Metadata = { title: "Capacity & quota plan" };

export default function PlannerPage({ searchParams }: PageProps<"/planner">) {
  return (
    <>
      <PageHeader
        title="FY2027 capacity & quota plan"
        lead="How many AEs, SEs and CSMs to hire, and by when, to reach the FY27 ARR target. Move a driver and every number updates."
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
  const ctx = plannerContext(await getDataset());
  return <PlannerApp defaults={ctx.defaults} existing={ctx.existing} customers={ctx.customers} actuals={ctx.actuals} pace={ctx.pace} fy26NewLogo={ctx.fy26NewLogo} />;
}
