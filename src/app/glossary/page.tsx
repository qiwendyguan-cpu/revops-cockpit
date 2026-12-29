import type { Metadata } from "next";
import { GlossaryList } from "@/components/GlossaryList";
import { PageHeader, Section } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { METRICS } from "@/lib/definitions";

export const metadata: Metadata = { title: "Glossary" };

export default async function GlossaryPage() {
  const ds = await getDataset();
  const metrics = Object.values(METRICS).map((m) => ({ term: m.label, definition: m.definition }));
  // The dataset's own glossary repeats some metrics under another name; the metric's entry wins.
  const known = new Set([...metrics.map((m) => m.term.toLowerCase()), "forecast categories", "pipeline", "icp tier", "required fields by stage"]);
  const terms = [...metrics.filter((m) => !["ICP tier", "Usable", "Win-rate forecast"].includes(m.term)), ...ds.glossary.filter((g) => !known.has(g.term.toLowerCase()))].sort((a, b) => a.term.localeCompare(b.term));
  return (
    <>
      <PageHeader title="Glossary" lead="One definition per term. The tooltips across the app use the same list." />
      <div className="space-y-4">
        <Section title="Metrics and terms">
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
