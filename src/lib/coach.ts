/** One coaching point per AE, used by Rep performance and the 1:1 strip on a rep's deal list. */
import { attainmentDistribution, winRates } from "./analysis";
import type { Dataset } from "./dataset";
import { aeActivity } from "./growth";
import { repScorecard } from "./metrics";

export const SMALL_SAMPLE = 15;
export type CoachTone = "good" | "warn" | "bad";

export function repCoaching(ds: Dataset) {
  const wr = winRates(ds);
  const activity = aeActivity(ds);
  const scores = repScorecard(ds);
  const order = (c: { text: string; tone: CoachTone }) => (c.text === "Qualify harder" ? 0 : { bad: 1, warn: 2, good: 3 }[c.tone]);
  const rows = attainmentDistribution(ds).rows.map((r) => {
    const win = wr.rep.find((x) => x.key === r.repName);
    const act = activity.find((x) => x.repId === r.repId);
    const score = scores.find((x) => x.repId === r.repId);
    const flags = score?.flags ?? [];
    const small = !win || win.closed < SMALL_SAMPLE;
    const lowWin = !small && wr.team !== null && (win.winRate ?? 0) < 0.75 * wr.team;
    // The first thing to work on, most specific signal first.
    const coach: { text: string; ask: string; tone: CoachTone } =
      act?.flag === "Logging gap"
        ? { text: "Turn on activity sync", ask: "Turn on email and calendar sync, then check logging again in two weeks.", tone: "warn" }
        : flags.includes("Behind ramp")
          ? { text: "Agree a 30-day ramp plan", ask: "Set weekly SQO targets for the next 30 days and check them in each 1:1.", tone: "bad" }
          : flags.includes("Loose qualification")
            ? { text: "Qualify harder", ask: "Re-check each open SQO against the exit criteria.", tone: "bad" }
            : lowWin
              ? { text: "Review recent losses", ask: "Go through the last three losses together and agree what to change.", tone: "warn" }
              : act?.flag === "Effort gap"
                ? { text: "Set a meetings goal", ask: "Set a weekly meetings goal.", tone: "bad" }
                : flags.includes("Pipeline short")
                  ? { text: "Build pipeline", ask: "Block prospecting time and agree a weekly SQO goal.", tone: "warn" }
                  : (score?.projectedAttainment ?? 1) < 1 && ((r.attainment ?? 0) < 0.75 || (score?.projectedAttainment ?? 1) < 0.75)
                    ? { text: "Close late-stage deals", ask: "Pick the three deals that can still close and set dated next steps.", tone: "warn" }
                    : { text: "On track", ask: "Keep going; confirm close dates.", tone: "good" };
    return { ...r, win, act, small, coach, score };
  });
  // One order for every page: an overstated forecast first, then at risk, then lowest Q4 attainment.
  return rows.sort((a, b) => order(a.coach) - order(b.coach) || (a.score?.projectedAttainment ?? 0) - (b.score?.projectedAttainment ?? 0));
}
