import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import {
  buildAgencyTalkingPoints,
  compareScenarios,
  normalizeProfile,
} from '../benefits/ct-rules-engine.mjs';
import { buildAgencyPacketData } from '../benefits/agency-packet.mjs';
import {
  generateCalculatorPdfBytes,
  generateScreenerPdfBytes,
} from '../benefits/pdf-export.mjs';

const require = createRequire(import.meta.url);
const PDFLib = require('../vendor/pdf-lib.min.js');
globalThis.PDFLib = PDFLib;

test('client-side PDF generator produces exact 1-page and 2-page official packets in both modes', async () => {
  const baseProfile = normalizeProfile({
    annual_gross_income: 38000,
    adults: 1,
    children_infant_toddler: 1,
    children_school_age: 1,
    town: 'hartford',
    region: 'north_central',
    monthly_rent_mortgage: 1550,
    utility_type: 'heat_cool',
    uses_childcare: true,
    care4kids_enrolled: false,
    applicant_name: 'Jordan Rivera',
    target_agency: 'all',
  });

  // 1. Calculator raise mode: 1-page & 2-page
  const calcPkt1 = buildAgencyPacketData(baseProfile, 54000, { include_talking_points_page: false });
  const calcPdf1 = await generateCalculatorPdfBytes({
    profile: calcPkt1.profile,
    comparison: calcPkt1.comparison,
    talkingPoints: null,
    checklist: calcPkt1.checklist,
    singleIncome: calcPkt1.singleIncome,
  });
  assert.equal(Buffer.from(calcPdf1.slice(0, 5)).toString('ascii'), '%PDF-');
  assert.equal((await PDFLib.PDFDocument.load(calcPdf1)).getPageCount(), 1);

  const calcPkt2 = buildAgencyPacketData(baseProfile, 54000, { include_talking_points_page: true });
  const calcPdf2 = await generateCalculatorPdfBytes({
    profile: calcPkt2.profile,
    comparison: calcPkt2.comparison,
    talkingPoints: calcPkt2.talkingPoints,
    checklist: calcPkt2.checklist,
    singleIncome: calcPkt2.singleIncome,
  });
  assert.equal((await PDFLib.PDFDocument.load(calcPdf2)).getPageCount(), 2);
  assert.match(calcPkt2.talkingPoints.opening_script, /Hartford, CT/);

  // 2. Screener single-income mode with calculation: 1-page & 2-page
  const scrPkt = buildAgencyPacketData(baseProfile, baseProfile.annual_gross_income, { include_talking_points_page: true });
  const scrPdf1 = await generateScreenerPdfBytes({
    profile: { ...scrPkt.profile, include_talking_points_page: false },
    calculation: scrPkt.comparison.current,
    comparison: scrPkt.comparison,
  });
  assert.equal((await PDFLib.PDFDocument.load(scrPdf1)).getPageCount(), 1);

  const scrPdf2 = await generateScreenerPdfBytes({
    profile: scrPkt.profile,
    calculation: scrPkt.comparison.current,
    comparison: scrPkt.comparison,
    talkingPoints: scrPkt.talkingPoints,
    checklist: scrPkt.checklist,
  });
  assert.equal((await PDFLib.PDFDocument.load(scrPdf2)).getPageCount(), 2);

  // 3. Screener referral-only mode with long URLs
  const refPdf = await generateScreenerPdfBytes({
    calculation: null,
    mode: 'quick',
    urgent: [{ label: 'Call 2-1-1 for housing help', url: 'https://www.211ct.org/' }],
    notice: true,
    rows: scrPkt.comparison.current.programs.map((pr) => ({
      name: pr.name,
      interested: true,
      statusText: 'Further review',
      matchesText: [pr.notes],
      missing: ['Confirm income deductions'],
      documents: 'Pay stubs, lease',
      source: pr.source_url,
    })),
  });
  assert.equal(Buffer.from(refPdf.slice(0, 5)).toString('ascii'), '%PDF-');
  assert.ok((await PDFLib.PDFDocument.load(refPdf)).getPageCount() >= 1);
});
