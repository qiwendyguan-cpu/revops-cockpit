import type { Metadata } from "next";
import { Suspense } from "react";
import { PlannerApp } from "@/components/PlannerApp";
import { PageHeader } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { plannerContext } from "@/lib/planDefaults";

export const metadata: Metadata = { title: "Capacity & quota plan" };

export default async function PlannerPage() {
  const ds = await getDataset();
  const ctx = plannerContext(ds);
  return (
    <>
      <PageHeader
        title="FY2027 capacity & quota plan"
        lead="From $10M to $20M ARR: how much must come from new logos, how much quota to hand out, and how many AEs, SEs and CSMs to hire by when. Move a driver and every number updates; the URL keeps your scenario so you can share it."
      />
      <Suspense fallback={<p className="text-sm text-ink-2">Loading planner…</p>}>
        <PlannerApp defaults={ctx.defaults} existing={ctx.existing} customers={ctx.customers} actuals={ctx.actuals} pace={ctx.pace} />
      </Suspense>
    </>
  );
}
