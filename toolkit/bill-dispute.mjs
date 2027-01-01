/**
 * Where each kind of medical bill dispute goes. A route holds the letter, the address when
 * there is one official address, and the steps and links for sending it. A `billing` route
 * goes to the hospital or provider's own billing office. The person sends it: nothing here
 * contacts anyone. Time limits are quoted from the linked source, never worked out for the
 * person. Checked on 2027-01-01.
 */
import { blank, lines, list, money, p, sentence } from './blocks.mjs';
import { checkBill } from './bill-check.mjs';

export const PROBLEMS = {
  error: 'The bill looks wrong',
  denied: 'Insurance wouldn\u2019t pay',
  final: 'Insurance turned down my appeal',
  surprise: 'I got a surprise out-of-network bill',
  estimate: 'It\u2019s over my good faith estimate',
  husky: 'I have HUSKY and got a bill',
  collector: 'A debt collector contacted me',
};
export const INSURERS = { insured: 'Private or job insurance', medicare: 'Medicare', husky: 'HUSKY Health' };

/** A first guess from the bill checker and coverage. The person can change it. */
export function startingProblem(facts) {
  if (facts.billCoverage === 'husky') return 'husky';
  return checkBill(facts).findings.some(finding => finding.overEstimate) ? 'estimate' : 'error';
}

const LINKS = {
  billErrors: ['CMS: Check your medical bill for errors', 'https://www.cms.gov/medical-bill-rights/help/guides/bill-errors'],
  internal: ['HealthCare.gov: Internal appeals', 'https://www.healthcare.gov/appeal-insurance-company-decision/internal-appeals'],
  ohaAppeal: ['Office of the Healthcare Advocate: Appealing a denial', 'https://portal.ct.gov/oha/knowledge-base/articles/health-insurance/get-health-insurance/appealing-a-denial'],
  external: ['CT Insurance Department: External review', 'https://portal.ct.gov/cid/consumer-information-center/consumer-resource-library/external-review'],
  externalForm: ['Open the external review form (PDF)', 'https://portal.ct.gov/cid/-/media/cid/forms/external-review-application.pdf'],
  medicare: ['Medicare.gov: Appeals in Original Medicare', 'https://www.medicare.gov/filing-an-appeal-if-i-have-original-medicare'],
  hearing: ['DSS: Fair hearing notice and request form (PDF)', 'https://portal.ct.gov/-/media/departments-and-agencies/dss/olcrah/w-0534-fair-hearing-notice.pdf'],
  surprise: ['CT Insurance Department: Surprise bills', 'https://portal.ct.gov/cid/knowledge-base/articles/no-surprise-act'],
  cidComplaint: ['CT Insurance Department: File a complaint', 'https://portal.ct.gov/cid/file-a-complaint'],
  cmsComplaint: ['CMS: Submit a surprise bill complaint', 'https://www.cms.gov/medical-bill-rights/help/submit-a-complaint'],
  cmsDispute: ['CMS: Dispute a medical bill', 'https://www.cms.gov/medical-bill-rights/help/dispute-a-bill'],
  cmsForm: ['CMS dispute form (PDF)', 'https://www.cms.gov/files/document/billing-dispute-initiation-form.pdf'],
  husky: ['HUSKY Health: Member questions', 'https://www.huskyhealthct.org/members/faqs.html'],
  debt: ['CFPB: How to dispute a debt', 'https://www.consumerfinance.gov/ask-cfpb/how-do-i-dispute-a-debt-en-1403/'],
  debtComplaint: ['CFPB: Submit a complaint', 'https://www.consumerfinance.gov/complaint/'],
};

