/** One look for every filter button and segmented control. */
export const segment = (on: boolean) =>
  `inline-flex h-9 items-center sm:h-7 rounded-md border px-2.5 text-xs font-medium ${on ? "border-ink bg-ink text-white" : "border-black/15 bg-white text-ink hover:border-black/40"}`;
