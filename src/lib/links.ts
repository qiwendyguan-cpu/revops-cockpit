/** Builds links into the deal list. Filters live in the URL so every drill is shareable. */
export interface DealFilters {
  segment?: string;
  owner?: string;
  source?: string;
  stage?: string;
  type?: "New Logo" | "Expansion";
  status?: "open" | "won" | "lost" | "closed";
  quarter?: "current";
  /** commit = closed won + open Commit; bestcase = commit + open Best Case (matches the forecast roll-up). */
  forecast?: "commit" | "bestcase";
  slipped?: "1";
  flag?: string;
  dq?: "issues";
  hygiene?: "pastdue" | "amount";
  /** Only opportunities that reached SQO. */
  sqo?: "1";
  /** Lost SQOs that died at this stage. */
  lostAt?: string;
  /** Became an SQO in this month, YYYY-MM. */
  sqoMonth?: string;
  /** Created in this month, YYYY-MM. */
  created?: string;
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
  // A bare /deals opens on open Q4 new-logo deals; "all" asks for every deal.
  return q ? `/deals?${q}` : "/deals?all=1";
}
