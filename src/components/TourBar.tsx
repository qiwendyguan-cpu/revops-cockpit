"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const STEPS = [
  { href: "/", title: "The verdict", look: "Read the headline and the three risks. Every number links to the deals behind it." },
  { href: "/pipeline", title: "Why", look: "See commit vs the model, the coverage gap by segment and what moved this week." },
  { href: "/planner", title: "What next year needs", look: "See how many AEs to hire and when. Move a slider and watch the plan update." },
];
const KEY = "tour-dismissed";

/** A guided two-minute path: verdict → why → next year. Dismissible; shown only on the three tour pages. */
export function TourBar() {
  const path = usePathname();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the dismissal after hydration
    setHidden(localStorage.getItem(KEY) === "1");
  }, []);
  const i = STEPS.findIndex((s) => s.href === path);
  if (hidden || i < 0) return null;
  const next = STEPS[i + 1];
  return (
    <div role="region" aria-label="Two-minute tour" className="mx-auto max-w-[1240px] px-4 pt-5 text-xs sm:px-8">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#d6e6fb] bg-[#f1f7fe] px-3.5 py-2">
        <span className="font-semibold text-ink">
          Start here · step {i + 1} of {STEPS.length}: {STEPS[i].title}
        </span>
        <span className="text-ink-2">{STEPS[i].look}</span>
        <span className="ml-auto flex items-center gap-3">
          {next ? (
            <Link href={next.href} className="hit font-medium text-link hover:underline">
              Next: {next.title} →
            </Link>
          ) : (
            <Link href="/deals" className="hit font-medium text-link hover:underline">
              Done. Explore any deal →
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(KEY, "1");
              setHidden(true);
            }}
            className="hit px-1 text-ink-2 hover:text-ink"
            aria-label="Hide the tour"
          >
            Hide
          </button>
        </span>
      </div>
    </div>
  );
}
