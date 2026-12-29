"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { pct } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { managerOf } from "@/lib/team";
import { bookBalance, DEFAULT_WEIGHTS, scoreAccount, suggestRebalance, winRateByTier, type ScoredInput, type Seg, type Weights } from "@/lib/territory";
import { Pill, Section, SimpleTable, SourceNote } from "./ui";

const W: { key: keyof Weights; label: string }[] = [
  { key: "industry", label: "Industry fit" },
  { key: "crm", label: "CRM in place" },
  { key: "size", label: "Company size (100–5,000)" },
  { key: "funding", label: "Recent funding" },
  { key: "layoffs", label: "Recent layoffs (penalty)" },
];

/** Bar left or right of the segment average. Red = more than 15% off. */
function Diverge({ value }: { value: number }) {
  const half = Math.min(50, (Math.abs(value) / 0.5) * 50);
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span aria-hidden className="relative inline-block h-2.5 w-12 rounded-sm bg-black/[.06] sm:w-28">
        <span className="absolute inset-y-0" style={{ width: `${half}%`, left: value >= 0 ? "50%" : `${50 - half}%`, background: Math.abs(value) > 0.15 ? "#dc3c3d" : "#8b9bb0" }} />
        <span className="absolute -inset-y-0.5 left-1/2 w-px bg-ink" />
      </span>
      <span className="min-w-11">{value >= 0 ? "+" : "−"}{pct(Math.abs(value))}</span>
    </span>
  );
}

