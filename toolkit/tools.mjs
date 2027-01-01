/**
 * The toolkit catalog. Each entry is one letter or worksheet, described as data:
 *
 *   fields  what the page asks for. `fact` shares a value with every other tool,
 *           `from` works out a starting value from the shared details.
 *   build   turns the current values into document blocks (see render.mjs).
 *           `from` also gets what the person typed in this tool, so one field can follow
 *           another. `resets` lists fields that go back to their starting value when this one
 *           changes, and `filled` says where a filled-in value came from. `options` can be a function when the choices depend on another field.
 *           A `rows` field can set `nextRow` to fill in the row the Add button makes.
 *   suggest returns a short reason to show the tool first, or nothing.
 *   send    says how to send it: steps, links to official forms, and whether the
 *           person can open the letter in their own email. Nothing is sent from here.
 *   next    links to the tool that usually comes after this one.
 *   urgent  puts a suggested tool ahead of the other suggestions.
 *
 * Rules for new entries: never state a legal conclusion, a deadline, or an
 * eligibility decision. Link the source for every claim in `tips`. Health and
 * disability details go in a letter only when the person adds them there.
 * Sources below were checked on 2026-12-24, and those for the application tracker,
 * hours log and security deposit letter on 2026-12-25, and for medical bills on
 * 2026-12-26. Dispute routes, the work rules and the office and hospital directory
 * (places.mjs) were checked on 2027-01-01.
 */
import { INSURERS, PROBLEMS, disputeRoute, startingProblem } from './bill-dispute.mjs';
import { blank, checks, dollars, h, letter, lines, list, money, p, sentence, table } from './blocks.mjs';
import { COVERAGE, RECEIVED, checkBill, hasInsurerShare, showDate } from './bill-check.mjs';
import { TOWN_NAMES, findHospital, findOffice, hospitalGroups, officeGroups, townOfficeGroups } from './places.mjs';
import { mayNeedHours } from '../shared/next-steps.mjs';
import { EXPENSES, FREQUENCIES, PROGRAMS, monthly, toAmount } from './facts.mjs';

export const TOPICS = {
  benefits: 'Benefits', money: 'Money', housing: 'Housing', utilities: 'Utilities', health: 'Health bills', offices: 'Town and state offices',
};

const SOURCES = {
  dssApply: ['CT DSS: Apply for SNAP', 'https://portal.ct.gov/dss/snap/supplemental-nutrition-assistance-program---snap/apply'],
  dssChecklist: ['CT DSS: Application checklist', 'https://portal.ct.gov/-/media/departments-and-agencies/dss/common-elements/husky-health-partners/application-checklist-flyer.pdf'],
  dssChanges: ['CT DSS: Changes you need to report for SNAP', 'https://portal.ct.gov/dss/snap/supplemental-nutrition-assistance-program---snap/changes-you-need-to-report'],
  mydss: ['MyDSS', 'https://mydss.ct.gov/'],
  husky: ['HUSKY Health application checklist', 'https://portal.ct.gov/-/media/hh/pdf/husky-health-application-checklist_final_41023.pdf'],
  ceap: ['CT DSS: How to apply for energy assistance', 'https://portal.ct.gov/dss/economic-security/winter-heating-assistance/energy-assistance---winter-heating/how-to-apply'],
  care4kids: ['Care 4 Kids: Apply', 'https://www.ctcare4kids.com/apply/'],
  care4kidsOnline: ['Care 4 Kids: Going paperless', 'https://www.ctcare4kids.com/care-4-kids-is-going-paperless/'],
  wic: ['CT WIC: How to apply', 'https://portal.ct.gov/DPH/WIC/How-To-Apply'],
  wicFaq: ['CT WIC: Common questions', 'https://portal.ct.gov/dph/wic/wic-program-faqs'],
  winter: ['CT Heating Help: Winter Protection Program', 'https://portal.ct.gov/heatinghelp/winter-protection-program'],
  pura: ['PURA: Customer rights and responsibilities', 'https://portal.ct.gov/pura/consumer-services/customer-rights--responsibilities'],
  hospital: ['Office of the Healthcare Advocate: Hospital assistance', 'https://portal.ct.gov/oha/get-help/hospital-assistance'],
  billErrors: ['CMS: Check your medical bill for errors', 'https://www.cms.gov/medical-bill-rights/help/guides/bill-errors'],
  billDispute: ['CMS: Dispute a medical bill', 'https://www.cms.gov/medical-bill-rights/help/dispute-a-bill'],
  ohaBills: ['Office of the Healthcare Advocate: Help with medical bills', 'https://portal.ct.gov/oha/knowledge-base/articles/health-insurance/medical-bills-and-debt/need-help-with-medical-bills'],
  surpriseBills: ['CT Insurance Department: Surprise bills', 'https://portal.ct.gov/cid/knowledge-base/articles/no-surprise-act'],
  huskyContact: ['HUSKY Health: Contact us', 'https://portal.ct.gov/husky/how-to-contact-us'],
  repairs: ['CTLawHelp: Getting repairs', 'https://ctlawhelp.org/files/pamphlets/housing/repairs-EN-ltr.pdf'],
  eviction: ['CTLawHelp: Evictions', 'https://ctlawhelp.org/files/pamphlets/housing/evictions-EN-tfold.pdf'],
  chro: ['CHRO: Fair housing if you have a disability', 'https://portal.ct.gov/CHRO/Complaint-Process/Fair-Housing/If-you-have-a-disability'],
  accessHealth: ['Access Health CT', 'https://www.accesshealthct.com/'],
  care4kidsStatus: ['Care 4 Kids: Program status', 'https://www.ctcare4kids.com/provider-information/status/'],
  snapHours: ['CT DSS: SNAP work rules', 'https://portal.ct.gov/dss/knowledge-base/articles/snap/abawd-work-rules'],
  workRules: ['CT DSS: SNAP and HUSKY D work rule changes', 'https://portal.ct.gov/dss/all-programs/dss-benefits-and-hr1/hr1-for-members/hr1-work-rule-changes'],
  huskyHours: ['Access Health CT: New HUSKY D work rules', 'https://help.accesshealthct.com/work-rules'],
  huskyCheck: ['HUSKY Health: HUSKY D work rules pre-screener', 'https://portal.ct.gov/husky/huskydprescreener'],
  huskyTiming: ['CT DSS: HUSKY D changes, guide for community groups (PDF)', 'https://cthosp.org/webfoo/wp-content/uploads/Providers-and-Community-Based-Organization-HUSKY-D-Resource-Materials-5.18.26.pdf'],
  deposit: ['CT Department of Banking: Rental security deposits', 'https://portal.ct.gov/dob/rental-security-deposits/rental-security-deposits/rental-security-deposits'],
  legal: ['Connecticut Legal Services: Get help', 'https://ctlegal.org/get-help/'],
};

// Shared contact fields. Typed once, reused in every letter.
const NAME = { id: 'name', fact: 'name', label: 'Your full name', autocomplete: 'name' };
const ADDRESS = { id: 'address', fact: 'address', label: 'Your mailing address', type: 'textarea', rows: 2, autocomplete: 'street-address', wide: true };
const PHONE = { id: 'phone', fact: 'phone', label: 'Phone number', type: 'tel', autocomplete: 'tel', optional: true };
const EMAIL = { id: 'email', fact: 'email', label: 'Email', type: 'email', autocomplete: 'email', optional: true };
const CLIENT = { id: 'clientId', fact: 'clientId', label: 'DSS client ID', optional: true };
const LANDLORD = { id: 'landlord', fact: 'landlord', label: 'Landlord or property manager' };
const LANDLORD_ADDRESS = { id: 'landlordAddress', fact: 'landlordAddress', label: 'Their mailing address', type: 'textarea', rows: 2, optional: true, wide: true };
const DATE = { id: 'date', label: 'Date on the letter', placeholder: 'Leave blank to fill in by hand', optional: true };
// Shared by the bill checker and the letters it leads to.
const BILL_PROVIDER = { id: 'billProvider', fact: 'billProvider', label: 'Hospital or provider' };
const BILL_ACCOUNT = { id: 'billAccount', fact: 'billAccount', label: 'Account or bill number', optional: true };
const BILL_OWED = { id: 'billOwed', fact: 'billOwed', label: 'Amount due on the bill', type: 'money' };
// Choosing a hospital fills in its name everywhere and its address in the letter being written.
const HOSPITAL = {
  id: 'hospital', fact: 'billProvider', label: 'Pick a Connecticut hospital', type: 'select', wide: true, empty: 'Choose one, or type a name below',
  options: (_, facts) => hospitalGroups(facts.town), resets: ['billAddress'],
};
const BILL_ADDRESS = {
  id: 'billAddress', label: 'Where the letter goes', type: 'textarea', rows: 2, optional: true, wide: true,
  from: facts => findHospital(facts.billProvider)?.address ?? '', filled: 'The hospital\u2019s street address',
  hint: 'If your bill shows a different address for letters or questions, use that one.',
};
const OFFICE_TOWN = { id: 'officeTown', label: 'Which town or city?', type: 'select', options: TOWN_NAMES, from: facts => (Object.hasOwn(TOWN_NAMES, facts.town ?? '') ? facts.town : '') };
const officeTown = (facts, saved) => saved.officeTown ?? OFFICE_TOWN.from(facts);
const PEOPLE = {
  id: 'people', fact: 'people', label: 'People in your home', type: 'rows', wide: true, add: 'Add a person',
  columns: [{ id: 'label', label: 'Person' }, { id: 'age', label: 'Age' }, { id: 'relationship', label: 'Relationship to you' }],
};
const INCOMES = {
  id: 'incomes', fact: 'incomes', label: 'Income before taxes', type: 'rows', wide: true, add: 'Add income',
  columns: [
    { id: 'who', label: 'Who' }, { id: 'source', label: 'Source' },
    { id: 'amount', label: 'Amount', type: 'money' },
    { id: 'frequency', label: 'How often', type: 'select', options: FREQUENCIES, initial: 'monthly' },
  ],
};
const COSTS = { id: 'expenses', fact: 'expenses', label: 'Monthly costs', type: 'costs', wide: true, hint: 'Enter monthly amounts. Leave out anything that doesn\u2019t apply.' };

