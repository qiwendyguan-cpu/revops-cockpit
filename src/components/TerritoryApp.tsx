"use client";
import { ScrollArea } from "./ScrollArea";
import Link from "next/link";
import { useMemo, useState } from "react";
import { segment as segmentButton } from "@/lib/controls";
import { pct } from "@/lib/format";
import { oneOnOne } from "@/lib/links";
import { managerOf } from "@/lib/team";
import { useLiveParams } from "@/lib/useLiveParams";
import { bookBalance, DEFAULT_WEIGHTS, scoreAccount, suggestRebalance, winRateByTier, type ScoredInput, type Seg, type Weights } from "@/lib/territory";
import { Pill, Section, SimpleTable, SourceNote, Watch } from "./ui";

const W: { key: keyof Weights; label: string }[] = [
  { key: "industry", label: "Industry fit" },
  { key: "crm", label: "CRM in place" },
  { key: "size", label: "Company size" },
  { key: "funding", label: "Recent funding" },
  { key: "layoffs", label: "Recent layoffs (penalty)" },
];

/** Bar left or right of the segment average. Amber = more than 15% off. */
const signedPct = (v: number) => (Math.abs(v) < 0.005 ? "0%" : `${v > 0 ? "+" : "−"}${pct(Math.abs(v))}`);

function Diverge({ value, after }: { value: number; after?: number }) {
  const half = Math.min(50, (Math.abs(value) / 0.5) * 50);
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span aria-hidden className="relative inline-block h-2.5 w-10 rounded-sm bg-black/[.06] sm:w-24">
        <span className="absolute inset-y-0" style={{ width: `${half}%`, left: value >= 0 ? "50%" : `${50 - half}%`, background: "#8b9bb0" }} />
        <span className="absolute -inset-y-0.5 left-1/2 w-px bg-ink" />
        {after !== undefined && <span className="absolute top-1/2 hidden h-2 w-2 sm:block -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-ink bg-white" style={{ left: `${50 + Math.max(-50, Math.min(50, (after / 0.5) * 50))}%` }} />}
      </span>
      <span className="inline-block min-w-[62px] text-right">{Math.abs(value) > 0.15 ? <Watch>{signedPct(value)}</Watch> : signedPct(value)}</span>
    </span>
  );
}

