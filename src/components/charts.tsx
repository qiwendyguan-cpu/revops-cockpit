"use client";
/**
 * Chart components (Recharts). One visual system: fixed series order Inbound/Outbound/Partner/Expansion,
 * status colors only for status, hairline grid, no dual axes, legends for 2+ series, hover tooltips.
 * Every chart is paired with a table view by its caller.
 */
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const SERIES = { Inbound: "#257de0", Outbound: "#f47230", Partner: "#00b894", Expansion: "#f2a600" } as const;
const C = { ink: "#191919", ink2: "#666666", grid: "#e7e7e7", axis: "#c2c2c2", good: "#0aac23", bad: "#dc3c3d", warn: "#fbb315", neutral: "#8a8a8a", accent: "#257de0" };

const money = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}K` : `$${Math.round(a)}`;
  return n < 0 ? `−${s}` : s;
};
/** Legend labels in ink: the series colours are fine for swatches but too light for text. */
const legendText = (v: unknown) => <span style={{ color: C.ink }}>{String(v)}</span>;
const axisProps = { stroke: C.axis, tick: { fill: C.ink2, fontSize: 12 }, tickLine: false } as const;
const tooltipStyle = {
  contentStyle: { borderRadius: 6, border: "1px solid rgba(0,0,0,.1)", fontSize: 12, color: C.ink },
  labelStyle: { color: C.ink, fontWeight: 600 },
  cursor: { fill: "rgba(0,0,0,.04)" },
} as const;

function Frame({ height = 260, label, children }: { height?: number; label: string; children: React.ReactElement }) {
  return (
    <div role="img" aria-label={label} style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

// ---------- waterfall ----------
export interface WaterfallDatum {
  name: string;
  value: number; // signed for steps, absolute for totals
  kind: "total" | "in" | "out";
}

function waterfallRows(data: WaterfallDatum[]) {
  const out: { name: string; base: number; bar: number; kind: WaterfallDatum["kind"]; value: number }[] = [];
  let run = 0;
  for (const d of data) {
    if (d.kind === "total") {
      run = d.value;
      out.push({ name: d.name, base: 0, bar: d.value, kind: d.kind, value: d.value });
    } else {
      const from = run;
      run += d.value;
      out.push({ name: d.name, base: Math.min(from, run), bar: Math.abs(d.value), kind: d.kind, value: d.value });
    }
  }
  return out;
}

export function WaterfallChart({ data, label, height = 260, hrefs }: { data: WaterfallDatum[]; label: string; height?: number; hrefs?: Record<string, string> }) {
  const router = useRouter();
  const rows = waterfallRows(data);
  const color = (k: string) => (k === "total" ? C.neutral : k === "in" ? C.good : C.bad);
  return (
    <Frame label={label} height={height}>
      <BarChart data={rows} margin={{ top: 16, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="name" {...axisProps} interval={0} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip
          {...tooltipStyle}
          formatter={(_v, _n, item) => {
            const p = item.payload as (typeof rows)[number];
            return [p.kind === "total" ? money(p.value) : `${p.value >= 0 ? "+" : "−"}${money(Math.abs(p.value))}`, p.kind === "total" ? "Total" : "Change"];
          }}
        />
        <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
        <Bar
          dataKey="bar"
          stackId="w"
          radius={[3, 3, 0, 0]}
          isAnimationActive={false}
          cursor={hrefs ? "pointer" : undefined}
          onClick={(d) => {
            const name = (d as unknown as { name?: string; payload?: { name: string } }).payload?.name ?? (d as unknown as { name?: string }).name;
            if (hrefs && name && hrefs[name]) router.push(hrefs[name]);
          }}
          label={{ position: "top", fontSize: 10, fill: C.ink2, formatter: (v: unknown) => money(Number(v)) }}>
          {rows.map((r) => (
            <Cell key={r.name} fill={color(r.kind)} cursor={hrefs?.[r.name] ? "pointer" : "default"} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}

// ---------- coverage by segment ----------
export function CoverageChart({ data, label, hrefs }: { data: { segment: string; coverage: number; required: number | null }[]; label: string; hrefs?: Record<string, string> }) {
  const router = useRouter();
  const rows = data.map((d) => ({ ...d, fill: d.coverage >= 3 ? C.good : d.coverage >= 2.5 ? C.warn : C.bad }));
  return (
    <Frame label={label} height={200}>
      <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 40, left: 8, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke={C.grid} />
        <XAxis type="number" {...axisProps} domain={[0, 4]} tickFormatter={(v) => `${v}x`} />
        <YAxis type="category" dataKey="segment" {...axisProps} width={44} />
        <Tooltip {...tooltipStyle} formatter={(v) => [`${Number(v).toFixed(2)}x`, "Coverage"]} />
        <ReferenceLine x={3} stroke={C.ink} strokeDasharray="4 3" label={{ value: "3x target", position: "top", fontSize: 12, fill: C.ink }} />
        <Bar
          dataKey="coverage"
          radius={[0, 3, 3, 0]}
          isAnimationActive={false}
          barSize={22}
          cursor={hrefs ? "pointer" : undefined}
          onClick={(d) => {
            const seg = (d as unknown as { payload?: { segment: string } }).payload?.segment;
            if (hrefs && seg && hrefs[seg]) router.push(hrefs[seg]);
          }} label={{ position: "right", fontSize: 12, fill: C.ink, formatter: (v: unknown) => `${Number(v).toFixed(1)}x` }}>
          {rows.map((r) => (
            <Cell key={r.segment} fill={r.fill} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}

// ---------- backtest ----------
export function BacktestChart({ data, label }: { data: { quarter: string; stage: number; winRate: number; actual: number }[]; label: string }) {
  return (
    <Frame label={label} height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="quarter" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />
        <Bar dataKey="stage" name="Stage-probability forecast (week 7)" fill="#9ec5f2" isAnimationActive={false} />
        <Bar dataKey="winRate" name="Win-rate forecast (week 7)" fill={C.accent} isAnimationActive={false} />
        <Bar dataKey="actual" name="Actual closed won" fill={C.ink} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

// ---------- stacked by source ----------
export function SourceStackChart({
  data,
  label,
  sources = ["Inbound", "Outbound", "Partner", "Expansion"],
  height = 260,
  annotateX,
  annotateText,
}: {
  data: Record<string, string | number>[];
  label: string;
  sources?: (keyof typeof SERIES)[];
  height?: number;
  annotateX?: string;
  annotateText?: string;
}) {
  return (
    <Frame label={label} height={height}>
      <BarChart data={data} margin={{ top: 16, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />
        {annotateX && <ReferenceLine x={annotateX} stroke={C.ink2} strokeDasharray="3 3" label={{ value: annotateText, position: "insideTopLeft", fontSize: 12, fill: C.ink }} />}
        {sources.map((s, k) => (
          <Bar key={s} dataKey={s} stackId="s" fill={SERIES[s]} stroke="#fff" strokeWidth={1} isAnimationActive={false} radius={k === sources.length - 1 ? [2, 2, 0, 0] : 0} />
        ))}
      </BarChart>
    </Frame>
  );
}

// ---------- simple count line (e.g., ENT outbound opps per month) ----------
export function CountLine({ data, label, name, color = SERIES.Outbound }: { data: { label: string; value: number }[]; label: string; name: string; color?: string }) {
  return (
    <Frame label={label} height={200}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={32} />
        <Tooltip {...tooltipStyle} />
        <Line type="monotone" dataKey="value" name={name} stroke={color} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
      </LineChart>
    </Frame>
  );
}

// ---------- payout curve ----------
export function PayoutChart({ data, label, marker }: { data: { attainment: number; totalPay: number; commission: number }[]; label: string; marker?: number }) {
  const rows = data.map((d) => ({ ...d, x: Math.round(d.attainment * 100) }));
  return (
    <Frame label={label} height={260}>
      <LineChart data={rows} margin={{ top: 16, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="x" type="number" domain={[0, 200]} ticks={[0, 25, 50, 75, 100, 125, 150, 175, 200]} {...axisProps} tickFormatter={(v) => `${v}%`} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} labelFormatter={(v) => `${v}% attainment`} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
        <ReferenceLine x={100} stroke={C.ink2} strokeDasharray="3 3" label={{ value: "Quota", position: "insideTopLeft", fontSize: 12, fill: C.ink }} />
        {marker !== undefined && <ReferenceLine x={Math.round(marker * 10) * 10} stroke={C.accent} label={{ value: `Selected ${Math.round(marker * 100)}%`, position: "insideBottomRight", fontSize: 12, fill: C.ink }} />}
        <Line type="linear" dataKey="totalPay" name="Total pay (base + commission)" stroke={C.ink} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line type="linear" dataKey="commission" name="Commission" stroke={C.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </Frame>
  );
}

// ---------- tornado ----------
export function TornadoChart({ data, label, unit = "$" }: { data: { driver: string; low: number; high: number }[]; label: string; unit?: "$" | "#" }) {
  const fmt = (v: number) => (unit === "$" ? money(v) : `${v > 0 ? "+" : ""}${v}`);
  return (
    <Frame label={label} height={48 + data.length * 36}>
      <BarChart data={data} layout="vertical" stackOffset="sign" margin={{ top: 8, right: 24, left: 8, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke={C.grid} />
        <XAxis type="number" {...axisProps} tickFormatter={fmt} />
        <YAxis type="category" dataKey="driver" {...axisProps} width={150} />
        <Tooltip {...tooltipStyle} formatter={(v, n) => [fmt(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />
        <ReferenceLine x={0} stroke={C.ink} />
        <Bar dataKey="low" name="Driver −10%" stackId="t" fill="#9ec5f2" isAnimationActive={false} />
        <Bar dataKey="high" name="Driver +10%" stackId="t" fill={C.accent} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

// ---------- capacity vs need ----------
export function CapacityChart({ data, label }: { data: { label: string; existing: number; hires: number; needed: number }[]; label: string }) {
  return (
    <Frame label={label} height={240}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />
        <Bar dataKey="existing" name="Today's AEs (after attrition)" stackId="c" fill="#9ec5f2" isAnimationActive={false} />
        <Bar dataKey="hires" name="Planned hires" stackId="c" fill={C.accent} isAnimationActive={false} radius={[2, 2, 0, 0]} />
        <Line dataKey="needed" name="Quota needed" stroke={C.ink} strokeWidth={2} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
      </ComposedChart>
    </Frame>
  );
}

// ---------- grouped compare (rolling vs quarterly etc.) ----------
export function GroupedBars({ data, keys, label, height = 220 }: { data: Record<string, string | number>[]; keys: { key: string; name: string; color: string }[]; label: string; height?: number }) {
  return (
    <Frame label={label} height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />
        {keys.map((k) => (
          <Bar key={k.key} dataKey={k.key} name={k.name} fill={k.color} isAnimationActive={false} />
        ))}
      </BarChart>
    </Frame>
  );
}

// ---------- stacked bars with caller-supplied keys (e.g. weekly pipeline by segment) ----------
export function StackedBars({ data, keys, label, height = 240 }: { data: Record<string, string | number>[]; keys: { key: string; name: string; color: string }[]; label: string; height?: number }) {
  return (
    <Frame label={label} height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />
        {keys.map((k, i) => (
          <Bar key={k.key} dataKey={k.key} name={k.name} stackId="s" fill={k.color} stroke="#fff" strokeWidth={1} isAnimationActive={false} radius={i === keys.length - 1 ? [2, 2, 0, 0] : 0} />
        ))}
      </BarChart>
    </Frame>
  );
}

// ---------- count histogram (e.g. reps per attainment band) ----------
export function CountBars({ data, label, name, color = SERIES.Inbound, highlight }: { data: { label: string; value: number }[]; label: string; name: string; color?: string; highlight?: string }) {
  return (
    <Frame label={label} height={200}>
      <BarChart data={data} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={32} />
        <Tooltip {...tooltipStyle} />
        <Bar dataKey="value" name={name} isAnimationActive={false} radius={[2, 2, 0, 0]} label={{ position: "top", fontSize: 12, fill: C.ink }}>
          {data.map((d) => (
            <Cell key={d.label} fill={d.label === highlight ? SERIES.Partner : color} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}
