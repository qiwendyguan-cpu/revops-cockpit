"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { pct } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { bookBalance, DEFAULT_WEIGHTS, scoreAccount, suggestRebalance, winRateByTier, type ScoredInput, type Seg, type Weights } from "@/lib/territory";
import { Pill, Section, SimpleTable, SourceNote, Disclosure } from "./ui";

const W: { key: keyof Weights; label: string }[] = [
  { key: "industry", label: "Industry fit" },
  { key: "crm", label: "CRM in place" },
  { key: "size", label: "Company size (100–5,000)" },
  { key: "funding", label: "Recent funding" },
  { key: "layoffs", label: "Recent layoffs (penalty)" },
];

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
  const [segment, setSegment] = useState<Seg>("MM");
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const name = (id: string) => aes.find((a) => a.repId === id)?.repName ?? id;
  const aeList = useMemo(() => aes.map(({ repId, segment }) => ({ repId, segment })), [aes]);
  const balance = useMemo(() => bookBalance(accounts, w, aeList), [accounts, w, aeList]);
  const rebalance = useMemo(() => suggestRebalance(accounts, w, aeList), [accounts, w, aeList]);
  const tiers = winRateByTier(accounts.filter((a) => a.closedSqos > 0), w);
  const prospects = accounts.filter((a) => a.type === "Prospect" && a.segment === segment).map((a) => ({ a, s: scoreAccount(a, w) })).sort((x, y) => y.s.total - x.s.total);
  const sel = prospects.find((p) => p.a.accountId === selected) ?? prospects[0];
  const segCv = balance.bySeg.find((b) => b.segment === segment)!;
  const after = rebalance.after.find((b) => b.segment === segment)!;
  const moves = rebalance.moves.filter((m) => m.segment === segment);

  return (
    <div className="space-y-4">
      <Section
        title={`${segment} books are ${pct(segCv.cv)} uneven today; ${moves.length} suggested move${moves.length === 1 ? "" : "s"} bring${moves.length === 1 ? "s" : ""} that to ${pct(after.cv)}`}
        subtitle="How far each AE's book of prospects (total ICP points) sits from the segment average. Lower is fairer."
        takeaway={(() => {
          const [A, B, C] = tiers.map((t) => t.winRate ?? 0);
          return A > B && B > C ? undefined : "The score doesn't yet separate B from C accounts (below), so re-weight it before acting on these moves.";
        })()}
        actions={
          <div role="tablist" aria-label="Segment" className="flex gap-1 text-xs">
            {(["SMB", "MM", "ENT"] as Seg[]).map((s) => (
              <button key={s} role="tab" aria-selected={segment === s} onClick={() => setSegment(s)} className={`rounded-md border px-2.5 py-1 ${segment === s ? "border-ink bg-ink text-white" : "border-black/15"}`}>
                {s}
              </button>
            ))}
          </div>
        }
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">Books today</h3>
            <SimpleTable
              rightFrom={1}
              mobileHide={[1, 4]}
              head={["AE", { label: "Prospects", metric: "prospects" }, { label: "ICP points", metric: "icpPoints" }, { label: "vs avg", metric: "vsAvg" }, { label: "A / B / C", metric: "icpTier" }]}
              rows={balance.rows
                .filter((r) => r.segment === segment)
                .map((r) => [
                  <Link key={r.ownerId} className="text-series-1 hover:underline" href={dealsHref({ owner: r.ownerId, title: `${name(r.ownerId)}: all deals` })}>{name(r.ownerId)}</Link>,
                  r.accounts,
                  r.points.toFixed(0),
                  <span key="d" className={Math.abs(r.deviation) > 0.15 ? "font-medium text-[#a32020]" : ""}>{r.deviation >= 0 ? "+" : ""}{pct(r.deviation)}</span>,
                  `${r.tiers.A} / ${r.tiers.B} / ${r.tiers.C}`,
                ])}
            />
          </div>
          <Disclosure className="self-start" summary={moves.length ? `See the ${moves.length} suggested move${moves.length === 1 ? "" : "s"}` : "Suggested moves (none needed)"}>
            {moves.length === 0 ? (
              <p className="mt-2 text-sm text-ink-2">Books are already within 20 points of each other.</p>
            ) : (
              <SimpleTable
                rightFrom={3}
                head={["Account", "From", "To", { label: "Points", metric: "icpPoints" }]}
                rows={moves.map((m) => [m.accountName, name(m.from), name(m.to), m.points.toFixed(0)])}
              />
            )}
            <SourceNote>Each move takes a prospect from the richest book to the poorest. Prospects only, and never one with an open deal; customers stay with their owner.</SourceNote>
          </Disclosure>
        </div>
      </Section>

      <div className="grid gap-4">
        <Section
          title={(() => {
            const [A, B, C] = tiers.map((t) => t.winRate ?? 0);
            const spread = `A ${pct(A)} · B ${pct(B)} · C ${pct(C)}`;
            if (A > B && B > C && A - C >= 0.08) return `The score predicts outcomes: ${spread}`;
            if (A > C) return `${B < C ? "B accounts win no better than C" : "The tiers barely separate"} (${spread}): re-weight before the FY27 territory carve`;
            return `These weights don't predict outcomes: ${spread}`;
          })()}
          subtitle="Win rate of closed new-logo SQOs at accounts in each tier. A good score gives a clean A > B > C ladder."
        >
          <SimpleTable
            rightFrom={1}
            head={[{ label: "Tier", metric: "icpTier" }, "Accounts", { label: "Closed SQOs", metric: "closedSqos" }, { label: "Win rate", metric: "winRate" }]}
            rows={tiers.map((t) => [t.tier, t.accounts, t.closed, <span key={t.tier}>{pct(t.winRate)}{t.closed < 30 && <span className="ml-1 text-[11px] text-ink-2">(small n)</span>}</span>])}
          />
          <Disclosure summary="Tune the scoring weights" className="mt-4">
          <div className="space-y-4">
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
          </Disclosure>
        </Section>

      </div>

      <Disclosure summary={`Score any ${segment} prospect: top prospects and why each scores what it does`}>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
      <Section title={`Top ${segment} prospects by ICP score`} subtitle="Click a row to see why it scores what it does.">
        <div className="overflow-x-auto">
          <table className="mh-2 mh-3 mh-4 tabular w-full text-sm">
            <thead className="sticky top-0 border-b border-black/10 bg-white">
              <tr>
                {["Account", "Industry", "Employees", "CRM", "Owner", "Score", "Tier"].map((h, k) => (
                  <th key={h} scope="col" className={`px-3 py-2 text-xs font-medium text-ink-2 ${k >= 5 || k === 2 ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {prospects.slice(0, showAll ? 60 : 10).map(({ a, s }) => (
                <tr key={a.accountId} className={`border-b border-black/5 ${sel?.a.accountId === a.accountId ? "bg-[#257de0]/10" : "hover:bg-black/[.02]"}`}>
                  <td className="px-3 py-1.5">
                    <button type="button" onClick={() => setSelected(a.accountId)} className="text-left font-medium text-series-1 hover:underline">{a.accountName}</button>
                  </td>
                  <td className="px-3 py-1.5">{a.industry}</td>
                  <td className="px-3 py-1.5 text-right">{a.employees.toLocaleString("en-US")}</td>
                  <td className="px-3 py-1.5">{a.crm}</td>
                  <td className="px-3 py-1.5">{a.ownerId ? name(a.ownerId) : "–"}</td>
                  <td className="px-3 py-1.5 text-right">{s.total.toFixed(0)}</td>
                  <td className="px-3 py-1.5 text-right">{s.tier}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs font-medium text-series-1 hover:underline">
          {showAll ? "Show top 10" : "Show top 60"}
        </button>
      </Section>
          </div>
        <Section title={`Why ${sel?.a.accountName ?? "this account"} scores ${sel?.s.total.toFixed(0) ?? "–"}`} subtitle="Pick an account in the table below to see its breakdown.">
          {sel && (
            <>
              <SimpleTable
                rightFrom={2}
                head={["Component", "Value", { label: "Points", metric: "icpScore" }]}
                rows={[
                  ["Base", "", sel.s.base.toFixed(0)],
                  ["Industry", sel.a.industry, sel.s.industry.toFixed(1)],
                  ["CRM", sel.a.crm, sel.s.crm.toFixed(1)],
                  ["Size", `${sel.a.employees.toLocaleString("en-US")} employees`, sel.s.size.toFixed(1)],
                  ["Funding", sel.a.recentFunding ? "Raised recently" : "No", sel.s.funding.toFixed(1)],
                  ["Layoffs", sel.a.recentLayoffs ? "Recent layoffs" : "No", sel.s.layoffs.toFixed(1)],
                  [<strong key="t">Total</strong>, <Pill key="p" tone={sel.s.tier === "A" ? "good" : sel.s.tier === "B" ? "warn" : "neutral"}>Tier {sel.s.tier}</Pill>, <strong key="v">{sel.s.total.toFixed(0)}</strong>],
                ]}
              />
              <p className="mt-2 text-xs text-ink-2">Owner: {sel.a.ownerId ? name(sel.a.ownerId) : "unassigned"}</p>
            </>
          )}
        </Section>
        </div>
      </Disclosure>
    </div>
  );
}
