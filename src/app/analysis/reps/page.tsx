import type { Metadata } from "next";
import Link from "next/link";
import { CountBars } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable, SourceNote, type Tone } from "@/components/ui";
import { attainmentDistribution, rampAndProductivity, winRates } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { ACTIVITY_WEEKS, aeActivity, sdrMeetings } from "@/lib/growth";
import { dealsHref } from "@/lib/links";
import { repScorecard } from "@/lib/metrics";
import { MANAGERS } from "@/lib/team";

export const metadata: Metadata = { title: "Rep performance" };

const SMALL_SAMPLE = 15;

export default async function RepsPage() {
  const ds = await getDataset();
  const dist = attainmentDistribution(ds);
  const wr = winRates(ds);
  const activity = aeActivity(ds);
  const scores = repScorecard(ds);
  const ramp = rampAndProductivity(ds);
  const sdrs = sdrMeetings(ds);
  const low = [...sdrs].sort((a, b) => (a.heldRate ?? 1) - (b.heldRate ?? 1))[0];
  const others = sdrs.filter((s) => s.repId !== low.repId);
  const othersRate = others.reduce((a, s) => a + s.held, 0) / Math.max(1, others.reduce((a, s) => a + s.booked, 0));

  const rows = [...dist.rows]
    .sort((a, b) => (b.attainment ?? 0) - (a.attainment ?? 0))
    .map((r) => {
      const win = wr.rep.find((x) => x.key === r.repName);
      const act = activity.find((x) => x.repId === r.repId);
      const flags = scores.find((x) => x.repId === r.repId)?.flags ?? [];
      const small = !win || win.closed < SMALL_SAMPLE;
      const lowWin = !small && wr.team !== null && (win.winRate ?? 0) < 0.75 * wr.team;
      // The first thing to work on, most specific signal first.
      const coach: { text: string; tone: Tone } | null =
        act?.flag === "Logging gap" ? { text: "Turn on activity sync", tone: "warn" }
        : flags.includes("Behind ramp") ? { text: "Behind on ramp", tone: "bad" }
        : flags.includes("Loose qualification") ? { text: "Qualify harder", tone: "bad" }
        : lowWin ? { text: "Low win rate", tone: "warn" }
        : act?.flag === "Effort gap" ? { text: "Low activity", tone: "bad" }
        : null;
      return { ...r, win, act, small, coach };
    });
  const toCoach = rows.filter((r) => r.coach).length;

  return (
    <>
      <PageHeader title="Rep performance" lead="Who is at quota, what to coach each AE on, how fast new hires ramp, and whether SDR meetings happen." />
      <div className="space-y-4">
        <Section
          id="aes"
          title={`${dist.atOrAbove} of ${dist.measured} AEs ${dist.atOrAbove === 1 ? "is" : "are"} at quota; ${toCoach} have a clear coaching point`}
          subtitle={`FY2026 to date, new logo. Activity = calls, emails and meetings per week over the last ${ACTIVITY_WEEKS} full weeks, against the median of same-segment peers.`}
          takeaway="Do: take the coaching point into this week's 1:1. Owner: each AE's segment manager."
        >
          <SimpleTable
            head={["AE", { label: "Attainment", metric: "attainmentFy" }, "Coach on", { label: "Win rate", metric: "winRate" }, "Meetings / wk", "Activity vs peers", "Won"]}
            rows={rows.map((r) => [
              <span key="n">
                <Link className="text-link hover:underline" href={dealsHref({ owner: r.repId, type: "New Logo", status: "open", title: `${r.repName}: open new-logo deals` })}>{r.repName}</Link>{" "}
                <span className="text-xs text-ink-2">{r.segment}</span>
              </span>,
              <Pill key="a" tone={(r.attainment ?? 0) >= 0.995 ? "good" : (r.attainment ?? 0) >= 0.75 ? "warn" : "bad"}>{pct(r.attainment)}</Pill>,
              r.coach ? <Pill key="c" tone={r.coach.tone}>{r.coach.text}</Pill> : "–",
              r.win?.closed ? <span key="w">{pct(r.win.winRate)}{r.small && <span className="text-xs text-ink-2"> (n={r.win.closed})</span>}</span> : "–",
              r.act ? r.act.meetings.toFixed(1) : "–",
              r.act?.vsPeers ? pct(r.act.vsPeers) : "–",
              usd(r.won),
            ])}
          />
          <SourceNote>&quot;Turn on activity sync&quot; = activity under 70% of peers with normal pipeline, so the CRM is missing it. &quot;Low win rate&quot; = under three-quarters of the team&apos;s {pct(wr.team)}.</SourceNote>
        </Section>

        <Section
          id="attainment"
          title={`A healthy team has 60–70% of AEs at quota; this one has ${pct(dist.atOrAbove / Math.max(1, dist.measured))}`}
          subtitle="FY2026 bookings ÷ quota to date, using each AE's ramped quota. Then how quickly this year's hires got going."
          takeaway={`Ramped AEs book about ${usd(ramp.avgAnnualized)} a year each, ${ramp.productivity?.toFixed(1)}x their OTE. Do: test a lower quota per AE, with more AEs, in the FY27 plan. Owner: ${MANAGERS.RevOps} with the CRO, before offers go out.`}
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
                  <span key="n">{h.repName} <span className="text-xs text-ink-2">hired {shortDate(h.hireDate)}</span></span>,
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
              <Pill key="h" tone={(s.heldRate ?? 0) >= 0.75 ? "good" : (s.heldRate ?? 0) >= 0.65 ? "warn" : "bad"}>{pct(s.heldRate)}</Pill>,
              s.booked,
              s.held,
            ])}
          />
        </Section>
      </div>
    </>
  );
}
