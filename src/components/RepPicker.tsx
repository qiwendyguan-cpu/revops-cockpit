"use client";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { MANAGERS } from "@/lib/team";
import { Section } from "./ui";
import { keepInView, segment } from "@/lib/controls";
import { pct, shortDate, usd } from "@/lib/format";
import { SNAPSHOT } from "@/lib/metrics";
import { useLiveParams } from "@/lib/useLiveParams";

type Part = { value: number; /** The AE's own figure, and what it is read against. */ own: string; ref: string };
export interface RepPlan {
  id: string; name: string; segment: string;
  /** FY to date, and this quarter's forecast, as shares of quota. */
  attainment: number | null; q4: number | null;
    /** Closed minus quota to date. */
  short: number;
  /** What each cause added or cost; null when there are too few closed deals to say. */
  parts: { volume: Part; win: Part; size: Part } | null;
  closed: number;
  /** New opportunities in the last eight weeks, and how many a full quota takes. */
  now: number; need: number;
  /** Agreed action, the same as on the AE's 1:1 page. */
  action: string; ask: string; href: string;
  /** The segment win rate the forecast puts on open deals. */ rate: number;
  openCount: number; openArr: number;
  /** This quarter: quota, closed, and what open Commit and other deals add at the segment's win rate. */
  land: { quota: number; won: number; commit: number; other: number };
  /** How many of the largest open deals it takes to reach quota; null when all of them together fall short. */
  takes: number | null;
  deals: { id: string; name: string; stage: string; close: string; amount: number; category: string; /** What could stop it, from the deal record. */ risks: string[] }[];
  lostHref: string | null;
}

/** Under this chance of quota, the week is better spent on next quarter. */
const LONG_SHOT = 0.2;
const CAUSES = [["volume", "Deal count"], ["win", "Win rate"], ["size", "Deal size"]] as const;
const COLS = "grid-cols-[minmax(0,1fr)_72px_76px] md:grid-cols-[116px_minmax(0,1fr)_64px_82px] xl:grid-cols-[112px_minmax(0,1fr)_122px_60px_78px]";
/** Dollars the forecast falls short of the quarter's quota. */
const shortOf = (r: RepPlan) => Math.max(0, r.land.quota - r.land.won - r.land.commit - r.land.other);
const signed = (v: number) => (Math.abs(v) < 500 ? "$0" : `${v < 0 ? "−" : "+"}${usd(Math.abs(v))}`);
const day = (d: string) => shortDate(d).split(",")[0];

