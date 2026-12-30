/**
 * Comp plan modeler. Pure functions; every payout returns a "show the math" trace.
 * Plan design follows the mentor's notes: quota as a multiple of OTE, 2x accelerator above 100%,
 * kickers for multi-product and multi-year, rolling (cumulative) quota instead of isolated quarters,
 * and a draw tied to certification + qualified opportunities.
 */
export interface CompInputs {
  ote: number;
  baseShare: number; // share of OTE paid as base salary (0.5 = 50/50)
  quotaMultiple: number;
  acceleratorMultiple: number; // rate above 100% = base rate × this
  rollingAcceleratorMultiple: number; // rate on $ above cumulative quota during the year
  multiProductKicker: number; // extra % of ACV
  multiYearKicker: number; // extra % of total contract value beyond year 1
}

export const DEFAULT_COMP: CompInputs = {
  ote: 270_000,
  baseShare: 0.5,
  quotaMultiple: 4,
  acceleratorMultiple: 2,
  rollingAcceleratorMultiple: 1.5,
  multiProductKicker: 0.02,
  multiYearKicker: 0.03,
};

export interface MathLine {
  label: string;
  formula: string;
  value: number;
}

export function planBasics(c: CompInputs) {
  const variable = c.ote * (1 - c.baseShare);
  const quota = c.ote * c.quotaMultiple;
  const baseRate = variable / quota;
  return { variable, base: c.ote - variable, quota, baseRate, accelRate: baseRate * c.acceleratorMultiple };
}

/** Annual commission at a given attainment (1 = 100%). */
export function payoutAt(c: CompInputs, attainment: number): { commission: number; math: MathLine[] } {
  const { quota, baseRate, accelRate } = planBasics(c);
  const booked = attainment * quota;
  const upTo = Math.min(booked, quota);
  const over = Math.max(0, booked - quota);
  const math: MathLine[] = [
    { label: "Bookings", formula: `${(attainment * 100).toFixed(0)}% × ${fmt(quota)} quota`, value: booked },
    { label: "Up to quota", formula: `${fmt(upTo)} × ${(baseRate * 100).toFixed(2)}% base`, value: upTo * baseRate },
  ];
  if (over > 0) math.push({ label: "Above quota", formula: `${fmt(over)} × ${(accelRate * 100).toFixed(2)}% (${c.acceleratorMultiple}x)`, value: over * accelRate });
  const commission = upTo * baseRate + over * accelRate;
  math.push({ label: "Total commission", formula: "", value: commission });
  return { commission, math };
}

export function payoutCurve(c: CompInputs) {
  const { base } = planBasics(c);
  return Array.from({ length: 21 }, (_, k) => {
    const att = k * 0.1;
    const { commission } = payoutAt(c, att);
    return { attainment: att, commission, totalPay: base + commission };
  });
}

/** One deal with kickers: base commission + multi-product kicker on ACV + multi-year kicker on out-year TCV. */
export function dealPayout(c: CompInputs, acv: number, years: number, multiProduct: boolean) {
  const { baseRate } = planBasics(c);
  const math: MathLine[] = [{ label: "Base commission", formula: `${fmt(acv)} ACV × ${(baseRate * 100).toFixed(2)}%`, value: acv * baseRate }];
  if (multiProduct) math.push({ label: "Multi-product kicker", formula: `${fmt(acv)} × ${(c.multiProductKicker * 100).toFixed(0)}%`, value: acv * c.multiProductKicker });
  if (years > 1) {
    const outYears = acv * (years - 1);
    math.push({ label: "Multi-year kicker", formula: `${fmt(outYears)} out-year TCV × ${(c.multiYearKicker * 100).toFixed(0)}%`, value: outYears * c.multiYearKicker });
  }
  return { total: math.reduce((a, l) => a + l.value, 0), math };
}

export interface QuarterPayout {
  quarter: string;
  booked: number;
  quarterly: number;
  rolling: number;
}

/**
 * Same bookings, two plan designs. Quarterly: each quarter stands alone, $ above that quarter's quota earn the accelerator.
 * Rolling: $ earn the accelerator only once cumulative bookings pass cumulative quota, so pushing a deal into the next
 * quarter earns nothing extra.
 */
export function rollingVsQuarterly(c: CompInputs, bookings: number[]): { rows: QuarterPayout[]; quarterlyTotal: number; rollingTotal: number; math: MathLine[] } {
  const { quota, baseRate } = planBasics(c);
  const qQuota = quota / 4;
  const accel = baseRate * c.rollingAcceleratorMultiple;
  let cumBooked = 0;
  const rows = bookings.map((b, k) => {
    const quarterly = Math.min(b, qQuota) * baseRate + Math.max(0, b - qQuota) * accel;
    const cumQuota = qQuota * (k + 1);
    const before = cumBooked;
    cumBooked += b;
    const aboveCum = Math.max(0, cumBooked - Math.max(cumQuota, before));
    const rolling = (b - aboveCum) * baseRate + aboveCum * accel;
    return { quarter: `Q${k + 1}`, booked: b, quarterly, rolling };
  });
  const quarterlyTotal = rows.reduce((a, r) => a + r.quarterly, 0);
  const rollingTotal = rows.reduce((a, r) => a + r.rolling, 0);
  return {
    rows,
    quarterlyTotal,
    rollingTotal,
    math: [
      { label: "Quarterly quota", formula: `${fmt(quota)} ÷ 4`, value: qQuota },
      { label: "Base rate", formula: "variable ÷ annual quota", value: baseRate },
      { label: "In-year accelerator rate", formula: `base × ${c.rollingAcceleratorMultiple}`, value: accel },
      { label: "Difference (quarterly − rolling)", formula: "extra paid for the same bookings", value: quarterlyTotal - rollingTotal },
    ],
  };
}

