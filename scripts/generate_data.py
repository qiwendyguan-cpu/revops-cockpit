"""
Seeded synthetic GTM dataset for the RevOps Cockpit project.

Fictional company: "Fieldline", a B2B data-infrastructure SaaS at ~$10M ARR planning for $20M.
Snapshot date: 2026-11-13 (week 7 of Q4 FY2026; fiscal year = calendar year).

Run:  /usr/bin/python3 scripts/generate_data.py
Out:  data/revops_dataset.xlsx  (+ prints a planted-problem check report)

Same SEED -> identical workbook every run.
"""
import random
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

SEED = 42
rng = random.Random(SEED)

SNAPSHOT = date(2026, 11, 13)
WINDOW_START = date(2025, 11, 1)
OUT = Path(__file__).resolve().parent.parent / "data" / "revops_dataset.xlsx"

# --------------------------------------------------------------------------------------
# Assumptions (also written to the Assumptions sheet)
# --------------------------------------------------------------------------------------
SEGMENTS = ["SMB", "MM", "ENT"]
ACV = {"SMB": 24_000, "MM": 60_000, "ENT": 140_000}                # priced for well-funded tech buyers
DEFAULT_VALUE = {"SMB": 18_000, "MM": 42_000, "ENT": 95_000}   # haircut value for early-stage deals
CYCLE_DAYS = {"SMB": 30, "MM": 60, "ENT": 120}
OTE = {"SMB": 160_000, "MM": 270_000, "ENT": 340_000}               # SF market rates, 50/50 split
QUOTA_MULT = 4                                                   # quota = 4x OTE (earlier-stage company; planner can test 4-6x)
SQL_TO_SQO = 0.50
WIN_RATE = {"SMB": 0.27, "MM": 0.25, "ENT": 0.21}
PARTNER_WIN = 0.42
PARTNER_CYCLE_FACTOR = 0.8
BUDDY_SQL_TO_SQO = 0.85
BUDDY_WIN = 0.10
STAGE_PROB = {"0 - SQL": 0.05, "1 - Qualified": 0.10, "2 - Demo": 0.25,
              "3 - Validation/POC": 0.50, "4 - Proposal/Negotiation": 0.75}
TARGET_ARR = 10_000_000

# Ramp: share of full monthly quota by month-of-tenure
RAMP = {"SMB": [0, 0, 0.5], "MM": [0, 0, 0.5], "ENT": [0, 0, 0, 0.5]}

INDUSTRIES = {  # industry: ICP fit points
    "Fintech": 25, "E-commerce": 22, "B2B SaaS": 22, "Healthtech": 15, "Media": 12,
    "Logistics": 10, "Manufacturing": 6, "Government": 0, "Education": 4,
}
CRMS = {"Salesforce": 15, "HubSpot": 15, "Dynamics": 5, "Attio": 0, "Freshworks": 0, "None": -5}
REGIONS = ["NA-West", "NA-East", "NA-Central", "EMEA"]
USE_CASES = ["Real-time analytics", "Database migration", "Operational sync", "AI/ML feature pipelines"]
PARTNERS = ["Cloud Marketplace", "Data Warehouse Alliance", "SI / Consultancy", "Referral Partner"]
INBOUND_DETAIL = ["Demo request", "Free trial signup", "Webinar", "Content download", "Pricing page chat"]
OUTBOUND_DETAIL = ["SDR sequence", "SDR cold call", "AE outbound", "Event follow-up"]
LOSS_REASONS = ["Lost to competitor", "No budget", "No decision / stalled", "Built in-house",
                "Timing", "Missing feature"]
DQ_REASONS = ["Not ICP", "No pain identified", "Student / researcher", "Existing contract elsewhere",
              "Duplicate"]
COMPETITORS = ["Competitor A", "Competitor B", "In-house build", "None identified"]
JUNK_VALUES = ["N/A", "n/a", "z", "tbd", "TBD", "-", "asdf", ".", "x", "?"]

FIRST = ["Alex", "Sam", "Jamie", "Taylor", "Morgan", "Casey", "Riley", "Avery", "Quinn", "Drew",
         "Lena", "Omar", "Grace", "Ivan", "Nadia", "Theo", "Mei", "Raj", "Elena", "Kofi",
         "Sara", "Ben", "Yuki", "Luis", "Hana", "Noah", "Zara", "Eli", "Ana", "Victor"]
LAST = ["Nguyen", "Garcia", "Smith", "Patel", "Kim", "Johnson", "Lopez", "Brown", "Singh", "Chen",
        "Miller", "Davis", "Wilson", "Moore", "Clark", "Lewis", "Walker", "Young", "Hall", "Allen",
        "Wright", "Scott", "Green", "Baker", "Adams", "Nelson", "Hill", "Campbell", "Ito", "Rossi"]
TITLES = {"SMB": ["Founder", "CTO", "Head of Engineering", "Lead Data Engineer"],
          "MM": ["Director of Data", "VP Engineering", "Data Engineering Manager", "Analytics Lead"],
          "ENT": ["VP Data Platform", "Director, Data Infrastructure", "Principal Engineer",
                  "Head of Analytics Engineering", "CIO"]}
NAME_A = ["Bright", "North", "Blue", "Iron", "Silver", "Clear", "Swift", "Cedar", "Harbor", "Summit",
          "Copper", "Lumen", "Pine", "Atlas", "Nova", "Ember", "Quartz", "Willow", "Echo", "Granite",
          "Maple", "Orbit", "Prairie", "Signal", "Tidal", "Vector", "Zenith", "Coral", "Falcon", "Meadow"]
NAME_B = ["wave", "path", "stone", "field", "point", "line", "bridge", "works", "loop", "gate",
          "leaf", "peak", "forge", "scale", "beam", "shift", "craft", "spring", "mark", "dock"]
NAME_C = ["Labs", "Inc", "Health", "Pay", "Commerce", "Systems", "Group", "AI", "Logistics", "Media",
          "Bank", "Cloud", "Data", "Retail", "Analytics"]

# --------------------------------------------------------------------------------------
# Team
# --------------------------------------------------------------------------------------
REPS = [
    # id, name, role, segment, hire date, manager
    ("A01", "Maya Chen", "AE", "SMB", date(2024, 3, 4), "M-SMB"),
    ("A02", "Jordan Ellis", "AE", "SMB", date(2025, 1, 13), "M-SMB"),
    ("A03", "Priya Raman", "AE", "SMB", date(2025, 6, 2), "M-SMB"),
    ("A04", "Marcus Reed", "AE", "MM", date(2023, 9, 11), "M-MM"),
    ("A05", "Sofia Alvarez", "AE", "MM", date(2024, 7, 8), "M-MM"),
    ("A06", "Tyler Brooks", "AE", "MM", date(2025, 2, 3), "M-MM"),
    ("A07", "Hannah Okafor", "AE", "MM", date(2026, 2, 9), "M-MM"),
    ("A08", "Daniel Kim", "AE", "ENT", date(2023, 5, 15), "M-ENT"),
    ("A09", "Rachel Novak", "AE", "ENT", date(2024, 10, 7), "M-ENT"),
    ("A10", "Owen Patel", "AE", "ENT", date(2026, 8, 31), "M-ENT"),
    ("S01", "Leo Martins", "SDR", "SMB/MM", date(2025, 4, 7), "M-SDR"),
    ("S02", "Chris Dunn", "SDR", "MM", date(2024, 11, 4), "M-SDR"),
    ("S03", "Ava Lindqvist", "SDR", "ENT", date(2025, 3, 3), "M-SDR"),
    ("S04", "Ken Watanabe", "SDR", "SMB/MM/ENT", date(2026, 1, 12), "M-SDR"),
    ("M01", "Fatima Hassan", "AM", "SMB/MM", date(2024, 2, 5), "M-CS"),
    ("M02", "Ryan O'Neill", "AM", "ENT", date(2023, 11, 6), "M-CS"),
]
REP = {r[0]: r for r in REPS}
AES = {s: [r[0] for r in REPS if r[2] == "AE" and r[3] == s] for s in SEGMENTS}
BUDDY_AE, BUDDY_SDR = "A06", "S02"
RAMPING_AE = "A10"
JUNK_REPS = {"A02", "A05", "A09"}
LOW_FIT_BOOK_AE = "A03"
SDR_FOR = {"SMB": ["S01", "S04"], "MM": ["S01", "S02", "S04"], "ENT": ["S03", "S04"]}
AM_FOR = {"SMB": "M01", "MM": "M01", "ENT": "M02"}
AM_QUOTA = {"M01": 1_300_000, "M02": 1_600_000}
AM_OTE = {"M01": 190_000, "M02": 220_000}
SDR_OTE = 105_000


def d_rand(a, b):
    return a + timedelta(days=rng.randint(0, max(0, (b - a).days)))


def quarter_of(d):
    return f"Q{(d.month - 1) // 3 + 1} FY{d.year}"


def months_between(a, b):
    return (b.year - a.year) * 12 + (b.month - a.month)


# --------------------------------------------------------------------------------------
# Quotas (monthly, ramp applied, rolled to quarters)
# --------------------------------------------------------------------------------------
QUARTERS = [(2026, 1), (2026, 2), (2026, 3), (2026, 4), (2027, 1)]


