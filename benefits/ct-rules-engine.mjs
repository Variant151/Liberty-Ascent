/**
 * Unified Connecticut (CT) 2026–2027 Public Benefits Eligibility & Cliff Engine.
 *
 * Shared by BOTH the Benefits Discovery Questionnaire (benefits.html) and the
 * Income & Benefits Cliff Calculator (calculator.html), and parity-locked with
 * backend/ct_rules.py using the single-source CT_POLICY_2026 tables.
 */

import { CT_POLICY_2026 } from './ct-policy-2026.mjs';
import { CT_TOWNS } from './ct-towns.mjs';

const P = CT_POLICY_2026;
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const round1 = (n) => Math.round((Number(n) + Number.EPSILON) * 10) / 10;
const fmtInt = (n) => Math.round(Number(n)).toLocaleString('en-US');

export const DEFAULT_PROFILE = Object.freeze({
  annual_gross_income: 38000,
  adults: 1,
  married_filing_jointly: false,
  children_infant_toddler: 1,
  children_preschool: 0,
  children_school_age: 1,
  children_teen: 0,
  pregnant: false,
  elderly_or_disabled: false,
  region: 'north_central',
  monthly_rent_mortgage: 1550,
  utility_type: 'heat_cool',
  care4kids_enrolled: false,
  uses_childcare: true,
  include_health_value_in_net: true,
  applicant_name: '',
  town: '',
  target_agency: 'all',
  include_talking_points_page: true,
  // Adults at home whom SNAP (food_) or health coverage and tax credits (tax_) count separately.
  // Null means the household-wide answer applies.
  food_apart_adults: 0,
  food_apart_income: 0,
  food_elderly_or_disabled: null,
  tax_apart_adults: 0,
  tax_apart_income: 0,
  tax_pregnant: null,
});

/** Matches the calculator's Adults list, backend/api.py and the analytics size limit. */
export const maxAdults = 8;

export function normalizeProfile(raw = {}) {
  const p = { ...DEFAULT_PROFILE, ...raw };
  p.annual_gross_income = Math.max(0, Number(p.annual_gross_income) || 0);
  p.adults = Math.max(1, Math.min(maxAdults, Math.round(Number(p.adults) || 1)));
  p.married_filing_jointly = Boolean(p.married_filing_jointly) && p.adults >= 2;
  p.children_infant_toddler = Math.max(0, Math.round(Number(p.children_infant_toddler) || 0));
  p.children_preschool = Math.max(0, Math.round(Number(p.children_preschool) || 0));
  p.children_school_age = Math.max(0, Math.round(Number(p.children_school_age) || 0));
  p.children_teen = Math.max(0, Math.round(Number(p.children_teen) || 0));
  p.pregnant = Boolean(p.pregnant);
  p.elderly_or_disabled = Boolean(p.elderly_or_disabled);
  if (!Object.hasOwn(P.care4kids_weekly_rates, p.region)) p.region = 'north_central';
  p.monthly_rent_mortgage = Math.max(0, Number(p.monthly_rent_mortgage) || 0);
  if (!Object.hasOwn(P.ct_utility_allowance, p.utility_type)) p.utility_type = 'heat_cool';
  p.care4kids_enrolled = Boolean(p.care4kids_enrolled);
  p.uses_childcare = Boolean(p.uses_childcare);
  p.include_health_value_in_net = p.include_health_value_in_net !== false;
  p.applicant_name = String(p.applicant_name || '');
  p.town = String(p.town || '');
  p.target_agency = String(p.target_agency || 'all');
  for (const unit of ['food', 'tax']) {
    p[`${unit}_apart_adults`] = Math.max(0, Math.min(p.adults - 1, Math.round(Number(p[`${unit}_apart_adults`]) || 0)));
    p[`${unit}_apart_income`] = p[`${unit}_apart_adults`] ? Math.max(0, Number(p[`${unit}_apart_income`]) || 0) : 0;
  }
  p.food_elderly_or_disabled = p.food_elderly_or_disabled == null ? null : Boolean(p.food_elderly_or_disabled);
  p.tax_pregnant = p.tax_pregnant == null ? null : Boolean(p.tax_pregnant);
  return p;
}

const together = { food_apart_adults: 0, food_apart_income: 0, food_elderly_or_disabled: null, tax_apart_adults: 0, tax_apart_income: 0, tax_pregnant: null };

/** The people SNAP counts with the applicant, as a household of their own. */
export function foodUnit(raw) {
  const p = normalizeProfile(raw);
  return {
    ...p, ...together,
    adults: p.adults - p.food_apart_adults,
    annual_gross_income: Math.max(0, p.annual_gross_income - p.food_apart_income),
    elderly_or_disabled: p.food_elderly_or_disabled ?? p.elderly_or_disabled,
  };
}

/** The people on the applicant's tax return, whom HUSKY, Covered CT and the EITC count. */
export function taxUnit(raw) {
  const p = normalizeProfile(raw);
  return {
    ...p, ...together,
    adults: p.adults - p.tax_apart_adults,
    annual_gross_income: Math.max(0, p.annual_gross_income - p.tax_apart_income),
    pregnant: p.tax_pregnant ?? p.pregnant,
  };
}

export function totalChildren(p) {
  return p.children_infant_toddler + p.children_preschool + p.children_school_age + p.children_teen;
}

