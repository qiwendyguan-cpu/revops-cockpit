/**
 * ICP account scoring and book-of-business balance. Pure, so weights can be changed live in the browser.
 * The score mirrors the generator's fit formula (without its random noise) so every point is explainable.
 */
export type Seg = "SMB" | "MM" | "ENT";

export interface ScoredInput {
  accountId: string;
  accountName: string;
  segment: Seg;
  industry: string;
  employees: number;
  crm: string;
  recentFunding: boolean;
  recentLayoffs: boolean;
  ownerId: string | null;
  type: string;
  closedSqos: number;
  wonSqos: number;
  /** An open opportunity is being worked: moving the account mid-deal would break the relationship. */
  hasOpenOpp?: boolean;
}

export const INDUSTRY_PTS: Record<string, number> = {
  Fintech: 25, "E-commerce": 22, "B2B SaaS": 22, Healthtech: 15, Media: 12, Logistics: 10, Manufacturing: 6, Education: 4, Government: 0,
};
export const CRM_PTS: Record<string, number> = { Salesforce: 15, HubSpot: 15, Dynamics: 5, Attio: 0, Freshworks: 0, None: -5 };

export interface Weights {
  industry: number;
  crm: number;
  size: number;
  funding: number;
  layoffs: number;
}
export const DEFAULT_WEIGHTS: Weights = { industry: 1, crm: 1, size: 1, funding: 1, layoffs: 1 };

export interface ScoreBreakdown {
  base: number;
  industry: number;
  crm: number;
  size: number;
  funding: number;
  layoffs: number;
  total: number;
  tier: "A" | "B" | "C";
}

export function scoreAccount(a: ScoredInput, w: Weights): ScoreBreakdown {
  const sizePts = a.employees >= 100 && a.employees <= 5000 ? 15 : a.employees > 5000 ? 8 : 0;
  const parts = {
    base: 20,
    industry: (INDUSTRY_PTS[a.industry] ?? 0) * w.industry,
    crm: (CRM_PTS[a.crm] ?? 0) * w.crm,
    size: sizePts * w.size,
    funding: (a.recentFunding ? 10 : 0) * w.funding,
    layoffs: (a.recentLayoffs ? -15 : 0) * w.layoffs,
  };
  const total = Math.max(0, Math.min(100, Object.values(parts).reduce((x, y) => x + y, 0)));
  return { ...parts, total, tier: total >= 70 ? "A" : total >= 45 ? "B" : "C" };
}

export interface BookRow {
  ownerId: string;
  segment: Seg;
  accounts: number;
  points: number;
  avg: number;
  tiers: { A: number; B: number; C: number };
  deviation: number; // points vs segment mean
}

const cv = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
  return m ? sd / m : 0;
};

export function bookBalance(accts: ScoredInput[], w: Weights, aes: { repId: string; segment: Seg }[]) {
  const scored = accts.filter((a) => a.type === "Prospect" && a.ownerId).map((a) => ({ a, s: scoreAccount(a, w) }));
  const rows: BookRow[] = aes.map(({ repId, segment }) => {
    const mine = scored.filter(({ a }) => a.ownerId === repId);
    const points = mine.reduce((x, { s }) => x + s.total, 0);
    return {
      ownerId: repId,
      segment,
      accounts: mine.length,
      points,
      avg: mine.length ? points / mine.length : 0,
      tiers: {
        A: mine.filter(({ s }) => s.tier === "A").length,
        B: mine.filter(({ s }) => s.tier === "B").length,
        C: mine.filter(({ s }) => s.tier === "C").length,
      },
      deviation: 0,
    };
  });
  const bySeg = (["SMB", "MM", "ENT"] as Seg[]).map((segment) => {
    const rs = rows.filter((r) => r.segment === segment);
    const mean = rs.reduce((x, r) => x + r.points, 0) / Math.max(1, rs.length);
    rs.forEach((r) => (r.deviation = mean ? (r.points - mean) / mean : 0));
    return { segment, cv: cv(rs.map((r) => r.points)), mean };
  });
  return { rows, bySeg };
}

/** Greedy rebalance within each segment: move accounts from the richest book to the poorest until CV stops improving. */
export function suggestRebalance(accts: ScoredInput[], w: Weights, aes: { repId: string; segment: Seg }[], maxMoves = 8) {
  const moves: { accountId: string; accountName: string; points: number; from: string; to: string; segment: Seg }[] = [];
  const owner = new Map(accts.map((a) => [a.accountId, a.ownerId]));
  const pts = new Map(accts.map((a) => [a.accountId, scoreAccount(a, w).total]));
  const before = bookBalance(accts, w, aes).bySeg;
  for (const seg of ["SMB", "MM", "ENT"] as Seg[]) {
    const segAes = aes.filter((a) => a.segment === seg).map((a) => a.repId);
    const prospects = accts.filter((a) => a.type === "Prospect" && a.segment === seg);
    for (let k = 0; k < maxMoves; k++) {
      const totals = segAes.map((id) => ({ id, p: prospects.filter((a) => owner.get(a.accountId) === id).reduce((x, a) => x + pts.get(a.accountId)!, 0) }));
      totals.sort((a, b) => b.p - a.p);
      const rich = totals[0];
      const poor = totals[totals.length - 1];
      const ideal = (rich.p - poor.p) / 2;
      if (ideal < 20) break;
      const cand = prospects
        .filter((a) => owner.get(a.accountId) === rich.id && !a.hasOpenOpp)
        .sort((a, b) => Math.abs(pts.get(a.accountId)! - ideal) - Math.abs(pts.get(b.accountId)! - ideal))[0];
      if (!cand || pts.get(cand.accountId)! >= rich.p - poor.p) break;
      owner.set(cand.accountId, poor.id);
      moves.push({ accountId: cand.accountId, accountName: cand.accountName, points: pts.get(cand.accountId)!, from: rich.id, to: poor.id, segment: seg });
    }
  }
  const after = bookBalance(accts.map((a) => ({ ...a, ownerId: owner.get(a.accountId) ?? a.ownerId })), w, aes).bySeg;
  return { moves, before, after };
}

/** Win rate by tier from closed SQOs. Wins were simulated from a hidden fit signal (generate_data.py true_fit), not this score, so this is a real test of the weights. */
export function winRateByTier(accts: ScoredInput[], w: Weights) {
  return (["A", "B", "C"] as const).map((tier) => {
    const xs = accts.filter((a) => scoreAccount(a, w).tier === tier);
    const closed = xs.reduce((x, a) => x + a.closedSqos, 0);
    const won = xs.reduce((x, a) => x + a.wonSqos, 0);
    return { tier, accounts: xs.length, closed, won, winRate: closed ? won / closed : null };
  });
}
