"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { dealsHref } from "@/lib/links";
import { checkNumbers, type NarrativeResult } from "@/lib/narrative";
import type { Wbr } from "@/lib/wbr";
import { Pill } from "./ui";

/** Where a cited payload path is shown in the app, so every claim can be checked in one click. */
/** Plain words for the data behind a sentence, for the link's accessible name. */
function citeLabel(path: string, wbr: Wbr): string {
  const risk = /^risks\[(\d+)\]/.exec(path);
  if (risk) return wbr.risks[Number(risk[1])]?.evidenceLabel ?? "risks";
  const seg = /^segments\[(\d+)\]/.exec(path);
  if (seg && path.includes(".pace")) return "pipeline created each week";
  if (seg) return `${wbr.segments[Number(seg[1])]?.segment ?? "segment"} open Q4 pipeline`;
  const names: [string, string][] = [["won", "closed won this quarter"], ["openPipeline", "open Q4 pipeline"], ["commit", "commit"], ["waterfall", "pipeline change this week"], ["slipped", "deals that slipped out of Q4"], ["coverage", "pipeline coverage"], ["gap", "pipeline coverage"]];
  return names.find(([k]) => path.startsWith(k))?.[1] ?? "forecast";
}

function citeHref(path: string, wbr: Wbr): string {
  const risk = /^risks\[(\d+)\]/.exec(path);
  if (risk) return wbr.risks[Number(risk[1])]?.evidenceHref ?? "/";
  const seg = /^segments\[(\d+)\]/.exec(path);
  if (seg && path.includes(".pace")) return "/pipeline#coverage";
  if (seg) {
    const s = wbr.segments[Number(seg[1])];
    return s ? dealsHref({ segment: s.segment, status: "open", type: "New Logo", quarter: "current", title: `${s.segment} open Q4 pipeline` }) : "/pipeline#coverage";
  }
  if (path.startsWith("won")) return dealsHref({ status: "won", type: "New Logo", quarter: "current", title: "Closed won this quarter" });
  if (path.startsWith("openPipeline")) return dealsHref({ status: "open", type: "New Logo", quarter: "current", title: "Open Q4 new-logo pipeline" });
  if (path.startsWith("commit")) return dealsHref({ forecast: "commit", type: "New Logo", quarter: "current", title: "Commit" });
  if (path.startsWith("waterfall")) return "/pipeline#waterfall";
  if (path.startsWith("slipped")) return dealsHref({ slipped: "1", type: "New Logo", title: "Slipped out of Q4 this week" });
  if (path.startsWith("backtest") || path.startsWith("forecast") || path.startsWith("stageForecast") || path.startsWith("quota") || path.startsWith("reach")) return "/pipeline#forecast";
  if (path.startsWith("coverage") || path.startsWith("gap")) return "/pipeline#coverage";
  return "/pipeline";
}

/** One line of the week's list, as sent with the summary. */
export interface SummaryAction { title: string; owner: string; due: string }

type Review = "accepted" | "rejected" | null;
const KEY = (asOf: string) => `wbr-narrative-review:${asOf}`;

