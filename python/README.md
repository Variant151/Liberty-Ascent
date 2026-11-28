# Python eligibility foundation

This package is an isolated research, validation, and synthetic-modeling foundation. It does not
change the static Cloudflare site or its JavaScript referral flows. The current Connecticut
catalog is **referral only**: no SNAP, HUSKY, WIC, CEAP, or Care 4 Kids eligibility rule or benefit
formula is active. Missing sources or unsupported cases return `not_evaluated` / `needs_more_information`.

## Local setup

Python 3.11 through 3.14 is supported. From this directory, create an isolated environment and
install the exact, locked base and test dependencies:

```sh
uv sync --locked --extra test
uv run pytest
```

The package and test suite are separate from `scripts/build.mjs`; the existing Cloudflare Pages
build does not install or execute Python.

Run the referral-only CLI with synthetic data:

```sh
uv run la-eligibility fixtures/synthetic_ct_snap_adult.json --program snap
```

The CLI reads the file locally, emits status/source/missing-fact JSON, and does not echo answers,
save them, send requests, or log raw data. Use only synthetic fixtures in development. Do not put
real household facts in repository files, shell history, issue reports, or logs.

## Data contract

`src/liberty_eligibility/models.py` is the typed source model. Its generated JSON Schema is
`schemas/household.v1.schema.json`; the example fixtures define a future cross-language contract.
The current website does not consume this package or schema:

- `schema_version` is stable and versioned.
- Members use anonymous `member_N` IDs. Program units (household, tax unit, benefit unit, SPM
  unit, child-care unit) explicitly list members; income is tied to both member and unit.
- Every fact uses `{ "state": "known", "value": ... }`, `{ "state": "unknown" }`, or
  `{ "state": "skipped" }`. Unknown and skipped values are never treated as zero or false.
- Income retains its source and period. Hourly income requires known hours per week before it can
  be normalized. The schema supports expenses and assets without assuming they apply to all
  programs. Every member in a screened unit needs explicit income information; record no income as
  the `no_income` source with a known annual value of zero. An absent member record is incomplete,
  not a zero.
- Extra fields are rejected at every model level. Names, addresses, SSNs, account information,
  case IDs, documents, exact diagnoses, and credentials have no fields in this schema.

Regenerate the JSON Schema after a reviewed contract change:

```sh
uv run python scripts/export_schema.py
```

The test suite asserts that the committed JSON Schema matches the Pydantic contract.

## Rule provenance and coverage

Each executable rule must include a program, state, version, effective dates, review date, source
URLs, assumptions, and limitations. Draft, stale, out-of-period, mismatched, or incomplete rules
do not return a positive match. The narrow example rule types are exercised only with conspicuously
synthetic test rules; none is loaded into the Connecticut registry. A `potential_match` is only a
screening signal, never an eligibility decision. An amount is emitted only when an explicit
verified formula is supplied; this repository supplies no real program amount formulas.

The registry preserves links already present in the project catalog: Connecticut DSS benefits,
HUSKY, DPH WIC, and Care 4 Kids. CEAP points to the general DSS starting page. Those links are
referrals, not rule citations. Current program rules, household/unit definitions, effective dates,
income limits, assets, deductions, immigration conditions, member exceptions, copayments,
interactions, and benefit formulas still require primary-source review by program and date. This
environment could not reach Connecticut government sites during implementation, so none of those
rules are represented as verified. A source owner should verify and record exact source pages and
the supported claim before enabling any rule.

### PolicyEngine US (optional)

`policyengine-us==2.154.2` is an optional exact-pinned extra, **not installed by the default site or
test setup**. PyPI reports Python `>=3.11,<3.15` and the AGPLv3 license classifier. That release
contains the `Simulation` API and SNAP variables `is_snap_eligible` and `snap`; its README says
direct `Microsimulation()` use is deprecated/migrating and household-level calculations remain
supported. The model package itself is substantial (about 26 MB before its dependencies).

Review references checked November 27, 2026:

- [PolicyEngine US 2.154.2 release metadata on PyPI](https://pypi.org/project/policyengine-us/2.154.2/)
- [PolicyEngine US README and migration notice](https://github.com/PolicyEngine/policyengine-us/blob/master/README.md)
- [PolicyEngine SNAP eligibility variable](https://github.com/PolicyEngine/policyengine-us/blob/master/policyengine_us/variables/gov/usda/snap/eligibility/is_snap_eligible.py)
- [PolicyEngine SNAP monthly allotment variable](https://github.com/PolicyEngine/policyengine-us/blob/master/policyengine_us/variables/gov/usda/snap/snap.py)

Install only when needed, after reviewing the license and transitive dependencies:

```sh
uv sync --locked --extra policyengine
```

`policyengine.py` accepts only an explicitly synthetic SNAP fixture, maps a simplified one-SPM-unit
case, and calculates the two pinned model variables locally. It returns `reference_only` with
limitations. The package contains SNAP variables, but this repository has not verified a
Connecticut-specific SNAP implementation against current official sources. The adapter deliberately
does not accept a live `Household` assessment, and its
omitted income/expense, asset, immigration, student, and work-rule facts make its output unsuitable
for a real eligibility decision or benefit estimate. Do not send real household data to hosted
PolicyEngine APIs. Do not connect this adapter to the website without a separate architecture,
coverage, legal/license, privacy, security, and source review.

The optional integration smoke test is `tests/test_policyengine_optional.py`. It is skipped when
the extra is absent; run it with `uv sync --locked --extra test --extra policyengine && uv run
pytest`. A local synthetic smoke run was completed during implementation. It returned a model
output, but that output is intentionally not used in the Connecticut program registry.

## Update and reproducibility workflow

1. Confirm the Python/runtime and exact package release from upstream release metadata.
2. Review the package license and all transitive dependencies before changing pins.
3. Review current official Connecticut source pages for each claim, unit, policy year, and
   exception. Record URLs, exact supported claims, access date, and rule version in the registry.
4. Update the schema, fixture contract, model mapping, rule metadata, and coverage document together.
5. Use synthetic fixtures for known/unknown/skipped answers, income frequencies, unit membership,
   current/stale thresholds, boundaries, unsupported programs, estimates, and PolicyEngine parity.
6. Regenerate `uv.lock` and `schemas/household.v1.schema.json`, then run `uv run pytest`.
7. Review that Python is still excluded from the static build and that inputs never enter analytics,
   browser storage, logs, URLs, or network requests.

## Deployment

There is no Python service or Cloudflare integration. Cloudflare Pages continues to use the static
JavaScript application. Do not deploy this package, add a public endpoint, apply database changes,
or process real household data remotely without a separate architecture decision and authorization.
