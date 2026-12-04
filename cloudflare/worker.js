/**
 * Cloudflare Worker API for the Connecticut Benefits Eligibility Calculator.
 * Persists calculator inputs & scenario results directly to Cloudflare D1.
 *
 * Endpoints:
 *   POST   /api/submissions          - Save a calculator scenario to D1
 *   GET    /api/submissions          - List recent saved scenarios (?limit=25&region=...)
 *   GET    /api/submissions/:id      - Fetch a single saved scenario (with full JSON)
 *   DELETE /api/submissions/:id      - Delete a saved scenario
 *   GET    /api/analytics/summary    - Aggregate stats across stored scenarios
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // POST /api/submissions
      if (request.method === "POST" && path === "/api/submissions") {
        const body = await request.json();
        const id = body.id || crypto.randomUUID();
        const createdAt = new Date().toISOString();

        const inp = body.input || {};
        const cmp = body.comparison || {};
        const cur = cmp.current || {};
        const prop = cmp.proposed || cur;

        const adults = Number(inp.adults || 1);
        const kids =
          Number(inp.children_infant_toddler || 0) +
          Number(inp.children_preschool || 0) +
          Number(inp.children_school_age || 0) +
          Number(inp.children_teen || 0);
        const hhSize = Math.max(1, adults + kids);

        await env.DB.prepare(
          `INSERT INTO calculator_submissions (
            id, created_at, session_id, scenario_label, ct_region, household_size,
            current_income, proposed_income, current_net_resources, proposed_net_resources,
            delta_net_annual, emtr_pct, is_benefits_cliff, input_json, result_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            id,
            createdAt,
            body.session_id || "web_client",
            body.scenario_label || "Saved Scenario",
            inp.region || "north_central",
            hhSize,
            Number(cur.annual_gross_income || 0),
            Number(prop.annual_gross_income || 0),
            Number(cur.net_resources_annual || 0),
            Number(prop.net_resources_annual || 0),
            Number(cmp.delta_net_annual || 0),
            Number(cmp.effective_marginal_tax_rate_pct || 0),
            cmp.is_benefits_cliff ? 1 : 0,
            JSON.stringify(inp),
            JSON.stringify(cmp)
          )
          .run();

        return jsonResponse({ ok: true, id, created_at: createdAt }, 201);
      }

      // GET /api/submissions
      if (request.method === "GET" && path === "/api/submissions") {
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));
        const region = url.searchParams.get("region");
        let stmt;
        if (region) {
          stmt = env.DB.prepare(
            `SELECT id, created_at, session_id, scenario_label, ct_region, household_size,
                    current_income, proposed_income, current_net_resources, proposed_net_resources,
                    delta_net_annual, emtr_pct, is_benefits_cliff
             FROM calculator_submissions
             WHERE ct_region = ?
             ORDER BY created_at DESC LIMIT ?`
          ).bind(region, limit);
        } else {
          stmt = env.DB.prepare(
            `SELECT id, created_at, session_id, scenario_label, ct_region, household_size,
                    current_income, proposed_income, current_net_resources, proposed_net_resources,
                    delta_net_annual, emtr_pct, is_benefits_cliff
             FROM calculator_submissions
             ORDER BY created_at DESC LIMIT ?`
          ).bind(limit);
        }
        const { results } = await stmt.all();
        return jsonResponse({ count: results.length, submissions: results });
      }

      // GET /api/submissions/:id
      if (request.method === "GET" && path.startsWith("/api/submissions/")) {
        const id = path.replace("/api/submissions/", "").trim();
        const row = await env.DB.prepare(
          `SELECT * FROM calculator_submissions WHERE id = ?`
        )
          .bind(id)
          .first();
        if (!row) return jsonResponse({ error: "Submission not found" }, 404);
        return jsonResponse({
          ...row,
          input: JSON.parse(row.input_json),
          comparison: JSON.parse(row.result_json),
        });
      }

      // DELETE /api/submissions/:id
      if (request.method === "DELETE" && path.startsWith("/api/submissions/")) {
        const id = path.replace("/api/submissions/", "").trim();
        await env.DB.prepare(`DELETE FROM calculator_submissions WHERE id = ?`).bind(id).run();
        return jsonResponse({ ok: true, deleted_id: id });
      }

      // GET /api/analytics/summary
      if (request.method === "GET" && path === "/api/analytics/summary") {
        const summary = await env.DB.prepare(
          `SELECT
             COUNT(*) AS total_submissions,
             ROUND(AVG(current_income), 2) AS avg_current_income,
             ROUND(AVG(emtr_pct), 1) AS avg_emtr_pct,
             SUM(is_benefits_cliff) AS cliff_scenarios_count
           FROM calculator_submissions`
        ).first();
        return jsonResponse(summary || {});
      }

      return jsonResponse({ error: "Not found" }, 404);
    } catch (err) {
      return jsonResponse({ error: String(err.message || err) }, 500);
    }
  },
};