def quota_rows():
    rows = []
    for rid, name, role, seg, hire, _ in REPS:
        if role == "AE":
            annual = OTE[seg] * QUOTA_MULT
            ramp = RAMP[seg]
        elif role == "AM":
            annual = AM_QUOTA[rid]
            ramp = [0, 0.5]
        else:
            continue
        for y, q in QUARTERS:
            total, ramp_pcts = 0.0, []
            for m in range((q - 1) * 3 + 1, q * 3 + 1):
                month_start = date(y, m, 1)
                if month_start < date(hire.year, hire.month, 1):
                    pct = 0.0
                else:
                    tenure = months_between(hire, month_start)  # 0 = hire month
                    pct = ramp[tenure] if tenure < len(ramp) else 1.0
                ramp_pcts.append(pct)
                total += annual / 12 * pct
            rows.append({"rep_id": rid, "rep_name": name, "role": role, "segment": seg,
                         "quarter": f"Q{q} FY{y}", "annual_quota": annual,
                         "ramp_pct": round(sum(ramp_pcts) / 3, 3), "quota": round(total)})
    return rows


# --------------------------------------------------------------------------------------
# Accounts
# --------------------------------------------------------------------------------------
def company_name(used):
    while True:
        n = f"{rng.choice(NAME_A)}{rng.choice(NAME_B)} {rng.choice(NAME_C)}"
        if n not in used:
            used.add(n)
            return n


def icp_score(acc):
    s = 20 + INDUSTRIES[acc["industry"]] + CRMS[acc["crm"]]
    emp = acc["employees"]
    s += 15 if 100 <= emp <= 5000 else (8 if emp > 5000 else 0)
    s += 10 if acc["recent_funding"] == "Yes" else 0
    s -= 15 if acc["recent_layoffs"] == "Yes" else 0
    s += rng.randint(-5, 5)
    return max(0, min(100, s))


def true_fit(acc):
    """What actually drives wins, which the ICP score only approximates.

    Uses a hidden attribute (data-team maturity) that no scoring model can see, weights industry and
    funding differently from the ICP formula, and ignores CRM and company size. It draws from its own
    RNG keyed by account id, so the main random stream (and so every other field) is unchanged.
    The territory page's win-rate-by-tier table is therefore a real test of the ICP weights.
    """
    r = random.Random(f"true-fit-{acc['account_id']}")
    maturity = r.choices([0, 12, 24], weights=[35, 40, 25])[0]  # hidden: no data team / small / strong
    s = 20 + 0.6 * INDUSTRIES[acc["industry"]] + maturity
    s += 6 if acc["recent_funding"] == "Yes" else 0
    s -= 10 if acc["recent_layoffs"] == "Yes" else 0
    return s + r.randint(-8, 8)


def make_accounts():
    used, accounts = set(), []
    plan = ([("Customer", "SMB")] * 90 + [("Customer", "MM")] * 80 + [("Customer", "ENT")] * 30 +
            [("Prospect", "SMB")] * 150 + [("Prospect", "MM")] * 140 + [("Prospect", "ENT")] * 95 +
            [("Partner", None)] * 10 + [("Competitor", None)] * 5)
    for i, (typ, seg) in enumerate(plan, start=1):
        seg = seg or rng.choice(SEGMENTS)
        emp = {"SMB": rng.randint(15, 199), "MM": rng.randint(200, 1999),
               "ENT": rng.randint(2000, 40000)}[seg]
        acc = {
            "account_id": f"ACC-{i:04d}", "account_name": company_name(used), "type": typ,
            "segment": seg, "industry": rng.choices(list(INDUSTRIES), weights=[14, 13, 16, 9, 7, 8, 6, 3, 4])[0],
            "employees": emp, "region": rng.choice(REGIONS),
            "crm": rng.choices(list(CRMS), weights=[40, 30, 8, 5, 5, 12])[0],
            "recent_funding": "Yes" if rng.random() < 0.18 else "No",
            "recent_layoffs": "Yes" if rng.random() < 0.08 else "No",
            "owner_id": None, "customer_since": None, "current_arr": 0,
        }
        acc["icp_score"] = icp_score(acc)
        accounts.append(acc)
    # Book of business: prospects -> AE in segment (round robin). A03 gets a low-fit book.
    for seg in SEGMENTS:
        pros = sorted([a for a in accounts if a["type"] == "Prospect" and a["segment"] == seg],
                      key=lambda a: a["icp_score"])
        aes = AES[seg]
        if seg == "SMB":
            n = len(pros) // 3
            for a in pros[:n]:                      # lowest-fit third -> Priya
                a["owner_id"] = LOW_FIT_BOOK_AE
            rest = pros[n:]
            rng.shuffle(rest)
            others = [x for x in aes if x != LOW_FIT_BOOK_AE]
            for k, a in enumerate(rest):
                a["owner_id"] = others[k % len(others)]
        else:
            rng.shuffle(pros)
            for k, a in enumerate(pros):
                a["owner_id"] = aes[k % len(aes)]
    for a in accounts:
        if a["type"] == "Customer":
            a["owner_id"] = AM_FOR[a["segment"]]
            a["customer_since"] = d_rand(date(2022, 1, 1), date(2025, 9, 30))
    for a in accounts:
        a["icp_grade"] = "A" if a["icp_score"] >= 70 else ("B" if a["icp_score"] >= 45 else "C")
    return accounts


# --------------------------------------------------------------------------------------
# Opportunities
# --------------------------------------------------------------------------------------
MEDDPICC = ["Metrics", "Economic Buyer", "Decision Criteria", "Decision Process",
            "Paper Process", "Identify Pain", "Champion", "Competition"]
FIELDS_BY_STAGE = {  # fields a rep should have filled by this stage
    "0 - SQL": [],
    "1 - Qualified": ["Metrics", "Identify Pain"],
    "2 - Demo": ["Metrics", "Identify Pain", "Champion", "Economic Buyer"],
    "3 - Validation/POC": ["Metrics", "Identify Pain", "Champion", "Economic Buyer",
                           "Decision Criteria", "Decision Process"],
    "4 - Proposal/Negotiation": MEDDPICC,
}


def real_value(field, seg, use_case):
    p = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
    return {
        "Metrics": rng.choice([f"Cut data latency from {rng.choice([6, 12, 24])}h to <15 min",
                               f"Save ~{rng.choice([2, 3, 4])} FTE of pipeline maintenance",
                               f"Reduce warehouse cost {rng.choice([20, 30, 40])}%",
                               f"Ship {use_case.lower()} by Q{rng.randint(1, 4)}"]),
        "Economic Buyer": f"{p}, {rng.choice(TITLES[seg])}",
        "Decision Criteria": rng.choice(["Latency + reliability SLA", "Total cost vs in-house build",
                                         "Security review (SOC 2) + connectors", "Ease of setup, time-to-value"]),
        "Decision Process": rng.choice(["Tech eval -> POC -> exec sign-off", "Team trial -> VP approval",
                                        "Architecture review -> security -> procurement"]),
        "Paper Process": rng.choice(["Standard MSA, net 30", "Procurement + legal redlines (~3 wks)",
                                     "Credit card / self-serve order form", "Security questionnaire then MSA"]),
        "Identify Pain": rng.choice(["Batch ETL breaks nightly", "Dashboards are a day stale",
                                     "Migration deadline from legacy DB", "Engineers hand-maintain pipelines"]),
        "Champion": f"{rng.choice(FIRST)} {rng.choice(LAST)}, {rng.choice(TITLES[seg])}",
        "Competition": rng.choice(COMPETITORS),
    }[field]


def stage_for_open(sqo_date, close_date, as_of=None):
    as_of = as_of or SNAPSHOT
    span = max(1, (close_date - sqo_date).days)
    frac = (as_of - sqo_date).days / span
    if frac < 0.25:
        return "1 - Qualified"
    if frac < 0.5:
        return "2 - Demo"
    if frac < 0.75:
        return "3 - Validation/POC"
    return "4 - Proposal/Negotiation"


def amount_for(seg, expansion=False):
    base = ACV[seg] * (0.4 if expansion else 1.0)
    return int(round(base * rng.lognormvariate(0, 0.35), -2))


