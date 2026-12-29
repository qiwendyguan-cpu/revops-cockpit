/**
 * Parses the RevOps workbook (data/revops_dataset.xlsx) into typed records.
 * Pure: takes the file bytes, so it runs in Next.js and in plain Node scripts alike.
 * To move off Excel later (Google Sheets, Salesforce), replace this parser and keep the types.
 */
import * as XLSX from "xlsx";

export type Segment = "SMB" | "MM" | "ENT";
export type Source = "Inbound" | "Outbound" | "Partner" | "Expansion";

export interface Account {
  accountId: string;
  accountName: string;
  type: "Customer" | "Prospect" | "Partner" | "Competitor";
  segment: Segment;
  industry: string;
  employees: number;
  region: string;
  crm: string;
  recentFunding: boolean;
  recentLayoffs: boolean;
  icpScore: number;
  icpGrade: "A" | "B" | "C";
  ownerId: string | null;
  customerSince: string | null;
  currentArr: number;
  primaryUseCase: string | null;
  /** Products the customer owns (customers only). */
  productsOwned: string[];
  /** The next product the account is most likely to buy. */
  productInterest: string | null;
}

export interface Lead {
  leadId: string;
  createdDate: string;
  contactName: string;
  title: string;
  accountId: string;
  accountName: string;
  segment: Segment;
  source: Exclude<Source, "Expansion">;
  sourceDetail: string;
  sdrId: string | null;
  status: string;
  disqualifyReason: string | null;
  oppId: string | null;
}

export const MEDDPICC_FIELDS = [
  "Metrics",
  "Economic Buyer",
  "Decision Criteria",
  "Decision Process",
  "Paper Process",
  "Identify Pain",
  "Champion",
  "Competition",
] as const;
export type MeddpiccField = (typeof MEDDPICC_FIELDS)[number];

export interface Opportunity {
  oppId: string;
  accountId: string;
  accountName: string;
  segment: Segment;
  type: "New Logo" | "Expansion";
  source: Source;
  sourceDetail: string;
  useCase: string;
  ownerId: string;
  ownerName: string;
  sdrId: string | null;
  createdDate: string;
  sqoDate: string | null;
  closeDate: string;
  stage: string;
  isSqo: boolean;
  isClosed: boolean;
  isWon: boolean;
  amount: number;
  amountSource: string;
  forecastCategory: string;
  lossReason: string | null;
  /** For lost SQOs: the stage the deal had reached when it was lost. */
  lostAtStage: string | null;
  competitor: string | null;
  icpScore: number;
  /** Date the deal entered its current stage (open SQOs only). */
  stageEnteredDate: string | null;
  /** How many times the close date has been pushed out. */
  closeDatePushes: number;
  /** Values one week before the snapshot (null if the deal didn't exist yet). */
  prev: { stage: string; amount: number; closeDate: string; forecastCategory: string } | null;
  meddpicc: Record<MeddpiccField, string | null>;
}

export interface Rep {
  repId: string;
  repName: string;
  role: "AE" | "SDR" | "AM";
  segment: string;
  hireDate: string;
  manager: string;
  ote: number;
  annualQuota: number | null;
  quotaUnit: string;
}

export interface Quota {
  repId: string;
  repName: string;
  role: "AE" | "AM";
  segment: string;
  quarter: string;
  annualQuota: number;
  rampPct: number;
  quota: number;
}

export interface GlossaryTerm {
  term: string;
  definition: string;
}

/** Trailing-12-month customer cohort (Retention sheet). */
export interface RetentionRow {
  accountId: string;
  accountName: string;
  segment: Segment;
  status: "Active" | "Churned";
  customerSince: string | null;
  arrStart: number;
  expansionArr: number;
  contractionArr: number;
  churnedArr: number;
  arrNow: number;
  contractionDate: string | null;
  churnDate: string | null;
  renewalDate: string | null;
  healthScore: number | null;
}

/** Quarterly sales & marketing spend (Spend sheet). */
export interface SpendRow {
  quarter: string;
  salesSpend: number;
  marketingSpend: number;
  totalSmSpend: number;
  note: string;
}

/** Product catalog: list ARR per product per segment (Products sheet). */
export interface ProductRow {
  product: string;
  segment: Segment;
  listArr: number;
  description: string;
}

/** Logged sales activity per rep per week (Activities sheet). */
export interface ActivityRow {
  weekStart: string;
  repId: string;
  repName: string;
  role: "AE" | "SDR" | "AM";
  segment: string;
  calls: number;
  emails: number;
  meetingsBooked: number;
  meetingsHeld: number;
}

