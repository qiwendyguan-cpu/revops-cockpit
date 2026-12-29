import type { Metadata } from "next";
import { GlossaryList } from "@/components/GlossaryList";
import { PageHeader, Section } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { METRICS, sourceOf } from "@/lib/definitions";

export const metadata: Metadata = { title: "Glossary" };

export default async function GlossaryPage() {
  const ds = await getDataset();
  const metrics = Object.values(METRICS).map((m) => ({ term: m.label, definition: m.definition, source: sourceOf(m) })).filter((m, i, all) => all.findIndex((x) => x.term === m.term) === i);
  // The dataset's own glossary repeats some metrics under another name; the metric's entry wins.
  const known = new Set([...metrics.map((m) => m.term.toLowerCase()), "forecast categories", "pipeline", "icp tier", "required fields by stage", "discount approval", "junk value"]);
  const terms = [...metrics.filter((m) => !["ICP tier", "Usable", "Win-rate forecast", "Expected value", "Share of opps", "Quota over-allocation", "Average deal size", "Data quality score"].includes(m.term)), ...ds.glossary.filter((g) => !known.has(g.term.toLowerCase())).map((g) => (/^ramp/i.test(g.term) ? { ...g, definition: "The months before a new AE carries full quota: SMB and MM carry none in months 1–2 and half in month 3; ENT none in months 1–3 and half in month 4." } : g))].sort((a, b) => a.term.localeCompare(b.term));
  return (
    <>
      <PageHeader title="Glossary" lead="One definition per term. The tooltips across the app use the same list." />
      <div className="space-y-4">
        <Section title={`${terms.length} terms, A to Z`}>
          <GlossaryList terms={terms} />
        </Section>
        <Section title="About the data">
          <p className="max-w-3xl text-sm leading-relaxed">
            Fieldline is a fictional company. A script generates every account, rep and deal, so the numbers are the same each time. Some problems are planted on purpose (a rep who qualifies too early, thin Enterprise outbound, a ramping AE behind plan, under-used partners, placeholder deal fields) to show how the app surfaces them.
          </p>
        </Section>
      </div>
    </>
  );
}
