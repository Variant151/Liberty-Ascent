"""
Unified FastAPI Backend for Liberty Ascent & Connecticut Benefits Cliff Calculator.

Run locally:
    uvicorn backend.api:app --reload --port 8000
"""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.ct_rules import (
    MAX_ADULTS,
    HouseholdProfile,
    build_agency_talking_points,
    compare_scenarios,
    evaluate_household,
    map_screener_to_profile,
    sweep_cliff_curve,
)
from backend.pdf_report import generate_pdf_bytes

app = FastAPI(
    title="Liberty Ascent — Connecticut Benefits & Cliff Calculator API",
    version="2026.12.03",
    description="Unified 2026-2027 CT benefits engine and 1-page agency PDF generator.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HouseholdInputSchema(BaseModel):
    annual_gross_income: float = Field(38000.0, ge=0, le=500000)
    proposed_income: Optional[float] = Field(None, ge=0, le=500000)
    adults: int = Field(1, ge=1, le=MAX_ADULTS)
    married_filing_jointly: bool = False
    children_infant_toddler: int = Field(1, ge=0, le=6)
    children_preschool: int = Field(0, ge=0, le=6)
    children_school_age: int = Field(1, ge=0, le=6)
    children_teen: int = Field(0, ge=0, le=6)
    pregnant: bool = False
    elderly_or_disabled: bool = False
    region: str = "north_central"
    monthly_rent_mortgage: float = Field(1550.0, ge=0, le=10000)
    utility_type: str = "heat_cool"
    care4kids_enrolled: bool = False
    uses_childcare: bool = True
    include_health_value_in_net: bool = True
    scenario_label: str = "Connecticut Household Income Change Analysis"
    applicant_name: str = ""
    town: str = ""
    target_agency: str = "all"
    include_talking_points_page: bool = True
    food_apart_adults: int = Field(0, ge=0, lt=MAX_ADULTS)
    food_apart_income: float = Field(0.0, ge=0, le=500000)
    food_elderly_or_disabled: Optional[bool] = None
    tax_apart_adults: int = Field(0, ge=0, lt=MAX_ADULTS)
    tax_apart_income: float = Field(0.0, ge=0, le=500000)
    tax_pregnant: Optional[bool] = None
    session_id: Optional[str] = None
    source: str = "calculator"


def _to_profile(payload: HouseholdInputSchema) -> HouseholdProfile:
    return HouseholdProfile(
        annual_gross_income=payload.annual_gross_income,
        adults=payload.adults,
        married_filing_jointly=payload.married_filing_jointly,
        children_infant_toddler=payload.children_infant_toddler,
        children_preschool=payload.children_preschool,
        children_school_age=payload.children_school_age,
        children_teen=payload.children_teen,
        pregnant=payload.pregnant,
        elderly_or_disabled=payload.elderly_or_disabled,
        region=payload.region,
        monthly_rent_mortgage=payload.monthly_rent_mortgage,
        utility_type=payload.utility_type,
        care4kids_enrolled=payload.care4kids_enrolled,
        uses_childcare=payload.uses_childcare,
        include_health_value_in_net=payload.include_health_value_in_net,
        applicant_name=payload.applicant_name,
        town=payload.town,
        target_agency=payload.target_agency,
        include_talking_points_page=payload.include_talking_points_page,
        food_apart_adults=payload.food_apart_adults,
        food_apart_income=payload.food_apart_income,
        food_elderly_or_disabled=payload.food_elderly_or_disabled,
        tax_apart_adults=payload.tax_apart_adults,
        tax_apart_income=payload.tax_apart_income,
        tax_pregnant=payload.tax_pregnant,
    )


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "policy_year": "2026-2027",
        "refreshed_on": "2026-12-24",
    }


@app.post("/api/calculate")
def api_calculate(payload: HouseholdInputSchema):
    return asdict(evaluate_household(_to_profile(payload)))


@app.post("/api/compare")
def api_compare(payload: HouseholdInputSchema):
    proposed = payload.proposed_income if payload.proposed_income is not None else payload.annual_gross_income + 10000
    return compare_scenarios(_to_profile(payload), proposed)


@app.post("/api/cliff-curve")
def api_cliff_curve(payload: HouseholdInputSchema, max_income: int = 130000, step: int = 2000):
    return {"points": sweep_cliff_curve(_to_profile(payload), 0, max_income, step)}


@app.post("/api/talking-points")
def api_talking_points(payload: dict):
    prof = map_screener_to_profile(payload)
    prop = payload.get("proposed_income")
    proposed = prof.annual_gross_income if prop is None else float(prop)
    cmp = compare_scenarios(prof, proposed)
    return build_agency_talking_points(prof, cmp, target_agency=payload.get("target_agency") or prof.target_agency)


@app.post("/api/report/pdf")
def api_report_pdf(payload: dict):
    prof = map_screener_to_profile(payload)
    prop = payload.get("proposed_income")
    proposed = prof.annual_gross_income if prop is None else float(prop)
    pdf_bytes = generate_pdf_bytes(
        prof,
        proposed_income=proposed,
        scenario_label=str(payload.get("scenario_label") or "Personal Income & Benefits Summary"),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=CT-Agency-Benefits-Packet-2026.pdf"},
    )


SITE_ROOT = Path(__file__).resolve().parent.parent
app.mount("/", StaticFiles(directory=str(SITE_ROOT), html=True), name="site")
