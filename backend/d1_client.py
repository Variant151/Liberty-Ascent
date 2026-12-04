"""
Cloudflare D1 Calculator Analytics Database Client with Local SQLite Fallback.

Configure these environment variables to connect directly to the dedicated
Cloudflare D1 Calculator Analytics database:
  - CF_ACCOUNT_ID        : Cloudflare Account ID
  - CF_D1_DATABASE_ID    : D1 Database UUID (from `wrangler d1 create liberty-ascent-calculator-analytics`)
  - CF_API_TOKEN         : Cloudflare API Token with D1 Edit permission

When unset, this client automatically stores records in a local SQLite database
using the exact same schema as `migrations-calculator/0001_calculator_analytics.sql`.
"""

from __future__ import annotations

import json
import os
import sqlite3
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


SCHEMA_PATH = Path(__file__).resolve().parent.parent / "migrations-calculator" / "0001_calculator_analytics.sql"


class CloudflareD1Client:
    """Persists CT calculator & questionnaire analytics to Cloudflare D1 (or local SQLite)."""

    def __init__(self, local_db_path: str = "local_calculator_analytics.db") -> None:
        self.account_id = os.getenv("CF_ACCOUNT_ID", "").strip()
        self.database_id = os.getenv("CF_D1_DATABASE_ID", "").strip()
        self.api_token = os.getenv("CF_API_TOKEN", "").strip()
        self.use_remote_d1 = bool(self.account_id and self.database_id and self.api_token)
        self.local_db_path = Path(local_db_path)

        if not self.use_remote_d1:
            self._init_local_db()

    def _init_local_db(self) -> None:
        schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
        with sqlite3.connect(self.local_db_path) as conn:
            conn.executescript(schema_sql)

    def _query_remote_d1(self, sql: str, params: Optional[List[Any]] = None) -> List[Dict[str, Any]]:
        url = (
            f"https://api.cloudflare.com/client/v4/accounts/{self.account_id}"
            f"/d1/database/{self.database_id}/query"
        )
        payload = json.dumps({"sql": sql, "params": params or []}).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=payload,
            headers={
                "Authorization": f"Bearer {self.api_token}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if not data.get("success"):
            raise RuntimeError(f"Cloudflare D1 error: {data.get('errors')}")
        results = data.get("result", [])
        return results[0].get("results", []) if results else []

    def execute(self, sql: str, params: Optional[List[Any]] = None) -> List[Dict[str, Any]]:
        if self.use_remote_d1:
            return self._query_remote_d1(sql, params)
        with sqlite3.connect(self.local_db_path) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.execute(sql, params or [])
            conn.commit()
            if cur.description:
                return [dict(row) for row in cur.fetchall()]
            return []

    def save_submission(
        self,
        input_payload: Dict[str, Any],
        comparison_result: Dict[str, Any],
        scenario_label: str = "Untitled Scenario",
        session_id: Optional[str] = None,
        source: str = "calculator",
        assessment_mode: str = "calculator",
        topics: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        record_id = str(uuid.uuid4())
        created_at = datetime.now(timezone.utc).isoformat()
        current = comparison_result["current"]
        proposed = comparison_result.get("proposed", current)

        safe_input = {**input_payload, "applicant_name": "", "town": ""}
        adults = int(safe_input.get("adults", 1))
        kids = (
            int(safe_input.get("children_infant_toddler", 0))
            + int(safe_input.get("children_preschool", 0))
            + int(safe_input.get("children_school_age", 0))
            + int(safe_input.get("children_teen", 0))
        )
        hh_size = max(1, adults + kids)
        region = str(safe_input.get("region", "north_central"))
        src = "questionnaire" if source == "questionnaire" else "calculator"

        day_utc = created_at[:10]
        mode = assessment_mode if assessment_mode in {"calculator", "quick", "full", "detailed", "deep"} else "calculator"
        sql = """
            INSERT INTO calculator_submissions (
                id, created_at, day_utc, session_id, source, assessment_mode, policy_year, scenario_label,
                ct_region, household_size, current_income, proposed_income, fpl_pct, smi_pct,
                total_benefits_annual, current_net_resources, proposed_net_resources, delta_net_annual,
                emtr_pct, is_benefits_cliff, topics_json, input_json, result_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """
        params = [
            record_id,
            created_at,
            day_utc,
            session_id or "anonymous",
            src,
            mode,
            "2026-2027",
            scenario_label,
            region,
            hh_size,
            float(current["annual_gross_income"]),
            float(proposed["annual_gross_income"]),
            float(current.get("pct_fpl", 0.0)),
            float(current.get("pct_smi", 0.0)),
            float(current.get("total_benefits_annual", 0.0)),
            float(current["net_resources_annual"]),
            float(proposed["net_resources_annual"]),
            float(comparison_result.get("delta_net_annual", 0.0)),
            float(comparison_result.get("effective_marginal_tax_rate_pct", 0.0)),
            1 if comparison_result.get("is_benefits_cliff") else 0,
            json.dumps(topics or []),
            json.dumps(safe_input),
            json.dumps(comparison_result),
        ]
        self.execute(sql, params)

        programs = current.get("programs", [])
        for pr in programs:
            self.execute(
                """
                INSERT INTO program_eligibility_events (
                    submission_id, created_at, source, ct_region, program_key, status,
                    tier_label, monthly_value, annual_value, percent_of_metric, metric_name
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    record_id,
                    created_at,
                    src,
                    region,
                    str(pr.get("key", "unknown")),
                    str(pr.get("status", "unknown")),
                    str(pr.get("tier_label", "")),
                    float(pr.get("monthly_value", 0.0)),
                    float(pr.get("annual_value", 0.0)),
                    float(pr.get("percent_of_metric", 0.0)),
                    str(pr.get("metric_name", "")),
                ],
            )

        return {
            "id": record_id,
            "created_at": created_at,
            "source": src,
            "programs_logged": len(programs),
            "storage_backend": "cloudflare_d1" if self.use_remote_d1 else "local_sqlite_fallback",
        }

    def list_submissions(self, limit: int = 25, region: Optional[str] = None, source: Optional[str] = None) -> List[Dict[str, Any]]:
        limit = max(1, min(int(limit), 100))
        clauses = []
        params: List[Any] = []
        if region:
            clauses.append("ct_region = ?")
            params.append(region)
        if source:
            clauses.append("source = ?")
            params.append(source)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)
        return self.execute(
            f"""
            SELECT id, created_at, session_id, source, policy_year, scenario_label, ct_region, household_size,
                   current_income, proposed_income, fpl_pct, smi_pct, total_benefits_annual,
                   current_net_resources, proposed_net_resources, delta_net_annual, emtr_pct, is_benefits_cliff
            FROM calculator_submissions
            {where_sql}
            ORDER BY created_at DESC LIMIT ?
            """,
            params,
        )

    def get_analytics_summary(self) -> Dict[str, Any]:
        rows = self.execute(
            """
            SELECT
                COUNT(*) AS total_submissions,
                COALESCE(SUM(is_benefits_cliff), 0) AS cliff_scenarios,
                ROUND(100.0 * COALESCE(SUM(is_benefits_cliff), 0) / MAX(COUNT(*), 1), 1) AS cliff_rate_pct,
                ROUND(COALESCE(AVG(current_income), 0), 0) AS avg_current_income,
                ROUND(COALESCE(AVG(total_benefits_annual), 0), 0) AS avg_total_benefits,
                ROUND(COALESCE(AVG(emtr_pct), 0), 1) AS avg_emtr_pct
            FROM calculator_submissions
            """
        )
        summary = rows[0] if rows else {"total_submissions": 0, "cliff_scenarios": 0, "cliff_rate_pct": 0.0}
        by_region = self.execute("SELECT * FROM v_region_cliff_summary ORDER BY total_runs DESC")
        by_program = self.execute("SELECT * FROM v_program_demand_summary ORDER BY eligible_count DESC")
        by_source = self.execute("SELECT * FROM v_source_comparison")
        mode_funnel = self.execute("SELECT * FROM v_assessment_mode_funnel")
        income_brackets = self.execute("SELECT * FROM v_income_bracket_distribution")
        daily_activity = self.execute("SELECT * FROM v_daily_activity_summary LIMIT 90")
        return {**summary, "by_region": by_region, "by_program": by_program, "by_source": by_source, "assessment_mode_funnel": mode_funnel, "income_brackets": income_brackets, "daily_activity": daily_activity}

    def record_event(
        self,
        event_type: str,
        source: str = "calculator",
        assessment_mode: str = "none",
        ct_region: str = "unknown",
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        created_at = datetime.now(timezone.utc).isoformat()
        day_utc = created_at[:10]
        self.execute(
            """
            INSERT INTO analytics_events (created_at, day_utc, source, event_type, assessment_mode, ct_region, metadata_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [created_at, day_utc, source, event_type, assessment_mode, ct_region, json.dumps(metadata or {})],
        )
        self.execute(
            """
            INSERT INTO daily_analytics_rollups (day_utc, source, event_type, dimension_key, event_count)
            VALUES (?, ?, ?, ?, 1)
            ON CONFLICT(day_utc, source, event_type, dimension_key)
            DO UPDATE SET event_count = event_count + 1
            """,
            [day_utc, source, event_type, assessment_mode],
        )
        return {"ok": True, "event_type": event_type, "day_utc": day_utc}