export function householdSize(p) {
  return Math.max(1, p.adults + totalChildren(p));
}

export function huskyWicHouseholdSize(p) {
  return householdSize(p) + (p.pregnant ? 1 : 0);
}

export function isCeapVulnerable(p) {
  return Boolean(p.elderly_or_disabled || p.children_infant_toddler > 0 || p.children_preschool > 0);
}

export function getFpl2026(size) {
  const s = Math.max(1, Math.floor(Number(size) || 1));
  if (s <= 8) return Number(P.fpl_2026_base[String(s)]);
  return Number(P.fpl_2026_base['8']) + (s - 8) * Number(P.fpl_2026_increment);
}

export function getCtSmi(size, pct = 100) {
  const s = Math.max(1, Math.floor(Number(size) || 1));
  const capped = String(Math.min(s, 8));
  const extra = Math.max(0, s - 8);
  if (pct === 60) return Number(P.ct_smi_2026_60[capped]) + extra * 2810;
  if (pct === 85) return Number(P.ct_smi_2026_85[capped]) + extra * 3982;
  return Number(P.ct_smi_2026_100[capped]) + extra * 4684;
}

function statusWithNearCliff(eligible, income, limit, pctBand = 0.08) {
  if (!eligible) return 'ineligible';
  if (limit > 0 && (limit - income) / limit <= pctBand) return 'near_cliff';
  return 'eligible';
}

const HUSKY_D_WORK_RULES_NOTE = 'Starting January 1, 2027, many HUSKY D members must show 80 hours a month of work, school, or volunteering, or $580 a month in income, unless exempt, and renew every six months.';

export function calcHuskyAndCoveredCt(raw) {
  const p = taxUnit(raw);
  const size = huskyWicHouseholdSize(p);
  const fpl = getFpl2026(size);
  const pctFpl = fpl > 0 ? (p.annual_gross_income / fpl) * 100 : 999;

  const adultLimitHusky = round2(fpl * 1.38);
  const adultLimitCovered = round2(fpl * 1.75);
  const pregnantLimit = round2(fpl * 2.63);

  const childLimitA = round2(fpl * 2.01);
  const childLimitB1 = round2(fpl * 2.54);
  const childLimitB2 = round2(fpl * 3.23);

  const kids = totalChildren(p);
  const adultTiers = [];
  let annualVal = 0;

  let otherAdults = p.adults;
  if (p.pregnant && p.annual_gross_income <= pregnantLimit) {
    adultTiers.push('HUSKY A Pregnant ($0)');
    annualVal += P.est_adult_health_value_annual;
    otherAdults = Math.max(0, p.adults - 1);
  }

  if (otherAdults > 0) {
    if (p.annual_gross_income <= adultLimitHusky) {
      adultTiers.push(kids > 0 ? 'HUSKY A Parents ($0)' : 'HUSKY D Adults ($0)');
      annualVal += otherAdults * P.est_adult_health_value_annual;
    } else if (p.annual_gross_income <= adultLimitCovered) {
      adultTiers.push('Covered CT ($0 premium + dental/NEMT)');
      annualVal += otherAdults * P.est_adult_health_value_annual;
    } else {
      adultTiers.push('Access Health CT (ACA Marketplace)');
    }
  }

  let childTier = '';
  if (kids > 0) {
    if (p.annual_gross_income <= childLimitA) {
      childTier = 'Kids: HUSKY A ($0)';
      annualVal += kids * P.est_child_health_value_annual;
    } else if (p.annual_gross_income <= childLimitB1) {
      childTier = 'Kids: HUSKY B Band 1 ($0/mo)';
      annualVal += kids * (P.est_child_health_value_annual - 120);
    } else if (p.annual_gross_income <= childLimitB2) {
      const premMo = kids === 1 ? 30 : 50;
      childTier = `Kids: HUSKY B Band 2 ($${premMo}/mo)`;
      annualVal += Math.max(0, kids * P.est_child_health_value_annual - premMo * 12);
    } else {
      childTier = 'Kids: Marketplace / Employer';
    }
  }

  let activeLimit;
  if (p.adults > 0 && p.annual_gross_income <= adultLimitCovered) {
    activeLimit = p.annual_gross_income <= adultLimitHusky ? adultLimitHusky : adultLimitCovered;
  } else if (kids > 0) {
    activeLimit = childLimitB2;
  } else {
    activeLimit = adultLimitCovered;
  }

  const eligibleAny = annualVal > 0;
  let status;
  if (!eligibleAny) status = 'ineligible';
  else if ((activeLimit - p.annual_gross_income) / Math.max(activeLimit, 1) <= 0.08) status = 'near_cliff';
  else if (p.annual_gross_income > adultLimitCovered && kids > 0) status = 'phase_out';
  else status = 'eligible';

  const tierLabel = [...adultTiers, ...(childTier ? [childTier] : [])].filter(Boolean).join(' + ');
  let notes = `Adult HUSKY limit is 138% FPL ($${fmtInt(adultLimitHusky)}/yr); Covered CT bridges 138%–175% FPL ($${fmtInt(adultLimitCovered)}/yr). `;
  if (kids > 0) {
    notes += `Children qualify for HUSKY A up to 201% FPL ($${fmtInt(childLimitA)}) and HUSKY B up to 323% FPL ($${fmtInt(childLimitB2)}).`;
  } else if (otherAdults > 0 && p.annual_gross_income <= adultLimitHusky) {
    notes += HUSKY_D_WORK_RULES_NOTE;
  }

  return {
    key: 'husky_health',
    name: 'HUSKY Health & Covered CT',
    category: 'Healthcare',
    status,
    tier_label: tierLabel,
    monthly_value: round2(annualVal / 12),
    annual_value: round2(annualVal),
    limit_annual: round2(activeLimit),
    percent_of_metric: round1(pctFpl),
    metric_name: 'FPL',
    headroom_annual: round2(activeLimit - p.annual_gross_income),
    notes,
    source_url: P.official_sources.husky,
  };
}