export function incomeSummary(rows = []) {
  const filled = rows.filter(row => row.who || row.source || row.amount);
  const amounts = filled.map(row => monthly(row.amount, row.frequency));
  return {
    rows: filled.map((row, index) => [
      row.who || '', row.source || '', money(row.amount), FREQUENCIES[row.frequency] ?? '',
      amounts[index] == null ? '' : dollars.format(amounts[index]),
    ]),
    total: amounts.reduce((sum, amount) => sum + (amount ?? 0), 0),
    // One-time payments and blanks are listed but can't be counted by month.
    uncounted: amounts.some(amount => amount == null),
  };
}

export function costSummary(expenses = {}) {
  const rows = EXPENSES.map(({ key, label }) => [label, toAmount(expenses[key])]).filter(([, amount]) => amount);
  return { rows: rows.map(([label, amount]) => [label, dollars.format(amount)]), total: rows.reduce((sum, [, amount]) => sum + amount, 0) };
}

const incomeTable = summary => table(['Who', 'Source', 'Amount', 'How often', 'About per month'], summary.rows,
  ['Total', '', '', '', dollars.format(summary.total)]);
const uncountedNote = summary => summary.uncounted && p('One-time payments and rows without an amount are not in the monthly total.');

/** What each program's own page or form asks for. */
const DOCUMENTS = {
  snap: {
    label: 'SNAP and cash assistance (DSS)',
    items: () => [
      'Proof of identity and Social Security number',
      'Proof you live in Connecticut, such as a rent receipt, lease, utility bill, deed, or mortgage statement',
    ],
    income: true,
    costs: ['Current rent receipt, lease, or mortgage statement', 'Current utility bills', 'Current medical costs you pay yourself'],
    childcare: 'Current child care costs',
    note: 'DSS says proof is due within 30 days of when you submit the application form.',
    sources: [SOURCES.dssApply, SOURCES.dssChecklist],
  },
  husky: {
    label: 'HUSKY Health',
    items: () => [
      'Full names and dates of birth for everyone in the household',
      'Your Connecticut address',
      'Social Security numbers, if applicable. State HUSKY A and State HUSKY B do not require them',
      'Income information',
      'Details of any other health coverage',
    ],
    sources: [SOURCES.husky],
  },
  ceap: {
    label: 'Energy assistance (CEAP)',
    items: facts => [
      'Your most recent electric bill',
      ['Heating oil', 'Propane', 'Kerosene'].includes(facts.heatSource)
        ? 'The name of your fuel vendor'
        : facts.heatSource === 'Natural gas' || facts.heatSource === 'Electricity'
          ? 'Your most recent gas or electric heating bill'
          : 'Your most recent gas or electric heating bill, or the name of your oil, propane, or kerosene vendor',
      facts.noIncome
        ? 'The Zero Income Form, if the household has had no income for four weeks or longer'
        : 'Proof of income from the last 30 days, any four weeks in a row in the last three months, or the last 12 months',
      facts.selfEmployed && 'The Self-Employment Worksheet and your most recent IRS Form 1040 with all schedules',
    ],
    note: 'If everyone in the home gets SNAP, TFA, or SSI, the program may not need more proof of income.',
    sources: [SOURCES.ceap],
  },
  care4kids: {
    label: 'Care 4 Kids',
    items: facts => [
      'The Parent Provider Agreement Form, filled in by you and your child care provider',
      'Recent pay stubs: the last 4 if paid weekly, the last 2 if paid every two weeks or twice a month, or the last 1 if paid monthly',
      facts.selfEmployed && 'Signed IRS Form 1040 with Schedule 1 and Schedule C, or the Self-Employment Business Form, plus business records',
      'Proof of enrollment and a class schedule, if you are in school or training',
    ],
    note: 'Starting January 1, 2027, Care 4 Kids accepts applications, renewals, and changes only through its online Parent Portal.',
    sources: [SOURCES.care4kids, SOURCES.care4kidsOnline],
  },
  wic: {
    label: 'WIC',
    items: () => ['Proof of income', 'Proof of identity', 'Proof of where you live'],
    note: 'Ask your WIC office which papers count for each one.',
    sources: [SOURCES.wic, SOURCES.wicFaq],
  },
};

const DSS_INCOME_PROOF = [
  [/employment pay|wages/i, 'One month of pay stubs'],
  [/self-employment|gig/i, 'A three-month profit and loss statement for self-employment'],
  [/unemployment/i, 'Four weeks of unemployment income'],
  [/child support/i, 'Three months of child support income'],
  [/pension|veterans/i, 'Pension or VA benefit statement'],
  [/social security|ssi/i, 'Social Security or SSI award letter'],
];

function documentItems(id, facts) {
  const program = DOCUMENTS[id];
  const items = program.items(facts).filter(Boolean);
  if (program.income) {
    const sources = (facts.incomes ?? []).map(row => row.source);
    const proofs = DSS_INCOME_PROOF.filter(([pattern]) => sources.some(source => pattern.test(source))).map(([, item]) => item);
    items.push(...(proofs.length ? proofs : ['Proof of all income, such as one month of pay stubs']));
    items.push('Current bank statements');
    items.push(...program.costs);
    if (facts.usesChildcare) items.push(program.childcare);
  }
  return items;
}

const chosenPrograms = facts => facts.programs ?? [];

/** Where each application goes and what to do while it is pending. */
const APPLYING = {
  snap: {
    where: 'MyDSS online, by mail, or at a DSS Resource Center', phone: '1-855-626-6632',
    steps: [
      'Apply online if you can. DSS says those applications are processed sooner.',
      'Answer the phone if DSS calls to interview you.',
      'Call DSS if you haven\u2019t heard from them two weeks after you applied.',
      'Watch for a letter. DSS says you\u2019ll get one within 30 days, or benefits within 7 days in an emergency.',
    ],
    sources: [SOURCES.dssApply, SOURCES.mydss],
  },
  husky: {
    where: 'Access Health CT, online or by phone', phone: '1-855-805-4325',
    steps: ['Write down your application ID.', 'Send any proof they ask for, and keep a copy.', 'Ask when you should expect a decision.'],
    sources: [SOURCES.accessHealth, SOURCES.husky],
  },
  ceap: {
    where: 'Your local Community Action Agency', phone: '2-1-1 can tell you which one',
    steps: ['Ask for an appointment or how to apply online.', 'If you\u2019re nearly out of fuel or have a shutoff notice, say so first.', 'Ask which vendor or company the payment will go to.'],
    sources: [SOURCES.ceap],
  },
  care4kids: {
    where: 'The Care 4 Kids Parent Portal, online', phone: '1-888-214-5437',
    steps: ['Ask your child care provider to sign the agreement form.', 'Ask whether there is a wait list and how you\u2019ll hear when your turn comes.', 'Keep your contact details up to date in the portal.'],
    sources: [SOURCES.care4kids, SOURCES.care4kidsStatus],
  },
  wic: {
    where: 'Your local WIC office', phone: '1-800-741-2142',
    steps: ['Ask for an appointment and what to bring.', 'Ask whether part of the visit can be by phone.'],
    sources: [SOURCES.wic, SOURCES.wicFaq],
  },
};
const APPLICATION_STATUS = { todo: 'Not started', sent: 'Sent', proof: 'They asked for papers', approved: 'Approved', denied: 'Denied' };

