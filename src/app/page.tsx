import { ChevronDown } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ShareSummary } from "@/components/ShareSummary";
import { DealFlagList, flagTone } from "@/components/DealFlagList";
import { InfoTip, Pill } from "@/components/ui";
import { arrBridge, churnRisk, efficiencyAverage, efficiencyByQuarter, retentionSummary } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import type { Opportunity } from "@/lib/dataset";
import { applyDealFilters, weaklyQualified } from "@/lib/dealQuery";
import type { MetricKey } from "@/lib/definitions";
import { pct, ratioX, shortDate, usd } from "@/lib/format";
import { firstGap } from "@/lib/dealQuestions";
import { slippedDeals, waterfall } from "@/lib/history";
import { dealsHref } from "@/lib/links";
import { conversion, COVERAGE_TARGET, CURRENT_QUARTER, quarterOf, segmentCoverage } from "@/lib/metrics";
import { templateNarrative } from "@/lib/narrative";
import { CALL_DATE, dealFlags, stageAgeP75, type Risk } from "@/lib/risks";
import { buildWbr } from "@/lib/wbr";

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
/** "Grace Liu (ENT manager)" → "Grace Liu". */
const who = (owner: string) => owner.replace(/ \([^)]*\)/g, "");
const first = (name: string) => name.split(" ")[0];

interface Box { metric: MetricKey; label: string; value: string; note: string; /** Said only when the number misses its target. */ miss?: string; href: string }

