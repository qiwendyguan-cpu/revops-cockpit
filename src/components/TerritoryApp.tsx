"use client";
import Link from "next/link";
import { useState } from "react";
import { keepInView, segment as segmentButton } from "@/lib/controls";
import { pct, usd } from "@/lib/format";
import { MANAGERS } from "@/lib/team";
import { useLiveParams } from "@/lib/useLiveParams";
import { carveBooks, DEFAULT_WEIGHTS, scoreAccount, winRateByTier, type ScoredInput, type Seg, type Weights } from "@/lib/territory";
import { Section } from "./ui";

const W: { key: keyof Weights; label: string }[] = [
  { key: "industry", label: "Industry fit" },
  { key: "crm", label: "CRM in place" },
  { key: "size", label: "Company size" },
  { key: "funding", label: "Recent funding" },
  { key: "layoffs", label: "Recent layoffs (penalty)" },
];
const SEGS: Seg[] = ["ENT", "MM", "SMB"];
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 gap-y-1 sm:grid-cols-[172px_minmax(0,1fr)_104px_180px]";
/** A short print of a handoff's accounts, so an agreement holds only for the accounts agreed. */
const print = (ids: string[]) => ([...ids].sort().join("").split("").reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 99991, 7)).toString(36);
interface Ae { repId: string; repName: string; segment: Seg; quota: number; /** Q4 forecast as a share of quota. */ q4: number | null; /** New ARR from inbound and partner leads in the last 12 months. */ inbound: number; /** Share of decided new-logo deals won; null when too few. */ win: number | null }
interface Hire { repId: string; repName: string; segment: Seg; quota: number; start: string; /** Every scenario needs it; the rest wait for the month-end check. */ firm: boolean }

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

const and = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");
const TIER = { A: "#4c5b73", B: "#8b9bb0", C: "#d3dae3" };

