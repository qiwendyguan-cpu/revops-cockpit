import { redirect } from "next/navigation";

/** The Analysis hub opens on its first dashboard. */
export default function AnalysisHub() {
  redirect("/analysis/funnel");
}