/** Closed-won new-logo deal from handoff to go-live (Onboarding sheet). */
export interface OnboardingRow {
  oppId: string;
  accountId: string;
  accountName: string;
  segment: Segment;
  aeId: string;
  amId: string;
  useCase: string;
  product: string;
  arr: number;
  closeDate: string;
  handoffComplete: boolean;
  kickoffDate: string | null;
  goLiveDate: string | null;
  status: "Live" | "In onboarding" | "Stalled" | "Awaiting kickoff";
  daysToGoLive: number | null;
  targetDays: number;
  blocker: string | null;
}

export interface Dataset {
  products: ProductRow[];
  activities: ActivityRow[];
  onboarding: OnboardingRow[];
  retention: RetentionRow[];
  spend: SpendRow[];
  accounts: Account[];
  leads: Lead[];
  opportunities: Opportunity[];
  reps: Rep[];
  quotas: Quota[];
  glossary: GlossaryTerm[];
}

type Row = Record<string, unknown>;

/** Excel serial day number -> "YYYY-MM-DD" (timezone-safe). */
function excelDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000).toISOString().slice(0, 10);
  }
  return String(v).slice(0, 10);
}
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0));
const bool = (v: unknown): boolean => v === true || v === "TRUE" || v === "Yes";

function sheet(wb: XLSX.WorkBook, name: string): Row[] {
  const ws = wb.Sheets[name];
  if (!ws) throw new Error(`Workbook is missing sheet "${name}"`);
  return XLSX.utils.sheet_to_json<Row>(ws, { defval: null, raw: true });
}

const meddpiccKey = (f: MeddpiccField) => "meddpicc_" + f.toLowerCase().replace(/ /g, "_");

