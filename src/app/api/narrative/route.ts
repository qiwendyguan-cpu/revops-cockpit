import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { getDataset } from "@/lib/data";
import { checkNumbers, NarrativeSchema, SYSTEM_PROMPT, type NarrativeResult } from "@/lib/narrative";
import { buildWbr } from "@/lib/wbr";

const MODEL = "claude-opus-5-5";

/**
 * POST /api/narrative: writes the WBR summary with Claude.
 * The payload is built on the server from the dataset; the client sends nothing, so the model only ever sees governed numbers.
 * Without ANTHROPIC_API_KEY (set in Vercel project settings) it returns 503 and the page keeps the template summary.
 */
export async function POST() {
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "AI is not configured on this deployment (no ANTHROPIC_API_KEY)." }, { status: 503 });
  }
  const payload = buildWbr(await getDataset());
  const client = new Anthropic();
  try {
    const msg = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(NarrativeSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: `Payload:\n${JSON.stringify(payload)}` }],
    });
    if (msg.stop_reason === "refusal" || !msg.parsed_output) {
      return Response.json({ error: "The model did not return a summary." }, { status: 502 });
    }
    const result: NarrativeResult = { source: "claude", model: msg.model, generatedAt: new Date().toISOString(), body: msg.parsed_output };
    return Response.json({ result, check: checkNumbers(msg.parsed_output, payload) });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return Response.json({ error: "Rate limited, try again in a minute." }, { status: 429 });
    if (error instanceof Anthropic.AuthenticationError) return Response.json({ error: "The API key on this deployment was rejected." }, { status: 502 });
    if (error instanceof Anthropic.APIError) return Response.json({ error: `Claude API error ${error.status}.` }, { status: 502 });
    return Response.json({ error: "Could not reach the Claude API." }, { status: 502 });
  }
}