const provider = v => blank(v.billProvider, 'Hospital or provider');
const account = v => blank(v.billAccount, 'account number');
const member = v => blank(v.memberId, 'member ID');
const claim = v => (v.claim ? `, claim ${v.claim}` : '');
const dated = v => (v.billed ? ` dated ${v.billed}` : '');
const amount = v => (money(v.billOwed) ? ` for ${money(v.billOwed)}` : '');
const care = v => (v.service ? ` for this care: ${sentence(v.service)}` : '.');
const why = v => (v.why ? p(sentence(v.why)) : null);
const copy = p('I am keeping a copy of this letter.');
const billingOffice = v => [provider(v), 'Billing Office', ...lines(v.billAddress)];
const HOLD = 'Pause billing and collection on this account while you review it.';
const KEEP = 'Write down the day you sent it. Mail with a tracking number gives you proof.';

const ROUTES = {
  error: {
    billing: true,
    uses: ['account', 'amount', 'issues'],
    letter: v => ({
      to: billingOffice(v), subject: `Dispute of my bill, account ${account(v)}`,
      body: [
        p('To the Billing Office:'), p(`I am disputing my bill${dated(v)}${amount(v)}. Please review:`),
        list(lines(v.issues).length ? lines(v.issues) : ['[Describe each charge or amount you are questioning]']),
        p('Please:'),
        list(['Send me an itemized bill with the date, billing code, and charge for each service.', 'Correct any errors and send me a new bill, or explain in writing why each charge is right.', HOLD]),
        copy,
      ],
    }),
    send: {
      steps: ['Send it to the billing address on your bill, or upload it in the provider\u2019s patient portal.', 'If you have insurance, call your insurer too. It may be able to fix the error with the provider.', KEEP],
      links: [],
    },
    sources: [LINKS.billErrors],
  },
  denied: {
    uses: ['recipient', 'member', 'claim', 'service', 'why'],
    letter: v => ({
      to: [blank(v.recipient, 'Insurance company'), 'Appeals Department', ...lines(v.recipientAddress)],
      subject: `Appeal of a denied claim, member ID ${member(v)}${claim(v)}`,
      body: [
        p('To the Appeals Department:'),
        p(`I am appealing your decision${dated(v)} not to pay ${provider(v)}${care(v)}`), why(v),
        p('Please:'),
        list(['Review this decision again and pay the claim.', 'Send me the specific reason for the denial, and the plan rule and medical guidelines you used.', 'Send me your decision in writing, with the steps for the next appeal.']),
        copy,
      ],
    }),
    send: {
      steps: [
        'Send it where your denial letter says to send appeals. Use the insurer\u2019s own form if it asks for one.',
        'HealthCare.gov says to file within 180 days of getting the denial. Your letter shows your date.',
        'Ask your doctor for a letter about why you needed the care, and send it along.',
        'If waiting could seriously harm your health, call the insurer and ask for an expedited appeal.',
        KEEP,
      ],
      links: [LINKS.ohaAppeal],
    },
    sources: [LINKS.internal, LINKS.ohaAppeal],
  },
  medicare: {
    uses: ['recipient', 'member', 'claim', 'service', 'why'],
    letter: v => ({
      to: [blank(v.recipient, 'Medicare claims office on your summary notice'), ...lines(v.recipientAddress)],
      subject: `Request for a Medicare redetermination, Medicare Number ${member(v)}${claim(v)}`,
      body: [
        p('To the Medicare claims office:'),
        p(`I disagree with the decision on my notice${dated(v)} about care from ${provider(v)}. I am asking for a redetermination${care(v)}`), why(v),
        p('Please send me your decision in writing, with the steps for the next appeal.'), copy,
      ],
    }),
    send: {
      steps: [
        'Mail it to the claims office address on the last page of your Medicare Summary Notice.',
        'Medicare says to file by the date printed in that notice.',
        'In a Medicare Advantage or drug plan? Follow the appeal steps on your plan\u2019s denial letter.',
        KEEP,
      ],
      links: [LINKS.medicare],
    },
    sources: [LINKS.medicare],
  },
  hearing: {
    uses: ['member', 'service', 'why'],
    address: ['DSS Office of Legal Counsel, Regulations and Administrative Hearings', '55 Farmington Avenue', 'Hartford, CT 06105-3725'],
    letter: v => ({
      to: ROUTES.hearing.address, subject: `Request for a hearing, HUSKY member ID ${member(v)}`,
      body: [
        p('To the hearings office:'),
        p(`I have HUSKY Health. I am asking for a hearing about the notice${dated(v)} that denied or changed coverage of care from ${provider(v)}${care(v)}`), why(v),
        p('Please send me the date of the hearing and the papers used to make this decision.'), copy,
      ],
    }),
    send: {
      steps: [
        'DSS prefers the hearing request form that came with your notice. Send this letter if you can\u2019t use it.',
        'Mail it to the address in the letter, or fax it to 860-424-5729. Sign it first.',
        'For HUSKY, DSS gives you 60 days from the date on the notice. If you ask before the change takes effect, your coverage may stay the same until the decision.',
        'In HUSKY B, or not sure where your denial came from? Follow your notice, or call 1-800-859-9889.',
        'Hearing questions: 1-800-462-0134.',
      ],
      links: [LINKS.hearing],
    },
    sources: [LINKS.hearing],
  },
  final: {
    uses: ['recipient', 'member', 'claim', 'service', 'why'],
    address: ['Connecticut Insurance Department', 'Attn: External Review', 'P.O. Box 816', 'Hartford, CT 06142-0816'],
    letter: v => ({
      to: ROUTES.final.address, subject: `Request for external review, member ID ${member(v)}${claim(v)}`,
      body: [
        p('To the External Review program:'),
        p(`${blank(v.recipient, 'Insurance company')} sent me its final appeal decision${dated(v)} and will not pay ${provider(v)}${care(v)}`), why(v),
        p('I am asking for an independent external review. My completed application is enclosed with a copy of my insurance card and the final denial letter.'), copy,
      ],
    }),
    send: {
      steps: [
        'Fill in and sign the state\u2019s external review form. This letter goes on top of it.',
        'Add copies of your insurance card, the final denial letter, and any medical records that help.',
        'Mail it to the address in the letter, fax it to 860-297-3872, or email it to externalreview@ct.gov.',
        'The Insurance Department gives you 120 days from the final denial. Urgent cases can be faster.',
        'Medicare, HUSKY, and some employer plans use a different process. Your denial letter says which one.',
      ],
      links: [LINKS.externalForm, LINKS.external],
    },
    sources: [LINKS.external, LINKS.externalForm, LINKS.ohaAppeal],
  },
  surprise: {
    billing: true,
    uses: ['account', 'amount', 'service', 'why'],
    letter: v => ({
      to: billingOffice(v), subject: `Dispute of an out-of-network bill, account ${account(v)}`,
      body: [
        p('To the Billing Office:'),
        p(`I am disputing your bill${dated(v)}${amount(v)}${care(v)}`), why(v),
        p('I believe surprise billing protections may apply to this care. Please:'),
        list([
          'Bill my insurer if you haven\u2019t, and check whether these protections apply.',
          'If they do, send me a new bill for no more than my in-network share.',
          'If you think they don\u2019t, explain why in writing. Include a copy of any notice and consent form you say I signed.',
          HOLD,
        ]),
        copy,
      ],
    }),
    send: {
      steps: [
        'Call your insurer first. Ask whether it treated the care as in-network.',
        'Send this letter to the billing address on your bill.',
        'If they won\u2019t fix it, file a complaint online. CMS also takes them by phone at 1-800-985-3059, and the Insurance Department at 1-800-203-3447.',
        'These protections cover most out-of-network emergency care, and some care from out-of-network providers at in-network hospitals.',
      ],
      links: [LINKS.cmsComplaint, LINKS.cidComplaint],
    },
    sources: [LINKS.surprise, LINKS.cmsComplaint, LINKS.cidComplaint],
  },
  estimate: {
    billing: true,
    uses: ['account', 'amount', 'estimate', 'service', 'why'],
    letter: v => ({
      to: billingOffice(v), subject: `Bill above my good faith estimate, account ${account(v)}`,
      body: [
        p('To the Billing Office:'),
        p(`I am disputing my bill${dated(v)}${amount(v)}. The good faith estimate you gave me was ${blank(money(v.billEstimate), 'amount')}.${v.service ? ` The care was: ${sentence(v.service)}` : ''}`), why(v),
        p('Please:'),
        list(['Lower the bill to the estimate, or explain each charge that went over it.', 'Send me an itemized bill.', HOLD]), copy,
      ],
    }),
    send: {
      steps: [
        'You can send this letter and also start a dispute with CMS. Don\u2019t wait on the letter if your time is running out.',
        'CMS takes disputes when one provider charged at least $400 over its estimate, you didn\u2019t use insurance, and the first bill is dated within the last 120 days.',
        'Have the bill, the estimate, and the provider\u2019s contact details ready. There is a $25 fee.',
        'To file by mail or fax instead, use the form. The address and fax number are on it.',
      ],
      links: [LINKS.cmsDispute, LINKS.cmsForm],
    },
    sources: [LINKS.cmsDispute, LINKS.cmsForm],
  },
  husky: {
    billing: true,
    uses: ['account', 'amount', 'member', 'service'],
    letter: v => ({
      to: billingOffice(v), subject: `HUSKY Health member billed, account ${account(v)}`,
      body: [
        p('To the Billing Office:'),
        p(`I received a bill${dated(v)}${amount(v)}${care(v)}`),
        p(`I have HUSKY Health. My member ID is ${member(v)}. Please:`),
        list(['Check my coverage for the date of care and bill HUSKY Health.', 'Send me a corrected bill or written notice that I owe nothing.', 'If you think I owe this, explain why in writing.', HOLD]), copy,
      ],
    }),
    send: {
      steps: [
        'Call the billing number on the bill first and give them your HUSKY member ID.',
        'If they still say you owe it, call HUSKY Member Engagement Services at 1-800-859-9889 before you pay.',
        'Got HUSKY after the care? Ask DSS at 1-855-626-6632 whether your coverage can reach back to that date.',
        'Did HUSKY itself turn down the care? Choose \u201cInsurance wouldn\u2019t pay\u201d at the top to ask for a hearing.',
      ],
      links: [LINKS.husky],
    },
    sources: [LINKS.husky],
  },
  collector: {
    uses: ['recipient', 'account', 'amount', 'why'],
    letter: v => ({
      to: [blank(v.recipient, 'Debt collector'), ...lines(v.recipientAddress)], subject: `Dispute of a debt, account ${account(v)}`,
      body: [
        p('To whom it may concern:'),
        p(`I dispute the debt${amount(v)} that you contacted me about${v.billed ? ` in your notice dated ${v.billed}` : ''}${v.billProvider ? `. You say it is for care from ${v.billProvider}` : ''}.`), why(v),
        p('Please:'),
        list(['Send me verification of this debt, including an itemized bill.', 'Send me the name and address of the original creditor.', 'Stop collecting until you have answered this letter.', 'If you report this debt to anyone, tell them I dispute it.']), copy,
      ],
    }),
    send: {
      steps: [
        'Send it within 30 days of getting the collector\u2019s validation notice. The CFPB says a written dispute in that time makes them pause until they answer.',
        'The CFPB suggests certified mail. Keep a copy.',
        'You don\u2019t have to pay or agree that you owe it before they answer.',
        'If they keep calling without answering, file a complaint with the CFPB.',
      ],
      links: [LINKS.debtComplaint],
    },
    sources: [LINKS.debt, LINKS.debtComplaint],
  },
};

/** An insurer's denial follows a different path for Medicare and for HUSKY. */
export function disputeRoute({ problem, billCoverage } = {}) {
  if (problem === 'denied' && billCoverage === 'medicare') return ROUTES.medicare;
  if (problem === 'denied' && billCoverage === 'husky') return ROUTES.hearing;
  return ROUTES[Object.hasOwn(PROBLEMS, problem ?? '') ? problem : 'error'];
}
