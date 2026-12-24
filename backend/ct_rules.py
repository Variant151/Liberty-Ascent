"""
Connecticut (CT) 2026-2027 Public Benefits Eligibility & Cliff Engine.

All income thresholds, deductions, and benefit formulas are grounded in
official 2026-2027 Federal and Connecticut state guidelines:
  - 2026 HHS Federal Poverty Level (FPL) Guidelines (eff. Jan 15, 2026)
  - CT DSS HUSKY Health A/B/D (eff. March 1, 2026) & Covered CT (2026/2027)
  - CT SNAP FY 2027 COLA (eff. Oct 1, 2026) & CT BBCE 200% FPL
  - CT State Median Income (SMI) 2026-2027 (eff. Oct 1, 2026)
  - CT Care 4 Kids (eff. Oct 1, 2026: <60% SMI entry, <=85% SMI redetermination)
  - CT Energy Assistance Program (CEAP / LIHEAP FFY 2027)
  - CT WIC 2026-2027 (eff. July 1, 2026: 185% FPL)
  - Federal EITC (Tax Year 2026) & CT EITC (40% of Federal + $250 child supplement)
"""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass, field, replace
from typing import Any, Dict, List, Literal, Optional

# ---------------------------------------------------------------------------
# Official 2026-2027 Policy Tables
# ---------------------------------------------------------------------------

# 2026 HHS FPL (48 contiguous states, annual USD) (eff. Jan 15, 2026)
FPL_2026_BASE = {
    1: 15960,
    2: 21640,
    3: 27320,
    4: 33000,
    5: 38680,
    6: 44360,
    7: 50040,
    8: 55720,
}
FPL_2026_INCREMENT = 5680

# 2026-2027 Connecticut State Median Income (SMI, annual USD) (eff. Oct 1, 2026)
CT_SMI_2026_100 = {
    1: 81190,
    2: 106171,
    3: 131153,
    4: 156135,
    5: 181116,
    6: 206098,
    7: 210782,
    8: 215466,
}
CT_SMI_2026_60 = {
    1: 48714,
    2: 63703,
    3: 78692,
    4: 93681,
    5: 108669,
    6: 123658,
    7: 126469,
    8: 129279,
}
CT_SMI_2026_85 = {
    1: 69011,
    2: 90245,
    3: 111479,
    4: 132714,
    5: 153948,
    6: 175182,
    7: 179163,
    8: 183145,
}

# FY 2027 SNAP Monthly Max Allotments (eff. Oct 1, 2026)
SNAP_MAX_ALLOTMENT_FY27 = {
    1: 306,
    2: 562,
    3: 808,
    4: 1023,
    5: 1217,
    6: 1463,
    7: 1616,
    8: 1841,
}
SNAP_MAX_ADDL_FY27 = 225

# FY 2027 SNAP Standard Deductions (monthly USD)
SNAP_STD_DEDUCTION_FY27 = {1: 217, 2: 217, 3: 217, 4: 229, 5: 268, 6: 308}
SNAP_SHELTER_CAP_FY27 = 769
SNAP_MIN_BENEFIT_FY27 = 25

# CT SNAP Utility Allowances (CT DSS Program Standards Chart eff. 07/01/2026)
CT_UTILITY_ALLOWANCE = {
    "heat_cool": 1010,      # Standard Utility Allowance (SUA)
    "non_heat": 445,       # Limited Utility Allowance (LUA)
    "phone_only": 37,      # Telephone Utility Allowance (TUA)
    "heat_in_rent": 0,     # No separate utility allowance (unless 60+/disabled)
}

# CT Care 4 Kids Full-Time Weekly Center Rates by Region
CARE4KIDS_WEEKLY_RATES = {
    "eastern": {"infant_toddler": 315, "preschool": 253, "school_age": 178},
    "north_central": {"infant_toddler": 417, "preschool": 278, "school_age": 195},
    "northwest": {"infant_toddler": 356, "preschool": 273, "school_age": 205},
    "south_central": {"infant_toddler": 411, "preschool": 287, "school_age": 225},
    "southwest": {"infant_toddler": 519, "preschool": 334, "school_age": 235},
}

# Tax Year 2026 Federal EITC Parameters (IRS Nov 2026 update)
# Phase-in rates & phase-out rates are statutory IRC §32 rates; max credit & max AGI are exact TY 2026 IRS tables.
EITC_2026 = {
    0: {"max_credit": 664, "phase_in_rate": 0.0765, "phase_out_rate": 0.0765, "max_agi_single": 19540, "max_agi_mfj": 26820},
    1: {"max_credit": 4427, "phase_in_rate": 0.34, "phase_out_rate": 0.1598, "max_agi_single": 51593, "max_agi_mfj": 58863},
    2: {"max_credit": 7316, "phase_in_rate": 0.40, "phase_out_rate": 0.2106, "max_agi_single": 58629, "max_agi_mfj": 65899},
    3: {"max_credit": 8231, "phase_in_rate": 0.45, "phase_out_rate": 0.2106, "max_agi_single": 62974, "max_agi_mfj": 70244},
}

# Tax Year 2026 federal income tax parameters (Rev. Proc. 2025-32)
FEDERAL_TAX_2026 = {
    "single": {"standard_deduction": 16100, "top_of_10_pct": 12400, "top_of_12_pct": 50400},
    "head_of_household": {"standard_deduction": 24150, "top_of_10_pct": 17700, "top_of_12_pct": 67450},
    "married_joint": {"standard_deduction": 32200, "top_of_10_pct": 24800, "top_of_12_pct": 100800},
    "child_tax_credit": 2200,
}

HUSKY_D_WORK_RULES_NOTE = (
    "Starting January 1, 2027, many HUSKY D members must show 80 hours a month of work, school, or volunteering, "
    "or $580 a month in income, unless exempt, and renew every six months."
)

# Estimated annual healthcare value benchmarks (used to illustrate net-resource impact of coverage loss)
# Based on standard CT Medicaid / Silver QHP actuarial value benchmarks for cliff visualization
EST_ADULT_HEALTH_VALUE_ANNUAL = 5400.0
EST_CHILD_HEALTH_VALUE_ANNUAL = 2900.0

OFFICIAL_SOURCES = {
    "fpl": "https://aspe.hhs.gov/sites/default/files/documents/b1bfa16b20ae9b89d525bc35de7c1643/detailed-guidelines-2026.pdf",
    "husky": "https://portal.ct.gov/dss/knowledge-base/articles/fact-sheets-and-brochures-articles/income-tables-articles/husky-income-charts",
    "covered_ct": "https://portal.ct.gov/dss/health-and-home-care/covered-connecticut-program",
    "snap": "https://portaldir.ct.gov/dss/snap/Tables.html",
    "ct_dss_standards": "https://portal.ct.gov/dss/knowledge-base/articles/fact-sheets-and-brochures-articles/income-tables-articles/dss-program-standards-chart",
    "care4kids": "https://www.ctcare4kids.com/income-guidelines-for-new-applications/",
    "care4kids_redeterm": "https://www.ctcare4kids.com/income-guidelines-for-redeterminations/",
    "care4kids_fee": "https://www.ctcare4kids.com/family-share/",
    "ceap": "https://portal.ct.gov/heatinghelp/connecticut-energy-assistance-program-ceap",
    "wic": "https://www.federalregister.gov/documents/2026/04/29/2026-08323/special-supplemental-nutrition-program-for-women-infants-and-children-wic-20262027-income",
    "eitc_fed": "https://www.irs.gov/credits-deductions/individuals/earned-income-tax-credit/earned-income-and-earned-income-tax-credit-eitc-tables",
    "eitc_ct": "https://portal.ct.gov/drs/ct---eitc/ct-eitc-information/ct-earned-income-tax-credit",
    "smi": "https://uwc.211ct.org/connecticut-state-median-income/",
}


