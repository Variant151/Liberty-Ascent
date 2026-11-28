from __future__ import annotations

import json
from datetime import date
from decimal import Decimal
from pathlib import Path
import subprocess
import sys

import pytest
from pydantic import ValidationError

from liberty_eligibility.assessment import (
    IncomeCeilingRule,
    LinearMonthlyEstimateRule,
    RuleMetadata,
    RuleStatus,
    ScreeningStatus,
    assess_program,
    estimate_benefit,
)
from liberty_eligibility.models import (
    Answer,
    AnswerState,
    Household,
    IncomeFrequency,
    IncomeRecord,
    ProgramId,
    UnitKind,
)
from liberty_eligibility.normalize import annualize_income, annual_gross_income, monthly_income
from liberty_eligibility.policyengine import (
    PolicyEngineUnavailable,
    SyntheticSnapCase,
    calculate_synthetic_snap_reference,
)
from liberty_eligibility.programs import route_program

FIXTURES = Path(__file__).parents[1] / "fixtures"


def load_household(name: str) -> Household:
    return Household.model_validate_json((FIXTURES / name).read_text(encoding="utf-8"))


def rule_metadata(*, reviewed_on: date = date(2026, 11, 27), verified: bool = True) -> RuleMetadata:
    return RuleMetadata(
        program=ProgramId.SNAP,
        state="CT",
        version="synthetic-1",
        status=RuleStatus.VERIFIED if verified else RuleStatus.DRAFT,
        effective_from=date(2026, 1, 1),
        effective_to=date(2026, 12, 31),
        reviewed_on=reviewed_on,
        source_owners=["Synthetic-only test fixture"],
        source_urls=["https://example.invalid/synthetic-test-only"],
        required_fields=["income.gross_amount", "income.frequency"],
        assumptions=["Synthetic rule fixture only"],
        limitations=["Never use as a real policy rule"],
    )


def test_schema_fixture_and_explicit_unknown_states() -> None:
    household = load_household("synthetic_ct_snap_unknown_income.json")
    assert household.members[0].age.state is AnswerState.KNOWN
    assert household.incomes[0].gross_amount.state is AnswerState.UNKNOWN
    assert annualize_income(household.incomes[0]) is None
    result = assess_program(
        household,
        ProgramId.SNAP,
        IncomeCeilingRule(metadata=rule_metadata(), unit_kind=UnitKind.SPM_UNIT, max_annual_gross_income=Decimal("30000")),
    )
    assert result.status is ScreeningStatus.NEEDS_MORE_INFORMATION
    assert result.missing_facts == ["income.frequency", "income.gross_amount"]
    assert "not treated as zero" in result.explanation


@pytest.mark.parametrize(
    ("frequency", "amount", "hours", "expected"),
    [
        (IncomeFrequency.ANNUAL, "52000", None, "52000"),
        (IncomeFrequency.MONTHLY, "1000", None, "12000"),
        (IncomeFrequency.TWICE_MONTHLY, "1000", None, "24000"),
        (IncomeFrequency.BIWEEKLY, "1000", None, "26000"),
        (IncomeFrequency.WEEKLY, "500", None, "26000"),
        (IncomeFrequency.HOURLY, "20", "30", "31200"),
    ],
)
def test_income_frequency_normalization(frequency, amount, hours, expected) -> None:
    record = IncomeRecord(
        member_id="member_1",
        unit_id="unit_snap_1",
        source="employment",
        gross_amount=Answer[Decimal].known(Decimal(amount)),
        frequency=Answer[IncomeFrequency].known(frequency),
        hours_per_week=Answer[Decimal].known(Decimal(hours)) if hours else Answer[Decimal].unknown(),
    )
    assert annualize_income(record) == Decimal(expected)
    assert monthly_income(record) == Decimal(expected) / Decimal("12")


def test_hourly_income_requires_hours_and_negative_amount_is_rejected() -> None:
    with pytest.raises(ValidationError):
        IncomeRecord(
            member_id="member_1",
            unit_id="unit_snap_1",
            source="employment",
            gross_amount=Answer[Decimal].known(Decimal("20")),
            frequency=Answer[IncomeFrequency].known(IncomeFrequency.HOURLY),
        )
    with pytest.raises(ValidationError):
        IncomeRecord(
            member_id="member_1",
            unit_id="unit_snap_1",
            source="employment",
            gross_amount=Answer[Decimal].known(Decimal("-1")),
            frequency=Answer[IncomeFrequency].known(IncomeFrequency.MONTHLY),
        )


def test_anonymous_schema_rejects_identifying_fields_and_bad_units() -> None:
    raw = json.loads((FIXTURES / "synthetic_ct_snap_adult.json").read_text())
    raw["members"][0]["name"] = "Not allowed"
    with pytest.raises(ValidationError):
        Household.model_validate(raw)
    raw = json.loads((FIXTURES / "synthetic_ct_snap_adult.json").read_text())
    raw["incomes"][0]["member_id"] = "member_999"
    with pytest.raises(ValidationError):
        Household.model_validate(raw)


