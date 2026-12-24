"""
Personalized, Agency-Ready PDF Report Generator (1-Page or 2-Page Letter Portrait)
for the Connecticut 2026-2027 Income Calculator & Benefits Screener.

Strictly fits:
  - Page 1: Personal Income & Benefits Summary (1 side, zero overflow)
  - Page 2 (optional): Agency Questions & Talking Points (1 side, zero overflow)
"""

from __future__ import annotations

import base64
import html
import io
from datetime import date
from typing import Any, Dict, List

from backend.ct_rules import (
    HouseholdProfile,
    build_agency_talking_points,
    compare_scenarios,
    get_ct_smi,
    get_fpl_2026,
    sweep_cliff_curve,
)


REGION_LABELS = {
    "eastern": "Eastern CT",
    "north_central": "North Central CT",
    "northwest": "Northwest CT",
    "south_central": "South Central CT",
    "southwest": "Southwest CT",
}

UTILITY_SHORT = {
    "heat_cool": "Pays Heat/Cool (SUA $1,010)",
    "non_heat": "Non-Heat Util. (LUA $445)",
    "phone_only": "Phone Only (TUA $37)",
    "heat_in_rent": "Heat Included in Rent",
}

PROGRAM_AGENCIES = {
    "husky_health": "CT DSS / Access Health CT",
    "snap": "CT DSS (MyDSS.ct.gov)",
    "care4kids": "CT Care 4 Kids (OEC)",
    "ceap": "Local CAA / CT CEAP",
    "wic": "CT DPH WIC Office",
    "eitc": "IRS & CT DRS (Tax Return)",
}

STATUS_LABELS = {
    "eligible": ("Eligible", "pill-ok"),
    "near_cliff": ("Near Cliff", "pill-warn"),
    "phase_out": ("Phase-Out", "pill-amber"),
    "ineligible": ("Ineligible", "pill-off"),
    "not_applicable": ("N/A", "pill-off"),
}


def _fmt_signed_usd(val: float) -> str:
    if abs(val) < 0.5:
        return "$0"
    return f"+${val:,.0f}" if val > 0 else f"-${abs(val):,.0f}"