/** Where each AE lands this quarter, on one scale. The one picked opens underneath. */
export function RepPicker({ reps, subtitle, children }: { reps: RepPlan[]; subtitle: string; children: ReactNode }) {
  const { sp, edit } = useLiveParams();
  // Calls made in the deal lists: "w" for won, "l" for lost, "s" for slipped past the quarter. The rest stay at the win rate.
  const calls = new Map((sp.get("calls") ?? "").split(",").filter(Boolean).map((x) => [x.slice(1), x[0]] as const));
  const call = (id: string, v: "w" | "l" | "s", rep: string | null) => { const next = new Map<string, string>(calls); if (next.get(id) === v) next.delete(id); else next.set(id, v); edit({ calls: next.size ? [...next].map(([k, y]) => `${y}${k}`).join(",") : null, rep }); };
  const landOf = (r: RepPlan) => {
    if (!r.deals.some((d) => calls.has(d.id))) return { ...r.land, called: 0 };
    const sum = (f: (d: RepPlan["deals"][number]) => boolean) => r.deals.filter(f).reduce((a, d) => a + d.amount, 0);
    return { quota: r.land.quota, won: r.land.won, called: sum((d) => calls.get(d.id) === "w"), commit: sum((d) => !calls.has(d.id) && d.category === "Commit") * r.rate, other: sum((d) => !calls.has(d.id) && d.category !== "Commit") * r.rate };
  };
  const forecast = (r: RepPlan) => { const l = landOf(r); return l.won + l.called + l.commit + l.other; };
  const lack = (r: RepPlan) => Math.max(0, r.land.quota - forecast(r));
  /** What is left to close, and the open deals that could: calls count as their outcome. */
  const race = (r: RepPlan, said: Map<string, string> = calls) => {
    const alive = r.deals.filter((d) => !said.has(d.id)).sort((a, b) => b.amount - a.amount);
    const left = r.land.quota * 0.995 - r.land.won - r.deals.filter((d) => said.get(d.id) === "w").reduce((a, d) => a + d.amount, 0);
    let run = 0;
    const takes = left <= 0 ? 0 : alive.findIndex((d) => (run += d.amount) >= left) + 1 || null;
    return { alive, left, takes };
  };
  /** The must-win deals: the fewest wins that reach quota and, of the ways to do it, the most committed deals, then the earliest to close. */
  const pathOf = (r: RepPlan, said: Map<string, string> = calls) => {
    const { alive, left, takes } = race(r, said);
    if (!takes) return new Set<string>();
    const cost = (d: RepPlan["deals"][number]) => (d.category === "Commit" ? 0 : 1000) + (Date.parse(d.close) - Date.parse(SNAPSHOT)) / 86_400_000;
    let best = { cost: Infinity, ids: [] as string[] };
    const go = (k: number, n: number, need: number, c: number, ids: string[]) => {
      if (c >= best.cost) return;
      if (!n) { if (need <= 0) best = { cost: c, ids }; return; }
      // Deals run largest first, so once the next few can't reach it, no later ones can.
      if (k + n > alive.length || alive.slice(k, k + n).reduce((a, d) => a + d.amount, 0) < need) return;
      go(k + 1, n - 1, need - alive[k].amount, c + cost(alive[k]), [...ids, alive[k].id]);
      go(k + 1, n, need, c, ids);
    };
    go(0, takes, left, 0, []);
    return new Set(best.ids);
  };
  /** The odds that enough of them close. */
  const odds = (r: RepPlan, said: Map<string, string> = calls) => {
    const { alive, left } = race(r, said);
    const rest = alive.map((_, k) => alive.slice(k).reduce((a, d) => a + d.amount, 0));
    const go = (k: number, need: number): number => (need <= 0 ? 1 : k >= alive.length || rest[k] < need ? 0 : r.rate * go(k + 1, need - alive[k].amount) + (1 - r.rate) * go(k + 1, need));
    return go(0, left);
  };
  const chance = new Map(reps.map((r) => [r.id, odds(r)]));
  /** The odds before any call. */
  const before = new Map(reps.map((r) => [r.id, odds(r, new Map())]));
  const pc = (v: number) => (v >= 0.995 ? "Sure" : v > 0 && v < 0.01 ? "<1%" : pct(v));
  // Most dollars short first, set before any call, so no row moves while deals are called.
  const order = [...reps].sort((a, b) => shortOf(b) - shortOf(a) || (a.q4 ?? 0) - (b.q4 ?? 0));
  /** One word for where the quarter stands, from the odds after any calls. */
  const stand = (r: RepPlan) => { const p = chance.get(r.id)!; return race(r).left <= 0 ? "At quota" : p >= 0.5 ? "On course" : p >= LONG_SHOT ? "At risk" : "Long shot"; };
  const was = (r: RepPlan) => { const p = before.get(r.id)!; return race(r, new Map()).left <= 0 ? "At quota" : p >= 0.5 ? "On course" : p >= LONG_SHOT ? "At risk" : "Long shot"; };
  const dry = order.filter((r) => stand(r) === "Long shot");
  const live = order.filter((r) => stand(r) === "At risk");
  const [build, pickWins] = [dry.filter((r) => r.now < r.need), dry.filter((r) => r.now >= r.need)];
  const live0 = order.filter((r) => was(r) === "At risk");
  /** The whole team's quarter: every AE's closed, called and expected dollars against the sum of their quotas. */
  const teamOf = (f: (r: RepPlan) => number) => reps.reduce((a, r) => a + f(r), 0);
  const team = { quota: teamOf((r) => r.land.quota), won: teamOf((r) => r.land.won), called: teamOf((r) => landOf(r).called), hope: teamOf((r) => { const l = landOf(r); return l.commit + l.other; }), before: teamOf((r) => r.land.won + r.land.commit + r.land.other) };
  const gap = team.quota - team.won - team.called - team.hope;
  const slipped = reps.flatMap((r) => r.deals).filter((d) => calls.get(d.id) === "s").reduce((a, d) => a + d.amount, 0);
  const given = (xs: RepPlan[]) => xs.map((r) => r.name.split(" ")[0]).join(", ").replace(/, ([^,]*)$/, " and $1");
  const buttons = (d: { id: string; name: string }, rep: string | null) => <span role="group" aria-label={`Call ${d.name}`} className="flex gap-1 self-center text-xs">{([["w", "Win"], ["s", "Slip"], ["l", "Lose"]] as const).map(([v, t]) => <button key={v} type="button" aria-pressed={calls.get(d.id) === v} onClick={() => call(d.id, v, rep)} className={segment(calls.get(d.id) === v)}>{t}</button>)}</span>;
  // The axis runs to two and a half times quota; an AE with more open than that is cut at the edge.
  const top = 2.5;
  const x = (share: number) => `${(Math.min(top, share) / top) * 100}%`;
  /** The road to quota: closed, deals called as won, then every open deal as a block, largest first. The marker is the forecast. */
  const road = (q: number, won: number, called: number, open: { id: string; amount: number; key: boolean }[], lands: number) => {
    const from = (k: number) => won + called + open.slice(0, k).reduce((a, d) => a + d.amount, 0);
    const width = (s: number, v: number) => `calc(${x((s + v) / q)} - ${x(s / q)})`;
    return (
      <span aria-hidden className="relative block h-9 overflow-hidden">
        {1 - lands / q > 0.01 && <span className="absolute bottom-1 h-1 bg-[#cf6a6b]/50" style={{ left: x(lands / q), width: width(lands, q - lands) }} />}
        <span className="absolute bottom-3 top-1 bg-[#4c5b73]" style={{ left: 0, width: width(0, won) }} />
        {called > 0 && <span className="absolute bottom-3 top-1 bg-[#5a9a70]" style={{ left: x(won / q), width: width(won, called) }} />}
        {open.map((d, k) => <span key={d.id} className={`absolute bottom-3 top-1 border-l-2 border-white ${d.key ? "bg-[#7fa8da]" : "bg-[#dbe6f4]"}`} style={{ left: x(from(k) / q), width: width(from(k), d.amount) }} />)}
        {from(open.length) / q > top && <span className="absolute bottom-3 right-0 top-1 flex items-center bg-[#dbe6f4] pl-1.5 pr-1 text-xs text-ink-2">+{usd(from(open.length) - top * q)} →</span>}
        <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: x(1) }} />
        <span className="absolute bottom-0 -translate-x-1/2 border-x-[5px] border-b-[8px] border-x-transparent border-b-[#c27c0e]" style={{ left: x(Math.min(top * 0.99, lands / q)) }} />
      </span>
    );
  };
  const barOf = (r: RepPlan) => { const l = landOf(r); const path = pathOf(r); const alive = [...race(r).alive].sort((a, b) => Number(path.has(b.id)) - Number(path.has(a.id))); return road(Math.max(1, l.quota), l.won, l.called, alive.map((d) => ({ id: d.id, amount: d.amount, key: path.has(d.id) })), forecast(r)); };
  /** The year's largest loss in a few words: what to coach on. */
  const coachOn = (r: RepPlan) => { if (!r.parts) return "Too few closed deals to say"; const [k] = [...CAUSES].sort((a, b) => r.parts![a[0]].value - r.parts![b[0]].value)[0]; const p = r.parts[k]; return p.value > -500 ? "Ahead on every measure" : `${{ volume: "Too few deals", win: `Win rate ${p.own}`, size: `Small deals, ${p.own}` }[k]}, ${signed(p.value).replace("−", "−\u2060")}`; };
  /** AEs by what to do with them this week, after any calls. */
  const GROUPS = [
    { id: "close", name: "Close Q4 deals", ask: "They can still reach quota", xs: order.filter((r) => stand(r) === "At risk") },
    { id: "wins", name: "Pick the must-win deals", ask: "Quota is a long shot, but new deals are on pace", xs: order.filter((r) => stand(r) === "Long shot" && r.now >= r.need) },
    { id: "build", name: "Build Q1 pipeline", ask: "Quota is a long shot and new deals are short", xs: order.filter((r) => stand(r) === "Long shot" && r.now < r.need) },
    { id: "fine", name: "On course", ask: "More likely than not to reach quota", xs: order.filter((r) => stand(r) === "On course" || stand(r) === "At quota") },
  ].filter((g) => g.xs.length);
  // "Next" walks the order set before any call, so no AE is skipped when a call moves one to another group.
  const inOrder = [...live0, ...order.filter((r) => !live0.includes(r))];
  /** The AE picked; none is the whole team. */
  const on = reps.find((r) => r.id === sp.get("rep")) ?? null;
  /** What the year's gap to quota is made of: dollars lost or gained by each cause. */
  const split = (r: RepPlan) => { const wide = Math.max(1, ...CAUSES.map(([k]) => Math.abs(r.parts?.[k].value ?? 0))); return r.parts ? (
    <ul className="mt-1.5 space-y-1.5">{CAUSES.map(([k, label]) => { const p = r.parts![k]; const down = p.value < 0; return <li key={k} className="grid grid-cols-[104px_minmax(0,1fr)_60px] items-center gap-x-2"><span>{label}</span><span><span aria-hidden className="relative block h-2.5"><span className="absolute -inset-y-0.5 left-1/2 w-px bg-ink/50" /><span className={`absolute inset-y-0 ${down ? "bg-[#cf6a6b]" : "bg-[#a9c9b4]"}`} style={{ [down ? "right" : "left"]: "50%", width: `${(Math.abs(p.value) / wide) * 50}%` }} /></span><span className="mt-0.5 block text-center text-xs text-ink-2">{p.own}, {p.ref}{k === "win" ? ", this year" : ""}</span></span><span className={`text-right font-medium ${down && p.value < -500 ? "text-[#a32020]" : ""}`}>{signed(p.value)}</span></li>; })}</ul>
  ) : <p className="text-ink-2">Too few closed deals to split the gap.</p>; };
  /** The largest cause of the year's gap, in two short lines for the AE's row. */
  const causeOf = (r: RepPlan) => { if (!r.parts) return null; const [k, l] = [...CAUSES].sort((p, q) => r.parts![p[0]].value - r.parts![q[0]].value)[0]; const v = r.parts[k].value; return v > -500 ? null : { l, v, own: r.parts[k].own }; };
  const widest = Math.max(1, ...reps.map((r) => Math.abs(causeOf(r)?.v ?? 0)));
  /** The 1:1 on one sheet: the odds, what to ask, then every open deal in the order it closes. */
  const sheet = (r: RepPlan) => {
    const { alive, takes, left } = race(r);
    const [p, p0] = [chance.get(r.id)!, before.get(r.id)!];
    // Nothing is on the path when every open deal together still misses.
    const must = pathOf(r);
    const said = r.deals.filter((d) => calls.has(d.id));
    const name = r.name.split(" ")[0];
    const next = inOrder[(inOrder.indexOf(r) + 1) % inOrder.length];
    // The question names the deal that closes first of those quota depends on, or that the AE has committed.
    const soon = r.deals.filter((d) => (must.has(d.id) || d.category === "Commit") && !calls.has(d.id)).sort((a, b) => a.close.localeCompare(b.close))[0];
    return (
      <>
        <h3 aria-live="polite" className="text-base font-semibold">{r.name}: {left <= 0 ? "at quota" : <>{said.length > 0 && <span className="font-normal text-ink-2">{pc(p0)} → </span>}{pc(p)} chance of quota</>}</h3>
        <p className="mt-1 text-ink-2">{left <= 0 ? (r.land.won >= r.land.quota * 0.995 ? "Already there on closed deals." : "There if your calls hold.") : !alive.length ? `No open Q4 deal left, ${usd(left)} short.` : takes === null ? `Winning ${alive.length === 1 ? "the one open deal" : `all ${alive.length} open deals`} would still miss by ${usd(left - alive.reduce((a, d) => a + d.amount, 0))}.` : `Needs ${takes === alive.length ? `all ${takes}` : takes === 1 ? "one large win" : `${takes} wins`} from ${alive.length} open deal${alive.length === 1 ? "" : "s"}, and ${r.segment} wins ${pct(r.rate)} of deals, on all closed so far.`}</p>
        <div className="mt-3 flex flex-col gap-y-5"><div className="order-last">
        <div className="rounded-lg bg-[#f6f7f9] px-3 py-2.5">
          <p><span className="font-medium">Ask: </span>{left <= 0 ? "What could still stop the deals you count on?" : !soon ? r.ask : `${soon.name} closes ${day(soon.close)}${soon.risks.length ? ` (${soon.risks[0]})` : ""}. What has to happen before then?`}{r.lostHref && <> <Link href={r.lostHref} className="text-link hover:underline">See the lost deals</Link></>}</p>
          {r.now < r.need && <p className="mt-1.5"><span className="font-medium">Goal: </span>{r.need - r.now} more new {r.need - r.now === 1 ? "opportunity" : "opportunities"} by January 8; {r.now} in the last 8 weeks, {r.need} needed.</p>}
        </div>
        <h4 className="mt-4 font-semibold">{coachOn(r).startsWith("Ahead") ? "Ahead on every measure" : coachOn(r).startsWith("Too few closed") ? "Too few closed deals to say what to coach" : `Coach on ${CAUSES.map(([k, l]) => ({ l, v: r.parts![k].value })).sort((a, b) => a.v - b.v)[0].l.toLowerCase()}`}<span className="font-normal text-ink-2">: {pct(r.attainment)} of quota since January</span></h4>
        {split(r)}
        </div><div>
        {r.deals.length > 0 && <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h4 className="font-semibold">Open Q4 deals, first to close first</h4>{must.size > 0 && left > 0 && <span className="flex items-center gap-1.5 text-xs text-ink-2"><span aria-hidden className="h-2.5 w-4 bg-[#7fa8da]" />Must-win: the fewest wins to quota</span>}</div>}
        <ul className="mt-1">
          {[...r.deals].sort((a, b) => a.close.localeCompare(b.close)).map((d) => { const key = left > 0 && must.has(d.id); return (
            <li key={d.id} className="grid grid-cols-[54px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-black/5 py-1.5">
              <span className="font-medium">{day(d.close)}</span>
              <span className="min-w-0"><Link href={`/deals/${d.id}`} className="font-medium text-link hover:underline">{d.name}</Link><span className="block text-xs text-ink-2">{key && <span className="mr-1.5 whitespace-nowrap bg-[#cfe0f3] px-1 font-medium text-ink">Must-win</span>}{d.stage}{d.category === "Commit" ? <span className="font-medium text-ink">, Commit</span> : ""}{d.risks[0] ? <span className={d.risks.length > 1 ? "text-[#a32020]" : ""}>. {d.risks[0].replace(/^./, (c) => c.toUpperCase())}{d.risks.length > 1 ? `, ${d.risks.length - 1} more risk${d.risks.length > 2 ? "s" : ""}` : ""}</span> : ""}</span></span>
              <span className="flex items-center gap-2 justify-end"><span className="font-medium">{usd(d.amount)}</span></span>
              <span className="col-span-2 col-start-2">{buttons(d, r.id)}</span>
            </li>
          ); })}
        </ul>
        
        </div></div>
        <p className="mt-3 flex flex-wrap items-center justify-between gap-3"><Link href={r.href} className="hit font-medium text-link hover:underline">Open {name}&apos;s 1:1 page →</Link><button type="button" onClick={() => edit({ rep: next.id })} className={segment(false)}>Next: {next.name}</button></p>
      </>
    );
  };

  /** The Monday call as one strip: every open deal that closes in the next ten days, a column a day. The one picked is called underneath. */
  const strip = () => {
    const paths = new Map(reps.map((r) => [r.id, pathOf(r, new Map())]));
    const soon = new Date(Date.parse(SNAPSHOT) + 10 * 86_400_000).toISOString().slice(0, 10);
    const xs = reps.flatMap((r) => r.deals.map((d) => ({ d, r, must: paths.get(r.id)?.has(d.id) ?? false }))).filter((x) => x.d.close <= soon).sort((p, q) => p.d.close.localeCompare(q.d.close) || q.d.amount - p.d.amount);
    const lists = [...new Set(xs.map((x) => x.d.close))].map((c) => ({ name: day(c), xs: xs.filter((x) => x.d.close === c) }));
    const sel = xs.find((x) => x.d.id === sp.get("d")) ?? xs.find((x) => x.must && !calls.has(x.d.id)) ?? xs[0];
    if (!sel) return null;
    const { d, r, must } = sel;
    return (
      <section aria-label={`Deals closing by ${day(soon)}`} className="mb-6">
        <h3 className="flex flex-wrap items-baseline justify-between gap-x-6 text-base font-semibold"><span>{xs.length} deals close by {day(soon)}, worth {usd(xs.reduce((n, x) => n + x.d.amount, 0))}: call each one and the forecast moves</span><span className="text-xs font-normal text-ink-2">{xs.filter((x) => calls.has(x.d.id)).length} of {xs.length} called</span></h3>
        <div className="mt-3 grid gap-2 max-md:grid-cols-1 md:grid-cols-[repeat(var(--days),minmax(0,1fr))]" style={{ "--days": lists.length } as CSSProperties}>{lists.map((l) => <div key={l.name} className="min-w-0"><p className="border-b border-black/15 pb-1 text-xs"><span className="font-semibold">{l.name}</span> <span className="text-ink-2">{usd(l.xs.reduce((n, x) => n + x.d.amount, 0))}</span></p>
          <ul className="mt-1.5 grid gap-1.5 max-md:grid-cols-2">{l.xs.map((x) => { const here = x === sel; const v = calls.get(x.d.id); return <li key={x.d.id}><button type="button" aria-pressed={here} onClick={() => edit({ d: x.d.id })} className={`block w-full rounded-md border px-2 py-1.5 text-left text-xs ${here ? "border-[#257de0] ring-1 ring-[#257de0]" : "border-black/10 hover:border-black/45"} ${v === "w" ? "bg-[#e6f2ea]" : v ? "bg-[#f1f3f6] text-ink-2" : x.must ? "bg-[#cfe0f3]" : "bg-white"}`}><span className="block truncate font-medium" title={x.d.name}>{x.d.name}</span><span className="block"><strong className="font-semibold">{usd(x.d.amount)}</strong> {x.r.name.split(" ")[0]}</span>{v && <span className="block font-medium">{v === "w" ? "Win" : v === "s" ? "Slips to Q1" : "Lose"}</span>}</button></li>; })}</ul></div>)}</div>
        <div aria-live="polite" className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg bg-[#f6f7f9] px-3 py-2.5"><span className="min-w-0"><Link href={`/deals/${d.id}`} className="font-medium text-link hover:underline">{d.name}</Link> <strong className="font-semibold">{usd(d.amount)}</strong>, {pct(d.amount / Math.max(1, r.land.quota))} of {r.name.split(" ")[0]}&apos;s quota<span className="block text-xs text-ink-2">{must ? "Must-win. " : ""}Closes {day(d.close)}, {d.stage}{d.category === "Commit" ? ", Commit" : ""}{d.risks.length ? <>. <span className="font-medium text-[#a32020]">{d.risks.join("; ").replace(/^./, (c) => c.toUpperCase())}</span></> : ""}</span></span>{buttons(d, sp.get("rep"))}</div>
      </section>
    );
  };
  /** The 1:1 beside the table: the AE picked, or the first to coach. */
  const shown = on ?? inOrder[0];

  return (
    <Section
      title={`The team is forecast at ${pct((team.quota - gap) / Math.max(1, team.quota))} of Q4 quota${calls.size ? " with your calls" : ""}, ${gap > 1000 ? `${usd(gap)} short` : `${usd(-gap)} over`}${dry.length ? `; ${dry.length} of ${reps.length} AEs ${dry.length === 1 ? "is a long shot" : "are long shots"}` : ""}`}
      subtitle={subtitle}
      takeaway={`Do: ${[live.length ? `spend this week on ${given(live)}, who can still reach quota` : "", build.length ? `${live.length ? "Have" : "have"} ${given(build)} close what is open, then build Q1 pipeline` : "", pickWins.length ? `${live.length || build.length ? "Agree" : "agree"} the must-win deals with ${given(pickWins)}` : ""].filter(Boolean).join(". ") || "hold each AE to the deals called as wins"}. Owner: ${[...new Set([...dry, ...live].map((r) => r.segment))].map((s) => `${MANAGERS[s]} (${s})`).join(", ") || "the segment managers"}.`}
    >
    <div className="tabular text-sm">
      {strip()}
      <h3 className="mb-1.5 text-base font-semibold">Who to coach, and on what: pick an AE for their 1:1</h3>
      <p className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        {[["bg-[#4c5b73]", "Closed"], ...(calls.size ? [["bg-[#5a9a70]", "Your wins"]] : []), ["bg-[#7fa8da]", "Must-win: the fewest wins to quota"], ["bg-[#dbe6f4]", "Other open deals"]].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={`size-2.5 ${c}`} />{l}</span>)}<span className="flex items-center gap-1.5"><span aria-hidden className="border-x-[5px] border-b-[8px] border-x-transparent border-b-[#c27c0e]" />Forecast, at the win rate</span>
        {calls.size > 0 && <span>{usd(Math.max(0, team.quota - team.before))} short before your {calls.size} call{calls.size === 1 ? "" : "s"}{slipped > 0 && `; ${usd(slipped)} slips to Q1`}. <button type="button" onClick={() => edit({ calls: null })} className="hit font-medium text-link hover:underline">Clear my calls</button></span>}
      </p>
      <div className="grid items-start gap-x-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <div className="min-w-0">
      <div className={`grid ${COLS} items-end gap-x-3 border-b border-black/10 px-2 pb-2 text-xs font-medium text-ink-2`}>
        <span>AE</span>
        <span aria-hidden className="relative block h-4 max-md:hidden"><span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: x(1) }}>Q4 quota</span></span>
        <span className="max-xl:hidden">Coach on, since Jan</span>
        <span className="text-right">Forecast</span><span className="text-right">Chance</span>
      </div>
          <div className={`grid w-full ${COLS} items-center gap-x-3 border-b border-black/10 px-2 py-2`}>
            <span><span className="text-base font-semibold">Team</span><span className="block text-xs text-ink-2">{usd(team.quota)} of quota</span></span>
            <span className="max-md:col-span-full max-md:row-start-2">{road(team.quota, team.won, team.called, [{ id: "all", amount: reps.reduce((n, r) => n + race(r).alive.reduce((a, d) => a + d.amount, 0), 0), key: false }], team.quota - gap)}</span>
            <span className="max-xl:hidden" />
            <span className="text-right"><span className="text-base font-semibold">{pct((team.quota - gap) / Math.max(1, team.quota))}</span><span className="block whitespace-nowrap text-xs text-ink-2">{gap > 1000 ? `−${usd(gap)}` : "covered"}</span></span><span />
          </div>
          {GROUPS.map((g) => <section key={g.id} aria-label={g.name}>
          <h3 className="flex flex-wrap items-baseline gap-x-2 bg-[#f6f7f9] px-2 py-1.5 text-xs"><span className="font-semibold">{g.name} ({g.xs.length})</span><span className="text-ink-2">{g.ask}</span></h3>
          <ul>
            {g.xs.map((r) => {
              const open = r === shown;
              const p = chance.get(r.id)!;
              return (
                <li key={r.id} className="border-b border-black/5">
                  <button type="button" aria-expanded={open} aria-label={`${r.name}: forecast ${pct(forecast(r) / Math.max(1, r.land.quota))} of quota, ${pc(p)} chance`} onClick={(e) => { edit({ rep: r === on ? null : r.id }); keepInView(e.currentTarget); }} className={`grid w-full scroll-mt-20 ${COLS} items-center gap-x-3 px-2 py-2 text-left ${open ? "bg-[#e9f2fc]" : "hover:bg-[#f6f7f9]"}`}>
                    <span><span className="font-medium">{r.name}</span><span className="block text-xs text-ink-2">{r.segment}</span></span>
                    <span className="max-md:col-span-full max-md:row-start-2">{barOf(r)}</span>
                    {(() => { const c = causeOf(r); return <span className="text-xs max-xl:order-last max-xl:col-span-full">{c ? <><span className="xl:hidden">Coach on </span><span className="font-medium max-xl:lowercase">{c.l}</span> <span className="text-[#a32020]">{signed(c.v)}</span><span aria-hidden className="mt-1 block h-1.5 bg-[#f1f3f6] max-xl:hidden"><span className="block h-full bg-[#cf6a6b]" style={{ width: `${(Math.abs(c.v) / widest) * 100}%` }} /></span></> : <span className="text-ink-2">{r.parts ? "Ahead on every measure" : "Too few closed deals"}</span>}</span>; })()}
                    <span className="text-right"><span className="font-semibold">{pct(forecast(r) / Math.max(1, r.land.quota))}</span><span className="block whitespace-nowrap text-xs text-ink-2">{lack(r) > 1000 ? `−${usd(lack(r))}` : `+${usd(Math.max(0, forecast(r) - r.land.quota))}`}</span></span>
                    <span className="text-right"><span className={`font-semibold ${stand(r) === "Long shot" ? "text-[#a32020]" : ""}`}>{pc(p)}</span><span className="block whitespace-nowrap text-xs text-ink-2">{(() => { const { left, takes, alive } = race(r); return stand(r) !== was(r) ? `now ${stand(r).toLowerCase()}` : left <= 0 ? "at quota" : takes === null ? "can't reach" : `${takes} of ${alive.length} open`; })()}</span></span>
                  </button>
                  {r === on && <div className="border-x border-b border-[#d5e5f7] bg-white px-4 py-4 lg:hidden">{sheet(r)}</div>}
                </li>
              );
            })}
          </ul></section>)}
      <p className="mt-2 text-xs text-ink-2">Coach on = the largest cause of the gap to the full-year quota so far, whatever Q4 looks like. Chance = the odds of quota, and the fewest wins it takes. Long shot = under 20%.</p>
      {children}
      </div>
      <aside aria-label={`1:1 with ${shown.name}`} className="sticky top-20 rounded-xl border border-[#b9d3f0] bg-white px-4 py-4 max-lg:hidden">{sheet(shown)}</aside>
      </div>
    </div>
    </Section>
  );
}
