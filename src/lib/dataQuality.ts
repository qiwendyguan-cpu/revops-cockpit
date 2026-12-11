/** Rule-based CRM data-quality checks on MEDDPICC fields. Deterministic, so every flag can be traced. */
import { MEDDPICC_FIELDS, type Dataset, type MeddpiccField, type Opportunity } from "./dataset";

export const REQUIRED_BY_STAGE: Record<string, MeddpiccField[]> = {
  "0 - SQL": [],
  "1 - Qualified": ["Metrics", "Identify Pain"],
  "2 - Demo": ["Metrics", "Identify Pain", "Champion", "Economic Buyer"],
  "3 - Validation/POC": ["Metrics", "Identify Pain", "Champion", "Economic Buyer", "Decision Criteria", "Decision Process"],
  "4 - Proposal/Negotiation": [...MEDDPICC_FIELDS],
};
export const DQ_STAGES = ["1 - Qualified", "2 - Demo", "3 - Validation/POC", "4 - Proposal/Negotiation", "Closed"] as const;

const JUNK_RE = /^(n\/?a|tbd|tba|none|null|test|asdf|qwerty|-+|\.+|\?+|x+|z+)$/i;
/** Junk = filled only to pass validation. Rule: a placeholder word, punctuation, or ≤ 2 characters. */
export function isJunk(v: string): boolean {
  const t = v.trim();
  return t.length <= 2 || JUNK_RE.test(t);
}

export type FieldStatus = "ok" | "junk" | "missing";
export interface DealQuality {
  required: MeddpiccField[];
  fields: { field: MeddpiccField; status: FieldStatus; value: string | null }[];
  ok: number;
  junk: number;
  missing: number;
  completeness: number | null;
}

export function requiredFor(o: Opportunity): MeddpiccField[] {
  if (o.isClosed) return o.sqoDate ? [...MEDDPICC_FIELDS] : [];
  return REQUIRED_BY_STAGE[o.stage] ?? [];
}

export function dealQuality(o: Opportunity): DealQuality {
  const required = requiredFor(o);
  const fields = required.map((field) => {
    const value = o.meddpicc[field];
    const status: FieldStatus = value === null ? "missing" : isJunk(value) ? "junk" : "ok";
    return { field, status, value };
  });
  const ok = fields.filter((f) => f.status === "ok").length;
  const junk = fields.filter((f) => f.status === "junk").length;
  return {
    required,
    fields,
    ok,
    junk,
    missing: fields.length - ok - junk,
    completeness: required.length ? ok / required.length : null,
  };
}

export interface RepQuality {
  ownerId: string;
  ownerName: string;
  deals: number;
  required: number;
  ok: number;
  junk: number;
  missing: number;
  junkShare: number; // junk ÷ fields entered (ok + junk)
  completeness: number;
  openAtRisk: number; // $ of open stage-3+ pipeline with any junk or missing field
}

