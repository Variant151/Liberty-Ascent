# Forms catalog and assisted completion foundation

## Forms tab

`resources.html` separates the public directory into **Services** and **Forms & applications** tabs. `forms-data.js` is the structured catalog of official forms, application portals, and instructions. Each record stores an ID, title, provider, topic, record type, purpose, official URL, search terms, optional preparation path, and an explicit `autofillStatus`.

The catalog links to official issuing sources. The JD-HM-5 route also includes a source copy supplied for this project and marked Rev. 1-26; the linked copy on the Judicial Branch site lets visitors check for a newer version. The two matched on December 24, 2026 (both Rev. 1-26). The search runs in the visitor's browser and does not send search text to the server.

## Current preparation support

- **DSS W-0534FH:** the official PDF opens at DSS. Liberty Ascent can prepare a separate hearing request letter from visitor-entered information; it does not fill or submit W-0534FH.
- **Housing Session:** the official Judicial Branch housing resource is linked. The local housing tool creates a private case-preparation packet for discussion with a lawyer or advocate. It is not an eviction answer, court pleading, or court filing.
- **JD-HM-5 Answer to Complaint:** the supplied Rev. 1-26 fillable form is mapped to its actual text and checkbox fields and filled locally in the browser. The app does not choose legal responses, sign, or file it.
- Other program entries link to their official application or instruction source; their current local preparation capability is labeled in the catalog.

## Field maps and local PDF filling

`forms-data.js` defines versioned maps for the DSS letter draft, housing preparation packet, and the supplied Connecticut eviction answer form. The first two outputs stay local. The JD-HM-5 builder maps the source PDF's actual AcroForm field names, including all eight paragraph response groups, Part 2 checkboxes/text, and certification/contact fields, to a reviewable web form and downloads a filled PDF in the browser. It never selects a response or defense for the user and never signs or files the form.

The answer form source supplied to this project is marked **JD-HM-5 Rev. 1-26**. The local copy has embedded JavaScript removed from its built-in Print and Reset buttons; the form content and fields remain. The Judicial Branch housing page is linked so visitors can confirm the current revision. The mapping has not yet been reviewed by a Connecticut housing attorney or the Judicial Branch; get that review before public launch. The DSS flow creates a separate request-letter draft, and the housing flow creates a preparation packet. Neither submits a form.

### Optional encrypted case records

Form answers stay in the browser unless the user separately opts in. For JD-HM-5 only, the opt-in vault encrypts the answers with AES-GCM in the browser before sending the ciphertext to D1. The database stores a random record ID, a hash of an access token, the IV, ciphertext, and timestamps; it does not receive answer text. The recovery code holds the encryption key and never leaves the browser: `case-vault.js` derives the access token from it one way (HKDF-SHA-256) and sends only the token to open or delete a record. The user needs the recovery code to decrypt, retrieve, or delete the record. Records become inaccessible after 30 days. The separately configured scheduled Worker must be deployed for daily physical deletion; the API also removes expired rows when used. A user can delete a record early with its recovery code. Case records never enter aggregate analytics. The encryption/recovery flow still needs a security review before production use.

## Safe autofill workflow

For each form, complete and review these steps before describing a feature as autofill:

1. Verify the issuing agency, exact form identifier, current PDF or web form, revision date, instructions, supported language, and accepted completion/submission methods from the official source. HM-5 was last confirmed as Rev. 1-26 on December 24, 2026, against https://www.jud.ct.gov/webforms/forms/hm005.pdf.
2. Build a field map from the actual form fields to the person's explicit answers. Keep exact quotes from their papers separate from the person's own narrative. Never infer legal claims, eligibility, dates, missing facts, or a response to an allegation.
3. Ask only for fields required by that form. Reuse answers the person has supplied in the current browser session. Keep them local by default; any saved case record must have its own separate opt-in.
4. Show every populated field in a reviewable preview. Mark any blank, uncertain, or conflicting information. Let the person correct, leave blank, or remove each value.
5. Export a local copy for the person to review. Do not sign, file, or transmit it. Clearly explain whether the output is an official form copy, a draft letter, or a preparation worksheet.
6. Have the issuing agency or a qualified legal partner review legal/court form mappings and instructions before release. Record the reviewer, exact source, and review date in the catalog.

## Eviction / summary-process next step

The uploaded PDF is mapped as JD-HM-5 Rev. 1-26. Its eight numbered complaint responses each begin blank; the person chooses Agree, Disagree, or Do not know. Part 2 checkboxes, dates, narratives, and certification details are also user-entered. The tool never converts a person's narrative into a response or defense. Confirm the current revision and have a Connecticut housing legal aid reviewer check the field mapping and explanatory prompts before public launch. A filled form is a local copy for review, not a court filing.

## Catalog fields to maintain

For each `forms-data.js` record:

- `id`, `title`, `provider`, `topic`, `kind`, and `purpose`
- `officialUrl` and `searchTerms`
- `prepPath`, `prepLabel`, and an honest `prepNote`
- `autofillStatus` (`official-site-only`, `notice-preparation-only`, `housing-preparation-packet`, `local-letter-draft`, `local-official-form-copy`)
- exact form ID/revision, source file and URL, reviewer/source review date, field map ID, export format, and known limitations

Never put a person's form answers, documents, or case details in `forms-data.js`, aggregate analytics, or the resource catalog. Do not add personal field values to telemetry: current analytics use fixed event and topic codes only. Keep case records in the separately consented encrypted-record table.