/** The metric boxes, in one group. The whole box opens the page behind the number. */
function Boxes({ boxes }: { boxes: Box[] }) {
  return (
    <section aria-labelledby="metrics" className="mt-4">
      <h2 id="metrics" className="sr-only">Key metrics</h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        {boxes.map((b) => (
          <li key={b.label} className="relative flex flex-col rounded-xl border border-[#e4e6ea] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-[#b9c0cb]">
            <div className="flex items-start justify-between gap-1 text-sm text-ink-2">
              <Link href={b.href} aria-label={`${b.label}: ${b.value}, ${b.note}${b.miss ? `. ${b.miss}` : ""}`} className="after:absolute after:inset-0 after:rounded-xl">{b.label}</Link>
              <span className="relative z-10 -mr-[5px] flex h-5 items-center"><InfoTip metric={b.metric} /></span>
            </div>
            <p className="tabular mt-2 text-[24px] font-semibold leading-tight tracking-tight">{b.value}</p>
            <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">{b.note}{b.miss && <Pill tone="warn">{b.miss}</Pill>}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One line of the week's list: everything past the title opens on click. */
function Row({ rank, amount, unit, title, owner, due, children }: { rank: number; amount: number; /** What the amount is: the rows measure different things. */ unit: string; title: string; owner: string; due: string; children: ReactNode }) {
  return (
    <li className="group/row">
      <details className="group">
        <summary className="grid -outline-offset-2 group-first/row:rounded-t-xl group-last/row:rounded-b-xl cursor-pointer list-none grid-cols-[0.75rem_4.75rem_1fr_1rem] items-center max-sm:items-start gap-x-2 sm:gap-x-3 px-4 py-3 hover:bg-[#f6f7f9] sm:grid-cols-[1.25rem_5.5rem_1fr_auto_1rem] sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="tabular text-sm text-ink-2">{rank}</span>
          <span className="tabular text-[16px] font-semibold leading-tight max-sm:row-span-2">{usd(amount)}<span className="block text-xs font-normal text-ink-2">{unit}</span></span>
          <span className="text-sm font-medium">{title}</span>
          <span className="text-sm text-ink-2 max-sm:col-start-3 max-sm:row-start-2">{owner} · {due}</span>
          <ChevronDown aria-hidden className="h-4 w-4 text-ink-2 group-open:rotate-180 max-sm:col-start-4 max-sm:row-start-1" />
        </summary>
        <div className="space-y-2 px-4 pb-4 pt-1 text-sm sm:pl-[9.5rem] sm:pr-12">{children}</div>
      </details>
    </li>
  );
}

/** Deal names in a sentence become links to the deals. */
function withLinks(text: string, deals: { oppId: string; accountName: string }[]): ReactNode {
  // "Name (ID)" is matched before the bare name, which another deal may share.
  const labels = new Map([...deals.map((o) => [`${o.accountName} (${o.oppId})`, o.oppId] as const), ...deals.map((o) => [o.accountName, o.oppId] as const)]);
  const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!labels.size) return text;
  return text.split(new RegExp(`(${[...labels.keys()].map(escape).join("|")})`)).map((x, k) => (labels.has(x) ? <Link key={k} href={`/deals/${labels.get(x)}`} className="text-link hover:underline sm:whitespace-nowrap">{x}</Link> : x));
}

/** Deals behind a row: name, amount, rep and date, then what to settle. */
function DealLines({ deals }: { deals: { o: Opportunity; amount?: number; note: ReactNode }[] }) {
  return (
    <ul className="divide-y divide-black/5">
      {deals.map(({ o, amount = o.amount, note }) => (
        <li key={o.oppId} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5 lg:grid lg:grid-cols-[11.5rem_4rem_17rem_1fr]">
          <Link href={`/deals/${o.oppId}`} className="hit font-medium text-link hover:underline">{o.accountName}</Link>
          <span className="tabular max-sm:ml-auto lg:text-right">{usd(amount)}</span>
          <span className="text-ink-2 max-sm:w-full">{amount !== o.amount && `now ${usd(o.amount)}, `}{first(o.ownerName)}, closes {o.closeDate.startsWith("2026") ? shortDate(o.closeDate).split(",")[0] : shortDate(o.closeDate)}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-2 max-sm:w-full sm:max-lg:ml-auto lg:justify-end">{note}</span>
        </li>
      ))}
    </ul>
  );
}

function RiskDetail({ r, deals, note, lines, cta }: { lines?: { o: Opportunity; amount?: number; note: ReactNode }[]; cta?: string; r: Pick<Risk, "why" | "action" | "impactLabel" | "evidenceHref" | "evidenceLabel" | "cta">; deals: { oppId: string; accountName: string }[]; note?: string }) {
  return (
    <>
      <p>{r.why}.</p>
      <p><span className="font-medium">Do: </span>{withLinks(r.action, deals)}.</p>
      {lines && lines.length > 0 && <DealLines deals={lines} />}
      <p className="text-xs text-ink-2">{r.impactLabel}.{note ? ` ${note}` : ""}</p>
      <Link href={r.evidenceHref} aria-label={cta ? undefined : `${r.cta}: ${r.evidenceLabel}`} className="hit font-medium text-link hover:underline">{cta ?? r.cta} →</Link>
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
  const unready = closers.filter(weaklyQualified);

  // The warnings the Deals page raises on a deal, drawn the same way here. That a deal slipped is already the row's title.
  const p75 = stageAgeP75(ds);
  const raised = (o: Opportunity) => dealFlags(o, p75).filter((x) => x.code !== "slipped" && flagTone(o, x) !== "neutral");
  const flagsOf = (o: Opportunity) => <DealFlagList o={o} flags={raised(o)} />;
  const toConfirm = (o: Opportunity) => { const gap = firstGap(o); return gap ? `Confirm ${gap}` : "Get a dated next step"; };
  const warned = closers.filter((o) => raised(o).length).length;

  // The amount that left the quarter, at last week's value as on the pipeline chart.
  const slippedOut = w.waterfall.steps.find((s) => s.step === "Slipped out")?.amount ?? 0;
  const repName = (id: string) => first(ds.reps.find((r) => r.repId === id)?.repName ?? "the AE");

  // The deals each risk is about, so the ones it names can be opened. The late-stage list can overlap the closers.
  const dealsOf = (href: string, id: string) => {
    const ids = new URLSearchParams(href.split("?")[1]).get("ids")?.split(",") ?? [];
    const left = new Set(slippedDeals(ds).filter((s) => s.leftQuarter).map((s) => s.opp.oppId));
    return ds.opportunities.filter((o) => (id === "slipped" ? left.has(o.oppId) : ids.includes(o.oppId)));
  };

  // Every row shows the amount it is ranked by, and what that amount is.
  const rows = w.risks
    .filter((r) => r.horizon === "quarter")
    .map((r) => {
      const id = r.id.slice(r.id.indexOf("-") + 1);
      const deals = dealsOf(r.evidenceHref, r.id);
      const isLate = r.id.startsWith("coverage-");
      const lines = r.id === "slipped"
        ? [...deals].sort((a, b) => (b.prev?.amount ?? 0) - (a.prev?.amount ?? 0)).map((o) => ({ o, amount: o.prev?.amount, note: raised(o).length ? flagsOf(o) : "First push" }))
        : isLate ? deals.filter((o) => o.forecastCategory === "Commit").sort((a, b) => a.closeDate.localeCompare(b.closeDate)).map((o) => ({ o, note: <>{flagsOf(o)}{weaklyQualified(o) ? "Qualify, or move out" : toConfirm(o)}</> })) : undefined;
      const both = r.id.startsWith("coverage-") ? deals.filter((o) => closers.includes(o)).length : 0;
      return {
        key: r.id,
        unit: r.id === "slipped" ? "slipped" : r.id.startsWith("coverage-") ? `${id} shortfall` : r.id.startsWith("loose-") ? "overstated" : "at risk",
        amount: r.id === "slipped" ? slippedOut : r.impact,
        title: r.id === "slipped" ? `Win back or re-plan the ${deals.length} deals that slipped` : r.id.startsWith("coverage-") ? `Rescue the late-stage ${id} deals` : r.id.startsWith("loose-") ? `Re-qualify ${repName(id)}'s pipeline` : r.title,
        owner: who(r.owner),
        due: r.timing.replace(/^(\w{3})\w*day, /, "$1, "),
        detail: <RiskDetail r={r} deals={deals} lines={lines} cta={r.id === "slipped" ? `See the ${deals.length} slipped deals` : isLate ? `See the ${deals.length} late-stage ${id} deals` : undefined} note={both ? `${both} of the ${deals.length} deals are also among the biggest outside Commit.` : undefined} />,
      };
    });
  if (closers.length) {
    rows.push({
      key: "closers",
      unit: "open deals",
      amount: closers.reduce((a, o) => a + o.amount, 0),
      title: closers.length === 1 ? "Close the biggest deal outside Commit" : `Close the ${closers.length} biggest deals outside Commit`,
      owner: [...new Set(closers.map((o) => first(o.ownerName)))].join(", "),
      due: `${weekday(CALL_DATE)}, ${shortDate(CALL_DATE).split(",")[0]}`,
      detail: (
        <>
          <p>{lift >= w.shortfall ? `Together they would add ${usd(lift)} to the forecast, enough to cover the ${usd(w.shortfall)} gap` : "Together they would cover part of the gap"}{warned ? `. ${warned === closers.length ? `All ${warned} are` : `${warned} ${warned === 1 ? "is" : "are"}`} stale, pushed or weakly qualified${unready.length ? `, and ${unready.length} need${unready.length === 1 ? "s" : ""} qualifying first` : ""}` : ""}.</p>
          <DealLines deals={closers.map((o) => { const gap = firstGap(o); return { o, note: <>{flagsOf(o)}{unready.includes(o) && gap ? `Qualify first: ${gap}` : toConfirm(o)}</> }; })} />
          <Link href={dealsHref({ ids: closers.map((o) => o.oppId), title: `The ${closers.length} biggest deals outside Commit` })} className="hit font-medium text-link hover:underline">See the {closers.length} deals →</Link>
        </>
      ),
    });
  }
  rows.sort((a, b) => b.amount - a.amount);

  const slippedCount = slippedDeals(ds).filter((s) => s.leftQuarter).length;
  const wonNow = waterfall(ds).steps.find((s) => s.step === "Won")?.oppIds ?? [];
  const bridge = arrBridge(ds);
  const kept = retentionSummary(ds);
  const thisQuarter = efficiencyByQuarter(ds).find((e) => e.partial);
  const lastQuarter = efficiencyByQuarter(ds).filter((e) => !e.partial).at(-1);
  const eff = efficiencyAverage(ds);
  const commit = applyDealFilters(ds, { status: "open", type: "New Logo", quarter: "current", forecast: "commit" });
  const shaky = commit.filter(weaklyQualified);
  const dollars = (xs: Opportunity[]) => xs.reduce((a, o) => a + o.amount, 0);
  const worst = w.risks.find((r) => r.id.startsWith("coverage-"));
  const inSegment = worst && worst.impact > 0 && worst.impact < w.shortfall ? `, ${usd(worst.impact)} of it in ${worst.id.slice("coverage-".length)}` : "";
  const renewals = churnRisk(ds).accounts;
  const closedSqos = conversion(ds.opportunities.filter((o) => o.type === "New Logo"));

  const boxes: Box[] = [
    { metric: "won", label: "Closed won", value: `+${usd(w.won.now - w.won.prev)}`, note: `this week, ${usd(w.won.now)} in Q4`, href: dealsHref({ ids: wonNow, title: "Deals won this week" }) },
    { metric: "slipped", label: "Slipped from Q4", value: `−${usd(slippedOut)}`, note: `${slippedCount} deals, last week's amounts`, href: dealsHref({ slipped: "1", type: "New Logo", title: "Deals that slipped out of Q4 this week" }) },
    { metric: "openPipeline", label: "Open pipeline", value: usd(w.openPipeline.now), note: `for Q4, ${usd(w.openPipeline.prev)} last week`, href: "/deals" },
    { metric: "coverage", label: "Coverage", value: ratioX(w.coverage.now), note: `${ratioX(w.coverage.prev)} last week`, miss: (w.coverage.now ?? COVERAGE_TARGET) < COVERAGE_TARGET ? `Below ${COVERAGE_TARGET}x` : undefined, href: "/pipeline#coverage" },
    { metric: "arr", label: "Total ARR", value: usd(bridge.today), note: `${usd(bridge.start)} a year ago`, href: "/analysis/retention#bridge" },
    { metric: "netNewArr", label: "Net new ARR", value: `+${usd(thisQuarter?.net ?? 0)}`, note: `Q4 so far${lastQuarter ? `, Q3 was ${usd(lastQuarter.net)}` : ""}`, href: "/analysis/retention#bridge" },
    { metric: "nrr", label: "Net retention", value: pct(kept.nrr), note: "over 12 months", href: "/analysis/retention#bridge" },
    { metric: "winRate", label: "Win rate", value: pct(closedSqos.winRate), note: "of qualified deals, 12 months", href: "/analysis/funnel#funnel" },
    { metric: "cacPayback", label: "CAC payback", value: `${Math.round(eff.cacPaybackMonths)} months`, note: "goal under 18 months", miss: eff.cacPaybackMonths > 18 ? "Over goal" : undefined, href: "/analysis/retention#spend" },
    { metric: "churnRisk", label: "Renewals at risk", value: usd(renewals.reduce((a, r) => a + r.arrNow, 0)), note: `${renewals.length} low-health, due in 180 days`, href: "/analysis/retention#churn-risk" },
  ];

  const max = Math.max(w.quota, w.forecast.value, w.commit.now);
  const at = (v: number) => `${(v / max) * 100}%`;
  const marks = [
    { label: "Won", value: w.won.now, color: "#3f4d63" },
    { label: "Commit", value: w.commit.now, color: "#71829a" },
    { label: "Forecast", value: w.forecast.value, color: "#a3b0c2" },
  ];
  const minor: Record<string, string> = { junk: "placeholder data", partner: "partner target" };
  const minorName = (id: string) => minor[id] ?? (id.startsWith("ramp-") ? `${repName(id.slice(5))}'s ramp` : id);

  return (
    <>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold leading-snug tracking-tight sm:text-[24px]">
          Weekly business review <span className="font-normal text-ink-2 max-sm:block max-sm:text-sm"><span aria-hidden className="max-sm:hidden">· </span>{w.quarter} · week {w.week} of 13</span>
        </h1>
        <ShareSummary wbr={w} fallback={templateNarrative(w)} actions={rows.map(({ title, owner, due }) => ({ title, owner, due }))} />
      </header>

      {/* 1. The answer: the only raised card on the page */}
      <section aria-labelledby="verdict" className="rounded-xl border border-[#e4e6ea] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <h2 id="verdict" className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-[44px] font-semibold leading-none tracking-tight sm:text-[52px]">{usd(w.forecast.value)}</span>
          <span className="text-[16px] font-normal text-ink-2">forecast vs {usd(w.quota)} quota</span>
        </h2>
        <p className="mt-3 text-[16px]">
          {w.shortfall > 0 ? `We land ${usd(w.shortfall)} short${inSegment}${w.forecast.high < w.quota ? ", and even the high end of the range misses" : ""}.` : "We land at or above quota."}
        </p>
        <div role="img" aria-label={`Won ${usd(w.won.now)}, commit ${usd(w.commit.now)}, forecast ${usd(w.forecast.value)}, quota ${usd(w.quota)}`} className="relative mt-5 h-6 rounded-sm bg-black/[.06]">
          {[...marks].sort((a, b) => b.value - a.value).map((m) => (
            <span key={m.label} className="absolute inset-y-0 left-0 rounded-sm" style={{ width: at(m.value), background: m.color, boxShadow: "inset -2px 0 0 #fff" }} />
          ))}
          {w.shortfall > 0 && <span aria-hidden className="tabular absolute inset-y-0 flex items-center justify-center text-xs font-medium" style={{ left: at(w.forecast.value), right: `${100 - (w.quota / max) * 100}%` }}>{usd(w.shortfall)}<span className="max-sm:hidden">&nbsp;gap</span></span>}
          <span className="absolute -inset-y-1 w-0.5 -translate-x-full bg-ink" style={{ left: at(w.quota) }} />
        </div>
        <div aria-hidden className="relative mt-1 h-1.5"><span className="absolute inset-y-0 border-x border-b border-ink" style={{ left: at(w.forecast.low), right: `${100 - (Math.min(w.forecast.high, max) / max) * 100}%` }} /></div>
        <div className="tabular mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs text-ink-2">
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {marks.map((m) => (
              <li key={m.label} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: m.color }} />{m.label === "Commit" ? "Commit, incl. won" : m.label} {usd(m.value)}</li>
            ))}
            <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-1.5 w-2.5 border-x border-b border-ink" />Range {usd(w.forecast.low)}–{usd(w.forecast.high)}</li>
          </ul>
          <span className="ml-auto">Quota {usd(w.quota)}</span>
        </div>
        <p className="mt-3 text-xs text-ink-2">Won plus open deals at past win rates. The range is this method&apos;s best and worst miss at week 7, Q1–Q3.</p>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <Link href="/pipeline#forecast" className="hit font-medium text-link hover:underline">How we get there →</Link>
          {shaky.length > 0 && <Link href={dealsHref({ status: "open", type: "New Logo", quarter: "current", forecast: "commit", flag: "weak" })} className="hit font-medium text-link hover:underline">{usd(dollars(shaky))} of {usd(dollars(commit))} open Commit is weakly qualified →</Link>}
        </div>
      </section>

      {/* 2. The numbers behind it */}
      <Boxes boxes={boxes} />

      {/* 3. What to do, in one list */}
      <section aria-labelledby="week" className="mt-8">
        <h2 id="week" className="text-[16px] font-semibold">This week <span className="font-normal text-ink-2">· ranked by dollars at stake</span></h2>
        <ol className="mt-3 divide-y divide-[#e4e6ea] rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          {rows.map(({ key, detail, ...r }, k) => <Row key={key} rank={k + 1} {...r}>{detail}</Row>)}
        </ol>
        {structural.length > 0 && (
          <details className="group mt-4 rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <summary className="flex rounded-xl cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm text-ink-2 hover:bg-[#f6f7f9] sm:px-5 [&::-webkit-details-marker]:hidden">
              <span>{structural.length} lower-priority item{structural.length === 1 ? "" : "s"}: {structural.map((r) => minorName(r.id)).join(", ")}</span>
              <ChevronDown aria-hidden className="ml-auto h-4 w-4 shrink-0 group-open:rotate-180" />
            </summary>
            <ul className="divide-y divide-[#e4e6ea] border-t border-[#e4e6ea] px-4 sm:pl-[9.5rem] sm:pr-12">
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

    </>
  );
}