def make_opps(accounts):
    by_owner = defaultdict(list)
    for a in accounts:
        if a["type"] == "Prospect":
            by_owner[a["owner_id"]].append(a)
    customers = defaultdict(list)
    for a in accounts:
        if a["type"] == "Customer":
            customers[a["segment"]].append(a)

    specs = []  # (segment, source, created)
    volumes = {"SMB": 300, "MM": 300, "ENT": 150}
    src_mix = {"Inbound": 0.47, "Outbound": 0.40, "Partner": 0.13}
    for seg, n in volumes.items():
        for _ in range(n):
            src = rng.choices(list(src_mix), weights=list(src_mix.values()))[0]
            created = d_rand(WINDOW_START, SNAPSHOT)
            # Planted: ENT outbound dries up after SDR S03's focus moved (last ~4 months)
            if seg == "ENT" and src == "Outbound" and created > date(2026, 7, 15) and rng.random() < 0.85:
                src = "Outbound-dropped"
            specs.append((seg, src, created))
    for _ in range(250):
        seg = rng.choices(SEGMENTS, weights=[35, 40, 25])[0]
        specs.append((seg, "Expansion", d_rand(WINDOW_START, SNAPSHOT)))
    specs = [s for s in specs if s[1] != "Outbound-dropped"]
    specs.sort(key=lambda s: s[2])

    rr = defaultdict(int)
    opps = []
    for i, (seg, src, created) in enumerate(specs, start=1):
        expansion = src == "Expansion"
        if expansion:
            acc = rng.choice([c for c in customers[seg] if c["customer_since"] < created] or customers[seg])
            owner, sdr = AM_FOR[seg], None
        else:
            active = [a for a in AES[seg] if REP[a][4] <= created]
            # Ramping AE gets a lighter share of new opps
            weights = [1.0 for a in active]
            owner = rng.choices(active, weights=weights)[0]
            pool = by_owner[owner] or [a for a in accounts if a["type"] == "Prospect" and a["segment"] == seg]
            acc = rng.choice(pool)
            if src == "Partner":
                sdr = None
            elif owner == BUDDY_AE and rng.random() < 0.8:
                sdr = BUDDY_SDR
            else:
                sdr = rng.choice(SDR_FOR[seg]) if (src == "Inbound" or rng.random() < 0.8) else None
            if sdr and REP[sdr][4] > created:
                sdr = "S01" if seg != "ENT" else "S03"
        rr[owner] += 1
        use_case = rng.choices(USE_CASES, weights=[35, 25, 25, 15] if seg != "ENT" else [25, 35, 15, 25])[0]

        # Funnel outcome
        p_sqo = SQL_TO_SQO
        if src == "Partner":
            p_sqo = 0.62
        if expansion:
            p_sqo = 0.65
        if owner == BUDDY_AE:
            p_sqo = BUDDY_SQL_TO_SQO
        if owner == RAMPING_AE:
            p_sqo = 0.45
        is_sqo = rng.random() < p_sqo

        p_win = WIN_RATE[seg]
        if src == "Partner":
            p_win = PARTNER_WIN
        if expansion:
            p_win = 0.45
        if owner == BUDDY_AE:
            p_win = BUDDY_WIN
        p_win += (true_fit(acc) - 28) / 300            # hidden fit, centred so win rates keep their calibration
        will_win = rng.random() < p_win

        cycle = CYCLE_DAYS[seg] * (PARTNER_CYCLE_FACTOR if src == "Partner" else 1) * (0.6 if expansion else 1)
        cycle = max(14, int(rng.gauss(cycle, cycle * 0.3)))

        o = {"opp_id": f"OPP-{i:04d}", "account_id": acc["account_id"], "account_name": acc["account_name"],
             "segment": seg, "type": "Expansion" if expansion else "New Logo", "source": src,
             "source_detail": (rng.choice(PARTNERS) if src == "Partner" else
                               rng.choice(INBOUND_DETAIL) if src == "Inbound" else
                               rng.choice(OUTBOUND_DETAIL) if src == "Outbound" else "AM expansion"),
             "use_case": use_case, "owner_id": owner, "owner_name": REP[owner][1], "sdr_id": sdr,
             "created_date": created, "sqo_date": None, "close_date": None, "stage": None,
             "is_sqo": is_sqo, "is_closed": False, "is_won": False, "amount": None,
             "amount_source": None, "forecast_category": None, "loss_reason": None,
             "competitor": None, "icp_score": acc["icp_score"]}

        if not is_sqo:
            dq = created + timedelta(days=rng.randint(5, 21))
            if dq <= SNAPSHOT:
                o.update(stage="Closed Lost", is_closed=True, close_date=dq,
                         loss_reason="Disqualified: " + rng.choice(DQ_REASONS),
                         amount=DEFAULT_VALUE[seg], amount_source="Default (segment)",
                         forecast_category="Omitted")
            else:
                o.update(stage="0 - SQL", close_date=created + timedelta(days=CYCLE_DAYS[seg] + 10),
                         amount=DEFAULT_VALUE[seg], amount_source="Default (segment)",
                         forecast_category="Pipeline")
        else:
            sqo_date = created + timedelta(days=rng.randint(3, 14))
            close = sqo_date + timedelta(days=cycle if will_win else int(cycle * rng.uniform(0.5, 1.1)))
            if sqo_date > SNAPSHOT:
                o.update(stage="0 - SQL", is_sqo=False, close_date=close, amount=DEFAULT_VALUE[seg],
                         amount_source="Default (segment)", forecast_category="Pipeline")
            elif close <= SNAPSHOT:
                o.update(sqo_date=sqo_date, close_date=close, is_closed=True, is_won=will_win,
                         stage="Closed Won" if will_win else "Closed Lost",
                         amount=amount_for(seg, expansion),
                         amount_source="Signed order form" if will_win else "Rep estimate",
                         forecast_category="Closed" if will_win else "Omitted",
                         loss_reason=None if will_win else rng.choice(LOSS_REASONS))
            else:
                stage = stage_for_open(sqo_date, close)
                early = stage == "1 - Qualified"
                fc = {"1 - Qualified": "Pipeline", "2 - Demo": "Pipeline",
                      "3 - Validation/POC": "Best Case",
                      "4 - Proposal/Negotiation": "Commit" if rng.random() < 0.6 else "Best Case"}[stage]
                o.update(sqo_date=sqo_date, close_date=close, stage=stage,
                         amount=DEFAULT_VALUE[seg] if early and not expansion else amount_for(seg, expansion),
                         amount_source="Default (segment)" if early and not expansion else "Rep estimate",
                         forecast_category=fc)
        if o["is_sqo"] or o["stage"] in ("Closed Won", "Closed Lost") and o["sqo_date"]:
            o["competitor"] = rng.choice(COMPETITORS)
        opps.append(o)

    # Won new-logo deals convert prospects into customers
    acc_by_id = {a["account_id"]: a for a in accounts}
    for o in opps:
        if o["is_won"] and o["type"] == "New Logo":
            a = acc_by_id[o["account_id"]]
            if a["type"] == "Prospect":
                a["type"], a["customer_since"] = "Customer", o["close_date"]
                a["owner_id"] = AM_FOR[a["segment"]]
    return opps


COVERAGE_TARGET = {"SMB": 3.2, "MM": 3.1, "ENT": 1.8}   # ENT is the planted gap


def calibrate_open_pipeline(opps, accounts, quotas):
    """Replace randomly-generated open Q4 new-logo SQOs with a calibrated set so that
    in-quarter coverage lands on COVERAGE_TARGET. ENT open pipeline is mostly inbound (outbound is thin)."""
    keep = [o for o in opps if not (o["type"] == "New Logo" and o["is_sqo"] and not o["is_closed"]
                                     and quarter_of(o["close_date"]) == "Q4 FY2026")]
    q_end = date(2026, 12, 31)
    by_owner = defaultdict(list)
    for a in accounts:
        if a["type"] == "Prospect":
            by_owner[a["owner_id"]].append(a)
    added = []
    for seg in SEGMENTS:
        quota = sum(r["quota"] for r in quotas if r["segment"] == seg and r["role"] == "AE" and r["quarter"] == "Q4 FY2026")
        won = sum(o["amount"] for o in keep if o["segment"] == seg and o["type"] == "New Logo" and o["is_won"]
                  and quarter_of(o["close_date"]) == "Q4 FY2026")
        target = COVERAGE_TARGET[seg] * max(0, quota - won)
        src_w = {"Inbound": 0.70, "Outbound": 0.18, "Partner": 0.12} if seg == "ENT" else \
                {"Inbound": 0.47, "Outbound": 0.40, "Partner": 0.13}
        total = 0
        while total < target:
            src = rng.choices(list(src_w), weights=list(src_w.values()))[0]
            aes = AES[seg]
            owner = rng.choices(aes, weights=[0.25 if a == RAMPING_AE else 1.0 for a in aes])[0]
            close = d_rand(SNAPSHOT + timedelta(days=3), q_end)
            cyc = CYCLE_DAYS[seg] * (PARTNER_CYCLE_FACTOR if src == "Partner" else 1)
            created = close - timedelta(days=max(14, int(rng.gauss(cyc, cyc * 0.25))))
            created = max(created, REP[owner][4] + timedelta(days=20))
            created = min(created, SNAPSHOT - timedelta(days=rng.randint(6, 45)))
            sqo_date = min(created + timedelta(days=rng.randint(3, 14)), SNAPSHOT - timedelta(days=1))
            stage = stage_for_open(sqo_date, close)
            early = stage == "1 - Qualified"
            amount = DEFAULT_VALUE[seg] if early else amount_for(seg)
            acc = rng.choice(by_owner[owner])
            sdr = None if src == "Partner" else (BUDDY_SDR if owner == BUDDY_AE and rng.random() < 0.8
                                                else rng.choice(SDR_FOR[seg]))
            fc = {"1 - Qualified": "Pipeline", "2 - Demo": "Pipeline", "3 - Validation/POC": "Best Case",
                  "4 - Proposal/Negotiation": "Commit" if rng.random() < 0.6 else "Best Case"}[stage]
            if total + amount > target * 1.03 and total >= target * 0.9:
                break  # stop close to the target instead of overshooting with one large deal
            added.append({
                "opp_id": None, "account_id": acc["account_id"], "account_name": acc["account_name"],
                "segment": seg, "type": "New Logo", "source": src,
                "source_detail": (rng.choice(PARTNERS) if src == "Partner" else
                                  rng.choice(INBOUND_DETAIL) if src == "Inbound" else rng.choice(OUTBOUND_DETAIL)),
                "use_case": rng.choice(USE_CASES), "owner_id": owner, "owner_name": REP[owner][1], "sdr_id": sdr,
                "created_date": created, "sqo_date": sqo_date, "close_date": close, "stage": stage,
                "is_sqo": True, "is_closed": False, "is_won": False, "amount": amount,
                "amount_source": "Default (segment)" if early else "Rep estimate", "forecast_category": fc,
                "loss_reason": None, "competitor": rng.choice(COMPETITORS), "icp_score": acc["icp_score"]})
            total += amount
    out = keep + added
    out.sort(key=lambda o: (o["created_date"], o["account_id"]))
    for k, o in enumerate(out, start=1):
        o["opp_id"] = f"OPP-{k:04d}"
    return out


