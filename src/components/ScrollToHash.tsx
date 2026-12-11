"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/**
 * Streamed sections can arrive after the browser's own hash jump, so a link like /pipeline?step=Lost#waterfall
 * landed mid-page. Re-scroll once the target exists.
 */
export function ScrollToHash() {
  const path = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    let tries = 0;
    const t = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 20) {
        window.clearInterval(t);
        let d = el?.closest("details");
        while (d) {
          d.open = true;
          d = d.parentElement?.closest("details") ?? null;
        }
        if (el instanceof HTMLDetailsElement) el.open = true;
        el?.scrollIntoView({ block: "start" });
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [path, params]);
  return null;
}