# ---------------------------------------------------------------------------
# Input & Output Data Models
# ---------------------------------------------------------------------------

# Matches maxAdults in benefits/ct-rules-engine.mjs
MAX_ADULTS = 8


@dataclass
class HouseholdProfile:
    """User inputs describing a Connecticut household and income scenario."""
    annual_gross_income: float = 38000.0
    adults: int = 1                               # 1 to MAX_ADULTS
    married_filing_jointly: bool = False
    children_infant_toddler: int = 1              # Ages 0-2 (WIC + Care 4 Kids infant rate + HUSKY child)
    children_preschool: int = 0                   # Ages 3-4 (WIC + Care 4 Kids preschool rate + HUSKY child)
    children_school_age: int = 1                  # Ages 5-12 (Care 4 Kids school-age rate + HUSKY child)
    children_teen: int = 0                        # Ages 13-18 (HUSKY child + EITC)
    pregnant: bool = False                        # Counts unborn child for HUSKY & WIC
    elderly_or_disabled: bool = False             # Age 60+ or disabled (uncapped SNAP shelter, CEAP vulnerable)
    region: str = "north_central"                 # eastern | north_central | northwest | south_central | southwest
    monthly_rent_mortgage: float = 1550.0
    utility_type: str = "heat_cool"               # heat_cool | non_heat | phone_only | heat_in_rent
    care4kids_enrolled: bool = False              # False = New Applicant (<60% SMI); True = Redetermination (<=85% SMI)
    uses_childcare: bool = True                   # Whether family uses Care 4 Kids eligible childcare
    include_health_value_in_net: bool = True      # Whether to include estimated healthcare value in total net resources
    applicant_name: str = ""                      # Optional name for personalized agency PDF
    town: str = ""                                # Optional CT town/city for personalized agency PDF
    target_agency: str = "all"                    # all | dss | access_health | care4kids | ceap | wic
    include_talking_points_page: bool = True      # Add Page 2: Personalized Agency Questions & Talking Points
    # Adults at home whom SNAP (food_) or health coverage and tax credits (tax_) count separately.
    # None means the household-wide answer applies.
    food_apart_adults: int = 0
    food_apart_income: float = 0.0
    food_elderly_or_disabled: Optional[bool] = None
    tax_apart_adults: int = 0
    tax_apart_income: float = 0.0
    tax_pregnant: Optional[bool] = None

    def __post_init__(self) -> None:
        for unit in ("food", "tax"):
            count = max(0, min(self.adults - 1, getattr(self, f"{unit}_apart_adults")))
            setattr(self, f"{unit}_apart_adults", count)
            setattr(self, f"{unit}_apart_income", max(0.0, getattr(self, f"{unit}_apart_income")) if count else 0.0)

    def _unit(self, **changes: Any) -> "HouseholdProfile":
        return replace(self, food_apart_adults=0, food_elderly_or_disabled=None, tax_apart_adults=0, tax_pregnant=None, **changes)

    @property
    def food_unit(self) -> "HouseholdProfile":
        """The people SNAP counts with the applicant, as a household of their own."""
        return self._unit(
            adults=self.adults - self.food_apart_adults,
            annual_gross_income=max(0.0, self.annual_gross_income - self.food_apart_income),
            elderly_or_disabled=self.elderly_or_disabled if self.food_elderly_or_disabled is None else self.food_elderly_or_disabled,
        )

    @property
    def tax_unit(self) -> "HouseholdProfile":
        """The people on the applicant's tax return, whom HUSKY, Covered CT and the EITC count."""
        return self._unit(
            adults=self.adults - self.tax_apart_adults,
            annual_gross_income=max(0.0, self.annual_gross_income - self.tax_apart_income),
            pregnant=self.pregnant if self.tax_pregnant is None else self.tax_pregnant,
        )

    @property
    def total_children(self) -> int:
        return (
            self.children_infant_toddler
            + self.children_preschool
            + self.children_school_age
            + self.children_teen
        )

    @property
    def household_size(self) -> int:
        return max(1, self.adults + self.total_children)

    @property
    def husky_wic_household_size(self) -> int:
        # Unborn child counts as a household member for HUSKY A Pregnant and WIC
        return self.household_size + (1 if self.pregnant else 0)

    @property
    def is_ceap_vulnerable(self) -> bool:
        return (
            self.elderly_or_disabled
            or self.children_infant_toddler > 0
            or self.children_preschool > 0
        )


@dataclass
class ProgramResult:
    key: str
    name: str
    category: str
    status: Literal["eligible", "near_cliff", "phase_out", "ineligible", "not_applicable"]
    tier_label: str
    monthly_value: float
    annual_value: float
    limit_annual: float
    percent_of_metric: float
    metric_name: str  # "FPL" or "SMI"
    headroom_annual: float
    notes: str
    source_url: str


@dataclass
class CalculationResult:
    profile: Dict[str, Any]
    annual_gross_income: float
    monthly_gross_income: float
    fpl_100_annual: float
    pct_fpl: float
    smi_100_annual: float
    pct_smi: float
    programs: List[ProgramResult]
    total_benefits_annual: float
    total_benefits_monthly: float
    estimated_taxes_annual: float
    eitc_total_annual: float
    net_resources_annual: float
    net_resources_monthly: float
    upcoming_cliffs: List[Dict[str, Any]]


# ---------------------------------------------------------------------------
# Helper Functions
# ---------------------------------------------------------------------------

def get_fpl_2026(size: int) -> float:
    size = max(1, int(size))
    if size <= 8:
        return float(FPL_2026_BASE[size])
    return float(FPL_2026_BASE[8] + (size - 8) * FPL_2026_INCREMENT)


def get_ct_smi(size: int, pct: int = 100) -> float:
    size = max(1, int(size))
    capped = min(size, 8)
    extra = max(0, size - 8)
    if pct == 60:
        return float(CT_SMI_2026_60[capped] + extra * 2810)
    if pct == 85:
        return float(CT_SMI_2026_85[capped] + extra * 3982)
    return float(CT_SMI_2026_100[capped] + extra * 4684)


def _status_with_near_cliff(eligible: bool, income: float, limit: float, pct_band: float = 0.08) -> str:
    if not eligible:
        return "ineligible"
    if limit > 0 and (limit - income) / limit <= pct_band:
        return "near_cliff"
    return "eligible"


# ---------------------------------------------------------------------------
# Program Calculators
# ---------------------------------------------------------------------------

