/** Builds links into the deal list. Filters live in the URL so every drill is shareable. */
export interface DealFilters {
  segment?: string;
  owner?: string;
  source?: string;
  stage?: string;
  type?: "New Logo" | "Expansion";
  status?: "open" | "won" | "lost" | "closed";
  quarter?: "current";
  slipped?: "1";
  flag?: string;
  dq?: "issues";
  ids?: string[];
  title?: string;
}

export function dealsHref(f: DealFilters): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === "") continue;
    p.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const q = p.toString();
  return q ? `/deals?${q}` : "/deals";
}
