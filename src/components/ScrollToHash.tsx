"use client";
import { useEffect } from "react";

/**
 * The page streams in, so the browser looks for #section before it exists. Look again once it has settled:
 * scrolling during the stream leaves the page blank. Does nothing if the reader has already scrolled.
 */
export function ScrollToHash() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    let frame = 0;
    const go = () => {
      // Wait for a drawn frame, so there is a laid-out page to scroll.
      frame = window.requestAnimationFrame(() => {
        if (window.scrollY === 0) document.getElementById(id)?.scrollIntoView();
      });
    };
    const t = window.setTimeout(go, 300);
    return () => {
      window.clearTimeout(t);
      window.cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
