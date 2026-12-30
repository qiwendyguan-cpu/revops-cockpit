"use client";
import Link from "next/link";
import { segment } from "@/lib/controls";
import { pct, shortDate, usd } from "@/lib/format";
import { SNAPSHOT } from "@/lib/metrics";
import { useLiveParams } from "@/lib/useLiveParams";
import { Section } from "./ui";

export interface PlanSegment { key: string; arr: number; /** Share of ARR lost in a year. */ rate: number }
/** A renewal within 90 days that needs a call. */
export interface Renewal { id: string; name: string; segment: string; date: string; arr: number; health: number | null; am: string; /** Facts from the account record. */ why: string; href: string | null }
/** A product a healthy customer doesn't own yet, at list price. */
export interface Offer { id: string; name: string; segment: string; product: string; value: number; am: string; href: string | null; /** When it renews, if on record: the natural day to add a product. */ renews: string | null; health: number | null }
interface Customer { id: string; segment: string; arr: number; am: string }
/** A customer with the day it renews, if on record. */
interface Dated extends Customer { name: string; renews: string | null; health: number | null }

const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
const short = (iso: string) => shortDate(iso).split(",")[0];
const and = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");
const total = (xs: { arr: number }[]) => xs.reduce((a, x) => a + x.arr, 0);
const read = (v: string | null, ok: RegExp) => new Map((v ?? "").split(",").filter((x) => ok.test(x)).map((x) => [x.slice(1), x[0]]));