export function TerritoryApp({ accounts, aes }: { accounts: ScoredInput[]; aes: { repId: string; repName: string; segment: Seg }[] }) {
  const { sp, edit } = useLiveParams();
  const wKey = W.map(({ key }) => sp.get(`w_${key}`) ?? "").join("|");
  const w = useMemo(() => {
    const out: Weights = { ...DEFAULT_WEIGHTS };
    wKey.split("|").forEach((v, k) => {
      if (v !== "" && Number.isFinite(Number(v))) out[W[k].key] = Math.min(2, Math.max(0, Number(v)));
    });
    return out;
  }, [wKey]);
  const set = (key: string, value: string | null) => edit({ [key]: value });
  const segment: Seg = (["SMB", "MM", "ENT"] as Seg[]).find((s) => s === sp.get("segment")) ?? "MM";
  const [selected, setSelected] = useState<string | null>(null);

  const name = (id: string) => aes.find((a) => a.repId === id)?.repName ?? id;
  const aeList = useMemo(() => aes.map(({ repId, segment }) => ({ repId, segment })), [aes]);
  const balance = useMemo(() => bookBalance(accounts, w, aeList), [accounts, w, aeList]);
  const rebalance = useMemo(() => suggestRebalance(accounts, w, aeList), [accounts, w, aeList]);
  const tiers = winRateByTier(accounts.filter((a) => a.closedSqos > 0), w);
  const prospects = accounts.filter((a) => a.type === "Prospect" && a.segment === segment && !a.hasOpenDeal).map((a) => ({ a, s: scoreAccount(a, w) })).sort((x, y) => Math.round(y.s.total) - Math.round(x.s.total) || y.a.employees - x.a.employees);
  const sel = prospects.find((p) => p.a.accountId === selected) ?? prospects[0];
  const after = rebalance.after.find((b) => b.segment === segment)!;
  const richest = balance.rows.filter((r) => r.segment === segment).sort((x, y) => y.deviation - x.deviation)[0];
  // Within 15% of the average counts as balanced, so small gaps don't trigger moves.
  const balanced = balance.rows.filter((r) => r.segment === segment).every((r) => Math.abs(r.deviation) <= 0.15);
  const moves = balanced ? [] : rebalance.moves.filter((m) => m.segment === segment);

  const moveTo = new Map(moves.map((m) => [m.accountId, m.to]));

  return (
    <div className="space-y-4">
      <Section
        title={moves.length ? `${name(richest.ownerId).split(" ")[0]}'s book is ${pct(richest.deviation)} richer than average; move ${moves.length} account${moves.length === 1 ? "" : "s"} to even it out` : `${segment} books are balanced; no moves needed`}
        takeaway={moves.length ? `Do: have each manager confirm these moves, as scores only partly predict wins. Accounts with an open deal stay where they are. Owner: ${managerOf(segment)}, by December 1.` : undefined}
        subtitle={`Each AE's prospects, scored for account quality, against the ${segment} average.${moves.length ? ` After the moves, books are ${after.cv < 0.05 ? "nearly even" : "closer to even"}.` : ""}`}
        actions={
          <div role="group" aria-label="Segment" className="flex gap-1.5 text-xs">
            {(["ENT", "MM", "SMB"] as Seg[]).map((s) => (
              <button key={s} type="button" aria-pressed={segment === s} onClick={() => set("segment", s === "MM" ? null : s)} className={segmentButton(segment === s)}>
                {s}
              </button>
            ))}
          </div>
        }
      >
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">Books today</h3>
            <SimpleTable
              rightFrom={1}
              phoneHide={moves.length ? [3] : []}
              head={["AE", { label: "vs average", metric: "vsAvg" }, ...(moves.length ? ["After moves"] : []), { label: "A / B / C", metric: "icpTier" }]}
              rows={balance.rows
                .filter((r) => r.segment === segment)
                .sort((x, y) => y.deviation - x.deviation)
                .map((r) => [
                  <Link key={r.ownerId} className="text-link hover:underline" href={oneOnOne(r.ownerId, name(r.ownerId))}>{name(r.ownerId)}<span className="block text-xs text-ink-2">{r.accounts} prospects</span></Link>,
                  <Diverge key="d" value={r.deviation} after={moves.length ? rebalance.afterRows.find((x) => x.ownerId === r.ownerId)?.deviation : undefined} />,
                  ...(moves.length ? [signedPct(rebalance.afterRows.find((x) => x.ownerId === r.ownerId)?.deviation ?? 0)] : []),
                  `${r.tiers.A} / ${r.tiers.B} / ${r.tiers.C}`,
                ])}
            />
            <div className="mt-2">
            <SourceNote>Amber = more than 15% from the average; bars run to 50% either side.{moves.length > 0 && <span className="hidden sm:inline"> ○ = after the moves.</span>} Each move takes a prospect from the richest book to the poorest; customers stay with their owner.</SourceNote>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold">Suggested moves</h3>
            {moves.length === 0 ? (
              <p className="mt-2 text-sm text-ink-2">Every book is within 15% of the average.</p>
            ) : (
              <SimpleTable
                rightFrom={2}
                head={["Account", "From → to", { label: "Points", metric: "icpPoints" }]}
                phoneHide={[2]}
                rows={moves.map((m) => [<span key="a">{m.accountName}<span className="block text-xs text-ink-2 sm:hidden">{m.points.toFixed(0)} points</span></span>, <span key="m"><span className="sm:hidden">{name(m.from).split(" ")[0]} → {name(m.to).split(" ")[0]}</span><span className="hidden sm:inline">{name(m.from)} → {name(m.to)}</span></span>, m.points.toFixed(0)])}
              />
            )}
          </div>
        </div>
      </Section>

      <Section title={`Top 8 ${segment} prospects with no open deal, by fit score`} subtitle="Ties go to the larger company. Click an account to see its score." takeaway={moves.length ? `Do: each owner opens these accounts this week; where a move is suggested, the new owner opens it once approved. Owner: ${managerOf(segment)}, checked in the next 1:1s.` : `Do: each owner opens these accounts this week. Owner: ${managerOf(segment)}, checked in the next 1:1s.`}>
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
        <h3 className="mb-2 text-sm font-semibold">Prospects</h3>
        <ScrollArea label="Prospects" className="-mx-2 sm:-mx-3">
          <table data-pad className="phone-2 tabular w-full text-sm">
            <thead className="sticky top-0 border-b border-black/10 bg-white">
              <tr>
                {["Account", "Score", "Owner", "Industry", "Employees"].map((h, k) => (
                  <th key={h} scope="col" className={`px-2 py-2 sm:px-3 text-xs font-medium text-ink-2 ${k === 1 || k === 4 ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {prospects.slice(0, 8).map(({ a, s }) => (
                <tr key={a.accountId} className={`border-b border-black/5 ${sel?.a.accountId === a.accountId ? "bg-[#e9f2fc]" : "hover:bg-black/[.02]"}`}>
                  <td className="h-9 px-2 py-1 sm:px-3">
                    <button type="button" aria-pressed={sel?.a.accountId === a.accountId} onClick={() => { setSelected(a.accountId); if (window.matchMedia("(max-width: 1023px)").matches) document.getElementById("why-score")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className="hit w-full justify-between gap-2 whitespace-nowrap text-left font-medium text-ink">{a.accountName}<span aria-hidden className="text-ink-2">›</span></button>
                    <span className="block text-xs text-ink-2 sm:hidden">{moveTo.has(a.accountId) ? `${name(a.ownerId!).split(" ")[0]} → ${name(moveTo.get(a.accountId)!).split(" ")[0]}` : a.ownerId ? name(a.ownerId) : "No owner"}</span>
                  </td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right">{s.total.toFixed(0)}</td>
                  <td className="whitespace-nowrap h-9 px-2 py-1 sm:px-3">{moveTo.has(a.accountId) ? <>{name(a.ownerId!).split(" ")[0]} → {name(moveTo.get(a.accountId)!).split(" ")[0]}</> : a.ownerId ? name(a.ownerId) : "–"}</td>
                  <td className="h-9 whitespace-nowrap px-2 py-1 sm:px-3">{a.industry}</td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right">{a.employees.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
        </div>
        <div>
          <h3 id="why-score" className="text-sm font-semibold">Why {sel?.a.accountName ?? "this account"} scores {sel?.s.total.toFixed(0) ?? "–"}</h3>
          {sel && (
            <>
              <SimpleTable
                rightFrom={2}
                head={["Component", "Value", { label: "Points", metric: "icpScore" }]}
                rows={[
                  ["Base", "", sel.s.base.toFixed(0)],
                  ["Industry", sel.a.industry, sel.s.industry.toFixed(0)],
                  ["CRM", sel.a.crm, sel.s.crm.toFixed(0)],
                  ["Size", `${sel.a.employees.toLocaleString("en-US")} employees`, sel.s.size.toFixed(0)],
                  ["Funding", sel.a.recentFunding ? "Raised recently" : "No", sel.s.funding.toFixed(0)],
                  ["Layoffs", sel.a.recentLayoffs ? "Recent layoffs" : "No", sel.s.layoffs.toFixed(0)],
                  [<strong key="t">Total</strong>, <Pill key="p" tone={sel.s.tier === "A" ? "good" : sel.s.tier === "B" ? "warn" : "neutral"}>Tier {sel.s.tier}</Pill>, <strong key="v">{sel.s.total.toFixed(0)}</strong>],
                ]}
              />
            </>
          )}
        </div>
        </div>
        <h3 className="mt-6 border-t border-[#e4e6ea] pt-5 text-sm font-semibold">What makes an account a good fit</h3>
        <p className="mb-3 mt-0.5 text-xs text-ink-2">{(() => {
            const [A, B, C] = tiers.map((t) => t.winRate ?? 0);
            const spread = `closed SQOs win A ${pct(A)} · B ${pct(B)} · C ${pct(C)}`;
            return A > B && B > C && A - C >= 0.08 ? `These weights predict outcomes: ${spread}.` : `These weights only partly predict outcomes (${spread}).`;
          })()} Move a slider to change what counts.</p>
          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-5">
            {W.map(({ key, label }) => (
              <div key={key}>
                <div className="flex justify-between text-xs">
                  <label htmlFor={`w-${key}`} className="font-medium">{label}</label>
                  <span className="tabular">{w[key].toFixed(1)}x</span>
                </div>
                <input id={`w-${key}`} type="range" min={0} max={2} step={0.1} value={w[key]} aria-valuetext={`${w[key].toFixed(1)}x`} onChange={(e) => set(`w_${key}`, e.target.value)} className="mt-1 w-full accent-[#257de0]" />
              </div>
            ))}
          </div>
          <SourceNote>Score = 20 base + industry + CRM + size + funding − layoffs, capped 0–100. Tier A ≥ 70, B ≥ 45, C below.</SourceNote>
      </Section>
    </div>
  );
}
