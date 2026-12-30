"use client";
import { Fragment } from "react";
import Link from "next/link";
import { segment } from "@/lib/controls";
import { shortDate, usd } from "@/lib/format";
import { useLiveParams } from "@/lib/useLiveParams";
import { Section } from "./ui";

const DAY = 86_400_000;
const add = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const short = (d: string) => shortDate(d).split(",")[0];
const names = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");

export interface GoLiveRow { id: string; name: string; segment: string; arr: number; am: string; ae: string; /** Signed, or due to sign, on this day. */ start: string; /** Live by this day. */ due: string; /** late = already past the date; notes = the handoff note is missing; fine = on time. */ kind: "late" | "notes" | "fine"; signed: boolean; stalled: boolean; /** Likely go-live without notes, at the median delay. */ likely: string; /** The day the notes are needed. */ notesBy: string | null; /** What stands in the way. */ why: string }

const sum = (xs: GoLiveRow[]) => xs.reduce((a, r) => a + r.arr, 0);
const first = (n: string) => n.split(" ")[0];
/** One AE's wins, each a dot at the time it took to go live against its target. */
export interface Strip { id: string; name: string; href: string; wins: number; skipped: number; lanes: number; marks: { id: string; name: string; ratio: number; live: boolean; notes: boolean; lane: number }[] }
/** The proof's axis runs to just past the latest customer, in multiples of the target. */
const TOP = 2.55;

