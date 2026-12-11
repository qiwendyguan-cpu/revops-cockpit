"use client";
import { useEffect, useState } from "react";
import { usd } from "@/lib/format";
import { InfoTip } from "./ui";

const KEY = "manager-calls:Q4 FY2026";

/** Managers enter their call per segment; the table shows how far it sits from the model and from the rep roll-up. */
export function ManagerCalls({ rows }: { rows: { segment: string; quota: number; model: number; commit: number }[] }) {
  const [calls, setCalls] = useState<Record<string, number | undefined>>({});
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
  const update = (seg: string, v: number | undefined) => {
    const next = { ...calls, [seg]: v };
    setCalls(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    setSaved(true);
  };
  const entered = rows.filter((r) => calls[r.segment] !== undefined).length;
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
            <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">Commit (incl. won)</th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">
              Manager call <InfoTip metric="managerCall" />
            </th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-ink-2">
              Call − model <InfoTip metric="callMinusModel" />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const call = calls[r.segment];
            const diff = call === undefined ? undefined : call - r.model;
            const big = diff !== undefined && Math.abs(diff) > 0.1 * r.model;
            return (
              <tr key={r.segment} className="border-b border-black/5">
                <td className="px-3 py-1.5 font-medium">{r.segment}</td>
                <td className="px-3 py-1.5 text-right">{usd(r.model)}</td>
                <td className="px-3 py-1.5 text-right text-ink-2">{usd(r.commit)}</td>
                <td className="px-3 py-1.5 text-right">
                  <label className="sr-only" htmlFor={`call-${r.segment}`}>{r.segment} manager call</label>
                  <input id={`call-${r.segment}`} type="number" step={10000} min={0} value={call ?? ""} placeholder="not entered" onChange={(e) => update(r.segment, e.target.value === "" ? undefined : Number(e.target.value))} className="w-28 rounded border border-black/15 px-2 py-0.5 text-right" />
                </td>
                <td className={`px-3 py-1.5 text-right ${big ? "font-semibold text-[#a32020]" : ""}`}>
                  {diff === undefined ? <span className="text-ink-2">—</span> : <>
                    {diff >= 0 ? "+" : "−"}
                    {usd(Math.abs(diff))}
                    {big && <span className="ml-1 text-[11px] font-normal">(&gt;10% apart: discuss)</span>}
                  </>}
                </td>
              </tr>
            );
          })}
          <tr className="border-t border-black/20 font-semibold">
            <td className="px-3 py-1.5">Total</td>
            <td className="px-3 py-1.5 text-right">{usd(total((r) => r.model))}</td>
            <td className="px-3 py-1.5 text-right text-ink-2">{usd(total((r) => r.commit))}</td>
            <td className="px-3 py-1.5 text-right">{entered ? usd(total((r) => calls[r.segment] ?? 0)) : "—"}</td>
            <td className="px-3 py-1.5 text-right">{entered === rows.length ? usd(total((r) => (calls[r.segment] ?? 0) - r.model)) : "—"}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-ink-2">
        Each segment manager enters a call before the Monday forecast call; a call more than 10% from the model gets discussed. {saved ? "Saved in this browser." : ""}
      </p>
    </div>
  );
}
