"use client";
/**
 * Chart components (Recharts). One visual system: fixed series order Inbound/Outbound/Partner/Expansion,
 * status colors only for status, hairline grid, no dual axes, legends for 2+ series, hover tooltips.
 * Every chart is paired with a table view by its caller.
 */
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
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
const C = { ink: "#191919", ink2: "#666666", grid: "#e7e7e7", axis: "#c2c2c2", good: "#0aac23", bad: "#dc3c3d", warn: "#fbb315", neutral: "#8a8a8a", accent: "#257de0", muted: "#c3ccd9", strong: "#4c5b73" };
/** Neutral pair for charts that are not about source, segment or status (capacity, quota rules). */
export const NEUTRAL = { muted: C.muted, strong: C.strong } as const;

const PHONE = "(max-width: 639px)";
const onPhoneChange = (cb: () => void) => {
  const m = window.matchMedia(PHONE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const usePhone = () => useSyncExternalStore(onPhoneChange, () => window.matchMedia(PHONE).matches, () => false);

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
  itemStyle: { color: C.ink },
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

/** Steps are labelled with their change (signed), totals with their level. On phones the bars run sideways so names fit. */
export function WaterfallChart({ data, label, height = 260, hrefs }: { data: WaterfallDatum[]; label: string; height?: number; hrefs?: Record<string, string> }) {
  const router = useRouter();
  const phone = usePhone();
  const rows = waterfallRows(data.filter((d) => d.kind === "total" || d.value !== 0));
  const color = (k: string) => (k === "total" ? C.neutral : k === "in" ? C.good : C.bad);
  const text = (r: (typeof rows)[number]) => (r.kind === "total" ? money(r.value) : `${r.value >= 0 ? "+" : "−"}${money(Math.abs(r.value))}`);
  const barLabel = (props: unknown) => {
    const { x, y, width, height: h, index } = props as { x: number; y: number; width: number; height: number; index: number };
    const r = rows[index];
    if (!r) return <g />;
    return phone ? (
      <text x={x + width + 4} y={y + h / 2 + 4} fontSize={12} fill={C.ink}>{text(r)}</text>
    ) : (
      <text x={x + width / 2} y={y - 5} fontSize={12} fill={C.ink} textAnchor="middle">{text(r)}</text>
    );
  };
  return (
    <Frame label={`${label}. ${rows.map((r) => `${r.name} ${text(r)}`).join(", ")}`} height={phone ? 32 + rows.length * 32 : height}>
      <BarChart data={rows} layout={phone ? "vertical" : "horizontal"} margin={phone ? { top: 0, right: 56, left: 0, bottom: 0 } : { top: 20, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={phone} horizontal={!phone} stroke={C.grid} />
        {phone ? <XAxis type="number" {...axisProps} tickFormatter={money} tickCount={4} /> : <XAxis dataKey="name" {...axisProps} interval={0} />}
        {phone ? <YAxis type="category" dataKey="name" {...axisProps} width={86} interval={0} /> : <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />}
        <Tooltip {...tooltipStyle} formatter={(_v, _n, item) => [text(item.payload as (typeof rows)[number]), (item.payload as (typeof rows)[number]).kind === "total" ? "Total" : "Change"]} />
        <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} tooltipType="none" />
        <Bar
          dataKey="bar"
          stackId="w"
          radius={2}
          isAnimationActive={false}
          cursor={hrefs ? "pointer" : undefined}
          onClick={(d) => {
            const name = (d as unknown as { name?: string; payload?: { name: string } }).payload?.name ?? (d as unknown as { name?: string }).name;
            if (hrefs && name && hrefs[name]) router.push(hrefs[name]);
          }}
          label={barLabel}
        >
          {rows.map((r) => (
            <Cell key={r.name} fill={color(r.kind)} cursor={hrefs?.[r.name] ? "pointer" : "default"} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}

// ---------- payout curve ----------
export function PayoutChart({ data, label, marker }: { data: { attainment: number; totalPay: number; commission: number }[]; label: string; marker?: number }) {
  const rows = data.map((d) => ({ ...d, x: Math.round(d.attainment * 100) }));
  return (
    <Frame label={label} height={260}>
      <LineChart data={rows} margin={{ top: 24, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="x" type="number" domain={[0, 200]} ticks={[0, 25, 50, 75, 100, 125, 150, 175, 200]} {...axisProps} tickFormatter={(v) => `${v}%`} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} labelFormatter={(v) => `${v}% attainment`} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
        <ReferenceLine x={100} stroke={C.ink2} strokeDasharray="3 3" label={{ value: "Quota", position: "insideBottomLeft", fontSize: 12, fill: C.ink }} />
        {marker !== undefined && <ReferenceLine x={Math.round(marker * 10) * 10} stroke={C.accent} label={{ value: `Selected ${Math.round(marker * 100)}%`, position: "top", fontSize: 12, fill: C.ink }} />}
        <Line type="linear" dataKey="totalPay" name="Total pay (base + commission)" stroke={C.ink} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line type="linear" dataKey="commission" name="Commission" stroke={C.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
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
        <Bar dataKey="existing" name="Today's AEs (after attrition)" stackId="c" fill={C.muted} isAnimationActive={false} />
        <Bar dataKey="hires" name="Planned hires" stackId="c" fill={C.strong} isAnimationActive={false} radius={[2, 2, 0, 0]} />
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
export function StackedBars({
  data,
  keys,
  label,
  height = 240,
  averages = [],
  totals = false,
}: {
  data: Record<string, string | number>[];
  keys: { key: string; name: string; color: string }[];
  label: string;
  height?: number;
  /** Dashed segments that show the averages a title compares. */
  averages?: { from: string; to: string; y: number }[];
  /** Print each bar's total above it. */
  totals?: boolean;
}) {
  const sum = (d: Record<string, string | number>) => keys.reduce((a, k) => a + Number(d[k.key] ?? 0), 0);
  return (
    <Frame label={label} height={height}>
      <BarChart data={data} margin={{ top: 20, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} interval={data.length <= 5 ? 0 : "preserveStartEnd"} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} />
        <Tooltip {...tooltipStyle} labelFormatter={(l, p) => (p?.[0] ? `${l} · total ${money(sum(p[0].payload as Record<string, string | number>))}` : String(l))} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />
        {keys.map((k, i) => (
          <Bar key={k.key} dataKey={k.key} name={k.name} stackId="s" fill={k.color} stroke="#fff" strokeWidth={1} isAnimationActive={false} radius={i === keys.length - 1 ? [2, 2, 0, 0] : 0}
            label={totals && i === keys.length - 1 ? (props: unknown) => {
              const { x, y, width, index } = props as { x: number; y: number; width: number; index: number };
              return <text x={x + width / 2} y={y - 5} fontSize={12} fill={C.ink} textAnchor="middle">{money(sum(data[index]))}</text>;
            } : undefined}
          />
        ))}
        {averages.map((r) => (
          <ReferenceLine key={r.from} segment={[{ x: r.from, y: r.y }, { x: r.to, y: r.y }]} stroke={C.ink} strokeWidth={1.5} strokeDasharray="5 3" />
        ))}
      </BarChart>
    </Frame>
  );
}

// ---------- count histogram (e.g. reps per attainment band) ----------
export function CountBars({ data, label, name, color = C.muted, highlight }: { data: { label: string; value: number }[]; label: string; name: string; color?: string; highlight?: string }) {
  return (
    <Frame label={label} height={200}>
      <BarChart data={data} margin={{ top: 20, right: 8, left: 8, bottom: 0 }}>
        <XAxis dataKey="label" {...axisProps} />
        <Tooltip {...tooltipStyle} />
        <Bar dataKey="value" name={name} isAnimationActive={false} radius={[2, 2, 0, 0]} label={{ position: "top", fontSize: 12, fill: C.ink }}>
          {data.map((d) => (
            <Cell key={d.label} fill={d.label === highlight ? C.good : color} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}
