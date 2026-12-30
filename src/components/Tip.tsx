"use client";
import { Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

const WIDTH = 288;
const MARGIN = 12;
/** Closes whichever tip is open, so two never overlap. */
let closeOther: (() => void) | null = null;

/**
 * Definition tooltip, shown on hover, focus or tap. It is fixed to the viewport because most tips sit in
 * table headers, whose scroll wrapper would clip an absolutely positioned one.
 */
export function Tip({ label, title, body, source }: { label: string; title?: string; body: string; source?: string }) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number } | null>(null);

  const openedAt = useRef(0);
  const show = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const close = () => setPos(null);
    if (pos === null) {
      closeOther?.();
      openedAt.current = performance.now();
    }
    closeOther = close;
    const width = Math.min(WIDTH, window.innerWidth - 2 * MARGIN);
    const left = Math.max(MARGIN, Math.min(r.left, window.innerWidth - width - MARGIN));
    // Open upward when the lower part of the screen has no room.
    setPos(window.innerHeight - r.bottom < 180 ? { left, bottom: window.innerHeight - r.top, width } : { left, top: r.bottom, width });
  };

  const open = pos !== null;
  useEffect(() => {
    if (!open) return;
    const hide = () => setPos(null);
    // Tabbing to a tip off screen scrolls the page to it: follow the button instead of closing.
    const onScroll = () => {
      const r = btn.current?.getBoundingClientRect();
      if (r && performance.now() - openedAt.current < 250) setPos((p) => p && { ...p, top: r.bottom, bottom: undefined });
      else hide();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span className="inline-flex align-middle" onMouseEnter={show} onMouseLeave={() => setPos(null)}>
      <button
        ref={btn}
        type="button"
        aria-label={`Definition: ${label}`}
        aria-describedby={pos ? id : undefined}
        onFocus={show}
        onBlur={() => setPos(null)}
        onClick={show}
        className="group -my-1 inline-flex h-6 w-6 items-center justify-center rounded-full"
      >
        <Info aria-hidden size={14} strokeWidth={1.75} className="text-[#8a909b] group-hover:text-ink group-focus-visible:text-ink" />
      </button>
      {pos && (
        <span
          id={id}
          role="tooltip"
          style={pos}
          className="fixed z-50 whitespace-normal rounded-md border border-black/10 bg-white p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-ink shadow-lg"
        >
          {title && <span className="mb-1 block font-semibold">{title}</span>}
          {body}
          {source && <span className="mt-1 block text-ink-2">Source: {source}</span>}
        </span>
      )}
    </span>
  );
}