export function dataQualitySummary(ds: Dataset) {
  const scored = ds.opportunities.map((o) => ({ o, q: dealQuality(o) })).filter(({ q }) => q.required.length > 0);
  const tot = (xs: { q: DealQuality }[]) => {
    const required = xs.reduce((a, { q }) => a + q.required.length, 0);
    const ok = xs.reduce((a, { q }) => a + q.ok, 0);
    const junk = xs.reduce((a, { q }) => a + q.junk, 0);
    return { required, ok, junk, missing: required - ok - junk };
  };
  const all = tot(scored);

  const owners = [...new Set(scored.map(({ o }) => o.ownerId))].sort();
  const byRep: RepQuality[] = owners.map((id) => {
    const mine = scored.filter(({ o }) => o.ownerId === id);
    const t = tot(mine);
    return {
      ownerId: id,
      ownerName: mine[0].o.ownerName,
      deals: mine.length,
      ...t,
      junkShare: t.ok + t.junk ? t.junk / (t.ok + t.junk) : 0,
      completeness: t.required ? t.ok / t.required : 1,
      openAtRisk: mine
        .filter(({ o, q }) => !o.isClosed && (o.stage.startsWith("3") || o.stage.startsWith("4")) && q.ok < q.required.length)
        .reduce((a, { o }) => a + o.amount, 0),
    };
  });

  const byStage = DQ_STAGES.map((stage) => {
    const xs = scored.filter(({ o }) => (stage === "Closed" ? o.isClosed : !o.isClosed && o.stage === stage));
    const t = tot(xs);
    return { stage, deals: xs.length, ...t, completeness: t.required ? t.ok / t.required : null };
  });

  const byField = MEDDPICC_FIELDS.map((field) => {
    let req = 0;
    let ok = 0;
    let junk = 0;
    for (const { q } of scored) {
      const f = q.fields.find((x) => x.field === field);
      if (!f) continue;
      req++;
      if (f.status === "ok") ok++;
      if (f.status === "junk") junk++;
    }
    return { field, required: req, ok, junk, missing: req - ok - junk };
  });

  const enteredTotal = all.ok + all.junk;
  return {
    ...all,
    dqScore: all.required ? all.ok / all.required : 1,
    junkShare: enteredTotal ? all.junk / enteredTotal : 0,
    byRep,
    byStage,
    byField,
    dealsWithIssues: scored.filter(({ q }) => q.ok < q.required.length).map(({ o }) => o.oppId),
  };
}

// ---------- deal hygiene (non-MEDDPICC) ----------
const SNAPSHOT_DATE = "2026-11-13";
export const isPastDue = (o: Opportunity) => !o.isClosed && o.closeDate < SNAPSHOT_DATE;
export const isJunkAmount = (o: Opportunity) =>
  o.isSqo && !o.isClosed && !o.stage.startsWith("1") && (o.amountSource.startsWith("Default") || o.amount < 1000);

/** Past-due close dates and junk amounts on open deals, by owner. */
export function hygiene(ds: Dataset) {
  const open = ds.opportunities.filter((o) => !o.isClosed);
  const owners = [...new Set(open.map((o) => o.ownerId))].sort();
  const byRep = owners.map((id) => {
    const mine = open.filter((o) => o.ownerId === id);
    const pd = mine.filter(isPastDue);
    const ja = mine.filter(isJunkAmount);
    return { ownerId: id, ownerName: mine[0].ownerName, open: mine.length, pastDue: pd.length, pastDueAmount: pd.reduce((a, o) => a + o.amount, 0), junkAmount: ja.length, junkAmountValue: ja.reduce((a, o) => a + o.amount, 0) };
  });
  return {
    byRep,
    pastDue: open.filter(isPastDue).length,
    junkAmount: open.filter(isJunkAmount).length,
  };
}

/**
 * Data-quality score over time, by the month each deal became an SQO (the CRM keeps no field history,
 * so the cohort month stands in for "when the data was entered"). Score = usable required fields ÷ required.
 */
export function dqTrend(ds: Dataset) {
  const months = new Map<string, { required: number; ok: number; junk: number; deals: number }>();
  for (const o of ds.opportunities) {
    if (!o.sqoDate || o.sqoDate < "2025-12-01") continue;
    const q = dealQuality(o);
    if (!q.required.length) continue;
    const m = o.sqoDate.slice(0, 7);
    const row = months.get(m) ?? { required: 0, ok: 0, junk: 0, deals: 0 };
    row.required += q.required.length;
    row.ok += q.ok;
    row.junk += q.junk;
    row.deals += 1;
    months.set(m, row);
  }
  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, r]) => ({ month, deals: r.deals, score: r.ok / r.required, junkShare: r.junk / Math.max(1, r.required) }));
}

/** Open stage 3–4 deals whose required MEDDPICC fields include a blank or a placeholder (the "at risk" set). */
export function atRiskDeals(ds: Dataset, owners?: string[]) {
  return ds.opportunities.filter((o) => {
    if (o.isClosed || !(o.stage.startsWith("3") || o.stage.startsWith("4"))) return false;
    if (owners && !owners.includes(o.ownerId)) return false;
    const q = dealQuality(o);
    return q.ok < q.required.length;
  });
}