export function calcSnapCt(raw) {
  const p = foodUnit(raw);
  const size = householdSize(p);
  const fpl = getFpl2026(size);
  const grossMonthly = p.annual_gross_income / 12;
  const bbceLimitAnnual = fpl * 2.0;
  const bbceLimitMonthly = bbceLimitAnnual / 12;
  const netLimitMonthly = fpl / 12;
  const pctFpl = fpl > 0 ? (p.annual_gross_income / fpl) * 100 : 999;

  const maxAllotment = size <= 8
    ? Number(P.snap_max_allotment_fy27[String(size)])
    : Number(P.snap_max_allotment_fy27['8']) + (size - 8) * Number(P.snap_max_addl_fy27);

  const stdDeduction = Number(P.snap_std_deduction_fy27[String(Math.min(size, 6))] ?? 308);
  const earnedDeduction = 0.2 * grossMonthly;

  const utilityAllowance = (p.utility_type === 'heat_in_rent' && p.elderly_or_disabled)
    ? Number(P.ct_utility_allowance.heat_cool)
    : Number(P.ct_utility_allowance[p.utility_type] ?? 0);

  const agiMonthly = Math.max(0, grossMonthly - earnedDeduction - stdDeduction);
  const totalShelter = p.monthly_rent_mortgage + utilityAllowance;
  const rawExcessShelter = Math.max(0, totalShelter - 0.5 * agiMonthly);
  const excessShelter = p.elderly_or_disabled
    ? rawExcessShelter
    : Math.min(rawExcessShelter, Number(P.snap_shelter_cap_fy27));
  const netMonthly = Math.max(0, agiMonthly - excessShelter);

  const passesGross = grossMonthly <= bbceLimitMonthly;
  const passesNet = netMonthly <= netLimitMonthly;
  let eligible = passesGross || (p.elderly_or_disabled && passesNet);

  let monthlyBenefit = 0;
  if (eligible) {
    const thirtyPctNet = Math.ceil(0.3 * netMonthly);
    monthlyBenefit = Math.max(0, maxAllotment - thirtyPctNet);
    if (size <= 2 && monthlyBenefit < P.snap_min_benefit_fy27) {
      monthlyBenefit = Number(P.snap_min_benefit_fy27);
    }
    if (monthlyBenefit === 0) eligible = false;
  }

  const annualBenefit = monthlyBenefit * 12;
  let status;
  let tierLabel;
  if (!eligible) {
    status = 'ineligible';
    tierLabel = !passesGross ? 'Over 200% FPL BBCE limit' : 'Net income exceeds benefit formula';
  } else if ((bbceLimitAnnual - p.annual_gross_income) / bbceLimitAnnual <= 0.08) {
    status = 'near_cliff';
    tierLabel = `Eligible ($${fmtInt(monthlyBenefit)}/mo, near 200% FPL cutoff)`;
  } else {
    status = 'eligible';
    tierLabel = `Eligible ($${fmtInt(monthlyBenefit)}/mo, Net: $${fmtInt(netMonthly)}/mo)`;
  }

  const notes = `CT BBCE gross limit is 200% FPL ($${fmtInt(bbceLimitAnnual)}/yr). FY27 max allotment: $${fmtInt(maxAllotment)}/mo; std deduction: $${fmtInt(stdDeduction)}; utility allowance: $${fmtInt(utilityAllowance)}; excess shelter: $${fmtInt(excessShelter)}.`;

  return {
    key: 'snap',
    name: 'CT SNAP (Food Assistance)',
    category: 'Food & Nutrition',
    status,
    tier_label: tierLabel,
    monthly_value: round2(monthlyBenefit),
    annual_value: round2(annualBenefit),
    limit_annual: round2(bbceLimitAnnual),
    percent_of_metric: round1(pctFpl),
    metric_name: 'FPL',
    headroom_annual: round2(bbceLimitAnnual - p.annual_gross_income),
    notes,
    source_url: P.official_sources.snap,
  };
}

