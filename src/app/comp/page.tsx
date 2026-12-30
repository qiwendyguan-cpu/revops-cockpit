import type { Metadata } from "next";
import { Suspense } from "react";
import { CompApp, type CompRep } from "@/components/CompApp";
import { PageHeader } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { fy27Team } from "@/lib/planDefaults";
import { quarterOf, repScorecard } from "@/lib/metrics";

export const metadata: Metadata = { title: "Comp plan modeler" };

export default function CompPage({ searchParams }: PageProps<"/comp">) {
  return (
    <>
      <PageHeader
        title="Comp plan modeler"
        lead="What the FY27 AE plan costs the company, what it pays a rep, and the math behind both."
      />
      <Suspense fallback={<p className="text-sm text-ink-2">Loading comp model…</p>}>
        <CompBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Reading searchParams makes this render per request, so the full model is in the first HTML response. */
async function CompBody({ searchParams }: { searchParams: PageProps<"/comp">["searchParams"] }) {
  await searchParams;
  const ds = await getDataset();
  const scores = repScorecard(ds);
  const reps: CompRep[] = ds.reps
    .filter((r) => r.role === "AE")
    .map((r) => {
      const won = ds.opportunities.filter((o) => o.ownerId === r.repId && o.isWon && o.type === "New Logo");
      const q = (n: number) => won.filter((o) => quarterOf(o.closeDate) === `Q${n} FY2026`).reduce((a, o) => a + o.amount, 0);
      const s = scores.find((x) => x.repId === r.repId);
      return { repId: r.repId, repName: r.repName, segment: r.segment, ote: r.ote, hireDate: r.hireDate, bookings: [q(1), q(2), q(3), q(4)], ramp: s?.ramp ?? null };
    });
  return <CompApp reps={reps} team={fy27Team(ds)} />;
}