PRIOR_WEEK = SNAPSHOT - timedelta(days=7)
STAGE_START_FRAC = {"1 - Qualified": 0.0, "2 - Demo": 0.25, "3 - Validation/POC": 0.5, "4 - Proposal/Negotiation": 0.75}


def fc_for(stage, current_fc=None):
    if stage == "4 - Proposal/Negotiation":
        return current_fc if current_fc in ("Commit", "Best Case") else "Best Case"
    if stage == "3 - Validation/POC":
        return "Best Case"
    return "Pipeline"


def add_prior_week(opps):
    """Store each deal's values as of one week before the snapshot (a single prior snapshot, not full history).
    Enables week-over-week deltas, a weekly pipeline waterfall and a slipped-deals list."""
    for o in opps:
        o.update(prev_stage=None, prev_amount=None, prev_close_date=None, prev_forecast_category=None,
                 stage_entered_date=None, close_date_pushes=0)
        if o["created_date"] > PRIOR_WEEK:
            continue  # did not exist last week
        if o["is_closed"] and o["close_date"] <= PRIOR_WEEK:
            o.update(prev_stage=o["stage"], prev_amount=o["amount"], prev_close_date=o["close_date"],
                     prev_forecast_category=o["forecast_category"])
            continue
        # Open last week (either still open, or closed during the past 7 days)
        if o["sqo_date"] and o["sqo_date"] <= PRIOR_WEEK:
            prev_stage = stage_for_open(o["sqo_date"], o["close_date"], PRIOR_WEEK)
        else:
            prev_stage = "0 - SQL"
        prev_amount, prev_close = o["amount"], o["close_date"]
        if not o["is_closed"]:
            if prev_stage in ("0 - SQL", "1 - Qualified") and o["stage"] not in ("0 - SQL", "1 - Qualified") \
                    and o["type"] == "New Logo":
                prev_amount = DEFAULT_VALUE[o["segment"]]          # amount set after discovery this week
            elif rng.random() < 0.08:
                prev_amount = int(round(o["amount"] * rng.uniform(0.8, 1.2), -2))
            r = rng.random()
            if quarter_of(o["close_date"]) == "Q1 FY2027" and o["is_sqo"] and r < 0.7:
                prev_close = d_rand(SNAPSHOT + timedelta(days=5), date(2026, 12, 31))   # slipped out of Q4
            elif r < 0.12:
                prev_close = o["close_date"] - timedelta(days=rng.randint(7, 30))      # pushed within/out
            elif r < 0.16:
                prev_close = o["close_date"] + timedelta(days=rng.randint(10, 40))     # pulled in
        else:
            prev_close = o["close_date"] + timedelta(days=rng.randint(0, 10)) if o["is_won"] else o["close_date"]
        prev_fc = "Commit" if (o["is_won"] and prev_stage == "4 - Proposal/Negotiation") else \
            fc_for(prev_stage, o["forecast_category"] if not o["is_closed"] else None)
        o.update(prev_stage=prev_stage, prev_amount=prev_amount, prev_close_date=prev_close,
                 prev_forecast_category=prev_fc)
    for o in opps:
        if o["stage"] in STAGE_START_FRAC and o["sqo_date"]:
            span = (o["close_date"] - o["sqo_date"]).days
            o["stage_entered_date"] = min(SNAPSHOT, o["sqo_date"] + timedelta(days=int(span * STAGE_START_FRAC[o["stage"]])))
        pushed_now = o["prev_close_date"] is not None and o["prev_close_date"] < o["close_date"] and not o["is_closed"]
        base = rng.choices([0, 1, 2, 3], weights=[60, 25, 10, 5])[0] if o["is_sqo"] else 0
        o["close_date_pushes"] = base + (1 if pushed_now else 0)
    return opps


def fill_meddpicc(opps):
    """Fill MEDDPICC fields per stage. ~15% junk overall, concentrated in JUNK_REPS."""
    stats = {"filled": 0, "junk": 0, "missing": 0}
    for o in opps:
        stage = o["stage"]
        if stage in ("Closed Won", "Closed Lost"):
            req = MEDDPICC if o["sqo_date"] else []
        else:
            req = FIELDS_BY_STAGE.get(stage, [])
        junk_p = 0.42 if o["owner_id"] in JUNK_REPS else 0.07
        if stage in ("3 - Validation/POC", "4 - Proposal/Negotiation"):
            junk_p *= 1.25
        for f in MEDDPICC:
            key = "meddpicc_" + f.lower().replace(" ", "_")
            if f not in req:
                o[key] = None
                continue
            r = rng.random()
            if r < junk_p:
                o[key] = rng.choice(JUNK_VALUES)
                stats["junk"] += 1
            elif r < junk_p + 0.05:
                o[key] = None
                stats["missing"] += 1
                continue
            else:
                o[key] = real_value(f, o["segment"], o["use_case"])
            stats["filled"] += 1
    return stats


# --------------------------------------------------------------------------------------
# Leads (top of funnel). Every New Logo opp has a converted lead; plus unconverted leads.
# --------------------------------------------------------------------------------------
def make_leads(accounts, opps):
    leads, n = [], 0
    acc_by_id = {a["account_id"]: a for a in accounts}
    conv_rate = {"Inbound": 0.35, "Outbound": 0.30, "Partner": 0.55}

    def contact(seg):
        return f"{rng.choice(FIRST)} {rng.choice(LAST)}", rng.choice(TITLES[seg])

    for o in opps:
        if o["type"] != "New Logo":
            continue
        n += 1
        name, title = contact(o["segment"])
        leads.append({"lead_id": f"LEAD-{n:05d}", "created_date": o["created_date"] - timedelta(days=rng.randint(0, 14)),
                      "contact_name": name, "title": title, "account_id": o["account_id"],
                      "account_name": o["account_name"], "segment": o["segment"], "source": o["source"],
                      "source_detail": o["source_detail"], "sdr_id": o["sdr_id"],
                      "status": "Converted (SQL)", "disqualify_reason": None, "opp_id": o["opp_id"]})
    converted = list(leads)
    prospects = [a for a in accounts if a["type"] in ("Prospect", "Customer")]
    for cl in converted:
        extra = int(round(1 / conv_rate[cl["source"]] - 1 + rng.uniform(-0.5, 0.5)))
        for _ in range(max(0, extra)):
            n += 1
            seg = cl["segment"]
            a = rng.choice([p for p in prospects if p["segment"] == seg])
            created = d_rand(WINDOW_START, SNAPSHOT)
            age = (SNAPSHOT - created).days
            status = ("Working" if age < 21 else
                      rng.choices(["Disqualified", "Nurture", "Unresponsive"], weights=[45, 30, 25])[0])
            name, title = contact(seg)
            leads.append({"lead_id": f"LEAD-{n:05d}", "created_date": created, "contact_name": name,
                          "title": title, "account_id": a["account_id"], "account_name": a["account_name"],
                          "segment": seg, "source": cl["source"],
                          "source_detail": (rng.choice(PARTNERS) if cl["source"] == "Partner" else
                                            rng.choice(INBOUND_DETAIL) if cl["source"] == "Inbound" else
                                            rng.choice(OUTBOUND_DETAIL)),
                          "sdr_id": None if cl["source"] == "Partner" else rng.choice(SDR_FOR[seg]),
                          "status": status,
                          "disqualify_reason": rng.choice(DQ_REASONS) if status == "Disqualified" else None,
                          "opp_id": None})
    leads.sort(key=lambda l: l["created_date"])
    for k, l in enumerate(leads, start=1):
        l["lead_id"] = f"LEAD-{k:05d}"
    return leads


def set_arr(accounts, opps):
    """Current ARR = won deals + a starting book scaled so total ARR at snapshot = $10M."""
    won = defaultdict(int)
    for o in opps:
        if o["is_won"]:
            won[o["account_id"]] += o["amount"]
    base_customers = [a for a in accounts if a["type"] == "Customer" and a["customer_since"] < WINDOW_START]
    raw = {a["account_id"]: ACV[a["segment"]] * rng.lognormvariate(0, 0.45) for a in base_customers}
    need = TARGET_ARR - sum(won.values())
    scale = need / sum(raw.values())
    for a in accounts:
        a["current_arr"] = int(round(raw.get(a["account_id"], 0) * scale + won.get(a["account_id"], 0), -2))


