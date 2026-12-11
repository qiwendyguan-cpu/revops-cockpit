"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type Item = { id: string; label: string };

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/** Sticky right-hand rail listing the page's sections, built from the section headings once the page renders. */
export function OnThisPage() {
  const path = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const collect = () => {
      const heads = [...document.querySelectorAll<HTMLElement>("main section > div h2, main section > h2")];
      const found: Item[] = [];
      for (const h of heads) {
        const section = h.closest("section");
        if (!section || section.closest("details:not([open])")) continue;
        if (!section.id) section.id = slug(h.innerText) || `section-${found.length + 1}`;
        found.push({ id: section.id, label: h.innerText.trim() });
      }
      setItems(found);
      return found;
    };
    // Some pages stream their content in after the first paint; collect again once it settles.
    const found = collect();
    const t = window.setTimeout(collect, 800);
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setCurrent(vis[0].target.id);
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    found.forEach((f) => {
      const el = document.getElementById(f.id);
      if (el) io.observe(el);
    });
    return () => {
      window.clearTimeout(t);
      io.disconnect();
    };
  }, [path]);

  if (items.length < 2) return null;
  return (
    <nav aria-label="On this page" className="sticky top-28">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink">On this page</p>
      <ul className="mt-3 space-y-1 border-l border-black/10">
        {items.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`}
              className={`-ml-px block border-l-2 py-1 pl-3 text-[13px] leading-snug ${
                current === it.id ? "border-ink font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"
              }`}
            >
              {it.label.length > 70 ? `${it.label.slice(0, 68)}…` : it.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
