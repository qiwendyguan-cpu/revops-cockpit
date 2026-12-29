import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { blockerCounts, handoffByAe, handoffImpact, onboardingBySegment, openOnboardings } from "@/lib/growth";

export const metadata: Metadata = { title: "Onboarding & activation" };

export default async function OnboardingPage() {
  const ds = await getDataset();
  const segs = onboardingBySegment(ds);
  const [withNotes, without] = handoffImpact(ds);
  const byAe = handoffByAe(ds);
  const open = openOnboardings(ds);
  const blockers = blockerCounts(ds);
  const stalled = open.filter((o) => o.status === "Stalled");
  const stalledArr = stalled.reduce((a, o) => a + o.arr, 0);
  const total = ds.onboarding.length;
  const repName = (id: string) => ds.reps.find((r) => r.repId === id)?.repName ?? id;
  const lowAes = byAe.filter((a) => (a.rate ?? 1) < 0.7 && a.deals >= 5);
  const worstSeg = [...segs].sort((a, b) => (a.onTime ?? 1) - (b.onTime ?? 1))[0];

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
          subtitle="Sorted by days since close against the segment target. Stalled = more than 1.5x the target."
          takeaway={`Do: the AE and AM call each stalled customer together this week and agree a go-live date. ${blockers[0]?.label ?? "No blocker"} is the most common blocker (${blockers[0]?.value ?? 0} deals), so start the questionnaire at Proposal, not after signature. Owner: the AM on each account.`}
        >
          <SimpleTable
            head={["Account", "Status", "Blocker", "AE → AM", "Days / target", "ARR"]}
            rightFrom={4}
            rows={open.map((o) => [
              <span key="a"><Link className="text-link hover:underline" href={`/deals/${o.oppId}`}>{o.accountName}</Link> <span className="text-xs text-ink-2">{o.segment}</span></span>,
              <Pill key="s" tone={o.status === "Stalled" ? "bad" : o.daysSinceClose > o.targetDays ? "warn" : "neutral"}>{o.status}</Pill>,
              o.blocker ?? "–",
              `${repName(o.aeId)} → ${repName(o.amId)}`,
              `${o.daysSinceClose} / ${o.targetDays}`,
              usd(o.arr),
            ])}
          />
        </Section>

        <Section
          id="handoff"
          title={`Deals handed off without complete notes take ${(without.medianDaysVsTarget ?? 0).toFixed(1)}x the go-live target; with notes, ${(withNotes.medianDaysVsTarget ?? 0).toFixed(1)}x`}
          subtitle="Median days to go-live as a multiple of the segment target (SMB 14, MM 30, ENT 60 days). Handoff complete = the AE filled the handoff note at Closed Won."
          takeaway={`${withNotes.stalled === 0 ? `All ${without.stalled} stalled onboardings` : `${without.stalled} of ${without.stalled + withNotes.stalled} stalled onboardings`} had an incomplete handoff. Make the handoff note a required step to move a deal to Closed Won, and have the AM accept it within two days.`}
        >
          <SimpleTable
            head={["Handoff", "Deals", "Median vs target", "Live on time", "Stalled now"]}
            rows={[withNotes, without].map((r) => [
              r.complete ? "Complete" : "Incomplete",
              r.deals,
              `${(r.medianDaysVsTarget ?? 0).toFixed(1)}x`,
              <Pill key="o" tone={(r.onTime ?? 0) >= 0.6 ? "good" : (r.onTime ?? 0) >= 0.3 ? "warn" : "bad"}>{pct(r.onTime)}</Pill>,
              r.stalled,
            ])}
          />
          <h3 className="mt-5 text-sm font-medium">Handoff completion by AE</h3>
          <SimpleTable
            head={["AE", "Deals won", "Complete handoffs", "Rate"]}
            rows={byAe.map((a) => [a.repName, a.deals, a.complete, <Pill key="r" tone={(a.rate ?? 0) >= 0.85 ? "good" : (a.rate ?? 0) >= 0.7 ? "warn" : "bad"}>{pct(a.rate)}</Pill>])}
          />
          {lowAes.length > 0 && <SourceNote>Below 70%: {lowAes.map((a) => a.repName).join(", ")}. The same reps also have the most incomplete deal fields.</SourceNote>}
        </Section>

        <Section
          id="segments"
          title={`${worstSeg.segment} goes live on time least often (${pct(worstSeg.onTime)}); the median ${worstSeg.segment} customer is live in ${Math.round(worstSeg.medianDays ?? 0)} days vs a ${worstSeg.target}-day target`}
          subtitle="Live customers only. On time = live within the segment target."
        >
          <SimpleTable
            head={["Segment", "Deals won", "Live", "Target (days)", "Median days to live", "On time", "Not live yet"]}
            rows={segs.map((s) => [s.segment, s.deals, s.live, s.target, s.medianDays === null ? "–" : Math.round(s.medianDays), pct(s.onTime), s.open])}
          />
        </Section>
      </div>
    </>
  );
}
