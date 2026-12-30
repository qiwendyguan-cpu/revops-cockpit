/** Number and date formatting used everywhere, so a value reads the same on every page. */

export function usd(n: number | null | undefined, opts: { exact?: boolean } = {}): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  if (opts.exact) return `$${Math.round(n).toLocaleString("en-US")}`;
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  // $999,600 rounds to $1.00M, not $1000K.
  if (abs >= 999_500) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}K`;
  return `${sign}$${Math.round(abs)}`;
}

export function pct(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return `${(n * 100).toFixed(digits)}%`;
}

export function ratioX(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return `${n.toFixed(digits)}x`;
}

/** Signed change with an arrow, e.g. "▲ $120K" / "▼ 0.3x". */
export function delta(n: number | null | undefined, kind: "usd" | "pct" | "x" | "num" = "usd"): string {
  if (n === null || n === undefined || !Number.isFinite(n) || Math.abs(n) < 1e-9) return "No change";
  const arrow = n > 0 ? "▲" : "▼";
  const abs = Math.abs(n);
  const body =
    kind === "usd" ? usd(abs) : kind === "pct" ? `${(abs * 100).toFixed(1)} pts` : kind === "x" ? `${abs.toFixed(2)}x` : String(Math.round(abs));
  return `${arrow} ${body}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDate(d: string | null | undefined): string {
  if (!d) return "–";
  return `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
}
export function monthLabel(ym: string): string {
  return `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
}
