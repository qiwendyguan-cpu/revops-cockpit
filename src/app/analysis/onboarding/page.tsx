import type { Metadata } from "next";
import Link from "next/link";
import { CellBar, PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { dealsHref, oneOnOne } from "@/lib/links";
import { handoffByAe, handoffImpact, onboardingBySegment, openOnboardings } from "@/lib/growth";

export const metadata: Metadata = { title: "Onboarding & activation" };

export default async function OnboardingPage() {
  const ds = await getDataset();
  const segs = onboardingBySegment(ds);
  const [withNotes, without] = handoffImpact(ds);
  const byAe = handoffByAe(ds);
  const open = openOnboardings(ds);
  const stalled = open.filter((o) => o.status === "Stalled");
  const late = open.filter((o) => o.daysSinceClose > o.targetDays);
  const stalledArr = stalled.reduce((a, o) => a + o.arr, 0);
  const total = ds.onboarding.length;
  const repName = (id: string) => ds.reps.find((r) => r.repId === id)?.repName ?? id;
  const worstSeg = [...segs].sort((a, b) => (a.onTime ?? 1) - (b.onTime ?? 1))[0];

  const vs = (x: number | null) => { const d = Math.round(((x ?? 1) - 1) * 100); return d === 0 ? "on target" : `${Math.abs(d)}% ${d > 0 ? "later than target" : "early"}`; };

  return (
    <>
      <PageHeader
        title="Onboarding & activation"
        lead={`What happens after Closed Won: the AE's handoff, kickoff, and the customer's first live pipeline. ${total} new-logo deals won since Nov 2025.`}
      />
      <div className="space-y-4">
        <Section
          id="open"
          title={`${open.length} customers aren't live yet; ${stalled.length} are stalled with ${usd(stalledArr)} of ARR`}
          subtitle="Days since close as a multiple of the segment target."
          takeaway={`Do: the AE and AM call each stalled customer this week and agree a go-live date. Owner: ${[...new Set(stalled.map((o) => repName(o.amId)))].join(" and ")} (AM), by November 20.`}
        >
          <SimpleTable
            head={["Account", "Time vs target (line = target)", "Status", "Blocker", "AE → AM", "ARR"]}
            leftCols={[2, 3, 4]}
            phoneHide={[2, 3, 4, 5]}
            rows={late.map((o) => [
              <span key="a"><Link className="text-link hover:underline" href={`/deals/${o.oppId}`}>{o.accountName}</Link> <span className="text-xs text-ink-2">{o.segment}</span><span className="block w-[150px] whitespace-normal text-xs text-ink-2 sm:hidden">{[`${o.status}, ${o.daysSinceClose - o.targetDays} days late`, o.blocker, usd(o.arr)].filter(Boolean).join("\u00a0· ")}</span></span>,
              <CellBar key="d" value={o.daysSinceClose / o.targetDays} max={2.5} target={1} tone="neutral" text={`${(o.daysSinceClose / o.targetDays).toFixed(1)}x`} />,
              <Pill key="s" tone={o.status === "Stalled" ? "bad" : "warn"}>{`${o.status}, ${o.daysSinceClose - o.targetDays} days late`}</Pill>,
              o.blocker ?? "–",
              `${repName(o.aeId).split(" ")[0]} → ${repName(o.amId).split(" ")[0]}`,
              usd(o.arr),
            ])}
          />
          {open.length > late.length && <SourceNote>The other {open.length - late.length} are still inside their target.</SourceNote>}
        </Section>

        <Section
          id="handoff"
          title={`Customers handed off without complete notes go live ${vs(without.medianDaysVsTarget)}; with notes, ${vs(withNotes.medianDaysVsTarget)}`}
          subtitle="Median days to go-live as a multiple of the segment target (SMB 14, MM 30, ENT 60 days). Handoff complete = the AE filled the handoff note at Closed Won."
          takeaway={`Do: make the handoff note a required step for Closed Won, accepted by the AM within two days. Owner: RevOps, live by December 1. ${withNotes.stalled === 0 ? `All ${without.stalled} stalled onboardings` : `${without.stalled} of ${without.stalled + withNotes.stalled} stalled onboardings`} had an incomplete handoff.`}
        >
          <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          <div>
          <h3 className="text-sm font-semibold">Go-live by handoff</h3>
          <SimpleTable
            phoneHide={[3]}
            head={["Handoff", "Median vs target (line = target)", "Live on time", "Stalled now"]}
            rows={[withNotes, without].map((r) => [
              <span key="n">{r.complete ? "Complete" : "Incomplete"}<span className="block text-xs text-ink-2">{r.deals} deals<span className="sm:hidden">, {r.stalled} stalled</span></span></span>,
              <CellBar key="m" value={r.medianDaysVsTarget ?? 0} max={2.5} target={1} tone={(r.medianDaysVsTarget ?? 0) > 1.5 ? "bad" : "neutral"} text={`${(r.medianDaysVsTarget ?? 0).toFixed(1)}x`} />,
              <Pill key="o" tone={(r.onTime ?? 0) >= 0.6 ? "good" : (r.onTime ?? 0) >= 0.3 ? "warn" : "bad"}>{pct(r.onTime)}</Pill>,
              r.stalled,
            ])}
          />
          </div>
          <div>
          <h3 className="text-sm font-semibold">Handoff completion by AE</h3>
          <SimpleTable
            phoneHide={[2, 3]}
            head={["AE", "Complete (line = 85% goal)", "Missing notes", "Deals"]}
            rows={byAe.filter((a) => (a.rate ?? 0) < 0.85).map((a) => [
              <span key="n"><Link className="text-link hover:underline" href={oneOnOne(ds.reps.find((r) => r.repName === a.repName)!.repId, a.repName)}>{a.repName}</Link><span className="block text-xs text-ink-2 sm:hidden">{a.missing.length} of {a.deals} missing notes</span></span>,
              <CellBar key="r" value={a.rate ?? 0} max={1} target={0.85} tone={(a.rate ?? 0) < 0.5 ? "bad" : (a.rate ?? 0) < 0.85 ? "warn" : "neutral"} text={pct(a.rate)} />,
              a.missing.length ? <Link key="m" className="num-link" href={dealsHref({ ids: a.missing, title: `${a.repName}: deals won without a complete handoff` })}>{a.missing.length}</Link> : 0,
              a.deals,
            ])}
          />
          <SourceNote>Red = under 50%, amber = under the goal. The other {byAe.filter((a) => (a.rate ?? 0) >= 0.85).length} AEs meet it.</SourceNote>
          </div>
          </div>
        </Section>

        <Section
          id="segments"
          title={`${worstSeg.segment} goes live on time least often (${pct(worstSeg.onTime)}); the median ${worstSeg.segment} customer is live in ${Math.round(worstSeg.medianDays ?? 0)} days vs a ${worstSeg.target}-day target`}
          subtitle="Live customers only. On time = live within the segment target; the aim is 60%."
          takeaway={`Do: book the ${worstSeg.segment} kickoff before signature, and start the security questionnaire at Proposal. Owner: ${[...new Set(open.filter((o) => o.segment === worstSeg.segment).map((o) => repName(o.amId)))].join(" and ") || "the AM"} (AM) with the AE, for every close from December 1.`}
        >
          <SimpleTable
            phoneHide={[2, 3, 4]}
            head={["Segment", "On time", "Median days to live / target", "Median vs target", "Not live yet"]}
            rows={segs.map((s) => [<span key="s">{s.segment}<span className="block text-xs text-ink-2 sm:hidden">{s.medianDays === null ? "–" : Math.round(s.medianDays)} days, target {s.target}; {s.open} not live</span></span>, <CellBar key="o" value={s.onTime ?? 0} max={1} tone={(s.onTime ?? 0) < 0.3 ? "bad" : (s.onTime ?? 0) < 0.6 ? "warn" : "neutral"} text={pct(s.onTime)} />, `${s.medianDays === null ? "–" : Math.round(s.medianDays)} / ${s.target}`, s.medianDays === null ? "–" : `${(s.medianDays / s.target).toFixed(1)}x`, s.open])}
          />
        </Section>
      </div>
    </>
  );
}