/** AI summary card: governed inputs, citations, number check, human accept/reject (kept in this browser). */
export function Narrative({ wbr, fallback, actions }: { wbr: Wbr; fallback: NarrativeResult; actions: SummaryAction[] }) {
  const [result, setResult] = useState<NarrativeResult>(fallback);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<Review>(null);
  const [copied, setCopied] = useState(false);
  const [showInputs, setShowInputs] = useState(false);
  const check = checkNumbers(result.body, wbr);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY(wbr.asOf));
      if (saved) {
        const s = JSON.parse(saved) as { result: NarrativeResult; review: Review };
        // eslint-disable-next-line react-hooks/set-state-in-effect -- restore from browser storage after hydration
        setResult(s.result);
        setReview(s.review);
      }
    } catch {
      /* ignore bad storage */
    }
  }, [wbr.asOf]);

  const save = (r: NarrativeResult, rv: Review) => localStorage.setItem(KEY(wbr.asOf), JSON.stringify({ result: r, review: rv }));

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/narrative", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setResult(data.result);
      setCopied(false);
      setReview(null);
      save(data.result, null);
    } catch (e) {
      setError(`${e instanceof Error ? e.message : "Something went wrong."} Showing the ${result.source === "claude" ? "last saved" : "template"} summary instead.`);
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    const b = result.body;
    try {
      await navigator.clipboard.writeText([b.headline, `Decision needed: ${b.ask}`, ...b.bullets.map((x) => `- ${x.text}`), ...(actions.length ? ["This week:", ...actions.map((a) => `- ${a.title} (${a.owner}, ${a.due})`)] : [])].join("\n"));
      setCopied(true);
    } catch {
      setError("Could not copy; select the text instead.");
    }
  }

  function decide(rv: Review) {
    setReview(rv);
    save(result, rv);
  }

  return (
    <section aria-labelledby="ai-summary" className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ai-summary" className="text-base font-semibold">
          Summary for leadership
        </h2>
      </div>

      <p className="mt-3 text-sm font-medium">{result.body.headline}</p>
      <p className="mt-2 text-sm">
        <span className="font-medium">Decision needed: </span>
        {result.body.ask}
      </p>
      <ul className="mt-2 space-y-1.5">
        {result.body.bullets.map((b, k) => (
          <li key={k} className="text-sm">
            {b.text}{" "}
            {b.cites[0] && (
              <Link href={citeHref(b.cites[0], wbr)} className="hit text-xs text-link hover:underline" aria-label={`Source: ${citeLabel(b.cites[0], wbr)}`}>
                source
              </Link>
            )}
          </li>
        ))}
      </ul>
      {actions.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-medium">This week</h3>
          <ol className="mt-1 list-decimal space-y-1 pl-4 text-sm">
            {actions.map((a) => <li key={a.title}>{a.title} <span className="text-ink-2">({a.owner}, {a.due})</span></li>)}
          </ol>
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {check.ok ? (
          <Pill tone="good" sr="Checked">All {check.checks.length} figures match the data</Pill>
        ) : (
          <Pill tone="bad">
            Not in the data: {check.checks.filter((c) => !c.found).map((c) => c.token).join(", ")}
          </Pill>
        )}
        <span className="text-xs text-ink-2">{result.source === "claude" ? `Written by Claude (${result.model})` : "Written from a template, no AI"}</span>
        <button type="button" onClick={() => setShowInputs((s) => !s)} aria-expanded={showInputs} className="hit text-xs font-medium text-link hover:underline">
          {showInputs ? "Hide inputs" : "View inputs"}
        </button>
        {review && <Pill tone={review === "accepted" ? "good" : "neutral"}>{review === "accepted" ? "Approved by you" : "Rejected by you"}</Pill>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="rounded-md bg-[#191919] text-white inline-flex h-7 items-center max-sm:h-9 px-3 text-xs font-medium">
          <span aria-live="polite">{copied ? "Copied" : "Copy summary"}</span>
        </button>
        <button type="button" onClick={generate} disabled={loading} className="rounded-md border border-black/15 inline-flex h-7 items-center max-sm:h-9 px-3 text-xs font-medium disabled:opacity-50">
          {loading ? "Writing…" : result.source === "claude" ? "Regenerate with Claude" : "Write with Claude"}
        </button>
        <button type="button" onClick={() => decide("accepted")} className="rounded-md border border-black/15 inline-flex h-7 items-center max-sm:h-9 px-3 text-xs font-medium">
          Approve summary
        </button>
        <button type="button" onClick={() => decide("rejected")} className="rounded-md border border-black/15 inline-flex h-7 items-center max-sm:h-9 px-3 text-xs font-medium">
          Reject summary
        </button>
      </div>
      <p className="mt-2 text-xs text-ink-2">Approve or reject marks your review in this browser. Nothing is sent.</p>
      {error && (
        <p role="alert" className="mt-2 text-xs text-[#a32020]">
          {error}
        </p>
      )}
      {showInputs && (
        <div className="mt-3">
          <p className="text-xs text-ink-2">
            The numbers behind this summary, built on the server from the dataset. Write with Claude sends exactly these and nothing else. Every $, % and x figure in the summary is checked against it.
          </p>
          <pre className="mt-1 max-h-64 overflow-auto rounded bg-black/[.03] p-2 text-xs leading-snug">{JSON.stringify(wbr, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}
