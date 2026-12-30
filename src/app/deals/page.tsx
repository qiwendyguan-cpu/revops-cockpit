import { ArrowUpDown, Check, X } from "lucide-react";
import { ScrollArea } from "@/components/ScrollArea";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { BackLink } from "@/components/BackLink";
import { Crumb } from "@/components/Crumb";
import { DealFlagList } from "@/components/DealFlagList";
import { DealSearch } from "@/components/DealSearch";
import { PageHeader, Th } from "@/components/ui";
import { segment } from "@/lib/controls";
import { getDataset } from "@/lib/data";
import { repeatPushers } from "@/lib/analysis";
import { applyDealFilters, many, parseDealFilters, weaklyQualified } from "@/lib/dealQuery";
import { dealQuality } from "@/lib/dataQuality";
import { repCoaching } from "@/lib/coach";
import { callQuestion, lossQuestion, openingFacts, openingQuestion } from "@/lib/dealQuestions";
import type { Opportunity } from "@/lib/dataset";
import { pct, ratioX, shortDate, usd } from "@/lib/format";
import { dealsHref, type DealFilters } from "@/lib/links";
import { slippedDeals, winRateForecast } from "@/lib/history";
import { CURRENT_QUARTER, daysBetween, quarterOf, segmentCoverage, SEGMENTS, SNAPSHOT, stageShort } from "@/lib/metrics";
import { CALL_DATE, computeRisks, dealFlags, stageAgeP75 } from "@/lib/risks";
import { MANAGERS } from "@/lib/team";

export async function generateMetadata({ searchParams }: PageProps<"/deals">): Promise<Metadata> {
  const { owner, ids } = await searchParams;
  const rep = owner && !ids ? (await getDataset()).reps.find((r) => r.repId === owner) : undefined;
  return { title: rep ? `${rep.repName}: 1:1` : "Deals" };
}
const PAGE = 150;
const flagName = (x: string) => ({ pushed: "pushed 2+ times", slipped: "pushed this week", weak: "weakly qualified" })[x] ?? x;

export default function DealsPage({ searchParams }: PageProps<"/deals">) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-2">Loading deals…</p>}>
      <DealsBody searchParams={searchParams} />
    </Suspense>
  );
}

const LABELS: Partial<Record<keyof DealFilters, string>> = {
  segment: "Segment",
  owner: "Owner",
  source: "Source",
  stage: "Stage",
  type: "Type",
  status: "Status",
  quarter: "Close quarter",
  slipped: "Slipped out of Q4",
  flag: "Flag",
  dq: "Data quality",
  q: "Search",
  hygiene: "Hygiene",
  forecast: "Forecast roll-up",
  created: "Created in",
  sqoMonth: "Became SQO in",
  lostAt: "Lost at stage",
  sqo: "Reached SQO",
  ids: "Deals",
};

