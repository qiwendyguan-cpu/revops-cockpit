/** The question a manager asks to settle each deal flag, used on the deal page and in the 1:1 view. */
import { dealQuality } from "./dataQuality";
import type { Opportunity } from "./dataset";
import { consistencyFlags } from "./dqReview";
import { shortDate } from "./format";
import { CURRENT_QUARTER, quarterOf, stageShort } from "./metrics";

/** What a manager would ask out loud to fill each MEDDPICC field. */
const QUESTION: Record<string, string> = {
  Metrics: "What number does the buyer expect to move, and by when?",
  "Economic Buyer": "Who signs, and have we met them?",
  "Decision Criteria": "What will they judge us on?",
  "Decision Process": "What steps are left before signature?",
  "Paper Process": "Are legal and procurement engaged?",
  "Identify Pain": "What breaks if they do nothing?",
  Champion: "Who sells for us when we are not in the room?",
  Competition: "Who else are they looking at?",
};

/** What usually holds a deal in each stage, asked directly. */
const STUCK: Record<string, string> = {
  "1": "What problem did they agree to solve, and when is the demo?",
  "2": "What did the demo prove, and who agreed to start a POC?",
  "3": "Are the POC success criteria in writing, and what date does it end?",
  "4": "What is left before signature, and who on their side owns it?",
};

export function dealQuestion(o: Opportunity, code: string): string | null {
  if (o.isClosed) return null;
  if (code === "stale") return STUCK[o.stage[0]] ?? `What moves it out of ${stageShort(o.stage)} this week?`;
  // Still in the quarter: ask about the date, not about winning the quarter back.
  if (code === "slipped" && quarterOf(o.closeDate) !== CURRENT_QUARTER) return `What moved this to ${new Date(`${o.closeDate}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}, and what would bring it back into Q4?`;
  if (code === "pushed" || code === "slipped")
    return o.prev && o.closeDate < o.prev.closeDate ? `What changed to bring the close date in from ${shortDate(o.prev.closeDate)}?` : o.closeDatePushes > 1 ? `The date has moved ${o.closeDatePushes} times. What has to happen to ${/^[34]/.test(o.stage) ? "sign" : "keep it"} by ${shortDate(o.closeDate).split(",")[0]}?` : `What moved the close date to ${shortDate(o.closeDate)}, and what is the next dated step?`;
  if (code === "meddpicc") {
    const gaps = dealQuality(o).fields.filter((f) => f.status !== "ok").map((f) => f.field);
    return gaps.length ? gaps.map((g) => QUESTION[g] ?? `What do we know about ${g.toLowerCase()}?`).slice(0, 3).join(" ") : null;
  }
  if (code === "fit") {
    const fields = [...new Set(consistencyFlags([o]).map((f) => f.field))];
    return fields.length ? fields.map((g) => QUESTION[g] ?? `Is the ${g.toLowerCase()} right?`).join(" ") : null;
  }
  return code === "default-amount" ? "Confirm the amount with the buyer." : null;
}

/** With most fields unknown, the gap that decides the deal: who signs, then who sells for us. */
export function signerQuestion(o: Opportunity): string | null {
  const gap = ["Economic Buyer", "Champion"].find((g) => dealQuality(o).fields.some((f) => f.field === g && f.status !== "ok"));
  return gap ? QUESTION[gap] : null;
}

/** The one or two questions to open a 1:1 with: the date if it keeps moving, then the biggest unknowns. */
export function openingQuestion(o: Opportunity, codes: string[]): string {
  const date = codes.find((c) => c === "slipped" || c === "pushed");
  const gap = codes.find((c) => c === "meddpicc" || c === "fit");
  const first = date ? dealQuestion(o, date) : codes.includes("stale") ? dealQuestion(o, "stale") : null;
  const second = gap ? dealQuestion(o, gap)?.match(/[^?]+\?/)?.[0] : null;
  return [first, second].filter(Boolean).join(" ") || "What is the next dated step, and who owns it?";
}

/** The facts behind openingQuestion(), in the same order, so each question follows from what is shown. */
export function openingFacts(o: Opportunity, flags: { code: string; reason: string }[]): string {
  const date = flags.find((x) => x.code === "slipped" || x.code === "pushed") ?? flags.find((x) => x.code === "stale");
  const gap = flags.find((x) => x.code === "meddpicc" || x.code === "fit");
  const field = dealQuality(o).fields.find((x) => x.status !== "ok")?.field;
  return [date?.reason, gap?.code === "meddpicc" && field ? `${field} not confirmed.` : gap?.reason].filter(Boolean).join(" ") || "No open flags.";
}

/** For a lost deal: what to learn from it. */
export function lossQuestion(o: Opportunity): string {
  const r = (o.lossReason ?? "").toLowerCase();
  if (/timing/.test(r) && o.lostAtStage?.startsWith("1")) return "What event would bring them back, and is it in the calendar?";
  if (/timing/.test(r)) return "What would have made it urgent, and when do we call back?";
  if (/feature/.test(r)) return "Which feature, and when did we first hear about it?";
  if (/in-house|build/.test(r)) return "Did we show the cost of building it themselves?";
  if (/price|budget/.test(r)) return "Had the economic buyer agreed to the value before we quoted?";
  if (/competitor/.test(r)) return "What did they do better, and did we know they were in it?";
  if (/no decision|dark|unrespons/.test(r)) return "Who was our champion, and when did they go quiet?";
  return "What would we do differently next time?";
}
