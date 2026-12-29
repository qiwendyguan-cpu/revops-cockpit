import type { Metadata } from "next";
import Link from "next/link";
import { CellBar, PageHeader, Pill, Section, SimpleTable } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { handoffByAe, handoffImpact, onboardingBySegment, openOnboardings } from "@/lib/growth";

export const metadata: Metadata = { title: "Onboarding & activation" };

export default async function OnboardingPage() {
  const ds = await getDataset();
  const segs = onboardingBySegment(ds);
  const [withNotes, without] = handoffImpact(ds);
  const byAe = handoffByAe(ds);
  const open = openOnboardings(ds);
  const stalled = open.filter((o) => o.status === "Stalled");
  const stalledArr = stalled.reduce((a, o) => a + o.arr, 0);
  const total = ds.onboarding.length;
  const repName = (id: string) => ds.reps.find((r) => r.repId === id)?.repName ?? id;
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
          subtitle="Days since close ÷ the segment target; the line marks the target. Stalled = more than 1.5x."
          takeaway={`Do: the AE and AM call each stalled customer this week and agree a go-live date. Owner: the AM on each account.`}
        >
          <SimpleTable
            head={["Account", "Time vs target", "Status", "Blocker", "AE → AM", "ARR"]}
            leftCols={[2, 3, 4]}
            phoneHide={[2, 3]}
            rows={open.map((o) => [
              <span key="a"><Link className="text-link hover:underline" href={`/deals/${o.oppId}`}>{o.accountName}</Link> <span className="text-xs text-ink-2">{o.segment}</span><span className="block w-[150px] whitespace-normal text-xs text-ink-2 sm:hidden">{[o.status, o.blocker].filter(Boolean).join(" · ")}</span></span>,
              <CellBar key="d" value={o.daysSinceClose / o.targetDays} max={2.5} target={1} tone={o.status === "Stalled" ? "bad" : o.daysSinceClose > o.targetDays ? "warn" : "neutral"} text={`${(o.daysSinceClose / o.targetDays).toFixed(2)}x`} />,
              <Pill key="s" tone={o.status === "Stalled" ? "bad" : o.daysSinceClose > o.targetDays ? "warn" : "neutral"}>{o.status}</Pill>,
              o.blocker ?? "–",
              `${repName(o.aeId).split(" ")[0]} → ${repName(o.amId).split(" ")[0]}`,
              usd(o.arr),
            ])}
          />
        </Section>

        <Section
          id="handoff"
          title={`Deals handed off without complete notes take ${(without.medianDaysVsTarget ?? 0).toFixed(1)}x the go-live target; with notes, ${(withNotes.medianDaysVsTarget ?? 0).toFixed(1)}x`}
          subtitle="Median days to go-live as a multiple of the segment target (SMB 14, MM 30, ENT 60 days). Handoff complete = the AE filled the handoff note at Closed Won."
          takeaway={`Do: make the handoff note a required step for Closed Won, accepted by the AM within two days. Owner: RevOps, live by December 1. ${withNotes.stalled === 0 ? `All ${without.stalled} stalled onboardings` : `${without.stalled} of ${without.stalled + withNotes.stalled} stalled onboardings`} had an incomplete handoff.`}
        >
          <div className="grid gap-6">
          <div>
          <h3 className="text-sm font-medium">Go-live by handoff</h3>
          <SimpleTable
            head={["Handoff", "Live on time", "Median vs target", "Deals", "Stalled now"]}
            rows={[withNotes, without].map((r) => [
              r.complete ? "Complete" : "Incomplete",
              <Pill key="o" tone={(r.onTime ?? 0) >= 0.6 ? "good" : (r.onTime ?? 0) >= 0.3 ? "warn" : "bad"}>{pct(r.onTime)}</Pill>,
              <CellBar key="m" value={r.medianDaysVsTarget ?? 0} max={2.5} target={1} tone={(r.medianDaysVsTarget ?? 0) > 1 ? "bad" : "neutral"} text={`${(r.medianDaysVsTarget ?? 0).toFixed(1)}x`} />,
              r.deals,
              r.stalled,
            ])}
          />
          </div>
          <div>
          <h3 className="text-sm font-medium">Handoff completion by AE</h3>
          <SimpleTable
            narrow
            head={["AE", "Complete handoffs", "Deals"]}
            rows={byAe.map((a) => [
              <Link key="n" className="text-link hover:underline" href={dealsHref({ ids: a.missing, title: `${a.repName}: deals won without a complete handoff` })}>{a.repName}</Link>,
              <CellBar key="r" value={a.rate ?? 0} max={1} tone={(a.rate ?? 0) >= 0.85 ? "neutral" : (a.rate ?? 0) >= 0.7 ? "warn" : "bad"} text={pct(a.rate)} />,
              `${a.complete} of ${a.deals}`,
            ])}
          />
          </div>
          </div>
        </Section>

        <Section
          id="segments"
          title={`${worstSeg.segment} goes live on time least often (${pct(worstSeg.onTime)}); the median ${worstSeg.segment} customer is live in ${Math.round(worstSeg.medianDays ?? 0)} days vs a ${worstSeg.target}-day target`}
          subtitle="Live customers only. On time = live within the segment target."
          takeaway={`Do: book the ${worstSeg.segment} kickoff before signature, and start the security questionnaire at Proposal. Owner: the AE and AM on each deal, from the next close.`}
        >
          <SimpleTable
            head={["Segment", "On time", "Median days to live", "Target (days)", "Deals won", "Live", "Not live yet"]}
            rows={segs.map((s) => [s.segment, <CellBar key="o" value={s.onTime ?? 0} max={1} tone={s === worstSeg ? "bad" : "neutral"} text={pct(s.onTime)} />, s.medianDays === null ? "–" : Math.round(s.medianDays), s.target, s.deals, s.live, s.open])}
          />
        </Section>
      </div>
    </>
  );
}
