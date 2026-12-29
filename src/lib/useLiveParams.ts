"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { startTransition, useCallback, useEffect, useMemo, useState } from "react";

/**
 * URL parameters that feel instant. A slider can fire faster than the router updates, so edits are kept
 * here first and written to the URL once they pause; the page stays shareable and no key press is lost.
 */
export function useLiveParams() {
  const url = useSearchParams().toString();
  const path = usePathname();
  const [draft, setDraft] = useState<string | null>(null);
  const live = draft ?? url;

  useEffect(() => {
    if (draft === null) return;
    const t = window.setTimeout(() => {
      window.history.replaceState(null, "", draft ? `${path}?${draft}` : path);
      // Same transition as the router's own update, so the values never flash back.
      startTransition(() => setDraft(null));
    }, 250);
    return () => window.clearTimeout(t);
  }, [draft, path]);

  const sp = useMemo(() => new URLSearchParams(live), [live]);
  const edit = useCallback((patch: Record<string, string | null>) => {
    setDraft((prev) => {
      const next = new URLSearchParams(prev ?? url);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      return next.toString();
    });
  }, [url]);
  return { sp, edit };
}
