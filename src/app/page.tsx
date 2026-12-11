import { getDataset } from "@/lib/data";
import { companyForecast, CURRENT_QUARTER, SNAPSHOT, segmentCoverage } from "@/lib/metrics";

const usd = (n: number) => `$${(n / 1_000_000).toFixed(2)}M`;

// Temporary placeholder until the module pages are built. Proves the Excel loader and metrics run in production.
export default async function Home() {
  const ds = await getDataset();
  const f = companyForecast(ds);
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-16 font-sans">
      <p className="text-sm text-zinc-500">Fieldline (fictional) · snapshot {SNAPSHOT}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">RevOps Cockpit</h1>
      <p className="mt-3 text-zinc-600">
        Building in progress. Data loaded: {ds.accounts.length} accounts, {ds.leads.length} leads,{" "}
        {ds.opportunities.length} opportunities, {ds.reps.length} reps.
      </p>
      <h2 className="mt-10 text-lg font-semibold">{CURRENT_QUARTER} new-logo forecast</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
        <div><dt className="text-zinc-500">Quota</dt><dd className="font-medium">{usd(f.quota)}</dd></div>
        <div><dt className="text-zinc-500">Won</dt><dd className="font-medium">{usd(f.won)}</dd></div>
        <div><dt className="text-zinc-500">Expected</dt><dd className="font-medium">{usd(f.expected)}</dd></div>
        <div><dt className="text-zinc-500">Coverage</dt><dd className="font-medium">{f.coverage?.toFixed(1)}x</dd></div>
      </dl>
      <ul className="mt-6 text-sm text-zinc-600">
        {segmentCoverage(ds).map((s) => (
          <li key={s.segment}>
            {s.segment}: coverage {s.coverage?.toFixed(1)}x of the 3x target
          </li>
        ))}
      </ul>
    </main>
  );
}