const WORK_ACTIVITIES = { work: 'Work', training: 'Job training', volunteer: 'Volunteering', school: 'School' };
/** The monthly target in the SNAP and HUSKY D work rules. */
export const HOURS_TARGET = 80;
/** The monthly income DSS lists as another way to meet the HUSKY D rule. */
const HUSKY_D_INCOME = 580;
const weekRow = (week, last) => ({ date: `Week ${week}`, activity: last?.activity ?? 'work', place: last?.place ?? '', hours: '' });
export function hoursTotal(rows = []) {
  return Math.round(rows.reduce((sum, row) => sum + (toAmount(row.hours) ?? 0), 0) * 100) / 100;
}
const AGENCIES = {
  dss: { label: 'DSS Benefits Center', phone: '1-855-626-6632', ask: 'SNAP, cash assistance, or HUSKY', id: true },
  ahct: { label: 'Access Health CT', phone: '1-855-805-4325', ask: 'HUSKY or a marketplace plan' },
  211: { label: '2-1-1 Connecticut', phone: '2-1-1', ask: 'local food, housing, heating, or other help' },
  utility: { label: 'My utility company', phone: '', ask: 'my bill' },
  legal: { label: 'Statewide Legal Services', phone: '1-800-453-3320', ask: 'free legal advice' },
  town: { label: 'A town or city office', phone: '', ask: '' },
  hospital: { label: 'A hospital, about a bill', phone: '', ask: 'financial assistance or my bill' },
  other: { label: 'Another office', phone: '', ask: '' },
};

/** Who the call planner is calling, with the number when an official list gives one. */
function callee({ agency, officeTown: town, office: id, hospital: name }) {
  const base = AGENCIES[agency] ?? AGENCIES.other;
  const office = agency === 'town' && findOffice(town, id);
  if (office) return { ...base, label: office.to[0], phone: office.phone };
  const hospital = agency === 'hospital' && findHospital(name);
  if (hospital) return { ...base, label: `${hospital.name}, financial assistance`, phone: hospital.phone };
  return base;
}
const startingAgency = facts => (facts.shutoffNotice ? 'utility' : 'dss');