/** From today's ARR to next year's goal, step by step, then the two ways to close it: renewals to save, by date, and products to sell, by segment. */
export function CustomerPlan({ today: allToday, target: allTarget, segments, customers: signed, renewals: due, later: weakLater, stalled: notLive, offers: toOffer, open: allOpen, offerWin, ams, sold: allSold, kept, subtitle }: { today: number; target: number; segments: PlanSegment[]; customers: Dated[]; renewals: Renewal[]; /** Health under 50, renewing after the 90 days. */ later: Customer[]; /** Customers whose onboarding has stalled. */ stalled: Customer[]; offers: Offer[]; /** Expected from open expansion deals. */ open: number; offerWin: number; ams: { name: string; attainment: number | null; open: number; openHref: string; sold: number }[]; /** Expansion sold in the last 12 months. */ sold: number; /** Net retention over the last 12 months, and the ARR it is measured on. */ kept: number | null; subtitle: string }) {
  const { sp, edit } = useLiveParams();
  /** Calls an AM can make in a week beside their other work. */
  const perWeek = Math.min(16, Math.max(4, Number(sp.get("cw") ?? 8) || 8));
  const out = read(sp.get("out"), /^[rx]./);
  const told = read(sp.get("off"), /^[wn]./);
  const mark = (key: "out" | "off", map: Map<string, string>, id: string, v: string) => { const next = new Map(map); if (next.get(id) === v) next.delete(id); else next.set(id, v); edit({ [key]: next.size ? [...next].map(([k, y]) => `${y}${k}`).join(",") : null }); };
  /** A called customer counts as its outcome; everyone else at the segment's loss rate. */
  const lossOf = (xs: Customer[]) => xs.reduce((a, c) => a + (out.get(c.id) === "r" ? 0 : out.get(c.id) === "x" ? c.arr : c.arr * (segments.find((s) => s.key === c.segment)?.rate ?? 0)), 0);
  const sellOf = (xs: Offer[]) => ({ won: xs.filter((o) => told.get(o.id) === "w").reduce((a, o) => a + o.value, 0), hope: xs.filter((o) => !told.has(o.id)).reduce((a, o) => a + o.value * offerWin, 0) });
  const [customers, renewals, later, stalled, offers] = [signed, due, weakLater, notLive, toOffer];
  // One account manager's share of the plan is their share of today's ARR, so the filter changes every figure on the page.
  const am = ams.find((a) => a.name === sp.get("am"));
  const mine = customers.filter((c) => !am || c.am === am.name);
  const part = total(mine) / Math.max(1, total(customers));
  const openAll = ams.reduce((a, x) => a + x.open, 0);
  /** Three goals to choose from: what is in sight, last year's expansion again, and the FY27 plan. */
  const sellAll = sellOf(offers);
  const sightAll = allToday - lossOf(customers) + allOpen + sellAll.won + sellAll.hope;
  const listed = offers.filter((o) => !told.has(o.id)).reduce((n, o) => n + o.value, 0);
  const GOALS = [
    { id: "sight", name: "What is in sight", v: sightAll },
    { id: "repeat", name: "Last year's expansion dollars again", v: Math.max(sightAll, allToday - lossOf(customers) + allSold) },
    { id: "plan", name: "FY27 plan", v: allTarget },
  ].map((g) => ({ ...g, short: Math.max(0, g.v - sightAll), rate: (g.v - sightAll + sellAll.hope) / Math.max(1, listed) }));
  const goal = GOALS.find((g) => g.id === sp.get("goal")) ?? GOALS[2];
  /** Each account manager's own number: the goal by share of today's ARR, or split so both need the same win rate. */
  const fairOn = sp.get("fair") === "1";
  const books = ams.map((a) => {
    const own = customers.filter((c) => c.am === a.name);
    const now = (allToday * total(own)) / Math.max(1, total(customers));
    const mineToo = offers.filter((o) => o.am === a.name);
    const s = sellOf(mineToo);
    const lose = lossOf(own);
    const deals = (allOpen * a.open) / Math.max(1, openAll);
    return { a, now, lose, deals, ...s, sure: now - lose + deals + s.won, list: mineToo.filter((o) => !told.has(o.id)).reduce((n, o) => n + o.value, 0), share: (goal.v * now) / allToday };
  });
  const evenRate = books.reduce((n, b) => n + b.share - b.sure, 0) / Math.max(1, books.reduce((n, b) => n + b.list, 0));
  const people = books.map((b) => { const aim = fairOn ? b.sure + evenRate * b.list : b.share; return { ...b, aim, rate: (aim - b.sure) / Math.max(1, b.list), ends: b.sure + b.hope }; });
  const [hard, easy] = [...people].sort((p, q) => (q.share - q.sure) / Math.max(1, q.list) - (p.share - p.sure) / Math.max(1, p.list));
  const shift = easy ? easy.sure + evenRate * easy.list - easy.share : 0;
  const [today, target] = [allToday * part, am ? people.find((b) => b.a === am)!.aim : goal.v];
  const open = allOpen * (am ? am.open / Math.max(1, openAll) : 1);
  const losing = lossOf(mine);
  const sells = offers.filter((o) => !am || o.am === am.name);
  const { won, hope } = sellOf(sells);
  const gap = Math.max(0, target - (today - losing + open + won + hope));
  const calls = renewals.filter((r) => !am || r.am === am.name).sort((a, b) => a.date.localeCompare(b.date) || b.arr - a.arr);
  const left = calls.filter((r) => !out.has(r.id));
  const big = [...left].sort((a, b) => b.arr - a.arr)[0];
  const who = am ? [am.name] : ams.map((a) => a.name);
  const [answers, set] = [calls.filter((r) => out.has(r.id)).length + sells.filter((o) => told.has(o.id)).length, out.size + told.size];
  /** The weeks are planned for the whole team, so a transfer holds whichever AM is on show. */
  const everyone = ams.map((a) => a.name);
  const buttons = (key: "out" | "off", map: Map<string, string>, id: string, name: string, opts: [string, string][]) => <span role="group" aria-label={`Outcome for ${name}`} className="flex gap-1 text-xs">{opts.map(([v, l]) => <button key={v} type="button" aria-pressed={map.get(id) === v} onClick={() => mark(key, map, id, v)} className={segment(map.get(id) === v)}>{l}</button>)}</span>;
  /** Renewals to save and products to sell as one list of calls, by date; customers with no renewal date come last, healthiest first. */
  const work = [
    ...renewals.map((r) => ({ id: r.id, segment: r.segment, am: r.am, save: true, name: r.name, href: r.href, date: r.date as string | null, amount: r.arr, health: r.health, tag: "Save", note: `${r.segment}, ${r.am.split(" ")[0]}${r.why ? `. ${r.why.replace(/^./, (c) => c.toUpperCase())}` : ""}`, done: out.has(r.id) })),
    ...offers.map((o) => ({ id: o.id, segment: o.segment, am: o.am, save: false, name: o.name, href: o.href, date: o.renews, amount: o.value, health: o.health, tag: `Sell ${o.product}`, note: `${o.segment}, ${o.am.split(" ")[0]}`, done: told.has(o.id) })),
  ].sort((p, q) => (p.date ?? "9").localeCompare(q.date ?? "9") || (p.date ? 0 : (q.health ?? 0) - (p.health ?? 0)) || q.amount - p.amount || p.id.localeCompare(q.id));
  /** What a call is worth: the ARR a renewal would lose at its segment's rate, or an offer at the share that is won. */
  const worthOf = (c: (typeof work)[number]) => (c.save ? c.amount * (segments.find((s) => s.key === c.segment)?.rate ?? 0) : c.amount * offerWin);
  // Set before any answer, so no call moves once it is made.
  const ranked = [...work].sort((p, q) => worthOf(q) - worthOf(p) || p.id.localeCompare(q.id));
  const monday = (k: number) => plus(SNAPSHOT, 3 + k * 7);
  /** One AM's weeks: renewals due within 30 days of the week first, then whatever a call is worth most on. */
  const plan = (xs: typeof work) => {
    const wait = [...xs];
    const out: typeof work = [];
    for (let k = 0; wait.length; k++) {
      const due = wait.filter((c) => c.save && c.date! <= plus(monday(k), 30)).sort((p, q) => p.date!.localeCompare(q.date!));
      for (const c of [...due, ...wait.filter((c) => !due.includes(c))].slice(0, perWeek)) { out.push(c); wait.splice(wait.indexOf(c), 1); }
    }
    return out;
  };
  const queue = new Map(everyone.map((n) => [n, plan(ranked.filter((c) => c.am === n))]));
  /** Offers the busier AM can pass on, so both finish together. */
  const [busy, free] = [...everyone].sort((p, q) => queue.get(q)!.length - queue.get(p)!.length);
  const spareCalls = everyone.length === 2 ? Math.floor((queue.get(busy)!.length - queue.get(free)!.length) / 2) : 0;
  const even = sp.get("even") === "1" && spareCalls > 0;
  if (even) { const from = queue.get(busy)!; const move = new Set(from.filter((c) => !c.save).slice(-spareCalls)); queue.set(free, plan(ranked.filter((c) => c.am === free || move.has(c)))); queue.set(busy, plan(ranked.filter((c) => c.am === busy && !move.has(c)))); }
  const weeksOf = (n: string) => Math.ceil(queue.get(n)!.length / perWeek);
  const weekOf = (n: string, k: number) => queue.get(n)!.slice(k * perWeek, (k + 1) * perWeek);
  const lastWeek = Math.max(1, ...who.map(weeksOf));
  const week = Math.min(lastWeek - 1, Math.max(0, Number(sp.get("wk") ?? 0) || 0));
  const week1 = who.flatMap((n) => weekOf(n, 0));
  const value = (xs: typeof work) => xs.filter((c) => !c.done).reduce((n, c) => n + worthOf(c), 0);
  const tall = Math.max(1, ...who.flatMap((n) => Array.from({ length: weeksOf(n) }, (_, k) => value(weekOf(n, k)))));
  const [myLater, myStalled] = [later, stalled].map((xs) => xs.filter((c) => !am || c.am === am.name));
  const short$ = gap;
  const widest = Math.max(1, ...people.map((b) => Math.max(b.aim, b.ends)));
  /** The likely loss in three parts, by what has to happen: call, watch until due, or get a date first. */
  const listedIds = new Set(calls.map((c) => c.id));
  const undated = mine.filter((c) => !c.renews);
  const dated = mine.filter((c) => c.renews && !listedIds.has(c.id));
  const undatedLoss = lossOf(undated);
  const places = [
    { id: "none", name: "No renewal date on record", xs: undated, loss: undatedLoss, tone: "bg-[#cf6a6b]", todo: `${and(who.map((n) => `${n.split(" ")[0]} dates ${undated.filter((c) => c.am === n).length}`))} by December 1, largest first` },
    { id: "dated", name: "Dated, not on the call list", xs: dated, loss: lossOf(dated), tone: "bg-[#e9b9b9]", todo: "Healthy or due after 90 days: call as they come due" },
    { id: "list", name: "On the call list", xs: mine.filter((c) => listedIds.has(c.id)), loss: lossOf(mine.filter((c) => listedIds.has(c.id))), tone: "bg-[#8f3334]", todo: "In the weeks below, renewals first" },
  ].filter((p) => p.xs.length);
  const place = places.find((p) => p.id === sp.get("loss")) ?? places[0];
  const nameOf = (c: (typeof work)[number]) => (c.href ? <Link className="font-medium text-link hover:underline" href={c.href}>{c.name}</Link> : <span className="font-medium">{c.name}</span>);
  const firstName = (n: string) => n.split(" ")[0];
  const steep = people.filter((b) => b.rate > 1);
  const flat = goal.v <= allToday;

  return (
    <Section
      title={flat && !am ? `What is in sight only holds customers at ${usd(goal.v)}, so new logos would have to bring ${usd(allTarget - goal.v)} more` : `${am ? `${firstName(am.name)}'s customers` : "Customers"} must ${target > today ? `grow from ${usd(today)} to` : "hold"} ${usd(target)}${short$ > 1000 ? `, and ${usd(short$)} of it has no source yet` : ", and every dollar has a source"}${!am && steep.length ? `: ${and(steep.map((b) => firstName(b.a.name)))} would miss even by selling every offer` : ""}`}
      takeaway={`Do: ${undatedLoss > 1000 ? `put a renewal date on the ${undated.length} customers without one by December 1 (${usd(undatedLoss)} of likely loss). Then ` : ""}${value(week1) > 0 ? `make the week of Nov 16's ${week1.filter((c) => !c.done).length} calls, worth ${usd(value(week1))}${left.length ? `, starting with ${left[0].name}, who renews first (${short(left[0].date)})${left[0] !== big ? `, and ${big.name}, the largest at risk (${usd(big.arr)})` : ""}` : ""}.` : "this week's calls are made, so start on next week's."} ${goal.id !== "plan" ? `Then change the FY27 plan to ${pct(goal.v / allToday)}: new logos have to bring ${usd(allTarget - goal.v)} more.` : gap > 1000 ? `Calls alone won't close the gap: ${am ? `${firstName(am.name)} needs ${pct(people.find((b) => b.a === am)!.rate)}` : `the plan needs ${pct(goal.rate)}`} of offers won, against ${pct(offerWin)} now, so the CRO picks a goal we can sign.` : ""} Owner: ${and(who)} for the calls and offers, the CRO for the goal.`}
      subtitle={subtitle}
      actions={<div role="group" aria-label="Account manager" className="flex flex-wrap gap-1.5 text-xs">{[null, ...ams].map((a) => <button key={a?.name ?? "all"} type="button" aria-pressed={(a?.name ?? "") === (am?.name ?? "")} onClick={() => edit({ am: a?.name ?? null, wk: null })} className={segment((a?.name ?? "") === (am?.name ?? ""))}>{a ? a.name.split(" ")[0] : "Both AMs"}</button>)}</div>}
    >
      <div className="tabular text-sm">
        <div role="group" aria-label="Goal for existing customers" className="flex flex-wrap items-center gap-1.5 text-xs"><span className="mr-1 font-medium">Goal</span>{GOALS.map((g) => <button key={g.id} type="button" aria-pressed={g === goal} onClick={() => edit({ goal: g.id === "plan" ? null : g.id })} className={segment(g === goal)}>{g.name} {usd(g.v)}<span className="ml-1 font-normal text-ink-2">{pct(g.v / allToday)}</span></button>)}{!am && goal.id !== "plan" && <Link className="ml-2 font-medium text-link hover:underline" href={`/planner?nrr=${(goal.v / allToday).toFixed(2)}`}>See the hiring plan at {pct(goal.v / allToday)} →</Link>}</div>
        <div aria-live="polite" className="mt-4">
          <h3 className="text-base font-semibold">Share of offers each account manager must win: {people.map((b) => `${firstName(b.a.name)} ${pct(Math.max(0, b.rate))}`).join(", ")}, against {pct(offerWin)} now</h3>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">{([["bg-[#4c5b73]", "Kept after likely losses"], ["bg-[#5a9a70]", "Open deals"], ["bg-[#a9c9b4]", `Offers, at the ${pct(offerWin)} we win`], ["border border-[#a9c9b4] bg-white", "The other offers"], ["w-0.5 bg-ink", "Goal"]] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 ${c.startsWith("w-") ? "" : "w-2.5"} ${c}`} />{l}</span>)}</p>
          <div className="mt-2">{people.filter((b) => !am || b.a === am).map((b) => { const reach = b.sure + b.list; const scale = Math.max(widest, ...people.map((x) => x.sure + x.list)); const at = (v: number) => `${(Math.max(0, v) / scale) * 100}%`; return (
            <div key={b.a.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1.5 border-t border-black/[.07] py-3 md:grid-cols-[150px_minmax(0,1fr)_150px]">
              <span><span className="font-semibold">{b.a.name}</span><span className="block text-xs text-ink-2">{usd(b.now)} today, goal {usd(b.aim)}</span></span>
              <span className="max-md:col-span-2 max-md:row-start-2">
                <span role="img" aria-label={`Kept ${usd(b.now - b.lose)}, open deals ${usd(b.deals + b.won)}, offers likely won ${usd(b.hope)}, all offers ${usd(b.list)}, goal ${usd(b.aim)}`} className="relative block h-8">
                  {([[0, b.now - b.lose, "bg-[#4c5b73]"], [b.now - b.lose, b.deals + b.won, "bg-[#5a9a70]"], [b.sure, b.hope, "bg-[#a9c9b4]"], [b.ends, reach - b.ends, "border border-[#a9c9b4] bg-white"]] as const).map(([from, v, tone]) => v > 0 && <span key={tone} className={`absolute inset-y-1 ${tone}`} style={{ left: at(from), width: `calc(${at(from + v)} - ${at(from)})` }} />)}
                  <span className="absolute -inset-y-0.5 w-0.5 bg-ink" style={{ left: at(b.aim) }} />
                </span>
                <span className="block text-xs text-ink-2">Kept {usd(b.now - b.lose)}, open deals {usd(b.deals + b.won)}, offers {usd(b.hope)} of {usd(b.list)}{b.aim > reach + 1000 ? <span className="font-medium text-[#a32020]">. Selling every offer still leaves {usd(b.aim - reach)}</span> : ""}</span>
              </span>
              <span className="text-right"><strong className={`text-xl font-semibold ${b.rate > 1 ? "text-[#a32020]" : ""}`}>{pct(Math.max(0, b.rate))}</strong><span className="block text-xs text-ink-2">{b.aim - b.ends > 1000 ? `of offers to win, ${usd(b.aim - b.ends)} short` : "of offers to win, in sight"}</span></span>
            </div>
          ); })}</div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-2">
            {easy && Math.abs(shift) > 10_000 && <button type="button" aria-pressed={fairOn} onClick={() => edit({ fair: fairOn ? null : "1" })} className={segment(fairOn)}>{fairOn ? "✓ " : ""}Move {usd(shift)} of {firstName(hard.a.name)}&apos;s goal to {firstName(easy.a.name)}, so both need {pct(evenRate)}</button>}
            {kept !== null && !am && <span>Net retention was {pct(kept)} last year on a smaller base; the plan asks for {pct(allTarget / allToday)}.</span>}
            {set > 0 && <span>{answers > 0 ? `Counts ${answers} answer${answers === 1 ? "" : "s"}. ` : ""}<button type="button" onClick={() => edit({ out: null, off: null })} className="hit font-medium text-link hover:underline">Clear {answers === set ? "them" : `all ${set}`}</button></span>}
          </div>
        </div>

        <section aria-label="Where the loss sits" className="mt-8">
          <h3 className="text-base font-semibold">{usd(losing)} is likely lost, and {pct(undatedLoss / Math.max(1, losing))} of it sits with customers who have no renewal date: pick a part to see who</h3>
          <div role="group" aria-label="Where the loss sits" className="mt-3 flex gap-1">{places.map((p) => <button key={p.id} type="button" aria-pressed={p === place} aria-label={`${p.name}: ${usd(p.loss)}`} onClick={() => edit({ loss: p.id })} className={`h-9 min-w-3 ${p.tone} ${p === place ? "outline-2 outline-offset-1 outline-[#257de0]" : "hover:opacity-80"}`} style={{ flexGrow: p.loss, flexBasis: 0 }} />)}</div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">{places.map((p) => <button key={p.id} type="button" aria-pressed={p === place} onClick={() => edit({ loss: p.id })} className={`rounded-lg border px-3 py-2 text-left ${p === place ? "border-[#257de0] bg-[#e9f2fc] ring-1 ring-[#257de0]" : "border-black/15 bg-white hover:border-black/45"}`}><span className="flex items-center gap-1.5 text-xs"><span aria-hidden className={`size-2.5 ${p.tone}`} />{p.name}</span><strong className="text-lg font-semibold">{usd(p.loss)}</strong><span className="block text-xs text-ink-2">{p.todo}</span></button>)}</div>
          <div aria-live="polite"><p className="mt-3 text-xs text-ink-2">{place.xs.length > 9 ? `The 9 with the most likely loss of ${place.xs.length}. ` : ""}Likely lost = ARR at the segment&apos;s loss rate last year: {segments.map((s) => `${s.key} ${pct(s.rate)}`).join(", ")}.</p>
            <ul className="mt-1 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">{[...place.xs].sort((p, q) => lossOf([q]) - lossOf([p]) || p.id.localeCompare(q.id)).slice(0, 9).map((c) => <li key={c.id} className="flex items-baseline justify-between gap-3 border-b border-black/[.07] py-1.5"><span className="min-w-0"><span className="font-medium">{c.name}</span><span className="block text-xs text-ink-2">{firstName(c.am)}, {c.renews ? `renews ${short(c.renews)}` : "no renewal date"}, <span className={(c.health ?? 100) < 60 ? "font-medium text-[#a32020]" : ""}>health {c.health ?? "unknown"}</span></span></span><span className="text-right">{usd(lossOf([c]))}<span className="block text-xs text-ink-2">of {usd(c.arr)}</span></span></li>)}</ul></div>
        </section>

        <section aria-label="Calls to make" className="mt-8">
          <h3 className="text-base font-semibold">{everyone.length === 2 && !even && spareCalls > 0 ? `${busy.split(" ")[0]} needs ${weeksOf(busy)} weeks to make every call, ${free.split(" ")[0]} ${weeksOf(free)}` : `Every call is made in ${lastWeek} weeks`}: pick a week to see who to call</h3>
          <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <label className="flex items-center gap-2"><span>Calls a week for each AM</span><input type="range" min={4} max={16} step={1} value={perWeek} aria-valuetext={`${perWeek} calls a week`} onChange={(e) => edit({ cw: e.target.value === "8" ? null : e.target.value, wk: null })} className="w-32 accent-[#257de0]" /><strong className="w-5 font-semibold">{perWeek}</strong></label>
            {spareCalls > 0 && <button type="button" aria-pressed={even} onClick={() => edit({ even: even ? null : "1", wk: null })} className={segment(even)}>{even ? "✓ " : ""}{free.split(" ")[0]} takes {spareCalls} of {busy.split(" ")[0]}&apos;s offers</button>}
            <span className="flex items-center gap-1.5 text-ink-2"><span aria-hidden className="size-2.5 bg-[#cf6a6b]" />Renewals to save</span><span className="flex items-center gap-1.5 text-ink-2"><span aria-hidden className="size-2.5 bg-[#7fb08f]" />Products to sell</span>
          </div>
          <div className="mt-4 space-y-3">{who.map((n) => <div key={n} role="group" aria-label={`${n}'s weeks`} className="grid items-end gap-x-4 gap-y-1 sm:grid-cols-[130px_minmax(0,1fr)]">
            <span><span className="font-semibold">{n}</span><span className="block text-xs text-ink-2">{queue.get(n)!.filter((c) => !c.done).length} calls, {usd(value(queue.get(n)!))}</span></span>
            <span className="grid gap-1" style={{ gridTemplateColumns: `repeat(${lastWeek}, minmax(0, 1fr))` }}>{Array.from({ length: lastWeek }, (_, k) => { const xs = weekOf(n, k); const [s, o] = [value(xs.filter((c) => c.save)), value(xs.filter((c) => !c.save))]; return xs.length ? <button key={k} type="button" aria-pressed={k === week} aria-label={`${n}, week of ${short(monday(k))}: ${xs.length} calls worth ${usd(s + o)}`} title={`Week of ${short(monday(k))}: ${usd(s + o)}`} onClick={() => edit({ wk: k ? String(k) : null })} className={`flex h-16 flex-col justify-end border-b-2 ${k === week ? "border-[#257de0] bg-[#e9f2fc]" : "border-black/20 bg-[#f6f7f9] hover:bg-[#dfe5ec]"}`}><span aria-hidden className="mx-[12%] bg-[#cf6a6b]" style={{ height: `${(s / tall) * 92}%` }} /><span aria-hidden className="mx-[12%] bg-[#7fb08f]" style={{ height: `${(o / tall) * 92}%` }} /></button> : <span key={k} />; })}</span>
          </div>)}
            <div aria-hidden className="grid gap-x-4 text-xs text-ink-2 sm:grid-cols-[130px_minmax(0,1fr)]"><span className="max-sm:hidden" /><span className="grid gap-1" style={{ gridTemplateColumns: `repeat(${lastWeek}, minmax(0, 1fr))` }}>{Array.from({ length: lastWeek }, (_, k) => <span key={k} className={`overflow-visible whitespace-nowrap ${k === week ? "font-semibold text-ink" : ""}`}>{k % Math.ceil(lastWeek / 5) === 0 ? (k ? short(monday(k)) : "Nov 16") : ""}</span>)}</span></div>
          </div>
          <div aria-live="polite" className={`mt-5 grid gap-x-8 gap-y-6 ${who.length > 1 ? "lg:grid-cols-2" : ""}`}>
            {who.map((n) => { const xs = [...weekOf(n, week)].sort((p, q) => Number(q.save) - Number(p.save) || (p.save ? p.date!.localeCompare(q.date!) : worthOf(q) - worthOf(p)) || p.id.localeCompare(q.id)); return <section key={n} aria-label={`${n}'s calls`} className="min-w-0">
              <h4 className="flex flex-wrap justify-between gap-x-4 border-b-2 border-ink/70 pb-1.5"><span><span className="font-semibold">{n.split(" ")[0]}, week of {short(monday(week))}</span> <span className="text-ink-2">{xs.length ? `${xs.filter((c) => !c.done).length} call${xs.filter((c) => !c.done).length === 1 ? "" : "s"} to make` : "no calls left"}</span></span><span className="font-semibold">{usd(value(xs))}</span></h4>
              <ul>{xs.map((c) => <li key={c.tag + c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-black/[.07] py-1.5 sm:grid-cols-[minmax(0,1fr)_64px_118px]">
                <span className="min-w-0">{nameOf(c)}<span className="block text-xs text-ink-2">{c.save ? <><span className="font-medium text-[#a32020]">Renews {short(c.date!)}</span>, health {c.health ?? "unknown"}{c.note.includes(". ") ? `. ${c.note.split(". ").slice(1).join(". ")}` : ""}</> : <><span className="font-medium text-ink">Sell {c.tag.replace("Sell ", "")}</span>{c.date ? `, renews ${short(c.date)}` : ""}{n !== c.am ? `, for ${c.am.split(" ")[0]}` : ""}</>}</span></span>
                <span className="text-right font-medium">{usd(worthOf(c))}<span className="block text-xs font-normal text-ink-2">of {usd(c.amount)}</span></span>
                <span className="flex justify-end max-sm:col-span-2 max-sm:justify-start">{c.save ? buttons("out", out, c.id, c.name, [["r", "Renews"], ["x", "Lost"]]) : buttons("off", told, c.id, c.name, [["w", "Sold"], ["n", "No"]])}</span>
              </li>)}</ul>
            </section>; })}
          </div>
          <p className="mt-3 text-xs text-ink-2">Renewals due within 30 days come first, then the calls worth most. Worth = what a renewal would lose at its segment&apos;s loss rate, or an offer at the {pct(offerWin)} that are won. Names in blue open the record.</p>
        </section>
        <p className="mt-5 text-xs text-ink-2">
          {myLater.length > 0 && `${myLater.length} more customer${myLater.length === 1 ? "" : "s"} (${usd(total(myLater))}) with health under 50 renew${myLater.length === 1 ? "s" : ""} after the 90 days. `}
          {myStalled.length > 0 && <>{myStalled.length} new customer{myStalled.length === 1 ? " has" : "s have"} a stalled onboarding ({usd(total(myStalled))}): <Link className="text-link hover:underline max-sm:py-1" href="/analysis/onboarding">get them live first →</Link></>}
        </p>
        <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs"><Link className="text-link hover:underline max-sm:py-1" href="/analysis/retention/customers?list=lost">Customers we lost →</Link><Link className="text-link hover:underline max-sm:py-1" href="/analysis/retention/customers?list=governance">Regulated customers to offer Governance →</Link></p>
      </div>
    </Section>
  );
}
