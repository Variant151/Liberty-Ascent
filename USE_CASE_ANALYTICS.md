# Opt-in use-case analytics

## What a visitor chooses to share

Use-case tracking is disabled by default. A visitor must check the optional analytics box on the landing page or Resources page before these events are sent. Consent applies only for that page visit and is held in memory; it is not saved to a browser profile. Unchecking stops future event sends.

When enabled, the browser sends only fixed codes:

| Event | What it helps answer |
| --- | --- |
| `path_selected` | Which starting path visitors choose |
| `benefit_match` | Which benefits program and issue categories are selected |
| `resource_opened` | Which broad resource category or form/preparation link people open (`issue = apply` marks a form-related action) |
| `notice_helper_opened` | Whether a matched benefits visitor continues to the notice helper |
| `housing_packet_downloaded` / `housing_packet_printed` | Which housing issue packets people choose to take away |
| Document selection totals | Upload versus camera selection, PDF versus image, and whether the file passes local type/size checks |

Allowed dimensions are fixed enums enforced by both the API and SQLite checks. Topics include program IDs and broad resource groups such as `basic_needs`, `housing_utilities`, and `legal_help`. No free text, names, case numbers, notice text, addresses, search terms, cookies, or user identifiers are sent or stored by this feature. It stores month-level totals per combination, not individual event rows. Counts are selections/actions, not unique people; repeat actions can increase counts. Cloudflare may process standard connection information to deliver requests.

Document selection analytics use a separate `document_upload_counts` table and endpoint. The browser sends only the fixed method, file-type, and accepted/rejected codes after a file is selected. The document itself and its filename are never sent to this endpoint. These totals count selections, not successful uploads to a server: documents remain in the browser and are not processed by this feature. Analytics remain disabled unless the visitor checks the optional consent box.

The pre-existing optional interest poll is separate and continues to count its selected reason only after a visitor clicks a poll option.

The opt-in encrypted case-record vault is separate from this analytics feature. Saving a JD-HM-5 case record does not turn on analytics and does not create an analytics event. The case-record D1 table stores encrypted payloads under a random record ID; do not query or export those ciphertexts as usage metrics.

## Database

Migrations: `migrations/0002_use_case_counts.sql` and `migrations/0004_document_upload_counts.sql`

The use-case table primary key is `(month_utc, event_type, path, topic, issue)`. The document-selection table primary key is `(month_utc, method, file_type, outcome)`. Each matching action increments the corresponding `selections` total. No retention cleanup is configured yet; use the aggregate queries to review whether older monthly rows should be retained or removed under the project's future data policy.

## Reports

- `queries/use_case_totals.sql`: monthly funnel and category counts
- `queries/use_case_topics.sql`: matched program and issue counts
- `queries/resource_interest.sql`: resource directory category opens
- `queries/document_upload_totals.sql`: monthly local document selection counts by method, file type, and local validation result
- `queries/encrypted_case_record_counts.sql`: monthly case-record saves, counted without decryption

Run these with Wrangler against the D1 database configured as `DB`. Keep the results aggregate; do not add individual event logging, session identifiers, or free-text data to improve attribution.

## Maintenance

If tracked categories change, update all of these together:

1. `migrations/0002_use_case_counts.sql` / `migrations/0004_document_upload_counts.sql` enum checks (use a new migration for deployed databases)
2. `functions/api/use-cases.js` and `functions/api/document-uploads.js` allowed enums and validation
3. `use-cases.js` event emitters
4. This document and the query definitions

Keep consent optional, unchecked by default, and close to the explanation of what is sent. A future change to collect text, identity, sessions, or submitted forms requires a separate privacy and security review and a different consent flow.