def calc_husky_and_covered_ct(p: HouseholdProfile) -> ProgramResult:
    p = p.tax_unit
    size = p.husky_wic_household_size
    fpl = get_fpl_2026(size)
    pct_fpl = (p.annual_gross_income / fpl) * 100.0 if fpl > 0 else 999.0

    # Adult coverage: HUSKY A (Parents) / HUSKY D (Adults 19-64) <= 138% FPL; Covered CT >138% to 175% FPL
    # Pregnant adult: HUSKY A Pregnant <= 263% FPL
    adult_limit_husky = round(fpl * 1.38, 2)
    adult_limit_covered = round(fpl * 1.75, 2)
    pregnant_limit = round(fpl * 2.63, 2)

    # Child coverage (<19): HUSKY A <= 201% FPL; HUSKY B Band 1 <= 254% FPL; HUSKY B Band 2 <= 323% FPL
    child_limit_a = round(fpl * 2.01, 2)
    child_limit_b1 = round(fpl * 2.54, 2)
    child_limit_b2 = round(fpl * 3.23, 2)

    adult_tiers = []
    annual_val = 0.0
    adult_premium_annual = 0.0

    if p.pregnant and p.annual_gross_income <= pregnant_limit:
        adult_tiers.append("HUSKY A Pregnant ($0)")
        annual_val += EST_ADULT_HEALTH_VALUE_ANNUAL
        other_adults = max(0, p.adults - 1)
    else:
        other_adults = p.adults

    if other_adults > 0:
        if p.annual_gross_income <= adult_limit_husky:
            label = "HUSKY A Parents ($0)" if p.total_children > 0 else "HUSKY D Adults ($0)"
            adult_tiers.append(label)
            annual_val += other_adults * EST_ADULT_HEALTH_VALUE_ANNUAL
        elif p.annual_gross_income <= adult_limit_covered:
            adult_tiers.append("Covered CT ($0 premium + dental/NEMT)")
            annual_val += other_adults * EST_ADULT_HEALTH_VALUE_ANNUAL
        else:
            adult_tiers.append("Access Health CT (ACA Marketplace)")

    child_tier = ""
    if p.total_children > 0:
        if p.annual_gross_income <= child_limit_a:
            child_tier = "Kids: HUSKY A ($0)"
            annual_val += p.total_children * EST_CHILD_HEALTH_VALUE_ANNUAL
        elif p.annual_gross_income <= child_limit_b1:
            child_tier = "Kids: HUSKY B Band 1 ($0/mo)"
            annual_val += p.total_children * (EST_CHILD_HEALTH_VALUE_ANNUAL - 120.0)
        elif p.annual_gross_income <= child_limit_b2:
            prem_mo = 30.0 if p.total_children == 1 else 50.0
            child_tier = f"Kids: HUSKY B Band 2 (${int(prem_mo)}/mo)"
            annual_val += max(0.0, p.total_children * EST_CHILD_HEALTH_VALUE_ANNUAL - prem_mo * 12.0)
        else:
            child_tier = "Kids: Marketplace / Employer"

    # Determine nearest governing limit for progress bar and headroom
    if p.adults > 0 and p.annual_gross_income <= adult_limit_covered:
        active_limit = adult_limit_husky if p.annual_gross_income <= adult_limit_husky else adult_limit_covered
    elif p.total_children > 0:
        active_limit = child_limit_b2
    else:
        active_limit = adult_limit_covered

    eligible_any = annual_val > 0
    if not eligible_any:
        status = "ineligible"
    elif (active_limit - p.annual_gross_income) / max(active_limit, 1) <= 0.08:
        status = "near_cliff"
    elif p.annual_gross_income > adult_limit_covered and p.total_children > 0:
        status = "phase_out"
    else:
        status = "eligible"

    tier_str = " + ".join([t for t in adult_tiers + ([child_tier] if child_tier else []) if t])
    notes = (
        f"Adult HUSKY limit is 138% FPL (${adult_limit_husky:,.0f}/yr); "
        f"Covered CT bridges 138%–175% FPL (${adult_limit_covered:,.0f}/yr). "
    )
    if p.total_children > 0:
        notes += f"Children qualify for HUSKY A up to 201% FPL (${child_limit_a:,.0f}) and HUSKY B up to 323% FPL (${child_limit_b2:,.0f})."
    elif other_adults > 0 and p.annual_gross_income <= adult_limit_husky:
        notes += HUSKY_D_WORK_RULES_NOTE

    return ProgramResult(
        key="husky_health",
        name="HUSKY Health & Covered CT",
        category="Healthcare",
        status=status,
        tier_label=tier_str,
        monthly_value=round(annual_val / 12.0, 2),
        annual_value=round(annual_val, 2),
        limit_annual=round(active_limit, 2),
        percent_of_metric=round(pct_fpl, 1),
        metric_name="FPL",
        headroom_annual=round(active_limit - p.annual_gross_income, 2),
        notes=notes,
        source_url=OFFICIAL_SOURCES["husky"],
    )


def calc_snap_ct(p: HouseholdProfile) -> ProgramResult:
    p = p.food_unit
    size = p.household_size
    fpl = get_fpl_2026(size)
    gross_monthly = p.annual_gross_income / 12.0
    bbce_limit_annual = fpl * 2.00
    bbce_limit_monthly = bbce_limit_annual / 12.0
    net_limit_monthly = fpl / 12.0
    pct_fpl = (p.annual_gross_income / fpl) * 100.0 if fpl > 0 else 999.0

    # Max allotment FY 2027
    if size <= 8:
        max_allotment = float(SNAP_MAX_ALLOTMENT_FY27[size])
    else:
        max_allotment = float(SNAP_MAX_ALLOTMENT_FY27[8] + (size - 8) * SNAP_MAX_ADDL_FY27)

    std_deduction = float(SNAP_STD_DEDUCTION_FY27.get(min(size, 6), 308))
    earned_deduction = 0.20 * gross_monthly

    # Utility allowance: under H.R. 1 / P.L. 119-21, SUA requires paying heat/cool directly (unless 60+/disabled)
    if p.utility_type == "heat_in_rent" and p.elderly_or_disabled:
        utility_allowance = float(CT_UTILITY_ALLOWANCE["heat_cool"])
    else:
        utility_allowance = float(CT_UTILITY_ALLOWANCE.get(p.utility_type, 0))

    agi_monthly = max(0.0, gross_monthly - earned_deduction - std_deduction)
    total_shelter = p.monthly_rent_mortgage + utility_allowance
    raw_excess_shelter = max(0.0, total_shelter - 0.50 * agi_monthly)
    excess_shelter = raw_excess_shelter if p.elderly_or_disabled else min(raw_excess_shelter, float(SNAP_SHELTER_CAP_FY27))
    net_monthly = max(0.0, agi_monthly - excess_shelter)

    # Eligibility check
    passes_gross = gross_monthly <= bbce_limit_monthly
    passes_net = net_monthly <= net_limit_monthly

    if passes_gross:
        eligible = True
    elif p.elderly_or_disabled and passes_net:
        eligible = True
    else:
        eligible = False

    if eligible:
        thirty_pct_net = math.ceil(0.30 * net_monthly)
        monthly_benefit = max(0.0, max_allotment - thirty_pct_net)
        if size <= 2 and monthly_benefit < SNAP_MIN_BENEFIT_FY27:
            monthly_benefit = float(SNAP_MIN_BENEFIT_FY27)
        if monthly_benefit == 0:
            eligible = False
    else:
        monthly_benefit = 0.0

    annual_benefit = monthly_benefit * 12.0
    if not eligible:
        status = "ineligible"
        tier_label = "Over 200% FPL BBCE limit" if not passes_gross else "Net income exceeds benefit formula"
    elif (bbce_limit_annual - p.annual_gross_income) / bbce_limit_annual <= 0.08:
        status = "near_cliff"
        tier_label = f"Eligible (${monthly_benefit:,.0f}/mo, near 200% FPL cutoff)"
    else:
        status = "eligible"
        tier_label = f"Eligible (${monthly_benefit:,.0f}/mo, Net: ${net_monthly:,.0f}/mo)"

    notes = (
        f"CT BBCE gross limit is 200% FPL (${bbce_limit_annual:,.0f}/yr). "
        f"FY27 max allotment: ${max_allotment:,.0f}/mo; std deduction: ${std_deduction:,.0f}; "
        f"utility allowance: ${utility_allowance:,.0f}; excess shelter: ${excess_shelter:,.0f}."
    )

    return ProgramResult(
        key="snap",
        name="CT SNAP (Food Assistance)",
        category="Food & Nutrition",
        status=status,
        tier_label=tier_label,
        monthly_value=round(monthly_benefit, 2),
        annual_value=round(annual_benefit, 2),
        limit_annual=round(bbce_limit_annual, 2),
        percent_of_metric=round(pct_fpl, 1),
        metric_name="FPL",
        headroom_annual=round(bbce_limit_annual - p.annual_gross_income, 2),
        notes=notes,
        source_url=OFFICIAL_SOURCES["snap"],
    )


