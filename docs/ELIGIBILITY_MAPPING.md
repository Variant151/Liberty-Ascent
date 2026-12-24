# Level 1 questionnaire and eligibility mapping

## Question inventory

[The questionnaire specification](../specs/questionnaire.json) is the source of truth for the 386 numbered prompts in the [master bank](MASTER_QUESTIONNAIRE.md) and the repeatable record fields. Each question carries its stable ID, answer type, scope, mode, topic, display conditions, privacy classification, validation, and program tags. A program tag identifies a possible preparation or referral use for the answer. A tagged question by itself makes no eligibility claim.

| Master area | Stable IDs | Main program or referral context |
| --- | --- | --- |
| Personal details and geography | P001–P013 | Connecticut routing and application preparation |
| Household | H001–H014 | SNAP food unit, HUSKY person-specific unit, WIC, CEAP, Care 4 Kids |
| Residency | R001–R008 | Optional program-specific residency discussion and qualified assistance |
| Work | E001–E025 | Employment, Connecticut leave, child care, and program-specific income and activities |
| Income | I001–I028 | Income preparation for all five core programs |
| Assets | A001–A017 | Agency review for applicable Medicaid, cash or disability pathways |
| Expenses | X001–X025 | Program-specific deductions and household hardship preparation |
| Housing | HO001–HO023 | Housing resources and notice preparation |
| Utilities | U001–U019 | CEAP and utility payment or shutoff help |
| Food | F001–F016 | SNAP, WIC, school meals and urgent food resources |
| Health | M001–M025 | HUSKY, Medicare counseling and health expense preparation |
| Disability | D001–D024 | Disability benefits counseling, HUSKY and accessibility resources |
| Children and family | C001–C025 | Care 4 Kids, WIC, HUSKY, child support and leave |
| Caregiving and older adults | CG001–CG015 | Caregiver and aging support, CHOICES and HUSKY |
| Education | ED001–ED020 | Federal Student Aid, employment and qualifying activity preparation |
| Veterans | V001–V016 | Connecticut veterans benefits assistance |
| Tax | T001–T018 | Tax preparation and tax household information |
| Debt and hardship | FI001–FI015 | Consumer financial assistance and case preparation |
| Paperwork and appeals | G001–G025 | Issuing-agency instructions, DSS fair hearings and local notice help |
| Emergency | EM001–EM015 | Prompt referral to emergency or community assistance |

Residence is asked once at the start and mapped to `P001`. The optional county question uses a manual selection because a ZIP can cross county lines and this release has no verified local crosswalk. The assessment accepts approximate veteran service periods and never requests service records or identifying numbers.

The intake repeats anonymous household people, income sources, vehicle records as applicable, and existing-program entries. It uses aggregate income and expense questions for preparation. It converts distinct recurring sources to a monthly comparison amount and keeps aggregate, one-time, or changing-payment answers separate. Incomplete, duplicate-looking, or conflicting source entries leave the monthly figure unresolved. An explicit report of no income can supply zero when there are no conflicting source entries. Program-specific groupings are preliminary. A shared-food group is separate from a tax group, and a count of people living together does not determine any program-specific unit. Existing benefits, pending applications, and denials remain self-reported history. They add no estimated new value and establish no independent eligibility finding.

## Core programs

Official starting points and the published scopes below were checked on December 24, 2026. Review dates describe the source check. An eligibility effective date is recorded only where the source states one. Rule evaluation and referral availability have separate statuses.

