"""Unit test suite for the 2026-2027 CT Income & Benefits Eligibility Engine."""

import json
import os
import unittest
from pathlib import Path

from backend import ct_rules
from backend.ct_rules import (
    MAX_ADULTS,
    HouseholdProfile,
    build_agency_talking_points,
    compare_scenarios,
    evaluate_household,
    get_ct_smi,
    get_fpl_2026,
    map_screener_to_profile,
    sweep_cliff_curve,
)


class TestCTRules2026(unittest.TestCase):
    def test_fpl_2026_table(self):
        self.assertEqual(get_fpl_2026(1), 15960)
        self.assertEqual(get_fpl_2026(3), 27320)
        self.assertEqual(get_fpl_2026(4), 33000)
        self.assertEqual(get_fpl_2026(9), 55720 + 5680)

    def test_every_adult_counts(self):
        # Same household and amounts as the JavaScript parity test.
        people = [{"age": "adult"}, {"age": "adult"}, {"age": "65plus"}]
        profile = map_screener_to_profile({"people": people, "answers": {
            "incomeAmount": {"amount": 3000, "frequency": "monthly"}, "housingCost": 1500,
        }})
        result = evaluate_household(profile)
        self.assertEqual(profile.household_size, 3)
        self.assertEqual(profile.annual_gross_income, 36000)
        self.assertEqual(profile.monthly_rent_mortgage, 1500)
        self.assertEqual({pr.key: pr.annual_value for pr in result.programs}, {
            "husky_health": 16200, "snap": 6936, "care4kids": 0, "ceap": 555, "wic": 0, "eitc": 0,
        })
        crowd = map_screener_to_profile({"people": [{"age": "adult"}] * 12, "answers": {}})
        self.assertEqual(crowd.adults, MAX_ADULTS)

    def test_roommate_counts_separately(self):
        # Same household and amounts as the JavaScript parity test.
        roommate = {"age": "adult", "relationship": "unrelated", "meals": "no", "tax": "no",
                    "ownIncome": {"amount": 2500, "frequency": "monthly"}}
        answers = {"incomeAmount": {"amount": 48000, "frequency": "yearly"}, "housingCost": 900}
        profile = map_screener_to_profile({"people": [{"age": "adult"}, roommate], "answers": answers})
        result = evaluate_household(profile)
        self.assertEqual({pr.key: pr.annual_value for pr in result.programs}, {
            "husky_health": 5400, "snap": 2892, "care4kids": 0, "ceap": 355, "wic": 0, "eitc": 164.93,
        })
        self.assertEqual(result.estimated_taxes_annual, 5767)
        young = map_screener_to_profile({"answers": answers, "people": [
            {"age": "adult"}, {**roommate, "relationship": "child", "P005": 20}]})
        self.assertEqual((young.food_apart_adults, young.tax_apart_adults), (0, 1))

    def test_policy_file_matches_python_tables(self):
        policy = json.loads((Path(__file__).parents[1] / "backend" / "ct_policy_2026.json").read_text())
        by_size = lambda table: {int(size): value for size, value in table.items()}
        self.assertEqual(policy["federal_tax_2026"], ct_rules.FEDERAL_TAX_2026)
        self.assertEqual(policy["ct_utility_allowance"], ct_rules.CT_UTILITY_ALLOWANCE)
        self.assertEqual(policy["care4kids_weekly_rates"], ct_rules.CARE4KIDS_WEEKLY_RATES)
        self.assertEqual(by_size(policy["eitc_2026"]), ct_rules.EITC_2026)
        self.assertEqual(by_size(policy["fpl_2026_base"]), ct_rules.FPL_2026_BASE)
        self.assertEqual(by_size(policy["ct_smi_2026_60"]), ct_rules.CT_SMI_2026_60)
        self.assertEqual(by_size(policy["snap_max_allotment_fy27"]), ct_rules.SNAP_MAX_ALLOTMENT_FY27)

    def test_talking_points_use_current_utility_allowance(self):
        profile = HouseholdProfile(annual_gross_income=38000)
        points = build_agency_talking_points(profile, compare_scenarios(profile, 38000), "dss")
        self.assertIn(f"${ct_rules.CT_UTILITY_ALLOWANCE['heat_cool']:,}/mo", str(points["sections"]))

    def test_husky_d_work_rules_note(self):
        note = lambda **kw: evaluate_household(HouseholdProfile(annual_gross_income=15000, children_infant_toddler=0, **kw)).programs[0].notes
        self.assertIn("January 1, 2027", note(children_school_age=0))
        self.assertNotIn("January 1, 2027", note(children_school_age=1))

    def test_ct_smi_2026_table(self):
        self.assertEqual(get_ct_smi(1, 60), 48714)
        self.assertEqual(get_ct_smi(3, 60), 78692)
        self.assertEqual(get_ct_smi(3, 85), 111479)
        self.assertEqual(get_ct_smi(4, 100), 156135)

    def test_husky_parent_138_and_covered_ct_175(self):
        # Family of 3: 138% FPL = $37,701.60; 175% FPL = $47,810
        p_low = HouseholdProfile(annual_gross_income=35000, adults=1, children_infant_toddler=1, children_school_age=1)
        res_low = evaluate_household(p_low)
        husky_low = next(pr for pr in res_low.programs if pr.key == "husky_health")
        self.assertIn("HUSKY A Parents", husky_low.tier_label)

        p_mid = HouseholdProfile(annual_gross_income=42000, adults=1, children_infant_toddler=1, children_school_age=1)
        res_mid = evaluate_household(p_mid)
        husky_mid = next(pr for pr in res_mid.programs if pr.key == "husky_health")
        self.assertIn("Covered CT", husky_mid.tier_label)
        self.assertIn("HUSKY A", husky_mid.tier_label)

    def test_snap_bbce_200_fpl_cutoff(self):
        # Family of 3: 200% FPL = $54,640
        p_in = HouseholdProfile(annual_gross_income=40000, adults=1, children_infant_toddler=1, children_school_age=1, monthly_rent_mortgage=1600)
        res_in = evaluate_household(p_in)
        snap_in = next(pr for pr in res_in.programs if pr.key == "snap")
        self.assertGreater(snap_in.monthly_value, 0)

        p_out = HouseholdProfile(annual_gross_income=56000, adults=1, children_infant_toddler=1, children_school_age=1)
        res_out = evaluate_household(p_out)
        snap_out = next(pr for pr in res_out.programs if pr.key == "snap")
        self.assertEqual(snap_out.monthly_value, 0)
        self.assertEqual(snap_out.status, "ineligible")

    def test_care4kids_entry_vs_redetermination(self):
        # Family of 3: 60% SMI = $78,692; 85% SMI = $111,479
        p_new = HouseholdProfile(annual_gross_income=85000, adults=1, children_infant_toddler=1, children_school_age=1, care4kids_enrolled=False)
        res_new = evaluate_household(p_new)
        c4k_new = next(pr for pr in res_new.programs if pr.key == "care4kids")
        self.assertEqual(c4k_new.status, "ineligible")

        p_redet = HouseholdProfile(annual_gross_income=85000, adults=1, children_infant_toddler=1, children_school_age=1, care4kids_enrolled=True)
        res_redet = evaluate_household(p_redet)
        c4k_redet = next(pr for pr in res_redet.programs if pr.key == "care4kids")
        self.assertEqual(c4k_redet.status, "eligible")
        self.assertGreater(c4k_redet.annual_value, 10000)

    def test_ct_eitc_40pct_plus_250(self):
        p = HouseholdProfile(annual_gross_income=20000, adults=1, children_infant_toddler=1, children_school_age=1)
        res = evaluate_household(p)
        eitc = next(pr for pr in res.programs if pr.key == "eitc")
        # 2 children max fed EITC = $7,316 -> CT EITC = 40% * 7316 + 250 = 3176.40 -> total ~10,492.40
        self.assertAlmostEqual(eitc.annual_value, 7316 + round(0.40 * 7316 + 250, 2), delta=1.0)

    def test_compare_and_sweep(self):
        p = HouseholdProfile(annual_gross_income=38000, adults=1, children_infant_toddler=1, children_school_age=1)
        cmp = compare_scenarios(p, 54000)
        self.assertEqual(cmp["delta_gross_annual"], 16000.0)
        curve = sweep_cliff_curve(p, 0, 100000, 5000)
        self.assertEqual(len(curve), 21)


    def test_agency_talking_points(self):
        p = HouseholdProfile(annual_gross_income=38000, adults=1, children_infant_toddler=1, children_school_age=1, applicant_name="Jordan")
        cmp = compare_scenarios(p, 54000)
        tp_all = build_agency_talking_points(p, cmp, target_agency="all")
        self.assertIn("Jordan", tp_all["opening_script"])
        self.assertGreaterEqual(len(tp_all["sections"]), 3)
        tp_c4k = build_agency_talking_points(p, cmp, target_agency="care4kids")
        self.assertEqual(len(tp_c4k["sections"]), 1)
        self.assertIn("Care 4 Kids", tp_c4k["sections"][0]["agency"])


    def test_pdf_report_html_both_modes(self):
        from backend.ct_rules import map_screener_to_profile
        from backend.pdf_report import render_report_html

        p1 = HouseholdProfile(annual_gross_income=38000, adults=1, children_infant_toddler=1, children_school_age=1, include_talking_points_page=False)
        html1 = render_report_html(p1, proposed_income=54000)
        self.assertIn("Liberty Ascent", html1)
        self.assertNotIn('<section class="page-two">', html1)

        p2 = HouseholdProfile(annual_gross_income=38000, adults=1, children_infant_toddler=1, children_school_age=1, include_talking_points_page=True)
        html2 = render_report_html(p2, proposed_income=54000)
        self.assertIn('<section class="page-two">', html2)

        scr = {"answers": {"region": "new-haven", "quickIncome": "25k_38k", "residence": "rent", "care": "yes"}, "people": [{"age": "adult"}, {"age": "under5"}, {"age": "child"}], "town": "New Haven", "include_talking_points_page": True}
        ps2 = map_screener_to_profile(scr)
        html_scr = render_report_html(ps2, proposed_income=ps2.annual_gross_income)
        self.assertIn("Current Eligibility Snapshot", html_scr)
        self.assertIn('<section class="page-two">', html_scr)

    def test_pdf_exact_page_counts_both_modes(self):
        import io
        try:
            from pypdf import PdfReader
            import weasyprint  # noqa: F401
        except ImportError as exc:
            if os.getenv("REQUIRE_PDF_DEPS") == "1":
                raise
            self.skipTest(f"Optional WeasyPrint/pypdf dependencies not installed on this portable host: {exc}")

        from backend.ct_rules import map_screener_to_profile
        from backend.pdf_report import generate_pdf_bytes

        # Calculator raise mode: 1-page and 2-page
        p1 = HouseholdProfile(annual_gross_income=38000, adults=1, children_infant_toddler=1, children_school_age=1, include_talking_points_page=False)
        self.assertEqual(len(PdfReader(io.BytesIO(generate_pdf_bytes(p1, proposed_income=54000))).pages), 1)
        p2 = HouseholdProfile(annual_gross_income=38000, adults=1, children_infant_toddler=1, children_school_age=1, include_talking_points_page=True)
        self.assertEqual(len(PdfReader(io.BytesIO(generate_pdf_bytes(p2, proposed_income=54000))).pages), 2)

        # Screener single-income mode: 1-page and 2-page
        scr = {"answers": {"region": "new-haven", "quickIncome": "25k_38k", "residence": "rent", "care": "yes"}, "people": [{"age": "adult"}, {"age": "under5"}, {"age": "child"}], "town": "New Haven", "include_talking_points_page": False}
        ps1 = map_screener_to_profile(scr)
        self.assertEqual(len(PdfReader(io.BytesIO(generate_pdf_bytes(ps1, proposed_income=ps1.annual_gross_income))).pages), 1)
        scr["include_talking_points_page"] = True
        ps2 = map_screener_to_profile(scr)
        self.assertEqual(len(PdfReader(io.BytesIO(generate_pdf_bytes(ps2, proposed_income=ps2.annual_gross_income))).pages), 2)


if __name__ == "__main__":
    unittest.main()