def calc_care4kids(p: HouseholdProfile) -> ProgramResult:
    eligible_kids_count = p.children_infant_toddler + p.children_preschool + p.children_school_age
    size = p.household_size
    smi_100 = get_ct_smi(size, 100)
    smi_60 = get_ct_smi(size, 60)
    smi_85 = get_ct_smi(size, 85)
    pct_smi = (p.annual_gross_income / smi_100) * 100.0 if smi_100 > 0 else 999.0
    limit_annual = smi_85 if p.care4kids_enrolled else smi_60

    if not p.uses_childcare or eligible_kids_count == 0 or p.annual_gross_income <= 0:
        reason = "No children ages 0–12" if eligible_kids_count == 0 else (
            "Childcare toggle off" if not p.uses_childcare else "Requires earned income / work activity"
        )
        return ProgramResult(
            key="care4kids",
            name="CT Care 4 Kids (Child Care)",
            category="Childcare",
            status="not_applicable",
            tier_label=reason,
            monthly_value=0.0,
            annual_value=0.0,
            limit_annual=round(limit_annual, 2),
            percent_of_metric=round(pct_smi, 1),
            metric_name="SMI",
            headroom_annual=round(limit_annual - p.annual_gross_income, 2),
            notes="Applies to working CT families with children under age 13 (<60% SMI new applicant; <=85% SMI redetermination eff. Oct 1, 2026).",
            source_url=OFFICIAL_SOURCES["care4kids"],
        )

    eligible = p.annual_gross_income <= limit_annual if p.care4kids_enrolled else p.annual_gross_income < limit_annual

    # Official CT Care 4 Kids Family Fee Schedule (% of gross countable income)
    if pct_smi < 20.0:
        fee_pct = 0.00
    elif pct_smi < 40.0:
        fee_pct = 0.03
    elif pct_smi < 60.0:
        fee_pct = 0.05
    elif pct_smi <= 85.0:
        fee_pct = 0.07
    else:
        fee_pct = 0.0

    rates = CARE4KIDS_WEEKLY_RATES.get(p.region, CARE4KIDS_WEEKLY_RATES["north_central"])
    weekly_market_max = (
        p.children_infant_toddler * rates["infant_toddler"]
        + p.children_preschool * rates["preschool"]
        + p.children_school_age * rates["school_age"]
    )
    annual_gross_subsidy_cap = weekly_market_max * 52.0
    annual_family_fee = p.annual_gross_income * fee_pct

    if eligible:
        annual_net_subsidy = max(0.0, annual_gross_subsidy_cap - annual_family_fee)
        status = _status_with_near_cliff(True, p.annual_gross_income, limit_annual, 0.08)
        mode_str = "Redetermination (<=85% SMI)" if p.care4kids_enrolled else "New Applicant (<60% SMI)"
        tier_label = f"{mode_str}: {int(fee_pct * 100)}% Family Fee (${annual_family_fee / 12:,.0f}/mo)"
    else:
        annual_net_subsidy = 0.0
        status = "ineligible"
        tier_label = "Over 85% SMI exit limit" if p.care4kids_enrolled else "Over 60% SMI new-applicant limit"

    notes = (
        f"2026-27 CT SMI for size {size}: 60% = ${smi_60:,.0f}/yr, 85% = ${smi_85:,.0f}/yr. "
        f"Max regional center reimbursement: ${weekly_market_max:,.0f}/wk before {int(fee_pct * 100)}% family share."
    )

    return ProgramResult(
        key="care4kids",
        name="CT Care 4 Kids (Child Care)",
        category="Childcare",
        status=status,
        tier_label=tier_label,
        monthly_value=round(annual_net_subsidy / 12.0, 2),
        annual_value=round(annual_net_subsidy, 2),
        limit_annual=round(limit_annual, 2),
        percent_of_metric=round(pct_smi, 1),
        metric_name="SMI",
        headroom_annual=round(limit_annual - p.annual_gross_income, 2),
        notes=notes,
        source_url=OFFICIAL_SOURCES["care4kids_redeterm"] if p.care4kids_enrolled else OFFICIAL_SOURCES["care4kids"],
    )


def calc_ceap_ct(p: HouseholdProfile) -> ProgramResult:
    size = p.household_size
    fpl = get_fpl_2026(size)
    smi_100 = get_ct_smi(size, 100)
    smi_60 = get_ct_smi(size, 60)
    pct_fpl = (p.annual_gross_income / fpl) * 100.0 if fpl > 0 else 999.0
    pct_smi = (p.annual_gross_income / smi_100) * 100.0 if smi_100 > 0 else 999.0

    eligible = p.annual_gross_income <= smi_60
    vuln = p.is_ceap_vulnerable
    heat_in_rent = p.utility_type == "heat_in_rent"

    if not eligible:
        annual_val = 0.0
        tier_label = "Over 60% SMI limit"
        status = "ineligible"
    else:
        if pct_fpl <= 125.0:
            lvl = "Level 1 (<=125% FPL)"
            annual_val = 140.0 if heat_in_rent else (705.0 if vuln else 655.0)
        elif pct_fpl <= 200.0:
            lvl = "Level 2 (126%–200% FPL)"
            annual_val = 115.0 if heat_in_rent else (555.0 if vuln else 505.0)
        else:
            lvl = "Level 3 (201% FPL–60% SMI)"
            annual_val = 90.0 if heat_in_rent else (405.0 if vuln else 355.0)
        kind = "Heat-in-Rent" if heat_in_rent else ("Vulnerable" if vuln else "Standard")
        tier_label = f"{lvl}, {kind} (${annual_val:,.0f}/season)"
        status = _status_with_near_cliff(True, p.annual_gross_income, smi_60, 0.08)

    notes = (
        f"FFY 2027 CEAP covers households <=60% SMI (${smi_60:,.0f}/yr for size {size}). "
        f"Vulnerable households (age 60+, disabled, or child <6) receive +$50 basic benefit."
    )

    return ProgramResult(
        key="ceap",
        name="CT CEAP (Energy Assistance)",
        category="Utilities & Heating",
        status=status,
        tier_label=tier_label,
        monthly_value=round(annual_val / 12.0, 2),
        annual_value=round(annual_val, 2),
        limit_annual=round(smi_60, 2),
        percent_of_metric=round(pct_smi, 1),
        metric_name="SMI",
        headroom_annual=round(smi_60 - p.annual_gross_income, 2),
        notes=notes,
        source_url=OFFICIAL_SOURCES["ceap"],
    )


