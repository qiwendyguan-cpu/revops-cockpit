"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Two scroll fixes for streamed pages:
 * - moving to another page starts at its top, except on Back/Forward, where the browser restores the position;
 * - a link with a #hash scrolls once its target has streamed in.
 * Changing only the query string (a slider, a filter) never moves the page.
 */
export function ScrollToHash() {
  const path = usePathname();
  const params = useSearchParams();
  const lastPath = useRef(path);
  const viaHistory = useRef(false);

  useEffect(() => {
    const onPop = () => {
      viaHistory.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const changedPage = lastPath.current !== path;
    lastPath.current = path;
    const back = viaHistory.current;
    viaHistory.current = false;
    if (changedPage && !back && !window.location.hash) window.scrollTo(0, 0);
  }, [path, params]);

  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    // Content above the target streams in after it, so keep correcting for four seconds or until the reader scrolls.
    let tries = 0;
    let t = 0;
    const stop = () => window.clearInterval(t);
    t = window.setInterval(() => {
      // Next keeps the previous page mounted but hidden, so the same id can appear twice: take the visible one.
      const el = [...document.querySelectorAll(`[id="${CSS.escape(id)}"]`)].find((e) => e.getClientRects().length > 0);
      const margin = el ? parseFloat(getComputedStyle(el).scrollMarginTop) || 0 : 0;
      if (el && Math.abs(el.getBoundingClientRect().top - margin) > 4) el.scrollIntoView({ block: "start" });
      if (++tries > 40) stop();
    }, 100);
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    return () => {
      stop();
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [path, params]);
  return null;
}
