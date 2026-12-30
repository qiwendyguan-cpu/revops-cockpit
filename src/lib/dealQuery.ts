/** Applies URL deal filters. The drill page and every link that points at it share this, so totals match. */
import type { Dataset, Opportunity } from "./dataset";
import { dealQuality, isJunkAmount, isPastDue } from "./dataQuality";
import type { DealFilters } from "./links";
import { CURRENT_QUARTER, quarterOf, viewPrev } from "./metrics";
import { dealFlags, stageAgeP75 } from "./risks";
import { MANAGERS } from "./team";

/** The values of a filter that can hold several. */
export const many = (v?: string): string[] => v?.split(",").filter(Boolean) ?? [];

/** Half or fewer of the MEDDPICC fields required by its stage are usable: as serious as a stale deal. */
export function weaklyQualified(o: Opportunity): boolean {
  const q = dealQuality(o);
  return !o.isClosed && q.required.length > 0 && q.ok / q.required.length <= 0.5;
}

export function parseDealFilters(sp: Record<string, string | string[] | undefined>): DealFilters {
  const one = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v || undefined;
  };
  return {
    segment: one("segment"),
    owner: one("owner"),
    source: one("source"),
    stage: one("stage"),
    type: one("type") as DealFilters["type"],
    status: one("status") as DealFilters["status"],
    quarter: one("quarter") === "current" ? "current" : undefined,
    forecast: one("forecast") === "commit" ? "commit" : one("forecast") === "bestcase" ? "bestcase" : undefined,
    slipped: one("slipped") === "1" ? "1" : undefined,
    flag: one("flag"),
    dq: one("dq") === "issues" ? "issues" : undefined,
    lostAt: one("lostAt"),
    sqo: one("sqo") === "1" ? "1" : undefined,
    sqoMonth: /^\d{4}-\d{2}$/.test(one("sqoMonth") ?? "") ? one("sqoMonth") : undefined,
    created: /^\d{4}-\d{2}$/.test(one("created") ?? "") ? one("created") : undefined,
    hygiene: one("hygiene") === "pastdue" ? "pastdue" : one("hygiene") === "amount" ? "amount" : undefined,
    ids: one("ids")?.split(",").filter(Boolean),
    sort: (["amount", "close", "stage"] as const).find((s) => s === one("sort")),
    q: one("q")?.trim() || undefined,
    title: one("title"),
  };
}

export function applyDealFilters(ds: Dataset, f: DealFilters): Opportunity[] {
  const p75 = stageAgeP75(ds);
  const ids = f.ids ? new Set(f.ids) : null;
  const segments = many(f.segment);
  const flags = many(f.flag);
  const q = f.q?.toLowerCase();
  return ds.opportunities.filter((o) => {
    if (ids && !ids.has(o.oppId)) return false;
    if (q && ![o.accountName, o.ownerName, MANAGERS[o.segment], o.oppId].some((x) => x.toLowerCase().includes(q))) return false;
    if (segments.length && !segments.includes(o.segment)) return false;
    if (f.owner && o.ownerId !== f.owner) return false;
    if (f.source && o.source !== f.source) return false;
    if (f.stage && o.stage !== f.stage) return false;
    if (f.type && o.type !== f.type) return false;
    if (f.status === "open" && !(o.isSqo && !o.isClosed)) return false;
    if (f.status === "won" && !o.isWon) return false;
    if (f.status === "lost" && !(o.isClosed && !o.isWon)) return false;
    if (f.status === "closed" && !o.isClosed) return false;
    if (f.quarter === "current" && quarterOf(o.closeDate) !== CURRENT_QUARTER) return false;
    if (f.forecast) {
      const open = o.isSqo && !o.isClosed;
      const inCommit = o.isWon || (open && o.forecastCategory === "Commit");
      const ok = f.forecast === "commit" ? inCommit : inCommit || (open && o.forecastCategory === "Best Case");
      if (!ok) return false;
    }
    if (f.slipped === "1" && !(o.prev && !o.isClosed && o.isSqo && viewPrev(o)?.isOpenSqo && quarterOf(o.prev.closeDate) === CURRENT_QUARTER && quarterOf(o.closeDate) !== CURRENT_QUARTER)) return false;
    if (flags.length && !dealFlags(o, p75).some((x) => flags.includes(x.code)) && !(flags.includes("weak") && weaklyQualified(o))) return false;
    if (f.created && !o.createdDate.startsWith(f.created)) return false;
    if (f.sqoMonth && !(o.sqoDate ?? "").startsWith(f.sqoMonth)) return false;
    if (f.lostAt && o.lostAtStage !== f.lostAt) return false;
    if (f.sqo === "1" && !o.isSqo) return false;
    if (f.hygiene === "pastdue" && !isPastDue(o)) return false;
    if (f.hygiene === "amount" && !isJunkAmount(o)) return false;
    if (f.dq === "issues") {
      const q = dealQuality(o);
      if (q.junk + q.missing === 0) return false;
    }
    return true;
  });
}
