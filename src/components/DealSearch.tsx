"use client";
import { useEffect, useRef } from "react";

/** The Deals search field. It follows the address on Back and Clear, and keeps focus after a search. */
export function DealSearch({ q }: { q?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current && document.activeElement !== ref.current) ref.current.value = q ?? "";
  }, [q]);
  return (
    <>
      <label htmlFor="deal-search" className="sr-only">Search these deals by account, owner, manager or deal ID</label>
      <input ref={ref} id="deal-search" name="q" type="search" onInput={(e) => { if (q && !e.currentTarget.value) e.currentTarget.form?.requestSubmit(); }} defaultValue={q} placeholder="Account, person or ID" className="h-9 min-w-0 flex-1 rounded-md border border-black/15 bg-white px-3 text-sm placeholder:text-ink-2 max-sm:h-11 max-sm:text-base" />
    </>
  );
}