# --------------------------------------------------------------------------------------
# Retention and spend (added for the Analysis hub). Both draw from their own RNG, so every
# sheet generated above is byte-for-byte unchanged.
# --------------------------------------------------------------------------------------
GROSS_MARGIN = 0.78                      # subscription gross margin, used for CAC payback
CHURN_RISK = {"SMB": 0.16, "MM": 0.10, "ENT": 0.07}    # share of base customers that churn in the window
CONTRACTION = {"SMB": 0.08, "MM": 0.12, "ENT": 0.10}   # share that contract (downgrade) in the window


def make_retention(accounts, opps):
    """One row per customer in the trailing-12-month cohort (customers before the window start),
    plus customers who churned during it. ARR at the window start is backed out from today's ARR:
    start = now - expansion won in the window + contraction. Health and renewal date for each active
    customer feed the churn-risk view."""
    r2 = random.Random(SEED + 101)
    exp_won = defaultdict(int)
    for o in opps:
        if o["is_won"] and o["type"] == "Expansion" and o["close_date"] >= WINDOW_START:
            exp_won[o["account_id"]] += o["amount"]
    rows = []
    base = [a for a in accounts if a["type"] == "Customer" and a["customer_since"] < WINDOW_START]
    for a in base:
        now = a["current_arr"]
        exp = exp_won.get(a["account_id"], 0)
        contr = 0
        cdate = None
        if r2.random() < CONTRACTION[a["segment"]]:
            contr = int(round(now * r2.uniform(0.15, 0.4), -2))
            cdate = WINDOW_START + timedelta(days=r2.randint(10, (SNAPSHOT - WINDOW_START).days - 5))
        anniv = date(SNAPSHOT.year, a["customer_since"].month, min(a["customer_since"].day, 28))
        if anniv <= SNAPSHOT:
            anniv = date(SNAPSHOT.year + 1, anniv.month, anniv.day)
        # Health: most customers healthy; a tail at risk, heavier in SMB and among contracted accounts.
        health = int(max(5, min(98, r2.gauss(72, 14) - (12 if a["segment"] == "SMB" else 0) - (15 if contr else 0))))
        rows.append({"account_id": a["account_id"], "account_name": a["account_name"], "segment": a["segment"],
                     "status": "Active", "customer_since": a["customer_since"], "arr_start": now - exp + contr,
                     "expansion_arr": exp, "contraction_arr": contr, "churned_arr": 0, "arr_now": now,
                     "contraction_date": cdate, "churn_date": None, "renewal_date": anniv, "health_score": health})
    # Churned customers: former accounts that are no longer in the book.
    n_by_seg = {s: sum(1 for a in base if a["segment"] == s) for s in SEGMENTS}
    # Churned accounts are sized like the base customers of their segment (not like new-logo deals).
    avg_start = {s: sum(r["arr_start"] for r in rows if r["segment"] == s) / max(1, n_by_seg[s]) for s in SEGMENTS}
    k = 0
    for seg in SEGMENTS:
        n = round(n_by_seg[seg] * CHURN_RISK[seg] / (1 - CHURN_RISK[seg]))
        for _ in range(n):
            k += 1
            arr = int(round(avg_start[seg] * r2.lognormvariate(-0.1, 0.35), -2))
            since = WINDOW_START - timedelta(days=r2.randint(200, 1100))
            rows.append({"account_id": f"CHN-{k:03d}", "account_name": f"{r2.choice(NAME_A)}{r2.choice(NAME_B)} {r2.choice(NAME_C)} (former)",
                         "segment": seg, "status": "Churned", "customer_since": since, "arr_start": arr,
                         "expansion_arr": 0, "contraction_arr": 0, "churned_arr": arr, "arr_now": 0,
                         "contraction_date": None,
                         "churn_date": WINDOW_START + timedelta(days=r2.randint(5, (SNAPSHOT - WINDOW_START).days - 2)),
                         "renewal_date": None, "health_score": None})
    return rows


def make_spend(opps):
    """Quarterly sales & marketing spend. Sales = loaded cost of the sales team (OTE x 1.3 for
    benefits, managers and tools); marketing scales with it. Q4 FY2025 is included so every FY2026
    quarter has a prior-quarter spend for the magic number."""
    r2 = random.Random(SEED + 202)
    team_ote = sum(OTE.get(r[3]) if r[2] == "AE" else (AM_OTE.get(r[0]) if r[2] == "AM" else SDR_OTE) for r in REPS)
    rows = []
    for i, (q, y) in enumerate([(4, 2025), (1, 2026), (2, 2026), (3, 2026), (4, 2026)]):
        growth = 0.9 + 0.04 * i
        sales = int(round(team_ote * 1.3 / 4 * growth * r2.uniform(0.97, 1.03), -3))
        marketing = int(round(sales * r2.uniform(0.62, 0.72), -3))
        rows.append({"quarter": f"Q{q} FY{y}", "sales_spend": sales, "marketing_spend": marketing,
                     "total_sm_spend": sales + marketing, "note": "Budget (quarter in progress)" if (q, y) == (4, 2026) else "Actual"})
    return rows


# --------------------------------------------------------------------------------------
# Products, sales activity and onboarding (added for segmentation, activity and handoff views).
# Each draws from its own RNG, so every sheet generated above is unchanged.
# --------------------------------------------------------------------------------------
PRODUCTS = ["Core Pipelines", "Real-time CDC", "Reverse ETL", "Governance"]
# List ARR per product as a share of the segment ACV (Core Pipelines = the base platform).
PRODUCT_PRICE_SHARE = {"Core Pipelines": 1.0, "Real-time CDC": 0.45, "Reverse ETL": 0.35, "Governance": 0.30}
# Share of customers in each segment that own the add-on.
ATTACH = {"Real-time CDC": {"SMB": 0.15, "MM": 0.30, "ENT": 0.45},
          "Reverse ETL": {"SMB": 0.10, "MM": 0.22, "ENT": 0.30},
          "Governance": {"SMB": 0.03, "MM": 0.08, "ENT": 0.12}}   # planted: governance rarely attached in ENT
USE_CASE_PRODUCT = {"Real-time analytics": "Real-time CDC", "Database migration": "Core Pipelines",
                    "Operational sync": "Reverse ETL", "AI/ML feature pipelines": "Real-time CDC"}
REGULATED = {"Fintech", "Healthtech", "Government"}


def add_products(accounts, opps):
    """Adds primary_use_case, products_owned and product_interest to each account.
    Planted: regulated ENT/MM customers want Governance but few own it -> the biggest cross-sell gap."""
    r2 = random.Random(SEED + 303)
    uc_by_acc = {}
    for o in opps:
        uc_by_acc.setdefault(o["account_id"], o["use_case"])
    for a in accounts:
        if a["type"] not in ("Customer", "Prospect"):
            a["primary_use_case"], a["products_owned"], a["product_interest"] = None, None, None
            continue
        uc = uc_by_acc.get(a["account_id"]) or r2.choice(USE_CASES)
        a["primary_use_case"] = uc
        if a["type"] == "Customer":
            owned = ["Core Pipelines"]
            for p, by_seg in ATTACH.items():
                boost = 1.6 if (p == USE_CASE_PRODUCT[uc]) else 1.0
                if r2.random() < by_seg[a["segment"]] * boost:
                    owned.append(p)
            missing = [p for p in PRODUCTS if p not in owned]
            if not missing:
                interest = None
            elif "Governance" in missing and a["industry"] in REGULATED and a["segment"] != "SMB" and r2.random() < 0.8:
                interest = "Governance"
            elif USE_CASE_PRODUCT[uc] in missing and r2.random() < 0.6:
                interest = USE_CASE_PRODUCT[uc]
            else:
                interest = r2.choice(missing)
            a["products_owned"] = "; ".join(owned)
            a["product_interest"] = interest
        else:
            a["products_owned"] = None
            a["product_interest"] = USE_CASE_PRODUCT[uc]


def product_rows():
    return [{"product": p, "segment": s, "list_arr": int(round(ACV[s] * PRODUCT_PRICE_SHARE[p], -2)),
             "description": {"Core Pipelines": "Base platform: managed batch pipelines and connectors",
                             "Real-time CDC": "Change-data-capture streaming, sub-minute latency",
                             "Reverse ETL": "Sync warehouse data back to CRM and operational tools",
                             "Governance": "Lineage, access controls and audit logs (regulated buyers)"}[p]}
            for p in PRODUCTS for s in SEGMENTS]


# Weekly activity baselines per rep (logged in the CRM). SDRs book meetings; AEs and AMs hold them.
ACTIVITY_BASE = {"SDR": {"calls": 170, "emails": 210, "meetings_booked": 9, "meetings_held": 0},
                 "AE-SMB": {"calls": 45, "emails": 95, "meetings_booked": 2, "meetings_held": 14},
                 "AE-MM": {"calls": 38, "emails": 85, "meetings_booked": 2, "meetings_held": 11},
                 "AE-ENT": {"calls": 25, "emails": 70, "meetings_booked": 1, "meetings_held": 8},
                 "AM": {"calls": 18, "emails": 60, "meetings_booked": 1, "meetings_held": 10}}
