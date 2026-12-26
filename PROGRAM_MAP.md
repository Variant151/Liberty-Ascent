# Liberty Ascent program pathway map

## User journey

1. **Start with one choice:** benefits letter, housing/eviction, or “I’m not sure yet.” No account or paperwork is required.
2. **Match a benefits topic:** choose one program and the kind of issue, or browse support by need. This is routing only; it does not assess eligibility or rights.
3. **Offer a useful next step:** show an official starting resource. If the person has a notice, open the local notice scanner with the matched program and agency prefilled.
4. **Prepare for human help:** collect only details needed for the selected path, create a local review packet, and make it easy to contact an agency, advocate, or lawyer.
5. **Browse resources without an intake:** link to the standalone `resources.html` library. Structured records in `resources-data.js` power on-device search, topic/provider filters, and citizen-readable coverage and audience metadata.

## Current program map

| Program/topic | Starting resource | Current capability | Future guided preparation |
| --- | --- | --- | --- |
| SNAP / food assistance | [Connecticut DSS benefits and support](https://portal.ct.gov/dss/find-benefits-and-support) | Program match and local notice scanner | Application or renewal checklist; verification request organizer; benefit change or denial packet |
| HUSKY Health / Medicaid | [HUSKY Health](https://portal.ct.gov/HUSKY) | Program match and local notice scanner | Coverage or renewal checklist; requested document organizer; notice and appeal preparation |
| Energy assistance | [Connecticut DSS benefits and support](https://portal.ct.gov/dss/find-benefits-and-support) | Program match and local notice scanner | Seasonal application preparation; requested document organizer; status or denial questions |
| Cash assistance | [Connecticut DSS benefits and support](https://portal.ct.gov/dss/find-benefits-and-support) | Program match and local notice scanner | Application or renewal checklist; benefit change, work activity, or overpayment preparation |
| Unemployment | [Connecticut DOL claimant appeal information](https://portal.ct.gov/dol/divisions/employment-security-appeals/filing-a-claimant-appeal-online) | Program match and local notice scanner; appeal-stage details remain with DOL | Identify stage from the user's own paperwork; prepare questions and a document checklist for the correct DOL route |
| Housing / eviction | [Connecticut Judicial Branch housing resources](https://www.jud.ct.gov/help/howdoi_housing.htm), [Connecticut Legal Services](https://ctlegal.org/get-help/), and [211 Connecticut](https://www.211ct.org/) | Local housing issue preparation packet | Separate eviction court papers, lockout, repairs, rental assistance, subsidy, and shelter routes; add reviewed preparation checklists |
| Not sure / another topic | [DSS benefits and support](https://portal.ct.gov/dss/find-benefits-and-support) and [211 Connecticut](https://www.211ct.org/) | General starting links and choice to switch paths | Expand directory by agency and need after source review |

The standalone [Connecticut resource library](resources.html) renders structured records from `resources-data.js`. Records include an ID, name, provider, topic, provider type, description, audience, coverage, access channel, URL, search terms, and an optional `reviewedOn` date. The page filters by topic, provider type, and audience; search and filters run locally. Until a date is recorded, the UI says the review date is not recorded and asks visitors to confirm details with the provider. The initial set includes statewide starting links for food/basic needs, health coverage, housing and utilities, income and work, family and safety, disability/aging, veterans, and immigration/community support. Treat it as a useful statewide starting set, not a complete catalog of every municipal or nonprofit service. Analytics only count an opted-in resource topic opening, not the query.

The **Forms & applications** tab is backed by `forms-data.js`, which stores structured form records separately from service records. It links to the issuing source and may point to a local preparation flow. A preparation packet is not an official form. For the autofill design and form-specific verification requirements, see [FORMS_CATALOG.md](FORMS_CATALOG.md).

## Shared issue categories

- Applying or getting started
- Renewal or recertification
- Requested information or documents
- Benefits changed, reduced, or stopped
- Denial, debt, or overpayment notice
- Unsure / another situation

These categories help route a person to a starting place. The same label can mean different things across programs, so it must not trigger legal conclusions or deadline calculations on its own.

## Source review record required before adding guidance

For each claim or form workflow, record:

- Agency or source owner
- Exact source URL and the date it was checked
- The exact statement, form, or process the source supports
- Programs and situations covered, including known exceptions
- A named reviewer or qualified partner for legal interpretations
- A review-by date and a path for reporting a broken or changed source

Keep source links visible beside the related guidance. If a source cannot confirm a rule for the user's program and situation, show the source contact and recommend qualified help instead of guessing.

## Data and safety boundaries

- Keep intake answers, notice text, and preparation packets in the browser unless the user explicitly chooses a future reviewed service that requires data transmission.
- Do not ask for Social Security numbers, bank details, passwords, or full document uploads in the initial intake.
- Store no personal intake data in analytics. The interest poll and separately opt-in use-case counter accept fixed categories only; use-case tracking is unchecked by default. See [USE_CASE_ANALYTICS.md](USE_CASE_ANALYTICS.md).
- The needs finder returns official starting points from broad support categories. It deliberately does not collect household or income data or estimate eligibility; those details are personal, and current program rules require source-reviewed screening logic before a responsible estimate can be offered.
- Show dates exactly as the person entered them. Do not rank, calculate, or predict deadlines in the shared intake layer.
- Keep generated packets distinct from official forms. Do not submit, sign, or autofill a government filing until the exact current form, required fields, accepted methods, and source are verified for that program and process.
- Make “I’m not sure,” “change my path,” clear, print, and human-support options easy to find.

## Suggested build sequence

1. Verify each program's current official landing page and improve the match text without adding legal claims.
2. Add document-specific preparation checklists for SNAP, HUSKY, energy assistance, and cash assistance.
3. Add reviewed source cards for common notice types and clearly mark their review dates.
4. Work with Connecticut legal aid and community organizations to review case-preparation prompts and escalation paths.
5. Only then evaluate assisted completion of official forms, using current forms and explicit user review before export or submission.

## Level 1 benefits discovery

The fourth homepage pathway opens the browser-local Connecticut assessment. Quick mode covers immediate needs and basic household details. Full mode adds tailored topics and repeatable records. Deep mode adds optional program preparation across the master questionnaire. The existing two-question benefits intake remains available.

| Program | Assessment coverage |
| --- | --- |
| SNAP | Referral and application preparation. SNAP household, deductions, exemptions and countable income require agency review. |
| HUSKY Health | Referral and application preparation. The agency reviews coverage category and household rules for each person. |
| WIC | Partial individual checks for child age under five or reported participation in SNAP, HUSKY Medicaid or Temporary Family Assistance. The WIC office confirms the remaining criteria. |
| CEAP | Referral and heating assistance preparation. The agency reviews the current heating season requirements and countable income. |
| Care 4 Kids | Referral and application preparation. The agency reviews family income, qualifying activity, child care requirements and program availability. |

The assessment also routes to official housing, utilities, employment, disability, family, education, veterans, tax, debt, appeal and other assistance resources. The registry records the official links, review dates, scope and rule versions. The assessment offers preparation steps without inferring benefit amounts or appeal deadlines. [Questionnaire and program mapping](docs/ELIGIBILITY_MAPPING.md)
