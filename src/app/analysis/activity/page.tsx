import type { Metadata } from "next";
import Link from "next/link";
import { CountLine } from "@/components/charts";
import { PageHeader, Pill, Section, SimpleTable, SourceNote, TableView } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, shortDate } from "@/lib/format";
import { ACTIVITY_FROM, ACTIVITY_WEEKS, activityTrend, aeActivity, sdrMeetings } from "@/lib/growth";
import { dealsHref } from "@/lib/links";

export const metadata: Metadata = { title: "Sales activity" };

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");

export default async function ActivityPage() {
  const ds = await getDataset();
  const trend = activityTrend(ds);
  const aes = aeActivity(ds);
  const sdrs = sdrMeetings(ds);
  const logging = aes.filter((r) => r.flag === "Logging gap");
  const effort = aes.filter((r) => r.flag === "Effort gap");
  const teamHeld = sdrs.filter((s) => (s.heldRate ?? 0) >= 0.7);
  const teamRate = teamHeld.reduce((a, s) => a + s.held, 0) / Math.max(1, teamHeld.reduce((a, s) => a + s.booked, 0));
  const lowSdr = sdrs.filter((s) => (s.heldRate ?? 1) < 0.7);
  const last = trend.slice(-4).reduce((a, w) => a + w.meetings, 0) / 4;

  return (
    <>
      <PageHeader
        title="Sales activity"
        lead={`Logged calls, emails and meetings from the CRM, per rep per week. Averages use the ${ACTIVITY_WEEKS} full weeks from ${shortDate(ACTIVITY_FROM)}.`}
      />
      <div className="space-y-4">
        <Section
          id="trend"
          title={`The team holds about ${n0(last)} customer meetings a week, steady outside the holiday weeks`}
          subtitle="Meetings held per week, all AEs and AMs, last 26 weeks."
        >
          <CountLine label="Meetings held per week, last 26 weeks" name="Meetings held" data={trend.map((w) => ({ label: shortDate(w.week), value: w.meetings }))} />
          <TableView>
            <SimpleTable
              head={["Week of", "Calls", "Emails", "Meetings held"]}
              rows={trend.map((w) => [shortDate(w.week), n0(w.calls), n0(w.emails), n0(w.meetings)])}
            />
          </TableView>
        </Section>

        <Section
          id="aes"
          title={
            logging.length
              ? `${logging.map((r) => r.repName).join(", ")} ${logging.length === 1 ? "logs" : "log"} far less activity than peers but ${logging.length === 1 ? "builds" : "build"} normal pipeline: a CRM logging gap, not an effort gap`
              : "Every AE logs activity in line with segment peers"
          }
          subtitle="Average per week vs the median of same-segment peers. SQOs = new-logo SQOs created in the window. Logging gap = activity under 70% of peers while SQOs are at least 80% of peers."
          takeaway={
            logging.length
              ? `Missing activity makes the rep look idle and hides which motions create pipeline. Fix the capture, not the rep: turn on email and calendar sync for ${logging.map((r) => r.repName.split(" ")[0]).join(", ")} and check logging again in two weeks.`
              : undefined
          }
        >
          <SimpleTable
            head={["AE", "Segment", "Calls", "Emails", "Meetings", "vs peers", "SQOs", "SQOs per 10 meetings", "Flag"]}
            rightFrom={2}
            rows={aes.map((r) => [
              <Link key="r" className="text-link hover:underline" href={dealsHref({ owner: r.repId, type: "New Logo", title: `${r.repName}: new-logo deals` })}>{r.repName}</Link>,
              r.segment,
              n0(r.calls),
              n0(r.emails),
              r.meetings.toFixed(1),
              r.vsPeers === null ? "–" : pct(r.vsPeers),
              r.sqos,
              r.sqosPer10Meetings === null ? "–" : r.sqosPer10Meetings.toFixed(1),
              r.flag === "Logging gap" ? <Pill key="f" tone="warn">Logging gap</Pill> : r.flag === "Effort gap" ? <Pill key="f" tone="bad">Effort gap</Pill> : r.flag === "Ramping" ? <Pill key="f" tone="neutral">Ramping</Pill> : "",
            ])}
          />
          {effort.length === 0 && <SourceNote>No AE shows an effort gap (low activity and low pipeline together).</SourceNote>}
        </Section>

        <Section
          id="sdrs"
          title={
            lowSdr.length
              ? `${lowSdr.map((s) => s.repName).join(", ")} books the most meetings but only ${pct(lowSdr[0].heldRate)} happen, vs ${pct(teamRate)} for the other SDRs`
              : `SDR meetings are held at ${pct(teamRate)}`
          }
          subtitle="Meetings booked and held per SDR in the same window. Held rate = held ÷ booked."
          takeaway={
            lowSdr.length
              ? "Booked meetings that don't happen waste AE calendar time and inflate SDR credit. Pay SDRs on meetings held, and add a confirmation step the day before."
              : undefined
          }
        >
          <SimpleTable
            head={["SDR", "Covers", "Booked", "Held", "Held rate"]}
            rightFrom={2}
            rows={sdrs.map((s) => [
              s.repName,
              s.segment,
              s.booked,
              s.held,
              <Pill key="h" tone={(s.heldRate ?? 0) >= 0.75 ? "good" : (s.heldRate ?? 0) >= 0.65 ? "warn" : "bad"}>{pct(s.heldRate)}</Pill>,
            ])}
          />
        </Section>
      </div>
    </>
  );
}