| Program | Source verified for | Current calculator coverage and review needs |
| --- | --- | --- |
| SNAP | Connecticut DSS application and eligibility guidance, effective October 1, 2026. [Apply](https://portal.ct.gov/dss/snap/supplemental-nutrition-assistance-program---snap/apply) · [Eligibility](https://portal.ct.gov/dss/snap/supplemental-nutrition-assistance-program---snap/eligibility) | Referral and application preparation. SNAP household, income exclusions, deductions, resources and work or student rules still need review. No gross-income shortcut, expedited-service determination or allotment. |
| HUSKY Health | Connecticut DSS descriptions of HUSKY A, B, C and D, and the application channel by coverage category. [How to apply](https://portal.ct.gov/dss/home/common-elements/how-to-apply-for-services/how-to-apply-for-services) · [How to qualify](https://portal.ct.gov/husky/how-to-qualify) | Referral and application preparation. Each person needs a coverage category and applicable income, household, residency, and potentially asset review. No outcome based on the preliminary tax group. The result mentions the HUSKY D work rules that start January 1, 2027, but does not decide who is exempt. |
| WIC | The Connecticut DPH FAQ dated September 10, 2025 covers children under five. DPH documents the income pathway for recipients of SNAP, HUSKY Medicaid or Temporary Family Assistance. [Program and participant categories](https://portal.ct.gov/dph/knowledge-base/articles/faq/women-infants-and-children-program) · [How to apply](https://portal.ct.gov/dph/wic/how-to-apply) | Two partial, individual checks. Age 0–4 can match the child category when age answers agree. Only the individual participation question can match the alternative income criterion. The WIC office confirms Connecticut residence, documentation, other participant categories, any family-based income pathways and nutrition assessment. No income table or complete determination. |
| Connecticut Energy Assistance Program | Heating Help and DSS guidance for the 2026–2027 heating season. [Program and application](https://portal.ct.gov/heatinghelp/connecticut-energy-assistance-program-ceap) · [Who is eligible](https://portal.ct.gov/dss/economic-security/winter-heating-assistance/energy-assistance---winter-heating/who-is-eligible) | Referral and heating assistance preparation. The agency confirms heating responsibility, the season's conditions, and countable income. No season deadline, payment amount or service availability is inferred. |
| Care 4 Kids | Office of Early Childhood application and official prescreen for qualifying activity, income and household information. [Official application and prescreen](https://portal.ct.gov/oec/care4kids) · [Program factors](https://portal.ct.gov/oec/knowledge-base/articles/robin-chatbot/health-programs-overview/c4k) | Referral and application preparation. The agency confirms provider and child requirements, activity, countable family income and program availability. The result mentions the enrollment list and online-only applications from January 1, 2027, but not a waitlist outcome. |

WIC rule `ct-wic-partial-v1` has a December 24, 2026 to March 24, 2027 review window. The two public policy sources were checked again December 24, 2026, and the applicant categories and participation language had not changed. A separate legal start date for these partial criteria was not stated in those sources. Before extending the review window, compare the applicant categories and participation language with current Connecticut DPH guidance and rerun boundary tests. If a date falls outside the window, WIC can still appear as a referral without matched criteria. Qualification windows for pregnancy or postpartum and separately documented pathways through another family member remain with the WIC office.

## Additional referrals

Each destination below provides a place to ask for assistance. Most were checked on December 24, 2026. The `education`, `debt-help` and `immigration` links were last checked on December 3, 2026. The assessment does not determine availability, eligibility, legal rights, benefit amounts, or appeal deadlines for these services. Referral routing uses a user-selected topic or a relevant response. It does not classify a person based on an optional protected-status answer.

| Registry ID | Destination |
| --- | --- |
| `housing` | [Connecticut Department of Housing rental support](https://portal.ct.gov/doh/rental-support) |
| `utility-protection` | [Connecticut PURA payment assistance](https://portal.ct.gov/pura/consumer-services/payment-assistance-programs) |
| `disability` | [Connecticut benefits counseling](https://portal.ct.gov/ads/knowledge-base/articles/benefits-counseling/benefits-counseling/benefit-counseling-services) |
| `employment` | [Connecticut Department of Labor job seeker services](https://portal.ct.gov/dol/divisions/job-seeker-services) |
| `paid-leave` | [Connecticut Department of Labor leave programs](https://portal.ct.gov/dol/divisions/legal/connecticut-leave-programs) |
| `education` | [Federal Student Aid](https://studentaid.gov/) |
| `veterans` | [Connecticut DVA advocacy and assistance](https://portal.ct.gov/dva/advocacy-and-assistance) |
| `tax-help` | [IRS free tax return preparation](https://www.irs.gov/individuals/free-tax-return-preparation-for-qualifying-taxpayers) |
| `debt-help` | [CFPB debt collection resources](https://www.consumerfinance.gov/consumer-tools/debt-collection/) |
| `appeals` | [Connecticut DSS fair hearing information](https://portal.ct.gov/dss/the-office-of-legal-counsel-regulations-and-administrative-hearings/office-of-legal-counsel-regulations-and-administrative-hearings---olcrah/requesting-a-hearing) |
| `child-support` | [Connecticut DSS child support services](https://portal.ct.gov/dss/child-support/child-support/application-for-services) |
| `aging` | [Connecticut caregiver support](https://portal.ct.gov/ads/knowledge-base/articles/independent-living-services/healthy-living-services/care-for-caregivers) |
| `emergency` | [211 Connecticut](https://www.211ct.org/) · [Connecticut emergency housing and utility assistance information](https://portal.ct.gov/oca/knowledge-base/articles/resources/emergency-housing-and-utility-assistance) |
| `immigration` | [Connecticut immigration and family resources](https://portal.ct.gov/dcf/knowledge-base/articles/supports-for-children-and-families/immigration/immigration-resources) |
| `school-meals` | [Connecticut school nutrition applications](https://portal.ct.gov/sde/nutrition/eligibility-for-free-and-reduced-price-meals-and-free-milk-in-school-nutrition-programs/application-forms) |
| `medicare` | [Connecticut CHOICES](https://portal.ct.gov/ads/programs-and-services/choices) |

When the visitor identifies the notice issuer, the appeals referral uses the issuing agency's published information where available. For a housing agency or another unspecified organization, the notice tools direct the visitor to the instructions printed on their paperwork and to qualified help. [Access Health CT eligibility notices](https://help.accesshealthct.com/en_US/why-has-my-financial-help-changed) · [Connecticut WIC fair hearings](https://portal.ct.gov/dph/wic/state-plan-policies---wic-106) · [Connecticut unemployment appeals](https://portal.ct.gov/dol/divisions/employment-security-appeals/filing-a-claimant-appeal-online) · [Care 4 Kids notices](https://portal.ct.gov/oec/care4kids) · [PURA complaints](https://portal.ct.gov/pura/consumer-services/file-a-complaint) · [Social Security appeals](https://www.ssa.gov/apply/appeal-decision-we-made) · [VA decision reviews](https://www.va.gov/decision-reviews/) · [IRS appeals](https://www.irs.gov/appeals/considering-an-appeal)

Programs without an implemented screening rule, including cash assistance, Social Security benefits, veterans benefits, and housing subsidies, remain outside automated eligibility. The registry is a Connecticut starting point. Outside Connecticut, the assessment points to the national 211 directory rather than applying Connecticut criteria.

## Implementation and verification

- The production questionnaire, routing and partial checks run in browser memory. The income measure is reported gross monthly equivalent for preparation. It is separate from program-defined countable income, which can use different sources, exclusions, periods and household units.
- The Python foundation brief defines a separate research and comparison workflow using synthetic households. The questionnaire release uses the JavaScript runtime. No policy model or remote income service is required.
- When reviewing the registry for release, check the agency destination, effective period, limits of coverage and any official change notices. Add synthetic boundary cases when a rule changes. Keep model estimates disabled until the effective benefit schedules and program interactions have been verified.
- For release verification, build and serve the site locally. Check conditional routing, individual WIC evidence, no persistent storage or outgoing questionnaire requests, result exports, and the existing website paths. Hosted header and routing verification belongs to an authorized preview or deployment.
