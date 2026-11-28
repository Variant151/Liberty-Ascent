"""Source-linked Connecticut referral catalog; no program rules are activated here."""

from dataclasses import dataclass
from datetime import date
from enum import StrEnum

from .models import ProgramId


class CoverageState(StrEnum):
    REFERRAL_ONLY = "referral_only"
    NOT_EVALUATED = "not_evaluated"


class RuleReviewState(StrEnum):
    UNREVIEWED = "unreviewed"
    DRAFT = "draft"
    VERIFIED = "verified"


@dataclass(frozen=True)
class ProgramRoute:
    program: ProgramId
    label: str
    state: str
    agency: str
    url: str
    coverage: CoverageState
    rule_review_state: RuleReviewState
    rule_version: str | None
    effective_from: date | None
    effective_to: date | None
    required_fields: tuple[str, ...]
    candidate_facts_for_review: tuple[str, ...]
    resource_ids: tuple[str, ...]
    form_ids: tuple[str, ...]
    limitation: str


CT_ROUTES = {
    ProgramId.SNAP: ProgramRoute(
        ProgramId.SNAP,
        "SNAP / food assistance",
        "CT",
        "Connecticut Department of Social Services",
        "https://portal.ct.gov/dss/find-benefits-and-support",
        CoverageState.REFERRAL_ONLY,
        RuleReviewState.UNREVIEWED,
        None,
        None,
        None,
        (),
        ("program unit", "gross and net income", "assets", "deductions", "age", "work and student factors", "immigration factors"),
        ("snap", "dss-benefits"),
        ("mydss-application", "dss-fair-hearing"),
        "No Connecticut SNAP rules or benefit formula are activated in this package.",
    ),
    ProgramId.HUSKY: ProgramRoute(
        ProgramId.HUSKY,
        "HUSKY Health / Medicaid",
        "CT",
        "Connecticut Department of Social Services",
        "https://portal.ct.gov/HUSKY",
        CoverageState.REFERRAL_ONLY,
        RuleReviewState.UNREVIEWED,
        None,
        None,
        None,
        (),
        ("member-specific coverage category", "household composition", "income", "residency", "other coverage"),
        ("husky",),
        ("husky-application-info",),
        "No HUSKY eligibility categories, income limits, or premiums are evaluated.",
    ),
    ProgramId.WIC: ProgramRoute(
        ProgramId.WIC,
        "Connecticut WIC",
        "CT",
        "Connecticut Department of Public Health",
        "https://portal.ct.gov/dph/wic",
        CoverageState.REFERRAL_ONLY,
        RuleReviewState.UNREVIEWED,
        None,
        None,
        None,
        (),
        ("pregnancy or child age", "household unit", "income or adjunctive eligibility", "nutrition assessment"),
        ("wic",),
        (),
        "No WIC categorical, nutrition, or income criteria are evaluated.",
    ),
    ProgramId.CEAP: ProgramRoute(
        ProgramId.CEAP,
        "Connecticut Energy Assistance / CEAP",
        "CT",
        "Connecticut Department of Social Services",
        "https://portal.ct.gov/dss/find-benefits-and-support",
        CoverageState.REFERRAL_ONLY,
        RuleReviewState.UNREVIEWED,
        None,
        None,
        None,
        (),
        ("program season", "household unit", "income", "energy costs", "benefit year"),
        ("dss-energy", "dss-benefits"),
        ("energy-assistance",),
        "No CEAP season-specific eligibility or benefit calculation is evaluated.",
    ),
    ProgramId.CARE4KIDS: ProgramRoute(
        ProgramId.CARE4KIDS,
        "Care 4 Kids",
        "CT",
        "Connecticut Office of Early Childhood",
        "https://www.ctcare4kids.com/",
        CoverageState.REFERRAL_ONLY,
        RuleReviewState.UNREVIEWED,
        None,
        None,
        None,
        (),
        ("child age", "parent activity", "household unit", "income", "provider and care schedule"),
        ("care4kids",),
        (),
        "No Care 4 Kids eligibility, copayment, or provider rules are evaluated.",
    ),
}


def route_program(program: ProgramId, state: str) -> ProgramRoute | None:
    """Return an official starting link for CT; other states require further research."""
    if state.upper() != "CT":
        return None
    return CT_ROUTES.get(program)
