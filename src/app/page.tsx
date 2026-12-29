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
        lead={`${w.quarter}, week ${w.week} of 13 (${w.weeksLeft} weeks left). New-logo bookings only; expansion is tracked against the account managers' quota.`}
      />

      {/* 1. Answer first */}
      <GroupLabel>Q4 forecast</GroupLabel>
      <section aria-labelledby="verdict" className="rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={tone}>Q4 {w.status}</Pill>
          <span className="text-xs text-ink-2">Forecast from past win rates</span>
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
                <span className="absolute inset-y-0 left-0 rounded-sm bg-[#c3ccd9]" style={{ width: at(w.forecast.value) }} />
                <span className="absolute inset-y-0 left-0 rounded-sm bg-[#4c5b73]" style={{ width: at(w.won.now) }} />
                <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: at(w.quota) }} />
              </div>
              <p aria-hidden className="mt-2 flex flex-wrap gap-x-4 text-xs text-ink-2">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#4c5b73]" />Won {usd(w.won.now)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#c3ccd9]" />Still to close to reach the forecast</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-0.5 bg-ink" />Quota</span>
              </p>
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
              <Pill tone="bad" title={`${r.impactLabel}. ${r.evidence}. Why it fired: ${r.rule}`}>{r.impactLabel.split(" (")[0]}</Pill>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{r.title}</h3>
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
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          {[
            { label: "In the next 30 days", items: structural.filter((r) => !/FY27/.test(r.timing)) },
            { label: "In next year's plan", items: structural.filter((r) => /FY27/.test(r.timing)) },
          ].map((g) => (
            <div key={g.label}>
              <h3 className="text-xs font-medium text-ink-2">{g.label}</h3>
              <ul className="mt-1 divide-y divide-black/5">
                {g.items.map((r) => (
                  <li key={r.id} className="py-2.5">
                    <p className="text-sm font-medium">{r.title}</p>
                    <p className="mt-0.5 text-sm"><span className="font-medium">Do: </span>{r.action}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-2">
                      <span>{r.owner} · {r.timing}</span>
                      <Link href={r.evidenceHref} aria-label={`See the deals: ${r.evidenceLabel}`} className="hit font-medium text-link hover:underline">See the deals →</Link>
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <div id="summary" className="mt-4 scroll-mt-20">
        <Narrative wbr={w} fallback={templateNarrative(w)} />
      </div>
    </>
  );
}
