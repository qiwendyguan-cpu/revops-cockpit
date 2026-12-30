"use client";
import { Fragment, type ReactNode } from "react";
import { segment } from "@/lib/controls";
import { useLiveParams } from "@/lib/useLiveParams";

/** A what-if belongs to the group it was set on. */
const CLEAR = { u_sql: null, u_sqo: null, u_win: null, u_pipe: null, fix: null };

/** One filter for the whole page: every card below belongs to the group picked here. */
export function FunnelViews({ views }: { views: { key: string; kind?: string; node: ReactNode }[] }) {
  // In the URL, so a reload or a shared link keeps the choice.
  const { sp, edit } = useLiveParams();
  const on = views.find((v) => v.key === sp.get("show")) ?? views[0];
  return (
    <>
      <div role="group" aria-label="Show the funnel for" className="mb-3 flex flex-wrap gap-1.5 text-xs">
        {views.map((v, k) => (
          <Fragment key={v.key}>
          {v.kind && v.kind !== views[k - 1]?.kind && <span className="ml-2 self-center text-ink-2">{v.kind}</span>}
          <button type="button" aria-pressed={v === on} onClick={() => edit({ show: k === 0 ? null : v.key, ...CLEAR })} className={segment(v === on)}>{v.key}</button>
          </Fragment>
        ))}
      </div>
      {/* Not keyed: picking a cell swaps the group in place, and keeps the keyboard focus on it */}
      <div className="space-y-4">{on.node}</div>
    </>
  );
}
