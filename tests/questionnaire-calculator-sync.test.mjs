import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateHousehold, compareScenarios } from '../benefits/ct-rules-engine.mjs';
import { questionnaireStateToProfile, evaluateQuestionnaireState, buildAnalyticsPayload } from '../benefits/profile-bridge.mjs';
import { assess } from '../benefits/eligibility.mjs';
import { CT_POLICY_2026 } from '../benefits/ct-policy-2026.mjs';

test('questionnaire state maps to identical calculator results across all 6 CT programs', () => {
  const qState = {
    mode: 'detailed',
    answers: {
      region: 'ct',
      P003: 'hartford',
      food: 'yes',
      coverage: 'yes',
      heat: 'yes',
      care: 'yes',
      X001: 1550,
      U002: 'no',
      U003: 'yes',
    },
    people: [
      { age: 'adult', income: [{ source: 'wages', amount: 38000, frequency: 'yearly' }] },
      { age: 'under5' },
      { age: 'child' },
    ],
    records: { incomeSource: [], benefit: [], vehicle: [] },
  };

  const { profile, calculation } = evaluateQuestionnaireState(qState);
  assert.ok(calculation, 'Questionnaire must produce a full quantitative calculation');

  const directCalc = evaluateHousehold({
    annual_gross_income: 38000,
    adults: 1,
    children_infant_toddler: 1,
    children_school_age: 1,
    region: 'north_central',
    monthly_rent_mortgage: 1550,
    utility_type: 'heat_cool',
    uses_childcare: true,
    care4kids_enrolled: false,
  });

  assert.equal(calculation.net_resources_annual, directCalc.net_resources_annual);
  assert.equal(calculation.total_benefits_annual, directCalc.total_benefits_annual);
  assert.equal(calculation.programs.length, 6);

  const assessed = assess(qState, '2026-12-03');
  const snapRow = assessed.find((r) => r.id === 'snap');
  const directSnap = directCalc.programs.find((p) => p.key === 'snap');
  assert.equal(snapRow.calcResult.annual_value, directSnap.annual_value);
  assert.equal(snapRow.calcResult.tier_label, directSnap.tier_label);

  const eitcRow = assessed.find((r) => r.id === 'eitc');
  const directEitc = directCalc.programs.find((p) => p.key === 'eitc');
  assert.equal(eitcRow.calcResult.annual_value, directEitc.annual_value);

  // The summary a visitor can share carries only rounded, non-identifying values
  const payload = buildAnalyticsPayload({
    profile: { ...profile, applicant_name: 'Private Name', town: 'Hartford' },
    comparison: compareScenarios(profile, 54000),
    source: 'questionnaire',
  });
  assert.equal(payload.summary.source, 'questionnaire');
  assert.equal(payload.summary.current_income, 38000);
  assert.doesNotMatch(JSON.stringify(payload), /Private Name|Hartford|1550|pregnan|disab|married/i);
});

test('refreshed Oct 1, 2026 CT SNAP utility allowances are active (SUA $1,010 / LUA $445 / TUA $37)', () => {
  assert.equal(CT_POLICY_2026.ct_utility_allowance.heat_cool, 1010);
  assert.equal(CT_POLICY_2026.ct_utility_allowance.non_heat, 445);
  assert.equal(CT_POLICY_2026.ct_utility_allowance.phone_only, 37);
});

test('no dead or broken audited URLs remain in the codebase', () => {
  const deadPatterns = [
    'fna.usda.gov',
    'filing-claimant-appeal-online',
    'CHOICES/CHOICES-Overview',
    'portal.ct.gov/dsshome/contact-us',
  ];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      if (['dist', 'vendor', '.git', 'node_modules', '__pycache__', 'tests'].includes(entry)) continue;
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (/\.(html|js|mjs|css|py|md|json|sql)$/.test(entry)) {
        const txt = readFileSync(full, 'utf8');
        for (const bad of deadPatterns) {
          assert.ok(!txt.includes(bad), `Dead URL "${bad}" found in ${full}`);
        }
      }
    }
  };
  walk('.');
});

import { CT_TOWNS, isConnecticutLocation, townToRegion } from '../benefits/ct-towns.mjs';

test('all 169 Connecticut towns are listed and map to valid Care 4 Kids regions', () => {
  const keys = Object.keys(CT_TOWNS);
  assert.equal(keys.length, 169);
  assert.equal(isConnecticutLocation('hartford'), true);
  assert.equal(isConnecticutLocation('stamford'), true);
  assert.equal(isConnecticutLocation('ma'), false);
  assert.equal(townToRegion('hartford'), 'north_central');
  assert.equal(townToRegion('new-haven'), 'south_central');
  assert.equal(townToRegion('stamford'), 'southwest');
  assert.equal(townToRegion('norwich'), 'eastern');
  assert.equal(townToRegion('torrington'), 'northwest');
});