LOW_LOGGING_REP = "A05"   # planted: logs ~45% fewer activities than MM peers while pipeline is normal
NO_SHOW_SDR = "S04"       # planted: books the most meetings, but only ~55% are held


def make_activities():
    """One row per rep per week (Mon) from the window start to the snapshot week."""
    r2 = random.Random(SEED + 404)
    rows = []
    week = WINDOW_START - timedelta(days=WINDOW_START.weekday())
    while week <= SNAPSHOT:
        holiday = (week.month == 12 and week.day >= 21) or (week.month == 1 and week.day <= 3) or \
                  (week.month == 11 and 22 <= week.day <= 28)
        for rid, name, role, seg, hire, _ in REPS:
            if hire > week + timedelta(days=6):
                continue
            key = "SDR" if role == "SDR" else ("AM" if role == "AM" else f"AE-{seg}")
            base = ACTIVITY_BASE[key]
            tenure_w = (week - hire).days // 7
            ramp = 0.5 if tenure_w < 4 else (0.8 if tenure_w < 8 else 1.0)
            f = ramp * (0.5 if holiday else 1.0)
            if rid == LOW_LOGGING_REP:
                f *= 0.55
            noisy = lambda v: max(0, int(round(v * f * r2.uniform(0.82, 1.18))))
            calls, emails = noisy(base["calls"]), noisy(base["emails"])
            booked = noisy(base["meetings_booked"] * (1.35 if rid == NO_SHOW_SDR else 1.0))
            if role == "SDR":
                held_rate = 0.55 if rid == NO_SHOW_SDR else r2.uniform(0.76, 0.86)
                held = int(round(booked * held_rate))
            else:
                held = noisy(base["meetings_held"])
            rows.append({"week_start": week, "rep_id": rid, "rep_name": name, "role": role, "segment": seg,
                         "calls": calls, "emails": emails, "meetings_booked": booked, "meetings_held": held})
        week += timedelta(days=7)
    return rows


ACTIVATION_TARGET = {"SMB": 14, "MM": 30, "ENT": 60}   # days from close to go-live
ONBOARDING_BLOCKERS = ["Customer engineering bandwidth", "Security review", "Integration issue", "Missing handoff notes"]


def make_onboarding(opps):
    """One row per closed-won new-logo deal: handoff, kickoff, go-live.
    Planted: deals handed off without complete notes (mostly from the reps with junk MEDDPICC)
    take ~2x longer to go live, and most stalled onboardings trace back to them."""
    r2 = random.Random(SEED + 505)
    rows = []
    for o in opps:
        if not (o["is_won"] and o["type"] == "New Logo"):
            continue
        seg, close = o["segment"], o["close_date"]
        p_complete = 0.45 if o["owner_id"] in JUNK_REPS else 0.88
        complete = r2.random() < p_complete
        kickoff = close + timedelta(days=max(1, int(r2.gauss(5 if complete else 11, 2))))
        target = ACTIVATION_TARGET[seg]
        days = max(5, int(r2.gauss(target * (0.95 if complete else 1.9), target * 0.25)))
        go_live = close + timedelta(days=days)
        blocker = None
        if not complete:
            blocker = "Missing handoff notes" if r2.random() < 0.6 else r2.choice(ONBOARDING_BLOCKERS[:3])
        elif days > target * 1.2:
            blocker = r2.choice(ONBOARDING_BLOCKERS[:3])
        age = (SNAPSHOT - close).days
        if kickoff > SNAPSHOT:
            kickoff, status, go_live = None, "Awaiting kickoff", None
        elif go_live <= SNAPSHOT:
            status = "Live"
        else:
            go_live = None
            status = "Stalled" if age > target * 1.5 else "In onboarding"
        rows.append({"opp_id": o["opp_id"], "account_id": o["account_id"], "account_name": o["account_name"],
                     "segment": seg, "ae_id": o["owner_id"], "am_id": AM_FOR[seg], "use_case": o["use_case"],
                     "product": USE_CASE_PRODUCT[o["use_case"]],
                     "arr": o["amount"], "close_date": close, "handoff_complete": "Yes" if complete else "No",
                     "kickoff_date": kickoff, "go_live_date": go_live, "status": status,
                     "days_to_go_live": (go_live - close).days if go_live else None,
                     "target_days": target, "blocker": blocker})
    rows.sort(key=lambda r: r["close_date"])
    return rows


def extra_checks(accounts, activities, onboarding):
    print("\n7) Activity: avg weekly activities (calls+emails+meetings) per rep, full weeks after ramp")
    by = defaultdict(list)
    for r in activities:
        by[r["rep_id"]].append(r["calls"] + r["emails"] + r["meetings_held"])
    for rid, v in by.items():
        if REP[rid][2] == "AE" and REP[rid][3] == "MM":
            print(f"   {rid} {REP[rid][1]:15s} {sum(v) / len(v):.0f}/week")
    for rid in ["S01", "S02", "S03", "S04"]:
        rr = [r for r in activities if r["rep_id"] == rid]
        b, h = sum(r["meetings_booked"] for r in rr), sum(r["meetings_held"] for r in rr)
        print(f"   {rid} booked {b} held {h} rate {h / max(1, b):.0%}")
    print("\n8) Onboarding: median days to go-live by handoff")
    for c in ["Yes", "No"]:
        d = sorted(r["days_to_go_live"] for r in onboarding if r["handoff_complete"] == c and r["days_to_go_live"])
        st = sum(r["status"] == "Stalled" for r in onboarding if r["handoff_complete"] == c)
        print(f"   handoff {c}: n={len(d)} median {d[len(d) // 2] if d else 0}d  stalled {st}")
    print("   status:", {s: sum(r["status"] == s for r in onboarding) for s in ["Live", "In onboarding", "Stalled", "Awaiting kickoff"]})
    print("\n9) Governance: ENT/MM regulated customers interested vs owning")
    reg = [a for a in accounts if a["type"] == "Customer" and a["industry"] in REGULATED and a["segment"] != "SMB"]
    print(f"   {len(reg)} customers, own {sum('Governance' in (a['products_owned'] or '') for a in reg)}, "
          f"want {sum(a['product_interest'] == 'Governance' for a in reg)}")


