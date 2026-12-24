// Auto-synced from backend/ct_policy_2026.json (Policy Year 2026-2027, Refreshed 2026-12-24)
export const CT_POLICY_2026 = {
  "policy_year": "2026-2027",
  "refreshed_on": "2026-12-24",
  "fpl_2026_base": {
    "1": 15960,
    "2": 21640,
    "3": 27320,
    "4": 33000,
    "5": 38680,
    "6": 44360,
    "7": 50040,
    "8": 55720
  },
  "fpl_2026_increment": 5680,
  "covered_ct_2026_max": {
    "1": 27387.5,
    "2": 37012.5,
    "3": 46637.5,
    "4": 56262.5,
    "5": 65887.5,
    "6": 75512.5,
    "7": 85137.5,
    "8": 94762.5
  },
  "ct_smi_2026_100": {
    "1": 81190,
    "2": 106171,
    "3": 131153,
    "4": 156135,
    "5": 181116,
    "6": 206098,
    "7": 210782,
    "8": 215466
  },
  "ct_smi_2026_60": {
    "1": 48714,
    "2": 63703,
    "3": 78692,
    "4": 93681,
    "5": 108669,
    "6": 123658,
    "7": 126469,
    "8": 129279
  },
  "ct_smi_2026_85": {
    "1": 69011,
    "2": 90245,
    "3": 111479,
    "4": 132714,
    "5": 153948,
    "6": 175182,
    "7": 179163,
    "8": 183145
  },
  "snap_max_allotment_fy27": {
    "1": 306,
    "2": 562,
    "3": 808,
    "4": 1023,
    "5": 1217,
    "6": 1463,
    "7": 1616,
    "8": 1841
  },
  "snap_max_addl_fy27": 225,
  "snap_std_deduction_fy27": {
    "1": 217,
    "2": 217,
    "3": 217,
    "4": 229,
    "5": 268,
    "6": 308
  },
  "snap_shelter_cap_fy27": 769,
  "snap_min_benefit_fy27": 25,
  "ct_utility_allowance": {
    "heat_cool": 1010,
    "non_heat": 445,
    "phone_only": 37,
    "heat_in_rent": 0
  },
  "care4kids_weekly_rates": {
    "eastern": {
      "infant_toddler": 315,
      "preschool": 253,
      "school_age": 178
    },
    "north_central": {
      "infant_toddler": 417,
      "preschool": 278,
      "school_age": 195
    },
    "northwest": {
      "infant_toddler": 356,
      "preschool": 273,
      "school_age": 205
    },
    "south_central": {
      "infant_toddler": 411,
      "preschool": 287,
      "school_age": 225
    },
    "southwest": {
      "infant_toddler": 519,
      "preschool": 334,
      "school_age": 235
    }
  },
  "eitc_2026": {
    "0": {
      "max_credit": 664,
      "phase_in_rate": 0.0765,
      "phase_out_rate": 0.0765,
      "max_agi_single": 19540,
      "max_agi_mfj": 26820
    },
    "1": {
      "max_credit": 4427,
      "phase_in_rate": 0.34,
      "phase_out_rate": 0.1598,
      "max_agi_single": 51593,
      "max_agi_mfj": 58863
    },
    "2": {
      "max_credit": 7316,
      "phase_in_rate": 0.4,
      "phase_out_rate": 0.2106,
      "max_agi_single": 58629,
      "max_agi_mfj": 65899
    },
    "3": {
      "max_credit": 8231,
      "phase_in_rate": 0.45,
      "phase_out_rate": 0.2106,
      "max_agi_single": 62974,
      "max_agi_mfj": 70244
    }
  },
  "federal_tax_2026": {
    "single": {
      "standard_deduction": 16100,
      "top_of_10_pct": 12400,
      "top_of_12_pct": 50400
    },
    "head_of_household": {
      "standard_deduction": 24150,
      "top_of_10_pct": 17700,
      "top_of_12_pct": 67450
    },
    "married_joint": {
      "standard_deduction": 32200,
      "top_of_10_pct": 24800,
      "top_of_12_pct": 100800
    },
    "child_tax_credit": 2200
  },
  "est_adult_health_value_annual": 5400,
  "est_child_health_value_annual": 2900,
  "official_sources": {
    "fpl": "https://aspe.hhs.gov/sites/default/files/documents/b1bfa16b20ae9b89d525bc35de7c1643/detailed-guidelines-2026.pdf",
    "husky": "https://portal.ct.gov/dss/knowledge-base/articles/fact-sheets-and-brochures-articles/income-tables-articles/husky-income-charts",
    "covered_ct": "https://portal.ct.gov/dss/health-and-home-care/covered-connecticut-program",
    "snap": "https://portaldir.ct.gov/dss/snap/Tables.html",
    "snap_cola": "https://www.usda.gov/sites/default/files/guidance-documents/fna.snap-cola2027.pdf",
    "ct_dss_standards": "https://portal.ct.gov/dss/knowledge-base/articles/fact-sheets-and-brochures-articles/income-tables-articles/dss-program-standards-chart",
    "care4kids": "https://www.ctcare4kids.com/income-guidelines-for-new-applications/",
    "care4kids_redeterm": "https://www.ctcare4kids.com/income-guidelines-for-redeterminations/",
    "care4kids_family_share": "https://www.ctcare4kids.com/family-share/",
    "ceap": "https://portal.ct.gov/heatinghelp/connecticut-energy-assistance-program-ceap",
    "ct_smi": "https://uwc.211ct.org/connecticut-state-median-income/",
    "wic": "https://www.federalregister.gov/documents/2026/04/29/2026-08323/special-supplemental-nutrition-program-for-women-infants-and-children-wic-20262027-income",
    "wic_ct": "https://portal.ct.gov/dph/wic/wic",
    "eitc_fed": "https://www.irs.gov/credits-deductions/individuals/earned-income-tax-credit/earned-income-and-earned-income-tax-credit-eitc-tables",
    "eitc_ct": "https://portal.ct.gov/drs/ct---eitc/ct-eitc-information/ct-earned-income-tax-credit"
  }
};
