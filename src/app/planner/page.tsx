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
        lead="From today's $10M ARR to the FY27 target (default $20M, adjustable below): how much must come from new logos, how much quota to hand out, and how many AEs, SEs and CSMs to hire by when. Move a driver and every number updates; the URL keeps your scenario so you can share it."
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
  return <PlannerApp defaults={ctx.defaults} existing={ctx.existing} customers={ctx.customers} actuals={ctx.actuals} pace={ctx.pace} />;
}