export const TOOLS = [
  {
    id: 'application-worksheet', topic: 'benefits', kind: 'Worksheet', title: 'Benefits application worksheet',
    summary: 'Your household, income, and monthly costs on one sheet, ready to copy into any application.',
    suggest: facts => (chosenPrograms(facts).length ? 'Uses your screener answers' : ''),
    fields: [
      NAME, { id: 'town', fact: 'town', label: 'Town or city' }, ADDRESS, PHONE, EMAIL, CLIENT,
      { id: 'language', fact: 'language', label: 'Language you prefer', optional: true },
      { id: 'householdSize', fact: 'householdSize', label: 'People in your home, including you', inputmode: 'numeric' },
      PEOPLE, INCOMES, COSTS,
      { id: 'notes', label: 'Anything else to mention', type: 'textarea', rows: 3, optional: true, wide: true },
    ],
    build(v) {
      const income = incomeSummary(v.incomes);
      const costs = costSummary(v.expenses);
      const people = (v.people ?? []).filter(row => row.label || row.age || row.relationship);
      return {
        kind: 'worksheet',
        blocks: [
          h('About you'),
          table(['Detail', 'Your answer'], [
            ['Name', v.name], ['Address', lines(v.address).join(', ')], ['Town or city', v.town], ['Phone', v.phone],
            ['Email', v.email], ['DSS client ID', v.clientId], ['Preferred language', v.language], ['People in the home', v.householdSize],
          ].map(([label, value]) => [label, value || ''])),
          h('People in your home'),
          people.length ? table(['Person', 'Age', 'Relationship'], people.map(row => [row.label, row.age, row.relationship])) : p('No one added yet.'),
          h('Income before taxes'),
          ...(income.rows.length ? [incomeTable(income), uncountedNote(income)] : [p('No income added yet.')]),
          h('Monthly costs'),
          costs.rows.length ? table(['Cost', 'Per month'], costs.rows, ['Total', dollars.format(costs.total)]) : p('No costs added yet.'),
          ...(v.notes ? [h('Notes'), p(v.notes)] : []),
        ].filter(Boolean),
      };
    },
    tips: ['Leave Social Security numbers off this sheet. Enter them only on the official application.', 'Programs count people and income in different ways, so an application may ask for these details differently.'],
    sources: [SOURCES.mydss, SOURCES.dssApply],
  },
  {
    id: 'document-checklist', topic: 'benefits', kind: 'Checklist', title: 'Document checklist',
    summary: 'The papers each program asks for, matched to your kind of income and heat.',
    suggest: facts => (chosenPrograms(facts).length ? `Covers ${chosenPrograms(facts).map(id => PROGRAMS[id]).join(', ')}` : ''),
    fields: [
      {
        id: 'programs', label: 'Which programs are you applying for?', type: 'checks', wide: true,
        options: Object.fromEntries(Object.entries(DOCUMENTS).map(([id, { label }]) => [id, label])), from: chosenPrograms,
      },
      { id: 'extra', label: 'Other papers you were asked for', type: 'textarea', rows: 3, optional: true, wide: true, hint: 'One per line. Copy the wording from your notice.' },
    ],
    build(v, facts) {
      const programs = (v.programs ?? []).filter(id => Object.hasOwn(DOCUMENTS, id));
      return {
        kind: 'worksheet',
        blocks: [
          ...(programs.length ? [] : [p('Choose at least one program to see its list.')]),
          ...programs.flatMap(id => [
            h(DOCUMENTS[id].label), checks(documentItems(id, facts)), ...(DOCUMENTS[id].note ? [p(DOCUMENTS[id].note)] : []),
          ]),
          ...(lines(v.extra).length ? [h('Other papers you were asked for'), checks(lines(v.extra))] : []),
        ],
      };
    },
    tips: ['Send copies and keep the originals.', 'Your notice or caseworker may ask for something that isn\u2019t listed here. Follow what they ask for.'],
    sources: v => {
      const chosen = (v.programs ?? []).filter(id => Object.hasOwn(DOCUMENTS, id));
      return (chosen.length ? chosen : Object.keys(DOCUMENTS)).flatMap(id => DOCUMENTS[id].sources);
    },
  },
  {
    id: 'application-tracker', topic: 'benefits', kind: 'Planner', title: 'Application tracker',
    summary: 'Where to apply, what to do next, and a record of every date and confirmation number.',
    suggest: facts => (chosenPrograms(facts).length ? 'Starts with your likely programs' : ''),
    fields: [
      {
        id: 'programs', label: 'Which programs are you applying for?', type: 'checks', wide: true,
        options: Object.fromEntries(Object.keys(APPLYING).map(id => [id, PROGRAMS[id]])), from: chosenPrograms,
      },
      {
        id: 'applications', label: 'Your applications', type: 'rows', wide: true, add: 'Add an application',
        columns: [
          { id: 'program', label: 'Program' },
          { id: 'status', label: 'Where it stands', type: 'select', options: APPLICATION_STATUS, initial: 'todo' },
          { id: 'applied', label: 'Date you applied', placeholder: 'For example, January 5' },
          { id: 'number', label: 'Confirmation number' },
          { id: 'next', label: 'Next step and date' },
        ],
        from: facts => chosenPrograms(facts).filter(id => Object.hasOwn(APPLYING, id))
          .map(id => ({ program: PROGRAMS[id], status: 'todo', applied: '', number: '', next: '' })),
      },
    ],
    build(v) {
      const programs = (v.programs ?? []).filter(id => Object.hasOwn(APPLYING, id));
      const applications = (v.applications ?? []).filter(row => row.program || row.applied || row.number || row.next);
      return {
        kind: 'worksheet',
        blocks: [
          h('Your applications'),
          applications.length
            ? table(['Program', 'Status', 'Applied', 'Confirmation', 'Next step'],
              applications.map(row => [row.program || '', APPLICATION_STATUS[row.status] ?? '', row.applied || '', row.number || '', row.next || '']))
            : p('Add an application to start your list.'),
          ...programs.flatMap(id => [
            h(PROGRAMS[id]),
            { type: 'lines', lines: [`Apply: ${APPLYING[id].where}`, `Phone: ${APPLYING[id].phone}`] },
            checks(APPLYING[id].steps),
          ]),
          h('Calls and letters'),
          { type: 'lines', lines: Array(3).fill(['Date and who I spoke with: ____________________', 'What they said: ______________________________', '']).flat() },
        ],
      };
    },
    tips: ['Save the confirmation page or number each time you apply.', 'If you\u2019re denied and disagree, read the notice for how to ask for a hearing and by when.', 'This list clears when you close the tab. Download or print it to keep it.'],
    sources: v => {
      const chosen = (v.programs ?? []).filter(id => Object.hasOwn(APPLYING, id));
      return (chosen.length ? chosen : Object.keys(APPLYING)).flatMap(id => APPLYING[id].sources);
    },
  },
  {
    id: 'hours-log', topic: 'benefits', kind: 'Worksheet', title: 'Work and volunteer hours log',
    summary: 'Add up your hours for the SNAP and HUSKY D work rules, with a line for someone to confirm them.',
    suggest: facts => (mayNeedHours(facts) ? 'Some adults on SNAP or HUSKY D need this' : ''),
    next: () => ({ tool: 'dss-cover-sheet', label: 'Mailing SNAP proof? Make a cover sheet' }),
    fields: [
      NAME, CLIENT,
      { id: 'month', label: 'Month and year', placeholder: 'For example, January 2027' },
      { id: 'pay', label: 'Pay before taxes this month', type: 'money', optional: true, hint: 'Pay can count too. See the notes under the preview.' },
      {
        id: 'hours', label: 'Your hours', type: 'rows', wide: true, add: 'Add hours',
        hint: 'One line a week is enough. Each new line keeps the same employer. You can also print it blank and fill it in by hand.',
        from: () => [weekRow(1)],
        nextRow: rows => weekRow(rows.length + 1, rows.at(-1)),
        columns: [
          { id: 'date', label: 'Day or week' },
          { id: 'activity', label: 'What you did', type: 'select', options: WORK_ACTIVITIES, initial: 'work' },
          { id: 'place', label: 'Employer or organization' },
          { id: 'hours', label: 'Hours', inputmode: 'decimal' },
        ],
      },
      { id: 'contact', label: 'Someone who can confirm your hours', optional: true, wide: true, placeholder: 'Name, role, and phone number' },
    ],
    build(v) {
      const used = (v.hours ?? []).filter(row => row.place || row.hours || (row.date && !/^Week \d+$/.test(row.date)));
      // An empty log prints five blank weeks to fill in by hand.
      const rows = used.length ? used : [1, 2, 3, 4, 5].map(week => weekRow(week));
      const total = hoursTotal(rows);
      return {
        kind: 'worksheet',
        blocks: [
          table(['Detail', 'Your answer'], [
            ['Name', v.name || ''], ['DSS client ID', v.clientId || ''], ['Month', v.month || ''], ['Pay before taxes this month', money(v.pay)],
          ]),
          h('Hours'),
          table(['Day or week', 'Activity', 'Where', 'Hours'], rows.map(row => [row.date || '', used.length ? WORK_ACTIVITIES[row.activity] ?? '' : '', row.place || '', row.hours || '']),
              ['Total', '', '', total ? String(total) : '']),
          total > 0 && p(total >= HOURS_TARGET
            ? `This adds up to ${HOURS_TARGET} hours or more for the month.`
            : `${Math.round((HOURS_TARGET - total) * 100) / 100} more hours would bring this month to ${HOURS_TARGET}.`),
          toAmount(v.pay) >= HUSKY_D_INCOME && p(`This month\u2019s pay is $${HUSKY_D_INCOME} or more. DSS lists that as another way to meet the HUSKY D rule.`),
          h('Confirmed by'),
          { type: 'lines', lines: [v.contact || 'Name, role, and phone: ______________________________', '', 'Signature: ______________________________  Date: ____________'] },
        ].filter(Boolean),
      };
    },
    tips: [
      'SNAP: DSS says adults 18 to 64 who don\u2019t live with a child under 14 may need 80 hours a month of work, training, or volunteering, or pay of at least $217.50 a week.',
      'HUSKY D: since January 1, 2027, DSS says adults 19 to 64 who don\u2019t live with a child under 14 may need 80 hours a month, at least half-time school, or income of at least $580 a month.',
      'HUSKY D timing: new applicants may be asked about the month before they apply. If you already have HUSKY D, it can come up when you renew in 2027, for at least one month out of the last six.',
      'Many people are exempt, including people who are pregnant, have a health condition that keeps them from working, or care for someone who is ill or disabled. Use the HUSKY D pre-screener below, or ask, before you assume the rule applies to you.',
      'Send SNAP proof to DSS, through MyDSS if you can. Send HUSKY D proof to Access Health CT, 1-855-805-4325. Keep pay stubs and sign-in sheets with this log.',
    ],
    sources: [SOURCES.workRules, SOURCES.snapHours, SOURCES.huskyHours, SOURCES.huskyCheck, SOURCES.huskyTiming],
  },
  {
    id: 'dss-cover-sheet', topic: 'benefits', kind: 'Cover sheet', title: 'DSS document cover sheet',
    summary: 'A cover sheet for papers you mail or drop off, with your client ID and a list of what\u2019s inside.',
    suggest: facts => (facts.dssNotice ? 'You have paperwork from DSS' : mayNeedHours(facts) ? 'For proof you mail to DSS' : ''),
    warning: 'Sending HUSKY D work rule proof? Send it to Access Health CT, not to DSS. Upload it at AccessHealthCT.com or call 1-855-805-4325.',
    fields: [
      NAME, CLIENT, { id: 'caseNumber', label: 'DSS case number', optional: true }, PHONE, ADDRESS,
      {
        id: 'programs', label: 'Which benefits are these papers for?', type: 'checks', wide: true,
        options: { snap: 'SNAP', husky: 'HUSKY Health', cash: 'Cash assistance' },
        // HUSKY isn't ticked ahead of time because many HUSKY papers go to Access Health CT.
        from: facts => ([...(facts.receiving ?? []), ...(facts.programs ?? [])].includes('snap') ? ['snap'] : []),
      },
      {
        id: 'reason', label: 'Why are you sending them?', type: 'select',
        options: { application: 'New application', renewal: 'Renewal', request: 'DSS asked for them', change: 'Reporting a change' },
      },
      { id: 'pages', label: 'Total pages, including this one', inputmode: 'numeric', optional: true },
      { id: 'documents', label: 'What\u2019s in the envelope?', type: 'textarea', rows: 5, wide: true, hint: 'One paper per line.' },
    ],
    build(v) {
      const names = { snap: 'SNAP', husky: 'HUSKY Health', cash: 'Cash assistance' };
      const reasons = { application: 'New application', renewal: 'Renewal', request: 'Documents DSS requested', change: 'Reporting a change' };
      return {
        kind: 'worksheet',
        blocks: [
          { type: 'lines', lines: ['To: DSS Scanning Center', 'PO Box 1320', 'Manchester, CT 06045-1320'] },
          table(['Detail', 'Your answer'], [
            ['Name', blank(v.name, 'Your full name')], ['Client ID', blank(v.clientId, 'DSS client ID')], ['Case number', v.caseNumber || ''],
            ['Phone', v.phone || ''], ['Address', lines(v.address).join(', ')],
            ['Benefits', (v.programs ?? []).map(id => names[id]).filter(Boolean).join(', ')],
            ['Reason', reasons[v.reason] ?? ''], ['Total pages', v.pages || ''],
          ]),
          h('Papers enclosed'),
          lines(v.documents).length ? checks(lines(v.documents)) : p('[List each paper]'),
        ],
      };
    },
    tips: ['DSS says uploading through MyDSS gets papers processed sooner than mail.', 'Write your client ID on every page in case the pages get separated.', 'Keep a copy of everything, and note the day you sent it.'],
    sources: [SOURCES.dssApply, SOURCES.mydss, SOURCES.workRules],
  },
  {
    id: 'change-report', topic: 'benefits', kind: 'Letter', title: 'Report a change to DSS',
    summary: 'Tell DSS about a new job, lost income, a move, or a change in who lives with you.',
    suggest: facts => ((facts.receiving ?? []).some(id => ['snap', 'husky'].includes(id)) ? 'You already receive SNAP or HUSKY' : ''),
    fields: [
      NAME, CLIENT, ADDRESS, PHONE, DATE,
      {
        id: 'changes', label: 'What changed?', type: 'checks', wide: true,
        options: { income: 'Income or job', address: 'Address', people: 'Who lives with me', housing: 'Rent or utility costs', other: 'Something else' },
      },
      { id: 'when', label: 'When did it change?', placeholder: 'For example, December 1, 2026' },
      { id: 'details', label: 'What was it before, and what is it now?', type: 'textarea', rows: 4, wide: true },
      { id: 'proof', label: 'Papers you are enclosing', optional: true, wide: true },
    ],
    build(v) {
      const names = { income: 'my income or job', address: 'my address', people: 'who lives with me', housing: 'my rent or utility costs', other: 'my situation' };
      const changed = (v.changes ?? []).map(id => names[id]).filter(Boolean);
      const joined = changed.length > 1 ? `${changed.slice(0, -1).join(', ')} and ${changed.at(-1)}` : changed[0];
      return letter(v, {
        to: ['Connecticut Department of Social Services', 'DSS Scanning Center', 'PO Box 1320', 'Manchester, CT 06045-1320'],
        subject: `Reporting a change, client ID ${blank(v.clientId, 'DSS client ID')}`,
        body: [
          p('To the Department of Social Services:'),
          p(`I am reporting a change in ${blank(joined, 'what changed')}. It happened on ${blank(v.when, 'date of the change')}.`),
          p(sentence(blank(v.details, 'Describe what it was before and what it is now'))),
          p('Please update my case and send me written notice of any change to my benefits. If you need more information, please contact me at the address or phone number above.'),
        ],
        enclosures: v.proof,
      });
    },
    tips: [
      'SNAP requires some changes to be reported by the 10th day of the month after the change. The DSS page lists which ones. Other programs have their own rules.',
      'You can also report changes in MyDSS or by calling 1-855-626-6632.',
    ],
    sources: [SOURCES.dssChanges, SOURCES.mydss],
  },
  {
    id: 'call-planner', topic: 'benefits', kind: 'Script', title: 'Phone call planner',
    summary: 'What to say, what to have ready, and space to write down what they told you.',
    suggest: () => '',
    fields: [
      { id: 'agency', label: 'Who are you calling?', type: 'select', options: Object.fromEntries(Object.entries(AGENCIES).map(([id, { label }]) => [id, label])), from: startingAgency, resets: ['number'] },
      { ...OFFICE_TOWN, when: v => v.agency === 'town', resets: ['number'] },
      {
        id: 'office', label: 'Which department?', type: 'select', when: v => v.agency === 'town', options: v => townOfficeGroups(v.officeTown),
        hint: 'Pick a town first to see its departments.', resets: ['number'],
      },
      { ...HOSPITAL, empty: undefined, when: v => v.agency === 'hospital', resets: ['billAddress', 'number'] },
      {
        id: 'number', label: 'Their number', type: 'tel', optional: true, hint: 'We fill this in for the offices we know.', filled: 'From an official list',
        from: (facts, saved) => callee({ ...saved, agency: saved.agency ?? startingAgency(facts), officeTown: officeTown(facts, saved), hospital: facts.billProvider }).phone,
      },
      NAME, CLIENT,
      { id: 'reason', label: 'Why are you calling?', type: 'textarea', rows: 3, wide: true },
      { id: 'questions', label: 'Questions to ask', type: 'textarea', rows: 4, wide: true, hint: 'One per line.', from: () => 'What do you need from me, and how should I send it?\nWhat happens next, and when should I hear back?\nCan you send me that in writing?' },
      { id: 'language', fact: 'language', label: 'Interpreter needed in', optional: true, placeholder: 'For example, Spanish' },
    ],
    build(v) {
      const agency = callee(v);
      return {
        kind: 'worksheet',
        blocks: [
          { type: 'lines', lines: [`Calling: ${agency.label}`, `Number: ${blank(v.number, 'Phone number')}`] },
          h('What to say'),
          p(`Hello, my name is ${blank(v.name, 'your name')}.${agency.id ? ` My client ID is ${blank(v.clientId, 'your client ID')}.` : ''}${v.language ? ` I need a ${v.language} interpreter, please.` : ''}`),
          p(`I am calling because ${blank(v.reason, agency.ask ? `your reason, such as a question about ${agency.ask}` : 'your reason')}`),
          h('Questions to ask'),
          checks(lines(v.questions).length ? lines(v.questions) : ['[Your questions]']),
          h('Notes from the call'),
          { type: 'lines', lines: ['Date and time: ______________________________', 'Name of the person I spoke with: ______________________________', 'Confirmation or reference number: ______________________________', 'What they said:', '____________________________________________________________', '____________________________________________________________', '____________________________________________________________', 'What I need to do next, and by when:', '____________________________________________________________'] },
        ],
      };
    },
    tips: ['Have your latest notice or bill in front of you when you call.'],
    sources: v => [
      SOURCES.dssApply, SOURCES.husky, SOURCES.repairs,
      ...(v.agency === 'hospital' ? [SOURCES.hospital] : []), ...[v.agency === 'town' && findOffice(v.officeTown, v.office)?.source].filter(Boolean),
    ],
  },
  {
    id: 'monthly-budget', topic: 'money', kind: 'Worksheet', title: 'Monthly budget',
    summary: 'See what comes in, what goes out, and what\u2019s left. Totals update as you type.',
    suggest: facts => (facts.incomes?.length && Object.keys(facts.expenses ?? {}).length ? 'Your income and costs are already filled in' : ''),
    fields: [
      INCOMES,
      { id: 'withheld', label: 'Taxes and deductions taken from pay, per month', type: 'money', optional: true, hint: 'Your pay stub shows this.' },
      { id: 'benefits', label: 'Benefits you receive, per month', type: 'money', optional: true, hint: 'For example, SNAP. Skip any you listed as income.' },
      COSTS,
    ],
    build(v) {
      const income = incomeSummary(v.incomes);
      const costs = costSummary(v.expenses);
      const withheld = toAmount(v.withheld) ?? 0;
      const benefits = toAmount(v.benefits) ?? 0;
      const left = Math.round((income.total - withheld + benefits - costs.total) * 100) / 100;
      return {
        kind: 'worksheet',
        blocks: [
          table(['Summary', 'Per month'], [
            ['Income before taxes', dollars.format(income.total)],
            ['Taxes and deductions', withheld ? `-${dollars.format(withheld)}` : dollars.format(0)],
            ['Benefits', dollars.format(benefits)],
            ['Costs', costs.total ? `-${dollars.format(costs.total)}` : dollars.format(0)],
          ], [left < 0 ? 'Short by' : 'Left over', dollars.format(Math.abs(left))]),
          h('Money coming in'),
          ...(income.rows.length ? [incomeTable(income), uncountedNote(income)] : [p('No income added yet.')]),
          h('Money going out'),
          costs.rows.length ? table(['Cost', 'Per month'], costs.rows, ['Total', dollars.format(costs.total)]) : p('No costs added yet.'),
        ].filter(Boolean),
      };
    },
    tips: ['If you\u2019re short most months, 2-1-1 can point you to local help with food, rent, and heat.'],
    sources: [['211 Connecticut', 'https://www.211ct.org/']],
  },
  {
    id: 'utility-plan', topic: 'utilities', kind: 'Letter', title: 'Ask for a utility payment plan',
    summary: 'Ask your electric or gas company for a plan you can afford, and whether you qualify for hardship protection.',
    urgent: facts => facts.shutoffNotice,
    suggest: facts => (facts.shutoffNotice ? 'You mentioned a shutoff' : facts.behindUtility ? 'You\u2019re behind on a utility bill' : ''),
    fields: [
      NAME, ADDRESS, PHONE, DATE,
      { id: 'utilityCompany', fact: 'utilityCompany', label: 'Utility company' },
      { id: 'account', label: 'Account number', optional: true },
      { id: 'owed', fact: 'utilityOwed', label: 'Amount you owe', type: 'money', optional: true },
      { id: 'offer', label: 'What you can pay each month', type: 'money', optional: true },
      { id: 'reason', label: 'What made it hard to pay?', type: 'textarea', rows: 3, optional: true, wide: true, hint: 'Share only what you\u2019re comfortable sharing.' },
      { id: 'notice', label: 'Shutoff date on your notice', optional: true, placeholder: 'Copy it exactly as printed' },
      {
        id: 'medical', label: 'Mention a medical need', type: 'check', wide: true,
        hint: 'Check this only if you want the company to know that losing service would put someone\u2019s health at risk.',
      },
    ],
    build(v) {
      const asks = [
        v.offer && money(v.offer) ? `Set up a payment arrangement of ${money(v.offer)} per month on top of my current bill.` : 'Set up a payment arrangement I can afford.',
        'Tell me whether my account qualifies for financial hardship status and winter protection, and what proof you need.',
        'Tell me about any program that matches my payments or lowers what I owe.',
        v.medical && 'Send me the medical protection form for my doctor\u2019s office to complete. Losing service would put the health of someone in my home at risk.',
        v.notice && 'Hold any shutoff while you review this request.',
      ].filter(Boolean);
      return letter(v, {
        to: [blank(v.utilityCompany, 'Utility company'), 'Customer Service'],
        subject: `Request for a payment arrangement, account ${blank(v.account, 'account number')}`,
        body: [
          p('To Customer Service:'),
          p(`I am having trouble paying my utility bill${money(v.owed) ? ` and owe about ${money(v.owed)}` : ''}. I want to keep my service on and pay what I can.${v.notice ? ` I received a notice with a shutoff date of ${v.notice}.` : ''}`),
          v.reason && p(sentence(v.reason)),
          p('Please:'), list(asks),
          p('Please confirm any arrangement in writing.'),
        ],
      });
    },
    tips: [
      'If you have a shutoff notice, call the company today. Don\u2019t rely on a letter alone.',
      'Connecticut\u2019s Winter Protection Program covers gas and electric customers with a hardship or medical designation from November 1 to May 1. You have to ask for the designation.',
      'You may also qualify for energy assistance through your local Community Action Agency.',
    ],
    sources: [SOURCES.winter, SOURCES.pura, SOURCES.ceap],
  },
  {
    id: 'repair-request', topic: 'housing', kind: 'Letter', title: 'Ask your landlord for repairs',
    summary: 'A dated, written repair request that lists each problem and when it started.',
    suggest: facts => (facts.unsafeHome ? 'You mentioned a problem in your home' : ''),
    next: () => ({ tool: 'office-letter', label: 'Not fixed? Write to your town' }),
    fields: [
      NAME, ADDRESS, PHONE, DATE, LANDLORD, LANDLORD_ADDRESS,
      { id: 'problems', label: 'What needs to be fixed?', type: 'textarea', rows: 4, wide: true, hint: 'One problem per line. Say which room.', from: facts => (facts.homeProblems ?? []).join('\n') },
      { id: 'since', label: 'When did it start?', optional: true },
      { id: 'told', label: 'When you told them before, and how', optional: true, placeholder: 'For example, by text on December 3' },
      { id: 'access', label: 'Good times for someone to come', optional: true, wide: true },
    ],
    build(v) {
      const problems = lines(v.problems);
      return letter(v, {
        to: [blank(v.landlord, 'Landlord or property manager'), ...lines(v.landlordAddress)],
        subject: 'Request for repairs',
        body: [
          p(`Dear ${blank(v.landlord, 'Landlord or property manager')}:`),
          p('I rent the home at the address above. These things need to be repaired:'),
          list(problems.length ? problems : ['[Describe each problem and which room it is in]']),
          (v.since || v.told) && p([v.since && `The problem started ${v.since}.`, v.told && `I told you about it before: ${sentence(v.told)}`].filter(Boolean).join(' ')),
          p(`Please tell me in writing when the repairs will be done.${v.access ? ` Good times for someone to come are: ${sentence(v.access)}` : ' Please contact me to set up a time.'}`),
          p('I am keeping a copy of this letter.'),
        ],
      });
    },
    tips: [
      'For an urgent problem such as flooding, call right away as well.',
      'CTLawHelp says to keep paying rent, even if repairs are slow, unless a judge says you can stop.',
      'If repairs don\u2019t happen, 2-1-1 can tell you which office inspects housing in your town.',
      'Take photos and keep a copy of this letter.',
    ],
    sources: [SOURCES.repairs],
  },
  {
    id: 'rent-plan', topic: 'housing', kind: 'Letter', title: 'Ask for a rent payment plan',
    summary: 'Offer your landlord a plan to catch up on rent, and ask for the agreement in writing.',
    suggest: facts => (facts.behindRent && !facts.evictionPapers ? 'You\u2019re behind on rent' : ''),
    warning: 'This letter says in writing that you owe rent. If you have a notice to quit or court papers, talk to a lawyer before you send it. Statewide Legal Services gives free advice to people with low incomes at 1-800-453-3320.',
    fields: [
      NAME, ADDRESS, PHONE, DATE, LANDLORD, LANDLORD_ADDRESS,
      { id: 'owed', fact: 'rentOwed', label: 'Rent you owe', type: 'money' },
      { id: 'extra', label: 'Extra you can pay each month', type: 'money', hint: 'On top of your regular rent.' },
      { id: 'start', label: 'First payment date', optional: true },
      { id: 'reason', label: 'What happened?', type: 'textarea', rows: 3, optional: true, wide: true },
      { id: 'help', label: 'Help you have applied for', optional: true, wide: true },
    ],
    build(v) {
      const owed = toAmount(v.owed);
      const extra = toAmount(v.extra);
      const months = owed && extra ? Math.ceil(owed / extra) : null;
      return letter(v, {
        to: [blank(v.landlord, 'Landlord or property manager'), ...lines(v.landlordAddress)],
        subject: 'Request for a rent payment plan',
        body: [
          p(`Dear ${blank(v.landlord, 'Landlord or property manager')}:`),
          p(`I am behind on rent by about ${blank(money(v.owed), 'amount')}. I want to stay in my home and catch up.`),
          v.reason && p(sentence(v.reason)),
          p(`I can pay my regular rent plus ${blank(money(v.extra), 'amount')} each month${v.start ? `, starting ${v.start}` : ''}.${months ? ` That would cover the amount above in about ${months} ${months === 1 ? 'month' : 'months'}.` : ''}`),
          v.help && p(`I have also applied for help: ${sentence(v.help)}`),
          p('If you agree, please confirm the plan in writing, including that you will not start an eviction for this balance while I keep to it. Please also send me a record of what you show as owed.'),
        ],
      });
    },
    tips: ['Offer only what you\u2019re sure you can pay.', 'Get a receipt for every payment, and keep a copy of this letter.'],
    sources: [SOURCES.eviction, SOURCES.legal],
  },
  {
    id: 'deposit-return', topic: 'housing', kind: 'Letter', title: 'Ask for your security deposit back',
    summary: 'Give your old landlord your new address in writing and ask for your deposit with interest.',
    suggest: () => '',
    fields: [
      NAME, PHONE, EMAIL, DATE,
      { id: 'forwarding', label: 'Your new mailing address', type: 'textarea', rows: 2, wide: true, autocomplete: 'off', hint: 'The deposit will be sent here.' },
      { ...ADDRESS, label: 'Address of the home you left' },
      LANDLORD, LANDLORD_ADDRESS,
      { id: 'moved', label: 'Date you moved out' },
      { id: 'deposit', label: 'Deposit you paid', type: 'money' },
      { id: 'condition', label: 'Condition you left it in', type: 'textarea', rows: 3, optional: true, wide: true, placeholder: 'For example, I cleaned the apartment, took photos, and returned both keys' },
    ],
    build(v) {
      const place = lines(v.address).join(', ');
      const forwarding = lines(v.forwarding);
      return letter({ ...v, address: v.forwarding }, {
        to: [blank(v.landlord, 'Landlord or property manager'), ...lines(v.landlordAddress)],
        subject: `Security deposit for ${blank(place, 'address of the home you left')}`,
        body: [
          p(`Dear ${blank(v.landlord, 'Landlord or property manager')}:`),
          p(`I moved out of ${blank(place, 'address of the home you left')} on ${blank(v.moved, 'date you moved out')}. I paid a security deposit of ${blank(money(v.deposit), 'amount')}.`),
          v.condition && p(sentence(v.condition)),
          p('This is my written notice of my forwarding address:'),
          { type: 'lines', lines: forwarding.length ? forwarding : ['[Your new mailing address]'] },
          p('Please send my full deposit and the interest it earned to that address. If you plan to keep any of it, please send me a written list of each charge and its amount, along with the rest of the deposit.'),
          p('I am keeping a copy of this letter.'),
        ],
      });
    },
    tips: [
      'The Department of Banking says a landlord has 21 days after the tenancy ends to return the deposit or send a written list of damages. If you hadn\u2019t given your new address in writing, it\u2019s 15 days after they get it.',
      'The department strongly recommends certified mail with a return receipt.',
      'A landlord who misses those deadlines may have to pay twice the deposit. The department\u2019s page explains your options.',
      'Keep photos, your lease, and proof that you paid the deposit.',
    ],
    sources: [SOURCES.deposit, SOURCES.legal],
  },
  {
    id: 'accommodation-request', topic: 'housing', kind: 'Letter', title: 'Ask for a disability accommodation at home',
    summary: 'Ask your landlord for a change to a rule or to the home because of a disability.',
    suggest: facts => (facts.needsAccommodation ? 'You mentioned needing a change or accommodation' : ''),
    fields: [
      NAME, ADDRESS, PHONE, DATE, LANDLORD, LANDLORD_ADDRESS,
      { id: 'who', label: 'Who is it for?', type: 'select', options: { me: 'Me', household: 'Someone in my household' }, from: () => 'me' },
      { id: 'change', label: 'What change do you need?', type: 'textarea', rows: 3, wide: true, placeholder: 'For example, an assigned parking space near the entrance, or permission to put in grab bars' },
      { id: 'why', label: 'How will it help?', type: 'textarea', rows: 3, wide: true, hint: 'Describe what the change makes possible. You don\u2019t need to name a diagnosis here.' },
      { id: 'by', label: 'When you\u2019d like an answer', optional: true },
    ],
    build(v) {
      return letter(v, {
        to: [blank(v.landlord, 'Landlord or property manager'), ...lines(v.landlordAddress)],
        subject: 'Request for a reasonable accommodation or modification',
        body: [
          p(`Dear ${blank(v.landlord, 'Landlord or property manager')}:`),
          p(`I live at the address above. ${v.who === 'household' ? 'Someone in my household has' : 'I have'} a disability, and I am asking for this change:`),
          p(sentence(blank(v.change, 'Describe the change'))),
          p(`This change is needed because: ${sentence(blank(v.why, 'Describe how the change will help'))}`),
          p(`Please answer in writing${v.by ? ` by ${v.by}` : ''}. If you can\u2019t agree to this exact change, please contact me so we can talk about another one that would work.`),
        ],
      });
    },
    tips: [
      'CHRO says landlords must make reasonable exceptions to rules, and must allow physical changes you need. The landlord may not have to pay for physical changes.',
      'Keep a copy. If you\u2019re refused, CHRO takes fair housing complaints.',
    ],
    sources: [SOURCES.chro],
  },
  {
    id: 'bill-check', topic: 'health', kind: 'Checker', title: 'Medical bill checker',
    summary: 'Compare a bill with your insurer\u2019s paperwork and find repeats, math that\u2019s off, and charges to question.',
    suggest: facts => (facts.hospitalBill ? 'You mentioned an unpaid hospital bill' : ''),
    next: facts => ({ tool: 'bill-dispute', label: checkBill(facts).findings.length ? 'Dispute this bill' : 'Dispute a bill' }),
    fields: [
      HOSPITAL, BILL_PROVIDER, BILL_ACCOUNT,
      { id: 'billCoverage', fact: 'billCoverage', label: 'How were you covered?', type: 'select', options: COVERAGE, wide: true },
      { id: 'billTotal', fact: 'billTotal', label: 'Total charges on the bill', type: 'money', hint: 'Before insurance and discounts.' },
      { id: 'billCredits', fact: 'billCredits', label: 'Insurance payments and discounts', type: 'money', hint: 'Add up the ones shown on the bill. Enter 0 if there are none.' },
      { id: 'billPaid', fact: 'billPaid', label: 'What you\u2019ve already paid', type: 'money', optional: true, hint: 'Include copays. Check your receipts.' },
      BILL_OWED,
      {
        id: 'billShare', fact: 'billShare', label: 'Your share, from your insurer', type: 'money', wide: true, when: v => hasInsurerShare(v.billCoverage),
        hint: 'Find it on the explanation of benefits for the same provider and dates. It may say \u201cyou may owe\u201d or \u201cpatient responsibility.\u201d',
      },
      {
        id: 'billEstimate', fact: 'billEstimate', label: 'Good faith estimate', type: 'money', wide: true, when: v => v.billCoverage === 'none',
        hint: 'The written estimate this provider gave you before your care.',
      },
      {
        id: 'billLines', fact: 'billLines', label: 'Charges on the bill', type: 'rows', wide: true, add: 'Add a charge',
        hint: 'Copy these from an itemized bill. If yours only shows a total, ask the billing office for one.',
        columns: [
          { id: 'service', label: 'Service' }, { id: 'date', label: 'Date of care', type: 'date' },
          { id: 'code', label: 'Billing code, if shown' }, { id: 'charge', label: 'Charge', type: 'money' },
          { id: 'received', label: 'Did you get this?', type: 'select', options: RECEIVED },
        ],
      },
    ],
    build(v) {
      const { lines: charges, sum, findings, passed, todo } = checkBill(v);
      const started = charges.length > 0 || [v.billTotal, v.billOwed].some(value => toAmount(value) != null);
      const amounts = [
        ['Total charges', v.billTotal], ['Insurance payments and discounts', v.billCredits], ['Already paid', v.billPaid], ['Amount due', v.billOwed],
        ...(hasInsurerShare(v.billCoverage) ? [['Your share, from your insurer', v.billShare]] : []),
        ...(v.billCoverage === 'none' ? [['Good faith estimate', v.billEstimate]] : []),
      ].map(([label, value]) => [label, money(value)]).filter(([, value]) => value);
      return {
        kind: 'worksheet',
        blocks: [
          ...(started ? [
            h(findings.length ? `${findings.length} ${findings.length === 1 ? 'thing' : 'things'} to ask about` : passed.length ? 'Nothing stood out so far' : 'Keep going'),
            findings.length
              ? list(findings.map(({ text }) => text))
              : p(passed.length ? 'The checks we could run matched.' : 'Add a little more from your bill to see results.'),
          ] : [p('Enter the amounts from your bill to start. Results show here as you type.')]),
          passed.length > 0 && h('What matched'), passed.length > 0 && list(passed),
          started && todo.length > 0 && h('Still to check'), started && todo.length > 0 && checks(todo),
          started && h('Your bill'),
          started && (v.billProvider || v.billAccount) && { type: 'lines', lines: [v.billProvider, v.billAccount && `Account ${v.billAccount}`].filter(Boolean) },
          amounts.length > 0 && table(['Detail', 'Amount'], amounts),
          charges.length > 0 && table(['Service', 'Date', 'Code', 'Charge', 'Note'],
            charges.map(line => [line.service || '', showDate(line.date), line.code || '', money(line.charge), line.notes.join('. ')]),
            ['Total', '', '', money(sum / 100), '']),
          h('When you call the billing office'),
          checks([
            'Ask for an itemized bill if you don\u2019t have one.',
            ...(hasInsurerShare(v.billCoverage) ? ['Ask whether they billed your insurer, and check your name, birth date, and member ID.'] : []),
            ...(v.billCoverage === 'husky' ? ['Tell them you have HUSKY and give them your member ID.'] : []),
            'Ask them to hold the bill while they look into your questions.',
            'Ask about financial assistance if you can\u2019t afford it.',
          ]),
          { type: 'lines', lines: ['Date and who I spoke with: ______________________________', 'What they said: ______________________________', 'Reference number: ______________________________'] },
        ].filter(Boolean),
      };
    },
    tips: [
      'A result here is a question to ask. It doesn\u2019t mean the bill is wrong, and a bill can have errors this can\u2019t see.',
      'An explanation of benefits isn\u2019t a bill. It shows what your insurer paid and what it says you owe.',
      'If you have HUSKY, call Member Engagement Services at 1-800-859-9889 before you pay.',
      'The Office of the Healthcare Advocate helps with medical bills and insurance problems for free: 1-866-466-4446.',
      'For plans it regulates, the Insurance Department says out-of-network emergency providers can\u2019t bill you beyond your in-network share. Call 1-800-203-3447 with questions.',
      'If you didn\u2019t use insurance and one provider charged at least $400 over its good faith estimate, CMS has a dispute process. It costs $25, and the first bill must be dated within the last 120 days.',
    ],
    sources: [SOURCES.billErrors, SOURCES.billDispute, SOURCES.ohaBills, SOURCES.surpriseBills, SOURCES.huskyContact],
  },
  {
    id: 'bill-dispute', topic: 'health', kind: 'Letter', title: 'Dispute a medical bill',
    summary: 'Pick what happened. Get the right letter, who it goes to, and how to send it.',
    suggest: facts => (checkBill(facts).findings.length ? 'Your bill check found something to ask about' : facts.hospitalBill ? 'You mentioned an unpaid hospital bill' : ''),
    next: () => ({ tool: 'hospital-aid', label: 'Can\u2019t afford it? Ask for help paying' }),
    fields: [
      { id: 'problem', label: 'What happened?', type: 'select', options: PROBLEMS, initial: 'error', wide: true, from: startingProblem },
      { id: 'billCoverage', fact: 'billCoverage', label: 'Who turned it down?', type: 'select', options: INSURERS, wide: true, when: v => v.problem === 'denied' },
      NAME, ADDRESS, PHONE, DATE,
      { id: 'recipient', label: 'Name of the insurer or collector', when: v => disputeRoute(v).uses.includes('recipient') },
      HOSPITAL, { ...BILL_PROVIDER, label: 'Hospital or provider' },
      { ...BILL_ADDRESS, when: v => disputeRoute(v).billing },
      { id: 'recipientAddress', label: 'Where the letter goes', type: 'textarea', rows: 2, optional: true, wide: true, hint: 'Copy the mailing address from the bill or notice.', when: v => disputeRoute(v).uses.includes('recipient') && !disputeRoute(v).address },
      { id: 'recipientEmail', label: 'Their email, if they gave you one', type: 'email', optional: true, wide: true, when: v => !disputeRoute(v).address },
      { ...BILL_ACCOUNT, when: v => disputeRoute(v).uses.includes('account') },
      { ...BILL_OWED, label: 'Amount they\u2019re asking for', when: v => disputeRoute(v).uses.includes('amount') },
      { id: 'billEstimate', fact: 'billEstimate', label: 'Good faith estimate', type: 'money', when: v => disputeRoute(v).uses.includes('estimate') },
      { id: 'memberId', label: 'Member ID on your card', when: v => disputeRoute(v).uses.includes('member') },
      { id: 'claim', label: 'Claim or reference number', optional: true, when: v => disputeRoute(v).uses.includes('claim') },
      { id: 'billed', label: 'Date on the bill or notice', optional: true },
      { id: 'service', label: 'Care you got', optional: true, placeholder: 'For example, emergency visit on November 3', when: v => disputeRoute(v).uses.includes('service') },
      {
        id: 'issues', label: 'What looks wrong?', type: 'textarea', rows: 7, wide: true, hint: 'One question per line.', when: v => disputeRoute(v).uses.includes('issues'),
        from: facts => checkBill(facts).findings.map(({ ask }) => ask).join('\n'),
      },
      { id: 'why', label: 'Why do you disagree?', type: 'textarea', rows: 4, optional: true, wide: true, hint: 'Share only what you want them to read.', when: v => disputeRoute(v).uses.includes('why') },
      { id: 'proof', label: 'Copies you are enclosing', optional: true, wide: true, placeholder: 'For example, the bill and my explanation of benefits' },
    ],
    build: v => letter(v, { ...disputeRoute(v).letter(v), enclosures: v.proof }),
    send: v => disputeRoute(v).send,
    tips: [
      'Send copies and keep the originals.',
      'Don\u2019t ignore the bill while you wait. Call if you haven\u2019t heard back.',
      'If you get court papers about a bill, contact Statewide Legal Services right away: 1-800-453-3320.',
      'Stuck? The Office of the Healthcare Advocate helps for free, including with appeals: 1-866-466-4446.',
    ],
    sources: v => [...disputeRoute(v).sources, SOURCES.ohaBills],
  },
  {
    id: 'hospital-aid', topic: 'health', kind: 'Letter', title: 'Ask a hospital for financial assistance',
    summary: 'Ask for the hospital\u2019s assistance application and for time while they review it.',
    suggest: facts => (facts.hospitalBill ? 'You mentioned an unpaid hospital bill' : ''),
    fields: [
      HOSPITAL, { ...BILL_PROVIDER, label: 'Hospital name' }, BILL_ACCOUNT, BILL_ADDRESS,
      NAME, ADDRESS, PHONE, DATE,
      { id: 'service', label: 'Date of care', optional: true },
      { ...BILL_OWED, optional: true },
      {
        id: 'share', label: 'Include my household size and income', type: 'check', wide: true,
        hint: 'Hospitals use these to decide. You can leave them out now and give them on the application.',
      },
      { id: 'householdSize', fact: 'householdSize', label: 'People in your home, including you', inputmode: 'numeric', when: v => v.share },
      { ...INCOMES, when: v => v.share },
    ],
    build(v) {
      const income = incomeSummary(v.incomes);
      return letter(v, {
        to: [blank(v.billProvider, 'Hospital'), 'Financial Assistance Office', ...lines(v.billAddress)],
        subject: `Request for financial assistance, account ${blank(v.billAccount, 'account number')}`,
        body: [
          p('To the Financial Assistance Office:'),
          p(`I received a bill${money(v.billOwed) ? ` for ${money(v.billOwed)}` : ''}${v.service ? ` for care on ${v.service}` : ''} that I can\u2019t afford to pay. I would like to apply for financial assistance, including free or discounted care.`),
          v.share && (v.householdSize || income.total > 0) && p([
            v.householdSize && `There ${v.householdSize === '1' ? 'is 1 person' : `are ${v.householdSize} people`} in my household.`,
            income.total > 0 && `Our income before taxes is about ${dollars.format(income.total)} per month.`,
          ].filter(Boolean).join(' ')),
          p('Please:'),
          list([
            'Send me your financial assistance application and a list of the papers you need.',
            'Pause billing and collection on this account while you review my request.',
            'Send me an itemized bill.',
            'Send me your decision in writing.',
          ]),
        ],
      });
    },
    send(v) {
      const hospital = findHospital(v.billProvider);
      return {
        steps: [
          hospital
            ? `Call the hospital\u2019s financial help line at ${hospital.phone}. Ask where to send this letter, because it may not be the street address.`
            : 'Call the number on your bill and ask where to send this letter.',
          'Fill out the hospital\u2019s own application too. This letter asks for one if you don\u2019t have it.',
          'Write down the day you sent it. Mail with a tracking number gives you proof.',
        ],
        links: [
          hospital?.apply && ['Open the hospital\u2019s application', hospital.apply],
          hospital?.info && ['See the hospital\u2019s financial help page', hospital.info],
          !hospital && ['Find your hospital\u2019s application', SOURCES.hospital[1]],
        ].filter(Boolean),
      };
    },
    tips: [
      'Each hospital has its own application. The Office of the Healthcare Advocate page links to every one of them.',
      'Don\u2019t ignore the bill while you wait. Call the hospital if you haven\u2019t heard back.',
    ],
    sources: [SOURCES.hospital, ['Hospital assistance screener', 'https://hfa-screener.ct.gov/']],
  },
  {
    id: 'office-letter', topic: 'offices', kind: 'Letter', title: 'Write to a town or state office',
    summary: 'Pick your town and the department. We fill in who it goes to, the address and the phone number.',
    suggest: () => '',
    emailSubject: 'Letter from a resident',
    fields: [
      { ...OFFICE_TOWN, wide: true, resets: ['recipient', 'recipientAddress'] },
      {
        id: 'office', label: 'Which office?', type: 'select', wide: true, options: v => officeGroups(v.officeTown), resets: ['recipient', 'recipientAddress'],
        hint: 'Your town\u2019s departments come first, then state offices.',
      },
      {
        id: 'recipient', label: 'Who the letter goes to', wide: true, filled: 'From an official list',
        from: (facts, saved) => findOffice(officeTown(facts, saved), saved.office)?.to.join('\n') ?? '',
      },
      {
        id: 'recipientAddress', label: 'Their mailing address', type: 'textarea', rows: 3, wide: true,
        filled: v => (findOffice(v.officeTown, v.office)?.hall ? 'The town hall\u2019s address. Call to check it.' : 'From an official list'),
        from: (facts, saved) => findOffice(officeTown(facts, saved), saved.office)?.address ?? '',
      },
      { id: 'recipientEmail', label: 'Their email, if they gave you one', type: 'email', optional: true, wide: true },
      NAME, ADDRESS, PHONE, DATE,
      { id: 'about', label: 'What is this about?', wide: true, placeholder: 'For example, no heat in my apartment, or my car tax bill' },
      { id: 'details', label: 'What happened?', type: 'textarea', rows: 4, wide: true, hint: 'Include dates and the address of the problem, if there is one.' },
      { id: 'ask', label: 'What do you want them to do?', type: 'textarea', rows: 3, wide: true, hint: 'One request per line.' },
      { id: 'reference', label: 'Case, account or bill number', optional: true },
      { id: 'proof', label: 'Copies you are enclosing', optional: true },
    ],
    build(v) {
      const asks = lines(v.ask);
      return letter(v, {
        to: [blank(v.recipient, 'Name of the office'), ...lines(v.recipientAddress)],
        subject: `${blank(v.about, 'What this is about')}${v.reference ? `, number ${v.reference}` : ''}`,
        body: [
          p(`To the ${blank(v.recipient, 'office')}:`),
          p(sentence(blank(v.details, 'Describe what happened, with dates'))),
          p('Please:'),
          list([...(asks.length ? asks : ['[What you want them to do]']), 'Tell me in writing what you decide or what happens next.']),
          p('If this isn\u2019t the right office, please tell me which one is. I am keeping a copy of this letter.'),
        ],
        enclosures: v.proof,
      });
    },
    send(v) {
      const office = findOffice(v.officeTown, v.office);
      return {
        steps: [
          office?.phone ? `Call ${office.phone} first. Ask if this is the right office and the best address for letters.` : 'Call the office first. Ask if it\u2019s the right one and the best address for letters.',
          office?.hall && 'The state\u2019s list gives only a phone number for this office, so we filled in the town hall\u2019s address.',
          office && !office.address && 'We couldn\u2019t confirm a mailing address for this office, so we left it blank. Ask when you call.',
          office?.dropOff && 'DSS Resource Centers take papers in person. To mail a letter, pick Department of Social Services under State offices.',
          'Write down the day you sent it or dropped it off, and keep a copy.',
        ].filter(Boolean),
        links: [],
      };
    },
    tips: [
      'If someone is in danger right now, call 9-1-1. Don\u2019t wait for a letter.',
      'Sending papers to DSS for a case you already have? The DSS cover sheet is made for that.',
      'Not sure which office handles your problem? Call 2-1-1.',
    ],
    sources: v => [findOffice(v.officeTown, v.office)?.source ?? ['211 Connecticut', 'https://www.211ct.org/']],
  },
];