export function calcCare4Kids(raw) {
  const p = normalizeProfile(raw);
  const eligibleKidsCount = p.children_infant_toddler + p.children_preschool + p.children_school_age;
  const size = householdSize(p);
  const smi100 = getCtSmi(size, 100);
  const smi60 = getCtSmi(size, 60);
  const smi85 = getCtSmi(size, 85);
  const pctSmi = smi100 > 0 ? (p.annual_gross_income / smi100) * 100 : 999;
  const limitAnnual = p.care4kids_enrolled ? smi85 : smi60;

  if (!p.uses_childcare || eligibleKidsCount === 0 || p.annual_gross_income <= 0) {
    const reason = eligibleKidsCount === 0
      ? 'No children ages 0–12'
      : (!p.uses_childcare ? 'Childcare toggle off' : 'Requires earned income / work activity');
    return {
      key: 'care4kids',
      name: 'CT Care 4 Kids (Child Care)',
      category: 'Childcare',
      status: 'not_applicable',
      tier_label: reason,
      monthly_value: 0,
      annual_value: 0,
      limit_annual: round2(limitAnnual),
      percent_of_metric: round1(pctSmi),
      metric_name: 'SMI',
      headroom_annual: round2(limitAnnual - p.annual_gross_income),
      notes: 'Applies to working CT families with children under age 13 (<60% SMI new applicant; <=85% SMI redetermination eff. Oct 1, 2026).',
      source_url: P.official_sources.care4kids,
    };
  }

  const eligible = p.care4kids_enrolled
    ? p.annual_gross_income <= limitAnnual
    : p.annual_gross_income < limitAnnual;

  let feePct = 0;
  if (pctSmi < 20) feePct = 0;
  else if (pctSmi < 40) feePct = 0.03;
  else if (pctSmi < 60) feePct = 0.05;
  else if (pctSmi <= 85) feePct = 0.07;

  const rates = P.care4kids_weekly_rates[p.region] ?? P.care4kids_weekly_rates.north_central;
  const weeklyMarketMax =
    p.children_infant_toddler * rates.infant_toddler +
    p.children_preschool * rates.preschool +
    p.children_school_age * rates.school_age;
  const annualGrossSubsidyCap = weeklyMarketMax * 52;
  const annualFamilyFee = p.annual_gross_income * feePct;

  let annualNetSubsidy = 0;
  let status;
  let tierLabel;
  if (eligible) {
    annualNetSubsidy = Math.max(0, annualGrossSubsidyCap - annualFamilyFee);
    status = statusWithNearCliff(true, p.annual_gross_income, limitAnnual, 0.08);
    const modeStr = p.care4kids_enrolled ? 'Redetermination (<=85% SMI)' : 'New Applicant (<60% SMI)';
    tierLabel = `${modeStr}: ${Math.round(feePct * 100)}% Family Fee ($${fmtInt(annualFamilyFee / 12)}/mo)`;
  } else {
    status = 'ineligible';
    tierLabel = p.care4kids_enrolled ? 'Over 85% SMI exit limit' : 'Over 60% SMI new-applicant limit';
  }

  const notes = `2026-27 CT SMI for size ${size}: 60% = $${fmtInt(smi60)}/yr, 85% = $${fmtInt(smi85)}/yr. Max regional center reimbursement: $${fmtInt(weeklyMarketMax)}/wk before ${Math.round(feePct * 100)}% family share.`;

  return {
    key: 'care4kids',
    name: 'CT Care 4 Kids (Child Care)',
    category: 'Childcare',
    status,
    tier_label: tierLabel,
    monthly_value: round2(annualNetSubsidy / 12),
    annual_value: round2(annualNetSubsidy),
    limit_annual: round2(limitAnnual),
    percent_of_metric: round1(pctSmi),
    metric_name: 'SMI',
    headroom_annual: round2(limitAnnual - p.annual_gross_income),
    notes,
    source_url: p.care4kids_enrolled ? P.official_sources.care4kids_redeterm : P.official_sources.care4kids,
  };
}

export function calcCeapCt(raw) {
  const p = normalizeProfile(raw);
  const size = householdSize(p);
  const fpl = getFpl2026(size);
  const smi100 = getCtSmi(size, 100);
  const smi60 = getCtSmi(size, 60);
  const pctFpl = fpl > 0 ? (p.annual_gross_income / fpl) * 100 : 999;
  const pctSmi = smi100 > 0 ? (p.annual_gross_income / smi100) * 100 : 999;

  const eligible = p.annual_gross_income <= smi60;
  const vuln = isCeapVulnerable(p);
  const heatInRent = p.utility_type === 'heat_in_rent';

  let annualVal = 0;
  let tierLabel;
  let status;
  if (!eligible) {
    tierLabel = 'Over 60% SMI limit';
    status = 'ineligible';
  } else {
    let lvl;
    if (pctFpl <= 125) {
      lvl = 'Level 1 (<=125% FPL)';
      annualVal = heatInRent ? 140 : (vuln ? 705 : 655);
    } else if (pctFpl <= 200) {
      lvl = 'Level 2 (126%–200% FPL)';
      annualVal = heatInRent ? 115 : (vuln ? 555 : 505);
    } else {
      lvl = 'Level 3 (201% FPL–60% SMI)';
      annualVal = heatInRent ? 90 : (vuln ? 405 : 355);
    }
    const kind = heatInRent ? 'Heat-in-Rent' : (vuln ? 'Vulnerable' : 'Standard');
    tierLabel = `${lvl}, ${kind} ($${fmtInt(annualVal)}/season)`;
    status = statusWithNearCliff(true, p.annual_gross_income, smi60, 0.08);
  }

  const notes = `FFY 2027 CEAP covers households <=60% SMI ($${fmtInt(smi60)}/yr for size ${size}). Vulnerable households (age 60+, disabled, or child <6) receive +$50 basic benefit.`;

  return {
    key: 'ceap',
    name: 'CT CEAP (Energy Assistance)',
    category: 'Utilities & Heating',
    status,
    tier_label: tierLabel,
    monthly_value: round2(annualVal / 12),
    annual_value: round2(annualVal),
    limit_annual: round2(smi60),
    percent_of_metric: round1(pctSmi),
    metric_name: 'SMI',
    headroom_annual: round2(smi60 - p.annual_gross_income),
    notes,
    source_url: P.official_sources.ceap,
  };
}