/** Months 1–3 draw. Unconditional pays the monthly variable regardless; conditional ties it to certification and SQOs. */
export function drawSchedule(c: CompInputs, certified: boolean, sqos: number, sqoTarget: number) {
  const monthlyVar = (c.ote * (1 - c.baseShare)) / 12;
  const pool = monthlyVar * 1.5; // months 2 (full) and 3 (half), as in the mentor's example
  const perSqo = pool / Math.max(1, sqoTarget);
  const paidSqos = Math.min(sqos, sqoTarget);
  const conditional = (certified ? monthlyVar : 0) + perSqo * paidSqos;
  const unconditional = monthlyVar * 2.5;
  return {
    unconditional,
    conditional,
    math: [
      { label: "Month 1 (certification)", formula: certified ? "certified by sales management" : "not certified: $0", value: certified ? monthlyVar : 0 },
      { label: "Months 2–3 pool", formula: "1.5 × monthly variable", value: pool },
      { label: "Paid per qualified opp", formula: `pool ÷ ${sqoTarget} target SQOs`, value: perSqo },
      { label: "SQOs paid", formula: `${paidSqos} of ${sqoTarget} target SQOs`, value: paidSqos },
      { label: "Conditional draw", formula: `${certified ? `month 1 ($${Math.round(monthlyVar).toLocaleString("en-US")}) + ` : "no month 1; "}${paidSqos} SQOs × $${Math.round(perSqo).toLocaleString("en-US")}`, value: conditional },
    ] as MathLine[],
  };
}

export interface DrawMonth {
  month: number;
  draw: number;
  earned: number;
  paidRecoverable: number;
  balance: number; // unrecovered draw carried forward (recoverable plan)
  paidNonRecoverable: number;
}

/**
 * Months 1–6 for a new AE with a draw in months 1–3. Earned commission follows the ramp (bookings as a share of
 * monthly quota). Recoverable: the AE gets max(draw, earned) while the draw runs; any draw above earned commission
 * is a balance paid back out of later commission. Non-recoverable: the AE keeps the difference.
 */
export function recoverableDraw(c: CompInputs, rampShare = [0, 0, 0.25, 0.5, 0.75, 1], drawShare = [1, 1, 0.5]) {
  const drawMonths = drawShare.length;
  const { quota, baseRate } = planBasics(c);
  const monthlyVar = (c.ote * (1 - c.baseShare)) / 12;
  let balance = 0;
  const rows: DrawMonth[] = rampShare.map((share, k) => {
    const earned = (quota / 12) * share * baseRate;
    const draw = k < drawMonths ? monthlyVar * drawShare[k] : 0;
    let paidRecoverable: number;
    if (k < drawMonths) {
      paidRecoverable = Math.max(draw, earned);
      balance += Math.max(0, draw - earned);
    } else {
      const recover = Math.min(balance, earned);
      balance -= recover;
      paidRecoverable = earned - recover;
    }
    const paidNonRecoverable = k < drawMonths ? Math.max(draw, earned) : earned;
    return { month: k + 1, draw, earned, paidRecoverable, balance, paidNonRecoverable };
  });
  return {
    rows,
    totalRecoverable: rows.reduce((a, r) => a + r.paidRecoverable, 0),
    totalNonRecoverable: rows.reduce((a, r) => a + r.paidNonRecoverable, 0),
    unrecovered: balance,
  };
}

export interface Guardrail {
  label: string;
  ok: boolean;
  detail: string;
}

export function guardrails(c: CompInputs, costOfSales: number): Guardrail[] {
  const { baseRate, accelRate } = planBasics(c);
  return [
    { label: "Quota-to-OTE ratio between 4x and 6x", ok: c.quotaMultiple >= 4 && c.quotaMultiple <= 6, detail: `${+c.quotaMultiple.toFixed(2)}x` },
    { label: "Accelerator ≤ 3x base rate", ok: c.acceleratorMultiple <= 3, detail: `${+(accelRate / baseRate).toFixed(2)}x` },
    { label: "Variable cost of sales ≤ 15% of new ARR", ok: costOfSales <= 0.15, detail: `${(costOfSales * 100).toFixed(1)}%` },
    { label: "Pay mix between 40/60 and 60/40", ok: c.baseShare >= 0.4 && c.baseShare <= 0.6, detail: `${Math.round(c.baseShare * 100)}/${Math.round((1 - c.baseShare) * 100)}` },
  ];
}

function fmt(n: number) {
  return n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : `$${Math.round(n / 1000)}K`;
}

/** One quota-carrying seat in the FY27 team: a full-year AE, or a hire who only carries part of a year. */
export interface Seat { ote: number; /** Share of a full-year quota carried in FY27. */ share: number; /** Attainment against the team average, from FY26. */ index: number; hire: boolean }

/**
 * Commission if the FY27 team books the same dollars under a design. Sales are fixed on today's 4x quota
 * (team attainment `att`), so two designs are compared on the same results, not on the same percentage.
 */
export function fy27Commission(c: CompInputs, seats: Seat[], att: number) {
  const rows = seats.map((s) => {
    const sold = att * s.index * planBasics({ ...DEFAULT_COMP, ote: s.ote }).quota * s.share;
    const design = { ...c, ote: s.ote };
    const reach = sold / (planBasics(design).quota * s.share || 1);
    return { sold, reach, hire: s.hire, commission: payoutAt(design, reach).commission * s.share };
  });
  const add = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  return { arr: add((r) => r.sold), commission: add((r) => r.commission), hires: add((r) => (r.hire ? r.commission : 0)), atQuota: rows.filter((r) => r.reach >= 0.995).length };
}
