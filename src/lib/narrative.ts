/**
 * Governed AI narrative: schema, number check and a no-AI template fallback.
 * Pure (no server imports) so the browser can re-run the check and show it.
 */
import { z } from "zod";
import { pct, ratioX, usd } from "./format";
import type { Wbr } from "./wbr";

export const NarrativeSchema = z.object({
  headline: z.string().describe("One sentence: where the quarter lands versus quota and why."),
  bullets: z
    .array(
      z.object({
        text: z.string().describe("One sentence. Use only numbers that appear in the payload, formatted like $1.96M, 81%, 1.7x."),
        cites: z.array(z.string()).describe("Payload paths the sentence relies on, e.g. forecast.value, risks[0], segments[2].coverage."),
      }),
    )
    .describe("3 to 5 bullets: what changed this week, the top risks, and the one decision needed."),
  ask: z.string().describe("The single decision or action leadership should take this week."),
});
export type NarrativeBody = z.infer<typeof NarrativeSchema>;

export interface NarrativeResult {
  source: "claude" | "template";
  model: string | null;
  generatedAt: string;
  body: NarrativeBody;
}

// ---------- number check ----------
function collectNumbers(x: unknown, out: number[] = []): number[] {
  if (typeof x === "number" && Number.isFinite(x)) out.push(x);
  else if (Array.isArray(x)) x.forEach((v) => collectNumbers(v, out));
  else if (x && typeof x === "object") Object.values(x).forEach((v) => collectNumbers(v, out));
  return out;
}

export interface NumberCheck {
  token: string;
  found: boolean;
}

/** Every $, % and x figure in the narrative must match a payload number (within display rounding). */
export function checkNumbers(body: NarrativeBody, payload: unknown): { ok: boolean; checks: NumberCheck[] } {
  const nums = collectNumbers(payload);
  const text = [body.headline, ...body.bullets.map((b) => b.text), body.ask].join(" ");
  const re = /\$\s?\d[\d,]*(?:\.\d+)?\s?[KMB]?|\d+(?:\.\d+)?\s?%|\d+(?:\.\d+)?x\b/g;
  const checks = (text.match(re) ?? []).map((token) => {
    const t = token.replace(/[\s,]/g, "");
    let found = false;
    if (t.startsWith("$")) {
      const m = /\$(\d+(?:\.\d+)?)([KMB]?)/.exec(t)!;
      const mult = { K: 1e3, M: 1e6, B: 1e9, "": 1 }[m[2] as "K" | "M" | "B" | ""];
      const v = Number(m[1]) * mult;
      const decimals = (m[1].split(".")[1] ?? "").length;
      const tol = (mult * Math.pow(10, -decimals)) / 2 + 1;
      found = nums.some((n) => Math.abs(Math.abs(n) - v) <= tol);
    } else if (t.endsWith("%")) {
      const v = Number(t.slice(0, -1));
      const decimals = (t.slice(0, -1).split(".")[1] ?? "").length;
      const tol = Math.pow(10, -decimals) / 2 + 1e-9;
      found = nums.some((n) => Math.abs(Math.abs(n) * 100 - v) <= tol || Math.abs(Math.abs(n) - v) <= tol);
    } else {
      const v = Number(t.slice(0, -1));
      const decimals = (t.slice(0, -1).split(".")[1] ?? "").length;
      found = nums.some((n) => Math.abs(n - v) <= Math.pow(10, -decimals) / 2 + 1e-9);
    }
    return { token, found };
  });
  return { ok: checks.every((c) => c.found), checks };
}

// ---------- template (no AI) ----------
export function templateNarrative(w: Wbr): NarrativeResult {
  const ent = w.segments.findIndex((s) => s.segment === "ENT");
  const qr = w.risks.filter((r) => r.horizon === "quarter");
  const wonDelta = w.won.now - w.won.prev;
  return {
    source: "template",
    model: null,
    generatedAt: w.asOf,
    body: {
      headline: `${w.quarter} lands near ${usd(w.forecast.value)} against a ${usd(w.quota)} quota (${pct(w.forecast.attainment)}), ${usd(w.shortfall)} short.`,
      bullets: [
        { text: `We closed ${usd(wonDelta)} this week, taking won to ${usd(w.won.now)}.`, cites: ["won.now", "won.prev"] },
        { text: `Enterprise coverage is ${ratioX(w.segments[ent].coverage)} against a 3x target; its forecast is ${usd(w.segments[ent].winRateForecast)} on a ${usd(w.segments[ent].quota)} quota.`, cites: [`segments[${ent}].coverage`, `segments[${ent}].winRateForecast`] },
        { text: `Enterprise needs ${usd(w.segments[ent].pace.requiredPerWeek)} of new SQO pipeline a week to reach 3x; it created ${usd(w.segments[ent].pace.runRate)} a week over the last four.`, cites: [`segments[${ent}].pace`] },
        ...qr.slice(0, 3).map((r) => ({ text: `${r.title}: ${r.impactLabel}.`, cites: [`risks[${w.risks.indexOf(r)}]`] })),
      ],
      ask: `${qr[0]?.recommendation ?? "No action needed."}`,
    },
  };
}

export const SYSTEM_PROMPT = `You write the weekly business review summary for a B2B SaaS sales leadership team.
You are given one JSON payload. It is the only source of truth: every number you write must come from it, formatted for reading ($1.96M, $450K, 81%, 1.7x). Do not compute new numbers, add up values, or estimate.
Write for a CRO who has two minutes: lead with where the quarter lands versus quota, then what changed this week, then the risks ranked as in the payload, then one decision.
Cite the payload paths each sentence relies on. Plain language, no hype, no hedging words like "potentially".`;