export function TerritoryApp({ accounts, aes }: { accounts: ScoredInput[]; aes: { repId: string; repName: string; segment: Seg }[] }) {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const wKey = W.map(({ key }) => sp.get(`w_${key}`) ?? "").join("|");
  const w = useMemo(() => {
    const out: Weights = { ...DEFAULT_WEIGHTS };
    wKey.split("|").forEach((v, k) => {
      if (v !== "" && Number.isFinite(Number(v))) out[W[k].key] = Math.min(2, Math.max(0, Number(v)));
    });
    return out;
  }, [wKey]);
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (value === null) next.delete(key);
    else next.set(key, value);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };
  const segment: Seg = (["SMB", "MM", "ENT"] as Seg[]).find((s) => s === sp.get("segment")) ?? "MM";
  const [selected, setSelected] = useState<string | null>(null);

  const name = (id: string) => aes.find((a) => a.repId === id)?.repName ?? id;
  const aeList = useMemo(() => aes.map(({ repId, segment }) => ({ repId, segment })), [aes]);
  const balance = useMemo(() => bookBalance(accounts, w, aeList), [accounts, w, aeList]);
  const rebalance = useMemo(() => suggestRebalance(accounts, w, aeList), [accounts, w, aeList]);
  const tiers = winRateByTier(accounts.filter((a) => a.closedSqos > 0), w);
  const prospects = accounts.filter((a) => a.type === "Prospect" && a.segment === segment).map((a) => ({ a, s: scoreAccount(a, w) })).sort((x, y) => y.s.total - x.s.total);
  const sel = prospects.find((p) => p.a.accountId === selected) ?? prospects[0];
  const segCv = balance.bySeg.find((b) => b.segment === segment)!;
  const after = rebalance.after.find((b) => b.segment === segment)!;
  const richest = balance.rows.filter((r) => r.segment === segment).sort((x, y) => y.deviation - x.deviation)[0];
  const moves = rebalance.moves.filter((m) => m.segment === segment);

  return (
    <div className="space-y-4">
      <Section
        title={moves.length ? `${name(richest.ownerId).split(" ")[0]}'s book is ${pct(richest.deviation)} richer than average; move ${moves.length} account${moves.length === 1 ? "" : "s"} to even it out` : `${segment} books are already even (${pct(segCv.cv)} spread)`}
        takeaway={moves.length ? `Do: approve these moves before Q1 planning. Accounts with an open deal stay where they are. Owner: ${managerOf(segment)}, by December 1.` : undefined}
        subtitle={`Each AE's prospects, in fit points, against the ${segment} average.${moves.length ? ` The spread drops from ${pct(segCv.cv)} to ${pct(after.cv)}.` : ""}`}
        actions={
          <div role="tablist" aria-label="Segment" className="flex gap-1 text-xs">
            {(["SMB", "MM", "ENT"] as Seg[]).map((s) => (
              <button key={s} role="tab" aria-selected={segment === s} onClick={() => set("segment", s === "MM" ? null : s)} className={`rounded-md border px-2.5 py-1 ${segment === s ? "border-ink bg-ink text-white" : "border-black/15"}`}>
                {s}
              </button>
            ))}
          </div>
        }
      >
        <div className="grid gap-6">
          <div>
            <h3 className="text-sm font-medium">Books today</h3>
            <SimpleTable
              rightFrom={1}
              head={["AE", { label: "vs average", metric: "vsAvg" }, { label: "Prospects", metric: "prospects" }, { label: "A / B / C", metric: "icpTier" }]}
              rows={balance.rows
                .filter((r) => r.segment === segment)
                .sort((x, y) => y.deviation - x.deviation)
                .map((r) => [
                  <Link key={r.ownerId} className="text-link hover:underline" href={dealsHref({ owner: r.ownerId, title: `${name(r.ownerId)}: all deals` })}>{name(r.ownerId)}</Link>,
                  <Diverge key="d" value={r.deviation} />,
                  r.accounts,
                  `${r.tiers.A} / ${r.tiers.B} / ${r.tiers.C}`,
                ])}
            />
          </div>
          <div>
            <h3 className="text-sm font-medium">Suggested moves</h3>
            {moves.length === 0 ? (
              <p className="mt-2 text-sm text-ink-2">Books are already within 20 points of each other.</p>
            ) : (
              <SimpleTable
                rightFrom={2}
                head={["Account", "From → to", { label: "Points", metric: "icpPoints" }]}
                rows={moves.map((m) => [m.accountName, <span key="m"><span className="sm:hidden">{name(m.from).split(" ")[0]} → {name(m.to).split(" ")[0]}</span><span className="hidden sm:inline">{name(m.from)} → {name(m.to)}</span></span>, m.points.toFixed(0)])}
              />
            )}
            <SourceNote>Each move takes a prospect from the richest book to the poorest. Prospects only; customers stay with their owner.</SourceNote>
          </div>
        </div>
      </Section>

      <Section title={`Top 8 ${segment} prospects by fit score`} subtitle="Click an account to see why it scores what it does." takeaway={`Do: each owner opens these accounts this week. Owner: ${managerOf(segment)}, checked in the next 1:1s.`}>
        <div className="grid gap-6 lg:grid-cols-3">
        <div className="overflow-x-auto lg:col-span-2">
          <table data-pad className="tabular w-full text-sm">
            <thead className="sticky top-0 border-b border-black/10 bg-white">
              <tr>
                {["Account", "Score", "Tier", "Owner", "Industry", "Employees"].map((h, k) => (
                  <th key={h} scope="col" className={`px-2 py-2 sm:px-3 text-xs font-medium text-ink-2 ${k === 1 || k === 5 ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {prospects.slice(0, 8).map(({ a, s }) => (
                <tr key={a.accountId} className={`border-b border-black/5 ${sel?.a.accountId === a.accountId ? "bg-[#257de0]/10" : "hover:bg-black/[.02]"}`}>
                  <td className="h-9 px-2 py-1 sm:px-3">
                    <button type="button" onClick={() => setSelected(a.accountId)} className="whitespace-nowrap text-left font-medium text-link hover:underline">{a.accountName}</button>
                  </td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right">{s.total.toFixed(0)}</td>
                  <td className="h-9 px-2 py-1 sm:px-3">{s.tier}</td>
                  <td className="whitespace-nowrap h-9 px-2 py-1 sm:px-3">{a.ownerId ? name(a.ownerId) : "–"}</td>
                  <td className="h-9 whitespace-nowrap px-2 py-1 sm:px-3">{a.industry}</td>
                  <td className="h-9 px-2 py-1 sm:px-3 text-right">{a.employees.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="text-sm font-medium">Why {sel?.a.accountName ?? "this account"} scores {sel?.s.total.toFixed(0) ?? "–"}</h3>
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
              <p className="mt-2 text-xs text-ink-2">Owner: {sel.a.ownerId ? name(sel.a.ownerId) : "unassigned"}</p>
            </>
          )}
        </div>
        </div>
      </Section>

      <div>
        <Section
          title="What makes an account a good fit"
          subtitle={(() => {
            const [A, B, C] = tiers.map((t) => t.winRate ?? 0);
            const spread = `closed SQOs win A ${pct(A)} · B ${pct(B)} · C ${pct(C)}`;
            return A > B && B > C && A - C >= 0.08 ? `These weights predict outcomes: ${spread}.` : `These weights only partly predict outcomes (${spread}); move a weight to widen the spread.`;
          })()}
        >
          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {W.map(({ key, label }) => (
              <div key={key}>
                <div className="flex justify-between text-xs">
                  <label htmlFor={`w-${key}`} className="font-medium">{label}</label>
                  <span className="tabular">{w[key].toFixed(1)}x</span>
                </div>
                <input id={`w-${key}`} type="range" min={0} max={2} step={0.1} value={w[key]} onChange={(e) => set(`w_${key}`, e.target.value)} className="mt-1 w-full accent-[#257de0]" />
              </div>
            ))}
          </div>
          <SourceNote>Score = 20 base + industry + CRM + size + funding − layoffs, capped 0–100. Tier A ≥ 70, B ≥ 45, C below.</SourceNote>
        </Section>
      </div>
    </div>
  );
}
