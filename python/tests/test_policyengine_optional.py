"""Runs only with `uv sync --extra policyengine`; never downloads or calls hosted APIs."""

from importlib import metadata

import pytest

pytest.importorskip("policyengine_us")

from liberty_eligibility.policyengine import (  # noqa: E402
    POLICYENGINE_VERSION,
    SyntheticSnapCase,
    calculate_synthetic_snap_reference,
)


def test_pinned_policyengine_runs_local_synthetic_snap_reference() -> None:
    assert metadata.version("policyengine-us") == POLICYENGINE_VERSION
    case = SyntheticSnapCase(
        synthetic_only=True,
        tax_year=2026,
        state="CT",
        people=[{"age": 34, "employment_income_annual": 26000}],
    )
    result = calculate_synthetic_snap_reference(case)
    assert result["status"] == "reference_only"
    assert result["model_version"] == "2.154.2"
    assert set(result["variables"]) == {"is_snap_eligible", "snap_monthly_usd"}
    assert isinstance(result["variables"]["is_snap_eligible"], bool)
    assert isinstance(result["variables"]["snap_monthly_usd"], float)
    assert all(result["limitations"])
