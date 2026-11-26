# Python foundation — eligibility modeling and validation

Trigger: introduce python step

## Objective
Introduce an isolated Python development and testing foundation for the Level 1 benefits checker. Complement, do not replace, the browser-local JavaScript production assessment. Use PolicyEngine US where supported as a reference/modeling adapter and test oracle with synthetic households. Verify current API, model coverage, versions and licenses before integration. Connecticut first; allow later New England expansion.

## Deliverables
- Separate python/ or eligibility-python/ directory with pyproject.toml, pinned/locked dependencies, supported Python version, README, package modules and pytest tests. Avoid requiring Python in the existing static Cloudflare Pages build.
- Typed validated anonymous household schema compatible with the JavaScript assessment: anonymous member IDs, relationships, program-specific tax/benefit units, income sources and periods, expenses, assets where required, state, assessment date, explicit unknown/skipped values. No SSNs, names, account credentials, case IDs, documents or real citizen records.
- Pure functions for normalization, program routing, eligibility statuses and benefit estimates. Explicit rule provenance, effective dates, versioned program coverage, assumptions, missing fields and limitations. No unsupported eligibility claims or invented calculations.
- Optional PolicyEngine US adapter with version-pinned dependencies, local execution where practical, mapping of supported variables and program scope, reproducible synthetic fixtures and comparison of JavaScript results. Validate policy-year semantics, model limitations, units and source provenance. Do not send real household data to hosted APIs.
- Independent Connecticut-specific rules only when verified against official current sources. Unsupported programs return not evaluated or further review. Initial research targets SNAP, HUSKY, WIC, CEAP, Care 4 Kids; distinguish program and member-specific units; account for interactions and prevent double-counting.
- CLI or test harness that accepts synthetic JSON fixtures and emits structured JSON results (status, explanation, missing facts, rule/source versions, estimates if supported). No raw input logging, persistence or remote requests by default. Use synthetic test data only.
- Optional future FastAPI adapter may be designed or locally prototyped with synthetic data only if useful; do not expose a public endpoint or change the existing privacy promise. Cloudflare Pages Functions/D1 are not assumed to run a conventional Python service. Any live Python hosting, remote processing of real user data, consent, retention, security review and integration require a separate architecture decision and explicit authorization.
- Document install, test, model-update, source-review, license and reproducibility workflow. Include schema contract and cross-language fixture examples for JavaScript parity. Tests cover unknowns, income frequency, household units, effective dates, thresholds, unsupported programs, dependency failures and deterministic outputs.
- Preserve existing website, analytics and deployment. No remote database changes or citizen data collection.

Deliver a reviewable feature branch and PR with actual test results and clearly disclosed coverage gaps. Prepare local setup and possible future deployment instructions; no live deployment, merge or remote infrastructure changes without separate authorization.
