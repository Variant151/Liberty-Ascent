"""Conservative rule evaluation. CT's production registry has no active rules."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from enum import StrEnum

from pydantic import Field, HttpUrl, model_validator

from .models import Household, ProgramId, StrictModel, UnitKind
from .normalize import annual_gross_income, monthly_income
from .programs import CT_ROUTES

MAX_RULE_AGE_DAYS = 366


class RuleStatus(StrEnum):
    DRAFT = "draft"
    VERIFIED = "verified"


class RuleMetadata(StrictModel):
    program: ProgramId
    state: str = Field(pattern=r"^[A-Z]{2}$")
    version: str = Field(min_length=1)
    status: RuleStatus
    effective_from: date
    effective_to: date | None = None
    reviewed_on: date
    source_owners: list[str] = Field(min_length=1)
    source_urls: list[HttpUrl] = Field(min_length=1)
    required_fields: list[str] = Field(min_length=1)
    assumptions: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def valid_metadata(self) -> "RuleMetadata":
        if self.effective_to and self.effective_to < self.effective_from:
            raise ValueError("effective_to must be on or after effective_from")
        if any(not owner.strip() for owner in self.source_owners):
            raise ValueError("source owners cannot be blank")
        if any(not field.strip() for field in self.required_fields):
            raise ValueError("required field IDs cannot be blank")
        return self


class IncomeCeilingRule(StrictModel):
    metadata: RuleMetadata
    unit_kind: UnitKind
    max_annual_gross_income: Decimal = Field(ge=0)


class LinearMonthlyEstimateRule(StrictModel):
    """Generic formula container; never populated with CT policy by default."""

    metadata: RuleMetadata
    unit_kind: UnitKind
    base_monthly_amount: Decimal = Field(ge=0)
    monthly_income_reduction_rate: Decimal = Field(ge=0, le=1)


class ScreeningStatus(StrEnum):
    POTENTIAL_MATCH = "potential_match"
    NEEDS_MORE_INFORMATION = "needs_more_information"
    RULE_NOT_CURRENT = "rule_not_current"
    NOT_EVALUATED = "not_evaluated"


class ScreeningResult(StrictModel):
    program: ProgramId
    status: ScreeningStatus
    coverage: str | None = None
    rule_review_state: str | None = None
    explanation: str
    missing_facts: list[str] = Field(default_factory=list)
    rule_version: str | None = None
    effective_from: date | None = None
    effective_to: date | None = None
    required_fields: list[str] = Field(default_factory=list)
    source_owners: list[str] = Field(default_factory=list)
    candidate_facts_for_review: list[str] = Field(default_factory=list)
    source_urls: list[str] = Field(default_factory=list)
    resource_ids: list[str] = Field(default_factory=list)
    form_ids: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)


class EstimateResult(StrictModel):
    program: ProgramId
    status: ScreeningStatus
    amount_monthly: Decimal | None = None
    currency: str = "USD"
    explanation: str
    missing_facts: list[str] = Field(default_factory=list)
    rule_version: str | None = None
    effective_from: date | None = None
    effective_to: date | None = None
    required_fields: list[str] = Field(default_factory=list)
    source_owners: list[str] = Field(default_factory=list)
    source_urls: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)


def _metadata_result(metadata: RuleMetadata, assessment_date: date) -> ScreeningStatus | None:
    if metadata.status is not RuleStatus.VERIFIED:
        return ScreeningStatus.NOT_EVALUATED
    if metadata.state != "CT" or assessment_date < metadata.effective_from:
        return ScreeningStatus.RULE_NOT_CURRENT
    if metadata.reviewed_on > assessment_date:
        return ScreeningStatus.RULE_NOT_CURRENT
    if metadata.effective_to and assessment_date > metadata.effective_to:
        return ScreeningStatus.RULE_NOT_CURRENT
    if (assessment_date - metadata.reviewed_on).days > MAX_RULE_AGE_DAYS:
        return ScreeningStatus.RULE_NOT_CURRENT
    return None


def _sources(rule: RuleMetadata) -> list[str]:
    return [str(url) for url in rule.source_urls]


def _result(
    program: ProgramId,
    status: ScreeningStatus,
    explanation: str,
    rule: RuleMetadata | None = None,
    missing_facts: list[str] | None = None,
) -> ScreeningResult:
    route = CT_ROUTES.get(program)
    return ScreeningResult(
        program=program,
        status=status,
        coverage=route.coverage.value if route else None,
        rule_review_state=(rule.status.value if rule else route.rule_review_state.value if route else None),
        explanation=explanation,
        missing_facts=missing_facts or [],
        rule_version=rule.version if rule else None,
        effective_from=rule.effective_from if rule else route.effective_from if route else None,
        effective_to=rule.effective_to if rule else route.effective_to if route else None,
        required_fields=rule.required_fields if rule else (list(route.required_fields) if route else []),
        source_owners=rule.source_owners if rule else ([route.agency] if route else []),
        candidate_facts_for_review=list(route.candidate_facts_for_review) if route else [],
        source_urls=_sources(rule) if rule else ([route.url] if route else []),
        resource_ids=list(route.resource_ids) if route else [],
        form_ids=list(route.form_ids) if route else [],
        assumptions=rule.assumptions if rule else [],
        limitations=rule.limitations if rule else [],
    )


def assess_program(
    household: Household,
    program: ProgramId,
    rule: IncomeCeilingRule | None = None,
) -> ScreeningResult:
    """Evaluate only an explicitly verified rule; otherwise return not_evaluated."""
    route = CT_ROUTES.get(program)
    if household.state != "CT" or route is None:
        return _result(program, ScreeningStatus.NOT_EVALUATED, "No reviewed rule is available for this state.")
    if rule is None:
        return _result(
            program,
            ScreeningStatus.NOT_EVALUATED,
            route.limitation,
            missing_facts=["Connecticut program-specific rules and member units need source review."],
        )
    metadata = rule.metadata
    if metadata.program is not program or metadata.state != household.state:
        return _result(program, ScreeningStatus.NOT_EVALUATED, "The rule does not match this program and state.", metadata)
    stale = _metadata_result(metadata, household.assessment_date)
    if stale:
        return _result(program, stale, "The rule is draft, outside its effective period, or stale.", metadata)

    units = [unit for unit in household.units if program in unit.programs and unit.kind is rule.unit_kind]
    if len(units) != 1:
        return _result(
            program,
            ScreeningStatus.NEEDS_MORE_INFORMATION,
            "A single program-specific household unit is required for this screen.",
            metadata,
            ["program_unit_membership"],
        )
    supported_required_fields = {"income.gross_amount", "income.frequency"}
    unsupported_fields = sorted(set(metadata.required_fields) - supported_required_fields)
    if unsupported_fields:
        return _result(
            program,
            ScreeningStatus.NEEDS_MORE_INFORMATION,
            "This engine does not yet validate every fact required by the rule.",
            metadata,
            unsupported_fields,
        )
    unit_incomes = [item for item in household.incomes if item.unit_id == units[0].unit_id]
    income_members = {item.member_id for item in unit_incomes}
    missing_member_records = sorted(set(units[0].member_ids) - income_members)
    if not unit_incomes or missing_member_records or any(
        ("income.gross_amount" in metadata.required_fields and item.gross_amount.value is None)
        or ("income.frequency" in metadata.required_fields and item.frequency.value is None)
        for item in unit_incomes
    ):
        missing = sorted(
            fact
            for item in unit_incomes
            for fact, answer in (
                ("income.gross_amount", item.gross_amount),
                ("income.frequency", item.frequency),
            )
            if fact in metadata.required_fields and answer.value is None
        )
        missing.extend(f"income:member:{member_id}" for member_id in missing_member_records)
        if not unit_incomes:
            missing = list(metadata.required_fields)
            missing.extend(f"income:member:{member_id}" for member_id in units[0].member_ids)
        return _result(
            program,
            ScreeningStatus.NEEDS_MORE_INFORMATION,
            "A required income fact is unknown, skipped, or missing; it was not treated as zero.",
            metadata,
            missing,
        )
    income = annual_gross_income(household, units[0].unit_id)
    if income is None:
        missing = [
            f"income:{item.member_id}:{item.source.value}"
            for item in household.incomes
            if item.unit_id == units[0].unit_id
            and (item.gross_amount.value is None or item.frequency.value is None)
        ]
        if not missing:
            missing = ["known_income_sources_and_frequencies"]
        return _result(
            program,
            ScreeningStatus.NEEDS_MORE_INFORMATION,
            "Income is unknown, skipped, or not provided; it was not treated as zero.",
            metadata,
            missing,
        )
    if income <= rule.max_annual_gross_income:
        return _result(
            program,
            ScreeningStatus.POTENTIAL_MATCH,
            "The household is within this rule's income screen only; other eligibility factors still need review.",
            metadata,
        )
    return _result(
        program,
        ScreeningStatus.NEEDS_MORE_INFORMATION,
        "This income screen alone cannot determine eligibility; verify all program rules with the agency.",
        metadata,
        ["other_program_eligibility_factors"],
    )


def estimate_benefit(
    household: Household,
    program: ProgramId,
    rule: LinearMonthlyEstimateRule | None = None,
) -> EstimateResult:
    """Calculate only an explicit verified formula; no CT benefit formula is bundled."""
    if rule is None:
        return EstimateResult(
            program=program,
            status=ScreeningStatus.NOT_EVALUATED,
            explanation="No verified Connecticut benefit formula is available; no amount was estimated.",
            missing_facts=["current_official_benefit_formula"],
            source_urls=[CT_ROUTES[program].url] if program in CT_ROUTES else [],
            source_owners=[CT_ROUTES[program].agency] if program in CT_ROUTES else [],
            limitations=["This package does not estimate or promise a benefit amount."],
        )
    metadata = rule.metadata
    missing_facts: list[str] = []
    if metadata.program is not program or metadata.state != household.state:
        status = ScreeningStatus.NOT_EVALUATED
        explanation = "The estimate rule does not match this program and state."
    elif set(metadata.required_fields) - {"income.gross_amount", "income.frequency"}:
        status = ScreeningStatus.NEEDS_MORE_INFORMATION
        explanation = "This engine does not yet validate every fact required by the estimate formula."
        missing_facts = sorted(set(metadata.required_fields) - {"income.gross_amount", "income.frequency"})
    else:
        stale = _metadata_result(metadata, household.assessment_date)
        if stale:
            status = stale
            explanation = "The estimate rule is draft, outside its effective period, or stale."
        else:
            units = [unit for unit in household.units if program in unit.programs and unit.kind is rule.unit_kind]
            unit_incomes = [item for item in household.incomes if units and item.unit_id == units[0].unit_id]
            income_members = {item.member_id for item in unit_incomes}
            complete_member_coverage = bool(units) and set(units[0].member_ids).issubset(income_members)
            monthly_values = [monthly_income(item) for item in unit_incomes]
            if len(units) != 1 or not complete_member_coverage or not monthly_values or any(value is None for value in monthly_values):
                status = ScreeningStatus.NEEDS_MORE_INFORMATION
                explanation = "A complete program unit and known income are required; no amount was estimated."
                missing_facts = ["income.gross_amount", "income.frequency"]
                if len(units) == 1:
                    missing_facts.extend(
                        f"income:member:{member_id}"
                        for member_id in sorted(set(units[0].member_ids) - income_members)
                    )
            else:
                total_income = sum(monthly_values, start=Decimal("0"))
                amount = max(Decimal("0"), rule.base_monthly_amount - rule.monthly_income_reduction_rate * total_income)
                return EstimateResult(
                    program=program,
                    status=ScreeningStatus.POTENTIAL_MATCH,
                    amount_monthly=amount,
                    explanation="Synthetic-rule estimate only; confirm the formula and household facts with the agency.",
                    effective_from=metadata.effective_from,
                    effective_to=metadata.effective_to,
                    required_fields=metadata.required_fields,
                    source_owners=metadata.source_owners,
                    rule_version=metadata.version,
                    source_urls=_sources(metadata),
                    assumptions=metadata.assumptions,
                    limitations=metadata.limitations + ["This is not an agency determination or guaranteed payment."],
                )
    return EstimateResult(
        program=program,
        status=status,
        explanation=explanation,
        missing_facts=missing_facts,
        effective_from=metadata.effective_from,
        effective_to=metadata.effective_to,
        required_fields=metadata.required_fields,
        source_owners=metadata.source_owners,
        rule_version=metadata.version,
        source_urls=_sources(metadata),
        assumptions=metadata.assumptions,
        limitations=metadata.limitations,
    )
