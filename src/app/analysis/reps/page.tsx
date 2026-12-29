import type { Metadata } from "next";
import Link from "next/link";
import { CountBars } from "@/components/charts";
import { AttBar, CellBar, PageHeader, Section, SimpleTable, SourceNote } from "@/components/ui";
import { attainmentDistribution, rampAndProductivity } from "@/lib/analysis";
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
          subtitle={`Furthest from Q4 quota first, after any overstated forecast. Activity is the last ${ACTIVITY_WEEKS} weeks against same-segment peers.`}
          takeaway={`Do: cover these three in this week's 1:1s; the table gives each action. Owner: ${[...new Set(rows.slice(0, 3).map((r) => r.segment))].map((x) => `${MANAGERS[x]} (${x})`).join(", ")}.`}
        >
          <SimpleTable
            leftCols={[3]}
            phoneHide={[2, 3, 4, 5]}
            head={["AE", { label: "Q4 quota (line = 100%)", metric: "projectedAttainment" }, { label: "FY26 attainment", metric: "attainmentFy" }, { label: "What to work on", metric: "coaching" }, { label: "Win rate", metric: "winRate" }, "Activity vs peers"]}
            rows={rows.map((r) => [
              <span key="n">
                <Link className="text-link hover:underline" href={oneOnOne(r.repId, r.repName)}>{r.repName}</Link>{" "}
                <span className="text-xs text-ink-2">{r.segment}</span>
                <span className="block w-[150px] text-xs text-ink-2 sm:hidden">{r.todo}{r.score?.flags.includes("Loose qualification") ? "; overstated" : ""}. FY26 {pct(r.attainment)}</span>
              </span>,
              <span key="q">
                <AttBar value={r.score?.projectedAttainment} tone={r.score?.flags.includes("Loose qualification") ? "warn" : undefined} />
                
              </span>,
              pct(r.attainment),
              <span key="c" className={r.coach.tone === "good" ? "text-ink-2" : ""}>{r.todo}{r.score?.flags.includes("Loose qualification") && <span className="text-xs text-ink-2"> (forecast overstated)</span>}{r.next && <span className="text-xs text-ink-2"> ({usd(r.next.amount)})</span>}</span>,
              r.win?.closed ? <span key="w">{pct(r.win.winRate)}{r.small && <span className="text-xs text-ink-2"> (n={r.win.closed})</span>}</span> : "–",
              r.act?.vsPeers ? pct(r.act.vsPeers) : "–",
            ])}
          />
          <SourceNote>Click a name for that AE&apos;s 1:1 view. ✕ is under 75%, ! is under 97% or overstated.</SourceNote>
        </Section>

        <Section
          id="attainment"
          title={`A healthy team has 60–70% of AEs at quota; this one has ${pct(dist.atOrAbove / Math.max(1, dist.measured))}`}
          subtitle="60–70% is a planning benchmark. FY2026 bookings ÷ quota to date, using each AE's ramped quota. Then how quickly this year's hires got going."
          takeaway={`Do: raise win rates and pipeline before touching quota; the comp plan modeler shows how few AEs a lower quota helps. Ramped AEs book about ${usd(ramp.avgAnnualized)} a year each, ${ramp.productivity?.toFixed(1)}x their OTE. Owner: ${MANAGERS.RevOps} with the CRO, in the FY27 plan.`}
        >
          <div>
            <div>
              <h3 className="text-sm font-semibold">AEs by FY2026 attainment</h3>
              <CountBars label="Number of AEs in each attainment band" name="AEs" data={dist.bands.map((b) => ({ label: b.label, value: b.reps.length, names: b.reps }))} highlight="100%+" target={{ value: Math.ceil(dist.measured * 0.6), text: `Healthy: ${Math.ceil(dist.measured * 0.6)}+` }} />
            </div>
            <h3 className="mt-5 text-sm font-semibold">Hired this year</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {ramp.newHires.map((h) => (
                <li key={h.repName}><span className="font-medium">{h.repName}</span> started {shortDate(h.hireDate).split(",")[0]}: {h.daysToFirstSqo ? `first SQO in ${h.daysToFirstSqo} days` : "no SQO yet"}, {h.daysToFirstWin ? `first win in ${h.daysToFirstWin}` : "no win yet"}.</li>
              ))}
            </ul>
          </div>
        </Section>

        <Section
          id="sdrs"
          title={(low.heldRate ?? 1) < 0.7 ? `${low.repName}'s meetings are held only ${pct(low.heldRate)} of the time, against ${pct(othersRate)} for the rest` : `SDR meetings are held ${pct(othersRate)} of the time`}
          subtitle={`Meetings booked and held over the last ${ACTIVITY_WEEKS} full weeks. Red is under 65%.`}
          takeaway={`Do: pay SDRs on meetings held, not booked, and confirm each meeting the day before. Owner: ${MANAGERS.SDR} (SDR manager), from next month's plan.`}
        >
          <SimpleTable
            phoneHide={[2, 3]}
            head={["SDR", "Held rate (line = 75% goal)", "Booked", "Held"]}
            rows={sdrs.map((s) => [
              <span key="n" className="sm:inline-block sm:min-w-[200px]">{s.repName} <span className="text-xs text-ink-2">{s.segment}</span><span className="block text-xs text-ink-2 sm:hidden">{s.held} of {s.booked} held</span></span>,
              <CellBar key="h" value={s.heldRate ?? 0} max={1} target={0.75} tone={(s.heldRate ?? 0) < 0.65 ? "bad" : "neutral"} text={pct(s.heldRate)} />,
              s.booked,
              s.held,
            ])}
          />
        </Section>
      </div>
    </>
  );
}
