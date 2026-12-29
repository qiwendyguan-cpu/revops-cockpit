import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FunnelArrows, type FunnelGroup } from "@/components/FunnelArrows";
import { CellBar, PageHeader, Pill, Section, SimpleTable, SourceNote, ZeroBar } from "@/components/ui";
import { StackedBars } from "@/components/charts";
import { dealSizeAndCycle, fullFunnel, lossReasons, pipelineCreatedByWeek, velocity } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { applyDealFilters } from "@/lib/dealQuery";
import { funnelBySource, SEGMENTS, stageFunnel, stageShort } from "@/lib/metrics";
import { RULES } from "@/lib/risks";
import { MANAGERS, managerOf } from "@/lib/team";

export const metadata: Metadata = { title: "Funnel & velocity" };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

const signedPts = (v: number) => `${Math.round(v * 100) < 0 ? "−" : "+"}${Math.abs(Math.round(v * 100))} pts`;

export default async function FunnelPage() {
  const ds = await getDataset();
  const bySource = fullFunnel(ds, "source");
  const bySegment = fullFunnel(ds, "segment");
  const src = bySource.filter((r) => r.key !== "Total");
  const best = [...src].sort((a, b) => (b.leadToWon ?? 0) - (a.leadToWon ?? 0))[0];
  const rest = src.filter((r) => r.key !== best.key);
  const partnerShare = funnelBySource(ds).find((x) => x.source === best.key)?.shareOfNewLogoOpps ?? 0;
  const all = stageFunnel(ds);
  const segFunnels = SEGMENTS.map((s) => ({ s, f: stageFunnel(ds, (o) => o.segment === s) }));
  const worst = all.steps.reduce((a, b) => ((b.rate ?? 1) < (a.rate ?? 1) ? b : a));
  const reasons = lossReasons(ds, worst.stage);
  const sizes = dealSizeAndCycle(ds);
  const weeks = pipelineCreatedByWeek(ds, 13);
  const weekTotal = (r: Record<string, string | number>) => SEGMENTS.reduce((a, k) => a + Number(r[k]), 0);
  const recent = avg(weeks.slice(-4).map(weekTotal));
  const before = avg(weeks.slice(0, -4).map(weekTotal));
  const created = SEGMENTS.map((s) => {
    const now = avg(weeks.slice(-4).map((x) => Number(x[s])));
    const prior = avg(weeks.slice(0, -4).map((x) => Number(x[s])));
    return { s, now, prior, change: prior ? now / prior - 1 : null };
  });
  const falling = created.filter((c) => (c.change ?? 0) < -0.1);
  const vel = velocity(ds);
  const stale = { flag: "stale" as const, status: "open" as const, type: "New Logo" as const };
  const staleIds = applyDealFilters(ds, stale).map((o) => o.oppId);
  const stuck = staleIds.length;
  const smb = vel.find((v) => v.segment === "SMB")!;
  const ent = vel.find((v) => v.segment === "ENT")!;

  const stuckLink = (stage: string) => {
    const n = applyDealFilters(ds, { ...stale, stage }).length;
    return n ? <Link key="s" className="num-link" href={dealsHref({ ...stale, stage, title: `${n} stale deals in ${stageShort(stage)}` })}>{n}</Link> : "0";
  };
  // Linked only when the list opens on exactly the deals counted.
  const lostLink = (stage: string, n: number) => {
    const f = { lostAt: stage, status: "lost" as const, type: "New Logo" as const, sqo: "1" as const };
    return n && applyDealFilters(ds, f).length === n ? <Link className="num-link" href={dealsHref({ ...f, title: `${n} deals lost at ${stageShort(stage)}` })}>{n}</Link> : n;
  };
  const managers = SEGMENTS.map((s) => `${MANAGERS[s]} (${s})`).join(", ");

  const toGroup = (r: (typeof bySource)[number], by?: "source" | "segment"): FunnelGroup => ({
    ...r,
    by,
    listHref: dealsHref({ ...(by ? { [by]: r.key } : {}), type: "New Logo", title: `${r.key} new-logo deals` }),
    key: r.key === "Total" ? "All" : r.key,
    href: dealsHref({ ...(by ? { [by]: r.key } : {}), type: "New Logo", status: "won", title: `${r.key === "Total" ? "All" : r.key} new-logo deals won` }),
  });
  const groups: FunnelGroup[] = [
    toGroup(bySource.at(-1)!),
    ...bySource.slice(0, -1).map((r) => toGroup(r, "source")),
    ...bySegment.slice(0, -1).map((r) => toGroup(r, "segment")),
  ];
  return (
    <>
      <PageHeader title="Funnel & velocity" lead="Where deals are won, lost and stale. New-logo leads created Nov 2025 – Nov 2026." />
      <div className="space-y-4">
        <Section
          id="funnel"
          title={`${best.key} leads become wins at ${pct(best.leadToWon, 1)}, against ${rest.map((r) => `${pct(r.leadToWon, 1)} ${r.key.toLowerCase()}`).join(" and ")}`}
          subtitle="From lead to won deal. Recent leads may still close. Arrow size is not to scale."
          takeaway={`Do: set a ${best.key.toLowerCase()}-sourced target in the FY27 plan of ${RULES.partner.targetShare * 100}% of new-logo opportunities; today it is ${pct(partnerShare)}. ${best.key} sources bring ${pct(src.find((r) => r.key === best.key)!.leads / bySource.at(-1)!.leads)} of leads but convert best at every step. Owner: ${MANAGERS.Partnerships}, in FY27 planning (December).`}
        >
          <Suspense fallback={<p className="text-sm text-ink-2">Loading funnel…</p>}>
            <FunnelArrows groups={groups} best={best.key} />
          </Suspense>
        </Section>

        <Section
          id="created"
          title={`Pipeline creation: ${[...created].sort((a, b) => (a.change ?? 0) - (b.change ?? 0)).map((c) => `${c.s} ${(c.change ?? 0) >= 0 ? "rose" : "fell"} ${pct(Math.abs(c.change ?? 0))}`).join(", ")}`}
          subtitle={`${usd(recent)} a week in total over the last 4 weeks, ${recent >= before ? "up" : "down"} ${pct(Math.abs(recent / Math.max(1, before) - 1))} on the 9 weeks before. Dashed lines are the two averages; the last 4 weeks are shaded.`}
          takeaway={falling.length ? `Do: set weekly outbound and partner targets that bring ${falling.map((c) => `${c.s} back to ${usd(c.prior)}`).join(" and ")} a week. Owner: ${falling.map((c) => managerOf(c.s)).join(" and ")} with Ben Carter (SDRs), by the next weekly review.` : undefined}
        >
          {/* One chart per segment on a shared axis, so the segment that fell is visible */}
          <div className="grid gap-x-6 gap-y-5 lg:grid-cols-3">
            {created.map((c) => (
              <div key={c.s}>
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {c.s}
                  {c.change !== null && <Pill tone={c.change >= 0 ? "good" : c.change >= -0.3 ? "warn" : "bad"}>{`${c.change >= 0 ? "+" : "−"}${pct(Math.abs(c.change))}`}</Pill>}
                  <span className="ml-auto text-xs font-normal text-ink-2">{usd(c.prior)} → <strong className="font-semibold text-ink">{usd(c.now)}</strong> a week</span>
                </h3>
                <StackedBars
                  label={`${c.s} new-logo pipeline created per week: ${usd(c.prior)} a week before, ${usd(c.now)} in the last 4 weeks`}
                  height={190}
                  legend={false}
                  max={Math.max(...weeks.flatMap((x) => SEGMENTS.map((k) => Number(x[k]))))}
                  averages={[
                    { from: String(weeks[0].label), to: String(weeks[8].label), y: c.prior, name: "9 weeks before" },
                    { from: String(weeks[9].label), to: String(weeks[12].label), y: c.now, name: "Last 4 weeks", shade: true },
                  ]}
                  data={weeks}
                  keys={[{ key: c.s, name: c.s, color: "#6f7f96" }]}
                />
              </div>
            ))}
          </div>
        </Section>

        <Section
          id="stages"
          title={`${stageShort(worst.stage)} has the lowest pass rate: ${pct(worst.rate)} of deals move on`}
          subtitle={`${all.deals} closed new-logo SQOs.`}
          takeaway={`Do: agree written success criteria before a deal enters ${stageShort(worst.stage)}, covering the top reasons deals die there (${reasons.slice(0, 3).map((r) => r.reason.toLowerCase()).join(", ")}). Owner: ${managers}, from the next deal review.`}
        >
          <SimpleTable
            phoneHide={[2, 3, 4, 5, 6]}
            head={["Stage", `Move on (line = ${pct(avg(all.steps.map((x) => x.rate ?? 0)))} avg)`, ...SEGMENTS.map((s) => `${s}`), "Lost here", "Stale now"]}
            rows={all.steps.map((st, k) => [
              <span key="n">
                {stageShort(st.stage)}
                <span className="block text-xs text-ink-2 sm:hidden [&_a]:!min-w-0">{st.lostHere} lost, {stuckLink(st.stage)} stale now</span>
                {(() => {
                  const low = segFunnels.filter(({ f }) => f.steps[k].rate === Math.min(...f.steps.map((x) => x.rate ?? 1)));
                  return low.length > 0 && <span className="block w-[150px] text-xs text-ink-2 sm:hidden">Lowest for {low.map(({ s, f }) => `${s} ${pct(f.steps[k].rate)}`).join(", ")}</span>;
                })()}
              </span>,
              <ZeroBar key="b" value={(st.rate ?? 0) - avg(all.steps.map((x) => x.rate ?? 0))} max={0.08} text={<>{pct(st.rate)} <span className="text-xs font-normal text-ink-2">({signedPts((st.rate ?? 0) - avg(all.steps.map((x) => x.rate ?? 0)))})</span></>} strong={st === worst} />,
              ...segFunnels.map(({ s, f }) => <span key={s} className={f.steps[k].rate === Math.min(...f.steps.map((x) => x.rate ?? 1)) ? "rounded bg-black/[.07] px-1.5 py-0.5 font-medium" : ""}>{pct(f.steps[k].rate)}</span>),
              lostLink(st.stage, st.lostHere),
              stuckLink(st.stage),
            ])}
          />
          <SourceNote><span className="hidden sm:inline">Shaded = lowest in its segment. </span>Bars run to 8 points either side of the average.</SourceNote>
          <h3 className="mt-6 text-sm font-semibold">Why {reasons.reduce((a, r) => a + r.deals, 0)} deals were lost at {stageShort(worst.stage)}</h3>
          <ul className="mt-2 grid gap-x-10 text-sm sm:grid-cols-2">
            {reasons.map((r) => (
              <li key={r.reason} className="flex items-center justify-between gap-3 border-b border-black/5 py-1"><Link className="hit text-link hover:underline" href={dealsHref({ ids: r.ids, title: `Lost at ${stageShort(worst.stage)}: ${r.reason}` })}>{r.reason}</Link><CellBar value={r.deals} max={reasons[0].deals} text={r.deals} /></li>
            ))}
          </ul>
        </Section>

        <Section
          id="velocity"
          title={`Enterprise takes ${ent.leadToClose} days from lead to close, ${((ent.leadToClose ?? 0) / Math.max(1, smb.leadToClose ?? 1)).toFixed(1)}x SMB; ${stuck} open deals have sat in their stage longer than usual`}
          subtitle={<>Median days per step for won new-logo deals, from first touch to signature. <Link className="text-link hover:underline" href={dealsHref({ ids: staleIds, title: `${stuck} stale deals` })}>See the {stuck} stale deals →</Link></>}
          takeaway={`Do: clear the ${stuck} stale deals by the next forecast call: a dated next step, or close them out. Owner: ${managers}.`}
        >
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold">Days per step and deal size (won deals)</h3>
              <SimpleTable
                phoneHide={[2, 3, 4]}
                head={["Segment", "Lead → close, days", "Lead → SQO, days", { label: "SQO → close, days", metric: "velocityDays" as const }, { label: "Avg. deal", metric: "avgDeal" as const }, "Stale now"]}
                rows={vel.map((v) => [v.segment, <CellBar key="t" value={v.leadToClose ?? 0} max={140} text={`${v.leadToClose ?? "–"}`} />, v.leadToSql !== null && v.sqlToSqo !== null ? v.leadToSql + v.sqlToSqo : "–", v.sqoToClose ?? "–", usd(sizes.find((d) => d.segment === v.segment)?.avgDeal ?? null), (() => { const n = applyDealFilters(ds, { ...stale, segment: v.segment }).length; return n ? <Link key="st" className="num-link" href={dealsHref({ ...stale, segment: v.segment, title: `Stale ${v.segment} deals` })}>{n}</Link> : 0; })()])}
              />
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}
