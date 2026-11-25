# Forms catalog and assisted completion foundation

## Forms tab

`resources.html` separates the public directory into **Services** and **Forms & applications** tabs. `forms-data.js` is the structured catalog of official forms, application portals, and instructions. Each record stores an ID, title, provider, topic, record type, purpose, official URL, search terms, optional preparation path, and an explicit `autofillStatus`.

The catalog links to the official issuing source instead of storing stale copies of government PDFs in this repository. The search runs in the visitor's browser and does not send search text to the server.

## Current preparation support

- **DSS W-0534FH:** the official PDF opens at DSS. Liberty Ascent can prepare a separate hearing request letter from visitor-entered information; it does not fill or submit W-0534FH.
- **Housing Session:** the official Judicial Branch housing resource is linked. The local housing tool creates a private case-preparation packet for discussion with a lawyer or advocate. It is not an eviction answer, court pleading, or court filing.
- Other program entries link to their official application or instruction source; their current local preparation capability is labeled in the catalog.

## Browser-only field maps

`forms-data.js` also defines versioned maps for `dss-hearing-letter-v1` and `housing-preparation-v1`. These maps connect labeled fields in the local page to a separate letter draft or preparation packet. Choosing **Prepare** opens that flow directly. Names, case identifiers, addresses, contact details, and personal narratives stay in the browser; they are not sent to D1 or included in analytics. The user can review, edit, download, print, or clear the generated output. The housing name and safe contact fields are optional. Users should avoid entering Social Security numbers, bank details, or other highly sensitive information.

These are maps for Liberty Ascent outputs, not maps for the official DSS PDF or Connecticut court forms. The DSS flow creates a separate request-letter draft. The housing flow creates a case-preparation packet. Neither is submitted or signed by the site. The housing packet includes personal information only when the user chooses to enter it, so it can be shared with a chosen lawyer or advocate after review.

## Safe autofill workflow

For each form, complete and review these steps before describing a feature as autofill:

1. Verify the issuing agency, exact form identifier, current PDF or web form, revision date, instructions, supported language, and accepted completion/submission methods from the official source.
2. Build a field map from the actual form fields to the person's explicit answers. Keep exact quotes from their papers separate from the person's own narrative. Never infer legal claims, eligibility, dates, missing facts, or a response to an allegation.
3. Ask only for fields required by that form. Reuse answers the person has already supplied in the current browser session; do not retain them after the session.
4. Show every populated field in a reviewable preview. Mark any blank, uncertain, or conflicting information. Let the person correct, leave blank, or remove each value.
5. Export a local copy for the person to review. Do not sign, file, or transmit it. Clearly explain whether the output is an official form copy, a draft letter, or a preparation worksheet.
6. Have the issuing agency or a qualified legal partner review legal/court form mappings and instructions before release. Record the reviewer, exact source, and review date in the catalog.

## Eviction / summary-process next step

The catalog currently links to the Connecticut Judicial Branch housing resource hub and routes to the existing housing preparation packet. I did not map answers into a court eviction response form because the exact current form, field instructions, and applicable process have not been verified here. The website's execution network blocked requests to the Judicial Branch with a proxy 403, which is not evidence that the court link itself is dead. Before court-form autofill, verify the current official answer form and its instructions with the Judicial Branch and a Connecticut housing legal aid reviewer.

When that mapping is ready, add a form-specific record and a dedicated field map. The preparation packet can supply user-confirmed facts such as names and case number only after a user explicitly reviews them; it must not automatically convert a narrative into admissions, denials, defenses, or legal arguments.

## Catalog fields to maintain

For each `forms-data.js` record:

- `id`, `title`, `provider`, `topic`, `kind`, and `purpose`
- `officialUrl` and `searchTerms`
- `prepPath`, `prepLabel`, and an honest `prepNote`
- `autofillStatus` (`official-site-only`, `notice-preparation-only`, `housing-preparation-packet`, `local-letter-draft`, or a future verified form mapping ID)
- Future fields: exact form ID/revision, source/review date, reviewer, field map ID, export format, and known limitations

Never put a person's form answers, documents, or case details in `forms-data.js`, analytics, or the resource catalog. Do not add personal field values to telemetry: current analytics use fixed event and topic codes only.
