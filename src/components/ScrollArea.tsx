"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A box that scrolls sideways when its table is too wide. Only then does it take keyboard focus and
 * show the soft edge that says "more this way", so tables that fit stay plain.
 */
export function ScrollArea({ label = "Table", className = "", children }: { label?: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const wide = el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible";
      el.toggleAttribute("data-scrolls", wide);
      el.toggleAttribute("data-end", el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
      if (wide) {
        el.tabIndex = 0;
        el.setAttribute("role", "region");
        el.setAttribute("aria-label", `${label}, scrolls sideways`);
      } else {
        for (const a of ["tabindex", "role", "aria-label"]) el.removeAttribute(a);
      }
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const watch = new ResizeObserver(update);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [label]);
  return <div ref={ref} className={`bleed overflow-x-auto ${className}`}>{children}</div>;
}