def calc_wic_ct(p: HouseholdProfile, snap_eligible: bool, husky_eligible: bool) -> ProgramResult:
    wic_members = p.children_infant_toddler + p.children_preschool + (1 if p.pregnant else 0)
    size = p.husky_wic_household_size
    fpl = get_fpl_2026(size)
    limit_annual = round(fpl * 1.85, 2)
    pct_fpl = (p.annual_gross_income / fpl) * 100.0 if fpl > 0 else 999.0

    if wic_members == 0:
        return ProgramResult(
            key="wic",
            name="CT WIC (Women, Infants & Children)",
            category="Food & Nutrition",
            status="not_applicable",
            tier_label="No pregnant member or children under age 5",
            monthly_value=0.0,
            annual_value=0.0,
            limit_annual=limit_annual,
            percent_of_metric=round(pct_fpl, 1),
            metric_name="FPL",
            headroom_annual=round(limit_annual - p.annual_gross_income, 2),
            notes="CT WIC serves pregnant/postpartum individuals and children under age 5 at <=185% FPL (or adjunctively via SNAP/HUSKY).",
            source_url=OFFICIAL_SOURCES["wic"],
        )

    income_eligible = p.annual_gross_income <= limit_annual
    adjunctive = snap_eligible or husky_eligible
    eligible = income_eligible or adjunctive

    if eligible:
        # USDA ERS FY25 avg monthly food cost $64.71/mo + CT $65/yr FMNP per participant
        annual_val = wic_members * (64.71 * 12.0 + 65.0)
        status = _status_with_near_cliff(True, p.annual_gross_income, limit_annual, 0.08) if income_eligible else "eligible"
        basis = "Income-eligible (<=185% FPL)" if income_eligible else "Adjunctively eligible (via SNAP/HUSKY)"
        tier_label = f"{wic_members} participant(s), {basis}"
    else:
        annual_val = 0.0
        status = "ineligible"
        tier_label = "Over 185% FPL limit"

    notes = (
        f"2026-27 WIC limit is 185% FPL (${limit_annual:,.0f}/yr for size {size}). "
        f"Estimated value uses USDA avg food package ($64.71/mo) + CT Farmers' Market Nutrition ($65/yr) per eligible participant."
    )

    return ProgramResult(
        key="wic",
        name="CT WIC (Women, Infants & Children)",
        category="Food & Nutrition",
        status=status,
        tier_label=tier_label,
        monthly_value=round(annual_val / 12.0, 2),
        annual_value=round(annual_val, 2),
        limit_annual=limit_annual,
        percent_of_metric=round(pct_fpl, 1),
        metric_name="FPL",
        headroom_annual=round(limit_annual - p.annual_gross_income, 2),
        notes=notes,
        source_url=OFFICIAL_SOURCES["wic"],
    )


def calc_eitc_combined(p: HouseholdProfile) -> ProgramResult:
    p = p.tax_unit
    kids_key = min(3, p.total_children)
    params = EITC_2026[kids_key]
    max_agi = float(params["max_agi_mfj"] if p.married_filing_jointly else params["max_agi_single"])
    max_fed = float(params["max_credit"])
    phase_in = float(params["phase_in_rate"])
    phase_out = float(params["phase_out_rate"])

    # Compute phase-in plateau start and phase-out start from exact 2026 max_agi & max_credit
    phase_in_end = max_fed / phase_in
    phase_out_start = max_agi - (max_fed / phase_out)

    inc = max(0.0, p.annual_gross_income)
    if inc <= 0 or inc >= max_agi:
        fed_eitc = 0.0
    elif inc < phase_in_end:
        fed_eitc = inc * phase_in
    elif inc <= phase_out_start:
        fed_eitc = max_fed
    else:
        fed_eitc = max(0.0, max_fed - (inc - phase_out_start) * phase_out)

    fed_eitc = round(fed_eitc, 2)
    # CT EITC: 40% of Federal EITC + $250 child supplement if >=1 qualifying child and eligible for federal EITC
    if fed_eitc > 0:
        ct_eitc = round(0.40 * fed_eitc + (250.0 if p.total_children >= 1 else 0.0), 2)
    else:
        ct_eitc = 0.0

    total_eitc = round(fed_eitc + ct_eitc, 2)
    pct_of_limit = (inc / max_agi) * 100.0 if max_agi > 0 else 999.0

    if total_eitc <= 0:
        status = "ineligible"
        tier_label = "No earned income" if inc <= 0 else f"Above ${max_agi:,.0f} EITC cutoff"
    elif inc > phase_out_start:
        status = "phase_out"
        tier_label = f"Fed ${fed_eitc:,.0f} + CT ${ct_eitc:,.0f} (phasing out)"
    else:
        status = "eligible"
        tier_label = f"Fed ${fed_eitc:,.0f} + CT ${ct_eitc:,.0f} (40% + child bonus)"

    notes = (
        f"Tax Year 2026 Federal EITC max (${max_fed:,.0f} for {kids_key}{'+' if kids_key==3 else ''} children) "
        f"plus CT EITC (40% of federal{' + $250 child supplement' if p.total_children >= 1 else ''}). "
        f"Phase-out ends at ${max_agi:,.0f} AGI."
    )

    return ProgramResult(
        key="eitc",
        name="Federal + CT EITC (Tax Credits)",
        category="Tax Credits",
        status=status,
        tier_label=tier_label,
        monthly_value=round(total_eitc / 12.0, 2),
        annual_value=total_eitc,
        limit_annual=max_agi,
        percent_of_metric=round(pct_of_limit, 1),
        metric_name="EITC Max",
        headroom_annual=round(max_agi - inc, 2),
        notes=notes,
        source_url=OFFICIAL_SOURCES["eitc_ct"],
    )


def estimate_payroll_and_income_taxes(p: HouseholdProfile) -> float:
    """
    Lightweight, transparent estimate of FICA (7.65%) + Federal Income Tax + CT State Income Tax
    (2026 standard deduction & progressive brackets) so net-resource curves reflect take-home pay.
    """
    inc = max(0.0, p.annual_gross_income)
    fica = inc * 0.0765

    status = "married_joint" if p.married_filing_jointly else ("head_of_household" if p.total_children > 0 else "single")
    fed = FEDERAL_TAX_2026[status]
    fed_taxable = max(0.0, inc - fed["standard_deduction"])
    # Simplified progressive federal brackets (10% / 12% / 22%)
    b1 = float(fed["top_of_10_pct"])
    b2 = float(fed["top_of_12_pct"])
    if fed_taxable <= b1:
        fed_tax = fed_taxable * 0.10
    elif fed_taxable <= b2:
        fed_tax = b1 * 0.10 + (fed_taxable - b1) * 0.12
    else:
        fed_tax = b1 * 0.10 + (b2 - b1) * 0.12 + (fed_taxable - b2) * 0.22

    # Subtract simplified Child Tax Credit ($2,200 per child up to tax liability)
    fed_tax = max(0.0, fed_tax - p.total_children * FEDERAL_TAX_2026["child_tax_credit"])

    # Connecticut state income tax (simplified 2% on first $10k/$20k, 4.5% next tier, 5.5% above, with CT personal exemption)
    ct_exemption = 24000.0 if p.married_filing_jointly else (19000.0 if p.total_children > 0 else 15000.0)
    ct_taxable = max(0.0, inc - ct_exemption)
    ct_b1 = 20000.0 if p.married_filing_jointly else 10000.0
    if ct_taxable <= ct_b1:
        ct_tax = ct_taxable * 0.02
    else:
        ct_tax = ct_b1 * 0.02 + (ct_taxable - ct_b1) * 0.045

    return round(fica + fed_tax + ct_tax, 2)


# ---------------------------------------------------------------------------
# Master Evaluation, Cliff Curve & Scenario Comparison
# ---------------------------------------------------------------------------

