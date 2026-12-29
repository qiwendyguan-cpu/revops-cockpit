import type { Metadata } from "next";
import Link from "next/link";
import { CountBars } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable, SourceNote, TableView } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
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
          {lowAes.length > 0 && <SourceNote>Below 70%: {lowAes.map((a) => a.repName).join(", ")}. The same reps lead the junk-value list on the Data quality page.</SourceNote>}
        </Section>

        <Section
          id="segments"
          title={`${worstSeg.segment} goes live on time least often (${pct(worstSeg.onTime)}); the median ${worstSeg.segment} customer is live in ${worstSeg.medianDays} days vs a ${worstSeg.target}-day target`}
          subtitle="Live customers only. On time = live within the segment target."
        >
          <SimpleTable
            head={["Segment", "Deals won", "Live", "Target (days)", "Median days to live", "On time", "Not live yet"]}
            rows={segs.map((s) => [s.segment, s.deals, s.live, s.target, s.medianDays ?? "–", pct(s.onTime), s.open])}
          />
        </Section>

        <Section
          id="open"
          title={`${open.length} customers aren't live yet; ${stalled.length} are stalled with ${usd(stalledArr)} of ARR`}
          subtitle="Not live, sorted by time since close against the segment target. Stalled = more than 1.5x the target since close."
        >
          <SimpleTable
            head={["Account", "Segment", "ARR", "Closed", "Days since close", "Status", "Blocker", "AE → AM"]}
            rightFrom={2}
            rows={open.map((o) => [
              <Link key="a" className="text-link hover:underline" href={`/deals/${o.oppId}`}>{o.accountName}</Link>,
              o.segment,
              usd(o.arr),
              shortDate(o.closeDate),
              `${o.daysSinceClose} / ${o.targetDays}`,
              <Pill key="s" tone={o.status === "Stalled" ? "bad" : o.status === "In onboarding" ? "warn" : "neutral"}>{o.status}</Pill>,
              o.blocker ?? "–",
              `${repName(o.aeId)} → ${repName(o.amId)}`,
            ])}
          />
        </Section>

        <Section
          id="blockers"
          title={`${blockers[0]?.label ?? "No blocker"} is the most common onboarding blocker (${blockers[0]?.value ?? 0} deals), followed by ${blockers[1]?.label.toLowerCase() ?? "none"}`}
          subtitle="Blockers recorded on onboardings that ran past target or are still open."
          takeaway="Security reviews are predictable: start the questionnaire at the Proposal stage, not after signature, so it runs in parallel with procurement."
        >
          <CountBars label="Onboarding blockers by number of deals" name="Deals" data={blockers} />
          <TableView>
            <SimpleTable head={["Blocker", "Deals"]} rows={blockers.map((b) => [b.label, b.value])} />
          </TableView>
        </Section>
      </div>
    </>
  );
}