export function calcWicCt(raw, snapEligible, huskyEligible) {
  const p = normalizeProfile(raw);
  const wicMembers = p.children_infant_toddler + p.children_preschool + (p.pregnant ? 1 : 0);
  const size = huskyWicHouseholdSize(p);
  const fpl = getFpl2026(size);
  const limitAnnual = round2(fpl * 1.85);
  const pctFpl = fpl > 0 ? (p.annual_gross_income / fpl) * 100 : 999;

  if (wicMembers === 0) {
    return {
      key: 'wic',
      name: 'CT WIC (Women, Infants & Children)',
      category: 'Food & Nutrition',
      status: 'not_applicable',
      tier_label: 'No pregnant member or children under age 5',
      monthly_value: 0,
      annual_value: 0,
      limit_annual: limitAnnual,
      percent_of_metric: round1(pctFpl),
      metric_name: 'FPL',
      headroom_annual: round2(limitAnnual - p.annual_gross_income),
      notes: 'CT WIC serves pregnant/postpartum individuals and children under age 5 at <=185% FPL (or adjunctively via SNAP/HUSKY).',
      source_url: P.official_sources.wic,
    };
  }

  const incomeEligible = p.annual_gross_income <= limitAnnual;
  const adjunctive = Boolean(snapEligible || huskyEligible);
  const eligible = incomeEligible || adjunctive;

  let annualVal = 0;
  let status;
  let tierLabel;
  if (eligible) {
    annualVal = wicMembers * (64.71 * 12 + 65);
    status = incomeEligible ? statusWithNearCliff(true, p.annual_gross_income, limitAnnual, 0.08) : 'eligible';
    const basis = incomeEligible ? 'Income-eligible (<=185% FPL)' : 'Adjunctively eligible (via SNAP/HUSKY)';
    tierLabel = `${wicMembers} participant(s), ${basis}`;
  } else {
    status = 'ineligible';
    tierLabel = 'Over 185% FPL limit';
  }

  const notes = `2026-27 WIC limit is 185% FPL ($${fmtInt(limitAnnual)}/yr for size ${size}). Estimated value uses USDA avg food package ($64.71/mo) + CT Farmers' Market Nutrition ($65/yr) per eligible participant.`;

  return {
    key: 'wic',
    name: 'CT WIC (Women, Infants & Children)',
    category: 'Food & Nutrition',
    status,
    tier_label: tierLabel,
    monthly_value: round2(annualVal / 12),
    annual_value: round2(annualVal),
    limit_annual: limitAnnual,
    percent_of_metric: round1(pctFpl),
    metric_name: 'FPL',
    headroom_annual: round2(limitAnnual - p.annual_gross_income),
    notes,
    source_url: P.official_sources.wic,
  };
}

export function calcEitcCombined(raw) {
  const p = taxUnit(raw);
  const kids = totalChildren(p);
  const kidsKey = Math.min(3, kids);
  const params = P.eitc_2026[String(kidsKey)];
  const maxAgi = Number(p.married_filing_jointly ? params.max_agi_mfj : params.max_agi_single);
  const maxFed = Number(params.max_credit);
  const phaseIn = Number(params.phase_in_rate);
  const phaseOut = Number(params.phase_out_rate);

  const phaseInEnd = maxFed / phaseIn;
  const phaseOutStart = maxAgi - (maxFed / phaseOut);
  const inc = Math.max(0, p.annual_gross_income);

  let fedEitc = 0;
  if (inc > 0 && inc < maxAgi) {
    if (inc < phaseInEnd) fedEitc = inc * phaseIn;
    else if (inc <= phaseOutStart) fedEitc = maxFed;
    else fedEitc = Math.max(0, maxFed - (inc - phaseOutStart) * phaseOut);
  }
  fedEitc = round2(fedEitc);
  const ctEitc = fedEitc > 0 ? round2(0.4 * fedEitc + (kids >= 1 ? 250 : 0)) : 0;
  const totalEitc = round2(fedEitc + ctEitc);
  const pctOfLimit = maxAgi > 0 ? (inc / maxAgi) * 100 : 999;

  let status;
  let tierLabel;
  if (totalEitc <= 0) {
    status = 'ineligible';
    tierLabel = inc <= 0 ? 'No earned income' : `Above $${fmtInt(maxAgi)} EITC cutoff`;
  } else if (inc > phaseOutStart) {
    status = 'phase_out';
    tierLabel = `Fed $${fmtInt(fedEitc)} + CT $${fmtInt(ctEitc)} (phasing out)`;
  } else {
    status = 'eligible';
    tierLabel = `Fed $${fmtInt(fedEitc)} + CT $${fmtInt(ctEitc)} (40% + child bonus)`;
  }

  const notes = `Tax Year 2026 Federal EITC max ($${fmtInt(maxFed)} for ${kidsKey}${kidsKey === 3 ? '+' : ''} children) plus CT EITC (40% of federal${kids >= 1 ? ' + $250 child supplement' : ''}). Phase-out ends at $${fmtInt(maxAgi)} AGI.`;

  return {
    key: 'eitc',
    name: 'Federal + CT EITC (Tax Credits)',
    category: 'Tax Credits',
    status,
    tier_label: tierLabel,
    monthly_value: round2(totalEitc / 12),
    annual_value: totalEitc,
    limit_annual: maxAgi,
    percent_of_metric: round1(pctOfLimit),
    metric_name: 'EITC Max',
    headroom_annual: round2(maxAgi - inc),
    notes,
    source_url: P.official_sources.eitc_ct,
  };
}

