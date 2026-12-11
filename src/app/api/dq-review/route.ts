import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { getDataset } from "@/lib/data";
import { consistencyFlags, REVIEW_SYSTEM, reviewCandidates, reviewPayload, ReviewSchema, type ReviewFlag, type ReviewResult } from "@/lib/dqReview";

const MODEL = "claude-opus-5-5";

/**
 * POST /api/dq-review: second opinion on late-stage MEDDPICC fields.
 * With ANTHROPIC_API_KEY, Claude reviews the batch; without it, deterministic consistency checks run and the
 * response says so. The client never sends deal data; the server reads it from the workbook.
 */
export async function POST() {
  const ds = await getDataset();
  const deals = reviewCandidates(ds);
  const byId = new Map(deals.map((o) => [o.oppId, o]));
  const finish = (flags: ReviewFlag[], source: ReviewResult["source"], model?: string): ReviewResult => ({
    source,
    model,
    generatedAt: new Date().toISOString(),
    reviewed: deals.length,
    flags: flags
      .filter((f) => byId.get(f.oppId)?.meddpicc[f.field])
      .map((f) => {
        const o = byId.get(f.oppId)!;
        return { ...f, value: o.meddpicc[f.field]!, ownerName: o.ownerName, segment: o.segment, amount: o.amount };
      }),
  });

  if (!process.env.ANTHROPIC_API_KEY) return Response.json(finish(consistencyFlags(deals), "checks"));

  const client = new Anthropic();
  try {
    const msg = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ReviewSchema) },
      system: REVIEW_SYSTEM,
      messages: [{ role: "user", content: `Deals:\n${JSON.stringify(reviewPayload(deals))}` }],
    });
    if (msg.stop_reason === "refusal" || !msg.parsed_output) return Response.json(finish(consistencyFlags(deals), "checks"));
    return Response.json(finish(msg.parsed_output.flags, "claude", msg.model));
  } catch (error) {
    // Fall back to the deterministic checks rather than leaving the reviewer with nothing.
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    return Response.json({ ...finish(consistencyFlags(deals), "checks"), warning: `Claude was unavailable${status ? ` (${status})` : ""}; showing consistency checks.` });
  }
}
