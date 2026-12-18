import type { Metadata } from "next";
import Link from "next/link";
import { FunnelArrows, type FunnelGroup } from "@/components/FunnelArrows";
import { PageHeader, Pill, Section, SimpleTable, SourceNote } from "@/components/ui";
import { fullFunnel, stageAge, velocity } from "@/lib/analysis";
import { getDataset } from "@/lib/data";
import { pct, usd } from "@/lib/format";
import { dealsHref } from "@/lib/links";
import { SEGMENTS, stageFunnel } from "@/lib/metrics";

export const metadata: Metadata = { title: "Funnel & conversion" };

const stageShort = (s: string) => s.replace(/^\d - /, "");

export default async function FunnelPage() {
  const ds = await getDataset();
  const bySource = fullFunnel(ds, "source");
  const bySegment = fullFunnel(ds, "segment");
  const src = bySource.filter((r) => r.key !== "Total");
  const best = [...src].sort((a, b) => (b.leadToWon ?? 0) - (a.leadToWon ?? 0))[0];
  const rest = src.filter((r) => r.key !== best.key);
  const all = stageFunnel(ds);
  const segFunnels = SEGMENTS.map((s) => ({ s, f: stageFunnel(ds, (o) => o.segment === s) }));
  const worst = all.steps.reduce((a, b) => ((b.rate ?? 1) < (a.rate ?? 1) ? b : a));
  const vel = velocity(ds);
  const ages = stageAge(ds);
  const stuck = ages.reduce((a, b) => a + b.stuck, 0);
  const smb = vel.find((v) => v.segment === "SMB")!;
  const ent = vel.find((v) => v.segment === "ENT")!;

  const toGroup = (r: (typeof bySource)[number], by?: "source" | "segment"): FunnelGroup => ({
    ...r,
    key: r.key === "Total" ? "All" : r.key,
    href: dealsHref({ ...(by ? { [by]: r.key } : {}), type: "New Logo", status: "won", title: `${r.key === "Total" ? "All" : r.key} new-logo deals won` }),
  });
  const groups: FunnelGroup[] = [
    toGroup(bySource.at(-1)!),
    ...bySource.slice(0, -1).map((r) => toGroup(r, "source")),
    ...bySegment.slice(0, -1).map((r) => toGroup(r, "segment")),
  ];
  const funnelRows = (rows: typeof bySource, by: "source" | "segment") =>
    rows.map((r) => [
      r.key === "Total" ? <strong key="t">Total</strong> : (
        <Link key={r.key} className="text-link hover:underline" href={dealsHref({ [by]: r.key, type: "New Logo", title: `${r.key} new-logo deals` })}>
          {r.key}
        </Link>
      ),
      r.leads.toLocaleString("en-US"),
      pct(r.leadToSql),
      pct(r.sqlToSqo),
      pct(r.winRate),
      <strong key="w">{pct(r.leadToWon, 1)}</strong>,
      usd(r.wonAmount),
    ]);
  const head = ["", "Leads", { label: "Lead → SQL", metric: "leadToSql" as const }, { label: "SQL → SQO", metric: "sqlToSqo" as const }, { label: "Win rate", metric: "winRate" as const }, { label: "Lead → won", metric: "leadToWon" as const }, "Won ARR"];

  return (
    <>
      <PageHeader title="Funnel & conversion" lead="Where leads turn into revenue, where deals stall, and how long each step takes. New logo, all of FY2026 to date." />
      <div className="space-y-4">
        <Section
          id="funnel"
          title={`${best.key} leads become wins at ${pct(best.leadToWon, 1)}, against ${rest.map((r) => `${pct(r.leadToWon, 1)} ${r.key.toLowerCase()}`).join(" and ")}`}
          subtitle="Lead → SQL → SQO → won, by source and by segment. SQL → SQO counts SQLs that have been qualified or closed."
          takeaway={`${best.key} is ${pct(src.find((r) => r.key === best.key)!.leads / bySource.at(-1)!.leads)} of leads but converts best at every step; more ${best.key.toLowerCase()} volume is the cheapest pipeline.`}
        >
          <FunnelArrows groups={groups} />
          <h3 className="mt-6 text-sm font-medium">By source</h3>
          <SimpleTable head={head} rows={funnelRows(bySource, "source")} />
          <h3 className="mt-5 text-sm font-medium">By segment</h3>
          <SimpleTable head={head} rows={funnelRows(bySegment, "segment")} />
        </Section>

        <Section
          id="stages"
          title={`Most deals are lost leaving ${stageShort(worst.stage)}: only ${pct(worst.rate)} move on`}
          subtitle={`Stage-to-stage conversion of ${all.deals} closed new-logo SQOs. A won deal passed every stage; a lost deal stops at the stage it was lost in.`}
        >
          <SimpleTable
            head={["Stage", "Reached", "Move on (all)", ...SEGMENTS.map((s) => `${s}`), "Lost here"]}
            rows={all.steps.map((st, k) => [
              stageShort(st.stage),
              st.reached,
              st === worst ? <Pill key="w" tone="bad">{pct(st.rate)}</Pill> : pct(st.rate),
              ...segFunnels.map(({ s, f }) => <span key={s}>{pct(f.steps[k].rate)}</span>),
              st.lostHere,
            ])}
          />
          <SourceNote>The last step is the move to Closed Won. Stage at loss comes from the CRM&apos;s record on each lost deal.</SourceNote>
        </Section>

        <Section
          id="velocity"
          title={`Enterprise takes ${ent.leadToClose} days from lead to close, ${((ent.leadToClose ?? 0) / Math.max(1, smb.leadToClose ?? 1)).toFixed(1)}x SMB; ${stuck} open deals have sat in their stage longer than usual`}
          subtitle="Median days per step for won new-logo deals, and how long open deals have been in their current stage."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">Days per step (median, won deals)</h3>
              <SimpleTable
                head={["Segment", "Lead → SQL", "SQL → SQO", { label: "SQO → close", metric: "velocityDays" as const }, "Lead → close", "Won"]}
                rows={vel.map((v) => [v.segment, v.leadToSql ?? "–", v.sqlToSqo ?? "–", v.sqoToClose ?? "–", <strong key="t">{v.leadToClose ?? "–"}</strong>, v.wonDeals])}
              />
            </div>
            <div>
              <h3 className="text-sm font-medium">Open deals: days in current stage</h3>
              <SimpleTable
                head={["Stage", "Open", { label: "Median", metric: "stageMedian" as const }, "75th pct.", "Stuck"]}
                rows={ages.map((a) => [
                  stageShort(a.stage),
                  a.open,
                  a.median ?? "–",
                  a.p75 ?? "–",
                  a.stuck ? <Link key="s" className="hit min-w-6 justify-end text-link hover:underline" href={dealsHref({ flag: "stale", status: "open", title: "Open deals stale in their stage" })}>{a.stuck}</Link> : "0",
                ])}
              />
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}