def evaluate_household(profile: HouseholdProfile) -> CalculationResult:
    """Evaluate all 6 CT programs and compute net household resources."""
    husky = calc_husky_and_covered_ct(profile)
    snap = calc_snap_ct(profile)
    c4k = calc_care4kids(profile)
    ceap = calc_ceap_ct(profile)
    wic = calc_wic_ct(profile, snap_eligible=(snap.annual_value > 0), husky_eligible=(husky.annual_value > 0))
    eitc = calc_eitc_combined(profile)

    programs = [husky, snap, c4k, ceap, wic, eitc]

    benefits_ex_eitc = sum(
        pr.annual_value for pr in [husky, snap, c4k, ceap, wic]
        if (profile.include_health_value_in_net or pr.key != "husky_health")
    )
    apart = profile._unit(
        adults=1, annual_gross_income=min(profile.annual_gross_income, profile.tax_apart_income), married_filing_jointly=False,
        children_infant_toddler=0, children_preschool=0, children_school_age=0, children_teen=0,
    )
    taxes = round(estimate_payroll_and_income_taxes(profile.tax_unit) + estimate_payroll_and_income_taxes(apart), 2)
    net_resources = round(profile.annual_gross_income - taxes + benefits_ex_eitc + eitc.annual_value, 2)

    # Identify upcoming cliff thresholds above current income
    fpl = get_fpl_2026(profile.household_size)
    fpl_hw = get_fpl_2026(profile.husky_wic_household_size)
    # Thresholds are in whole-home income, so add back what a program leaves out.
    fpl_food = get_fpl_2026(profile.food_unit.household_size)
    fpl_tax = get_fpl_2026(profile.tax_unit.husky_wic_household_size)
    smi_60 = get_ct_smi(profile.household_size, 60)
    smi_85 = get_ct_smi(profile.household_size, 85)

    candidate_cliffs = [
        {"program": "HUSKY A/D Adults (138% FPL)", "threshold": round(fpl_tax * 1.38 + profile.tax_apart_income, 0), "severity": "moderate", "note": "Transitions to Covered CT (138%–175% FPL) with $0 premium."},
        {"program": "Covered Connecticut (175% FPL)", "threshold": round(fpl_tax * 1.75 + profile.tax_apart_income, 0), "severity": "high", "note": "Adults lose $0 premium/cost-sharing coverage and shift to ACA Marketplace."},
        {"program": "CT SNAP BBCE (200% FPL)", "threshold": round(fpl_food * 2.00 + profile.food_apart_income, 0), "severity": "moderate", "note": "Hard gross-income cutoff for non-elderly/non-disabled households."},
    ]
    if profile.children_infant_toddler + profile.children_preschool + (1 if profile.pregnant else 0) > 0:
        candidate_cliffs.append({"program": "CT WIC (185% FPL)", "threshold": round(fpl_hw * 1.85, 0), "severity": "low", "note": "Direct income limit (adjunctive eligibility continues if on HUSKY/SNAP)."})
    if profile.total_children > 0:
        candidate_cliffs.append({"program": "HUSKY A Children (201% FPL)", "threshold": round(fpl_tax * 2.01 + profile.tax_apart_income, 0), "severity": "low", "note": "Children transition smoothly to HUSKY B Band 1 ($0/mo)."})
        candidate_cliffs.append({"program": "HUSKY B Band 2 Children (323% FPL)", "threshold": round(fpl_tax * 3.23 + profile.tax_apart_income, 0), "severity": "high", "note": "Children age out of HUSKY B CHIP coverage."})
    if profile.uses_childcare and (profile.children_infant_toddler + profile.children_preschool + profile.children_school_age) > 0:
        c4k_thresh = smi_85 if profile.care4kids_enrolled else smi_60
        c4k_lbl = "Care 4 Kids Exit (85% SMI)" if profile.care4kids_enrolled else "Care 4 Kids Entry (60% SMI)"
        candidate_cliffs.append({"program": c4k_lbl, "threshold": round(c4k_thresh, 0), "severity": "high", "note": "Major childcare subsidy cliff; losing Care 4 Kids can drop net resources sharply."})
    candidate_cliffs.append({"program": "CT CEAP Energy (60% SMI)", "threshold": round(smi_60, 0), "severity": "low", "note": "Annual heating assistance eligibility ends."})

    upcoming = []
    for c in sorted(candidate_cliffs, key=lambda x: x["threshold"]):
        dist = c["threshold"] - profile.annual_gross_income
        if -5000 <= dist <= 35000:
            upcoming.append({
                **c,
                "distance_annual": round(dist, 2),
                "passed": dist < 0,
            })

    return CalculationResult(
        profile=asdict(profile),
        annual_gross_income=round(profile.annual_gross_income, 2),
        monthly_gross_income=round(profile.annual_gross_income / 12.0, 2),
        fpl_100_annual=fpl,
        pct_fpl=round((profile.annual_gross_income / fpl) * 100.0, 1),
        smi_100_annual=get_ct_smi(profile.household_size, 100),
        pct_smi=round((profile.annual_gross_income / get_ct_smi(profile.household_size, 100)) * 100.0, 1),
        programs=programs,
        total_benefits_annual=round(benefits_ex_eitc + eitc.annual_value, 2),
        total_benefits_monthly=round((benefits_ex_eitc + eitc.annual_value) / 12.0, 2),
        estimated_taxes_annual=taxes,
        eitc_total_annual=eitc.annual_value,
        net_resources_annual=net_resources,
        net_resources_monthly=round(net_resources / 12.0, 2),
        upcoming_cliffs=upcoming[:6],
    )


def sweep_cliff_curve(
    profile: HouseholdProfile,
    min_income: int = 0,
    max_income: int = 130000,
    step: int = 2000,
) -> List[Dict[str, Any]]:
    """Sweep annual gross income to generate a Benefits Cliff curve dataset."""
    points = []
    base = asdict(profile)
    for inc in range(min_income, max_income + 1, step):
        p_copy = HouseholdProfile(**{**base, "annual_gross_income": float(inc)})
        res = evaluate_household(p_copy)
        prog_map = {pr.key: pr.annual_value for pr in res.programs}
        points.append({
            "gross_income": inc,
            "net_resources": res.net_resources_annual,
            "total_benefits": res.total_benefits_annual,
            "taxes": res.estimated_taxes_annual,
            "husky_health": prog_map["husky_health"],
            "snap": prog_map["snap"],
            "care4kids": prog_map["care4kids"],
            "ceap": prog_map["ceap"],
            "wic": prog_map["wic"],
            "eitc": prog_map["eitc"],
        })
    return points


def compare_scenarios(
    current_profile: HouseholdProfile,
    proposed_income: float,
) -> Dict[str, Any]:
    """Compare Current Income vs. Proposed Income (What-If Raise Analysis)."""
    current = evaluate_household(current_profile)
    proposed_profile = HouseholdProfile(**{**asdict(current_profile), "annual_gross_income": float(proposed_income)})
    proposed = evaluate_household(proposed_profile)

    delta_gross = round(proposed.annual_gross_income - current.annual_gross_income, 2)
    delta_benefits = round(proposed.total_benefits_annual - current.total_benefits_annual, 2)
    delta_taxes = round(proposed.estimated_taxes_annual - current.estimated_taxes_annual, 2)
    delta_net = round(proposed.net_resources_annual - current.net_resources_annual, 2)

    # Effective Marginal Tax Rate (EMTR): % of raise absorbed by taxes + lost benefits
    emtr = round((1.0 - (delta_net / delta_gross)) * 100.0, 1) if delta_gross != 0 else 0.0
    is_cliff = delta_gross > 0 and delta_net < 0

    program_deltas = []
    for c_pr, p_pr in zip(current.programs, proposed.programs):
        program_deltas.append({
            "key": c_pr.key,
            "name": c_pr.name,
            "current_annual": c_pr.annual_value,
            "proposed_annual": p_pr.annual_value,
            "delta_annual": round(p_pr.annual_value - c_pr.annual_value, 2),
            "current_status": c_pr.status,
            "proposed_status": p_pr.status,
            "current_tier": c_pr.tier_label,
            "proposed_tier": p_pr.tier_label,
        })

    return {
        "current": asdict(current),
        "proposed": asdict(proposed),
        "delta_gross_annual": delta_gross,
        "delta_benefits_annual": delta_benefits,
        "delta_taxes_annual": delta_taxes,
        "delta_net_annual": delta_net,
        "delta_net_monthly": round(delta_net / 12.0, 2),
        "effective_marginal_tax_rate_pct": emtr,
        "is_benefits_cliff": is_cliff,
        "program_deltas": program_deltas,
    }


