"use client";
import { X } from "lucide-react";
import { useRef } from "react";
import { segment } from "@/lib/controls";
import type { NarrativeResult } from "@/lib/narrative";
import type { Wbr } from "@/lib/wbr";
import { Narrative, type SummaryAction } from "./Narrative";

/** The leadership summary is something to send, not to read on the page, so it opens from a button. */
export function ShareSummary({ wbr, fallback, actions }: { wbr: Wbr; fallback: NarrativeResult; actions: SummaryAction[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()} className={segment(false)}>
        Share summary
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="ai-summary"
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-auto max-h-[85vh] w-[min(640px,calc(100vw-2rem))] overflow-y-auto rounded-xl bg-white text-ink shadow-xl backdrop:bg-black/30"
      >
        <div className="relative">
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close summary" className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-2 hover:bg-black/5">
            <X className="h-5 w-5" />
          </button>
          <Narrative wbr={wbr} fallback={fallback} actions={actions} />
        </div>
      </dialog>
    </>
  );
}
