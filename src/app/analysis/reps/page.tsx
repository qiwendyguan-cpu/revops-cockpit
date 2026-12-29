import type { Metadata } from "next";
import Link from "next/link";
import { CountBars } from "@/components/charts";
import { attTone, CellBar, PageHeader, Section, SimpleTable, SourceNote } from "@/components/ui";
import { attainmentDistribution, rampAndProductivity, winRates } from "@/lib/analysis";
import { repCoaching } from "@/lib/coach";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { ACTIVITY_WEEKS, sdrMeetings } from "@/lib/growth";
import { oneOnOne } from "@/lib/links";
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
  const rows = repCoaching(ds);
  const first = rows.slice(0, 3).map((r) => r.repName.split(" ")[0]);

  return (
    <>
      <PageHeader title="Rep performance" lead="Who to coach first, and on what." />
      <div className="space-y-4">
        <Section
          id="aes"
          title={`Start with ${first[0]}, ${first[1]} and ${first[2]}; ${dist.atOrAbove} of ${dist.measured} AEs ${dist.atOrAbove === 1 ? "is" : "are"} at quota for the year`}
          subtitle={`Overstated forecasts first, then the AEs furthest from Q4 quota, which sets the order. FY2026 to date, new logo; activity is the last ${ACTIVITY_WEEKS} weeks against same-segment peers.`}
          takeaway={`Do: ${rows.slice(0, 3).map((r) => `${r.repName.split(" ")[0]}, ${r.coach.text.charAt(0).toLowerCase() + r.coach.text.slice(1)}`).join("; ")}, in this week's 1:1s. Owner: ${[...new Set(rows.slice(0, 3).map((r) => r.segment))].map((x) => `${MANAGERS[x]} (${x})`).join(", ")}.`}
        >
          <SimpleTable
            leftCols={[3]}
            phoneHide={[3]}
            head={["AE", { label: "Q4 % of quota", metric: "projectedAttainment" }, { label: "FY26 attainment", metric: "attainmentFy" }, "What to work on", { label: "Win rate", metric: "winRate" }, "Meetings / wk", "Activity vs peers"]}
            rows={rows.map((r) => [
              <span key="n">
                <Link className="text-link hover:underline" href={oneOnOne(r.repId, r.repName)}>{r.repName}</Link>{" "}
                <span className="text-xs text-ink-2">{r.segment}</span>
                <span className="block text-xs text-ink-2 sm:hidden">{r.coach.text}</span>
              </span>,
              <span key="q">
                <CellBar value={r.score?.projectedAttainment ?? 0} max={1.6} target={1} tone={r.score?.flags.includes("Loose qualification") ? "warn" : attTone(r.score?.projectedAttainment) === "good" ? "neutral" : attTone(r.score?.projectedAttainment)} text={pct(r.score?.projectedAttainment ?? null)} />
                {r.score?.flags.includes("Loose qualification") && <span className="block text-xs text-ink-2">overstated</span>}
              </span>,
              pct(r.attainment),
              <span key="c" className={r.coach.tone === "good" ? "text-ink-2" : ""}>{r.coach.text}</span>,
              r.win?.closed ? <span key="w">{pct(r.win.winRate)}{r.small && <span className="text-xs text-ink-2"> (n={r.win.closed})</span>}</span> : "–",
              r.act ? r.act.meetings.toFixed(1) : "–",
              r.act?.vsPeers ? pct(r.act.vsPeers) : "–",
            ])}
          />
          <SourceNote>Click a name for that AE&apos;s 1:1 view. The line marks 100% of Q4 quota; red is under 75%, amber under 97% or overstated. &quot;Turn on activity sync&quot; = activity under 70% of peers with normal pipeline, so the CRM is missing it. &quot;Review recent losses&quot; = win rate under three-quarters of the team&apos;s {pct(team)}.</SourceNote>
        </Section>

        <Section
          id="attainment"
          title={`A healthy team has 60–70% of AEs at quota; this one has ${pct(dist.atOrAbove / Math.max(1, dist.measured))}`}
          subtitle="FY2026 bookings ÷ quota to date, using each AE's ramped quota. Then how quickly this year's hires got going."
          takeaway={`Do: raise win rates and pipeline before touching quota; the comp plan modeler shows how few AEs a lower quota helps. Ramped AEs book about ${usd(ramp.avgAnnualized)} a year each, ${ramp.productivity?.toFixed(1)}x their OTE. Owner: ${MANAGERS.RevOps} with the CRO, in the FY27 plan.`}
        >
          <div>
            <div>
              <h3 className="text-sm font-semibold">AEs by FY2026 attainment</h3>
              <CountBars label="Number of AEs in each attainment band" name="AEs" data={dist.bands.map((b) => ({ label: b.label, value: b.reps.length, names: b.reps }))} highlight="100%+" target={{ value: Math.ceil(dist.measured * 0.6), text: `Healthy: ${Math.ceil(dist.measured * 0.6)}+` }} />
            </div>
            <p className="mt-3 text-sm">
              <span className="font-medium">Hired this year: </span>
              {ramp.newHires.map((h) => `${h.repName} (${shortDate(h.hireDate)}) took ${h.daysToFirstSqo ?? "–"} days to a first SQO and ${h.daysToFirstWin ? `${h.daysToFirstWin} to a first win` : "has no win yet"}`).join("; ")}.
            </p>
          </div>
        </Section>

        <Section
          id="sdrs"
          title={(low.heldRate ?? 1) < 0.7 ? `One SDR's meetings are held only ${pct(low.heldRate)} of the time, against ${pct(othersRate)} for the rest` : `SDR meetings are held ${pct(othersRate)} of the time`}
          subtitle={`Meetings booked and held over the last ${ACTIVITY_WEEKS} full weeks. The line marks the 75% goal; red is under 65%.`}
          takeaway={`Do: pay SDRs on meetings held, not booked, and confirm each meeting the day before. Owner: ${MANAGERS.SDR} (SDR manager), from next month's plan.`}
        >
          <SimpleTable
            head={["SDR", "Held rate", "Booked", "Held"]}
            rows={sdrs.map((s) => [
              <span key="n">{s.repName} <span className="text-xs text-ink-2">{s.segment}</span></span>,
              <CellBar key="h" wide value={s.heldRate ?? 0} max={1} target={0.75} tone={(s.heldRate ?? 0) < 0.65 ? "bad" : "neutral"} text={pct(s.heldRate)} />,
              s.booked,
              s.held,
            ])}
          />
        </Section>
      </div>
    </>
  );
}
