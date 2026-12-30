import { Pill } from "./ui";
import { weaklyQualified } from "@/lib/dealQuery";
import type { Opportunity } from "@/lib/dataset";
import type { DealFlag } from "@/lib/risks";

/** Red once the quarter is lost, amber for what the Deals headline counts, grey for smaller gaps. */
export function flagTone(o: Opportunity, x: DealFlag): "bad" | "warn" | "neutral" {
  if (x.label === "Slipped a quarter") return "bad";
  return ["stale", "pushed", "slipped"].includes(x.code) || (x.code === "meddpicc" && weaklyQualified(o)) ? "warn" : "neutral";
}

const TEXT = { bad: "font-medium text-[#a32020]", warn: "font-medium text-[#7a5300]", neutral: "text-ink-2" };

/** A deal's flags in one order and one set of colours wherever the deal is listed. The first is a pill. */
export function DealFlagList({ o, flags, lead }: { o: Opportunity; flags: DealFlag[]; /** The flag a list was opened for. */ lead?: string }) {
  const order = ["slipped", ...(weaklyQualified(o) ? ["meddpicc"] : []), "stale", "pushed", "meddpicc", "default-amount", "fit"];
  const sorted = [...flags].sort((a, b) => Number(b.code === lead) - Number(a.code === lead) || order.indexOf(a.code) - order.indexOf(b.code));
  return sorted.map((x, n) => {
    const tone = flagTone(o, x);
    const text = x.code === "stale" ? `Stale ${x.reason.match(/^\d+/)?.[0]} days` : x.label;
    return n === 0 && tone !== "neutral" ? <Pill key={x.code} tone={tone} title={x.reason}>{text}</Pill> : <span key={x.code} title={x.reason} className={`whitespace-nowrap ${TEXT[tone]}`}>{text}</span>;
  });
}
