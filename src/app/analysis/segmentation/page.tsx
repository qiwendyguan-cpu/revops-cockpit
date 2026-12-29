import type { Metadata } from "next";
import { StackedBars } from "@/components/charts";
import { PageHeader, Section, SimpleTable, SourceNote, TableView } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { ADD_ONS, customerMix, governanceGap, productPenetration, performanceByUseCase, whitespace } from "@/lib/growth";

export const metadata: Metadata = { title: "Segmentation & account growth" };

// Segment series: categorical slots 1-3 of the validated palette.
const SEG_KEYS = [
  { key: "SMB", name: "SMB", color: "#257de0" },
  { key: "MM", name: "MM", color: "#f47230" },
  { key: "ENT", name: "ENT", color: "#00b894" },
];

export default async function SegmentationPage() {
  const ds = await getDataset();
  const mix = customerMix(ds);
  const pen = productPenetration(ds);
  const ws = whitespace(ds);
  const gov = governanceGap(ds);
  const uc = performanceByUseCase(ds);
  const top3 = mix.slice(0, 3);
  const totalArr = mix.reduce((a, m) => a + m.arr, 0);
  const prodTotals = ws.byProduct.map((p) => ({ product: String(p.label), value: Number(p.SMB) + Number(p.MM) + Number(p.ENT) })).sort((a, b) => b.value - a.value);
  const amName = (id: string | null) => ds.reps.find((r) => r.repId === id)?.repName ?? "–";
  const ent = pen.find((p) => p.segment === "ENT")!;

  return (
    <>
      <PageHeader
        title="Segmentation & account growth"
        lead="Who our customers are (industry, size, use case), which products they own, and where the next dollar of expansion is."
      />
      <div className="space-y-4">
        <Section
          id="mix"
          title={`${top3.map((m) => m.industry).join(", ")} make up ${pct(top3.reduce((a, m) => a + m.arr, 0) / totalArr)} of ARR`}
          subtitle="Current customers by industry and segment, sorted by ARR."
        >
          <SimpleTable
            head={["Industry", "Customers", "SMB", "MM", "ENT", "ARR", "Share of ARR"]}
            rows={mix.map((m) => [m.industry, m.customers, m.bySeg.SMB, m.bySeg.MM, m.bySeg.ENT, usd(m.arr), pct(m.arr / totalArr)])}
          />
        </Section>

        <Section
          id="penetration"
          title={`Governance is the least-attached add-on: ${pct(ent.Governance)} of ENT customers own it, vs ${pct(ent["Real-time CDC"])} for Real-time CDC`}
          subtitle="Share of customers in each segment that own each add-on. Every customer owns Core Pipelines."
        >
          <SimpleTable
            head={["Segment", "Customers", ...ADD_ONS]}
            rows={pen.map((p) => [p.segment, p.customers, ...ADD_ONS.map((a) => pct(p[a]))])}
          />
        </Section>

        <Section
          id="whitespace"
          title={`${usd(ws.total)} of cross-sell whitespace sits in the current base; ${prodTotals[0].product} is the largest at ${usd(prodTotals[0].value)}`}
          subtitle="Whitespace = list ARR of each customer's next likely product, at its segment's price (Products sheet). One product per customer, so it isn't double-counted."
          takeaway={`${gov.want} of ${gov.customers} fintech, healthtech and government customers in MM and ENT want Governance, but only ${gov.own} own it: ${usd(gov.value)} of ARR. Package Governance with the security review these buyers already run, and give AMs a regulated-industry play.`}
        >
          <StackedBars label="Cross-sell whitespace by product and segment" data={ws.byProduct} keys={SEG_KEYS} />
          <TableView>
            <SimpleTable
              head={["Product", "SMB", "MM", "ENT", "Total"]}
              rows={ws.byProduct.map((p) => [String(p.label), usd(Number(p.SMB)), usd(Number(p.MM)), usd(Number(p.ENT)), usd(Number(p.SMB) + Number(p.MM) + Number(p.ENT))])}
            />
          </TableView>
          <h3 className="mt-5 text-sm font-medium">Largest expansion opportunities</h3>
          <SimpleTable
            head={["Account", "Segment", "Industry", "Next product", "AM", "Add-ons owned", "ARR now", "Whitespace"]}
            rightFrom={6}
            rows={ws.top.map((r) => [r.accountName, r.segment, r.industry, r.interest, amName(r.ownerId), r.owned.filter((x) => x !== "Core Pipelines").join(", ") || "None", usd(r.currentArr), usd(r.value)])}
          />
        </Section>

        <Section
          id="use-case"
          title={`${uc[0].useCase} deals win most often (${pct(uc[0].winRate)}); ${uc[uc.length - 1].useCase} the least (${pct(uc[uc.length - 1].winRate)})${Math.max(...uc.map((u) => u.avgDeal ?? 0)) === uc[uc.length - 1].avgDeal ? " but at the largest average deal" : ""}`}
          subtitle="New-logo deals. Win rate = won ÷ closed SQOs; open pipeline = open SQOs."
        >
          <SimpleTable
            head={["Use case", "Closed SQOs", "Win rate", "Average deal", "Open pipeline"]}
            rows={uc.map((u) => [
              u.useCase,
              u.closed,
              pct(u.winRate),
              usd(u.avgDeal),
              usd(u.openPipeline),
            ])}
          />
          <SourceNote>Use case comes from the opportunity; an account&apos;s primary use case is the one on its first opportunity.</SourceNote>
        </Section>
      </div>
    </>
  );
}
