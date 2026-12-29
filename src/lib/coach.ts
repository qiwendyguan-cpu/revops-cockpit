/** One coaching point per AE, used by Rep performance and the 1:1 strip on a rep's deal list. */
import { dealQuality } from "./dataQuality";
import { attainmentDistribution, winRates } from "./analysis";
import type { Dataset } from "./dataset";
import { aeActivity } from "./growth";
import { CURRENT_QUARTER, quarterOf, repScorecard } from "./metrics";

export const SMALL_SAMPLE = 15;
export type CoachTone = "good" | "warn" | "bad";

export function repCoaching(ds: Dataset) {
  const wr = winRates(ds);
  const activity = aeActivity(ds);
  const scores = repScorecard(ds);
  const order = (c: { text: string }) => (c.text === "Qualify harder" ? 0 : 1);
  const rows = attainmentDistribution(ds).rows.map((r) => {
    const win = wr.rep.find((x) => x.key === r.repName);
    const act = activity.find((x) => x.repId === r.repId);
    const score = scores.find((x) => x.repId === r.repId);
    const flags = score?.flags ?? [];
    const small = !win || win.closed < SMALL_SAMPLE;
    const lowWin = !small && wr.team !== null && (win.winRate ?? 0) < 0.75 * wr.team;
    // Open Commit deals this quarter with under half of their required fields filled in properly.
    const weakCommit = ds.opportunities
      .filter((o) => o.ownerId === r.repId && o.type === "New Logo" && !o.isClosed && o.forecastCategory === "Commit" && quarterOf(o.closeDate) === CURRENT_QUARTER)
      .filter((o) => { const q = dealQuality(o); return q.ok < q.required.length / 2; })
      .sort((a, b) => a.closeDate.localeCompare(b.closeDate))
      .slice(0, 3);
    // The first thing to work on, most specific signal first.
    const coach: { text: string; ask: string; tone: CoachTone } =
      act?.flag === "Logging gap"
        ? { text: "Fix activity logging", ask: "Turn on email and calendar sync, then check logging again in two weeks.", tone: "warn" }
        : flags.includes("Behind ramp")
          ? { text: "Agree a 30-day ramp plan", ask: "Set weekly SQO targets for the next 30 days and check them in each 1:1.", tone: "bad" }
          : flags.includes("Loose qualification")
            ? { text: "Qualify harder", ask: "Re-check each open SQO against the exit criteria.", tone: "bad" }
            : weakCommit.length
              ? { text: "Defend the commit", ask: `Get the missing answers on ${weakCommit.map((o) => o.accountName).join(" and ")} before Thursday's call, or move ${weakCommit.length === 1 ? "it" : "them"} out of Commit.`, tone: "bad" }
            : lowWin
              ? { text: "Review recent losses", ask: "Go through the last three losses together and agree what to change.", tone: "warn" }
              : act?.flag === "Effort gap"
                ? { text: "Set a meetings goal", ask: "Set a weekly meetings goal.", tone: "bad" }
                : flags.includes("Pipeline short")
                  ? { text: "Close late-stage deals, then build Q1", ask: "Work the late-stage deals for Q4, and agree a weekly SQO goal to build Q1 pipeline.", tone: "warn" }
                  : (score?.projectedAttainment ?? 1) < 1 && ((r.attainment ?? 0) < 0.75 || (score?.projectedAttainment ?? 1) < 0.75)
                    ? { text: "Close late-stage deals", ask: "Pick the three deals that can still close and set dated next steps.", tone: "warn" }
                    : { text: "On track for Q4", ask: (r.attainment ?? 1) < 0.75 ? "On track for Q4 but behind for the year. Re-date the deals below, and build Q1 pipeline now." : "Confirm the close date on each open deal.", tone: "good" };
    // The deal nearest to signing, named beside the action.
    const next = coach.text === "Defend the commit" ? weakCommit[0] : !coach.text.startsWith("Close late-stage deals") ? undefined : ds.opportunities
      .filter((o) => o.ownerId === r.repId && !o.isClosed && o.isSqo && quarterOf(o.closeDate) === CURRENT_QUARTER && /^[34]/.test(o.stage))
      .sort((a, b) => a.closeDate.localeCompare(b.closeDate) || b.amount - a.amount)[0];
    // The same action with that deal named: "Close Echomark Health", "Defend Zenithpath Data".
    const todo = next ? coach.text.replace(/late-stage deals|the commit/, next.accountName) : coach.text;
    return { ...r, win, act, small, coach, score, next, todo };
  });
  // One order for every page: an overstated forecast first, then lowest Q4 attainment.
  return rows.sort((a, b) => order(a.coach) - order(b.coach) || (a.score?.projectedAttainment ?? 0) - (b.score?.projectedAttainment ?? 0));
}