export function estimatePayrollAndIncomeTaxes(raw) {
  const p = normalizeProfile(raw);
  const inc = Math.max(0, p.annual_gross_income);
  const kids = totalChildren(p);
  const fica = inc * 0.0765;

  const status = p.married_filing_jointly ? 'married_joint' : (kids > 0 ? 'head_of_household' : 'single');
  const fed = P.federal_tax_2026[status];
  const fedTaxable = Math.max(0, inc - fed.standard_deduction);
  const b1 = fed.top_of_10_pct;
  const b2 = fed.top_of_12_pct;
  let fedTax;
  if (fedTaxable <= b1) fedTax = fedTaxable * 0.1;
  else if (fedTaxable <= b2) fedTax = b1 * 0.1 + (fedTaxable - b1) * 0.12;
  else fedTax = b1 * 0.1 + (b2 - b1) * 0.12 + (fedTaxable - b2) * 0.22;
  fedTax = Math.max(0, fedTax - kids * P.federal_tax_2026.child_tax_credit);

  const ctExemption = p.married_filing_jointly ? 24000 : (kids > 0 ? 19000 : 15000);
  const ctTaxable = Math.max(0, inc - ctExemption);
  const ctB1 = p.married_filing_jointly ? 20000 : 10000;
  const ctTax = ctTaxable <= ctB1
    ? ctTaxable * 0.02
    : ctB1 * 0.02 + (ctTaxable - ctB1) * 0.045;

  return round2(fica + fedTax + ctTax);
}

export function evaluateHousehold(raw) {
  const p = normalizeProfile(raw);
  const husky = calcHuskyAndCoveredCt(p);
  const snap = calcSnapCt(p);
  const c4k = calcCare4Kids(p);
  const ceap = calcCeapCt(p);
  const wic = calcWicCt(p, snap.annual_value > 0, husky.annual_value > 0);
  const eitc = calcEitcCombined(p);

  const programs = [husky, snap, c4k, ceap, wic, eitc];
  const benefitsExEitc = [husky, snap, c4k, ceap, wic]
    .filter((pr) => p.include_health_value_in_net || pr.key !== 'husky_health')
    .reduce((sum, pr) => sum + pr.annual_value, 0);

  const apart = { ...p, ...together, adults: 1, annual_gross_income: Math.min(p.annual_gross_income, p.tax_apart_income),
    children_infant_toddler: 0, children_preschool: 0, children_school_age: 0, children_teen: 0 };
  const taxes = round2(estimatePayrollAndIncomeTaxes(taxUnit(p)) + estimatePayrollAndIncomeTaxes(apart));
  const totalBenefits = round2(benefitsExEitc + eitc.annual_value);
  const netResources = round2(p.annual_gross_income - taxes + totalBenefits);

  const size = householdSize(p);
  const hwSize = huskyWicHouseholdSize(p);
  const fpl = getFpl2026(size);
  const fplHw = getFpl2026(hwSize);
  // Thresholds are in whole-home income, so add back what a program leaves out.
  const fplTax = getFpl2026(huskyWicHouseholdSize(taxUnit(p)));
  const taxLine = pct => Math.round(fplTax * pct + p.tax_apart_income);
  const smi100 = getCtSmi(size, 100);
  const smi60 = getCtSmi(size, 60);
  const smi85 = getCtSmi(size, 85);

  const candidateCliffs = [
    { program: 'HUSKY A/D Adults (138% FPL)', threshold: taxLine(1.38), severity: 'moderate', note: 'Transitions to Covered CT (138%–175% FPL) with $0 premium.' },
    { program: 'Covered Connecticut (175% FPL)', threshold: taxLine(1.75), severity: 'high', note: 'Adults lose $0 premium/cost-sharing coverage and shift to ACA Marketplace.' },
    { program: 'CT SNAP BBCE (200% FPL)', threshold: Math.round(getFpl2026(householdSize(foodUnit(p))) * 2.0 + p.food_apart_income), severity: 'moderate', note: 'Hard gross-income cutoff for non-elderly/non-disabled households.' },
  ];
  if (p.children_infant_toddler + p.children_preschool + (p.pregnant ? 1 : 0) > 0) {
    candidateCliffs.push({ program: 'CT WIC (185% FPL)', threshold: Math.round(fplHw * 1.85), severity: 'low', note: 'Direct income limit (adjunctive eligibility continues if on HUSKY/SNAP).' });
  }
  if (totalChildren(p) > 0) {
    candidateCliffs.push({ program: 'HUSKY A Children (201% FPL)', threshold: taxLine(2.01), severity: 'low', note: 'Children transition smoothly to HUSKY B Band 1 ($0/mo).' });
    candidateCliffs.push({ program: 'HUSKY B Band 2 Children (323% FPL)', threshold: taxLine(3.23), severity: 'high', note: 'Children age out of HUSKY B CHIP coverage.' });
  }
  if (p.uses_childcare && (p.children_infant_toddler + p.children_preschool + p.children_school_age) > 0) {
    const c4kThresh = p.care4kids_enrolled ? smi85 : smi60;
    const c4kLbl = p.care4kids_enrolled ? 'Care 4 Kids Exit (85% SMI)' : 'Care 4 Kids Entry (60% SMI)';
    candidateCliffs.push({ program: c4kLbl, threshold: Math.round(c4kThresh), severity: 'high', note: 'Major childcare subsidy cliff; losing Care 4 Kids can drop net resources sharply.' });
  }
  candidateCliffs.push({ program: 'CT CEAP Energy (60% SMI)', threshold: Math.round(smi60), severity: 'low', note: 'Annual heating assistance eligibility ends.' });

  const upcomingCliffs = candidateCliffs
    .sort((a, b) => a.threshold - b.threshold)
    .map((c) => {
      const dist = round2(c.threshold - p.annual_gross_income);
      return { ...c, distance_annual: dist, passed: dist < 0 };
    })
    .filter((c) => c.distance_annual >= -5000 && c.distance_annual <= 35000)
    .slice(0, 6);

  return {
    profile: p,
    household_size: size,
    annual_gross_income: round2(p.annual_gross_income),
    monthly_gross_income: round2(p.annual_gross_income / 12),
    fpl_100_annual: fpl,
    pct_fpl: round1((p.annual_gross_income / fpl) * 100),
    smi_100_annual: smi100,
    pct_smi: round1((p.annual_gross_income / smi100) * 100),
    programs,
    total_benefits_annual: totalBenefits,
    total_benefits_monthly: round2(totalBenefits / 12),
    estimated_taxes_annual: taxes,
    eitc_total_annual: eitc.annual_value,
    net_resources_annual: netResources,
    net_resources_monthly: round2(netResources / 12),
    upcoming_cliffs: upcomingCliffs,
    policy_year: P.policy_year,
    refreshed_on: P.refreshed_on,
  };
}

