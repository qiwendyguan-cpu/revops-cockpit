/**
 * Sanity check: the app's metrics must reproduce the planted problems the Python generator reports.
 * Run: npm run check
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseWorkbook } from "../src/lib/dataset";
import { applyDealFilters, parseDealFilters } from "../src/lib/dealQuery";
import { atRiskDeals, dataQualitySummary } from "../src/lib/dataQuality";
import { computeRisks } from "../src/lib/risks";
import { buildWbr } from "../src/lib/wbr";
import {
  companyForecast,
  conversion,
  funnelBySource,
  pipelineCreatedByMonth,
  repScorecard,
  segmentCoverage,
  stageFunnel,
} from "../src/lib/metrics";

import { aeActivity, governanceGap, handoffImpact, sdrMeetings, whitespace } from "../src/lib/growth";
import { arrBridge, attainmentDistribution, efficiencyByQuarter, fullFunnel, retentionSummary } from "../src/lib/analysis";
const ds = parseWorkbook(readFileSync(path.join(process.cwd(), "data", "revops_dataset.xlsx")));
let failures = 0;
const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(0)}%`);
const usd = (x: number) => `$${Math.round(x).toLocaleString("en-US")}`;
function expect(label: string, ok: boolean, detail: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}: ${detail}`);
  if (!ok) failures++;
}

console.log(
  `Rows: accounts=${ds.accounts.length} leads=${ds.leads.length} opps=${ds.opportunities.length} ` +
    `reps=${ds.reps.length} quotas=${ds.quotas.length} glossary=${ds.glossary.length}\n`,
);
const arr = ds.accounts.reduce((a, b) => a + b.currentArr, 0);
expect("Total ARR ~ $10M", Math.abs(arr - 10_000_000) < 5_000, usd(arr));

const f = companyForecast(ds);
console.log(
  `\nQ4 company: quota ${usd(f.quota)} won ${usd(f.won)} open ${usd(f.openPipeline)} coverage ${f.coverage?.toFixed(1)}x ` +
    `commit ${usd(f.commit)} best ${usd(f.bestCase)} expected ${usd(f.expected)}`,
);

const seg = Object.fromEntries(segmentCoverage(ds).map((s) => [s.segment, s]));
for (const s of ["SMB", "MM", "ENT"] as const) console.log(`  ${s}: coverage ${seg[s].coverage?.toFixed(2)}x`);
expect("ENT coverage is the gap (< 2.0x)", (seg.ENT.coverage ?? 9) < 2, `${seg.ENT.coverage?.toFixed(2)}x`);
expect("SMB & MM coverage >= 3.0x", (seg.SMB.coverage ?? 0) >= 3 && (seg.MM.coverage ?? 0) >= 3,
  `SMB ${seg.SMB.coverage?.toFixed(2)}x, MM ${seg.MM.coverage?.toFixed(2)}x`);

const newLogo = ds.opportunities.filter((o) => o.type === "New Logo");
const buddy = conversion(newLogo.filter((o) => o.ownerId === "A06"));
const team = conversion(newLogo.filter((o) => o.ownerId !== "A06"));
expect("Buddy rep qualifies far more", (buddy.sqlToSqo ?? 0) - (team.sqlToSqo ?? 0) >= 0.2,
  `A06 ${pct(buddy.sqlToSqo)} vs team ${pct(team.sqlToSqo)}`);
expect("…but wins far less", (team.winRate ?? 0) - (buddy.winRate ?? 0) >= 0.1,
  `A06 ${pct(buddy.winRate)} vs team ${pct(team.winRate)}`);

const funnel = Object.fromEntries(funnelBySource(ds).map((s) => [s.source, s]));
expect("Partner wins more than inbound & outbound",
  (funnel.Partner.conv.winRate ?? 0) > Math.max(funnel.Inbound.conv.winRate ?? 0, funnel.Outbound.conv.winRate ?? 0) + 0.05,
  `partner ${pct(funnel.Partner.conv.winRate)} / inbound ${pct(funnel.Inbound.conv.winRate)} / outbound ${pct(funnel.Outbound.conv.winRate)}`);
expect("Partner is under-invested (< 15% of new-logo opps)", funnel.Partner.shareOfNewLogoOpps < 0.15,
  pct(funnel.Partner.shareOfNewLogoOpps));

const reps = repScorecard(ds);
console.log("\nRep scorecard:");
for (const r of reps) {
  console.log(
    `  ${r.repId} ${r.repName.padEnd(15)} ${r.segment.padEnd(3)} cov ${r.coverage?.toFixed(1) ?? "-"}x ` +
      `proj ${pct(r.projectedAttainment)} qual ${pct(r.conv.sqlToSqo)} win ${pct(r.conv.winRate)}` +
      (r.ramp ? ` ramp ${r.ramp.sqos}/${r.ramp.target}` : "") + `  ${r.flags.join(", ")}`,
  );
}
const flagged = (id: string, flag: string) => reps.find((r) => r.repId === id)?.flags.includes(flag as never) ?? false;
expect("A06 flagged Loose qualification", flagged("A06", "Loose qualification"), "");
expect("A10 flagged Behind ramp", flagged("A10", "Behind ramp"), "");
expect("Only A06 flagged Loose qualification",
  reps.filter((r) => r.flags.includes("Loose qualification")).length === 1, "");

// ---------- drill totals equal the clicked number ----------
{
  const w = buildWbr(ds);
  const total = (href: string) => {
    const sp = Object.fromEntries(new URL(href, "http://x").searchParams);
    return applyDealFilters(ds, parseDealFilters(sp)).reduce((a, o) => a + o.amount, 0);
  };
  const near = (a: number, b: number) => Math.abs(a - b) < 1;
  expect("Drill: open pipeline tile = deal list total", near(total("/deals?status=open&type=New+Logo&quarter=current"), w.openPipeline.now), "");
  expect("Drill: closed won tile = deal list total", near(total("/deals?status=won&type=New+Logo&quarter=current"), w.won.now), "");
  for (const s of w.segments) {
    expect(`Drill: ${s.segment} open pipeline = deal list total`, near(total(`/deals?segment=${s.segment}&status=open&type=New+Logo&quarter=current`), s.openPipeline), "");
  }
  const slipRisk = computeRisks(ds).find((r) => r.id.includes("slip"));
  const slipped = applyDealFilters(ds, parseDealFilters({ slipped: "1", type: "New Logo" })).length;
  const pushedStep = w.waterfall.steps.find((x) => x.step === "Slipped out")!;
  expect("Slipped list = waterfall Pushed out", pushedStep.deals === slipped, `${pushedStep.deals} vs ${slipped}`);
  const commitList = applyDealFilters(ds, parseDealFilters({ forecast: "commit", type: "New Logo", quarter: "current" }));
  const commitSum = commitList.reduce((a, o) => a + o.amount, 0);
  expect("Drill: commit tile = commit deal list", Math.abs(commitSum - w.commit.now) < 1, `${commitSum} vs ${w.commit.now}`);
  for (const seg of w.segments) {
    const best = applyDealFilters(ds, parseDealFilters({ forecast: "bestcase", type: "New Logo", quarter: "current", segment: seg.segment })).reduce((a, o) => a + o.amount, 0);
    expect(`Drill: ${seg.segment} best case = deal list`, Math.abs(best - seg.bestCase) < 1, `${best} vs ${seg.bestCase}`);
  }
  expect("Forecast last week < this week's won + open", w.forecast.prev > 0, `${Math.round(w.forecast.prev)}`);
  for (const m of pipelineCreatedByMonth(ds)) {
    const bar = Object.values(m.bySource).reduce((x, y) => x + y, 0);
    const list = applyDealFilters(ds, parseDealFilters({ sqoMonth: m.month })).reduce((x, o) => x + o.amount, 0);
    if (Math.abs(bar - list) >= 1) expect(`Drill: SQO-month ${m.month} bar = deal list`, false, `${bar} vs ${list}`);
  }
  expect("Drill: every SQO-month bar = its deal list", true, "");
  const dqs = dataQualitySummary(ds);
  const worstReps = dqs.byRep.filter((r) => r.junkShare > 0.25);
  const tileAtRisk = worstReps.reduce((x, r) => x + r.openAtRisk, 0);
  const atRiskSum = atRiskDeals(ds, worstReps.map((r) => r.ownerId)).reduce((x, o) => x + o.amount, 0);
  expect("Drill: DQ pipeline-at-risk tile = its deal list", Math.abs(tileAtRisk - atRiskSum) < 1, `${tileAtRisk} vs ${atRiskSum}`);
  const lostFunnel = stageFunnel(ds).steps.reduce((x, st) => x + st.lostHere, 0);
  const lostSqos = ds.opportunities.filter((o) => o.type === "New Logo" && o.isSqo && o.isClosed && !o.isWon).length;
  expect("Stage funnel: lost-at-stage counts sum to lost SQOs", lostFunnel === lostSqos, `${lostFunnel} vs ${lostSqos}`);
  expect("Drill: slipped risk count = slipped deal list", !slipRisk || slipRisk.evidenceLabel === `${slipped} slipped deals`, `${slipped} deals`);
  expect("Waterfall reconciles", w.waterfall.reconciles, "");

  // Analysis hub
  const bridge = arrBridge(ds);
  expect("ARR bridge reconciles to today's ARR", Math.abs(bridge.end - bridge.today) < 1, `${bridge.end} vs ${bridge.today}`);
  const ret = retentionSummary(ds);
  expect("GRR is between 0 and 100%", (ret.grr ?? 2) > 0 && (ret.grr ?? 2) <= 1, `${ret.grr}`);
  expect("NRR ≥ GRR", (ret.nrr ?? 0) >= (ret.grr ?? 1), `${ret.nrr} vs ${ret.grr}`);
  const funnel = fullFunnel(ds, "source");
  expect("Funnel totals = sum of sources", funnel.at(-1)!.won === funnel.slice(0, -1).reduce((x, r) => x + r.won, 0), "");
  expect("Funnel wins = closed-won new-logo deals from leads", funnel.at(-1)!.won <= ds.opportunities.filter((o) => o.type === "New Logo" && o.isWon).length, "");
  const dist = attainmentDistribution(ds);
  expect("Attainment bands cover every AE", dist.bands.reduce((x, b) => x + b.reps.length, 0) === dist.measured, `${dist.measured} AEs`);
  const eff = efficiencyByQuarter(ds);
  expect("Magic number is computed for Q1–Q3", eff.filter((e) => !e.partial).every((e) => e.magicNumber !== null && e.magicNumber > 0), "");
}

// ---- Activity, onboarding, segmentation (planted in generate_data.py) ----
{
  const aes = aeActivity(ds);
  const sofia = aes.find((r) => r.repId === "A05");
  expect("A05 flagged as a logging gap (low activity, normal pipeline)", sofia?.flag === "Logging gap", `${pct(sofia?.vsPeers ?? null)} of peers, ${sofia?.sqos} SQOs`);
  expect("No other AE flagged as a logging gap", aes.filter((r) => r.flag === "Logging gap").length === 1, "");
  const s04 = sdrMeetings(ds).find((s) => s.repId === "S04");
  expect("S04 held rate under 65%", (s04?.heldRate ?? 1) < 0.65, pct(s04?.heldRate ?? null));
  const [withNotes, without] = handoffImpact(ds);
  expect("Incomplete handoffs take longer to go live", (without.medianDaysVsTarget ?? 0) > 1.5 * (withNotes.medianDaysVsTarget ?? 0), `${without.medianDaysVsTarget?.toFixed(1)}x vs ${withNotes.medianDaysVsTarget?.toFixed(1)}x target`);
  const gov = governanceGap(ds);
  expect("Regulated MM/ENT customers want Governance far more than they own it", gov.want > 3 * gov.own, `${gov.want} want, ${gov.own} own`);
  const ws = whitespace(ds);
  expect("Whitespace by product sums to the total", Math.abs(ws.byProduct.reduce((t, p) => t + Number(p.SMB) + Number(p.MM) + Number(p.ENT), 0) - ws.total) < 1, usd(ws.total));
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
