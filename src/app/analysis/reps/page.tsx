import { stageAgeP75 } from "@/lib/risks";
import { dealQuality } from "@/lib/dataQuality";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RepPicker, type RepPlan } from "@/components/RepPicker";
import { PageHeader } from "@/components/ui";
import { repCoaching } from "@/lib/coach";
import { CURRENT_QUARTER, daysBetween, quarterOf, SNAPSHOT, repScorecard, stageShort } from "@/lib/metrics";
import { attainmentDrivers } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { sdrMeetings } from "@/lib/growth";
import { dealsHref, oneOnOne } from "@/lib/links";
import { MANAGERS } from "@/lib/team";

export const metadata: Metadata = { title: "Rep performance" };

type Driver = ReturnType<typeof attainmentDrivers>[number];

export default async function RepsPage() {
  const ds = await getDataset();
  const sdrs = [...sdrMeetings(ds)].sort((a, b) => (a.heldRate ?? 1) - (b.heldRate ?? 1));
  const worst = sdrs[0];
  const others = sdrs.slice(1);
  const othersRate = others.reduce((a, s) => a + s.held, 0) / Math.max(1, others.reduce((a, s) => a + s.booked, 0));
  const drivers = [...attainmentDrivers(ds)].sort((a, b) => b.short - a.short);
  // Eight weeks of new opportunities is a small count, so only a clear miss is called one.
  const now8 = (d: Driver) => Math.round(d.sqosNow * 8);
  const need8 = (d: Driver) => Math.ceil(d.sqosNeeded * 8);
  const list = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");
  const coached = new Map(repCoaching(ds).map((r) => [r.repId, r]));
  const q4 = new Map(repScorecard(ds).map((r) => [r.repId, r]));
  const usual = stageAgeP75(ds);
  const plans: RepPlan[] = drivers.map((d) => {
    const c = coached.get(d.repId)!;
    const open = ds.opportunities.filter((o) => o.ownerId === d.repId && o.type === "New Logo" && !o.isClosed && o.isSqo && quarterOf(o.closeDate) === CURRENT_QUARTER).sort((a, b) => a.closeDate.localeCompare(b.closeDate));
    const q = q4.get(d.repId)!;
    const forecast = q.projectedAttainment;
    const rate = q.openPipeline ? (q.winRateForecast - q.won) / q.openPipeline : 0;
    let left = q.quota - q.won;
    const takes = open.map((o) => o.amount).sort((a, b) => b - a).findIndex((v) => (left -= v) <= 0) + 1;
    return {
      id: d.repId, name: d.repName, segment: d.segment, attainment: d.attainment, q4: forecast, short: d.won - d.quota, closed: d.closed,
      parts: d.dollars ? { volume: { value: d.dollars.volume, own: String(d.closed), ref: `quota needs ${Math.round(d.needed)}` }, win: { value: d.dollars.win, own: pct(d.winRate), ref: `${d.segment} ${pct(d.segWin)}` }, size: { value: d.dollars.size, own: usd(d.deal ?? 0), ref: `${d.segment} ${usd(d.segDeal)}` } } : null,
      now: now8(d), need: need8(d), action: c.todo, ask: c.coach.ask.replace("deals below", "deals above"), href: oneOnOne(d.repId, d.repName),
      land: { quota: q.quota, won: q.won, commit: (q.commit - q.won) * rate, other: (q.openPipeline - (q.commit - q.won)) * rate }, takes: takes || null,
      openCount: open.length, openArr: open.reduce((a, o) => a + o.amount, 0),
      rate, deals: open.map((o) => ({ id: o.oppId, name: o.accountName, stage: stageShort(o.stage), close: o.closeDate, amount: o.amount, category: o.forecastCategory, risks: [o.closeDatePushes ? `pushed ${o.closeDatePushes}x` : "", o.stageEnteredDate && daysBetween(o.stageEnteredDate, SNAPSHOT) > (usual[o.stage] ?? 30) ? `${daysBetween(o.stageEnteredDate, SNAPSHOT)} days in stage, usually ${usual[o.stage] ?? 30}` : "", (() => { const q = dealQuality(o); return q.ok < q.required.length ? `${q.required.length - q.ok} of ${q.required.length} MEDDPICC gaps` : ""; })()].filter(Boolean) })),
      lostHref: d.main === "win" ? dealsHref({ owner: d.repId, status: "lost", type: "New Logo", title: `${d.repName}: lost deals` }) : null,
    };
  });

  return (
    <>
      <PageHeader title="Rep performance" lead="Who to coach first, and on what." />
      <div id="attainment" className="scroll-mt-20 space-y-4">
        <Suspense fallback={<p className="text-sm text-ink-2">Loading AEs…</p>}>
          <RepPicker reps={plans} subtitle="Forecast = closed plus open Q4 deals at the segment's win rate, over the Q4 quota. To reach quota = how many of the AE's largest open deals must close. The yearly gap runs from January against each AE's quota so far, lowered while an AE ramps, and splits exactly into three: deals decided, against the number quota needs, and win rate and deal size, each against the segment's average this year. Opportunities needed = a full quota at the AE's own win rate, or the segment's when there are under 15 closed deals. Slip = closes after December 31, so it counts for nothing in Q4. Chance of quota = the odds that enough open Q4 deals close, each at the segment's win rate and independent of the others.">
            <p id="sdrs" className="mt-6 scroll-mt-20 border-t border-[#e4e6ea] pt-4 text-sm"><span className="font-medium">Where new deals leak: </span>{worst.repName}&apos;s SDR meetings are held {pct(worst.heldRate)} of the time ({worst.held} of {worst.booked}), against {pct(othersRate)} for {list(others.map((x) => x.repName))}. {MANAGERS.SDR} reviews the no-shows this week and has each meeting confirmed the day before.</p>
          </RepPicker>
        </Suspense>

      </div>
    </>
  );
}