/** Every AE's quota still to find, today and after the moves, on one scale. The one picked opens with their accounts and handoffs. */
export function TerritoryApp({ accounts, aes, hires, deal, segWin, likely, main, pace }: { /** New-logo deals qualified a month over the last 90 days. */ pace: Record<Seg, number>; /** What cost each AE the most this year: volume, win or size. */ main: Record<string, string | null>; /** Likely FY27 sales as a share of quota, as on the comp page. */ likely: Record<string, number>; /** Win rate of decided new-logo deals by segment. */ segWin: Record<Seg, number>; accounts: ScoredInput[]; aes: Ae[]; /** AEs the FY27 plan starts. */ hires: Hire[]; /** Average won deal by segment. */ deal: Record<Seg, number> }) {
  const { sp, edit } = useLiveParams();
  const w: Weights = { ...DEFAULT_WEIGHTS };
  for (const { key } of W) { const v = sp.get(`w_${key}`); if (v !== null && Number.isFinite(Number(v))) w[key] = Math.min(2, Math.max(0, Number(v))); }
  /** The account picked in a list. */
  const [chip, setChip] = useState<string | null>(null);
  // Moves the reader changed, in the link: account:AE it goes to instead.
  const sent = new Map((sp.get("mv") ?? "").split(",").filter((x) => x.includes(":")).map((x) => x.split(":") as [string, string]));
  const marked = new Set((sp.get("ok") ?? "").split(",").filter(Boolean));
  const tiers = winRateByTier(accounts.filter((a) => a.closedSqos > 0), w);
  const spread = (tiers[0].winRate ?? 0) - (tiers[1].won + tiers[2].won) / Math.max(1, tiers[1].closed + tiers[2].closed);
  const safe = spread >= 0.02;
  const rate = (xs: ScoredInput[]) => xs.reduce((a, x) => a + x.wonSqos, 0) / Math.max(1, xs.reduce((a, x) => a + x.closedSqos, 0));
  const hireOf = (id: string) => hires.find((h) => h.repId === id);
  const person = (id: string) => [...aes, ...hires].find((a) => a.repId === id)!;
  const first = (id: string) => (hireOf(id) ? person(id).repName : person(id).repName.split(" ")[0]);

  /** One segment's books, before and after its moves. */
  const build = (seg: Seg) => {
    // Tiers rank accounts across segments; the segment's own win rate sets the level.
    const level = rate(accounts.filter((a) => a.segment === seg)) / Math.max(0.01, rate(accounts));
    const worth = Object.fromEntries(tiers.map((t) => [t.tier, (t.winRate ?? 0) * level * deal[seg]])) as Record<"A" | "B" | "C", number>;
    const staff = aes.filter((a) => a.segment === seg);
    const firm = hires.filter((h) => h.segment === seg && h.firm);
    const team = [...staff, ...firm];
    const pool = accounts.filter((a) => a.type === "Prospect" && a.segment === seg && a.ownerId).map((a) => ({ a, s: scoreAccount(a, w) }));
    /** Inbound and partner deals as a share of quota; a new AE is given the segment's average. */
    const more = Object.fromEntries(team.map((p) => [p.repId, (aes.find((a) => a.repId === p.repId)?.inbound ?? staff.reduce((n, y) => n + y.inbound, 0) / Math.max(1, staff.length)) / Math.max(1, p.quota)]));
    /** Under 80% of this quarter's quota: nobody takes accounts from them. */
    const behind = staff.filter((a) => (a.q4 ?? 1) < 0.8).map((a) => a.repId);
    const carved = carveBooks(accounts, w, team, seg, worth, more, behind);
    const inTeam = (id: string) => team.some((t) => t.repId === id);
    const moves = [
      ...carved.map((m) => { const to = sent.get(m.accountId); return to && inTeam(to) ? { ...m, to } : m; }),
      ...pool.filter((x) => sent.has(x.a.accountId) && inTeam(sent.get(x.a.accountId)!) && !carved.some((m) => m.accountId === x.a.accountId)).map((x) => ({ accountId: x.a.accountId, accountName: x.a.accountName, tier: x.s.tier, points: x.s.total, from: x.a.ownerId!, to: sent.get(x.a.accountId)! })),
    ];
    const kept = safe ? moves.filter((m) => m.to !== m.from) : [];
    const newOwner = new Map(kept.map((m) => [m.accountId, m.to]));
    /** Where the plan sends an account before any change here. */
    const planned = (id: string) => carved.find((m) => m.accountId === id)?.to ?? pool.find((x) => x.a.accountId === id)!.a.ownerId!;
    const books = team.map((p) => {
      const share = (own: (a: ScoredInput) => string) => pool.reduce((n, x) => (own(x.a) === p.repId ? n + worth[x.s.tier] : n), 0) / Math.max(1, p.quota);
      const [now, then] = [share((a) => a.ownerId!), share((a) => newOwner.get(a.accountId) ?? a.ownerId!)];
      return { p, seg, hire: hireOf(p.repId), ae: aes.find((a) => a.repId === p.repId), now, then, more: more[p.repId], had: Math.max(0, 1 - now - more[p.repId]), find: Math.max(0, 1 - then - more[p.repId]), gives: kept.filter((m) => m.from === p.repId).length, gets: kept.filter((m) => m.to === p.repId).length, late: behind.includes(p.repId), sells: likely[p.repId] ?? 0 };
    }).sort((x, y) => x.sells - y.sells);
    /** One conversation: everything one AE hands to another. */
    const handoffs: { key: string; from: string; to: string; xs: typeof moves }[] = [];
    for (const m of safe ? moves : []) {
      // An account kept where it is stays listed under the move it was taken out of.
      const to = m.to !== m.from ? m.to : planned(m.accountId);
      if (to === m.from) continue;
      const key = `${m.from}>${to}`;
      const h = handoffs.find((x) => x.key === key);
      if (h) h.xs.push(m); else handoffs.push({ key, from: m.from, to, xs: [m] });
    }
    for (const h of handoffs) h.xs.sort((p, q) => p.tier.localeCompare(q.tier) || q.points - p.points);
    return { seg, worth, team, firm, held: hires.filter((h) => h.segment === seg && !h.firm).length, pool, kept, newOwner, planned, books, handoffs: handoffs.sort((p, q) => q.xs.length - p.xs.length) };
  };
  const all = SEGS.map(build);
  const books = all.flatMap((s) => s.books);
  type Book = (typeof books)[number];
  const kept = all.flatMap((s) => s.kept);
  const handoffs = all.flatMap((s) => s.handoffs).filter((h) => h.xs.some((m) => m.to !== m.from));
  const signOf = (h: (typeof handoffs)[number]) => `${h.key}~${print(h.xs.filter((m) => m.to !== m.from).map((m) => m.accountId))}`;
  const isAgreed = (h: (typeof handoffs)[number]) => marked.has(signOf(h));
  /** Agreed once, but a weight or a swap has changed its accounts since. */
  const stale = (h: (typeof handoffs)[number]) => !isAgreed(h) && [...marked].some((k) => k.startsWith(`${h.key}~`));
  const agreed = handoffs.filter(isAgreed);
  /** The largest handoff opens first; "none" is all closed. */
  const shown = handoffs.some((h) => h.key === sp.get("h")) ? sp.get("h") : sp.get("h") === "none" ? null : handoffs[0]?.key ?? null;
  type Part = (typeof all)[number];

  const send = (cur: Part, id: string, to: string) => { const next = new Map(sent); if (to === cur.planned(id)) next.delete(id); else next.set(id, to); edit({ mv: next.size ? [...next].map((x) => x.join(":")).join(",") : null }); };
  const agree = (h: (typeof handoffs)[number]) => { const next = new Set([...marked].filter((k) => !k.startsWith(`${h.key}~`))); if (!isAgreed(h)) next.add(signOf(h)); edit({ ok: next.size ? [...next].join(",") : null }); };
  const swapped = [...sent.keys()].filter((id) => all.some((s) => s.pool.some((x) => x.a.accountId === id))).length;
  /** The AE furthest from quota, today and after. */
  const [wideHad, wideFind] = [Math.max(...books.map((b) => b.had)), Math.max(...books.map((b) => b.find))];
  const needy = books.filter((b) => !b.hire).sort((p, q) => q.find - p.find)[0];
  /** Under three quarters of the segment's win rate: more meetings won't help until that is fixed. */
  const weak = (b: Book) => b.ae?.win != null && b.ae.win < segWin[b.seg] * 0.75;
  /** Qualified deals a month that would fill the rest of the quota, at the segment's win rate and deal size. */
  const monthly = (b: Book) => Math.ceil((b.find * b.p.quota) / Math.max(1, segWin[b.seg] * deal[b.seg]) / 12);
  const waiting = handoffs.filter((h) => !isAgreed(h));
  const forHire = kept.filter((m) => hireOf(m.to)).length;
  const weightsDefault = W.every(({ key }) => w[key] === DEFAULT_WEIGHTS[key]);

  /** The axis runs a little past quota; what goes beyond it is cut. */
  const wide = 1.2;
  const g = (v: number) => `${(Math.min(wide, Math.max(0, v)) / wide) * 100}%`;
  const coverOf = (b: Book) => [b.now + b.more, b.then + b.more] as const;
  /** What each AE needs beyond the moves: accounts when theirs can't fill quota, else help on the cause the reps page names. */
  const act = (b: Book) => { const cover = b.then + b.more; const cause = ({ win: "coach the win rate", volume: "open more deals", size: "sell larger deals" } as Record<string, string>)[main[b.p.repId] ?? ""] ?? "open more deals"; return b.sells >= 0.9 ? "likely sales already near quota" : cover - b.sells >= 1 - cover ? cause : `needs ${monthly(b)} more qualified deal${monthly(b) === 1 ? "" : "s"} a month`; };
  const moves$ = (b: Book) => { const [c0, c1] = coverOf(b); return Math.abs(c1 - c0) > 0.004; };
  const covers = (b: Book) => { const [c0, c1] = coverOf(b); return <span className="whitespace-nowrap text-right">{moves$(b) && <span className="text-ink-2">{pct(c0)} → </span>}<strong className="font-semibold">{pct(c1)}</strong></span>; };
  /** What each segment still has to find once its accounts are worked, in qualified deals a month. */
  const gaps = all.map((s) => { const quota = s.books.reduce((n, b) => n + b.p.quota, 0); const brings = s.books.reduce((n, b) => n + (b.then + b.more) * b.p.quota, 0); return { seg: s.seg, quota, brings, now: pace[s.seg], deals: Math.ceil(Math.max(0, quota - brings) / Math.max(1, segWin[s.seg] * deal[s.seg]) / 12) }; });
  const sumOf = (f: (x: (typeof gaps)[number]) => number) => gaps.reduce((n, x) => n + f(x), 0);
  /** One AE's cover as a stack: inbound and partner deals, then the accounts they keep by tier, then what comes in; what they give is outlined past the end. */
  const track = (b: Book) => {
    const s = all.find((y) => y.seg === b.seg)!;
    const worthOf = (xs: { s: { tier: "A" | "B" | "C" } }[], k: "A" | "B" | "C") => (xs.filter((x) => x.s.tier === k).length * s.worth[k]) / Math.max(1, b.p.quota);
    const ownNow = s.pool.filter((x) => x.a.ownerId === b.p.repId);
    const keeps = ownNow.filter((x) => (s.newOwner.get(x.a.accountId) ?? x.a.ownerId) === b.p.repId);
    const [incoming, given] = [Math.max(0, b.then - (["A", "B", "C"] as const).reduce((n, k) => n + worthOf(keeps, k), 0)), Math.max(0, b.now - (["A", "B", "C"] as const).reduce((n, k) => n + worthOf(keeps, k), 0))];
    let at = 0;
    const parts = ([["#b9c6d6", b.more], [TIER.A, worthOf(keeps, "A")], [TIER.B, worthOf(keeps, "B")], [TIER.C, worthOf(keeps, "C")], ["#257de0", incoming]] as [string, number][]).map(([c, v]) => { const from = at; at += v; return { c, from, v }; });
    return (
      <span role="img" aria-label={`${b.p.repName}: covers ${pct(b.now + b.more)} today, ${pct(b.then + b.more)} after the moves`} className="relative block h-7 max-sm:col-span-2 max-sm:row-start-2">
        {parts.map((y, k) => y.v > 0.002 && <span key={k} className="absolute inset-y-1 border-r border-white" style={{ left: g(y.from), width: `calc(${g(y.from + y.v)} - ${g(y.from)})`, background: y.c }} />)}
        {given > 0.002 && <span className="absolute inset-y-1 border border-dashed border-[#4c5b73] bg-white" style={{ left: g(at), width: `calc(${g(at + given)} - ${g(at)})` }} />}
        <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: g(1) }} />
      </span>
    );
  };
  /** Accounts as chips: pick one to see its history and move it. */
  const chips = (s: Part, xs: { a: ScoredInput; tier: "A" | "B" | "C" }[]) => {
    const { newOwner, worth, team } = s;
    const on = xs.find((y) => y.a.accountId === chip);
    const to = on ? newOwner.get(on.a.accountId) ?? on.a.ownerId! : null;
    return (
      <>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {xs.map(({ a, tier }) => { const here = a.accountId === chip; const back = sent.has(a.accountId); return (
            <li key={a.accountId}><button type="button" aria-pressed={here} title={a.past} onClick={() => setChip(here ? null : a.accountId)} className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-2 text-xs sm:h-7 ${here ? "border-[#257de0] bg-[#e9f2fc]" : "border-black/15 bg-white hover:border-black/40"} ${back ? "font-semibold" : ""}`}><span aria-hidden className="size-2.5" style={{ background: TIER[tier] }} />{a.accountName}<span className="sr-only">, tier {tier}</span>{back && <span className="font-normal text-ink-2">to {first(newOwner.get(a.accountId) ?? a.ownerId!)}</span>}</button></li>
          ); })}
        </ul>
        {on && <div aria-live="polite" className="mt-2 rounded-lg bg-[#f6f7f9] px-3 py-2.5">
          <p><span className="font-semibold">{on.a.accountName}</span>, tier {on.tier}, {usd(worth[on.tier])} a year. {on.a.industry}, {on.a.employees.toLocaleString("en-US")} people; {on.a.past}.</p>
          <div role="group" aria-label={`Who works ${on.a.accountName}`} className="mt-2 flex flex-wrap items-center gap-1.5 text-xs"><span className="text-ink-2">Works it:</span>{team.map((p) => <button key={p.repId} type="button" aria-pressed={p.repId === to} onClick={() => send(s, on.a.accountId, p.repId)} className={segmentButton(p.repId === to)}>{first(p.repId)}{p.repId === on.a.ownerId ? " (today)" : ""}</button>)}</div>
        </div>}
      </>
    );
  };
  const asChips = (s: Part, ids: string[]) => ids.flatMap((id) => { const y = s.pool.find((x) => x.a.accountId === id); return y ? [{ a: y.a, tier: y.s.tier }] : []; });
  return (
    <Section
      title={!safe ? "These weights don't separate past winners from the rest, so no move is safe on them" : !kept.length ? `No moves: the thinnest book covers ${pct(1 - wideHad)} of quota` : forHire === kept.length ? `Give ${plural(kept.length, "account")} to ${and([...new Set(kept.map((m) => person(m.to).repName))])} when they start: their accounts then cover ${and(books.filter((b) => b.gets).map((b) => pct(b.then + b.more)))} of quota, from ${and(books.filter((b) => b.gets).map((b) => pct(b.now + b.more)))}` : `Move ${plural(kept.length, "account")} so every AE's accounts cover at least ${pct(1 - wideFind)} of quota in FY27, up from ${pct(1 - wideHad)}`}
      takeaway={kept.length ? `Do: ${!safe ? "reset the weights before agreeing any move." : [waiting.length ? `${and([...new Set(waiting.map((h) => MANAGERS[person(h.from).segment]))])} agree${new Set(waiting.map((h) => person(h.from).segment)).size === 1 ? "s" : ""} the ${waiting.length === 1 ? "handoff" : `${waiting.length} handoffs`} with ${and([...new Set(waiting.map((h) => first(h.from)))])} by December 1` : `every handoff is agreed, so ${MANAGERS.RevOps} sets up the owner changes in the CRM`, forHire ? `${forHire === kept.length ? "Nothing moves" : `The ${forHire} for new AEs move only`} ${forHire === kept.length ? "until" : "once"} each new AE signs` : ""].filter(Boolean).join(". ") + "."}${needy.find > 0.05 ? ` Moves alone don't close it: ${first(needy.p.repId)}'s accounts cover ${pct(1 - needy.find)} of quota, ${weak(needy) ? `and they win ${pct(needy.ae!.win)} of deals against ${pct(segWin[needy.seg])} in ${needy.seg}, so coach the win rate first.` : `so SDRs book ${first(needy.p.repId)} about ${monthly(needy)} more qualified deal${monthly(needy) === 1 ? "" : "s"} a month.`}` : ""}` : undefined}
      subtitle="Prospects only. The next step is to source accounts when the larger gap is in what the accounts can bring, and to coach when it is in what the AE is likely to win from them. Cover = the book plus inbound and partner deals, as a share of the AE's full-year FY27 quota. A book is worth every account in it worked once: its tier's past win rate, scaled to the segment's own win rate, times the segment's average deal. Tiers rank fit and the dollars follow past wins, so the two can differ. Inbound and partner = what the AE won from those leads in the last 12 months, or the segment's average for a new AE. Win rates are for all closed deals on record. Accounts move one at a time to the AE with the most quota left to find, fewest past deals and best-scoring first, and the giver never ends with a wider gap than the receiver. Moves that close no gap by at least 5 points of quota are dropped. AEs forecast under 80% of this quarter's quota give nothing up. Nobody both gives and receives, and nobody gives up more than a third of a book. Open deals, any loss in the last 90 days, tier C and customers stay with their AE. Score = 20 base + industry + CRM + size + funding − layoffs, capped 0–100; tier A is 70 or more, B 45 or more. New AEs are the ones the hiring plan advises."
    >
      <div className="tabular text-sm">
        <h3 className="text-base font-semibold">{sumOf((x) => x.deals) ? `Accounts cover ${pct(sumOf((x) => x.brings) / Math.max(1, sumOf((x) => x.quota)))} of quota. The rest takes ${sumOf((x) => x.deals)} more qualified deals a month, on top of the ${Math.round(sumOf((x) => x.now))} we make now` : "The accounts cover every segment's quota"}</h3>
        <ul className="mb-7 mt-3 border-b border-black/[.07]">{gaps.map((x) => <li key={x.seg} className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-5 gap-y-1 border-t border-black/[.07] py-2 sm:grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)]">
          <span className="font-semibold">{x.seg}</span>
          <span><span role="img" aria-label={`${x.seg}: accounts cover ${pct(x.brings / Math.max(1, x.quota))} of quota`} className="relative block h-5 border border-dashed border-[#c24a4b] bg-[#cf6a6b]/10"><span className="absolute -inset-y-px -left-px bg-[#8b9bb0]" style={{ width: `${Math.min(100, (x.brings / Math.max(1, x.quota)) * 100)}%` }} /></span><span className="mt-0.5 flex justify-between text-xs text-ink-2"><span>{pct(x.brings / Math.max(1, x.quota))} of {usd(x.quota)}</span>{x.deals > 0 && <span className="font-medium text-[#a32020]">{usd(x.quota - x.brings)} to find</span>}</span></span>
          <span className="max-sm:col-start-2">{x.deals > 0 ? <><strong className="font-semibold">{x.deals} more qualified deal{x.deals === 1 ? "" : "s"} a month</strong>, from {x.now.toFixed(1)} to {(x.now + x.deals).toFixed(1)}<span className="block text-xs text-ink-2">{pct(x.deals / Math.max(0.1, x.now))} more than the last 90 days. {MANAGERS[x.seg]} with Ben Carter (SDRs)</span></> : "Covered"}</span>
        </li>)}</ul>
        <h3 className="flex flex-wrap items-baseline justify-between gap-x-6 text-base font-semibold"><span>{handoffs.length ? waiting.length ? `${plural(waiting.length, "handoff")} to agree, and what each does to quota cover` : "Every handoff is agreed" : "How much of quota each AE's accounts cover"}</span><span className="text-xs font-normal text-ink-2">{handoffs.length > 0 && `${agreed.length} of ${handoffs.length} agreed`}{swapped > 0 && <button type="button" onClick={() => edit({ mv: null })} className="hit ml-4 font-medium text-link hover:underline">Undo my {plural(swapped, "change")}</button>}</span></h3>
        {!handoffs.length && <p className="mt-2">{safe ? "No move closes enough of a gap." : "These weights don't pick winners, so nothing moves until they are changed."}</p>}
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2"><span>What a year of each book can bring, as a share of quota:</span>{([["#b9c6d6", "Inbound and partner deals"], [TIER.A, "Tier A accounts"], [TIER.B, "Tier B"], [TIER.C, "Tier C"], ["#257de0", "Comes in"]] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5" style={{ background: c }} />{l}</span>)}<span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 border border-dashed border-[#4c5b73]" />Goes out</span></p>
        <div aria-hidden className={`mt-2 px-2 text-xs text-ink-2 max-sm:hidden ${ROW}`}><span /><span className="relative block h-4">{[0, 0.25, 0.5, 0.75, 1].map((v) => <span key={v} className={`absolute whitespace-nowrap ${v ? "-translate-x-1/2" : ""} ${v === 1 ? "font-semibold text-ink" : ""}`} style={{ left: g(v) }}>{v === 1 ? "Quota" : pct(v)}</span>)}</span><span className="text-right">Cover</span><span /></div>
        <div aria-live="polite">
        {all.map((s) => { const [lo, hi] = [Math.min(...s.books.map((b) => b.then + b.more)), Math.max(...s.books.map((b) => b.then + b.more))]; const [lo0, hi0] = [Math.min(...s.books.map((b) => b.now + b.more)), Math.max(...s.books.map((b) => b.now + b.more))]; return (
          <section key={s.seg} aria-label={s.seg} className="mt-2">
            <h4 className="flex flex-wrap justify-between gap-x-6 bg-[#f1f3f6] px-2 py-2"><span className="font-semibold">{s.seg} <span className="font-normal text-ink-2">{s.books.length} AEs</span></span><span className="text-xs font-normal text-ink-2">{s.kept.length ? <>Books range from {pct(lo0)}–{pct(hi0)} to <strong className="font-semibold text-ink">{pct(lo)}–{pct(hi)}</strong></> : "No moves"}</span></h4>
            <ul>{[...s.books].sort((p, q) => q.gets - p.gets || q.gives - p.gives || p.then + p.more - q.then - q.more).map((b) => { const hs = s.handoffs.filter((h) => h.from === b.p.repId && handoffs.includes(h)); const open = hs.find((h) => h.key === shown); const h0 = open ?? hs[0]; return (
              <li key={b.p.repId} className="border-b border-black/[.07]">
                <div className={`items-center px-2 py-1.5 ${ROW} ${open ? "bg-[#e9f2fc]" : ""}`}>
                  {h0 ? <button type="button" aria-expanded={!!open} onClick={(e) => { setChip(null); edit({ h: open ? "none" : h0.key }); keepInView(e.currentTarget); }} className="scroll-mt-20 text-left"><span className="font-medium text-link hover:underline">{b.p.repName}</span><span className="block text-xs text-ink-2">gives {b.gives} to {and([...new Set(hs.map((h) => first(h.to)))])}</span></button> : <span><span className="font-medium">{b.p.repName}</span><span className="block text-xs text-ink-2">{b.gets ? `gets ${b.gets}` : "keeps every account"}</span></span>}
                  {track(b)}{covers(b)}
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs max-sm:col-span-2">{hs.length ? hs.map((h) => <span key={h.key} className="flex flex-wrap items-center gap-2"><button type="button" aria-pressed={isAgreed(h)} aria-label={`${isAgreed(h) ? "Agreed" : "Mark agreed"}: ${b.p.repName} to ${first(h.to)}`} onClick={() => agree(h)} className={segmentButton(isAgreed(h))}>{isAgreed(h) ? "✓ Agreed" : "Mark agreed"}</button>{stale(h) && <span className="font-medium text-[#a32020]">Changed since agreed</span>}</span>) : b.hire && b.gets ? `Moves when they start, ${b.hire.start} at the earliest` : act(b).replace(/^./, (c) => c.toUpperCase())}</span>
                </div>
                {open && <div className="border-x border-[#d5e5f7] px-4 pb-4 pt-2"><p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">{(["A", "B", "C"] as const).map((k) => <span key={k} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5" style={{ background: TIER[k] }} />Tier {k}, {usd(s.worth[k])} a year</span>)}<span>Pick an account to give it to someone else</span></p>{chips(s, asChips(s, open.xs.map((m) => m.accountId)))}</div>}
              </li>
            ); })}</ul>
          </section>
        ); })}
        </div>
        <p className="mt-2 px-2 text-xs text-ink-2">Moves share accounts out; they don&apos;t add any. What to coach is the cause in <Link className="text-link hover:underline" href="/analysis/reps#attainment">rep performance →</Link>; likely sales and pay are on <Link className="text-link hover:underline" href="/comp#pay">pay by AE →</Link></p>
        <fieldset className="mt-6 min-w-0 rounded-xl bg-[#f6f7f9] px-4 py-3">
          <legend className="sr-only">What counts as a good fit</legend>
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 font-semibold">What counts as a good fit<span className="text-xs font-normal text-ink-2">A new weight redraws the moves; handoffs it changes need agreeing again</span>{!weightsDefault && <button type="button" onClick={() => edit({ ...Object.fromEntries(W.map(({ key }) => [`w_${key}`, null])) })} className="text-xs font-medium text-link hover:underline">Reset</button>}</p>
          <div className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
            {W.map(({ key, label }) => (
              <div key={key}>
                <div className="flex justify-between text-xs"><label htmlFor={`w-${key}`} className="font-medium">{label}</label><span>{w[key].toFixed(1)}x</span></div>
                <input id={`w-${key}`} type="range" min={0} max={2} step={0.1} value={w[key]} aria-valuetext={`${w[key].toFixed(1)}x`} onChange={(e) => edit({ [`w_${key}`]: Number(e.target.value) === 1 ? null : e.target.value })} className="mt-1 w-full accent-[#257de0]" />
              </div>
            ))}
          </div>
          <div aria-live="polite" className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-black/10 pt-3 text-xs">
            <p className={`font-medium ${spread < 0.02 ? "text-[#a32020]" : ""}`}>{spread >= 0.02 ? `Past win rate: tier A beats the rest by ${Math.round(spread * 100)} points${Math.abs((tiers[2].winRate ?? 0) - (tiers[1].winRate ?? 0)) < 0.03 ? "; B and C are about even" : (tiers[2].winRate ?? 0) > (tiers[1].winRate ?? 0) ? "; but C beats B, so change a weight" : ""}` : "Warning: with these weights tier A doesn't win more often than the rest"}</p>
            {tiers.map((y) => <span key={y.tier} className="flex items-center gap-2"><span className="font-medium">{y.tier}</span><span aria-hidden className="relative block h-3 w-20 bg-white"><span className="absolute inset-y-0 left-0" style={{ width: `${Math.min(100, (y.winRate ?? 0) * 100)}%`, background: TIER[y.tier] }} /></span><span>{y.winRate === null ? "none yet" : `${pct(y.winRate)} of ${y.closed}`}</span></span>)}
          </div>
        </fieldset>
      </div>
    </Section>
  );
}
