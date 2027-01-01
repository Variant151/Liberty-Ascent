/**
 * The fixed codes the site counts. The pages send them, functions/api checks them and
 * /admin reports on them, so all three read this list. Add a code here first.
 * Nothing outside these lists is ever stored.
 */

/** Care 4 Kids regions, used wherever a town would be too specific. */
export const REGIONS = ['eastern', 'north_central', 'northwest', 'south_central', 'southwest'];

/** The programs the rules engine estimates, by its keys. */
export const PROGRAM_KEYS = ['husky_health', 'snap', 'care4kids', 'ceap', 'wic', 'eitc'];
/** The statuses that mean someone may get something from a program. */
export const LIKELY_STATUSES = ['eligible', 'near_cliff', 'phase_out'];
export const PROGRAM_STATUSES = [...LIKELY_STATUSES, 'ineligible', 'not_applicable'];

/** The screener and calculator: /api/calculator/events and /api/calculator/submissions. */
export const RESULT_SOURCES = ['calculator', 'questionnaire'];
export const EVENT_SOURCES = [...RESULT_SOURCES, 'site'];
/** `detailed` is an older name for a screener length. Past rows still use it. */
export const SCREENER_MODES = ['quick', 'full', 'detailed', 'deep'];
export const MODES = ['calculator', ...SCREENER_MODES];
export const EVENTS = [
  'assessment_started',
  'assessment_completed',
  'questionnaire_to_calculator_handoff',
  'calculator_evaluated',
  'calculator_preset_used',
  'pdf_exported',
  'talking_points_viewed',
  'report_downloaded',
  'report_printed',
  'resource_clicked',
];
/** The events that mean someone kept a copy of their results. */
export const REPORT_EVENTS = ['report_downloaded', 'report_printed', 'pdf_exported'];

/** The tools that come after the screener: /api/tool-opens. Each is an id in toolkit/tools.mjs. */
export const TOOL_OPENS = ['hours-log', 'dss-cover-sheet', 'change-report', 'bill-check', 'bill-dispute'];
/** How those daily totals are labeled in shared_daily_counts. */
export const TOOL_OPENED = 'tool_opened';

/** The home page poll: /api/interest. */
export const INTERESTS = ['understand_notice', 'find_benefits', 'prepare_response', 'find_help', 'explore'];

/** The home page and library: /api/use-cases. */
export const USE_CASES = {
  event: [
    'path_selected', 'benefit_match', 'resource_opened', 'notice_helper_opened',
    'housing_packet_downloaded', 'housing_packet_printed',
  ],
  path: ['benefits', 'housing', 'unsure', 'resources'],
  topic: [
    'none', 'snap', 'husky', 'energy', 'cash', 'unemployment', 'other',
    'basic_needs', 'health', 'housing_utilities', 'income_work', 'family_safety', 'specialized', 'legal_help',
  ],
  issue: [
    'none', 'apply', 'renewal', 'documents', 'change', 'denial_overpayment', 'unsure',
    'eviction_notice', 'court_papers', 'lockout', 'repairs', 'rent_dispute', 'subsidy', 'shelter', 'other',
  ],
};

/** Choosing a notice file, never the file itself: /api/document-uploads. */
export const DOCUMENT_CHOICES = {
  method: ['upload', 'camera'],
  file_type: ['pdf', 'image', 'unsupported'],
  outcome: ['accepted', 'rejected'],
};