def _build_svg_cliff_chart_b64(profile: HouseholdProfile, proposed_income: float, single_income: bool = False) -> str:
    """Zero-dependency SVG Benefits Cliff Curve fallback when matplotlib is unavailable."""
    max_inc = max(100000, int((max(profile.annual_gross_income, proposed_income) + 25000) // 10000 * 10000))
    curve = sweep_cliff_curve(profile, min_income=0, max_income=max_inc, step=2000)
    cmp = compare_scenarios(profile, proposed_income)
    W, H, pad_l, pad_r, pad_t, pad_b = 420, 176, 40, 14, 18, 24
    pw, ph = W - pad_l - pad_r, H - pad_t - pad_b
    ymax = max(max(pt["net_resources"] for pt in curve), max_inc, 60000) * 1.15

    def sx(inc: float) -> float:
        return pad_l + (inc / max_inc) * pw

    def sy(val: float) -> float:
        return H - pad_b - (max(0.0, val) / ymax) * ph

    net_pts = " ".join(f"{sx(pt['gross_income']):.1f},{sy(pt['net_resources']):.1f}" for pt in curve)
    cur_x, cur_y = sx(profile.annual_gross_income), sy(cmp["current"]["net_resources_annual"])
    prop_dot = ""
    if not single_income:
        px, py = sx(proposed_income), sy(cmp["proposed"]["net_resources_annual"])
        prop_dot = f'<circle cx="{px:.1f}" cy="{py:.1f}" r="4" fill="#874725" stroke="#fff" stroke-width="1.4"/>'

    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">'
        f'<rect width="{W}" height="{H}" fill="#fffefa"/>'
        f'<text x="{pad_l}" y="12" font-family="sans-serif" font-size="9.5" font-weight="700" fill="#102b26">Net Resources vs. Gross Income ($k)</text>'
        f'<line x1="{pad_l}" y1="{H-pad_b}" x2="{W-pad_r}" y2="{H-pad_b}" stroke="#596c63" stroke-width="0.9"/>'
        f'<line x1="{pad_l}" y1="{pad_t}" x2="{pad_l}" y2="{H-pad_b}" stroke="#596c63" stroke-width="0.9"/>'
        f'<line x1="{sx(0):.1f}" y1="{sy(0):.1f}" x2="{sx(max_inc):.1f}" y2="{sy(max_inc):.1f}" stroke="#596c63" stroke-dasharray="4 3" stroke-width="1"/>'
        f'<polyline fill="none" stroke="#173e35" stroke-width="2.2" points="{net_pts}"/>'
        f'<circle cx="{cur_x:.1f}" cy="{cur_y:.1f}" r="4" fill="#173e35" stroke="#fff" stroke-width="1.4"/>'
        f'{prop_dot}</svg>'
    )
    return base64.b64encode(svg.encode("utf-8")).decode("ascii"), "image/svg+xml"


def build_mini_cliff_chart_b64(profile: HouseholdProfile, proposed_income: float, single_income: bool = False) -> tuple[str, str]:
    """Compact high-DPI (220 DPI) Benefits Cliff Curve sized strictly for Page 1."""
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import matplotlib.ticker as mticker
    except ImportError:
        return _build_svg_cliff_chart_b64(profile, proposed_income, single_income=single_income)

    max_inc = max(100000, int((max(profile.annual_gross_income, proposed_income) + 25000) // 10000 * 10000))
    curve = sweep_cliff_curve(profile, min_income=0, max_income=max_inc, step=1000)

    xs = [pt["gross_income"] / 1000.0 for pt in curve]
    nets = [pt["net_resources"] / 1000.0 for pt in curve]

    plt.rcParams["font.size"] = 8.6
    fig, ax = plt.subplots(figsize=(4.25, 1.78), constrained_layout=True)

    ax.fill_between(
        xs, xs, nets,
        where=[n >= g for n, g in zip(nets, xs)],
        color="#173e35", alpha=0.11, interpolate=True,
    )
    ax.plot(xs, xs, linestyle="--", color="#596c63", linewidth=1.2, label="Gross Pay")
    ax.plot(xs, nets, color="#173e35", linewidth=2.0, label="Net Resources")

    fpl = get_fpl_2026(profile.household_size)
    smi60 = get_ct_smi(profile.household_size, 60)
    ymax = max(max(nets), max(xs)) * 1.15
    for tx, lbl, col, ha_al, xoff in [
        (fpl * 1.75 / 1000.0, "175% FPL", "#b45309", "right", -1.0),
        (fpl * 2.00 / 1000.0, "200% FPL", "#874725", "left", 1.0),
        (smi60 / 1000.0, "60% SMI", "#102b26", "left", 1.0),
    ]:
        if 6 <= tx <= max_inc / 1000.0 - 6:
            ax.axvline(tx, color=col, linestyle=":", linewidth=1.0, alpha=0.8)
            ax.text(tx + xoff, ymax * 0.96, lbl, color=col, fontsize=7.3, fontweight="bold", va="top", ha=ha_al, parse_math=False)

    cmp = compare_scenarios(profile, proposed_income)
    cur_x, cur_y = profile.annual_gross_income / 1000.0, cmp["current"]["net_resources_annual"] / 1000.0
    ax.scatter([cur_x], [cur_y], color="#173e35", s=44, zorder=5, edgecolor="white", linewidth=1.2, label="Current")

    if not single_income:
        prop_x, prop_y = proposed_income / 1000.0, cmp["proposed"]["net_resources_annual"] / 1000.0
        ax.scatter([prop_x], [prop_y], color="#874725", s=44, zorder=5, edgecolor="white", linewidth=1.2, label="Proposed")

    ax.set_title("Net Resources vs. Gross Income ($k)", fontsize=9.0, fontweight="bold", color="#102b26", pad=3)
    ax.set_xlim(0, max_inc / 1000.0)
    ax.set_ylim(0, ymax)
    ax.xaxis.set_major_formatter(mticker.FormatStrFormatter("$%dk"))
    ax.yaxis.set_major_formatter(mticker.FormatStrFormatter("$%dk"))
    ax.tick_params(labelsize=7.6)
    ax.grid(True, linestyle="--", alpha=0.35, color="#d6dcd3")
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(loc="lower right", ncol=2, frameon=True, facecolor="#fffefa", edgecolor="#d6dcd3", fontsize=7.0)

    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=220, bbox_inches="tight", facecolor="#fffefa")
    plt.close(fig)
    buf.seek(0)
    return base64.b64encode(buf.read()).decode("ascii"), "image/png"


def _short_tier(text: str, max_len: int = 56) -> str:
    t = text.replace("Access Health CT (ACA Marketplace)", "ACA Marketplace")
    return t if len(t) <= max_len else t[: max_len - 1].rstrip() + "..."


def _build_personalized_callout(profile: HouseholdProfile, cmp: Dict[str, Any], single_income: bool) -> Dict[str, str]:
    cur = cmp["current"]
    prop = cmp["proposed"]
    delta_gross = cmp["delta_gross_annual"]
    delta_net = cmp["delta_net_annual"]
    emtr = cmp["effective_marginal_tax_rate_pct"]

    eligible_names = [pr["name"].split(" (")[0] for pr in cur["programs"] if pr["annual_value"] > 0]

    if single_income:
        progs_str = ", ".join(eligible_names[:4]) if eligible_names else "none of the 6 core CT programs"
        text = (
            f"At ${cur['annual_gross_income']:,.0f}/yr ({cur['pct_fpl']}% FPL / {cur['pct_smi']}% CT SMI), "
            f"your household of {profile.household_size} appears eligible for {progs_str}, "
            f"totaling roughly ${cur['total_benefits_monthly']:,.0f}/mo (${cur['total_benefits_annual']:,.0f}/yr). "
            f"When applying, ask CT DSS to verify your full rent/mortgage (${profile.monthly_rent_mortgage:,.0f}/mo) "
            f"and Oct 2026 CT utility allowance, and confirm Care 4 Kids or HUSKY redetermination rules."
        )
        return {"cls": "callout-teal", "text": text}

    shifts = sorted(
        [d for d in cmp["program_deltas"] if abs(d["delta_annual"]) >= 100],
        key=lambda x: abs(x["delta_annual"]),
        reverse=True,
    )[:2]
    shift_str = (
        " and ".join(f"{d['name'].split(' (')[0]} ({_fmt_signed_usd(d['delta_annual'])}/yr)" for d in shifts)
        if shifts else "minor phase-outs"
    )

    if cmp["is_benefits_cliff"]:
        cls = "callout-red"
        text = (
            f"A raise from ${cur['annual_gross_income']:,.0f} ({cur['pct_fpl']}% FPL) to "
            f"${prop['annual_gross_income']:,.0f} ({prop['pct_fpl']}% FPL) triggers a benefits cliff of "
            f"{_fmt_signed_usd(delta_net)}/yr (EMTR {emtr}%), driven mainly by {shift_str}. "
            f"Ask CT DSS about 12-month HUSKY Transitional Medical Assistance (TMA), pre-tax 401(k)/IRA MAGI "
            f"deductions, and Care 4 Kids 85% SMI redetermination protections."
        )
    elif emtr >= 60.0:
        cls = "callout-amber"
        text = (
            f"Moving from ${cur['annual_gross_income']:,.0f} to ${prop['annual_gross_income']:,.0f} "
            f"adds {_fmt_signed_usd(delta_net)}/yr in net resources, but {emtr}% of the raise is absorbed by "
            f"taxes and benefit reductions ({shift_str}). Ask your caseworker about pre-tax MAGI deductions, "
            f"Covered CT (138%-175% FPL), and SNAP shelter/utility deductions."
        )
    else:
        cls = "callout-teal"
        text = (
            f"At ${prop['annual_gross_income']:,.0f}/yr ({prop['pct_fpl']}% FPL / {prop['pct_smi']}% CT SMI), "
            f"your household gains {_fmt_signed_usd(delta_net)}/yr ({_fmt_signed_usd(cmp['delta_net_monthly'])}/mo) "
            f"in net resources after taxes and program adjustments ({shift_str}). "
            f"Confirm exact reporting deadlines and transition dates with each agency below."
        )
    return {"cls": cls, "text": text}


def _build_agency_checklist(profile: HouseholdProfile, cmp: Dict[str, Any], single_income: bool) -> List[str]:
    cur_map = {pr["key"]: pr for pr in cmp["current"]["programs"]}
    items = [
        "Photo ID + last 4 weeks of pay stubs" + ("" if single_income else " and written raise/offer letter"),
    ]
    if cur_map["snap"]["annual_value"] > 0 or cur_map["ceap"]["annual_value"] > 0:
        items.append("Current lease/mortgage statement and most recent heating or utility bill (CT SUA $1,010/mo)")
    if cur_map["care4kids"]["annual_value"] > 0 or profile.uses_childcare:
        items.append("Childcare provider license/rate sheet and parent work or school schedule")
    if cur_map["husky_health"]["annual_value"] > 0:
        items.append("Recent tax return or pay stub showing pre-tax 401(k)/HSA/IRA deductions for MAGI & TMA review")
    if len(items) < 4:
        items.append("Birth certificates / SSN cards for household members and any recent CT DSS or Access Health CT notices")
    return items[:4]


def render_report_html(
    profile: HouseholdProfile,
    proposed_income: float | None = None,
    scenario_label: str = "Personal Income & Benefits Summary",
) -> str:
    """Render exact 1-page or 2-page agency-ready HTML for WeasyPrint or @media print."""
    prop_inc = profile.annual_gross_income if proposed_income is None else float(proposed_income)
    single_income = abs(prop_inc - profile.annual_gross_income) < 1.0
    cmp = compare_scenarios(profile, prop_inc)
    cur = cmp["current"]
    prop = cmp["proposed"]
    today_str = date.today().strftime("%b %d, %Y")

    prep_name = html.escape(profile.applicant_name.strip()) if profile.applicant_name.strip() else "____________________"
    region_lbl = REGION_LABELS.get(profile.region, "Connecticut")
    loc_str = f"{html.escape(profile.town.strip())}, CT" if profile.town.strip() else region_lbl

    kids_parts = []
    if profile.children_infant_toddler: kids_parts.append(f"{profile.children_infant_toddler} infant/toddler")
    if profile.children_preschool: kids_parts.append(f"{profile.children_preschool} preschool")
    if profile.children_school_age: kids_parts.append(f"{profile.children_school_age} school-age")
    if profile.children_teen: kids_parts.append(f"{profile.children_teen} teen")
    kids_desc = ", ".join(kids_parts) if kids_parts else "No children"
    filing_desc = "Married Filing Jointly" if profile.married_filing_jointly else ("Head of Household" if profile.total_children > 0 else "Single")
    util_desc = UTILITY_SHORT.get(profile.utility_type, "Standard")
    c4k_desc = "Enrolled (85% SMI redeterm)" if profile.care4kids_enrolled else ("Uses childcare (<60% SMI)" if profile.uses_childcare else "No childcare")

    callout = _build_personalized_callout(profile, cmp, single_income)
    chart_b64, chart_mime = build_mini_cliff_chart_b64(profile, prop_inc, single_income=single_income)
    checklist = _build_agency_checklist(profile, cmp, single_income)

    # Build program table rows
    if single_income:
        table_head = """
          <tr>
            <th style="width:38%;">CT Program &amp; Tier</th>
            <th style="width:14%;text-align:right;">Est. Monthly</th>
            <th style="width:14%;text-align:right;">Est. Annual</th>
            <th style="width:14%;text-align:center;">Status</th>
            <th style="width:20%;">CT Agency</th>
          </tr>"""
        rows_html = []
        for pr in cur["programs"]:
            st_lbl, st_cls = STATUS_LABELS.get(pr["status"], ("Review", "pill-off"))
            rows_html.append(f"""
              <tr>
                <td>
                  <div class="prog-name">{html.escape(pr['name'])}</div>
                  <div class="prog-sub">{html.escape(_short_tier(pr['tier_label'], 56))}</div>
                </td>
                <td class="num">${pr['monthly_value']:,.0f}/mo</td>
                <td class="num">${pr['annual_value']:,.0f}/yr</td>
                <td style="text-align:center;"><span class="pill {st_cls}">{st_lbl}</span></td>
                <td class="agency-col">{html.escape(PROGRAM_AGENCIES.get(pr['key'], 'CT Agency'))}</td>
              </tr>""")
    else:
        table_head = """
          <tr>
            <th style="width:37%;">CT Program &amp; Status</th>
            <th style="width:14%;text-align:right;">Current</th>
            <th style="width:14%;text-align:right;">Proposed</th>
            <th style="width:16%;text-align:right;">Net Change</th>
            <th style="width:19%;">CT Agency</th>
          </tr>"""
        rows_html = []
        for c_pr, p_pr in zip(cur["programs"], prop["programs"]):
            st_lbl, st_cls = STATUS_LABELS.get(p_pr["status"], ("Review", "pill-off"))
            d_mo = p_pr["monthly_value"] - c_pr["monthly_value"]
            d_yr = p_pr["annual_value"] - c_pr["annual_value"]
            d_cls = "neg" if d_yr < -0.5 else ("pos" if d_yr > 0.5 else "muted")
            rows_html.append(f"""
              <tr>
                <td>
                  <div class="prog-name">{html.escape(c_pr['name'])} <span class="pill {st_cls}">{st_lbl}</span></div>
                  <div class="prog-sub">{html.escape(_short_tier(p_pr['tier_label'], 56))}</div>
                </td>
                <td class="num">${c_pr['monthly_value']:,.0f}/mo</td>
                <td class="num">${p_pr['monthly_value']:,.0f}/mo</td>
                <td class="num {d_cls}">{_fmt_signed_usd(d_mo)}/mo<div class="prog-sub">{_fmt_signed_usd(d_yr)}/yr</div></td>
                <td class="agency-col">{html.escape(PROGRAM_AGENCIES.get(c_pr['key'], 'CT Agency'))}</td>
              </tr>""")

    # Right summary card (Single-Income vs Raise Comparison)
    if single_income:
        right_card_html = f"""
          <div class="sum-card">
            <div class="card-kicker">Current Eligibility Snapshot</div>
            <div class="kv"><span>Current Gross Income</span><strong class="num">${cur['annual_gross_income']:,.0f}/yr ({cur['pct_fpl']}% FPL)</strong></div>
            <div class="kv"><span>CT State Median Income</span><strong class="num">{cur['pct_smi']}% CT SMI</strong></div>
            <div class="kv"><span>Est. Monthly Benefits</span><strong class="num pos">${cur['total_benefits_monthly']:,.0f}/mo (${cur['total_benefits_annual']:,.0f}/yr)</strong></div>
            <div class="kv"><span>Est. Net Resources</span><strong class="num pos">${cur['net_resources_annual']:,.0f}/yr</strong></div>
          </div>"""
    else:
        net_cls = "neg" if cmp["delta_net_annual"] < 0 else "pos"
        right_card_html = f"""
          <div class="sum-card">
            <div class="card-kicker">Income Change Snapshot</div>
            <div class="kv"><span>Current Gross</span><strong class="num">${cur['annual_gross_income']:,.0f}/yr ({cur['pct_fpl']}% FPL)</strong></div>
            <div class="kv"><span>Proposed Gross</span><strong class="num">${prop['annual_gross_income']:,.0f}/yr ({prop['pct_fpl']}% FPL)</strong></div>
            <div class="kv"><span>Gross Pay Change</span><strong class="num">{_fmt_signed_usd(cmp['delta_gross_annual'])}/yr (EMTR {cmp['effective_marginal_tax_rate_pct']}%)</strong></div>
            <div class="kv"><span>Net Resource Impact</span><strong class="num {net_cls}">{_fmt_signed_usd(cmp['delta_net_annual'])}/yr ({_fmt_signed_usd(cmp['delta_net_monthly'])}/mo)</strong></div>
          </div>"""

    # Optional Page 2: Agency Questions & Talking Points
    page_two_html = ""
    if profile.include_talking_points_page:
        tp = build_agency_talking_points(profile, cmp, target_agency=profile.target_agency)
        if single_income:
            name_intro = f"Hi, my name is {profile.applicant_name.strip()}. " if profile.applicant_name.strip() else "Hi, "
            opening_script = (
                f"{name_intro}I live in {loc_str} with a household of {profile.household_size} "
                f"and current gross income of about ${cur['annual_gross_income']:,.0f}/year "
                f"({cur['pct_fpl']}% FPL / {cur['pct_smi']}% CT SMI). "
                f"I am applying for and reviewing 2026-2027 Connecticut benefits and want to make sure all "
                f"eligible deductions (rent/mortgage, Oct 2026 utility allowance, childcare, and pre-tax payroll items) are applied."
            )
        else:
            opening_script = tp["opening_script"]

        # Cap to max 4 sections and 2 concise questions each so Page 2 strictly fits 1 side!
        sec_blocks = []
        for sec in tp["sections"][:4]:
            q_items = "".join(f"<li>{html.escape(q)}</li>" for q in sec["questions"][:2])
            sec_blocks.append(f"""
              <div class="tp-sec">
                <div class="tp-sec-head">{html.escape(sec['agency'])}</div>
                <ul>{q_items}</ul>
              </div>""")

        qf_prop = f"<span><strong>Proposed:</strong> ${prop['annual_gross_income']:,.0f}/yr ({prop['pct_fpl']}% FPL)</span>" if not single_income else ""
        page_two_html = f"""
        <section class="page-two">
          <div class="top-bar">
            <div>
              <div class="kicker">Liberty Ascent &bull; Page 2 &bull; Agency Conversation Guide</div>
              <h1>Agency Questions &amp; Talking Points</h1>
            </div>
            <div class="meta-right">
              <div><strong>Prepared for:</strong> {prep_name}</div>
              <div><strong>Target Agency:</strong> {html.escape(tp['agency_label'])}</div>
            </div>
          </div>

          <div class="script-box">
            <div class="card-kicker" style="color:#173e35;">20-Second Opening Script</div>
            <p>&ldquo;{html.escape(opening_script)}&rdquo;</p>
          </div>

          <div class="quick-facts">
            <span><strong>Size:</strong> {profile.household_size}</span>
            <span><strong>Current:</strong> ${cur['annual_gross_income']:,.0f}/yr ({cur['pct_fpl']}% FPL)</span>
            {qf_prop}
            <span><strong>CT SMI:</strong> {cur['pct_smi']}%</span>
            <span><strong>Rent/Mtg:</strong> ${profile.monthly_rent_mortgage:,.0f}/mo</span>
          </div>

          <div class="tp-grid">
            {''.join(sec_blocks)}
          </div>

          <div class="notes-box">
            <div class="card-kicker">Caseworker Notes &amp; Next Steps</div>
            <table class="notes-tbl">
              <tr>
                <td style="width:50%;padding-right:10px;"><span class="note-lbl">Caseworker Name &amp; Case #</span><div class="write-line"></div></td>
                <td style="width:50%;padding-left:10px;"><span class="note-lbl">Date &amp; Follow-Up Deadline</span><div class="write-line"></div></td>
              </tr>
              <tr>
                <td colspan="2" style="padding-top:6px;"><span class="note-lbl">Documents Requested / Verification Needed</span><div class="write-line"></div></td>
              </tr>
              <tr>
                <td colspan="2" style="padding-top:6px;"><span class="note-lbl">Agreed Next Steps &amp; Effective Date</span><div class="write-line"></div></td>
              </tr>
            </table>
          </div>

          <div class="contacts-bar">
            <strong>Direct Contact:</strong> {html.escape(tp['agency_label'])} &bull; {html.escape(tp['agency_portal'])} ({html.escape(tp['agency_phone'])}) &bull; Dial 2-1-1 (211ct.org)
          </div>
        </section>"""

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{html.escape(scenario_label)}</title>
<style>
  @page {{ size: letter portrait; margin: 9mm 11mm; }}
  :root {{
    --primary: #102b26;
    --accent: #173e35;
    --gold: #f1c99e;
    --rust: #874725;
    --surface: #f8f7f1;
    --sage: #e8efe7;
    --border: #d6dcd3;
    --text: #203b35;
    --muted: #596c63;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 10.5pt;
    line-height: 1.32;
    color: var(--text);
    background: #ffffff;
  }}
  .num {{ font-variant-numeric: tabular-nums; text-align: right; }}
  .top-bar {{
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    padding: 8px 12px;
    margin-bottom: 9px;
    background: var(--primary);
    color: #ffffff;
    border-bottom: 3px solid var(--gold);
    border-radius: 6px 6px 0 0;
  }}
  .kicker {{
    font-size: 8.2pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--gold);
    margin-bottom: 2px;
  }}
  h1 {{
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 15.5pt;
    font-weight: 700;
    color: #ffffff;
    line-height: 1.15;
  }}
  .meta-right {{
    text-align: right;
    font-size: 8.6pt;
    color: #dce9e1;
    line-height: 1.35;
  }}
  .meta-right strong {{ color: var(--gold); }}
  .sum-strip {{
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    gap: 8px;
    margin-bottom: 8px;
  }}
  .sum-card {{
    background: var(--surface);
    border: 1px solid var(--border);
    border-top: 2.5px solid var(--accent);
    border-radius: 6px;
    padding: 7px 9px;
  }}
  .card-kicker {{
    font-size: 8.4pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--primary);
    margin-bottom: 4px;
  }}
  .kv {{
    display: flex;
    justify-content: space-between;
    gap: 6px;
    font-size: 9.1pt;
    padding: 1.5px 0;
  }}
  .kv span {{ color: var(--muted); }}
  .pos {{ color: #173e35; }}
  .neg {{ color: #874725; }}
  .muted {{ color: var(--muted); }}
  .callout {{
    border-left: 3.5px solid var(--accent);
    border-radius: 0 6px 6px 0;
    padding: 6px 9px;
    margin-bottom: 8px;
    font-size: 9.1pt;
    line-height: 1.3;
  }}
  .callout-teal {{ border-left-color: #173e35; background: #e8efe7; }}
  .callout-amber {{ border-left-color: #b45309; background: #fef9e7; }}
  .callout-red {{ border-left-color: #874725; background: #fdf3ee; }}
  .callout strong {{ color: var(--primary); }}
  table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 10pt;
    margin-bottom: 8px;
  }}
  th {{
    background: var(--primary);
    color: #ffffff;
    text-align: left;
    font-size: 8.5pt;
    font-weight: 700;
    padding: 4.5px 6px;
  }}
  td {{
    padding: 4px 6px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }}
  tr:nth-child(even) td {{ background: var(--surface); }}
  .prog-name {{ font-weight: 700; color: var(--primary); font-size: 9.3pt; }}
  .prog-sub {{ font-size: 8.0pt; color: var(--muted); line-height: 1.2; }}
  .agency-col {{ font-size: 8.5pt; color: var(--text); }}
  .pill {{
    display: inline-block;
    padding: 1px 5px;
    border-radius: 999px;
    font-size: 7.4pt;
    font-weight: 700;
    vertical-align: middle;
  }}
  .pill-ok {{ background: #e8efe7; color: #173e35; }}
  .pill-warn {{ background: #fdf3ee; color: #874725; }}
  .pill-amber {{ background: #fef9e7; color: #a16207; }}
  .pill-off {{ background: #ecefec; color: #596c63; }}
  .bottom-band {{
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 9px;
    align-items: start;
    margin-bottom: 7px;
  }}
  .chart-box {{
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 4px;
    background: #fffefa;
  }}
  .chart-box img {{ width: 100%; height: auto; display: block; }}
  .check-box {{
    background: var(--surface);
    border: 1px solid var(--border);
    border-top: 2.5px solid #c4925c;
    border-radius: 6px;
    padding: 7px 9px;
  }}
  .check-box ul {{
    padding-left: 14px;
    font-size: 8.7pt;
    line-height: 1.3;
  }}
  .check-box li {{ margin-bottom: 3.5px; }}
  .contacts-bar {{
    background: var(--sage);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 4.5px 8px;
    font-size: 8.2pt;
    color: var(--primary);
    text-align: center;
    margin-bottom: 4px;
  }}
  .footer-note {{
    font-size: 7.3pt;
    color: var(--muted);
    line-height: 1.25;
    text-align: center;
  }}
  .page-two {{
    break-before: page;
    page-break-before: always;
  }}
  .script-box {{
    background: var(--sage);
    border-left: 3.5px solid var(--accent);
    border-radius: 0 6px 6px 0;
    padding: 7px 10px;
    margin-bottom: 8px;
    font-size: 9.3pt;
    line-height: 1.34;
  }}
  .quick-facts {{
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 5px 9px;
    font-size: 8.7pt;
    margin-bottom: 9px;
    font-variant-numeric: tabular-nums;
  }}
  .tp-grid {{
    display: grid;
    grid-template-columns: 1fr;
    gap: 7px;
    margin-bottom: 9px;
  }}
  .tp-sec {{
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 9px;
    background: #fffefa;
  }}
  .tp-sec-head {{
    font-size: 9.1pt;
    font-weight: 700;
    color: var(--primary);
    margin-bottom: 3px;
  }}
  .tp-sec ul {{
    padding-left: 15px;
    font-size: 8.8pt;
    line-height: 1.3;
  }}
  .tp-sec li {{ margin-bottom: 2.5px; }}
  .notes-box {{
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 7px 10px;
    margin-bottom: 8px;
  }}
  .notes-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px 12px;
  }}
  .full-span {{ grid-column: 1 / -1; }}
  .note-lbl {{ font-size: 8.2pt; font-weight: 600; color: var(--muted); display: block; }}
  .notes-tbl {{ width: 100%; border-collapse: collapse; margin: 0; }}
  .notes-tbl td {{ border: none !important; background: transparent !important; padding: 2px 0; }}
  .write-line {{ border-bottom: 1pt solid #596c63; height: 15px; width: 100%; }}
</style>
</head>
<body>
  <section class="page-one">
    <div class="top-bar">
      <div>
        <div class="kicker">Liberty Ascent &bull; Connecticut 2026&ndash;2027 Agency Reference Sheet</div>
        <h1>Personal Income &amp; Benefits Summary</h1>
      </div>
      <div class="meta-right">
        <div><strong>Prepared for:</strong> {prep_name}</div>
        <div><strong>Location:</strong> {loc_str} &nbsp;|&nbsp; <strong>Date:</strong> {today_str}</div>
      </div>
    </div>

    <div class="sum-strip">
      <div class="sum-card">
        <div class="card-kicker">Household Profile</div>
        <div class="kv"><span>Household Composition</span><strong>Size {profile.household_size} ({profile.adults} adult{'' if profile.adults == 1 else 's'}, {html.escape(kids_desc)})</strong></div>
        <div class="kv"><span>Tax Filing Status</span><strong>{filing_desc}</strong></div>
        <div class="kv"><span>Housing &amp; Utilities</span><strong>${profile.monthly_rent_mortgage:,.0f}/mo &bull; {util_desc}</strong></div>
        <div class="kv"><span>Childcare Status</span><strong>{c4k_desc}</strong></div>
      </div>
      {right_card_html}
    </div>

    <div class="callout {callout['cls']}">
      <strong>What This Means for Your Household:</strong> {html.escape(callout['text'])}
    </div>

    <table>
      <thead>{table_head}</thead>
      <tbody>{''.join(rows_html)}</tbody>
    </table>

    <div class="bottom-band">
      <div class="chart-box">
        <img src="data:{chart_mime};base64,{chart_b64}" alt="Connecticut Benefits Cliff Curve">
      </div>
      <div class="check-box">
        <div class="card-kicker">Bring to Your Agency Visit</div>
        <ul>{''.join(f'<li>{html.escape(item)}</li>' for item in checklist)}</ul>
      </div>
    </div>

    <div class="contacts-bar">
      <strong>Key CT Portals:</strong> MyDSS.ct.gov (1-855-626-6632) &bull; AccessHealthCT.com (1-855-805-4325) &bull; CTCare4Kids.com (1-888-214-5437) &bull; 211ct.org (Dial 2-1-1)
    </div>
    <div class="footer-note">
      Sources: 2026 HHS FPL, CT DSS HUSKY (eff. Mar 1, 2026), CT SNAP FY 2027 COLA &amp; Oct 2026 Utility Allowances, 2026&ndash;2027 CT SMI, FFY 2027 CEAP, 2026&ndash;2027 WIC, TY 2026 Federal &amp; CT EITC. Planning estimate only; official agencies determine final eligibility.
    </div>
  </section>
  {page_two_html}
</body>
</html>"""


def generate_pdf_bytes(
    profile: HouseholdProfile,
    proposed_income: float | None = None,
    scenario_label: str = "Personal Income & Benefits Summary",
) -> bytes:
    """Compile the 1-page or 2-page agency report HTML to PDF bytes using WeasyPrint."""
    import weasyprint
    html_str = render_report_html(profile, proposed_income=proposed_income, scenario_label=scenario_label)
    return weasyprint.HTML(string=html_str).write_pdf()
