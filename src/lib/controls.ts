/** One look for every filter button and segmented control. */
export const segment = (on: boolean) =>
  `inline-flex h-9 items-center sm:h-7 rounded-md border px-2.5 text-xs font-medium ${on ? "border-[#257de0] bg-[#e9f2fc] text-ink" : "border-black/15 bg-white text-ink hover:border-black/40"}`;

/** After a row opens and another closes above it, brings the row just pressed back into view. */
export const keepInView = (el: HTMLElement) => { window.setTimeout(() => el.scrollIntoView({ block: "nearest" }), 60); };
