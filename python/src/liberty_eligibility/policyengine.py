"""Optional local PolicyEngine reference adapter for deliberately synthetic SNAP cases.

This adapter is not an eligibility screen. It creates one simplified SPM unit and intentionally
does not accept a production Household object, preventing accidental use as the live site engine.
"""

from __future__ import annotations

from importlib import import_module, metadata
from typing import Any, Literal

from pydantic import Field

from .models import StrictModel

POLICYENGINE_VERSION = "2.154.2"
POLICYENGINE_LICENSE = "AGPL-3.0 (PyPI classifier: AGPLv3)"
POLICYENGINE_VARIABLES = ("is_snap_eligible", "snap")


class SyntheticPerson(StrictModel):
    age: int = Field(ge=0, le=120)
    employment_income_annual: float = Field(ge=0)


class SyntheticSnapCase(StrictModel):
    synthetic_only: Literal[True]
    tax_year: int = Field(ge=2022, le=2036)
    state: Literal["CT"]
    people: list[SyntheticPerson] = Field(min_length=1, max_length=10)


class PolicyEngineUnavailable(RuntimeError):
    """Raised when the optional package is missing or the pinned API differs."""


def adapter_status() -> dict[str, Any]:
    """Report optional dependency facts without importing or downloading it."""
    try:
        installed_version = metadata.version("policyengine-us")
    except metadata.PackageNotFoundError:
        return {
            "available": False,
            "required_version": POLICYENGINE_VERSION,
            "license": POLICYENGINE_LICENSE,
            "reason": "Optional PolicyEngine dependency is not installed.",
        }
    return {
        "available": installed_version == POLICYENGINE_VERSION,
        "installed_version": installed_version,
        "required_version": POLICYENGINE_VERSION,
        "license": POLICYENGINE_LICENSE,
        "reason": None if installed_version == POLICYENGINE_VERSION else "Installed version differs from the pinned adapter version.",
    }


def _situation(case: SyntheticSnapCase) -> dict[str, Any]:
    year = case.tax_year
    member_ids = [f"synthetic_person_{index + 1}" for index in range(len(case.people))]
    people: dict[str, dict[str, dict[int, Any]]] = {}
    for member_id, person in zip(member_ids, case.people, strict=True):
        people[member_id] = {
            "age": {year: person.age},
            "employment_income": {year: person.employment_income_annual},
        }
    members = {"members": member_ids}
    return {
        "people": people,
        "spm_units": {"synthetic_spm_unit": dict(members)},
        "families": {"synthetic_family": dict(members)},
        "marital_units": {"synthetic_marital_unit": dict(members)},
        "tax_units": {"synthetic_tax_unit": dict(members)},
        "households": {
            "synthetic_household": {
                **members,
                "state_name": {year: "CT"},
            }
        },
    }


def calculate_synthetic_snap_reference(
    case: SyntheticSnapCase,
    *,
    simulation_class: Any | None = None,
) -> dict[str, Any]:
    """Run the pinned PolicyEngine SNAP outputs locally for synthetic values only.

    The fixture omits many SNAP facts, including immigration, deductions, expenses, assets,
    student/work rules and member-specific eligibility. Results are useful only for API parity
    experiments; they must never be presented to a visitor as an eligibility result or estimate.
    """
    status = adapter_status()
    if not status["available"]:
        if simulation_class is None:
            raise PolicyEngineUnavailable(status["reason"] or "Pinned PolicyEngine package unavailable.")
    if simulation_class is None:
        try:
            simulation_class = import_module("policyengine_us").Simulation
        except (ImportError, AttributeError) as exc:
            raise PolicyEngineUnavailable("Pinned PolicyEngine Simulation API is unavailable.") from exc

    simulation = simulation_class(situation=_situation(case))
    eligible = simulation.calculate("is_snap_eligible", period=case.tax_year)
    monthly_amount = simulation.calculate("snap", period=case.tax_year)
    eligible_value = bool(eligible.item() if hasattr(eligible, "item") else eligible)
    amount_value = float(monthly_amount.item() if hasattr(monthly_amount, "item") else monthly_amount)
    return {
        "status": "reference_only",
        "model": "policyengine-us",
        "model_version": POLICYENGINE_VERSION,
        "tax_year": case.tax_year,
        "state": case.state,
        "variables": {
            "is_snap_eligible": eligible_value,
            "snap_monthly_usd": amount_value,
        },
        "limitations": [
            "Synthetic reference case only; not an eligibility decision or benefit promise.",
            "SNAP variables exist in the US model package, but Connecticut implementation was not verified.",
            "Single simplified SPM unit; program unit composition is not validated for a real case.",
            "Immigration, deductions, expenses, assets, student/work rules and other facts are omitted.",
            "Model output and statutory/agency rules may differ; verify current official sources.",
        ],
    }
