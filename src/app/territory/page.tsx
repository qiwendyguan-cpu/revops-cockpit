import type { Metadata } from "next";
import { Suspense } from "react";
import { TerritoryApp } from "@/components/TerritoryApp";
import { PageHeader } from "@/components/ui";
import { getDataset } from "@/lib/data";
import type { ScoredInput } from "@/lib/territory";

export const metadata: Metadata = { title: "Accounts & territory" };

export default async function TerritoryPage() {
  const ds = await getDataset();
  const accounts: ScoredInput[] = ds.accounts
    .filter((a) => a.type === "Prospect" || a.type === "Customer")
    .map((a) => {
      const sqos = ds.opportunities.filter((o) => o.accountId === a.accountId && o.type === "New Logo" && o.isSqo && o.isClosed);
      return {
        accountId: a.accountId,
        accountName: a.accountName,
        segment: a.segment,
        industry: a.industry,
        employees: a.employees,
        crm: a.crm,
        recentFunding: a.recentFunding,
        recentLayoffs: a.recentLayoffs,
        ownerId: a.ownerId,
        type: a.type,
        closedSqos: sqos.length,
        wonSqos: sqos.filter((o) => o.isWon).length,
      };
    });
  const aes = ds.reps.filter((r) => r.role === "AE").map((r) => ({ repId: r.repId, repName: r.repName, segment: r.segment as "SMB" | "MM" | "ENT" }));
  return (
    <>
      <PageHeader
        title="Accounts & territory"
        lead="An explainable ICP score (every point traced to a field), how evenly the prospect books are split across AEs, and which account moves would even them out. Change the weights to test a different ICP."
      />
      <Suspense fallback={<p className="text-sm text-ink-2">Loading territories…</p>}>
        <TerritoryApp accounts={accounts} aes={aes} />
      </Suspense>
    </>
  );
}
