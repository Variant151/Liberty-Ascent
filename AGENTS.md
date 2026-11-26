# Liberty Ascent agent instructions

## Analytics dashboard shorthand

When the user explicitly requests **build out analytics dashboard** (case-insensitive, surrounding whitespace/punctuation ignored), read [docs/ANALYTICS_DASHBOARD_SPEC.md](docs/ANALYTICS_DASHBOARD_SPEC.md) in full and use it as the implementation brief. Inspect the current repository before making changes. Implement on a feature branch and preserve existing functionality. Follow the privacy, authorization, testing and deployment guardrails in the spec. If a critical dependency is missing, implement only the safe independent pieces and disclose the blocker.

This phrase is a repository-level instruction for a coding agent, not an automatic webhook or background trigger. Merely mentioning, quoting, discussing or previewing the phrase is not authorization to implement. Do not implement until the user asks. Do not deploy, run remote D1 migrations, merge, or change Cloudflare configuration without explicit authorization.

## General guardrails

Use current verified government sources for eligibility or rights claims; do not infer eligibility/deadlines from incomplete data. Preserve browser-local sensitive processing and opt-in aggregate-only analytics. No SSNs, credentials, citizen records, or real personal data in code, tests, logs or repository. Follow README.md, PROGRAM_MAP.md and USE_CASE_ANALYTICS.md. Do not overwrite unrelated user changes.