/** Older forms on index.html that prefill-forms.mjs also fills in. */
export const EXISTING_FORMS = [
  { id: 'dss-hearing', topic: 'benefits', kind: 'Letter', title: 'Ask DSS for a fair hearing', summary: 'A hearing request letter for a DSS decision you disagree with.', href: 'index.html?form=dss-hearing#prepare-response' },
  { id: 'housing-prep', topic: 'housing', kind: 'Packet', title: 'Housing preparation packet', summary: 'Organize papers, dates, and questions before you meet a lawyer or advocate.', href: 'index.html?form=housing-prep#prepare-response' },
  { id: 'eviction-answer', topic: 'housing', kind: 'Court form', title: 'Eviction answer (JD-HM-5)', summary: 'Fill in a copy of the court form. You choose every answer.', href: 'index.html?form=eviction-answer#prepare-response', urgent: facts => facts.evictionPapers, suggest: facts => (facts.evictionPapers ? 'You mentioned eviction papers' : '') },
];

export const findTool = id => TOOLS.find(tool => tool.id === id);

/** The value a field shows now: what the person typed, or else a starting value from the shared details. */
export function fieldValue(tool, field, toolkit) {
  if (field.fact) return toolkit.facts[field.fact];
  const saved = toolkit.tools[tool.id] ?? {};
  if (Object.hasOwn(saved, field.id)) return saved[field.id];
  return field.from?.(toolkit.facts, saved);
}

/** Records what the person entered, and lets the fields that follow it start over. */
export function enterValue(toolkit, tool, field, value) {
  if (field.fact) {
    toolkit.facts[field.fact] = value;
    delete toolkit.origins[field.fact];
  } else {
    (toolkit.tools[tool.id] ??= {})[field.id] = value;
  }
  // A shared detail can feed the same field in several tools, so an old address can't linger in one.
  for (const saved of field.fact ? Object.values(toolkit.tools) : [toolkit.tools[tool.id]]) {
    for (const id of field.resets ?? []) delete saved?.[id];
  }
}

export function toolValues(tool, toolkit) {
  return Object.fromEntries(tool.fields.map(field => [field.id, fieldValue(tool, field, toolkit)]));
}

export function buildDocument(tool, toolkit) {
  return { title: tool.title, id: tool.id, ...tool.build(toolValues(tool, toolkit), toolkit.facts) };
}
