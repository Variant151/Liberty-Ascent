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
    HouseholdProfile,
    build_agency_talking_points,
    compare_scenarios,
    evaluate_household,
    map_screener_to_profile,
    sweep_cliff_curve,
)
from backend.d1_client import CloudflareD1Client
from backend.pdf_report import generate_pdf_bytes

app = FastAPI(
    title="Liberty Ascent — Connecticut Benefits & Cliff Calculator API",
    version="2026.12.03",
    description="Unified 2026-2027 CT benefits engine, 1-page agency PDF generator, and Cloudflare D1 analytics.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

d1_client = CloudflareD1Client()


class HouseholdInputSchema(BaseModel):
    annual_gross_income: float = Field(38000.0, ge=0, le=500000)
    proposed_income: Optional[float] = Field(None, ge=0, le=500000)
    adults: int = Field(1, ge=1, le=2)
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
    )


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "policy_year": "2026-2027",
        "refreshed_on": "2026-12-03",
        "d1_connected": d1_client.use_remote_d1,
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


@app.post("/api/calculator/submissions")
@app.post("/api/submissions")
def api_save_submission(payload: dict):
    inp = payload.get("input", payload)
    cmp = payload.get("comparison")
    if cmp is None:
        schema = HouseholdInputSchema(**inp)
        proposed = schema.proposed_income if schema.proposed_income is not None else schema.annual_gross_income + 10000
        cmp = compare_scenarios(_to_profile(schema), proposed)
    saved = d1_client.save_submission(
        inp,
        cmp,
        scenario_label=str(payload.get("scenario_label", "Saved Scenario")),
        session_id=payload.get("session_id"),
        source=str(payload.get("source", "calculator")),
    )
    return {"ok": True, **saved}


@app.get("/api/calculator/submissions")
@app.get("/api/submissions")
def api_list_submissions(limit: int = 25, region: Optional[str] = None, source: Optional[str] = None):
    rows = d1_client.list_submissions(limit=limit, region=region, source=source)
    return {"count": len(rows), "submissions": rows}


@app.get("/api/calculator/analytics")
@app.get("/api/analytics/summary")
def api_analytics_summary():
    return d1_client.get_analytics_summary()



@app.post("/api/calculator/events")
def api_record_event(payload: dict):
    return d1_client.record_event(
        event_type=str(payload.get("event_type", "calculator_evaluated")),
        source=str(payload.get("source", "calculator")),
        assessment_mode=str(payload.get("assessment_mode", "none")),
        ct_region=str(payload.get("ct_region", "unknown")),
        metadata=payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {},
    )


@app.get("/api/calculator/export")
def api_export_analytics(format: str = "csv", limit: int = 1000):
    rows = d1_client.list_submissions(limit=limit)
    if format.lower() == "json":
        return {"count": len(rows), "rows": rows}
    import csv, io
    cols = [
        "id", "created_at", "source", "policy_year", "scenario_label", "ct_region",
        "household_size", "current_income", "proposed_income", "fpl_pct", "smi_pct",
        "total_benefits_annual", "current_net_resources", "proposed_net_resources",
        "delta_net_annual", "emtr_pct", "is_benefits_cliff",
    ]
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    w.writeheader()
    w.writerows(rows)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=liberty-ascent-analytics.csv"},
    )


SITE_ROOT = Path(__file__).resolve().parent.parent
app.mount("/", StaticFiles(directory=str(SITE_ROOT), html=True), name="site")
