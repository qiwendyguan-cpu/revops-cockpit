import { ChevronDown } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ShareSummary } from "@/components/ShareSummary";
import { InfoTip, Pill } from "@/components/ui";
import { arrBridge, churnRisk, efficiencyAverage, efficiencyByQuarter, retentionSummary } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { dealQuality } from "@/lib/dataQuality";
import type { MetricKey } from "@/lib/definitions";
import { pct, ratioX, shortDate, usd } from "@/lib/format";
import { slippedDeals } from "@/lib/history";
import { dealsHref } from "@/lib/links";
import { conversion, COVERAGE_TARGET, CURRENT_QUARTER, quarterOf, segmentCoverage } from "@/lib/metrics";
import { templateNarrative } from "@/lib/narrative";
import { CALL_DATE, type Risk } from "@/lib/risks";
import { buildWbr } from "@/lib/wbr";

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
/** "Grace Liu (ENT manager)" → "Grace Liu". */
const who = (owner: string) => owner.replace(/ \([^)]*\)/g, "");
const first = (name: string) => name.split(" ")[0];

interface Box { metric: MetricKey; label: string; value: string; note: string; /** Said only when the number misses its target. */ miss?: string; href: string }

/** A titled row of metric boxes. The whole box opens the page behind the number. */
function Boxes({ id, title, note, boxes }: { id: string; title: string; note?: string; boxes: Box[] }) {
  return (
    <section aria-labelledby={id} className="mt-7">
      <h2 id={id} className="text-[16px] font-semibold">{title}{note && <span className="font-normal text-ink-2"> · {note}</span>}</h2>
      <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {boxes.map((b) => (
          <li key={b.label} className="relative flex flex-col rounded-xl border border-[#e4e6ea] bg-white p-4 hover:border-[#b9c0cb]">
            <div className="flex items-center justify-between gap-1 text-sm text-ink-2">
              <Link href={b.href} aria-label={`${b.label}: ${b.value}, ${b.note}${b.miss ? `. ${b.miss}` : ""}`} className="after:absolute after:inset-0 after:rounded-xl">{b.label}</Link>
              <span className="relative z-10"><InfoTip metric={b.metric} /></span>
            </div>
            <p className="tabular mt-2 text-[24px] font-semibold leading-tight tracking-tight sm:text-[28px]">{b.value}</p>
            <p className="mt-1 text-xs text-ink-2">{b.note}</p>
            {b.miss && <p className="mt-2 text-xs"><Pill tone="warn">{b.miss}</Pill></p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One line of the week's list: everything past the title opens on click. */
function Row({ rank, amount, title, owner, due, children }: { rank: number; amount: number; title: string; owner: string; due: string; children: ReactNode }) {
  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[1.25rem_4rem_1fr_1rem] items-center gap-x-3 px-4 py-3 hover:bg-[#f6f7f9] sm:grid-cols-[1.25rem_4.5rem_1fr_auto_1rem] sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="tabular text-sm text-ink-2">{rank}</span>
          <span className="tabular text-[16px] font-semibold">{usd(amount)}</span>
          <span className="text-[15px] font-medium">{title}</span>
          <span className="text-sm text-ink-2 max-sm:col-start-3 max-sm:row-start-2">{owner} · {due}</span>
          <ChevronDown aria-hidden className="h-4 w-4 text-ink-2 group-open:rotate-180 max-sm:col-start-4 max-sm:row-start-1" />
        </summary>
        <div className="space-y-2 px-4 pb-4 text-sm sm:pl-[8.5rem] sm:pr-12">{children}</div>
      </details>
    </li>
  );
}

function RiskDetail({ r }: { r: Pick<Risk, "why" | "action" | "impactLabel" | "rule" | "evidenceHref" | "evidenceLabel" | "cta"> }) {
  return (
    <>
      <p>{r.why}.</p>
      <p><span className="font-medium">Do: </span>{r.action}.</p>
      <p className="text-xs text-ink-2">{r.impactLabel}. {r.rule}</p>
      <Link href={r.evidenceHref} aria-label={`${r.cta}: ${r.evidenceLabel}`} className="hit font-medium text-link hover:underline">{r.cta} →</Link>
    </>
  );
}

export default async function Home() {
  const ds = await getDataset();
  const w = buildWbr(ds);
  const structural = w.risks.filter((r) => r.horizon === "structural");

  // The fewest uncommitted Q4 deals that would lift the forecast to quota: the forecast already counts each at its segment's win rate.
  const segs = segmentCoverage(ds);
  const uncommitted = ds.opportunities
    .filter((o) => o.type === "New Logo" && o.isSqo && !o.isClosed && o.forecastCategory !== "Commit" && quarterOf(o.closeDate) === CURRENT_QUARTER)
    .sort((a, b) => b.amount - a.amount);
  const closers: typeof uncommitted = [];
  let lift = 0;
  for (const o of uncommitted) {
    if (lift >= w.shortfall) break;
    lift += o.amount * (1 - 1 / (segs.find((s) => s.segment === o.segment)?.requiredCoverage ?? 3));
    closers.push(o);
  }
  const unready = closers.filter((o) => { const q = dealQuality(o); return q.ok / Math.max(1, q.required.length) <= 0.5; });

  // The amount that left the quarter, at last week's value as on the pipeline chart.
  const slippedOut = w.waterfall.steps.find((s) => s.step === "Slipped out")?.amount ?? 0;
  const repName = (id: string) => first(ds.reps.find((r) => r.repId === id)?.repName ?? "the AE");

  // Every row shows the amount it is ranked by.
  const rows = w.risks
    .filter((r) => r.horizon === "quarter")
    .map((r) => {
      const id = r.id.slice(r.id.indexOf("-") + 1);
      return {
        key: r.id,
        amount: r.id === "slipped" ? slippedOut : r.impact,
        title: r.id === "slipped" ? "Get dates on the deals that slipped" : r.id.startsWith("coverage-") ? `Rescue the late-stage ${id} deals` : r.id.startsWith("loose-") ? `Re-qualify ${repName(id)}'s pipeline` : r.title,
        owner: who(r.owner),
        due: r.timing.slice(0, 3),
        detail: <RiskDetail r={r} />,
      };
    });
  if (closers.length) {
    rows.push({
      key: "closers",
      amount: closers.reduce((a, o) => a + o.amount, 0),
      title: closers.length === 1 ? "Close the biggest deal outside Commit" : `Close the ${closers.length} biggest deals outside Commit`,
      owner: [...new Set(closers.map((o) => first(o.ownerName)))].join(", "),
      due: weekday(CALL_DATE),
      detail: (
        <>
          <p>{lift >= w.shortfall ? "Together they would cover the gap" : "Together they would cover part of the gap"}{unready.length ? `, but ${unready.length} need${unready.length === 1 ? "s" : ""} qualifying first` : ""}.</p>
          <ul className="divide-y divide-black/5">
            {closers.map((o) => {
              const gap = dealQuality(o).fields.find((x) => x.status !== "ok")?.field;
              return (
                <li key={o.oppId} className="flex flex-wrap items-center gap-x-2 py-1.5">
                  <Link href={`/deals/${o.oppId}`} className="hit font-medium text-link hover:underline">{o.accountName}</Link>
                  <span className="text-ink-2">{first(o.ownerName)}, closes {shortDate(o.closeDate).split(",")[0]}</span>
                  <span className="ml-auto text-xs">{unready.includes(o) ? <Pill tone="warn">Qualify first</Pill> : <span className="text-ink-2">{gap ? `Confirm ${gap}` : "Get a dated next step"}</span>}</span>
                </li>
              );
            })}
          </ul>
          <Link href={dealsHref({ ids: closers.map((o) => o.oppId), title: `The ${closers.length} deals that would close the Q4 gap` })} className="hit font-medium text-link hover:underline">See the deals →</Link>
        </>
      ),
    });
  }
  rows.sort((a, b) => b.amount - a.amount);

  // The segment the coverage rule flags, or the one adding least.
  const flagged = w.risks.find((r) => r.id.startsWith("coverage-"))?.id.slice("coverage-".length);
  const slow = w.segments.find((s) => s.segment === flagged) ?? [...w.segments].sort((a, b) => a.pace.runRate - b.pace.runRate)[0];
  const slippedCount = slippedDeals(ds).filter((s) => s.leftQuarter).length;
  const bridge = arrBridge(ds);
  const kept = retentionSummary(ds);
  const thisQuarter = efficiencyByQuarter(ds).find((e) => e.partial);
  const eff = efficiencyAverage(ds);
  const renewals = churnRisk(ds).accounts;
  const closedSqos = conversion(ds.opportunities.filter((o) => o.type === "New Logo"));

  const pipelineBoxes: Box[] = [
    { metric: "won", label: "Closed won", value: `+${usd(w.won.now - w.won.prev)}`, note: `${usd(w.won.now)} this quarter`, href: "/pipeline?step=Won#waterfall" },
    { metric: "slipped", label: "Slipped out of Q4", value: `−${usd(slippedOut)}`, note: `${slippedCount} deals`, href: dealsHref({ slipped: "1", type: "New Logo", title: "Deals that slipped out of Q4 this week" }) },
    { metric: "createdPerWeek", label: `New ${slow.segment} pipeline`, value: usd(slow.pace.runRate), note: slow.pace.runRate < 1 ? "none for Q4 in four weeks" : "a week for Q4, over four weeks", href: "/pipeline#coverage" },
    { metric: "coverage", label: "Pipeline coverage", value: ratioX(w.coverage.now), note: `${ratioX(w.coverage.prev)} last week`, miss: (w.coverage.now ?? COVERAGE_TARGET) < COVERAGE_TARGET ? `Below ${COVERAGE_TARGET}x target` : undefined, href: "/pipeline#coverage" },
  ];
  const arrBoxes: Box[] = [
    { metric: "arr", label: "Total ARR", value: usd(bridge.today), note: `${usd(bridge.start)} a year ago`, href: "/analysis/retention#bridge" },
    { metric: "netNewArr", label: "Net new ARR", value: `+${usd(thisQuarter?.net ?? 0)}`, note: "this quarter so far", href: "/analysis/retention#bridge" },
    { metric: "nrr", label: "Net retention", value: pct(kept.nrr), note: "over 12 months", href: "/analysis/retention#bridge" },
    { metric: "grr", label: "Gross retention", value: pct(kept.grr), note: "over 12 months", miss: (kept.grr ?? 1) < 0.9 ? "Below 90% goal" : undefined, href: "/analysis/retention#bridge" },
  ];
  const efficiencyBoxes: Box[] = [
    { metric: "winRate", label: "Win rate", value: pct(closedSqos.winRate), note: "of qualified deals", href: "/analysis/funnel#stages" },
    { metric: "cacPayback", label: "CAC payback", value: `${Math.round(eff.cacPaybackMonths)} months`, note: "Q1–Q3 average", miss: eff.cacPaybackMonths > 18 ? "Over 18-month goal" : undefined, href: "/analysis/retention#spend" },
    { metric: "magicNumber", label: "Magic number", value: eff.magicNumber.toFixed(2), note: "Q1–Q3 average", miss: eff.magicNumber < 0.75 ? "Below 0.75 aim" : undefined, href: "/analysis/retention#spend" },
    { metric: "churnRisk", label: "Renewals at risk", value: usd(renewals.reduce((a, r) => a + r.arrNow, 0)), note: `${renewals.length} customers, next 180 days`, href: "/analysis/retention#churn-risk" },
  ];

  const max = Math.max(w.quota, w.forecast.value, w.commit.now);
  const at = (v: number) => `${(v / max) * 100}%`;
  const marks = [
    { label: "Won", value: w.won.now, color: "#3f4d63" },
    { label: "Commit", value: w.commit.now, color: "#8b9bb0" },
    { label: "Forecast", value: w.forecast.value, color: "#c3ccd9" },
  ];
  const minor: Record<string, string> = { junk: "placeholder data", partner: "partner target" };
  const minorName = (id: string) => minor[id] ?? (id.startsWith("ramp-") ? `${repName(id.slice(5))}'s ramp` : id);

  return (
    <>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[20px] font-semibold leading-snug tracking-tight">
          Weekly business review <span className="font-normal text-ink-2 max-sm:block max-sm:text-sm"><span aria-hidden className="max-sm:hidden">· </span>{w.quarter} · week {w.week} of 13</span>
        </h1>
        <ShareSummary wbr={w} fallback={templateNarrative(w)} />
      </header>

      {/* 1. The answer: the only raised card on the page */}
      <section aria-labelledby="verdict" className="rounded-xl border border-[#e4e6ea] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6">
        <h2 id="verdict" className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-[44px] font-semibold leading-none tracking-tight sm:text-[52px]">{usd(w.forecast.value)}</span>
          <span className="text-[16px] font-normal text-ink-2">forecast vs {usd(w.quota)} quota</span>
        </h2>
        <p className="mt-3 text-[16px]">
          {w.shortfall > 0 ? `We land ${usd(w.shortfall)} short.${w.forecast.high < w.quota ? " Even the high end of the range misses." : ""}` : "We land at or above quota."}
        </p>
        <div role="img" aria-label={`Won ${usd(w.won.now)}, commit ${usd(w.commit.now)}, forecast ${usd(w.forecast.value)}, quota ${usd(w.quota)}`} className="relative mt-5 h-3 rounded-sm bg-black/[.06]">
          {[...marks].sort((a, b) => b.value - a.value).map((m) => (
            <span key={m.label} className="absolute inset-y-0 left-0 rounded-sm" style={{ width: at(m.value), background: m.color }} />
          ))}
          <span className="absolute -inset-y-1 w-0.5 -translate-x-full bg-ink" style={{ left: at(w.quota) }} />
        </div>
        <div className="tabular mt-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs text-ink-2">
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {marks.map((m) => (
              <li key={m.label} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: m.color }} />{m.label} {usd(m.value)}</li>
            ))}
          </ul>
          <span>Quota {usd(w.quota)}</span>
        </div>
        <Link href="/pipeline#forecast" className="hit mt-3 text-sm font-medium text-link hover:underline">How we get there →</Link>
      </section>

      {/* 2. What moved, then the size and health of the base */}
      <Boxes id="moved" title="Pipeline" note="since last week" boxes={pipelineBoxes} />
      <Boxes id="arr" title="ARR and retention" boxes={arrBoxes} />

      {/* 3. What to do, in one list */}
      <section aria-labelledby="week" className="mt-8">
        <h2 id="week" className="text-[16px] font-semibold">This week <span className="font-normal text-ink-2">· ranked by impact</span></h2>
        <ol className="mt-3 divide-y divide-[#e4e6ea] overflow-hidden rounded-lg border border-[#e4e6ea] bg-white">
          {rows.map(({ key, detail, ...r }, k) => <Row key={key} rank={k + 1} {...r}>{detail}</Row>)}
        </ol>
        {structural.length > 0 && (
          <details className="group mt-3 rounded-lg border border-[#e4e6ea] bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm text-ink-2 hover:bg-[#f6f7f9] sm:px-5 [&::-webkit-details-marker]:hidden">
              <span>{structural.length} lower-priority item{structural.length === 1 ? "" : "s"}: {structural.map((r) => minorName(r.id)).join(", ")}</span>
              <ChevronDown aria-hidden className="ml-auto h-4 w-4 shrink-0 group-open:rotate-180" />
            </summary>
            <ul className="divide-y divide-[#e4e6ea] border-t border-[#e4e6ea] px-4 sm:px-5">
              {structural.map((r) => (
                <li key={r.id} className="space-y-1 py-3 text-sm">
                  <p className="font-medium">{r.title}</p>
                  <p><span className="font-medium">Do: </span>{r.action}.</p>
                  <p className="text-xs text-ink-2">{r.owner} · {r.timing}</p>
                  <Link href={r.evidenceHref} aria-label={`${r.cta}: ${r.evidenceLabel}`} className="hit font-medium text-link hover:underline">{r.cta} →</Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* 4. Slower measures, after the week's work */}
      <Boxes id="efficiency" title="Efficiency and renewals" boxes={efficiencyBoxes} />
    </>
  );
}