AGENCY_DIRECTORY = {
    "all": {"label": "All Relevant Connecticut Agencies", "phone": "Dial 2-1-1 (211ct.org)", "portal": "portal.ct.gov"},
    "dss": {"label": "CT Dept. of Social Services (HUSKY & SNAP)", "phone": "1-855-626-6632", "portal": "MyDSS.ct.gov"},
    "access_health": {"label": "Access Health CT (Covered CT & ACA)", "phone": "1-855-805-4325", "portal": "AccessHealthCT.com"},
    "care4kids": {"label": "CT Care 4 Kids (Child Care Subsidy)", "phone": "1-888-214-5437", "portal": "CTCare4Kids.com"},
    "ceap": {"label": "Local Community Action Agency (CT CEAP)", "phone": "Dial 2-1-1", "portal": "portal.ct.gov/heatinghelp"},
    "wic": {"label": "CT DPH WIC Program", "phone": "1-800-741-2142", "portal": "portal.ct.gov/dph/wic"},
}


def build_agency_talking_points(
    profile: HouseholdProfile,
    comparison: Dict[str, Any],
    target_agency: Optional[str] = None,
) -> Dict[str, Any]:
    """Generate personalized opening script, tailored caseworker questions, and quick-reference figures."""
    agency_key = (target_agency or profile.target_agency or "all").lower()
    if agency_key not in AGENCY_DIRECTORY:
        agency_key = "all"
    agency_meta = AGENCY_DIRECTORY[agency_key]

    cur = comparison["current"]
    prop = comparison["proposed"]
    cur_map = {pr["key"]: pr for pr in cur["programs"]}
    prop_map = {pr["key"]: pr for pr in prop["programs"]}
    delta_gross = comparison["delta_gross_annual"]

    single_income = abs(delta_gross) < 1.0
    name_prefix = f"Hi, my name is {profile.applicant_name.strip()}. " if profile.applicant_name.strip() else "Hi, "
    if delta_gross != 0:
        opening_script = (
            f"{name_prefix}I'm here to review how a pay change from ${cur['annual_gross_income']:,.0f}/yr "
            f"to ${prop['annual_gross_income']:,.0f}/yr affects my household of {profile.household_size}. "
            f"I brought a 1-page summary so we can verify my deductions, transition protections, and exact reporting steps."
        )
    else:
        opening_script = (
            f"{name_prefix}I'm here to check which Connecticut programs my household of {profile.household_size} "
            f"qualifies for at ${cur['annual_gross_income']:,.0f}/yr (${cur['monthly_gross_income']:,.0f}/mo). "
            f"I brought a 1-page income and expense summary so we can verify my eligibility and deductions together."
        )

    sections: List[Dict[str, Any]] = []

    # 1. CT DSS (HUSKY & SNAP)
    if agency_key in ("all", "dss"):
        q_dss: List[str] = []
        husky_cur = cur_map["husky_health"]
        husky_prop = prop_map["husky_health"]
        snap_cur = cur_map["snap"]
        snap_prop = prop_map["snap"]

        if husky_prop["annual_value"] < husky_cur["annual_value"] or prop["pct_fpl"] > 138.0:
            q_dss.append(
                f"At {prop['pct_fpl']:.0f}% FPL, does my household qualify for 12-month HUSKY Transitional Medical Assistance (TMA) before moving off HUSKY A?"
            )
            q_dss.append(
                "Would pre-tax payroll deductions (401(k), traditional IRA, or HSA) lower our countable MAGI enough to keep HUSKY A/D (138% FPL) or Covered CT (175% FPL)?"
            )
        else:
            q_dss.append(
                f"Can you confirm our household of {profile.husky_wic_household_size} is enrolled in the right HUSKY tier at {cur['pct_fpl']:.0f}% FPL with $0 premiums?"
            )

        if snap_cur["annual_value"] > 0 or snap_prop["annual_value"] > 0 or cur["pct_fpl"] <= 215.0:
            util_note = f"the ${CT_UTILITY_ALLOWANCE['heat_cool']:,}/mo CT Standard Utility Allowance (SUA)" if profile.utility_type == "heat_cool" else "our applicable CT utility allowance"
            q_dss.append(
                f"Are my full ${profile.monthly_rent_mortgage:,.0f}/mo housing cost, {util_note}, and any out-of-pocket childcare costs applied to my SNAP net income?"
            )
            q_dss.append(
                "What is my exact 130% FPL change-reporting deadline so a pay raise does not trigger a SNAP overpayment?"
            )
        sections.append({"agency": "CT DSS (HUSKY Health & SNAP)", "questions": q_dss})

    # 2. Access Health CT (Covered CT & ACA)
    if agency_key in ("all", "access_health"):
        q_ahct: List[str] = []
        if prop["pct_fpl"] > 138.0:
            q_ahct.append(
                f"Can you check if the adults qualify for Covered Connecticut (>138% to 175% FPL, $0 premium + dental/NEMT) on a Silver plan?"
            )
            q_ahct.append(
                "If our income passes 175% FPL, what is the lowest-cost Silver plan with Cost-Sharing Reductions (CSRs), and when does our 60-day Special Enrollment Period start?"
            )
        else:
            q_ahct.append(
                "If my income rises above 138% FPL later this year, how do I transition from HUSKY to Covered CT without a gap in doctors or prescriptions?"
            )
        if profile.total_children > 0:
            q_ahct.append(
                "Can you confirm our children remain on HUSKY A (up to 201% FPL) or HUSKY B (up to 323% FPL) even if adult coverage moves to Access Health CT?"
            )
        sections.append({"agency": "Access Health CT (Covered CT & Marketplace)", "questions": q_ahct})

    # 3. Care 4 Kids
    if agency_key in ("all", "care4kids") and (
        agency_key == "care4kids" or (profile.uses_childcare and (profile.children_infant_toddler + profile.children_preschool + profile.children_school_age) > 0)
    ):
        q_c4k = [
            f"At {prop['pct_smi']:.0f}% of CT State Median Income, can you confirm our status under the {'85% SMI redetermination' if profile.care4kids_enrolled else '60% SMI new-applicant'} limit?",
            "What is our exact monthly Family Share percentage (0%, 3%, 5%, or 7% of gross income), and does a mid-year raise change our fee before our 12-month redetermination?",
            "Does our childcare provider qualify for accreditation or degree rate incentives so we have minimal out-of-pocket gap above the state rate?",
        ]
        sections.append({"agency": "CT Care 4 Kids (Child Care Subsidy)", "questions": q_c4k})

    # 4. CEAP & WIC
    if agency_key in ("all", "ceap", "wic"):
        q_other: List[str] = []
        if agency_key in ("all", "ceap") and (cur_map["ceap"]["annual_value"] > 0 or agency_key == "ceap"):
            vuln_str = "Vulnerable (+$50)" if profile.is_ceap_vulnerable else "Standard"
            q_other.append(
                f"For CT CEAP (<=60% SMI), can you confirm our {vuln_str} tier and whether we qualify for winter shutoff protection or deliverable fuel crisis deliveries?"
            )
        if agency_key in ("all", "wic") and (cur_map["wic"]["annual_value"] > 0 or agency_key == "wic"):
            q_other.append(
                "Can you verify WIC enrollment (<=185% FPL or adjunctive eligibility via HUSKY/SNAP) and issue our seasonal $65 CT Farmers' Market Nutrition Program (FMNP) benefits?"
            )
        if q_other:
            lbl = "Local CAA (CEAP Energy)" if agency_key == "ceap" else ("CT DPH WIC Office" if agency_key == "wic" else "CT CEAP (Energy) & CT WIC")
            sections.append({"agency": lbl, "questions": q_other})

    return {
        "target_agency": agency_key,
        "agency_label": agency_meta["label"],
        "agency_phone": agency_meta["phone"],
        "agency_portal": agency_meta["portal"],
        "opening_script": opening_script,
        "sections": sections,
    }