# --------------------------------------------------------------------------------------
# Checks: does each planted problem actually show up?
# --------------------------------------------------------------------------------------
def checks(accounts, opps, quotas, leads, med):
    print(f"\nRows: accounts={len(accounts)} leads={len(leads)} opps={len(opps)} quota_rows={len(quotas)}")
    print(f"Total ARR at snapshot: ${sum(a['current_arr'] for a in accounts):,.0f}")
    won = [o for o in opps if o["is_won"]]
    print(f"Bookings in window: ${sum(o['amount'] for o in won):,.0f} from {len(won)} wins")

    def rate(num, den):
        return f"{num / den:.0%} ({num}/{den})" if den else "n/a"

    new = [o for o in opps if o["type"] == "New Logo"]
    resolved = [o for o in new if o["is_sqo"] or o["is_closed"]]
    team = [o for o in resolved if o["owner_id"] != BUDDY_AE]
    bud = [o for o in resolved if o["owner_id"] == BUDDY_AE]
    print("\n1) Buddy-buddy rep (A06 Tyler Brooks, fed by SDR S02)")
    print("   SQL->SQO team excl. A06:", rate(sum(o["is_sqo"] for o in team), len(team)))
    print("   SQL->SQO A06:          ", rate(sum(o["is_sqo"] for o in bud), len(bud)))
    tclosed = [o for o in new if o["is_sqo"] and o["is_closed"] and o["owner_id"] != BUDDY_AE]
    bclosed = [o for o in new if o["is_sqo"] and o["is_closed"] and o["owner_id"] == BUDDY_AE]
    print("   SQO win rate team:     ", rate(sum(o["is_won"] for o in tclosed), len(tclosed)))
    print("   SQO win rate A06:      ", rate(sum(o["is_won"] for o in bclosed), len(bclosed)))
    print("   A06 opps from S02:     ", rate(sum(o["sdr_id"] == BUDDY_SDR for o in new if o["owner_id"] == BUDDY_AE),
                                          sum(1 for o in new if o["owner_id"] == BUDDY_AE)))

    print("\n2) Q4 FY2026 coverage = open SQO pipeline closing in Q4 / (Q4 quota - Q4 won)")
    for seg in SEGMENTS:
        q = sum(r["quota"] for r in quotas if r["segment"] == seg and r["role"] == "AE" and r["quarter"] == "Q4 FY2026")
        w = sum(o["amount"] for o in new if o["segment"] == seg and o["is_won"] and quarter_of(o["close_date"]) == "Q4 FY2026")
        p = sum(o["amount"] for o in new if o["segment"] == seg and o["is_sqo"] and not o["is_closed"]
                and quarter_of(o["close_date"]) == "Q4 FY2026")
        nq = sum(r["quota"] for r in quotas if r["segment"] == seg and r["role"] == "AE" and r["quarter"] == "Q1 FY2027")
        np_ = sum(o["amount"] for o in new if o["segment"] == seg and o["is_sqo"] and not o["is_closed"]
                  and quarter_of(o["close_date"]) == "Q1 FY2027")
        print(f"   {seg}: quota ${q:,.0f}  won ${w:,.0f}  open ${p:,.0f}  coverage {p / max(1, q - w):.1f}x"
              f"   | Q1 FY27 open ${np_:,.0f} / quota ${nq:,.0f} = {np_ / nq:.1f}x")
    ent_out = [o for o in new if o["segment"] == "ENT" and o["source"] == "Outbound"]
    h1 = sum(1 for o in ent_out if o["created_date"] <= date(2026, 7, 15))
    h2 = len(ent_out) - h1
    print(f"   ENT outbound opps created: before Jul 15 = {h1}, after = {h2}")

    print("\nAttainment FY2026 YTD (new-logo won / Q1-Q4 quota, AEs)")
    for seg in SEGMENTS:
        q = sum(r["quota"] for r in quotas if r["segment"] == seg and r["role"] == "AE" and "FY2026" in r["quarter"])
        w = sum(o["amount"] for o in new if o["segment"] == seg and o["is_won"] and o["close_date"].year == 2026)
        print(f"   {seg}: won ${w:,.0f} / full-year quota ${q:,.0f} = {w / q:.0%}  (year is ~87% elapsed)")

    print("\n3) Ramping AE A10 Owen Patel (hired 2026-08-31)")
    oo = [o for o in opps if o["owner_id"] == RAMPING_AE]
    print(f"   opps={len(oo)}  SQOs={sum(o['is_sqo'] for o in oo)}  (target ~12 by day 75)")

    print("\n4) Partner vs other sources (new logo, closed SQOs)")
    for src in ["Inbound", "Outbound", "Partner"]:
        cl = [o for o in new if o["source"] == src and o["is_sqo"] and o["is_closed"]]
        share = sum(1 for o in new if o["source"] == src) / len(new)
        cyc = [(o["close_date"] - o["created_date"]).days for o in cl if o["is_won"]]
        print(f"   {src:9s} share {share:.0%}  win {rate(sum(o['is_won'] for o in cl), len(cl))}"
              f"  avg won cycle {sum(cyc) / max(1, len(cyc)):.0f}d")

    print("\n5) MEDDPICC junk")
    print(f"   junk share of entered fields: {med['junk'] / max(1, med['filled']):.1%}  "
          f"(junk {med['junk']}, filled {med['filled']}, blank-but-required {med['missing']})")
    for rid in [r[0] for r in REPS if r[2] in ("AE", "AM")]:
        vals = [o[k] for o in opps if o["owner_id"] == rid for k in o if k.startswith("meddpicc_") and o[k]]
        j = sum(v in JUNK_VALUES for v in vals)
        if vals:
            print(f"   {rid} {REP[rid][1]:15s} junk {j / len(vals):.0%}")

    print("\n6) Territory: avg ICP score of prospect book by AE")
    for seg in SEGMENTS:
        for rid in AES[seg]:
            book = [a for a in accounts if a["owner_id"] == rid and a["type"] == "Prospect"]
            if book:
                print(f"   {rid} {REP[rid][1]:15s} {len(book):3d} accts  avg ICP {sum(a['icp_score'] for a in book) / len(book):.0f}")


# --------------------------------------------------------------------------------------
# Excel output
# --------------------------------------------------------------------------------------
FONT = Font(name="Arial", size=10)
HEAD = Font(name="Arial", size=10, bold=True, color="FFFFFF")
HEAD_FILL = PatternFill("solid", fgColor="1F3A5F")
INPUT = Font(name="Arial", size=10, color="0000FF")
TITLE = Font(name="Arial", size=14, bold=True)
BOLD = Font(name="Arial", size=10, bold=True)


def write_table(ws, cols, rows, money=(), dates=(), pct=()):
    for j, c in enumerate(cols, start=1):
        cell = ws.cell(row=1, column=j, value=c)
        cell.font, cell.fill = HEAD, HEAD_FILL
        cell.alignment = Alignment(vertical="center")
    for i, r in enumerate(rows, start=2):
        for j, c in enumerate(cols, start=1):
            v = r.get(c)
            if isinstance(v, bool):
                v = "TRUE" if v else "FALSE"
            cell = ws.cell(row=i, column=j, value=v)
            cell.font = FONT
            if c in money:
                cell.number_format = "$#,##0"
            elif c in dates:
                cell.number_format = "yyyy-mm-dd"
            elif c in pct:
                cell.number_format = "0%"
    for j, c in enumerate(cols, start=1):
        sample = [len(str(r.get(c) or "")) for r in rows[:200]]
        ws.column_dimensions[get_column_letter(j)].width = min(42, max(len(c) + 2, (max(sample) if sample else 8) + 2))
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{len(rows) + 1}"


def write_kv(ws, title, rows, note=None):
    ws["A1"], ws["A1"].font = title, TITLE
    r = 3
    if note:
        ws.cell(row=2, column=1, value=note).font = Font(name="Arial", size=9, italic=True)
    for row in rows:
        for j, v in enumerate(row, start=1):
            c = ws.cell(row=r, column=j, value=v)
            c.font = BOLD if (len(row) == 1) else FONT
        r += 1
    ws.column_dimensions["A"].width = 34
    ws.column_dimensions["B"].width = 22
    ws.column_dimensions["C"].width = 90