export function compareScenarios(currentProfile, proposedIncome) {
  const curP = normalizeProfile(currentProfile);
  const current = evaluateHousehold(curP);
  const proposed = evaluateHousehold({ ...curP, annual_gross_income: Number(proposedIncome) || 0 });

  const deltaGross = round2(proposed.annual_gross_income - current.annual_gross_income);
  const deltaBenefits = round2(proposed.total_benefits_annual - current.total_benefits_annual);
  const deltaTaxes = round2(proposed.estimated_taxes_annual - current.estimated_taxes_annual);
  const deltaNet = round2(proposed.net_resources_annual - current.net_resources_annual);
  const emtr = deltaGross !== 0 ? round1((1 - deltaNet / deltaGross) * 100) : 0;
  const isCliff = deltaGross > 0 && deltaNet < 0;

  const programDeltas = current.programs.map((cPr, i) => {
    const pPr = proposed.programs[i];
    return {
      key: cPr.key,
      name: cPr.name,
      current_annual: cPr.annual_value,
      proposed_annual: pPr.annual_value,
      delta_annual: round2(pPr.annual_value - cPr.annual_value),
      current_status: cPr.status,
      proposed_status: pPr.status,
      current_tier: cPr.tier_label,
      proposed_tier: pPr.tier_label,
    };
  });

  return {
    current,
    proposed,
    delta_gross_annual: deltaGross,
    delta_benefits_annual: deltaBenefits,
    delta_taxes_annual: deltaTaxes,
    delta_net_annual: deltaNet,
    delta_net_monthly: round2(deltaNet / 12),
    effective_marginal_tax_rate_pct: emtr,
    is_benefits_cliff: isCliff,
    program_deltas: programDeltas,
  };
}

export function sweepCliffCurve(profile, minIncome = 0, maxIncome = 130000, step = 2000) {
  const base = normalizeProfile(profile);
  const points = [];
  for (let inc = minIncome; inc <= maxIncome; inc += step) {
    const res = evaluateHousehold({ ...base, annual_gross_income: inc });
    const map = Object.fromEntries(res.programs.map((pr) => [pr.key, pr.annual_value]));
    points.push({
      gross_income: inc,
      net_resources: res.net_resources_annual,
      total_benefits: res.total_benefits_annual,
      taxes: res.estimated_taxes_annual,
      husky_health: map.husky_health,
      snap: map.snap,
      care4kids: map.care4kids,
      ceap: map.ceap,
      wic: map.wic,
      eitc: map.eitc,
    });
  }
  return points;
}

export const AGENCY_DIRECTORY = {
  all: { label: 'All Relevant Connecticut Agencies', phone: 'Dial 2-1-1 (211ct.org)', portal: 'https://portal.ct.gov/dss/find-benefits-and-support' },
  dss: { label: 'CT Dept. of Social Services (HUSKY & SNAP)', phone: '1-855-626-6632', portal: 'https://mydss.ct.gov/' },
  access_health: { label: 'Access Health CT (Covered CT & ACA)', phone: '1-855-805-4325', portal: 'https://www.accesshealthct.com/' },
  care4kids: { label: 'CT Care 4 Kids (Child Care Subsidy)', phone: '1-888-214-5437', portal: 'https://www.ctcare4kids.com/' },
  ceap: { label: 'Local Community Action Agency (CT CEAP)', phone: 'Dial 2-1-1', portal: 'https://portal.ct.gov/heatinghelp/connecticut-energy-assistance-program-ceap' },
  wic: { label: 'CT DPH WIC Program', phone: '1-800-741-2142', portal: 'https://portal.ct.gov/dph/wic/wic' },
};

