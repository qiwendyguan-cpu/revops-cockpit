import type { CSSProperties } from "react";
import Link from "next/link";
import { Narrative } from "@/components/Narrative";
import { GroupLabel, PageHeader, Pill, Section, type Tone } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { shortDate, usd } from "@/lib/format";
import { dealQuality } from "@/lib/dataQuality";
import { CURRENT_QUARTER, quarterOf, segmentCoverage } from "@/lib/metrics";
import { templateNarrative } from "@/lib/narrative";
import { buildWbr } from "@/lib/wbr";

export default async function Home() {
  const ds = await getDataset();
  const w = buildWbr(ds);
  const tone: Tone = w.status === "on track" ? "good" : w.status === "at risk" ? "warn" : "bad";
  const quarterRisks = w.risks.filter((r) => r.horizon === "quarter").slice(0, 3);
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

  const rank = (t: string) => (/forecast call/.test(t) ? 0 : /FY27/.test(t) ? 2 : 1);

  return (
    <>
      <PageHeader
        title="Weekly business review"
        lead={`${w.quarter}, week ${w.week} of 13. New-logo bookings only.`}
      />

      {/* 1. Answer first */}
      <section aria-labelledby="verdict" className="rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={tone}>Q4 {w.status}</Pill>
        </div>
        <h2 id="verdict" className="mt-3 text-[24px] font-semibold leading-snug tracking-tight sm:text-[30px]">
          We land Q4 at about {usd(w.forecast.value)} against a {usd(w.quota)} quota, {usd(w.shortfall)} short.
        </h2>
        {(() => {
          const max = Math.max(w.quota, w.forecast.value);
          const at = (v: number) => `${(v / max) * 100}%`;
          // Commit is named only where its label has room between Won and Forecast.
          const showCommit = w.commit.now > w.won.now + max * 0.18 && w.commit.now < w.forecast.value - max * 0.18;
          return (
            <div className="mt-4">
              {/* The names sit under the bar, so the gap is named above it */}
              {w.shortfall > 0 && (
                <div aria-hidden className="relative h-5 text-xs text-[#a32020]">
                  {w.forecast.high < w.quota && <span className="absolute right-9 whitespace-nowrap text-ink-2 sm:right-auto sm:left-[var(--high)] sm:-translate-x-full" style={{ "--high": at(w.forecast.high) } as CSSProperties}>Forecast range</span>}
                  <span className="absolute right-0">Gap</span>
                </div>
              )}
              <div role="img" aria-label={`Won ${usd(w.won.now)}, commit ${usd(w.commit.now)}, forecast ${usd(w.forecast.value)} (range ${usd(w.forecast.low)} to ${usd(w.forecast.high)}), quota ${usd(w.quota)}`} className="relative h-3 rounded-sm bg-black/[.06]">
                {w.shortfall > 0 && <span className="absolute inset-y-0 rounded-sm bg-[#f6d5d5]" style={{ left: at(w.forecast.value), width: at(w.shortfall) }} />}
                <span className="absolute inset-y-0 left-0 rounded-sm bg-[#c3ccd9]" style={{ width: at(w.forecast.value) }} />
                <span className="absolute inset-y-0 left-0 rounded-sm bg-[#3f4d63]" style={{ width: at(w.won.now) }} />
                {showCommit && <span className="absolute inset-y-0 bg-[#8b9bb0]" style={{ left: at(w.won.now), width: at(w.commit.now - w.won.now) }} />}
                {showCommit && <span className="absolute inset-y-0 w-0.5 bg-white" style={{ left: at(w.commit.now) }} />}
                {/* The range the forecast could land in, so a high end short of quota shows. */}
                <span className="absolute top-1/2 h-2 -translate-y-1/2 border-x-2 border-ink" style={{ left: at(w.forecast.low), width: at(w.forecast.high - w.forecast.low) }}><span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-ink" /></span>
                <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: at(w.quota) }} />
              </div>
              {/* Each mark is named where it ends; the headline already gives the amounts */}
              <div aria-hidden className="relative mt-2 h-8 text-xs text-ink-2 sm:h-4">
                <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: at(w.won.now) }}>Won<span className="block text-right sm:inline"> {usd(w.won.now)}</span></span>
                {showCommit && <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: at(w.commit.now) }}>Commit</span>}
                <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: at(w.forecast.value) }}>Forecast<span className="block text-right sm:inline"> {usd(w.forecast.value)}</span></span>
                <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: at(w.quota) }}>Quota<span className="block text-right sm:inline"> {usd(w.quota)}</span></span>
              </div>
            </div>
          );
        })()}
        {w.commit.now < w.forecast.value && (
          <p className="mt-3 text-sm"><span className="font-medium">Recommend: </span>send the board this forecast. {w.forecast.high < w.quota ? "Even the high end of the range misses quota. " : ""}<span className="text-ink-2">Your call before Thursday&apos;s forecast call.</span></p>
        )}
        {closers.length > 0 && (
          <div className="mt-3 text-sm">
            <p><span className="font-medium">To close the gap: </span>win these {closers.length === 4 ? "four" : closers.length}, the largest deals outside Commit. Together they add {usd(lift)}{lift >= w.shortfall ? ", enough to cover it" : ""}{unready.length > 0 ? `, but ${["none", "one", "two", "three", "four"][unready.length] ?? unready.length} need${unready.length === 1 ? "s" : ""} qualifying first` : ""}.</p>
            <ul className="mt-1 grid gap-x-10 sm:grid-cols-2">
              {closers.map((o) => {
                const gap = dealQuality(o).fields.find((x) => x.status !== "ok")?.field;
                return (
                  <li key={o.oppId} className="flex flex-wrap items-center gap-x-2 border-b border-black/5 py-1.5">
                    <Link href={`/deals/${o.oppId}`} className="font-medium text-link hover:underline">{o.accountName}</Link>
                    <span className="text-ink-2">{o.ownerName.split(" ")[0]}, closes {shortDate(o.closeDate).split(",")[0]}</span>
                    <span className="ml-auto text-xs">{unready.includes(o) ? <Pill tone="warn">Qualify first</Pill> : <span className="text-ink-2">{gap ? `Confirm ${gap}` : "Get a dated next step"}</span>}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
          <Link href="/pipeline#forecast" className="hit font-medium text-link hover:underline">
            How we get there →
          </Link>
        </p>
      </section>

      {/* 2. What to do this week */}
      <GroupLabel className="mt-7">This week: top risks and who acts</GroupLabel>
      <div className="grid gap-4 lg:grid-cols-3">
        {quarterRisks.map((r, k) => (
          <article key={r.id} className="flex flex-col rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-2">Risk {k + 1}</span>
              <Pill tone={k === 0 ? "bad" : "neutral"} title={r.impactLabel}>{/overstated/.test(r.impactLabel) ? "Forecast too high" : r.id.startsWith("coverage-") ? `${usd(r.impact)} short` : r.impactLabel.split(" (")[0]}</Pill>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{r.title}</h3>
            <p className="mt-0.5 text-sm text-ink-2">{r.why}</p>
            <p className="mt-2 text-sm">
              <span className="font-medium">Do: </span>
              {r.action}
            </p>
            <p className="mt-auto pt-2 text-xs text-ink-2">
              {r.owner} · {r.timing}
            </p>
            <Link href={r.evidenceHref} aria-label={`${r.cta}: ${r.evidenceLabel}`} className="hit self-start pt-1 text-sm font-medium text-link hover:underline">
              {r.cta} →
            </Link>
          </article>
        ))}
      </div>

      {/* 3. Not a Q4 fix, but owned and dated */}
      <div className="mt-4" />
      <Section title="Also on the list">
        <ul className="grid gap-y-5 lg:grid-cols-3 lg:divide-x lg:divide-black/10 lg:[&>li]:px-6 lg:[&>li:first-child]:pl-0 lg:[&>li:last-child]:pr-0">
          {[...structural].sort((a, b) => rank(a.timing) - rank(b.timing)).map((r) => (
            <li key={r.id} className="flex flex-col items-start">
              <p className="text-xs font-medium text-ink-2">{/FY27/.test(r.timing) ? "In next year's plan" : /forecast call/.test(r.timing) ? "Before Thursday's call" : "In the next 30 days"}</p>
              <p className="mt-1 text-sm font-semibold">{r.title}</p>
              <p className="mt-0.5 text-sm"><span className="font-medium">Do: </span>{r.action}</p>
              <p className="mt-0.5 text-xs text-ink-2">{r.owner}{/forecast call/.test(r.timing) ? "" : ` · ${r.timing}`}</p>
              <Link href={r.evidenceHref} aria-label={`${r.cta}: ${r.evidenceLabel}`} className="hit mt-auto pt-1 text-sm font-medium text-link hover:underline">{r.cta} →</Link>
            </li>
          ))}
        </ul>
      </Section>

      <div id="summary" className="mt-4 scroll-mt-20">
        <Narrative wbr={w} fallback={templateNarrative(w)} />
      </div>
    </>
  );
}
