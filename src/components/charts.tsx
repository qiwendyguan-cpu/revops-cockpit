"use client";
/**
 * Chart components (Recharts). One visual system: fixed series order Inbound/Outbound/Partner/Expansion,
 * status colors only for status, hairline grid, no dual axes, legends for 2+ series, hover tooltips.
 * Every chart is paired with a table view by its caller.
 */
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const SERIES = { Inbound: "#257de0", Outbound: "#f47230", Partner: "#00b894", Expansion: "#f2a600" } as const;
const C = { ink: "#191919", ink2: "#666666", grid: "#e7e7e7", axis: "#c2c2c2", good: "#0aac23", bad: "#dc3c3d", warn: "#fbb315", warnLine: "#e07b00", accent: "#257de0", muted: "#c3ccd9", strong: "#4c5b73", won: "#3f4d63", slate: "#8b9bb0", up: "#5fa873", down: "#cf6a6b" };
/** Axis ticks on round steps (1, 2, 2.5 or 5 × a power of ten). */
function niceTicks(max: number, min = 0, count = 5) {
  const raw = (max - min) / count || 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(v);
  return out;
}

const PHONE = "(max-width: 639px)";
const onPhoneChange = (cb: () => void) => {
  const m = window.matchMedia(PHONE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const usePhone = () => useSyncExternalStore(onPhoneChange, () => window.matchMedia(PHONE).matches, () => false);

/** Printed labels keep two decimals, so they match the titles ("$4.30M"). */
const label2 = (n: number) => (Math.abs(n) >= 1e6 ? `${n < 0 ? "−" : ""}$${(Math.abs(n) / 1e6).toFixed(2)}M` : money(n));
const money = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}K` : `$${Math.round(a)}`;
  return n < 0 ? `−${s}` : s;
};
/** Legend labels in ink: the series colours are fine for swatches but too light for text. */
const legendText = (v: unknown) => <span style={{ color: C.ink }}>{String(v)}</span>;
const axisProps = { stroke: C.axis, tick: { fill: C.ink2, fontSize: 12 }, tickLine: false } as const;
const tooltipStyle = {
  isAnimationActive: false,
  separator: ": ",
  contentStyle: { borderRadius: 6, border: "1px solid rgba(0,0,0,.1)", fontSize: 12, color: C.ink, whiteSpace: "normal", maxWidth: 230 },
  labelStyle: { color: C.ink, fontWeight: 600 },
  itemStyle: { color: C.ink },
  cursor: { fill: "rgba(0,0,0,.04)" },
  /** Far enough from the pointer to leave the bar and its label readable. */
  offset: 12,
  allowEscapeViewBox: { x: false, y: true },
  wrapperStyle: { zIndex: 20 },
} as const;

/** Below the axis labels, so the bars, values and labels all stay readable. */
const below = (height: number) => ({ position: { y: height - 2 } });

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
  kind: "total" | "in" | "out" | "won";
  /** Said in the tooltip only, e.g. "5 deals". */
  note?: string;
}

function waterfallRows(data: WaterfallDatum[], from0: number) {
  const out: { name: string; base: number; bar: number; kind: WaterfallDatum["kind"]; value: number }[] = [];
  let run = 0;
  for (const d of data) {
    if (d.kind === "total") {
      run = d.value;
      out.push({ name: d.name, base: from0, bar: d.value - from0, kind: d.kind, value: d.value });
    } else {
      const from = run;
      run += d.value;
      out.push({ name: d.name, base: Math.min(from, run), // The chart library drops a zero-height bar, label and all.
        bar: Math.abs(d.value) || 1, kind: d.kind, value: d.value });
    }
  }
  return out;
}

/** Steps are labelled with their change (signed), totals with their level. On phones the bars run sideways so names fit. */
export function WaterfallChart({ data, label, height = 260, hrefs, axisFrom = 0, emphasis }: { data: WaterfallDatum[]; label: string; /** The step the title names. */ emphasis?: string; height?: number; /** Start the value axis here; say so in the subtitle. */ axisFrom?: number; hrefs?: Record<string, string> }) {
  const router = useRouter();
  // The tooltip would cover the deal table that a click opens.
  const [picked, setPicked] = useState(false);
  const phone = usePhone();
  const rows = waterfallRows(data, axisFrom);
  const ticks = niceTicks(Math.max(...rows.map((r) => r.base + r.bar)), axisFrom, phone ? 3 : 5);
  const scale = { domain: [ticks[0], ticks[ticks.length - 1]] as [number, number], ticks, allowDataOverflow: true };
  const color = (k: string) => (k === "total" ? (axisFrom > 0 ? C.muted : C.slate) : k === "won" ? C.won : k === "in" ? C.up : C.down);
  const text = (r: (typeof rows)[number]) => (r.value === 0 ? "$0" : r.kind === "total" ? label2(r.value) : `${r.value >= 0 ? "+" : "−"}${money(Math.abs(r.value))}`);
  const barLabel = (props: unknown) => {
    const { x, y, width, height: h, index } = props as { x: number; y: number; width: number; height: number; index: number };
    const r = rows[index];
    if (!r) return <g />;
    // A white slash through the foot of a total says its axis does not start at zero.
    const cut = axisFrom > 0 && r.kind === "total";
    return phone ? (
      <g>
        {cut && <path d={`M${x + 8} ${y - 1}l6 ${h + 2}`} stroke="#fff" strokeWidth={4} />}
        <text x={x + width + 4} y={y + h / 2 + 4} fontSize={12} fontWeight={r.name === emphasis ? 700 : 400} fill={C.ink} stroke="#fff" strokeWidth={4} paintOrder="stroke">{text(r)}</text>
      </g>
    ) : (
      <g>
        {cut && <path d={`M${x - 1} ${y + h - 8}l${width + 2} -8`} stroke="#fff" strokeWidth={4} />}
        <text x={x + width / 2} y={y - 5} fontSize={r.name === emphasis ? 14 : 12} fontWeight={r.name === emphasis ? 700 : 400} fill={C.ink} textAnchor="middle" stroke="#fff" strokeWidth={4} paintOrder="stroke">{text(r)}</text>
        {r.value === 0 && <path d={`M${x} ${y}h${width}`} stroke="#9aa3b0" strokeWidth={1} />}
      </g>
    );
  };
  return (
    <Frame label={`${label}. ${rows.map((r) => `${r.name} ${text(r)}`).join(", ")}`} height={phone ? 32 + rows.length * 32 : height}>
      <BarChart data={rows} onMouseLeave={() => setPicked(false)} layout={phone ? "vertical" : "horizontal"} margin={phone ? { top: 0, right: 56, left: 0, bottom: 0 } : { top: 20, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={phone} horizontal={!phone} stroke={C.grid} />
        {phone ? <XAxis type="number" {...axisProps} tickFormatter={money} {...scale} /> : <XAxis dataKey="name" {...axisProps} interval={0} />}
        {phone ? <YAxis type="category" dataKey="name" {...axisProps} width={86} interval={0} /> : <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} {...scale} />}
        <Tooltip {...tooltipStyle} {...(picked ? { active: false } : {})} {...below(phone ? 32 + rows.length * 32 : height)} formatter={(_v, _n, item) => {
            const r = item.payload as (typeof rows)[number];
            const note = data.find((d) => d.name === r.name)?.note;
            const share = r.kind === "total" ? "" : `${Math.round((Math.abs(r.value) / Math.max(1, rows[0].value)) * 100)}% of ${/^[A-Z]{2}/.test(rows[0].name) ? rows[0].name : rows[0].name.toLowerCase()}`;
            return [[text(r), note, share].filter(Boolean).join(" · "), r.kind === "total" ? "Total" : "Change"];
          }} />
        <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} tooltipType="none" />
        <Bar
          dataKey="bar"
          stackId="w"
          radius={2}
          isAnimationActive={false}
          cursor={hrefs ? "pointer" : undefined}
          onClick={(d) => {
            const name = (d as unknown as { name?: string; payload?: { name: string } }).payload?.name ?? (d as unknown as { name?: string }).name;
            if (hrefs && name && hrefs[name]) {
              setPicked(true);
              router.push(hrefs[name]);
            }
          }}
          label={barLabel}
        >
          {rows.map((r) => (
            <Cell key={r.name} fill={color(r.kind)} fillOpacity={emphasis && r.kind === "out" && r.name !== emphasis ? 0.5 : 1} cursor={hrefs?.[r.name] ? "pointer" : "default"} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}

/** Names a line at its right end, so the chart needs no legend. */
const endLabel = (text: string, n: number) =>
  function EndLabel(props: unknown) {
    const { x, y, index } = props as { x: number; y: number; index: number };
    return index === n - 1 ? <text x={x + 8} y={y + 4} fontSize={12} fill={C.ink}>{text}</text> : <g />;
  };

// ---------- payout curve ----------
export function PayoutChart({ data, label, marker }: { data: { attainment: number; totalPay: number; commission: number }[]; label: string; marker?: number }) {
  const rows = data.map((d) => ({ ...d, x: Math.round(d.attainment * 100) }));
  const mx = marker === undefined ? null : Math.round(marker * 100);
  const lo = rows.filter((r) => mx !== null && r.x <= mx).at(-1);
  const hi = rows.find((r) => mx !== null && r.x >= mx);
  const pay = lo && hi && mx !== null ? lo.totalPay + (hi.x === lo.x ? 0 : ((hi.totalPay - lo.totalPay) * (mx - lo.x)) / (hi.x - lo.x)) : null;
  const comm = lo && hi && mx !== null ? lo.commission + (hi.x === lo.x ? 0 : ((hi.commission - lo.commission) * (mx - lo.x)) / (hi.x - lo.x)) : null;
  const payTicks = niceTicks(Math.max(...rows.map((r) => r.totalPay)));
  return (
    <Frame label={label} height={260}>
      <LineChart data={rows} margin={{ top: 24, right: 84, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="x" type="number" domain={[0, 200]} ticks={[0, 25, 50, 75, 100, 125, 150, 175, 200]} {...axisProps} tickFormatter={(v) => `${v}%`} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} domain={[0, payTicks[payTicks.length - 1]]} ticks={payTicks} />
        <Tooltip {...tooltipStyle} position={{ x: 70, y: 28 }} itemSorter={(x) => (x.dataKey === "totalPay" ? 0 : 1)} labelFormatter={(v) => `${v}% attainment`} formatter={(v, n) => [money(Number(v)), String(n)]} />
        <ReferenceLine x={100} stroke={C.ink2} strokeDasharray="3 3" label={{ value: "Quota", position: "insideBottomRight", fontSize: 12, fill: C.ink }} />
        {mx !== null && <ReferenceLine x={mx} stroke={C.accent} label={{ value: `${mx}%: ${pay === null ? "" : money(pay)}`, position: "top", fontSize: 12, fill: C.ink }} />}
        {mx !== null && pay !== null && <ReferenceDot x={mx} y={pay} r={4} fill={C.ink} stroke="#fff" />}
        {mx !== null && mx >= 25 && mx <= 175 && comm !== null && <ReferenceDot x={mx} y={comm} r={4} fill={C.slate} stroke="#fff" label={{ value: money(comm), position: "right", dx: 2, dy: 13, fontSize: 12, fill: C.ink }} />}
        <Line type="linear" dataKey="totalPay" name="Total pay (base + commission)" stroke={C.ink} strokeWidth={2} dot={false} isAnimationActive={false} label={endLabel("Total pay", rows.length)} />
        <Line type="linear" dataKey="commission" name="Commission" stroke={C.slate} strokeWidth={2} dot={false} isAnimationActive={false} label={endLabel("Commission", rows.length)} />
      </LineChart>
    </Frame>
  );
}

// ---------- capacity vs need ----------
export function CapacityChart({ data, label }: { data: { label: string; existing: number; hires: number; needed: number }[]; label: string }) {
  const small = usePhone();
  const ticks = niceTicks(Math.max(...data.map((d) => Math.max(d.existing + d.hires, d.needed))) * 1.12);
  return (
    <Frame label={label} height={240}>
      <ComposedChart data={data} margin={{ top: 20, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} domain={[0, ticks[ticks.length - 1]]} ticks={ticks} />
        <Tooltip
          {...tooltipStyle}
          {...below(240)}
          itemSorter={(x) => ["existing", "hires", "needed"].indexOf(String(x.dataKey))}
          labelFormatter={(l) => {
            const d = data.find((x) => x.label === l);
            if (!d) return String(l);
            const gap = d.existing + d.hires - d.needed;
            return `${l}: ${label2(d.existing + d.hires)} in total, ${money(Math.abs(gap))} ${gap >= 0 ? "over" : "short"}`;
          }}
          formatter={(v, n) => [label2(Number(v)), String(n).startsWith("Quota needed") ? "Quota needed" : String(n)]}
        />
        <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
        <Bar dataKey="existing" legendType="square" name="Today's AEs (after attrition)" stackId="c" fill={C.muted} isAnimationActive={false} />
        <Bar dataKey="hires" legendType="square" name="Planned hires" stackId="c" fill={C.slate} isAnimationActive={false} radius={[2, 2, 0, 0]}
          label={(props: unknown) => {
            const { x, y, width, height: h, index } = props as { x: number; y: number; width: number; height: number; index: number };
            const d = data[index];
            if (!d) return <g />;
            const total = d.existing + d.hires;
            const short = Math.max(0, d.needed - total);
            // The total sits inside the bar; only the shortfall sits above the quota line.
            const line = d.hires > 0 ? y - ((d.needed - total) * h) / d.hires : y;
            // Over the quota line the total sits on top; under it, inside the bar, so the line stays clear.
            const ty = short > 0 ? (h > 20 || d.hires === 0 ? y + 15 : y + h + 15) : y - 6;
            return (
              <g>
                <text x={x + width / 2} y={ty} fontSize={12} fontWeight={600} fill={C.ink} stroke={short > 0 ? "none" : "#fff"} strokeWidth={4} paintOrder="stroke" textAnchor="middle">{label2(total)}{!small && short === 0 && d.hires > 0 && <tspan fontWeight={400}>{`, ${label2(d.hires)} from hires`}</tspan>}</text>
                {short > 1000 && <text x={x + width / 2} y={line - 7} fontSize={12} fontWeight={600} fill="#a32020" textAnchor="middle">{small ? `−${money(short)}` : `${money(short)} short`}</text>}
              </g>
            );
          }}
        />
        <Line dataKey="needed" legendType="plainline" name={`Quota needed, ${label2(data[0]?.needed ?? 0)} a quarter`} stroke={C.ink} strokeWidth={2} strokeOpacity={0} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
        <ReferenceLine y={data[0]?.needed ?? 0} stroke={C.ink} strokeWidth={2} strokeDasharray="5 3" />
      </ComposedChart>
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
  sideways = false,
  max,
  legend = true,
  values = false,
}: {
  data: Record<string, string | number>[];
  keys: { key: string; name: string; color: string }[];
  label: string;
  height?: number;
  /** The averages a title compares: a dashed level per period, named in the chart heading. */
  averages?: { from: string; to: string; y: number; name: string; shade?: boolean }[];
  /** Print each bar's total above it. */
  totals?: boolean;
  /** Run the bars sideways on phones, for long category names. */
  sideways?: boolean;
  /** Same axis top across a row of small charts. */
  max?: number;
  legend?: boolean;
  /** Print each part's value inside it where it fits. */
  values?: boolean;
}) {
  const small = usePhone();
  const phone = small && sideways;
  const sum = (d: Record<string, string | number>) => keys.reduce((a, k) => a + Number(d[k.key] ?? 0), 0);
  // Averages are named in the chart heading, so leave headroom for them.
  const ticks = niceTicks((max ?? Math.max(...data.map(sum))) , 0, phone || max ? 3 : 5);
  const scale = { domain: [0, ticks[ticks.length - 1]] as [number, number], ticks };
  return (
    <Frame label={label} height={height}>
      <BarChart data={data} layout={phone ? "vertical" : "horizontal"} margin={phone ? { top: 0, right: 52, left: 0, bottom: 0 } : { top: 20, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={phone} horizontal={!phone} stroke={C.grid} />
        {phone ? <XAxis type="number" {...axisProps} tickFormatter={money} {...scale} /> : <XAxis dataKey="label" {...axisProps} interval={data.length <= 5 ? 0 : "equidistantPreserveStart"} />}
        {phone ? <YAxis type="category" dataKey="label" {...axisProps} width={92} interval={0} /> : <YAxis {...axisProps} axisLine={false} tickFormatter={money} width={56} {...scale} />}
        <Tooltip {...tooltipStyle} {...below(height)} labelFormatter={(l, p) => (p?.[0] && keys.length === 1 ? `Week of ${l}` : p?.[0] ? `${l} · total ${money(sum(p[0].payload as Record<string, string | number>))}` : String(l))} formatter={(v, n) => [money(Number(v)), String(n)]} />
        {legend && <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" formatter={legendText} />}
        {keys.map((k, i) => (
          <Bar key={k.key} dataKey={k.key} name={k.name} stackId="s" fill={k.color} stroke="#fff" strokeWidth={max ? 0 : 1} minPointSize={(v) => (max && Number(v) > 0 ? 2 : 0)} isAnimationActive={false} radius={i === keys.length - 1 ? [2, 2, 0, 0] : 0}
            label={totals || values ? (props: unknown) => {
              const { x, y, width, height: h, index } = props as { x: number; y: number; width: number; height: number; index: number };
              const v = Number(data[index]?.[k.key] ?? 0);
              const fits = values && !small && v > 0 && width > 40 && h > 16;
              return (
                <g>
                  {fits && <text x={x + width / 2} y={y + h / 2 + 4} fontSize={12} fill={k.color === keys[keys.length - 1].color ? "#fff" : C.ink} textAnchor="middle">{money(v)}</text>}
                  {totals && i === keys.length - 1 && (phone
                    ? <text x={x + width + 4} y={y + h / 2 + 4} fontSize={12} fill={C.ink}>{label2(sum(data[index]))}</text>
                    : <text x={x + width / 2} y={y - 5} fontSize={12} fill={C.ink} textAnchor="middle">{label2(sum(data[index]))}</text>)}
                </g>
              );
            } : undefined}
          />
        ))}
        {averages.map((r) => (
          <ReferenceArea ifOverflow="visible" key={`a-${r.from}`} x1={r.from} x2={r.to} fill={C.strong} fillOpacity={r.shade ? 0.07 : 0} />
        ))}
        {averages.map((r) => (
          <ReferenceLine key={r.from} segment={[{ x: r.from, y: r.y }, { x: r.to, y: r.y }]} stroke={C.ink} strokeWidth={1.5} strokeDasharray="5 3" />
        ))}
      </BarChart>
    </Frame>
  );
}

// ---------- count histogram (e.g. reps per attainment band) ----------
export function CountBars({ data, label, name, color = C.muted, highlight, target }: { data: { label: string; value: number; names?: string[] }[]; label: string; name: string; color?: string; highlight?: string; /** Dashed outline showing where the highlighted bar should reach. */ target?: { value: number; text: string } }) {
  const rows = data.map((d) => ({ ...d, gap: target && d.label === highlight ? Math.max(0, target.value - d.value) : 0 }));
  return (
    <Frame label={label} height={160}>
      <BarChart data={rows} margin={{ top: 20, right: 8, left: 8, bottom: 0 }}>
        <XAxis dataKey="label" {...axisProps} />
        <Tooltip {...tooltipStyle} {...below(160)} formatter={(v, _n, item) => {
            const names = (item.payload as { names?: string[] }).names;
            return [names?.length ? names.join(", ") : "none", `${v} ${Number(v) === 1 ? name.replace(/s$/, "") : name}`];
          }} />
        <Bar dataKey="value" stackId="n" name={name} maxBarSize={120} isAnimationActive={false} label={{ position: "top", fontSize: 14, fontWeight: 600, fill: C.ink }}>
          {data.map((d) => (
            <Cell key={d.label} fill={d.label === highlight ? C.strong : color} />
          ))}
        </Bar>
        {target && (
          <Bar dataKey="gap" stackId="n" maxBarSize={120} fill="transparent" stroke={C.ink2} strokeDasharray="4 3" isAnimationActive={false} tooltipType="none"
            label={(props: unknown) => {
              const { x, y, width, index } = props as { x: number; y: number; width: number; index: number };
              return rows[index]?.gap ? <text x={x + width / 2} y={y - 6} fontSize={12} fill={C.ink} textAnchor="middle">{target.text}</text> : <g />;
            }}
          >
            {rows.map((d) => <Cell key={d.label} strokeOpacity={d.gap ? 1 : 0} />)}
          </Bar>
        )}
      </BarChart>
    </Frame>
  );
}