export function buildAgencyTalkingPoints(rawProfile, comparison, targetAgency) {
  const p = normalizeProfile(rawProfile);
  const agencyKey = String(targetAgency || p.target_agency || 'all').toLowerCase();
  const meta = AGENCY_DIRECTORY[agencyKey] ?? AGENCY_DIRECTORY.all;
  const cur = comparison.current;
  const prop = comparison.proposed;
  const curMap = Object.fromEntries(cur.programs.map((pr) => [pr.key, pr]));
  const propMap = Object.fromEntries(prop.programs.map((pr) => [pr.key, pr]));
  const deltaGross = comparison.delta_gross_annual;
  const namePrefix = p.applicant_name.trim() ? `Hi, my name is ${p.applicant_name.trim()}. ` : 'Hi, ';
  const rawTown = p.town.trim();
  const townLabel = CT_TOWNS[rawTown] || rawTown;
  const townStr = townLabel ? ` in ${townLabel}, CT` : ' in Connecticut';

  const openingScript =
    `${namePrefix}I have a household of ${cur.household_size}${townStr}. ` +
    `My current gross income is about $${fmtInt(cur.annual_gross_income)}/year (${cur.pct_fpl}% FPL / ${cur.pct_smi}% CT SMI)` +
    (deltaGross !== 0
      ? `, and I am evaluating a change to $${fmtInt(prop.annual_gross_income)}/year (${prop.pct_fpl}% FPL). `
      : '. ') +
    'Could we walk through how 2026–2027 Connecticut income limits, deductions, and transition rules apply to my household?';

  const sections = [];
  if (agencyKey === 'all' || agencyKey === 'dss' || agencyKey === 'access_health') {
    sections.push({
      agency: 'CT DSS & Access Health CT (HUSKY / Covered CT)',
      phone: '1-855-626-6632 / 1-855-805-4325',
      questions: [
        `At $${fmtInt(prop.annual_gross_income)}/yr (${prop.pct_fpl}% FPL), can you confirm my adult tier (${propMap.husky_health.tier_label}) and whether Covered CT ($0 premium up to 175% FPL) applies?`,
        'If my income crosses 138% FPL, what is the exact transition date so there is no gap in coverage?',
        'Can you confirm whether any pre-tax payroll deductions (401k, HSA, commuter) lower my MAGI for HUSKY or Covered CT?',
      ],
    });
  }
  if (agencyKey === 'all' || agencyKey === 'dss') {
    sections.push({
      agency: 'CT DSS SNAP (MyDSS.ct.gov)',
      phone: '1-855-626-6632',
      questions: [
        `Can you confirm my FY 2027 CT utility allowance (SUA $1,010 / LUA $445 / TUA $37 eff. Oct 1, 2026) and rent/mortgage ($${fmtInt(p.monthly_rent_mortgage)}/mo) are properly credited in my excess shelter deduction?`,
        `My estimated SNAP is $${fmtInt(curMap.snap.monthly_value)}/mo now vs. $${fmtInt(propMap.snap.monthly_value)}/mo at my proposed income. When is my next Simplified Reporting requirement?`,
      ],
    });
  }
  if ((agencyKey === 'all' || agencyKey === 'care4kids') && (p.children_infant_toddler + p.children_preschool + p.children_school_age) > 0) {
    sections.push({
      agency: 'CT Care 4 Kids (OEC)',
      phone: '1-888-214-5437',
      questions: [
        `Can you confirm whether my household is evaluated under the <60% SMI new-applicant limit or the <=85% SMI redetermination limit ($${fmtInt(curMap.care4kids.limit_annual)}/yr)?`,
        'What is my exact weekly family share percentage and how does a mid-certificate raise affect my 12-month eligibility period?',
      ],
    });
  }
  if (agencyKey === 'all' || agencyKey === 'ceap') {
    sections.push({
      agency: 'CT CEAP Energy Assistance (Local CAA)',
      phone: 'Dial 2-1-1',
      questions: [
        `At ${cur.pct_smi}% CT SMI, which FFY 2027 CEAP basic benefit tier applies to my household (${curMap.ceap.tier_label})?`,
        'If we use deliverable fuel, how do we access Crisis Assistance ($430 per issuance, up to 3) if our Basic Benefit runs out?',
      ],
    });
  }
  if ((agencyKey === 'all' || agencyKey === 'wic') && (p.children_infant_toddler + p.children_preschool + (p.pregnant ? 1 : 0)) > 0) {
    sections.push({
      agency: 'CT DPH WIC Program',
      phone: '1-800-741-2142',
      questions: [
        'Can we verify adjunctive income eligibility using our active HUSKY or SNAP enrollment?',
        'How do we claim the seasonal Connecticut Farmers’ Market Nutrition Program (FMNP) vouchers?',
      ],
    });
  }

  return {
    agency_key: agencyKey,
    agency_label: meta.label,
    phone: meta.phone,
    portal: meta.portal,
    opening_script: openingScript,
    sections,
  };
}
