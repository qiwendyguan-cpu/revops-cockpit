import type { Metadata } from "next";
import Link from "next/link";
import { AttBar, CellBar, PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { attainmentDistribution, rampAndProductivity } from "@/lib/analysis";
import { repCoaching } from "@/lib/coach";
import { getDataset } from "@/lib/data";
import { pct, shortDate, usd } from "@/lib/format";
import { ACTIVITY_WEEKS, sdrMeetings } from "@/lib/growth";
import { dealsHref, oneOnOne } from "@/lib/links";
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
  const over = rows.filter((r) => r.score?.flags.includes("Loose qualification")).length;
  const first = rows.slice(0, 3).map((r) => r.repName.split(" ")[0]);

  return (
    <>
      <PageHeader title="Rep performance" lead="Who to coach first, and on what." />
      <div className="space-y-4">
        <Section
          id="aes"
          title={`Start with ${first[0]}, ${first[1]} and ${first[2]}; ${dist.atOrAbove} of ${dist.measured} AEs ${dist.atOrAbove === 1 ? "is" : "are"} at quota for the year`}
          subtitle={`Activity is the last ${ACTIVITY_WEEKS} weeks against same-segment peers.`}
          takeaway={`Do: cover these three in this week's 1:1s; the table gives each action. Owner: ${[...new Set(rows.slice(0, 3).map((r) => r.segment))].map((x) => `${MANAGERS[x]} (${x})`).join(", ")}.`}
        >
          <SimpleTable
            leftCols={[3]}
            groups={over > 0 ? { 0: "Forecast in doubt", [over]: "Furthest from Q4 quota first" } : undefined}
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
              <span key="c" className={r.coach.tone === "good" ? "text-ink-2" : ""}>{r.next ? <Link className="text-link hover:underline" href={`/deals/${r.next.oppId}`}>{r.todo}</Link> : r.coach.text === "Review recent losses" ? <Link className="text-link hover:underline" href={dealsHref({ owner: r.repId, status: "lost", type: "New Logo", title: `${r.repName}: lost deals` })}>{r.todo}</Link> : r.coach.tone === "good" ? r.todo : <Link className="text-link hover:underline" href={oneOnOne(r.repId, r.repName)}>{r.todo}</Link>}{r.score?.flags.includes("Loose qualification") && <> <Pill tone="warn">Forecast overstated</Pill></>}{r.next && <span className="text-xs text-ink-2"> ({usd(r.next.amount)})</span>}</span>,
              r.win?.closed ? <span key="w">{r.small ? <span className="text-ink-2">{pct(r.win.winRate)}</span> : pct(r.win.winRate)} <span className="text-xs text-ink-2">of {r.win.closed}</span></span> : "–",
              r.act?.vsPeers ? pct(r.act.vsPeers) : "–",
            ])}
          />
          <SourceNote>Click a name for that AE&apos;s 1:1 view. ✕ is under 75%, ! is under 97%.</SourceNote>
        </Section>

        <Section
          id="attainment"
          title={`A healthy team has 60–70% of AEs at quota; this one has ${pct(dist.atOrAbove / Math.max(1, dist.measured))}`}
          subtitle="60–70% is a planning benchmark. FY2026 bookings ÷ quota to date, using each AE's ramped quota."
          takeaway={`Do: raise win rates and pipeline before touching quota; the comp plan modeler shows how few AEs a lower quota helps. Owner: ${MANAGERS.RevOps} with the CRO, in the FY27 plan.`}
        >
          <div>
            <div>
              <h3 className="text-sm font-semibold">AEs by FY2026 attainment, one block each</h3>
              <div className="mt-3 grid grid-cols-4 gap-x-2 text-center text-xs sm:gap-x-6">
                {dist.bands.map((b, k) => {
                  const top = k === dist.bands.length - 1;
                  const healthy = Math.ceil(dist.measured * 0.6);
                  return (
                    <div key={b.label} className="flex flex-col justify-end">
                      <div className="flex flex-col justify-end gap-1 border-b border-[#c2c2c2] pb-1">
                        {top && b.reps.length < healthy && <p className="text-ink-2">Healthy: {healthy}+</p>}
                        {top && Array.from({ length: Math.max(0, healthy - b.reps.length) }, (_, x) => <span key={x} aria-hidden className="h-6 rounded-sm border border-dashed border-[#8b9bb0]" />)}
                        {b.reps.map((n) => (
                          <span key={n} className={`h-6 truncate rounded-sm px-1 leading-6 ${top ? "bg-[#3f4d63] font-medium text-white" : "bg-[#dfe4eb]"}`}><span className="sm:hidden">{n.split(" ")[0]}</span><span className="hidden sm:inline">{n}</span></span>
                        ))}
                      </div>
                      <p className="mt-1 min-h-8 sm:min-h-0"><span className="font-semibold">{b.reps.length}</span> <span className="text-ink-2">at {b.label.replace("Under", "under")}</span></p>
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="mt-4 text-sm"><span className="font-medium">Productivity: </span>ramped AEs book about {usd(ramp.avgAnnualized)} a year each, {ramp.productivity?.toFixed(1)}x their OTE.</p>
            <h3 className="mt-6 text-sm font-semibold">Hired this year</h3>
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
          takeaway={`Do: review ${low.repName.split(" ")[0]}'s no-shows this week, and confirm each meeting the day before. For the FY27 plan, propose paying SDRs on meetings held. Owner: ${MANAGERS.SDR} (SDR manager).`}
        >
          <SimpleTable
            phoneHide={[2, 3]}
            head={["SDR", "Held rate (line = 75% goal)", "Booked", "Held"]}
            rows={sdrs.map((s) => [
              <span key="n" className="sm:inline-block sm:min-w-[200px]">{s.repName} <span className="text-xs text-ink-2">{s.segment}</span><span className="block text-xs text-ink-2 sm:hidden">{s.held} of {s.booked} held</span></span>,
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
