# Liberty Ascent

A small, Connecticut-first foundation for helping people understand public benefits notices and find a next step.

## Run it

Open `index.html` in a browser, or serve this folder with any static web server. There is no build step and no account or backend.

## What is here

- Responsive, accessible starter page with orange fall colors, lake blues, and mountain and creek details.
- A local-only notice text scanner that spots possible decision words, dates, time phrases, and response words.
- A source-backed Connecticut DSS fair-hearing letter builder that reuses the checklist details and creates a draft for review, copying, download, or printing.
- A Connecticut unemployment route that links to the Department of Labor’s filing instructions without trying to fill a stage-specific form.
- Connecticut DSS and legal help links.
- Clear boundary language: general information, not legal advice.

The scanner and response builder are intentionally modest. They do not use AI, identify a legal deadline, calculate a due date, determine eligibility, or submit a response. They run in the current browser page and do not save form values. The scanner only scans up to 5,000 characters. People should verify dates and instructions against the complete notice. A generated DSS letter is a draft, not the official DSS PDF; DSS says to use the form attached to the Notice of Action when possible.

## Product guardrails

1. Never infer eligibility, a deadline, or the effect of an appeal from incomplete information.
2. Tie every rights statement to a current primary source and show when it was checked.
3. Keep a clear distinction between general legal information and advice about a person's case.
4. Keep sensitive notice content on-device unless a future feature has explicit consent, a clear retention policy, and a reviewed security design.
5. Make urgent or uncertain cases easy to hand off to the agency or qualified legal support.

## Small build-next roadmap

1. **Notice checklist (starter added):** Enter agency, program, notice date, action date, and response instructions copied from the notice. The app displays those entries as provided; it does not calculate or interpret deadlines.
2. **Response builder (starter added):** Generate a local DSS fair-hearing letter draft from user-entered details. Add more routes only after reviewing the official notice, correct form, accepted submission methods, and required content for that exact decision type.
3. **Connecticut source cards:** Add reviewed program pages for SNAP, HUSKY/Medicaid, cash assistance, and unemployment. Record source URL, owner, review date, and covered statement.
4. **Benefits navigator:** Ask a few optional, non-identifying questions and link to official screeners and applications. Do not label a person eligible.
5. **Language and access:** Add Spanish, keyboard checks, screen-reader review, and a print-friendly summary.
6. **Research before expansion:** Work with Connecticut residents and legal aid partners, then adapt state-specific sources for Maine, New Hampshire, Vermont, Massachusetts, and Rhode Island.

## Connecticut sources used for the starter

Pages checked November 24, 2026:

- [Connecticut DSS: Requesting a hearing](https://portal.ct.gov/dss/the-office-of-legal-counsel-regulations-and-administrative-hearings/office-of-legal-counsel-regulations-and-administrative-hearings---olcrah/requesting-a-hearing) — describes program-specific hearing request timelines and continuation-of-benefits rules. The actual notice remains essential because exceptions apply.
- [Connecticut DSS: W-0534FH hearing notice and request form](https://portal.ct.gov/-/media/departments-and-agencies/dss/olcrah/w-0534-fair-hearing-notice.pdf) — official form linked for people who want to ask DSS for a hearing.
- [Connecticut DOL: Filing a claimant appeal](https://portal.ct.gov/dol/divisions/employment-security-appeals/filing-claimant-appeal-online) — unemployment-specific online filing directions and stage-specific forms.
- [Connecticut DSS: Find benefits and support](https://portal.ct.gov/dss/find-benefits-and-support) — official program and application starting point.
- [Connecticut Legal Services: Get help](https://www.ctlegal.org/get-help) — community legal support intake.
- [Connecticut DSS: Benefits Center](https://portal.ct.gov/dsshome/contact-us) — 1-855-626-6632.

Before turning any of these pages into automated guidance, re-check that the page is current and extract only claims it directly supports.
