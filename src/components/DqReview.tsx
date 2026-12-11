"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReviewResult } from "@/lib/dqReview";
import { usd } from "@/lib/format";

type Decision = "accepted" | "rejected";
const KEY = "dq-review-decisions";

/** AI-proposed flags, kept visually apart from rule flags, each accepted or rejected by a person. */
export function DqReview() {
  const [result, setResult] = useState<(ReviewResult & { warning?: string }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  useEffect(() => {
    try {
      const s = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore saved decisions after hydration
      if (s) setDecisions(JSON.parse(s));
    } catch {
      /* ignore */
    }
  }, []);
  const decide = (k: string, d: Decision) => {
    const next = { ...decisions, [k]: d };
    setDecisions(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };
  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch("/api/dq-review", { method: "POST" });
      if (!r.ok) throw new Error(`Review failed (${r.status})`);
      setResult(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Review failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-md border-2 border-dashed border-[#7b61c9]/50 bg-[#f6f3fd] p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded bg-[#7b61c9] px-1.5 py-0.5 text-[11px] font-semibold text-white">Proposed, not applied</span>
        <button type="button" onClick={run} disabled={loading} className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
          {loading ? "Reviewing…" : result ? "Run again" : "Review late-stage deals"}
        </button>
        {result && (
          <span className="text-xs text-ink-2">
            {result.source === "claude" ? `Claude (${result.model})` : "Consistency checks (no AI key on this deployment)"} reviewed {result.reviewed} deals ·{" "}
            {result.flags.length} proposed · {Object.keys(decisions).filter((k) => result.flags.some((f) => `${f.oppId}:${f.field}` === k)).length} decided
          </span>
        )}
      </div>
      {result?.warning && <p className="mt-2 text-xs text-[#7a5300]">{result.warning}</p>}
      {error && <p className="mt-2 text-xs text-[#a32020]">{error}</p>}
      {result && result.flags.length === 0 && <p className="mt-3 text-sm">No contradictions found in the reviewed deals.</p>}
      {result && result.flags.length > 0 && (
        <ul className="mt-3 space-y-2">
          {result.flags.map((f) => {
            const k = `${f.oppId}:${f.field}`;
            const d = decisions[k];
            return (
              <li key={k} className={`rounded border border-black/10 bg-white p-3 text-sm ${d === "rejected" ? "opacity-50" : ""}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>
                    <Link href={`/deals/${f.oppId}`} className="font-medium text-series-1 hover:underline">{f.oppId}</Link>{" "}
                    <span className="text-ink-2">· {f.ownerName} · {f.segment} · {usd(f.amount)}</span>
                  </span>
                  <span className="flex gap-1.5">
                    <button type="button" aria-pressed={d === "accepted"} onClick={() => decide(k, "accepted")} className={`rounded border px-2 py-0.5 text-xs ${d === "accepted" ? "border-good bg-[#e7f6ea] font-semibold" : "border-black/15"}`}>
                      ✓ Accept
                    </button>
                    <button type="button" aria-pressed={d === "rejected"} onClick={() => decide(k, "rejected")} className={`rounded border px-2 py-0.5 text-xs ${d === "rejected" ? "border-critical bg-[#fde8e8] font-semibold" : "border-black/15"}`}>
                      ✕ Reject
                    </button>
                  </span>
                </div>
                <p className="mt-1">
                  <span className="font-medium">{f.field}:</span> <q className="text-ink-2">{f.value}</q>
                </p>
                <p className="mt-0.5 text-[13px]">
                  <span className="font-medium">Why: </span>
                  {f.reason}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-ink-2">
        Scope: open deals at stage 3–4 whose fields all pass the placeholder rule. The model sees only those fields, segment, stage, amount and close date. Accepting a flag records your decision in this browser; it does not edit the CRM.
      </p>
    </div>
  );
}
