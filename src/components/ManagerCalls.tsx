"use client";
import { useEffect, useState } from "react";
import { usd } from "@/lib/format";
import { InfoTip } from "./ui";

const KEY = "manager-calls:Q4 FY2026";

/** Managers enter their call per segment; the table shows how far it sits from the model and from the rep roll-up. */
export function ManagerCalls({ rows }: { rows: { segment: string; quota: number; model: number; commit: number }[] }) {
  const [calls, setCalls] = useState<Record<string, number>>(() => Object.fromEntries(rows.map((r) => [r.segment, Math.round(r.commit / 1000) * 1000])));
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    try {
      const s = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore saved calls after hydration
      if (s) setCalls(JSON.parse(s));
    } catch {
      /* ignore */
    }
  }, []);
  const update = (seg: string, v: number) => {
    const next = { ...calls, [seg]: v };
    setCalls(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    setSaved(true);
  };
  const total = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-max text-sm">
        <thead className="border-b border-black/10">
          <tr>
            <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-ink-2">Segment</th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">
              Model (win rate) <InfoTip metric="repForecast" />
            </th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">
              Manager call <InfoTip metric="managerCall" />
            </th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">
              Call − model <InfoTip metric="callMinusModel" />
            </th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">Call vs quota</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const call = calls[r.segment] ?? 0;
            const diff = call - r.model;
            const big = Math.abs(diff) > 0.1 * r.model;
            return (
              <tr key={r.segment} className="border-b border-black/5">
                <td className="px-3 py-1.5 font-medium">{r.segment}</td>
                <td className="px-3 py-1.5 text-right">{usd(r.model)}</td>
                <td className="px-3 py-1.5 text-right">
                  <label className="sr-only" htmlFor={`call-${r.segment}`}>{r.segment} manager call</label>
                  <input id={`call-${r.segment}`} type="number" step={10000} min={0} value={call} onChange={(e) => update(r.segment, Number(e.target.value))} className="w-28 rounded border border-black/15 px-2 py-0.5 text-right" />
                </td>
                <td className={`px-3 py-1.5 text-right ${big ? "font-semibold text-[#a32020]" : ""}`}>
                  {diff >= 0 ? "+" : "−"}
                  {usd(Math.abs(diff))}
                  {big && <span className="ml-1 text-[11px] font-normal">(&gt;10% apart: discuss)</span>}
                </td>
                <td className="px-3 py-1.5 text-right">{Math.round((call / r.quota) * 100)}%</td>
              </tr>
            );
          })}
          <tr className="border-t border-black/20 font-semibold">
            <td className="px-3 py-1.5">Total</td>
            <td className="px-3 py-1.5 text-right">{usd(total((r) => r.model))}</td>
            <td className="px-3 py-1.5 text-right">{usd(total((r) => calls[r.segment] ?? 0))}</td>
            <td className="px-3 py-1.5 text-right">{usd(total((r) => (calls[r.segment] ?? 0) - r.model))}</td>
            <td className="px-3 py-1.5 text-right">{Math.round((total((r) => calls[r.segment] ?? 0) / total((r) => r.quota)) * 100)}%</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-ink-2">
        Calls start at each segment&apos;s Commit roll-up; managers overwrite them before the Monday forecast call. {saved ? "Saved in this browser." : ""}
      </p>
    </div>
  );
}