/** One board from signature to live: what notes are worth, who is late, and which open deals need notes before they sign. */
export function GoLiveBoard({ rows, today, strips, title: proof, subtitle }: { rows: GoLiveRow[]; today: string; /** Highest share of notes skipped first. */ strips: Strip[]; /** The proof in words. */ title: string; subtitle: string }) {
  const { sp, edit } = useLiveParams();
  // In the link: notes written, and the go-live dates agreed with late customers.
  const done = new Set((sp.get("done") ?? "").split(",").filter((id) => rows.some((r) => r.id === id && r.kind === "notes")));
  const dates = new Map((sp.get("live") ?? "").split(",").map((x) => x.split(":") as [string, string]).filter(([id, d]) => rows.some((r) => r.id === id && r.kind === "late") && /^\d{4}-\d\d-\d\d$/.test(d ?? "") && d >= today));
  const tick = (id: string) => { const next = new Set(done); if (next.has(id)) next.delete(id); else next.add(id); edit({ done: next.size ? [...next].join(",") : null }); };
  const agree = (id: string, d: string) => { if (d && d < today) return; const next = new Map(dates); if (d) next.set(id, d); else next.delete(id); edit({ live: next.size ? [...next].map((x) => x.join(":")).join(",") : null }); };
  const late = rows.filter((r) => r.kind === "late");
  const notes = rows.filter((r) => r.kind === "notes").sort((a, b) => a.notesBy!.localeCompare(b.notesBy!) || b.arr - a.arr);
  const fine = rows.filter((r) => r.kind === "fine" || (r.kind === "notes" && done.has(r.id))).sort((a, b) => a.due.localeCompare(b.due));
  const strip = (name: string) => strips.find((s) => s.name === name);
  const by = (xs: GoLiveRow[], who: (r: GoLiveRow) => string) => [...new Set(xs.map(who))].map((name) => ({ name, xs: xs.filter((r) => who(r) === name) }));
  /** Work by the person who has to do it: account managers set dates, then AEs write notes, the soonest first. */
  const setters = by(late, (r) => r.am);
  /** The weeks the notes fall due in. */
  const week1 = add(today, 7);
  const spans = [
    { name: "Overdue or due today", xs: notes.filter((r) => r.notesBy! <= today) },
    { name: `By ${short(week1)}`, xs: notes.filter((r) => r.notesBy! > today && r.notesBy! <= week1) },
    { name: `After ${short(week1)}`, xs: notes.filter((r) => r.notesBy! > week1) },
  ];
  const undated = late.filter((r) => !dates.has(r.id));
  const unwritten = notes.filter((r) => !done.has(r.id));
  const now = unwritten.filter((r) => r.notesBy! <= today);
  const stalled = undated.filter((r) => r.stalled);
  const yearEnd = `${today.slice(0, 4)}-12-31`;
  const from = late.map((r) => r.start).sort()[0] ?? today;
  // Room for every go-live date, with and without notes, and for a date a customer agrees to.
  const to = add([add(today, 35), ...dates.values(), ...late.map((r) => r.due)].filter((d) => d < add(today, 170)).sort().at(-1)!, 6);
  const span = Math.max(1, Date.parse(to) - Date.parse(from));
  const pos = (d: string) => Math.min(100, Math.max(0, ((Date.parse(d) - Date.parse(from)) / span) * 100));
  const at = (d: string) => `${pos(d)}%`;
  const wide = (a: string, b: string) => `${Math.max(0, pos(b) - pos(a))}%`;
  const ticks = Array.from({ length: 12 }, (_, k) => new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) + k, 1)).toISOString().slice(0, 10)).filter((d) => d > from && d < add(to, -4) && Math.abs(Date.parse(d) - Date.parse(today)) > span * 0.06);
  const COLS = "md:grid-cols-[250px_minmax(0,1fr)_60px_140px]";
  const x = (v: number) => `${(Math.min(TOP, v) / TOP) * 100}%`;
  /** Dates a customer can agree to: the next twelve Fridays. */
  const fridays = Array.from({ length: 12 }, (_, k) => add(today, ((5 - new Date(Date.parse(today)).getUTCDay() + 7) % 7 || 7) + k * 7));
  /** Every win in two rows, with notes and without. Dots that would overlap stack. */
  const pools = [true, false].map((notesIn) => {
    const xs = strips.flatMap((a) => a.marks.filter((m) => m.notes === notesIn).map((m) => ({ ...m, ae: a.name }))).sort((p, q) => p.ratio - q.ratio);
    const tops: number[] = [];
    const marks = xs.map((m) => { let lane = tops.findIndex((v) => m.ratio - v >= 0.03); if (lane < 0) lane = tops.push(0) - 1; tops[lane] = m.ratio; return { ...m, lane }; });
    return { name: notesIn ? "With notes" : "Notes skipped", bad: !notesIn, n: xs.length, live: xs.filter((m) => m.live).length, onTime: xs.filter((m) => m.ratio <= 1 && m.live).length, marks, lanes: Math.max(1, tops.length) };
  });
  const people = (xs: string[]) => names([...new Set(xs)]);
  const row = (r: GoLiveRow) => {
                const date = dates.get(r.id);
                const over = Math.round((Date.parse(today) - Date.parse(r.due)) / DAY);
                return (
                  <li key={r.id} className={`grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-5 gap-y-1 border-b border-black/5 px-2 py-1.5 ${COLS}`}>
                    <span className="col-span-3 min-w-0 md:col-span-1"><Link className="font-medium text-link hover:underline" href={`/deals/${r.id}`}>{r.name}</Link> <span className="text-xs text-ink-2">{r.segment}, {first(r.am)}</span>
                      <span className="block text-xs text-ink-2">{r.kind === "late" ? <><span className={`font-medium ${r.stalled && !date ? "text-[#a32020]" : "text-ink"}`}>{date ? `Live by ${short(date)}` : `${r.stalled ? "Stalled, " : ""}${over} days late`}</span>{r.why ? `. ${r.why}` : ""}</> : r.kind === "notes" && !done.has(r.id) ? <>{r.signed ? "Signed" : "Signs"} {short(r.start)}. <span className={`font-medium ${r.notesBy! <= today ? "text-[#a32020]" : "text-ink"}`}>{first(r.ae)}&apos;s notes due {r.notesBy! <= today ? "today" : short(r.notesBy!)}</span></> : <>Live by {short(r.due)}</>}</span></span>
                    <span aria-hidden className="relative col-span-3 row-start-2 block h-6 md:col-span-1 md:row-start-auto md:h-8">
                      {ticks.map((d) => <span key={d} className="absolute -inset-y-1.5 w-px bg-black/[.06]" style={{ left: at(d) }} />)}<span className="absolute -inset-y-1.5 w-px bg-ink/50" style={{ left: at(today) }} />
                      <span className="absolute inset-y-2 bg-[#c3ccd9]" style={{ left: at(r.start), width: wide(r.start, r.due) }} />
                      {r.kind === "notes" && !done.has(r.id) && <span className="absolute inset-y-2 bg-[#f0d9a6]" style={{ left: at(r.due), width: wide(r.due, r.likely) }} />}
                      {r.kind === "late" && <span className="absolute inset-y-2 bg-[#cf6a6b]" style={{ left: at(r.due), width: wide(r.due, today) }} />}
                      {date && <span className="absolute inset-y-2 bg-[#9dbde3]" style={{ left: at(today), width: wide(today, date) }} />}
                      <span className="absolute inset-y-1 w-0.5 bg-ink" style={{ left: at(r.due) }} />
                    </span>
                    <span className="text-right max-md:col-start-1 max-md:text-left max-md:font-medium">{usd(r.arr)}</span>
                    <span className="flex justify-end text-xs max-md:col-start-3">{r.kind === "late" ? <select aria-label={`New go-live date for ${r.name}`} value={date ?? ""} onChange={(e) => agree(r.id, e.target.value)} className={`h-8 w-[132px] rounded-md border pl-2 pr-6 font-medium ${date ? "border-[#257de0] bg-[#e9f2fc]" : "border-black/15 bg-white"}`}><option value="">{date ? "Clear the date" : "Set a date"}</option>{[...new Set([...fridays, ...(date ? [date] : [])])].sort().map((d) => <option key={d} value={d}>{short(d)}</option>)}</select> : r.kind === "notes" ? <button type="button" aria-pressed={done.has(r.id)} aria-label={`Notes in for ${r.name}`} onClick={() => tick(r.id)} className={segment(done.has(r.id))}>{done.has(r.id) ? "✓ Notes in" : "Notes in"}</button> : <span className="text-ink-2">On time</span>}</span>
                  </li>
                );
              };
  return (
    <Section
      id="open"
      title={`${late.length} signed customer${late.length === 1 ? "" : "s"} (${usd(sum(late))} of ARR) ${late.length === 1 ? "is" : "are"} late to go live, and ${undated.length ? (undated.length === late.length ? "none has a new date" : `${undated.length} still ${undated.length === 1 ? "has" : "have"} no new date`) : `all have a new date: ${usd(sum(late.filter((r) => dates.get(r.id)! <= yearEnd)))} is live by December 31`}`}
      subtitle={subtitle}
      takeaway={`Do: ${[undated.length ? `${people(undated.map((r) => first(r.am)))} agree${new Set(undated.map((r) => r.am)).size === 1 ? "s" : ""} a date with ${undated.length === 1 ? undated[0].name : `all ${undated.length} late customers`} this week${stalled.length ? `, the ${stalled.length} stalled one${stalled.length === 1 ? "" : "s"} first (${usd(sum(stalled))})` : ""}` : "", now.length ? `${people(now.map((r) => first(r.ae)))} write${new Set(now.map((r) => r.ae)).size === 1 ? "s" : ""} the notes for ${now.length > 3 ? `${now.length} deals` : names(now.map((r) => r.name))} today` : unwritten.length ? `Next notes: ${unwritten[0].name}, by ${short(unwritten[0].notesBy!)}` : "", "Then make the handoff note a required step for Closed Won"].filter(Boolean).join(". ")}. Owner: ${people(late.map((r) => r.am))} (AMs) for dates, RevOps for the rule by December 1.`}
    >
      <div className="tabular text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
          <h3 className="font-semibold">Late customers: agree a new go-live date</h3>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
            {([["bg-[#c3ccd9]", "Signature to target"], ["bg-[#cf6a6b]", "Days late"], ["bg-[#9dbde3]", "To the new date"]] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-4 ${c}`} />{l}</span>)}
            {(done.size > 0 || dates.size > 0) && <button type="button" onClick={() => edit({ done: null, live: null })} className="hit font-medium text-link hover:underline">Clear my updates</button>}
          </p>
        </div>
        <div aria-hidden className={`mt-3 grid gap-x-5 border-b border-black/10 px-2 pb-2 text-xs font-medium text-ink-2 ${COLS}`}>
          <span className="max-md:hidden">Customer</span>
          <span className="relative block h-4">{ticks.map((d, k) => <span key={d} className={`absolute -translate-x-1/2 whitespace-nowrap ${k % 2 || Math.abs(Date.parse(d) - Date.parse(today)) < 25 * DAY ? "max-md:hidden" : ""}`} style={{ left: at(d) }}>{short(d)}</span>)}<span className="absolute -translate-x-1/2 whitespace-nowrap font-semibold text-ink" style={{ left: at(today) }}>Today</span></span>
          <span className="text-right max-md:hidden">ARR</span><span className="text-right max-md:hidden">Next step</span>
        </div>
        {setters.map((g) => <section key={g.name} aria-label={g.name}>
          <h4 className="flex justify-between gap-x-4 bg-[#f6f7f9] px-2 py-1.5 text-xs"><span><span className="font-semibold">{g.name}</span> <span className="text-ink-2">agrees a new date with {g.xs.length} late customer{g.xs.length === 1 ? "" : "s"}</span></span><span className="text-ink-2">{g.xs.filter((r) => dates.has(r.id)).length} of {g.xs.length} set, {usd(sum(g.xs))}</span></h4>
          <ul>{g.xs.map(row)}</ul>
        </section>)}
        <div className="mt-8 grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section aria-label="Handoff notes to write" className="min-w-0">
          <h3 className="text-base font-semibold">{unwritten.length ? `${unwritten.length} deals need handoff notes, ${usd(sum(unwritten))} in all` : "Every deal about to sign has its notes"}</h3>
          <p className="mt-1 text-xs text-ink-2">Notes are due two days before a deal signs. Tick a deal when its notes are in.</p>
          {spans.filter((c) => c.xs.length).map((c) => { const left = c.xs.filter((r) => !done.has(r.id)); return <section key={c.name} aria-label={c.name} className="mt-2">
            <h4 className="flex justify-between gap-x-4 bg-[#f6f7f9] px-2 py-1.5 text-xs"><span className={`font-semibold ${c === spans[0] && left.length ? "text-[#a32020]" : ""}`}>{c.name}</span><span className="text-ink-2">{left.length ? `${left.length} to write, ${usd(sum(left))}` : "all in"}</span></h4>
            <ul>{c.xs.map((r) => { const ok = done.has(r.id); const past = r.signed && r.start < today; const s = strip(r.ae); return <li key={r.id} className="border-b border-black/[.07]"><label className="grid cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-2 py-1.5 hover:bg-[#f6f7f9] sm:grid-cols-[16px_minmax(0,1fr)_64px_150px]">
              <input type="checkbox" checked={ok} aria-label={`Notes in for ${r.name}`} onChange={() => tick(r.id)} className="size-4 accent-[#257de0]" />
              <span className="min-w-0"><Link className={`font-medium hover:underline ${ok ? "text-ink-2 line-through" : "text-link"}`} href={`/deals/${r.id}`}>{r.name}</Link><span className="block text-xs text-ink-2">{ok ? "Notes in" : past ? <span className="font-medium text-[#a32020]">Signed {short(r.start)}, {Math.round((Date.parse(today) - Date.parse(r.start)) / DAY)} days ago</span> : `Due ${short(r.notesBy!)}, signs ${short(r.start)}`}</span></span>
              <span className="text-right font-medium">{usd(r.arr)}</span>
              <span className="text-xs max-sm:col-span-2 max-sm:col-start-2"><span className="font-medium">{r.ae}</span>{s && <span className={`block ${s.skipped / Math.max(1, s.wins) > 0.3 ? "text-[#a32020]" : "text-ink-2"}`}>skipped {s.skipped} of {s.wins} before</span>}</span>
            </label></li>; })}</ul>
          </section>; })}
        </section>
        <section aria-label="What handoff notes are worth" className="min-w-0">
          <h3 className="text-base font-semibold">{proof}</h3>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">Each dot is one win, at the time it took to go live.<span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full border-2 border-[#8b9bb0] bg-white" />Not live yet</span><span>Green = inside the target</span></p>
          <div className="mt-3 grid items-end gap-x-5 gap-y-1 sm:grid-cols-[104px_minmax(0,1fr)]">
            {pools.map((p) => <Fragment key={p.name}><span className="self-center"><span className="font-semibold">{p.name}</span><span className="block text-xs text-ink-2"><span className={p.bad ? "font-medium text-[#a32020]" : "font-medium text-good-text"}>{p.onTime} of {p.live} live on time</span>{p.n > p.live && `, ${p.n - p.live} not live yet`}</span></span>
              <span role="img" aria-label={`${p.name}: ${p.onTime} of ${p.live} customers now live got there inside the target`} className="relative block" style={{ height: 16 + p.lanes * 9 }}><span className="absolute inset-y-0 left-0 bg-[#e6f2ea]" style={{ width: x(1) }} /><span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: x(1) }} />{p.marks.map((m) => { const c = p.bad ? "#c24a4b" : "#8b9bb0"; return <Link key={m.id} href={`/deals/${m.id}`} tabIndex={-1} aria-hidden title={`${m.name}, ${m.ae}: ${m.live ? "live at" : "not live, now at"} ${m.ratio.toFixed(1)}x its target`} className={`absolute size-2 -translate-x-1/2 rounded-full hover:ring-2 hover:ring-ink/40 ${m.live ? "" : "border-2 bg-white"}`} style={{ left: x(m.ratio), bottom: 8 + m.lane * 9, ...(m.live ? { background: c } : { borderColor: c }) }} />; })}</span></Fragment>)}
            <span className="max-sm:hidden" /><span aria-hidden className="relative block h-4 text-xs text-ink-2">{[0, 1, 2].map((v) => <span key={v} className={`absolute whitespace-nowrap ${v ? "-translate-x-1/2" : ""} ${v === 1 ? "font-semibold text-ink" : ""}`} style={{ left: x(v) }}>{v === 0 ? "Signed" : v === 1 ? "Go-live target" : "2x target"}</span>)}</span>
          </div>
        </section>
        </div>
        {fine.filter((r) => r.kind === "fine").length > 0 && <p className="mt-3 px-2 text-ink-2"><span className="font-medium text-ink">On time, nothing to do:</span> {fine.filter((r) => r.kind === "fine").map((r, k) => <span key={r.id}>{k > 0 && ", "}<Link className="text-link hover:underline" href={`/deals/${r.id}`}>{r.name}</Link> by {short(r.due)}</span>)}.</p>}
      </div>
    </Section>
  );
}
