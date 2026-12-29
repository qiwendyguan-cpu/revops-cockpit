/**
 * A second opinion on MEDDPICC fields the placeholder rule passes: are they believable for this deal?
 * Claude reviews a batch (when ANTHROPIC_API_KEY is set); otherwise consistency checks below run instead.
 * Either way these are proposals for a human to accept or reject, never edits to the CRM.
 */
import { z } from "zod";
import { isJunk } from "./dataQuality";
import { MEDDPICC_FIELDS, type Dataset, type MeddpiccField, type Opportunity } from "./dataset";

export const ReviewSchema = z.object({
  flags: z.array(
    z.object({
      oppId: z.string(),
      field: z.enum(MEDDPICC_FIELDS),
      reason: z.string().describe("One sentence a sales manager would accept, naming the specific contradiction."),
    }),
  ),
});
export type ReviewFlag = z.infer<typeof ReviewSchema>["flags"][number];
export interface ReviewResult {
  source: "claude" | "checks";
  model?: string;
  generatedAt: string;
  reviewed: number;
  flags: (ReviewFlag & { value: string; ownerName: string; segment: string; amount: number })[];
}

/** Open SQOs at stage 3+, every required field filled with something the placeholder rule accepts. */
export function reviewCandidates(ds: Dataset): Opportunity[] {
  return ds.opportunities.filter(
    (o) =>
      o.isSqo &&
      !o.isClosed &&
      (o.stage.startsWith("3") || o.stage.startsWith("4")) &&
      MEDDPICC_FIELDS.every((f) => o.meddpicc[f] === null || !isJunk(o.meddpicc[f]!)),
  );
}

export function reviewPayload(deals: Opportunity[]) {
  return deals.map((o) => ({ oppId: o.oppId, segment: o.segment, amount: o.amount, stage: o.stage, closeDate: o.closeDate, fields: o.meddpicc }));
}

const SMB_TITLES = ["Founder", "CTO", "Head of Engineering", "Lead Data Engineer"];
const ENT_TITLES = ["VP Data Platform", "Director, Data Infrastructure", "Principal Engineer", "Head of Analytics Engineering", "CIO"];
const person = (v: string | null) => (v ? v.split(",")[0].trim() : null);
const title = (v: string | null) => (v && v.includes(",") ? v.slice(v.indexOf(",") + 1).trim() : null);

/** Deterministic consistency checks used when no model is configured. */
export function consistencyFlags(deals: Opportunity[]): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  for (const o of deals) {
    const m = o.meddpicc;
    const add = (field: MeddpiccField, reason: string) => flags.push({ oppId: o.oppId, field, reason });
    if (o.segment !== "SMB" && m["Paper Process"]?.toLowerCase().includes("self-serve"))
      add("Paper Process", `Paper process says credit card; ${o.segment === "ENT" ? "an ENT" : "an MM"} deal of this size usually needs an MSA and procurement.`);
    if (o.segment === "SMB" && m["Decision Process"]?.includes("procurement"))
      add("Decision Process", "A three-step architecture/security/procurement process is unusual for an SMB buyer; confirm it.");
    if (person(m.Champion) && person(m.Champion) === person(m["Economic Buyer"]))
      add("Champion", "The champion and the economic buyer are the same person, so there is no internal seller.");
    const ebTitle = title(m["Economic Buyer"]);
    if (o.segment === "ENT" && ebTitle && SMB_TITLES.includes(ebTitle) && ebTitle !== "CTO")
      add("Economic Buyer", `"${ebTitle}" is unlikely to sign an Enterprise contract; name the budget owner.`);
    if (o.segment === "SMB" && ebTitle && ENT_TITLES.includes(ebTitle))
      add("Economic Buyer", `"${ebTitle}" is an Enterprise title on an SMB account; check the contact.`);
    const ship = /by Q(\d)/.exec(m.Metrics ?? "");
    if (ship && Number(ship[1]) < 4 && o.closeDate >= "2026-10-01")
      add("Metrics", `The goal ("${m.Metrics}") is a quarter that has already passed, so it can't be the reason to buy now.`);
  }
  return flags;
}

export const REVIEW_SYSTEM = `You review CRM qualification notes (MEDDPICC) for a B2B data-infrastructure company before the weekly forecast call.
Every field you see already passed a placeholder check, so do not flag a field for being short or generic.
Flag a field only when it contradicts the deal or another field, for example: a paper process that does not fit the segment, a champion who is also the economic buyer, an economic buyer whose title cannot sign at this deal size, a metric tied to a date that has already passed (today is 2026-11-13), or a decision process that does not fit the segment.
Return at most one flag per field per deal, and only flags a sales manager would agree with. An empty list is a valid answer.`;
