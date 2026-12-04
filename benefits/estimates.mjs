/**
 * Quantitative 2026-2027 CT Benefit Estimator for the Liberty Ascent Questionnaire.
 * Delegates to the shared ct-rules-engine.mjs model so questionnaire estimates
 * match the Benefits Cliff Calculator identically.
 */

const PROGRAM_KEY_MAP = {
  husky: 'husky_health',
  snap: 'snap',
  care4kids: 'care4kids',
  ceap: 'ceap',
  wic: 'wic',
  eitc: 'eitc',
};

const fmtUsd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

export function estimate(result) {
  const calc = result?.calcResult;
  if (!calc) return null;
  if (calc.status === 'not_applicable') return `Calculator model: ${calc.tier_label}.`;
  if (calc.annual_value <= 0) {
    return `Estimated 2026–2027 value: $0/yr (${calc.tier_label}; ${calc.percent_of_metric}% ${calc.metric_name}).`;
  }
  return `Estimated 2026–2027 value: ${fmtUsd(calc.monthly_value)}/mo (${fmtUsd(calc.annual_value)}/yr): ${calc.tier_label} (${calc.percent_of_metric}% ${calc.metric_name}).`;
}

export function mapProgramIdToCalcKey(programId) {
  return PROGRAM_KEY_MAP[programId] ?? null;
}
