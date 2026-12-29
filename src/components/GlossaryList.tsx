"use client";
import { Search, X } from "lucide-react";
import { useState } from "react";

type Term = { term: string; definition: string; source?: string };

function Row({ t }: { t: Term }) {
  return (
              <div className="grid gap-1 py-2.5 sm:grid-cols-[220px_1fr]">
                <dt className="text-sm font-medium">{t.term}</dt>
                <dd className="max-w-[760px] text-sm">{t.definition}{t.source && <span className="mt-0.5 block text-xs text-ink-2">Source: {t.source}</span>}</dd>
              </div>
  );
}

/** One A–Z list with a filter box. */
export function GlossaryList({ terms }: { terms: Term[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = terms.filter((t) => !needle || t.term.toLowerCase().includes(needle) || t.definition.toLowerCase().includes(needle));
  // A search lists the terms named by it first, then the ones that only mention it.
  const score = (t: { term: string }) => { const n = t.term.toLowerCase(); return n === needle ? 0 : n.startsWith(needle) ? 1 : n.includes(needle) ? 2 : 3; };
  const ranked = needle ? [...shown].sort((a, b) => score(a) - score(b) || a.term.localeCompare(b.term)) : [];
  const letters = [...new Set(shown.map((t) => t.term[0].toUpperCase()))];
  return (
    <>
      <label htmlFor="glossary-filter" className="text-xs font-medium">Find a term</label>
      <div className="relative mt-1 max-w-sm">
      <Search aria-hidden size={16} className="pointer-events-none absolute left-3 top-3 text-ink-2" />
      <input
        id="glossary-filter"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={`Search ${terms.length} terms`}
        className="block h-10 w-full rounded-lg border border-black/15 pl-9 pr-10 text-base sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      {q && <button type="button" aria-label="Clear the search" onClick={() => setQ("")} className="absolute right-1 top-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-2 hover:bg-black/5"><X aria-hidden size={16} /></button>}
      </div>
      {!needle && <nav aria-label="Jump to a letter" className="mt-3 flex flex-wrap gap-1 border-b border-black/[.08] bg-white py-2 text-sm lg:sticky lg:top-14 lg:z-10">
        {letters.map((l) => (
          <a key={l} href={`#letter-${l}`} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-link hover:bg-black/5">{l}</a>
        ))}
      </nav>}
      <p role="status" className="mt-2 text-xs text-ink-2">{needle ? `${shown.length} of ${terms.length} terms` : ""}</p>
      {needle && <dl className="divide-y divide-black/5">{ranked.map((t) => <Row key={t.term} t={t} />)}</dl>}
      {!needle && letters.map((l) => (
        <div key={l}>
          <h3 id={`letter-${l}`} className="mt-5 scroll-mt-28 text-[16px] font-semibold text-ink">{l}</h3>
          <dl className="divide-y divide-black/5">
            {shown.filter((t) => t.term[0].toUpperCase() === l).map((t) => (
              <Row key={t.term} t={t} />
            ))}
          </dl>
        </div>
      ))}
      {shown.length === 0 && <p className="mt-4 text-sm text-ink-2">No term matches &quot;{q}&quot;.</p>}
    </>
  );
}