def test_unknown_and_skipped_are_distinct_and_cannot_carry_a_value() -> None:
    assert Answer[int].unknown().state is AnswerState.UNKNOWN
    assert Answer[int].skipped().state is AnswerState.SKIPPED
    with pytest.raises(ValidationError):
        Answer[int](state="skipped", value=0)


def test_missing_member_income_is_not_summed_as_zero_but_explicit_no_income_is() -> None:
    raw = json.loads((FIXTURES / "synthetic_ct_snap_adult.json").read_text())
    raw["members"].append(
        {
            "member_id": "member_2",
            "relationship": "child",
            "age": {"state": "known", "value": 10},
        }
    )
    raw["units"][0]["member_ids"].append("member_2")
    household_missing = Household.model_validate(raw)
    rule = IncomeCeilingRule(
        metadata=rule_metadata(),
        unit_kind=UnitKind.SPM_UNIT,
        max_annual_gross_income=Decimal("30000"),
    )
    result = assess_program(household_missing, ProgramId.SNAP, rule)
    assert result.status is ScreeningStatus.NEEDS_MORE_INFORMATION
    assert "income:member:member_2" in result.missing_facts
    assert annual_gross_income(household_missing, "unit_snap_1") is None

    raw["incomes"].append(
        {
            "member_id": "member_2",
            "unit_id": "unit_snap_1",
            "source": "no_income",
            "gross_amount": {"state": "known", "value": "0"},
            "frequency": {"state": "known", "value": "annual"},
        }
    )
    household_explicit_zero = Household.model_validate(raw)
    assert annual_gross_income(household_explicit_zero, "unit_snap_1") == Decimal("26000.00")

    raw["incomes"].append(
        {
            "member_id": "member_2",
            "unit_id": "unit_snap_1",
            "source": "employment",
            "gross_amount": {"state": "known", "value": "10"},
            "frequency": {"state": "known", "value": "weekly"},
        }
    )
    with pytest.raises(ValidationError, match="no_income cannot be combined"):
        Household.model_validate(raw)


def test_verified_income_rule_only_returns_a_potential_match() -> None:
    household = load_household("synthetic_ct_snap_adult.json")
    assert annual_gross_income(household, "unit_snap_1") == Decimal("26000.00")
    rule = IncomeCeilingRule(
        metadata=rule_metadata(),
        unit_kind=UnitKind.SPM_UNIT,
        max_annual_gross_income=Decimal("26000"),
    )
    result = assess_program(household, ProgramId.SNAP, rule)
    assert result.status is ScreeningStatus.POTENTIAL_MATCH
    assert "other eligibility factors" in result.explanation


def test_screen_uses_program_unit_not_all_household_income_and_is_deterministic() -> None:
    raw = json.loads((FIXTURES / "synthetic_ct_snap_adult.json").read_text())
    raw["units"].append(
        {
            "unit_id": "unit_husky_1",
            "kind": "tax_unit",
            "programs": ["husky"],
            "member_ids": ["member_1"],
        }
    )
    raw["incomes"].append(
        {
            "member_id": "member_1",
            "unit_id": "unit_husky_1",
            "source": "pension",
            "gross_amount": {"state": "known", "value": "5000"},
            "frequency": {"state": "known", "value": "annual"},
        }
    )
    household = Household.model_validate(raw)
    rule = IncomeCeilingRule(
        metadata=rule_metadata(),
        unit_kind=UnitKind.SPM_UNIT,
        max_annual_gross_income=Decimal("26000"),
    )
    first = assess_program(household, ProgramId.SNAP, rule).model_dump(mode="json")
    second = assess_program(household, ProgramId.SNAP, rule).model_dump(mode="json")
    assert first == second
    assert first["status"] == "potential_match"
    assert annual_gross_income(household, "unit_snap_1") == Decimal("26000.00")


def test_draft_stale_and_future_rules_do_not_evaluate() -> None:
    household = load_household("synthetic_ct_snap_adult.json")
    for metadata in (
        rule_metadata(verified=False),
        rule_metadata(reviewed_on=date(2024, 1, 1)),
    ):
        rule = IncomeCeilingRule(metadata=metadata, unit_kind=UnitKind.SPM_UNIT, max_annual_gross_income=Decimal("999999"))
        expected = ScreeningStatus.NOT_EVALUATED if metadata.status is RuleStatus.DRAFT else ScreeningStatus.RULE_NOT_CURRENT
        assert assess_program(household, ProgramId.SNAP, rule).status is expected
    future = IncomeCeilingRule(
        metadata=rule_metadata().model_copy(
            update={"effective_from": date(2027, 1, 1), "effective_to": date(2027, 12, 31)}
        ),
        unit_kind=UnitKind.SPM_UNIT,
        max_annual_gross_income=Decimal("999999"),
    )
    assert assess_program(household, ProgramId.SNAP, future).status is ScreeningStatus.RULE_NOT_CURRENT
    reviewed_in_future = IncomeCeilingRule(
        metadata=rule_metadata().model_copy(update={"reviewed_on": date(2027, 1, 1)}),
        unit_kind=UnitKind.SPM_UNIT,
        max_annual_gross_income=Decimal("999999"),
    )
    assert assess_program(household, ProgramId.SNAP, reviewed_in_future).status is ScreeningStatus.RULE_NOT_CURRENT


