import type { Metadata } from "next";
import { Suspense } from "react";
import { GoLiveBoard, type GoLiveRow, type Strip } from "@/components/GoLiveBoard";
import { PageHeader } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, shortDate } from "@/lib/format";
import { oneOnOne } from "@/lib/links";
import { SNAPSHOT } from "@/lib/metrics";
import { goLiveSpread, handoffByAe, handoffImpact, nextHandoffs, openOnboardings } from "@/lib/growth";

export const metadata: Metadata = { title: "Onboarding & activation" };

export default async function OnboardingPage() {
  const ds = await getDataset();
  const [withNotes, without] = handoffImpact(ds);
  const byAe = handoffByAe(ds);
  const open = openOnboardings(ds);



  const total = ds.onboarding.length;
  const repName = (id: string) => ds.reps.find((r) => r.repId === id)?.repName ?? id;

  const next = nextHandoffs(ds, "2026-12-31");

  const add = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
  const over = (o: (typeof open)[number]) => o.daysSinceClose - o.targetDays;
  const why = (o: (typeof open)[number]) => (o.blocker && !/handoff/i.test(o.blocker) ? o.blocker : "");
  /** Notes are due two days before signature, moved back to Friday from a weekend, so the check never delays a signing. */
  const notesDue = (d: string) => { const t = new Date(Date.parse(d) - 2 * 86_400_000); const w = t.getUTCDay(); return new Date(+t - (w === 6 ? 1 : w === 0 ? 2 : 0) * 86_400_000).toISOString().slice(0, 10); };
  const TARGET: Record<string, number> = { SMB: 14, MM: 30, ENT: 60 };
  // Without notes a customer goes live this much later than its target, at the median.
  const slip = Math.max(1, without.medianDaysVsTarget ?? 1);
  const rows: GoLiveRow[] = [
    ...open.map((o): GoLiveRow => {
      const kind = over(o) > 0 ? "late" : !o.handoffComplete || o.status === "Stalled" ? "notes" : "fine";
      return { id: o.oppId, name: o.accountName, segment: o.segment, arr: o.arr, am: repName(o.amId), ae: repName(o.aeId), start: o.closeDate, due: add(o.closeDate, o.targetDays), kind, signed: true, stalled: o.status === "Stalled", likely: add(o.closeDate, Math.round(o.targetDays * slip)), notesBy: kind === "notes" ? SNAPSHOT : null, why: kind === "notes" ? "Already signed" : [o.handoffComplete ? "" : `No notes from ${repName(o.aeId).split(" ")[0]}`, why(o)].filter(Boolean).join("; ") || "Notes complete" };
    }),
    ...next.map((o): GoLiveRow => { const target = TARGET[o.segment] ?? 30; return { id: o.oppId, name: o.name, segment: o.segment, arr: o.amount, am: repName(o.amId), ae: repName(o.aeId), start: o.closeDate, due: add(o.closeDate, target), kind: "notes", signed: false, stalled: false, likely: add(o.closeDate, Math.round(target * slip)), notesBy: [notesDue(o.closeDate), SNAPSHOT].sort().at(-1)!, why: `Signs ${shortDate(o.closeDate).split(",")[0]}` }; }),
  ].sort((a, b) => (a.kind === "late" && b.kind === "late" ? Number(b.stalled) - Number(a.stalled) : 0) || (a.notesBy ?? "").localeCompare(b.notesBy ?? "") || b.arr - a.arr);

  // One strip per AE, every win a dot. Dots that would overlap stack, so all stay visible.
  const spread = goLiveSpread(ds);
  const aes = byAe.map((a): Strip => {
    const tops: number[] = [];
    const marks = spread.filter((o) => o.aeId === a.repId).sort((p, q) => p.ratio - q.ratio).map((o) => {
      let lane = tops.findIndex((v) => o.ratio - v >= 0.07);
      if (lane < 0) lane = tops.push(0) - 1;
      tops[lane] = o.ratio;
      return { id: o.id, name: o.name, ratio: o.ratio, live: o.live, notes: o.complete, lane };
    });
    return { id: a.repId, name: a.repName, href: oneOnOne(a.repId, a.repName), wins: a.deals, skipped: a.missing.length, marks, lanes: Math.max(1, tops.length) };
  }).sort((p, q) => q.skipped / q.wins - p.skipped / p.wins || q.wins - p.wins);
  const skippers = [...aes].sort((p, q) => q.skipped - p.skipped).filter((a) => a.skipped > 1).slice(0, 3).map((a) => a.name.split(" ")[0]);

  return (
    <>
      <PageHeader
        title="Onboarding & activation"
        lead={`What happens after Closed Won: the AE's handoff, kickoff, and the customer's first live pipeline. ${total} new-logo deals won since Nov 2025.`}
      />
      <div className="space-y-4">
        <Suspense fallback={<p className="text-sm text-ink-2">Loading go-live dates…</p>}>
          <GoLiveBoard
            rows={rows} today={SNAPSHOT} strips={aes}
            title={`Handoff notes decide it: ${pct(withNotes.onTime)} of customers went live on time with them, ${without.onTime ? pct(without.onTime) : "none"} without. ${skippers.join(", ").replace(/, ([^,]*)$/, " and $1")} skip${skippers.length === 1 ? "s" : ""} the most`}
            subtitle={`Targets are ${Object.entries(TARGET).map(([k, v]) => `${k} ${v}`).join(", ")} days from signature. Handoff complete = the AE who sold the deal filled the handoff note at Closed Won. The median customer without notes goes live at ${slip.toFixed(2)}x its target, which sets the likely delay. ${withNotes.stalled === 0 ? `All ${without.stalled} stalled onboardings` : `${without.stalled} of ${without.stalled + withNotes.stalled} stalled onboardings`} had an incomplete handoff. Deals about to sign = every new logo in Proposal due by December 31; not every one will close, and the data does not show whether a note has been started. Notes are due two days before signature.`}
          />
        </Suspense>
      </div>
    </>
  );
}
