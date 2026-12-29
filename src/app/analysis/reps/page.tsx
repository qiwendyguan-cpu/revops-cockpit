import type { Metadata } from "next";
import Link from "next/link";
import { CountBars } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { attainmentDistribution, rampAndProductivity, winRates } from "@/lib/analysis";
import { repCoaching } from "@/lib/coach";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { ACTIVITY_WEEKS, sdrMeetings } from "@/lib/growth";
import { dealsHref } from "@/lib/links";
import { MANAGERS } from "@/lib/team";

export const metadata: Metadata = { title: "Rep performance" };

export default async function RepsPage() {
  const ds = await getDataset();
  const dist = attainmentDistribution(ds);
  const team = winRates(ds).team;
  const ramp = rampAndProductivity(ds);
  const sdrs = [...sdrMeetings(ds)].sort((a, b) => (a.heldRate ?? 1) - (b.heldRate ?? 1));
  const low = sdrs[0];
  const others = sdrs.slice(1);
  const othersRate = others.reduce((a, s) => a + s.held, 0) / Math.max(1, others.reduce((a, s) => a + s.booked, 0));
  const order = { bad: 0, warn: 1, good: 2 };
  const rows = repCoaching(ds).sort((a, b) => order[a.coach.tone] - order[b.coach.tone] || (a.attainment ?? 0) - (b.attainment ?? 0));
  const onPlan = rows.filter((r) => r.coach.tone === "good").length;

  return (
    <>
      <PageHeader title="Rep performance" lead="Who is at quota, what to coach each AE on, how fast new hires ramp, and whether SDR meetings happen." />
      <div className="space-y-4">
        <Section
          id="aes"
          title={`${dist.atOrAbove} of ${dist.measured} AEs ${dist.atOrAbove === 1 ? "is" : "are"} at quota; ${rows.length - onPlan} have something to work on this week`}
          subtitle={`Most urgent first. FY2026 to date, new logo; activity is the last ${ACTIVITY_WEEKS} weeks against same-segment peers.`}
          takeaway="Do: take the coaching point into this week's 1:1. Owner: each AE's segment manager."
        >
          <SimpleTable
            leftCols={[1]}
            head={["AE", "Work on", { label: "FY26 attainment", metric: "attainmentFy" }, { label: "Win rate", metric: "winRate" }, "Meetings / wk", "Activity vs peers", "Won"]}
            rows={rows.map((r) => [
              <span key="n">
                <Link className="text-link hover:underline" href={dealsHref({ owner: r.repId, type: "New Logo", status: "open", title: `${r.repName}: open deals` })}>{r.repName}</Link>{" "}
                <span className="text-xs text-ink-2">{r.segment}</span>
              </span>,
              r.coach.tone === "good" ? <span key="c" className="text-ink-2">{r.coach.text}</span> : <Pill key="c" tone={r.coach.tone}>{r.coach.text}</Pill>,
              <span key="a">{pct(r.attainment)}</span>,
              r.win?.closed ? <span key="w">{pct(r.win.winRate)}{r.small && <span className="text-xs text-ink-2"> (n={r.win.closed})</span>}</span> : "–",
              r.act ? r.act.meetings.toFixed(1) : "–",
              r.act?.vsPeers ? pct(r.act.vsPeers) : "–",
              usd(r.won),
            ])}
          />
          <SourceNote>Click a name for that AE&apos;s 1:1 view. &quot;Turn on activity sync&quot; = activity under 70% of peers with normal pipeline, so the CRM is missing it. &quot;Low win rate&quot; = under three-quarters of the team&apos;s {pct(team)}.</SourceNote>
        </Section>

        <Section
          id="attainment"
          title={`A healthy team has 60–70% of AEs at quota; this one has ${pct(dist.atOrAbove / Math.max(1, dist.measured))}`}
          subtitle="FY2026 bookings ÷ quota to date, using each AE's ramped quota. Then how quickly this year's hires got going."
          takeaway={`Do: test a lower quota per AE, with more AEs, in the FY27 plan. Ramped AEs book about ${usd(ramp.avgAnnualized)} a year each, ${ramp.productivity?.toFixed(1)}x their OTE. Owner: ${MANAGERS.RevOps} with the CRO, before offers go out.`}
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">AEs by FY2026 attainment</h3>
              <CountBars label="Number of AEs in each attainment band" name="AEs" data={dist.bands.map((b) => ({ label: b.label, value: b.reps.length }))} highlight="100%+" />
            </div>
            <div>
              <h3 className="text-sm font-medium">AEs hired this year</h3>
              <SimpleTable
                head={["AE", "Days to 1st SQO", "Days to 1st win"]}
                rows={ramp.newHires.map((h) => [
                  <span key="n">{h.repName} <span className="block text-xs text-ink-2">hired {shortDate(h.hireDate)}</span></span>,
                  h.daysToFirstSqo ?? "–",
                  h.daysToFirstWin ?? <span key="w" className="text-ink-2">none yet</span>,
                ])}
              />
              <SourceNote>Ramp quota: 0% for the first two months (three in ENT), 50% in the next, then 100%.</SourceNote>
            </div>
          </div>
        </Section>

        <Section
          id="sdrs"
          title={(low.heldRate ?? 1) < 0.7 ? `One SDR's meetings are held only ${pct(low.heldRate)} of the time, against ${pct(othersRate)} for the rest` : `SDR meetings are held ${pct(othersRate)} of the time`}
          subtitle={`Meetings booked and held over the last ${ACTIVITY_WEEKS} full weeks.`}
          takeaway={`Do: pay SDRs on meetings held, not booked, and confirm each meeting the day before. Owner: ${MANAGERS.SDR} (SDR manager), from next month's plan.`}
        >
          <SimpleTable
            head={["SDR", "Held rate", "Booked", "Held"]}
            rows={sdrs.map((s) => [
              <span key="n">{s.repName} <span className="text-xs text-ink-2">{s.segment}</span></span>,
              (s.heldRate ?? 0) >= 0.75 ? pct(s.heldRate) : <Pill key="h" tone={(s.heldRate ?? 0) >= 0.65 ? "warn" : "bad"}>{pct(s.heldRate)}</Pill>,
              s.booked,
              s.held,
            ])}
          />
        </Section>
      </div>
    </>
  );
}