def test_no_ct_policy_rule_or_estimate_is_embedded() -> None:
    household = load_household("synthetic_ct_snap_adult.json")
    screen = assess_program(household, ProgramId.SNAP)
    estimate = estimate_benefit(household, ProgramId.SNAP)
    assert screen.status is ScreeningStatus.NOT_EVALUATED
    assert estimate.status is ScreeningStatus.NOT_EVALUATED
    assert estimate.amount_monthly is None


def test_explicit_synthetic_estimate_formula_and_unit_boundary() -> None:
    household = load_household("synthetic_ct_snap_adult.json")
    rule = LinearMonthlyEstimateRule(
        metadata=rule_metadata(),
        unit_kind=UnitKind.SPM_UNIT,
        base_monthly_amount=Decimal("500"),
        monthly_income_reduction_rate=Decimal("0.1"),
    )
    result = estimate_benefit(household, ProgramId.SNAP, rule)
    assert result.amount_monthly == Decimal("283.3333333333333333333333333")
    assert result.status is ScreeningStatus.POTENTIAL_MATCH
    assert result.limitations[-1].startswith("This is not an agency")


def test_connecticut_routes_are_referrals_only_and_non_ct_is_unmapped() -> None:
    for program in ProgramId:
        route = route_program(program, "CT")
        assert route is not None
        assert route.coverage.value == "referral_only"
        assert route.rule_version is None
    assert route_program(ProgramId.SNAP, "MA") is None


def test_policyengine_adapter_builds_mocked_local_synthetic_case() -> None:
    case = SyntheticSnapCase(
        synthetic_only=True,
        tax_year=2026,
        state="CT",
        people=[{"age": 34, "employment_income_annual": 26000}],
    )
    seen = {}

    class FakeValue:
        def __init__(self, value):
            self.value = value

        def item(self):
            return self.value

    class FakeSimulation:
        def __init__(self, *, situation):
            seen["situation"] = situation

        def calculate(self, variable, *, period):
            seen.setdefault("calls", []).append((variable, period))
            return FakeValue(True if variable == "is_snap_eligible" else 150.0)

    result = calculate_synthetic_snap_reference(case, simulation_class=FakeSimulation)
    assert result["status"] == "reference_only"
    assert result["variables"] == {"is_snap_eligible": True, "snap_monthly_usd": 150.0}
    assert seen["calls"] == [("is_snap_eligible", 2026), ("snap", 2026)]
    assert seen["situation"]["households"]["synthetic_household"]["state_name"][2026] == "CT"
    assert "employment_income" in seen["situation"]["people"]["synthetic_person_1"]


def test_policyengine_result_has_material_scope_warnings() -> None:
    case = SyntheticSnapCase(
        synthetic_only=True,
        tax_year=2026,
        state="CT",
        people=[{"age": 34, "employment_income_annual": 26000}],
    )

    class FakeSimulation:
        def __init__(self, *, situation):
            pass

        def calculate(self, variable, *, period):
            return 10 if variable == "snap" else False

    result = calculate_synthetic_snap_reference(case, simulation_class=FakeSimulation)
    assert any("not an eligibility decision" in warning for warning in result["limitations"])
    assert any("omitted" in warning for warning in result["limitations"])


def test_cli_is_structured_does_not_echo_household_answers_or_call_network() -> None:
    package_dir = Path(__file__).parents[1]
    result = subprocess.run(
        [sys.executable, "-m", "liberty_eligibility.cli", "fixtures/synthetic_ct_snap_adult.json", "--program", "snap"],
        cwd=package_dir,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0
    payload = json.loads(result.stdout)
    assert payload["screening"]["status"] == "not_evaluated"
    assert payload["estimate"]["amount_monthly"] is None
    assert "500.00" not in result.stdout
    assert "member_1" not in result.stdout


def test_generated_json_schema_matches_committed_contract() -> None:
    package_dir = Path(__file__).parents[1]
    result = subprocess.run(
        [sys.executable, "scripts/export_schema.py", "--check"],
        cwd=package_dir,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    schema_path = package_dir / "schemas" / "household.v1.schema.json"
    assert json.loads(schema_path.read_text(encoding="utf-8"))["title"] == "Household"


def test_policyengine_missing_optional_dependency_is_a_clear_error(monkeypatch) -> None:
    import liberty_eligibility.policyengine as adapter

    monkeypatch.setattr(
        adapter,
        "adapter_status",
        lambda: {
            "available": False,
            "reason": "Optional PolicyEngine dependency is not installed.",
        },
    )
    case = SyntheticSnapCase(
        synthetic_only=True,
        tax_year=2026,
        state="CT",
        people=[{"age": 34, "employment_income_annual": 26000}],
    )
    with pytest.raises(PolicyEngineUnavailable, match="not installed"):
        adapter.calculate_synthetic_snap_reference(case)
