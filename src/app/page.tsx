import Link from "next/link";
import { Narrative } from "@/components/Narrative";
import { GroupLabel, PageHeader, Pill, Section, type Tone } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { usd } from "@/lib/format";
import { templateNarrative } from "@/lib/narrative";
import { buildWbr } from "@/lib/wbr";

export default async function Home() {
  const ds = await getDataset();
  const w = buildWbr(ds);
  const tone: Tone = w.status === "on track" ? "good" : w.status === "at risk" ? "warn" : "bad";
  const quarterRisks = w.risks.filter((r) => r.horizon === "quarter").slice(0, 3);
  const structural = w.risks.filter((r) => r.horizon === "structural");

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
          <span className="text-xs text-ink-2">Managers commit {usd(w.commit.now)}</span>
        </div>
        <h2 id="verdict" className="mt-3 text-[22px] font-semibold leading-snug tracking-tight sm:text-[30px]">
          We land Q4 at about {usd(w.forecast.value)} against a {usd(w.quota)} quota, {usd(w.shortfall)} short.
        </h2>
        {(() => {
          const max = Math.max(w.quota, w.forecast.value) * 1.04;
          const at = (v: number) => `${(v / max) * 100}%`;
          return (
            <div className="mt-4">
              <div role="img" aria-label={`Won ${usd(w.won.now)}, forecast ${usd(w.forecast.value)}, quota ${usd(w.quota)}`} className="relative h-3 rounded-sm bg-black/[.06]">
                {w.shortfall > 0 && <span className="absolute inset-y-0 rounded-sm bg-[#f6d5d5]" style={{ left: at(w.forecast.value), width: at(w.shortfall) }} />}
                <span className="absolute inset-y-0 left-0 rounded-sm bg-[#c3ccd9]" style={{ width: at(w.forecast.value) }} />
                <span className="absolute inset-y-0 left-0 rounded-sm bg-[#4c5b73]" style={{ width: at(w.won.now) }} />
                <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: at(w.quota) }} />
              </div>
              {/* Each mark is named where it ends; the headline already gives the amounts */}
              <div aria-hidden className="relative mt-2 h-4 text-xs text-ink-2">
                <span className="absolute left-0 whitespace-nowrap">Won {usd(w.won.now)}</span>
                <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: at(w.forecast.value) }}>Forecast</span>
                {w.shortfall > 0 && <span className="absolute hidden -translate-x-1/2 text-[#a32020] sm:block" style={{ left: at((w.forecast.value + w.quota) / 2) }}>Gap</span>}
                <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: at(w.quota) }}>Quota</span>
              </div>
            </div>
          );
        })()}
        <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm">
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
              <Pill tone="bad" title={r.impactLabel}>{/overstated/.test(r.impactLabel) ? "Overstated" : r.impactLabel.split(" (")[0]}</Pill>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{r.title}</h3>
            <p className="mt-0.5 text-xs text-ink-2">{r.evidence}</p>
            <p className="mt-2 text-sm">
              <span className="font-medium">Do: </span>
              {r.action}
            </p>
            <p className="mt-1 text-xs text-ink-2">
              {r.owner} · {r.timing}
            </p>
            <Link href={r.evidenceHref} aria-label={`See the deals: ${r.evidenceLabel}`} className="hit mt-auto self-start pt-2 text-xs font-medium text-link hover:underline">
              See the deals →
            </Link>
          </article>
        ))}
      </div>

      {/* 3. Not a Q4 fix, but owned and dated */}
      <div className="mt-4" />
      <Section title="Also on the list: these won't move Q4">
        <ul className="grid gap-x-8 gap-y-5 lg:grid-cols-3">
          {[...structural].sort((a, b) => Number(/FY27/.test(a.timing)) - Number(/FY27/.test(b.timing))).map((r) => (
            <li key={r.id}>
              <p className="text-xs font-medium text-ink-2">{/FY27/.test(r.timing) ? "In next year's plan" : "In the next 30 days"}</p>
              <p className="mt-1 text-sm font-medium">{r.title}</p>
              <p className="mt-0.5 text-sm"><span className="font-medium">Do: </span>{r.action}</p>
              <p className="mt-0.5 text-xs text-ink-2">{r.owner} · {r.timing}</p>
              <Link href={r.evidenceHref} aria-label={`See the deals: ${r.evidenceLabel}`} className="hit text-xs font-medium text-link hover:underline">See the deals →</Link>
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