export function parseWorkbook(bytes: Uint8Array | Buffer): Dataset {
  const wb = XLSX.read(bytes, { type: "buffer", cellDates: false });

  const accounts: Account[] = sheet(wb, "Accounts").map((r) => ({
    accountId: str(r.account_id),
    accountName: str(r.account_name),
    type: str(r.type) as Account["type"],
    segment: str(r.segment) as Segment,
    industry: str(r.industry),
    employees: num(r.employees),
    region: str(r.region),
    crm: str(r.crm),
    recentFunding: bool(r.recent_funding),
    recentLayoffs: bool(r.recent_layoffs),
    icpScore: num(r.icp_score),
    icpGrade: str(r.icp_grade) as Account["icpGrade"],
    ownerId: strOrNull(r.owner_id),
    customerSince: excelDate(r.customer_since),
    currentArr: num(r.current_arr),
    primaryUseCase: strOrNull(r.primary_use_case),
    productsOwned: r.products_owned ? str(r.products_owned).split("; ") : [],
    productInterest: strOrNull(r.product_interest),
  }));

  const leads: Lead[] = sheet(wb, "Leads").map((r) => ({
    leadId: str(r.lead_id),
    createdDate: excelDate(r.created_date)!,
    contactName: str(r.contact_name),
    title: str(r.title),
    accountId: str(r.account_id),
    accountName: str(r.account_name),
    segment: str(r.segment) as Segment,
    source: str(r.source) as Lead["source"],
    sourceDetail: str(r.source_detail),
    sdrId: strOrNull(r.sdr_id),
    status: str(r.status),
    disqualifyReason: strOrNull(r.disqualify_reason),
    oppId: strOrNull(r.opp_id),
  }));

  const opportunities: Opportunity[] = sheet(wb, "Opportunities").map((r) => ({
    oppId: str(r.opp_id),
    accountId: str(r.account_id),
    accountName: str(r.account_name),
    segment: str(r.segment) as Segment,
    type: str(r.type) as Opportunity["type"],
    source: str(r.source) as Source,
    sourceDetail: str(r.source_detail),
    useCase: str(r.use_case),
    ownerId: str(r.owner_id),
    ownerName: str(r.owner_name),
    sdrId: strOrNull(r.sdr_id),
    createdDate: excelDate(r.created_date)!,
    sqoDate: excelDate(r.sqo_date),
    closeDate: excelDate(r.close_date)!,
    stage: str(r.stage),
    isSqo: bool(r.is_sqo),
    isClosed: bool(r.is_closed),
    isWon: bool(r.is_won),
    amount: num(r.amount),
    amountSource: str(r.amount_source),
    forecastCategory: str(r.forecast_category),
    lossReason: strOrNull(r.loss_reason),
    lostAtStage: strOrNull(r.lost_at_stage),
    competitor: strOrNull(r.competitor),
    icpScore: num(r.icp_score),
    stageEnteredDate: excelDate(r.stage_entered_date),
    closeDatePushes: num(r.close_date_pushes),
    prev: r.prev_stage
      ? {
          stage: str(r.prev_stage),
          amount: num(r.prev_amount),
          closeDate: excelDate(r.prev_close_date)!,
          forecastCategory: str(r.prev_forecast_category),
        }
      : null,
    meddpicc: Object.fromEntries(
      MEDDPICC_FIELDS.map((f) => [f, strOrNull(r[meddpiccKey(f)])]),
    ) as Record<MeddpiccField, string | null>,
  }));

  const reps: Rep[] = sheet(wb, "Reps").map((r) => ({
    repId: str(r.rep_id),
    repName: str(r.rep_name),
    role: str(r.role) as Rep["role"],
    segment: str(r.segment),
    hireDate: excelDate(r.hire_date)!,
    manager: str(r.manager),
    ote: num(r.ote),
    annualQuota: r.annual_quota === null ? null : num(r.annual_quota),
    quotaUnit: str(r.quota_unit),
  }));

  const quotas: Quota[] = sheet(wb, "Quotas").map((r) => ({
    repId: str(r.rep_id),
    repName: str(r.rep_name),
    role: str(r.role) as Quota["role"],
    segment: str(r.segment),
    quarter: str(r.quarter),
    annualQuota: num(r.annual_quota),
    rampPct: num(r.ramp_pct),
    quota: num(r.quota),
  }));

  const glossary: GlossaryTerm[] = sheet(wb, "Glossary").map((r) => ({
    term: str(r.term),
    definition: str(r.definition),
  }));

  const retention: RetentionRow[] = sheet(wb, "Retention").map((r) => ({
    accountId: str(r.account_id),
    accountName: str(r.account_name),
    segment: str(r.segment) as Segment,
    status: str(r.status) as RetentionRow["status"],
    customerSince: excelDate(r.customer_since),
    arrStart: num(r.arr_start),
    expansionArr: num(r.expansion_arr),
    contractionArr: num(r.contraction_arr),
    churnedArr: num(r.churned_arr),
    arrNow: num(r.arr_now),
    contractionDate: excelDate(r.contraction_date),
    churnDate: excelDate(r.churn_date),
    renewalDate: excelDate(r.renewal_date),
    healthScore: r.health_score === null || r.health_score === undefined || r.health_score === "" ? null : num(r.health_score),
  }));

  const spend: SpendRow[] = sheet(wb, "Spend").map((r) => ({
    quarter: str(r.quarter),
    salesSpend: num(r.sales_spend),
    marketingSpend: num(r.marketing_spend),
    totalSmSpend: num(r.total_sm_spend),
    note: str(r.note),
  }));

  const products: ProductRow[] = sheet(wb, "Products").map((r) => ({
    product: str(r.product),
    segment: str(r.segment) as Segment,
    listArr: num(r.list_arr),
    description: str(r.description),
  }));

  const activities: ActivityRow[] = sheet(wb, "Activities").map((r) => ({
    weekStart: excelDate(r.week_start)!,
    repId: str(r.rep_id),
    repName: str(r.rep_name),
    role: str(r.role) as ActivityRow["role"],
    segment: str(r.segment),
    calls: num(r.calls),
    emails: num(r.emails),
    meetingsBooked: num(r.meetings_booked),
    meetingsHeld: num(r.meetings_held),
  }));

  const onboarding: OnboardingRow[] = sheet(wb, "Onboarding").map((r) => ({
    oppId: str(r.opp_id),
    accountId: str(r.account_id),
    accountName: str(r.account_name),
    segment: str(r.segment) as Segment,
    aeId: str(r.ae_id),
    amId: str(r.am_id),
    useCase: str(r.use_case),
    product: str(r.product),
    arr: num(r.arr),
    closeDate: excelDate(r.close_date)!,
    handoffComplete: bool(r.handoff_complete),
    kickoffDate: excelDate(r.kickoff_date),
    goLiveDate: excelDate(r.go_live_date),
    status: str(r.status) as OnboardingRow["status"],
    daysToGoLive: r.days_to_go_live === null || r.days_to_go_live === undefined || r.days_to_go_live === "" ? null : num(r.days_to_go_live),
    targetDays: num(r.target_days),
    blocker: strOrNull(r.blocker),
  }));

  return { accounts, leads, opportunities, reps, quotas, glossary, retention, spend, products, activities, onboarding };
}