_ANNUAL_PERIODS = {"weekly": 52, "biweekly": 26, "semimonthly": 24, "monthly": 12, "yearly": 1, "annual": 1}


def _is_minor(person: Dict[str, Any]) -> bool:
    age = person.get("P005")
    return age < 18 if isinstance(age, int) else person.get("age") in {"under5", "child", "teen"}


def _is_elderly_or_disabled(person: Dict[str, Any]) -> bool:
    age = person.get("P005")
    older = age >= 60 if isinstance(age, int) else person.get("age") == "65plus"
    return older or person.get("disability") == "yes" or person.get("D001") == "yes"


def _is_pregnant(person: Dict[str, Any]) -> bool:
    return person.get("pregnancy") in {"pregnant", "breastfeeding", "postpartum"} or person.get("C001") == "yes"


def _living_apart(people: List[Dict[str, Any]], answer: str, together_under: int) -> Dict[int, float]:
    """Yearly income of each adult counted separately, by position. Mirrors livingApart in benefits/profile-bridge.mjs."""
    def is_young(person: Dict[str, Any]) -> bool:
        return isinstance(person.get("P005"), int) and person["P005"] < together_under

    apart = {}
    for index, person in enumerate(people):
        relationship = person.get("relationship")
        if index == 0 or person.get("age") not in {"adult", "65plus"} or person.get(answer) != "no":
            continue
        if relationship in {None, "unknown", "skipped", "spouse"}:
            continue
        if relationship == "child" and is_young(person):
            continue
        if relationship == "parent" and (is_young(people[0]) or _is_minor(people[0])):
            continue
        if relationship == "partner" and any(_is_minor(other) for other in people):
            continue
        itemized = person.get("income")
        own = person.get("ownIncome")
        if itemized == "none":
            items = []
        elif isinstance(itemized, list) and itemized:
            items = itemized
        elif isinstance(own, dict):
            items = [own]
        else:
            continue
        apart[index] = sum(float(item.get("amount") or 0) * _ANNUAL_PERIODS.get(item.get("frequency"), 0) for item in items)
    return apart


def map_screener_to_profile(payload: Dict[str, Any]) -> HouseholdProfile:
    """
    Shared adapter converting either Liberty Ascent Screener intake answers
    (answers/people/records) or direct Calculator fields into a HouseholdProfile.
    """
    if "answers" not in payload and "people" not in payload:
        valid_fields = {f.name for f in HouseholdProfile.__dataclass_fields__.values()}
        filtered = {k: v for k, v in payload.items() if k in valid_fields}
        return HouseholdProfile(**filtered)

    answers = payload.get("answers") or {}
    people = payload.get("people") or [{}]
    adults = 0
    infant_toddler = 0
    preschool = 0
    school_age = 0
    teen = 0
    pregnant = answers.get("H013") == "yes"
    elderly_or_disabled = False
    has_spouse = False
    total_annual_income = 0.0
    housemate_income = 0.0

    period_mult = _ANNUAL_PERIODS
    quick_midpoints = {
        "under15k": 12000, "15k_25k": 20000, "25k_38k": 32000,
        "38k_55k": 46000, "55k_75k": 65000, "75k_100k": 85000, "over100k": 115000,
    }

    for person in people:
        exact_age = person.get("P005")
        if isinstance(exact_age, int) and exact_age >= 0:
            if exact_age <= 2: infant_toddler += 1
            elif exact_age <= 4: preschool += 1
            elif exact_age <= 12: school_age += 1
            elif exact_age <= 17: teen += 1
            else:
                adults += 1
                if exact_age >= 60: elderly_or_disabled = True
        else:
            age_band = person.get("age", "adult")
            if age_band == "under5": infant_toddler += 1
            elif age_band == "child": school_age += 1
            elif age_band == "teen": teen += 1
            elif age_band == "65plus":
                adults += 1
                elderly_or_disabled = True
            else:
                adults += 1
        if person.get("relationship") == "spouse": has_spouse = True
        if person.get("pregnancy") in {"pregnant", "breastfeeding", "postpartum"} or person.get("C001") == "yes":
            pregnant = True
        if person.get("disability") == "yes" or person.get("D001") == "yes":
            elderly_or_disabled = True
        inc = person.get("income")
        if isinstance(inc, list):
            for item in inc:
                amt = float(item.get("amount", 0) or 0)
                mult = period_mult.get(item.get("frequency"), 0)
                if amt > 0 and mult:
                    total_annual_income += amt * mult
        elif inc != "none" and isinstance(person.get("ownIncome"), dict):
            own = person["ownIncome"]
            housemate_income += float(own.get("amount") or 0) * period_mult.get(own.get("frequency"), 0)

    if total_annual_income > 0:
        total_annual_income += housemate_income
    household_income = answers.get("incomeAmount")
    if total_annual_income == 0 and answers.get("quickIncome") != "none" and isinstance(household_income, dict):
        total_annual_income = float(household_income.get("amount") or 0) * period_mult.get(household_income.get("frequency"), 0)
    if total_annual_income == 0 and answers.get("quickIncome") in quick_midpoints:
        total_annual_income = float(quick_midpoints[answers["quickIncome"]])
    elif total_annual_income == 0 and answers.get("T007"):
        total_annual_income = float(answers["T007"])

    total_annual_income = max(total_annual_income, housemate_income)

    rent = float(answers.get("X001") or 0) + float(answers.get("X002") or 0)
    housing_cost = answers.get("housingCost")
    if rent == 0 and isinstance(housing_cost, (int, float)):
        rent = float(housing_cost)
    elif rent == 0 and (answers.get("residence") in {"rent", "own"} or answers.get("expenses") == "yes"):
        rent = 1400.0
    utility = "heat_in_rent" if (answers.get("U002") == "yes" or answers.get("U003") == "no") else "heat_cool"
    uses_childcare = answers.get("care") == "yes" or answers.get("T010") == "yes" or any(p.get("C009") == "yes" for p in people)
    c4k_enrolled = any(p.get("C014") == "yes" for p in people)
    food_apart = _living_apart(people, "meals", 22)
    tax_apart = _living_apart(people, "tax", 19)

    return HouseholdProfile(
        annual_gross_income=total_annual_income,
        adults=max(1, min(MAX_ADULTS, adults)),
        married_filing_jointly=(answers.get("T003") in {"married_joint", "mfj"} or (has_spouse and adults >= 2)),
        children_infant_toddler=infant_toddler,
        children_preschool=preschool,
        children_school_age=school_age,
        children_teen=teen,
        pregnant=pregnant,
        elderly_or_disabled=elderly_or_disabled,
        region=str(payload.get("region") or "north_central"),
        monthly_rent_mortgage=rent,
        utility_type=utility,
        care4kids_enrolled=c4k_enrolled,
        uses_childcare=uses_childcare,
        applicant_name=str(payload.get("applicant_name") or ""),
        town=str(payload.get("town") or answers.get("P004") or ""),
        target_agency=str(payload.get("target_agency") or "all"),
        include_talking_points_page=bool(payload.get("include_talking_points_page", True)),
        food_apart_adults=len(food_apart),
        food_apart_income=sum(food_apart.values()),
        food_elderly_or_disabled=any(_is_elderly_or_disabled(p) for i, p in enumerate(people) if i not in food_apart) if food_apart else None,
        tax_apart_adults=len(tax_apart),
        tax_apart_income=sum(tax_apart.values()),
        tax_pregnant=(answers.get("H013") == "yes" or any(_is_pregnant(p) for i, p in enumerate(people) if i not in tax_apart)) if tax_apart else None,
    )