def save(accounts, opps, leads, quotas, retention, spend, activities, onboarding):
    wb = Workbook()
    readme = wb.active
    readme.title = "README"
    write_kv(readme, "Fieldline (fictional) RevOps dataset", [
        ["About"],
        ["Company", "Fieldline (fictional)", "B2B data-infrastructure SaaS, HQ San Francisco (OTE at SF market rates). ~$10M ARR today, plan to reach $20M next year."],
        ["Snapshot date", SNAPSHOT.isoformat(), "Week 7 of Q4 FY2026. Fiscal year = calendar year. Open deals are 'as of' this date."],
        ["Data window", f"{WINDOW_START.isoformat()} to {SNAPSHOT.isoformat()}", "Q1-Q3 FY2026 are closed history; Q4 is in flight."],
        ["Generator", "scripts/generate_data.py", f"Seed {SEED}. Re-running gives an identical workbook. All data is synthetic."],
        [],
        ["Sheets"],
        ["Assumptions", "", "Inputs the generator used (ACV, cycle, conversion, comp, ramp)."],
        ["Reps", "", "AEs, SDRs and AMs with hire dates, OTE and annual quota."],
        ["Quotas", "", "Quota per rep per quarter with ramp applied (Q1 FY2026 - Q1 FY2027)."],
        ["Accounts", "", "Customers, prospects, partners and competitors with ICP attributes, score and owner (book of business)."],
        ["Leads", "", "Top of funnel by source. Converted leads link to an opp_id."],
        ["Opportunities", "", "Pipeline from SQL onward: stage, amounts, forecast category, MEDDPICC, plus prev_* columns = values as of one week earlier (2026-11-06)."],
        ["Retention", "", "Trailing-12-month customer cohort: ARR at window start, expansion, contraction, churn, ARR now, renewal date and health score."],
        ["Spend", "", "Quarterly sales & marketing spend (Q4 FY2025 - Q4 FY2026), for magic number and CAC payback."],
        ["Products", "", "Product catalog with list ARR by segment, for cross-sell whitespace."],
        ["Activities", "", "Logged sales activity per rep per week: calls, emails, meetings booked and held."],
        ["Onboarding", "", "Closed-won new-logo deals from handoff to go-live: kickoff, go-live, status, blocker."],
        ["Glossary", "", "Standard definitions the app and dashboards use."],
    ])
    ws = wb.create_sheet("Assumptions")
    rows = [["Segment economics", "", ""]]
    for s in SEGMENTS:
        rows.append([f"{s} ACV", ACV[s], "Average contract value for a new-logo deal"])
        rows.append([f"{s} default deal value", DEFAULT_VALUE[s], "Value used before discovery (conservative haircut)"])
        rows.append([f"{s} sales cycle (days)", CYCLE_DAYS[s], "SQO to close, median"])
        rows.append([f"{s} AE OTE", OTE[s], "50/50 base/variable"])
        rows.append([f"{s} AE annual quota", OTE[s] * QUOTA_MULT, f"{QUOTA_MULT}x OTE"])
        rows.append([f"{s} SQO win rate", WIN_RATE[s], "Closed won / closed SQOs"])
    rows += [[], ["Funnel", "", ""],
             ["SQL to SQO rate", SQL_TO_SQO, "Team baseline"],
             ["Partner SQO win rate", PARTNER_WIN, "Partner deals convert better"],
             ["Partner cycle factor", PARTNER_CYCLE_FACTOR, "Partner deals close ~20% faster"],
             ["Coverage target", 3, "Open pipeline / remaining quota"],
             [], ["Ramp (share of monthly quota by tenure month)", "", ""],
             ["SMB / MM", "0%, 0%, 50%, then 100%", "Month 1 certification, month 2 pipeline build"],
             ["ENT", "0%, 0%, 0%, 50%, then 100%", "Longer cycle, longer ramp"],
             [], ["Stage probabilities (for expected-value forecast)", "", ""]]
    rows += [[k, v, ""] for k, v in STAGE_PROB.items()]
    rows += [[], ["Planning targets", "", ""],
             ["Starting ARR", TARGET_ARR, "At snapshot"], ["Target ARR next year", 20_000_000, "Board / leadership number"],
             ["Net dollar retention", 1.15, "Planner input"], ["Gross revenue retention", 0.88, "Planner input"],
             ["Plan attainment factor", 0.73, "Allocate more quota than target (≈70% of reps hit ≈70%)"],
             ["Gross margin", GROSS_MARGIN, "Subscription gross margin, used for CAC payback"]]
    write_kv(ws, "Assumptions", rows, "Blue values are inputs. Change them in scripts/generate_data.py and re-run.")
    for row in ws.iter_rows(min_row=3, min_col=2, max_col=2):
        for c in row:
            if isinstance(c.value, (int, float)):
                c.font = INPUT
                c.number_format = "0%" if c.value < 2 and not float(c.value).is_integer() else (
                    "$#,##0" if c.value >= 1000 else "0.0")

    reps = [{"rep_id": r[0], "rep_name": r[1], "role": r[2], "segment": r[3], "hire_date": r[4],
             "manager": r[5],
             "ote": OTE.get(r[3]) if r[2] == "AE" else (AM_OTE.get(r[0]) if r[2] == "AM" else SDR_OTE),
             "annual_quota": OTE[r[3]] * QUOTA_MULT if r[2] == "AE" else AM_QUOTA.get(r[0]),
             "quota_unit": "New-logo ARR" if r[2] == "AE" else ("Expansion ARR" if r[2] == "AM" else "SQLs (meetings)")}
            for r in REPS]
    write_table(wb.create_sheet("Reps"), list(reps[0]), reps, money=("ote", "annual_quota"), dates=("hire_date",))
    write_table(wb.create_sheet("Quotas"), list(quotas[0]), quotas, money=("annual_quota", "quota"), pct=("ramp_pct",))
    acols = ["account_id", "account_name", "type", "segment", "industry", "employees", "region", "crm",
             "recent_funding", "recent_layoffs", "icp_score", "icp_grade", "owner_id", "customer_since", "current_arr",
             "primary_use_case", "products_owned", "product_interest"]
    write_table(wb.create_sheet("Accounts"), acols, accounts, money=("current_arr",), dates=("customer_since",))
    write_table(wb.create_sheet("Leads"), list(leads[0]), leads, dates=("created_date",))
    ocols = ["opp_id", "account_id", "account_name", "segment", "type", "source", "source_detail", "use_case",
             "owner_id", "owner_name", "sdr_id", "created_date", "sqo_date", "close_date", "stage", "is_sqo",
             "is_closed", "is_won", "amount", "amount_source", "forecast_category", "loss_reason", "lost_at_stage",
             "competitor", "icp_score", "stage_entered_date", "close_date_pushes", "prev_stage", "prev_amount", "prev_close_date",
             "prev_forecast_category"] + ["meddpicc_" + f.lower().replace(" ", "_") for f in MEDDPICC]
    write_table(wb.create_sheet("Opportunities"), ocols, opps, money=("amount", "prev_amount"),
                dates=("created_date", "sqo_date", "close_date", "stage_entered_date", "prev_close_date"))
    gl = [
        ("Account", "A legal entity we could do business with: customer, prospect, partner or competitor."),
        ("Lead", "A person who raised a hand (inbound), responded to outreach (outbound) or was referred (partner)."),
        ("SQL", "Sales Qualified Lead: meets basic fit and a commercial conversation has started. Stage 0."),
        ("SQO", "Sales Qualified Opportunity: Metrics and Identify Pain captured and confirmed by the AE. Stage 1+."),
        ("Pipeline", "Open SQOs (stage 1-4). Stage 0 SQLs are tracked but excluded from coverage."),
        ("Coverage", "Open pipeline closing in the period / (quota - closed won). Target 3x."),
        ("Forecast categories", "Commit = rep expects to close this quarter; Best Case = could close; Pipeline = early."),
        ("Default deal value", f"Segment value assigned before discovery (SMB ${DEFAULT_VALUE['SMB']//1000}K, MM ${DEFAULT_VALUE['MM']//1000}K, ENT ${DEFAULT_VALUE['ENT']//1000}K)."),
        ("Segment: SMB", "< 200 employees. Selling to a person (founder/VP)."),
        ("Segment: MM", "200-1,999 employees. Selling to a team."),
        ("Segment: ENT", "2,000+ employees. Selling to a committee (eng, security, legal, finance)."),
        ("New Logo", "First contract with an account. Owned by AEs."),
        ("Expansion", "Upsell or cross-sell to an existing customer. Owned by AMs."),
        ("ICP score", "0-100 fit score: industry, headcount, CRM (tech stack), funding (+), layoffs (-). A >= 70, B >= 45, C < 45."),
        ("Ramp", "Months before a new hire carries full quota. See Assumptions."),
        ("MEDDPICC", "Metrics, Economic Buyer, Decision Criteria, Decision Process, Paper Process, Identify Pain, Champion, Competition."),
        ("Required fields by stage", "Stage 1: M, I. Stage 2: + Champion, EB. Stage 3: + DC, DP. Stage 4: all eight."),
        ("Junk value", "A field filled to pass validation without real content, e.g. 'N/A', 'z', 'tbd', '-'."),
        ("Discount approval", "Rep up to 20%, manager up to 35%, VP up to 50%, beyond that CRO."),
        ("Whitespace", "List ARR of products a customer doesn't own yet, at its segment's price."),
        ("Meeting held rate", "Meetings held / meetings booked (SDRs). Low rates mean no-shows or weak qualification."),
        ("Handoff complete", "AE filled the handoff note at Closed Won: use case, champion, success criteria, technical contacts."),
        ("Go-live", "Customer's first production pipeline running. Days to go-live = close date to go-live."),
        ("Stalled onboarding", "Not live and more than 1.5x the segment's go-live target since close (SMB 14, MM 30, ENT 60 days)."),
    ]
    write_table(wb.create_sheet("Retention"), list(retention[0]), retention,
                money=("arr_start", "expansion_arr", "contraction_arr", "churned_arr", "arr_now"),
                dates=("customer_since", "contraction_date", "churn_date", "renewal_date"))
    write_table(wb.create_sheet("Spend"), list(spend[0]), spend, money=("sales_spend", "marketing_spend", "total_sm_spend"))
    prods = product_rows()
    write_table(wb.create_sheet("Products"), list(prods[0]), prods, money=("list_arr",))
    write_table(wb.create_sheet("Activities"), list(activities[0]), activities, dates=("week_start",))
    write_table(wb.create_sheet("Onboarding"), list(onboarding[0]), onboarding, money=("arr",),
                dates=("close_date", "kickoff_date", "go_live_date"))
    write_table(wb.create_sheet("Glossary"), ["term", "definition"],
                [{"term": t, "definition": d} for t, d in gl])
    wb["Glossary"].column_dimensions["B"].width = 110
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    print(f"\nSaved {OUT}")


def set_lost_stage(opps):
    """Record the stage a lost SQO had reached when it was lost (CRMs keep this as stage history).

    Uses its own RNG keyed by opp id, so the main stream and every other field are unchanged.
    Deals from the buddy-buddy rep mostly die early: they were never really qualified.
    """
    stages = ["1 - Qualified", "2 - Demo", "3 - Validation/POC", "4 - Proposal/Negotiation"]
    for o in opps:
        o["lost_at_stage"] = None
        if o["is_closed"] and not o["is_won"] and o["sqo_date"]:
            r = random.Random(f"lost-stage-{o['opp_id']}")
            w = [55, 30, 10, 5] if o["owner_id"] == BUDDY_AE else [30, 30, 25, 15]
            o["lost_at_stage"] = r.choices(stages, weights=w)[0]
    return opps


def main():
    accounts = make_accounts()
    quotas = quota_rows()
    opps = make_opps(accounts)
    opps = calibrate_open_pipeline(opps, accounts, quotas)
    opps = add_prior_week(opps)
    opps = set_lost_stage(opps)
    med = fill_meddpicc(opps)
    set_arr(accounts, opps)
    leads = make_leads(accounts, opps)
    retention = make_retention(accounts, opps)
    spend = make_spend(opps)
    add_products(accounts, opps)
    activities = make_activities()
    onboarding = make_onboarding(opps)
    checks(accounts, opps, quotas, leads, med)
    start = sum(r["arr_start"] for r in retention)
    print(f"Retention (trailing 12 months): NRR {(start + sum(r['expansion_arr'] for r in retention) - sum(r['contraction_arr'] + r['churned_arr'] for r in retention)) / start:.1%}, "
          f"GRR {(start - sum(r['contraction_arr'] + r['churned_arr'] for r in retention)) / start:.1%}, churned {sum(r['status'] == 'Churned' for r in retention)}")
    print("Spend:", [(r["quarter"], r["total_sm_spend"]) for r in spend])
    extra_checks(accounts, activities, onboarding)
    save(accounts, opps, leads, quotas, retention, spend, activities, onboarding)


if __name__ == "__main__":
    main()