/** Deals to raise in a 1:1: what is wrong on the left, what to ask on the right. */
function AskList({ title, who, deals, note, question }: { title: string; who: string; deals: Opportunity[]; note: (o: Opportunity) => string; question: (o: Opportunity) => string }) {
  return (
    <>
      <div className="mt-6 grid gap-x-6 text-sm sm:grid-cols-2"><h3 className="font-semibold">{title}</h3><span aria-hidden className="hidden text-xs leading-5 text-ink-2 sm:block">Ask {who}</span></div>
      <ul className="mt-1 divide-y divide-black/5 text-sm">
        {deals.map((o) => (
          <li key={o.oppId} className="grid gap-x-6 gap-y-0.5 py-2 sm:grid-cols-2">
            <div>
              <Link className="font-medium text-link hover:underline" href={`/deals/${o.oppId}`}>{o.accountName}</Link> <span className="tabular">{usd(o.amount)}</span> <span className="text-xs text-ink-2">{o.oppId}</span>
              <span className="block text-xs text-ink-2">{note(o)}</span>
            </div>
            <p>{question(o)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

async function DealsBody({ searchParams }: { searchParams: PageProps<"/deals">["searchParams"] }) {
  const sp = await searchParams;
  // A bare /deals opens on the deals that matter this week; ?all=1 shows every deal.
  // Sorting keeps the opening view, its title and its order of flags as the fallback.
  const asked = parseDealFilters(sp);
  const set = Object.entries(asked).filter(([k, v]) => k !== "sort" && v !== undefined).map(([k]) => k).sort().join();
  const isBare = Object.keys(sp).every((k) => k === "sort") || (set === "quarter,status,type" && asked.status === "open" && asked.type === "New Logo");
  const f = isBare ? { status: "open", quarter: "current", type: "New Logo", sort: asked.sort } as typeof asked : asked;
  // Any narrower view of the same open Q4 deals keeps the call order: Commit, then flagged by manager.
  const inCall = isBare || (f.status === "open" && f.quarter === "current" && f.type === "New Logo" && Object.entries(f).every(([k, v]) => v === undefined || ["status", "quarter", "type", "segment", "forecast", "flag", "q", "sort", "title"].includes(k)));
  const grouped = inCall && !f.sort;
  const segments = many(f.segment);
  const flags = many(f.flag);
  const ds = await getDataset();
  const p75 = stageAgeP75(ds);
  const moving = (o: Opportunity) => dealFlags(o, p75).some((x) => x.code === "stale" || x.code === "pushed" || x.code === "slipped");
  const segs = segmentCoverage(ds);
  const winRate = (s: string) => 1 / (segs.find((x) => x.segment === s)?.requiredCoverage ?? 3);
  const needed = (s: string) => Math.max(3, segs.find((x) => x.segment === s)?.requiredCoverage ?? 3);
  // Commit deals come first, the soonest to close on top: the forecast call starts with them.
  const weak = weaklyQualified;
  const flaggedDeal = (o: Opportunity) => moving(o) || weak(o);
  const tier = (o: Opportunity) => (o.forecastCategory === "Commit" ? 0 : flaggedDeal(o) ? 1 : 2);
  // A list opened for one reason shows that reason first on every row.
  const leadFlag = flags[0] ?? (f.dq || /placeholder|MEDDPICC/i.test(f.title ?? "") ? "meddpicc" : undefined);
  const settled = (o: Opportunity) => (o.isWon ? 1 : o.isClosed ? 2 : 0);
  // The default list opens with the deals that need a look; a drill keeps its largest deals first.
  const bySort = { amount: () => 0, close: (a: Opportunity, b: Opportunity) => a.closeDate.localeCompare(b.closeDate), stage: (a: Opportunity, b: Opportunity) => b.stage.localeCompare(a.stage) };
  // A list of open deals from a risk runs by close date, so the ones due before the forecast call lead.
  const picked = applyDealFilters(ds, f);
  const closeFirst = !!f.ids && !f.sort && picked.every((o) => !o.isClosed);
  const deals = [...picked].sort((a, b) => (f.sort ? bySort[f.sort](a, b) : grouped ? tier(a) - tier(b) || (tier(a) === 0 ? a.closeDate.localeCompare(b.closeDate) : 0) || (tier(a) === 1 ? SEGMENTS.indexOf(a.segment) - SEGMENTS.indexOf(b.segment) : 0) : closeFirst ? Number(a.closeDate > CALL_DATE) - Number(b.closeDate > CALL_DATE) || a.closeDate.localeCompare(b.closeDate) : f.owner ? settled(a) - settled(b) || Number(moving(b)) - Number(moving(a)) : 0) || b.amount - a.amount);
  const flagged = deals.filter(flaggedDeal).length;
  const allWon = deals.every((o) => o.isWon);
  const flaggedSum = usd(deals.filter(flaggedDeal).reduce((a, o) => a + o.amount, 0));
  // The column the rows follow, marked in the header even when the list set it.
  const sorted = f.sort ?? (closeFirst ? "close" : grouped || f.owner ? undefined : "amount");
  const rep = f.owner ? repCoaching(ds).find((r) => r.repId === f.owner) : undefined;
  // "Close late-stage deals" lists the deals nearest to signing; other points list the flagged ones.
  const closing = rep?.coach.text === "Close late-stage deals";
  const losses = rep?.coach.text === "Review recent losses";
  // Weak POC and Proposal deals still in the quarter come before deals that already left it.
  const biggest = rep ? Math.max(0, ...ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && o.isSqo && !o.isClosed && o.forecastCategory !== "Commit" && quarterOf(o.closeDate) === CURRENT_QUARTER).map((o) => o.amount)) : 0;
  // The largest open deal outside Commit is always discussed: the review counts on it to close the gap.
  const ask = (o: Opportunity) => (quarterOf(o.closeDate) !== CURRENT_QUARTER ? 2 : (o.amount === biggest || /^[34]/.test(o.stage)) && (moving(o) || dealQuality(o).fields.filter((x) => x.status !== "ok").length >= 2) ? 0 : moving(o) ? 1 : 3);
  const top = rep && losses ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && o.isSqo && o.isClosed && !o.isWon).sort((a, b) => b.closeDate.localeCompare(a.closeDate)).slice(0, 3) : rep ? ds.opportunities.filter((o) => o.ownerId === rep.repId && !o.isClosed && o.isSqo && (closing ? quarterOf(o.closeDate) === CURRENT_QUARTER && /^[34]/.test(o.stage) : dealFlags(o, p75).length > 0)).sort((a, b) => (closing ? a.closeDate.localeCompare(b.closeDate) : ask(a) - ask(b)) || b.amount - a.amount).slice(0, 4) : [];
  const defend = rep ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && !o.isClosed && o.forecastCategory === "Commit" && quarterOf(o.closeDate) === CURRENT_QUARTER).sort((a, b) => b.amount - a.amount).slice(0, 3) : [];
  // The case for qualifying harder is the losses, so they open the list.
  const harder = rep?.coach.text === "Qualify harder" ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && o.isSqo && o.isClosed && !o.isWon).sort((a, b) => b.closeDate.localeCompare(a.closeDate)).slice(0, 3) : [];
  const pushedSome = rep && losses && !defend.length ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && !o.isClosed && o.isSqo && moving(o)).sort((a, b) => a.closeDate.localeCompare(b.closeDate)).slice(0, 3) : [];
  const short = rep?.coach.text === "Close late-stage deals, then build Q1";
  const q4Open = rep ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && o.isSqo && !o.isClosed && quarterOf(o.closeDate) === CURRENT_QUARTER) : [];
  const q4Sum = q4Open.reduce((a, o) => a + o.amount, 0);
  const q4Lost = rep ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && o.isSqo && o.isClosed && !o.isWon && quarterOf(o.closeDate) === CURRENT_QUARTER) : [];
  const q4AllLost = rep ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && o.isClosed && !o.isWon && quarterOf(o.closeDate) === CURRENT_QUARTER).length : 0;
  const q4Won = rep ? ds.opportunities.filter((o) => o.ownerId === rep.repId && o.type === "New Logo" && o.isWon && quarterOf(o.closeDate) === CURRENT_QUARTER).length : 0;
  const why = [...new Set(q4Lost.map((o) => o.lossReason).filter(Boolean))].map((r) => ({ r: r!, n: q4Lost.filter((o) => o.lossReason === r).length })).sort((a, b) => b.n - a.n)[0];
  const record = q4Lost.length ? ` This quarter: ${q4Won} won, ${q4AllLost} lost${q4AllLost > 2 ? ` (${q4Lost.length} after qualifying, ${q4AllLost - q4Lost.length} disqualified)` : ""}${why && q4AllLost > 2 ? `, most often "${why.r.toLowerCase()}" (${why.n})` : ""}.` : "";
  const lossWhy = [...new Set(top.map((o) => (o.lossReason ?? "no reason logged").toLowerCase()))];
  const askRep = !rep ? "" : losses && top.length > 1 ? `The last ${top.length} losses had ${lossWhy.length === 1 ? "one reason" : `${lossWhy.length} reasons`}: ${lossWhy.join(", ")}. Agree one change to discovery.${record}` : rep.coach.text === "Qualify harder" && top[0] ? `Re-qualify the ${q4Open.length} open Q4 deals (${usd(q4Sum)}) against the exit criteria, starting with ${(defend[0] ?? top[0]).accountName}${defend[0] ? ", the largest in Commit" : ""}.${record}` : short ? `Work the late-stage deals for Q4, and agree a weekly SQO goal to build Q1 pipeline.` : closing && top.length ? `Set a dated next step on ${top.map((o) => o.accountName).join(", ")}.` : rep.coach.ask;
  // Opened from a forecast number: show how the listed deals turn into it.
  const onlyForecast = !isBare && f.status === "open" && f.type === "New Logo" && f.quarter === "current" && !f.ids && !f.flag && !f.dq && !f.forecast && !f.source && !f.stage && !f.q;
  const segRow = segments.length === 1 ? segs.find((s) => s.segment === segments[0]) : undefined;
  const shownSegs = segments.length ? segs.filter((s) => segments.includes(s.segment)) : segs;
  const segName = segments.join(" and ").replace(" and ", segments.length > 2 ? ", " : " and ");
  const wonHref = dealsHref({ segment: f.segment, owner: f.owner, status: "won", type: "New Logo", quarter: "current", title: `${rep?.repName ?? f.segment ?? "All"}: closed won this quarter` });
  const bridge = !onlyForecast ? null : rep?.score ? { won: rep.score.won, open: rep.score.openPipeline, rate: winRate(rep.segment), out: rep.score.winRateForecast } : segRow ? { won: segRow.won, open: segRow.openPipeline, rate: winRate(segRow.segment), out: winRateForecast(ds, segRow.segment) } : null;
  const total = deals.reduce((a, o) => a + o.amount, 0);
  const part = (name: string, xs: Opportunity[]) => (xs.length ? `${xs.length} ${name} (${usd(xs.reduce((a, o) => a + o.amount, 0))})` : "");
  const split = `${[part("open", deals.filter((o) => !o.isClosed)), part("won", deals.filter((o) => o.isWon)), part("lost", deals.filter((o) => o.isClosed && !o.isWon))].filter(Boolean).join(", ")}${flagged ? `; ${flagged} stale, pushed or weakly qualified` : ""}.`;
  const repName = (id: string) => ds.reps.find((r) => r.repId === id)?.repName ?? id;
  const active = (Object.keys(LABELS) as (keyof DealFilters)[]).filter((k) => f[k] !== undefined);
  // A filter with its own button below is switched there, so it gets no chip.
  const chips = active.filter((k) => !((k === "segment" && !f.owner) || (k === "status" && f.status === "open") || (k === "quarter" && f.quarter === "current") || (k === "forecast" && f.forecast === "commit") || (k === "type" && f.type === "New Logo") || k === "flag"));
  const without = (k: keyof DealFilters) => {
    const href = dealsHref({ ...f, [k]: undefined, title: (f.ids && k !== "ids") || (f.slipped && k !== "slipped") ? f.title : undefined });
    return href === "/deals" ? "/deals?all=1" : href;
  };
  // A quick filter inside a drill narrows it: the title counts what is left and names the filter.
  const quick = f.ids || f.slipped ? [segName, f.status === "open" ? "open" : undefined, f.quarter && !/quarter|Q4/.test(f.title ?? "") ? "closing Q4" : undefined, f.forecast, flags.map(flagName).join(" or "), f.dq ? "MEDDPICC gaps" : undefined].filter(Boolean) : [];
  // The count in a preset title is only true until it is narrowed.
  const drill = f.title && quick.length ? `${f.title.replace(/^The \d+ /, "The ").replace(/^\d+ (\w)/, (_, c: string) => c.toUpperCase())}: ${quick.join(", ")}` : f.title;
  const valueLabel = (k: keyof DealFilters) =>
    k === "owner" ? repName(f.owner!) : k === "quarter" ? "Q4 FY2026" : k === "dq" ? "MEDDPICC gaps" : k === "ids" ? `${f.ids!.length} selected` : k === "slipped" || k === "sqo" ? "yes" : String(f[k]);

  // Simple filters read as a sentence: "9 open ENT deals closing in Q4".
  const simple = active.every((k) => ["segment", "status", "quarter", "type", "flag", "q"].includes(k) || (k === "forecast" && f.forecast === "commit"));
  const count = `${deals.length.toLocaleString("en-US")} ${[f.status, segName, f.type === "New Logo" ? "new-logo" : f.type === "Expansion" ? "expansion" : undefined, f.forecast === "commit" ? "Commit" : undefined].filter(Boolean).join(" ")}`.trim();
  const plainTitle = simple ? `${count} deal${deals.length === 1 ? "" : "s"}${f.quarter ? " closing in Q4" : ""}${flags.length ? `, ${flags.map(flagName).join(" or ")}` : ""}${f.q ? ` matching “${f.q}”` : ""}` : `${deals.length.toLocaleString("en-US")} deal${deals.length === 1 ? " matches" : "s match"} these filters`;

  const sortLink = (key: NonNullable<DealFilters["sort"]>, label: string, arrow: string) => (
    <Link href={isBare ? (f.sort === key ? "/deals" : `/deals?sort=${key}`) : dealsHref({ ...f, sort: f.sort === key ? undefined : key })} scroll={false} aria-label={`Sort by ${label.toLowerCase()}${sorted === key ? " (on)" : ""}`} className={`hit gap-1 hover:underline ${sorted === key ? "font-semibold text-ink underline underline-offset-4" : ""}`}>
      {label} <span aria-hidden>{sorted === key ? arrow : <ArrowUpDown size={12} />}</span>
    </Link>
  );

  // Every deal that left the quarter this week is asked about, even past the first four.
  const leftNow = rep ? slippedDeals(ds).filter((d) => d.leftQuarter && d.opp.ownerId === rep.repId && !top.includes(d.opp)).map((d) => d.opp) : [];
  const asking = [...top, ...(losses ? [] : leftNow)].filter((o) => !defend.includes(o));
  // One or two flagged Q4 deals past the first four are listed too, so the list covers every deal the subtitle counts.
  const missed = losses || closing ? [] : q4Open.filter((o) => flaggedDeal(o) && !asking.includes(o) && !defend.includes(o));
  const rest = missed.length <= 2 ? [...asking, ...missed] : asking;
  const day = (o: Opportunity) => shortDate(o.closeDate).split(",")[0];
  const facts = (o: Opportunity) => openingFacts(o, dealFlags(o, p75));
  const topQuestion = (o: Opportunity) => openingQuestion(o, dealFlags(o, p75).map((x) => x.code));
  // What the AE agrees to before the 1:1 ends, covering every open deal discussed.
  // Deals that need the same thing share a line.
  const outcomes = new Map<string, string[]>();
  for (const o of [...defend, ...rest, ...pushedSome]) {
    if (o.isClosed) continue;
    const gap = dealQuality(o).fields.find((x) => x.status !== "ok")?.field;
    const out = o.forecastCategory === "Commit" ? " by Thursday, or move it out of Commit" : daysBetween(SNAPSHOT, o.closeDate) <= 14 ? " by Thursday, or move the close date" : " by the next 1:1";
    const what = `${o.closeDatePushes > 1 || !gap ? "a dated next step" : `${gap} confirmed`}${out}`;
    outcomes.set(what, [...(outcomes.get(what) ?? []), `${o.accountName} (${usd(o.amount)})`]);
  }
  const takeaways = [...outcomes].map(([what, names]) => `${names.join(", ").replace(/, ([^,]*)$/, " and $1")}: ${names.length > 1 ? what.replace("move it", "move them").replace("close date", "close dates") : what}`);
  // The headline's own action always comes first.
  const promise = !rep ? "" : ({
    "Agree a 30-day ramp plan": "A 30-day ramp plan with a weekly SQO target, agreed this week",
    "Qualify harder": "Every open Q4 deal re-checked against the exit criteria, starting this week",
    "Review recent losses": "One change to discovery calls, tried from this week",
    "Close late-stage deals, then build Q1": "A weekly SQO goal for Q1 pipeline, starting this week",
    "Set a meetings goal": "A weekly meetings goal",
    "Fix activity logging": "Email and calendar sync switched on by Friday",
  } as Record<string, string>)[rep.coach.text];
  if (promise) takeaways.unshift(promise);

  const filters = (
      <div className="rounded-xl border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
        {chips.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-ink-2">Filters:</span>
          {chips.map((k) => (
            <Link replace key={k} href={without(k)} className="rounded-full border border-black/15 px-2.5 py-1 hover:border-black/40" aria-label={`Remove filter ${LABELS[k]}`}>
              {LABELS[k]}: {valueLabel(k)} <X aria-hidden size={12} className="ml-0.5 inline" />
            </Link>
          ))}
        </div>}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
        <Form action="/deals" scroll={false} role="search" className="flex w-full max-w-md items-center gap-2">
          {Object.entries(f).map(([k, v]) => (v === undefined || k === "q" ? null : <input key={k} type="hidden" name={k} value={String(v)} />))}
          <DealSearch q={f.q} />
          <button type="submit" className="h-9 rounded-md border border-black/15 bg-white px-3 text-xs font-medium hover:border-black/40 max-sm:h-11">Search</button>
        </Form>
        <span className="flex flex-wrap items-center gap-x-4">
          {!isBare && <Link href="/deals" className="hit text-link hover:underline">Back to this week&apos;s deals</Link>}
          {active.length > 0 && <Link href="/deals?all=1" className="hit text-link hover:underline">All deals</Link>}
        </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 whitespace-nowrap text-xs">
          {(
            [
              ...(f.owner ? [] : [["Segment", SEGMENTS.map((s) => [s, "segment", s])]]),
              ["Only", [["New logo", "type", "New Logo"], ["Open", "status", "open"], ["Closing Q4", "quarter", "current"], ["Commit", "forecast", "commit"]]],
              ["Flagged", [["Stale", "flag", "stale"], ["Pushed 2+ times", "flag", "pushed"], ["Pushed this week", "flag", "slipped"], ["Weakly qualified", "flag", "weak"]]],
            ] as [string, [string, keyof DealFilters, string][]][]
          ).map(([name, options]) => [name, options.filter(([, k, value]) => {
            // Closed deals carry no flags.
            if (k === "flag" && f.status && f.status !== "open" && !flags.includes(value)) return false;
            // On a preset list, a button that would empty it or change nothing is not offered.
            if ((!f.ids && !f.slipped) || (k === "segment" ? segments : k === "flag" ? flags : [f[k]]).includes(value)) return true;
            const left = applyDealFilters(ds, { ...f, [k]: value }).length;
            return left > 0 && left < deals.length;
          })] as const).filter(([, options]) => options.length > 0).map(([name, options]) => (
            <div key={name} role="group" aria-label={name} className="flex items-center gap-1.5 max-sm:flex-wrap">
              <span className="font-medium text-ink-2">{name}:</span>
              {options.map(([label, k, value]) => {
                // Segments and flags add up (any of them matches); the others each narrow the list.
                const several = k === "segment" ? segments : k === "flag" ? flags : undefined;
                const on = several ? several.includes(value) : f[k] === value;
                const rest = several && options.map((o) => o[2]).filter((v) => (v === value ? !on : several.includes(v))).join(",");
                const next = { ...f, title: f.ids || f.slipped ? f.title : undefined, [k]: (several ? rest : on ? undefined : value) || undefined };
                const href = dealsHref(next);
                return (
                  <Link replace scroll={false} key={label} aria-current={on ? "true" : undefined} href={href === "/deals" ? "/deals?all=1" : href} className={segment(on)}>
                    {on && <Check aria-hidden size={12} className="mr-1" />}
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-4 text-xs sm:hidden"><span className="font-medium text-ink-2">Sort:</span>{sortLink("amount", "Amount", "↓")}{sortLink("close", "Close date", "↑")}</div>
        {flags.includes("pushed") && !f.owner && deals.length > 1 && (
          <div id="repeat-pushers" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-medium text-ink-2">By owner:</span>
            {repeatPushers({ ...ds, opportunities: deals }).slice(0, 8).map((p) => (
              <Link key={p.owner} className="hit text-link hover:underline" href={dealsHref({ ids: p.ids, title: `${p.owner}: deals pushed 2+ times` })}>
                {p.owner} ({p.deals})
              </Link>
            ))}
          </div>
        )}
      </div>
  );

  return (
    <>
      {(f.owner || f.ids || f.title) && !isBare && (
        <nav aria-label="Breadcrumb" className="mb-2 text-xs text-ink-2">
          <BackLink fallback="/pipeline" />
          {rep && !f.ids && <Crumb name={rep.repName} />}
        </nav>
      )}
      <PageHeader
        title={isBare ? `${flagged} of ${deals.length} open Q4 deals (${flaggedSum}) are stale, pushed or weakly qualified` : (drill ?? (rep && !f.ids ? `${rep.repName}: 1:1 view` : plainTitle))}
        lead={rep && deals.some((o) => o.isClosed) ? split : deals.length === 0 ? "Nothing to show with these filters." : f.slipped ? `${usd(deals.reduce((x, o) => x + (o.prev?.amount ?? o.amount), 0))} at last week's amounts, ${usd(total)} today, across ${deals.length} deal${deals.length === 1 ? "" : "s"}.` : `${usd(total)} across ${deals.length.toLocaleString("en-US")} deal${deals.length === 1 ? "" : "s"}${grouped && !f.forecast ? ". Commit deals come first, by close date, then the flagged ones" + (segments.length === 1 ? "" : " by manager") + ", largest first" : flagged && !isBare ? `; ${flagged} stale, pushed or weakly qualified` : ""}.${f.sort ? ` Sorted by ${{ amount: "amount, largest first", close: "close date, soonest first", stage: "stage, latest first" }[f.sort]}.` : ""}`}
      />

      {onlyForecast && !f.owner && !segRow && (
        <div className="tabular -mt-3 mb-4 text-sm">
          <p className="font-medium">How this makes the {usd(shownSegs.reduce((a, x) => a + winRateForecast(ds, x.segment), 0))} forecast</p>
          <ul>
            {shownSegs.map((x) => (
              <li key={x.segment}>{x.segment}: {usd(x.won)} won + {usd(x.openPipeline)} open × {pct(winRate(x.segment), 1)} past win rate = <span className="font-medium">{usd(winRateForecast(ds, x.segment))}</span></li>
            ))}
          </ul>
        </div>
      )}
      {bridge && (
        <p className="tabular -mt-3 mb-4 text-sm">
          <span className="font-medium">How this makes the forecast: </span>
          <Link className="text-link hover:underline" href={wonHref}>{usd(bridge.won)} won</Link> + {usd(bridge.open)} open × {pct(bridge.rate, 1)} past win rate = <span className="font-medium">{usd(bridge.out)}</span>
        </p>
      )}

      {rep && deals.length > 0 && (
        <section aria-label={`1:1 with ${rep.repName}`} className="mb-4 rounded-xl border border-[#e4e6ea] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <h2 className="lead-title font-semibold">For the 1:1 with {rep.repName.split(" ")[0]}: {rep.coach.text.charAt(0).toLowerCase() + rep.coach.text.slice(1)}</h2>
          <p className="mt-1 text-sm">{askRep.split("exit criteria").map((x, k) => <Fragment key={k}>{k > 0 && <Link className="text-link hover:underline" href="/glossary#letter-E">exit criteria</Link>}{x}</Fragment>)} <span className="text-ink-2">({MANAGERS[rep.segment]}, {computeRisks(ds).find((x) => x.id === `loose-${rep.repId}`)?.timing.split(",")[0].replace(/^/, "by ") ?? "this week"})</span></p>
          <dl className="tabular mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4 lg:grid-flow-col lg:grid-cols-none lg:auto-cols-fr lg:gap-x-4">
            {[
              ["FY26 attainment", pct(rep.attainment), "of quota to date"],
              ["Q4 forecast", usd(rep.score?.winRateForecast ?? 0), `${pct(rep.score?.projectedAttainment ?? null)} of quota${rep.score?.flags.includes("Loose qualification") ? `, overstated by ${usd(computeRisks(ds).find((x) => x.id === `loose-${rep.repId}`)?.impact ?? 0)}` : ""}`],
              ["Q4 won", usd(rep.score?.won ?? 0), `of ${usd(rep.score?.quota ?? 0)} quota, commit ${usd(rep.score?.commit ?? 0)}`],
              ["Coverage", ratioX(rep.score?.coverage ?? null), `needs ${ratioX(needed(rep.segment))}`],
              ["Win rate", rep.win?.closed ? pct(rep.win.winRate) : "–", `${rep.segment} team ${pct(winRate(rep.segment))}`],
              ...(rep.score?.ramp ? [["Ramp SQOs", `${rep.score.ramp.sqos} of ${rep.score.ramp.target}`, `due by day ${rep.score.daysSinceHire}`]] : []),
              ["Meetings a week", rep.act ? rep.act.meetings.toFixed(1) : "–", rep.act?.vsPeers ? `activity ${pct(rep.act.vsPeers)} of peers` : ""],
            ].map(([k, v, note]) => (
              <div key={k}>
                <dt className="text-xs text-ink-2">{k}</dt>
                <dd className="text-[16px] font-medium">{v}</dd>
                <dd className="text-xs text-ink-2">{note}</dd>
              </div>
            ))}
          </dl>
          {defend.length > 0 && <AskList who={rep.repName.split(" ")[0]} title="Commit deals to defend" deals={defend} note={(o) => `Closes ${day(o)}. ${facts(o)}`} question={topQuestion} />}
          {harder.length > 0 && <AskList who={rep.repName.split(" ")[0]} title={`The last ${harder.length === 3 ? "three losses" : "losses"}`} deals={harder} note={(o) => `Lost ${day(o)}${o.lostAtStage ? ` at ${stageShort(o.lostAtStage)}` : ""}: ${(o.lossReason ?? "no reason logged").toLowerCase()}.`} question={lossQuestion} />}
          {rest.length > 0 && (
            <AskList
              who={rep.repName.split(" ")[0]}
              title={losses ? "The last three losses" : defend.length ? "Other deals to ask about" : "Deals to ask about first"}
              deals={rest}
              note={(o) => losses ? `Lost ${day(o)}${o.lostAtStage ? ` at ${stageShort(o.lostAtStage)}` : ""}: ${(o.lossReason ?? "no reason logged").toLowerCase()}.` : `${closing ? `${stageShort(o.stage)}, closes ${day(o)}. ` : quarterOf(o.closeDate) !== CURRENT_QUARTER ? `Slipped to next quarter${deals.some((x) => x.oppId === o.oppId) ? "" : ", so not in the table below"}. ` : ""}${facts(o)}`}
              question={losses ? lossQuestion : topQuestion}
            />
          )}
          {pushedSome.length > 0 && <AskList who={rep.repName.split(" ")[0]} title="Open deals to ask about" deals={pushedSome} note={(o) => `Closes ${day(o)}. ${facts(o)}`} question={topQuestion} />}
          {takeaways.length > 0 && (
            <div className="mt-4 border-t border-[#e4e6ea] pt-4 text-sm">
              <h3 className="font-semibold">Leave the 1:1 with</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">{takeaways.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      {filters}

      <ScrollArea label="Deals" className="mt-4 rounded-xl [&_:is(th,td):first-child]:pl-5 [&_:is(th,td):last-child]:pr-5 max-sm:[&_:is(th,td):nth-child(2)]:pr-5 lg:overflow-visible border border-[#e4e6ea] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        {deals.length === 0 ? (
          <p className="p-5 text-sm text-ink-2">No deals match{f.q ? <> “{f.q}”. {active.length > 1 && <Link href={`/deals?q=${encodeURIComponent(f.q)}`} className="text-link hover:underline">Search all deals</Link>}{active.length > 1 && " or "}</> : " these filters."} <Link href="/deals" className="text-link hover:underline">{f.q && active.length > 1 ? "go back" : "Go back"} to this week&apos;s deals</Link></p>
        ) : (
          <table className="tabular w-full min-w-[300px] sm:min-w-[640px] text-sm">
            <caption className="sr-only">Deals matching the filters{grouped ? ", Commit deals first, then flagged deals" : ""}</caption>
            <thead className="border-b border-black/10 lg:sticky lg:top-14 lg:z-10 lg:[&_th]:bg-[linear-gradient(to_top,#d5d9e0_1px,#fff_1px)] lg:[&_th:first-child]:rounded-tl-xl lg:[&_th:last-child]:rounded-tr-xl">
              <tr>
                <Th>Account</Th>
                <Th right metric="amount" sort={sorted === "amount" ? "descending" : undefined}>{sortLink("amount", "Amount", "↓")}</Th>
                {!f.owner && <Th className="hidden sm:table-cell">Owner</Th>}
                <Th className="hidden sm:table-cell" metric="stage" sort={sorted === "stage" ? "descending" : undefined}>{sortLink("stage", "Stage", "↓")}</Th>
                <Th right className="hidden sm:table-cell" metric="closeDate" sort={sorted === "close" ? "ascending" : undefined}>{sortLink("close", "Close date", "↑")}</Th>
                {!allWon && <Th className="hidden sm:table-cell" metric="dealFlags">{deals.some((o) => o.isClosed && !o.isWon) ? "Flags or loss reason" : "Flags"}</Th>}
              </tr>
            </thead>
            <tbody>
              {deals.slice(0, PAGE).map((o, i) => {
                // The opening view lists flagged deals first; a heading marks where they end.
                // Flagged deals outside Commit are split by the manager who will ask about them.
                const same = (x: Opportunity) => tier(x) === tier(o) && (tier(o) !== 1 || x.segment === o.segment);
                const inGroup = grouped && (i === 0 || !same(deals[i - 1])) ? deals.filter(same) : null;
                const group = inGroup && `${tier(o) === 0 ? "Commit: confirm by Thursday's call, or move out" : tier(o) === 1 ? `Flagged: ${MANAGERS[o.segment]}'s ${o.segment} deals` : "No major flags"} (${inGroup.length}, ${usd(inGroup.reduce((a, x) => a + x.amount, 0))}${tier(o) === 0 ? `; ${inGroup.filter(flaggedDeal).length} flagged` : ""})`;
                const half = f.owner && !f.sort && !f.status && (i === 0 || settled(o) !== settled(deals[i - 1])) ? deals.filter((x) => settled(x) === settled(o)) : null;
                const dueSoon = closeFirst && deals[0].closeDate <= CALL_DATE && (i === 0 || (o.closeDate > CALL_DATE && deals[i - 1].closeDate <= CALL_DATE)) ? (i === 0 ? `Closes before Thursday's call (${deals.filter((x) => x.closeDate <= CALL_DATE).length})` : `Closes later (${deals.length - i})`) : null;
                const head = group ?? dueSoon ?? (half && `${["Open", "Won", "Lost"][settled(o)]} (${half.length}, ${usd(half.reduce((a, x) => a + x.amount, 0))})`);
                const flags = dealFlags(o, p75);
                const flagList = <DealFlagList o={o} flags={flags} lead={leadFlag} />;
                // One question per open Commit or flagged deal, the same wherever the deal is listed.
                const askable = !o.isClosed && !f.owner && (flaggedDeal(o) || (o.forecastCategory === "Commit" && quarterOf(o.closeDate) === CURRENT_QUARTER));
                const question = askable ? callQuestion(o, dealFlags(o, p75).map((x) => x.code)) : null;
                const amtChanged = o.prev && o.prev.amount !== o.amount;
                const dateChanged = o.prev && o.prev.closeDate !== o.closeDate;
                return (
                  <Fragment key={o.oppId}>
                  {head && <tr className="border-b border-black/5 bg-[#f6f7f9]"><th scope="colgroup" colSpan={6} className="px-2 py-2 text-left text-xs font-semibold sm:px-3">{head}</th></tr>}
                  <tr className="border-b border-black/5 hover:bg-black/[.02] [&>td]:align-top">
                    <td className="h-9 px-2 py-2 sm:px-3">
                      <Link href={`/deals/${o.oppId}`} className="font-medium text-link hover:underline">{o.accountName}</Link>
                      <div className="min-w-[150px] text-xs text-ink-2 sm:whitespace-nowrap">{o.oppId} · {o.segment}<span className="hidden sm:inline"> · {o.source}</span><span className="sm:hidden">{f.owner ? "" : ` · ${o.ownerName}`}<br />{o.isWon ? "Won" : o.isClosed ? "Lost" : stageShort(o.stage)}{!o.isClosed ? ` · ${o.forecastCategory}` : ""} · <span className="whitespace-nowrap">{o.isClosed ? "closed" : "closes"} {o.closeDate.startsWith(SNAPSHOT.slice(0, 4)) ? day(o) : shortDate(o.closeDate)}</span>{dateChanged && <span className="block">{`${o.closeDate > o.prev!.closeDate ? "pushed" : "pulled in"} from ${shortDate(o.prev!.closeDate).split(",")[0]}`}</span>}</span></div>
                      {flags.length > 0 && <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:hidden">{flagList}</div>}
                      {question && <div className="mt-1 text-xs text-ink sm:hidden"><span className="font-medium">Ask:</span> {question}</div>}
                    </td>
                    <td className="h-9 px-2 py-2 text-right sm:px-3">
                      {usd(o.amount, { exact: true })}
                      {amtChanged && <div className="whitespace-nowrap text-xs text-ink-2">was {usd(o.prev!.amount, { exact: true })}</div>}
                    </td>
                    {!f.owner && <td className="hidden h-9 whitespace-nowrap px-2 py-2 sm:table-cell sm:px-3">{o.ownerName}</td>}
                    <td className="hidden h-9 px-2 py-2 sm:table-cell sm:px-3">
                      <span className="whitespace-nowrap">{o.isWon ? "Won" : o.isClosed ? "Lost" : stageShort(o.stage)}</span>
                      <div className="whitespace-nowrap text-xs text-ink-2">
                        {[!o.isClosed && o.forecastCategory, o.prev && o.prev.stage !== o.stage && `was ${stageShort(o.prev.stage)}`, !o.prev && "new"].filter(Boolean).join(" · ")}
                      </div>
                    </td>
                    <td className="hidden h-9 px-2 py-2 text-right sm:table-cell sm:px-3">
                      <span className="whitespace-nowrap">{shortDate(o.closeDate)}</span>
                      {dateChanged && <div className="whitespace-nowrap text-xs text-ink-2">{o.closeDate > o.prev!.closeDate ? "pushed from" : "pulled in from"} {shortDate(o.prev!.closeDate).split(",")[0]}</div>}
                    </td>
                    {!allWon && <td className="hidden h-9 px-2 py-2 sm:table-cell sm:px-3">
                      {flags.length > 0 ? <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">{flagList}</div> : !o.isClosed && <span className="text-xs text-ink-2">–</span>}
                      {o.isClosed && !o.isWon && <span className="text-xs text-ink-2">{[o.lostAtStage && `Lost at ${stageShort(o.lostAtStage)}`, o.lossReason].filter(Boolean).join(": ")}</span>}
                      {question && <div className="mt-1 max-w-[400px] text-balance text-xs text-ink"><span className="font-medium">Ask:</span> {question}</div>}
                    </td>}
                  </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
        {deals.length > PAGE && <p className="p-3 text-xs text-ink-2">Showing the first {PAGE} of {deals.length.toLocaleString("en-US")} deals. The total above includes all of them.</p>}
      </ScrollArea>
    </>
  );
}
