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
    let tries = 0;
    const t = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 20) {
        window.clearInterval(t);
        el?.scrollIntoView({ block: "start" });
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [path, params]);
  return null;
}
