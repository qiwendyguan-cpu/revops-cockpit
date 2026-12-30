/** Builds links into the deal list. Filters live in the URL so every drill is shareable. */
export interface DealFilters {
  /** One segment or several, comma-separated: a deal in any of them matches. */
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
  /** One flag or several, comma-separated: a deal with any of them matches. "weak" = weakly qualified. */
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
  /** Text in the account, the owner, their manager or the deal ID. */
  q?: string;
  /** Table order; the default puts flagged or largest deals first. */
  sort?: "amount" | "close" | "stage";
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

/** An AE's name opens the same page everywhere: this quarter's new-logo deals with their 1:1 card. */
export const oneOnOne = (repId: string, repName: string) => dealsHref({ owner: repId, type: "New Logo", quarter: "current", title: `${repName}: 1:1 view` });
