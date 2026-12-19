"""RoadRisk AI - explainable intervention engine (Module 5). Pure functions: no files, no web framework.

Two separate parts:
  1. district_priority(): relative priority ranking of the 37 map units (weighted percentile scores).
  2. recommend_*(): rule-based intervention suggestions, each labelled with an evidence level:
        Documented  = stated in an official source text for that location
        Indicated   = a statistical pattern in official data points to it
        Hypothesis  = plausible but no direct evidence in our data; local data needed first
Nothing is emitted without an evidence level, a source and a confidence rating."""
import re, math
import numpy as np, pandas as pd

CATS = ["Road engineering", "Junction redesign", "Signage and lighting", "Speed management",
        "Driver fatigue prevention", "Heavy-vehicle safety training", "Enforcement", "Emergency care access"]

# ---------------------------------------------------------------- statistics
def byar_ci(d, z=1.96):
    """Approximate exact Poisson interval for a count d (Byar). Returns (low, high)."""
    d = float(d)
    lo = 0.0 if d == 0 else d * (1 - 1/(9*d) - z/(3*math.sqrt(d)))**3
    hi = (d+1) * (1 - 1/(9*(d+1)) + z/(3*math.sqrt(d+1)))**3
    return lo, hi

def pct_rank(s):
    return s.rank(pct=True, method="average") * 100

# ---------------------------------------------------------------- district table
def wilson_low(x, n, z=1.96):
    if n <= 0: return np.nan
    p = x / n; d = 1 + z*z/n
    return ((p + z*z/(2*n)) - z*math.sqrt(p*(1-p)/n + z*z/(4*n*n))) / d

def district_table(acc, spots, infra, cfg, recent=None, hotspots=None, helmet=None):
    """acc: comparable district-year table; spots: MoRTH annexure; infra: optional district indicators (or None)."""
    g = {}
    for y in (2021, 2022, 2023):
        a = acc[acc.year == y].set_index("district")
        g[f"accidents_{y}"], g[f"deaths_{y}"] = a.accidents, a.deaths
    t = pd.DataFrame(g); t["dtcode"] = acc.drop_duplicates("district").set_index("district").dtcode
    t["accidents_pooled"] = t[[f"accidents_{y}" for y in (2021, 2022, 2023)]].sum(axis=1)
    t["deaths_pooled"] = t[[f"deaths_{y}" for y in (2021, 2022, 2023)]].sum(axis=1)
    t["mean_annual_deaths"] = (t.deaths_pooled / 3).round(1)
    t["rate_per_100"] = t.deaths_pooled / t.accidents_pooled * 100
    state_rate = t.deaths_pooled.sum() / t.accidents_pooled.sum() * 100
    z = cfg["severity_test"]["z"]
    ci = t.apply(lambda r: byar_ci(r.deaths_pooled, z), axis=1)
    t["rate_ci_low"] = [c[0] / r * 100 for c, r in zip(ci, t.accidents_pooled)]
    t["rate_ci_high"] = [c[1] / r * 100 for c, r in zip(ci, t.accidents_pooled)]
    t["severity_vs_state"] = np.where(t.rate_ci_low > state_rate, "above state average beyond chance",
                              np.where(t.rate_ci_high < state_rate, "below state average beyond chance", "not distinguishable from state average"))
    t["state_rate_per_100"] = state_rate
    # reporting breaks
    rb = cfg["reporting_break_rule"]
    brk = acc[(acc.accidents_yoy_pct.abs() > rb["abs_yoy_accidents_pct_above"]) & (acc.accidents > rb["min_accidents"])]
    t["reporting_break_years"] = brk.groupby("district").year.apply(lambda s: ",".join(map(str, sorted(s))))
    t["reporting_break_years"] = t.reporting_break_years.fillna("")
    t["trend_pct_deaths_2021_2023"] = ((t.deaths_2023 / t.deaths_2021 - 1) * 100).round(1)
    t["trend_valid"] = t.trend_pct_deaths_2021_2023.where(t.reporting_break_years == "")
    # black spots (legacy group)
    grp = cfg["legacy_district_groups"]; amb = set(cfg["ambiguous_legacy_parents"])
    t["legacy_group"] = [grp.get(d, d.replace(" (incl. Mayiladuthurai)", "")) for d in t.index]
    gf = spots.groupby("district_boundary_name").total_fatalities.sum(); gn = spots.groupby("district_boundary_name").size()
    gh = spots[spots.priority_tier <= 2].groupby("district_boundary_name").size()
    t["blackspot_fatalities_group"] = t.legacy_group.map(gf).fillna(0).astype(int)
    members = t.groupby("legacy_group").deaths_pooled.transform("size"); gdeaths = t.groupby("legacy_group").deaths_pooled.transform("sum")
    t["blackspot_allocated"] = t.legacy_group.isin(amb) & (members > 1) & (t.blackspot_fatalities_group > 0)
    # members of a split legacy district share its fatalities pro rata to current deaths (ASSUMPTION, so the group total is not double counted)
    t["blackspot_fatalities_2011_13"] = np.where(t.blackspot_allocated, (t.blackspot_fatalities_group * t.deaths_pooled / gdeaths).round(0), t.blackspot_fatalities_group).astype(int)
    t["blackspot_count"] = t.legacy_group.map(gn).fillna(0).astype(int)
    t["blackspot_tier1_2_count"] = t.legacy_group.map(gh).fillna(0).astype(int)
    t["blackspot_attribution_ambiguous"] = t.legacy_group.isin(amb) & (t.blackspot_count > 0)
    for c in ("trend_recent_pct","deaths_h1_2023","deaths_h1_2024","deaths_h1_2025","hotspots_total","hotspots_funded","rsf_amount_rs","helmet_deaths_h1_2025","helmet_share_pct","helmet_lower_pct"): t[c] = np.nan
    if recent is not None:
        for y in (2023, 2024, 2025): t[f"deaths_h1_{y}"] = recent[f"deaths_jan_jun_{y}"].reindex(t.index)
        t["trend_recent_pct"] = ((t.deaths_h1_2025 / t.deaths_h1_2023 - 1) * 100).round(1)
    if hotspots is not None:
        t["hotspots_total"] = hotspots["hotspots_total"].reindex(t.index); t["hotspots_funded"] = hotspots["hotspots_funded_by_RSF"].reindex(t.index); t["rsf_amount_rs"] = hotspots["rsf_amount_rs"].reindex(t.index)
    if helmet is not None and recent is not None:
        t["helmet_deaths_h1_2025"] = helmet.reindex(t.index); t["helmet_share_pct"] = t.helmet_deaths_h1_2025 / t.deaths_h1_2025 * 100
        t["helmet_lower_pct"] = [wilson_low(x, n, cfg["rules_helmet"]["z"]) * 100 if pd.notna(x) else np.nan for x, n in zip(t.helmet_deaths_h1_2025, t.deaths_h1_2025)]
    # optional infrastructure indicators
    t["access_gap_pct"] = np.nan; t["major_road_km_per_100km2"] = np.nan
    if infra is not None:
        inf = infra.set_index("district")
        t["access_gap_pct"] = inf["pct_major_road_gt10km_from_hospital"].reindex(t.index)
        t["major_road_km_per_100km2"] = inf["major_road_km_per_100km2"].reindex(t.index)
    return t

# ---------------------------------------------------------------- scoring
DIMS = {"fatality_burden": "mean_annual_deaths", "severity_rate": "rate_per_100", "hazard_locations": None,
        "trend": "trend_recent_pct", "emergency_access_gap": "access_gap_pct"}

def dimension_scores(t):
    out = {k: pct_rank(t[c].astype(float)) for k, c in DIMS.items() if c}
    out["hazard_locations"] = pd.concat([pct_rank(t.blackspot_fatalities_2011_13.astype(float)), pct_rank(t.hotspots_total.astype(float))], axis=1).mean(axis=1, skipna=True)
    return pd.DataFrame(out, index=t.index)[list(DIMS)]

def composite(scores, weights):
    w = pd.Series(weights, dtype=float)
    w = w[[k for k in w.index if k in scores.columns]]
    avail = scores[w.index].notna() & (scores[w.index].notna().sum() > 0)
    num = (scores[w.index].fillna(0) * w).sum(axis=1)
    den = (avail * w).sum(axis=1).replace(0, np.nan)
    return num / den, avail

def confidence(t, cfg, infra_present):
    p = cfg["confidence"]["penalties"]; out, why = [], []
    for d, r in t.iterrows():
        s, w = cfg["confidence"]["start"], []
        if r.accidents_pooled < 800: s -= p["pooled_accidents_below_800"]; w.append(f"small accident base ({int(r.accidents_pooled)} in 3 years)")
        elif r.accidents_pooled < 1500: s -= p["pooled_accidents_below_1500"]; w.append(f"modest accident base ({int(r.accidents_pooled)} in 3 years)")
        if r.reporting_break_years: s -= p["reporting_break_flagged"]; w.append(f"possible reporting break in {r.reporting_break_years}: 2021-22 figures used in burden and severity may not be comparable")
        if r.blackspot_attribution_ambiguous: s -= p["black_spot_attribution_ambiguous"]; w.append("black spots recorded under a district that was later split")
        if not infra_present: s -= p["infrastructure_indicators_missing"]; w.append("infrastructure/access indicators not loaded")
        lv = cfg["confidence"]["levels"]
        out.append((round(s, 2), "High" if s >= lv["High"] else "Medium" if s >= lv["Medium"] else "Low")); why.append("; ".join(w))
    return pd.DataFrame(out, index=t.index, columns=["confidence_score", "confidence_level"]).assign(confidence_notes=why)

def sensitivity(scores, cfg):
    base_w = {k: v["weight"] for k, v in cfg["dimensions"].items()}
    base, _ = composite(scores, base_w); res = {}; ranks = {"default": base.rank(ascending=False, method="min")}
    top = set(base.nlargest(10).index)
    for name, w in cfg["sensitivity_scenarios"].items():
        c, _ = composite(scores, w); ranks[name] = c.rank(ascending=False, method="min")
        res[name] = {"spearman_vs_default": round(float(base.corr(c, method="spearman")), 3), "top10_overlap_with_default": len(top & set(c.nlargest(10).index))}
    R = pd.DataFrame(ranks)
    return res, R.min(axis=1).astype(int), R.max(axis=1).astype(int)

# ---------------------------------------------------------------- text -> intervention categories
def classify(text, taxonomy):
    t = (text or "").lower(); hits = {}
    for cat, pats in taxonomy.items():
        m = [re.search(p, t).group(0) for p in pats if re.search(p, t)]
        if m: hits[cat] = sorted(set(m))
    return hits

def spot_table(spots, police, extra, cfg):
    """One row per documented black spot (102). Official MoRTH tier is kept; engine adds persistence + documented causes/treatments."""
    tax = cfg["intervention_taxonomy"]; P = police.fillna("").set_index("linked_morth_code")
    rows = []
    for _, s in spots.iterrows():
        yrs = [y for y in ("fatalities_2011", "fatalities_2012", "fatalities_2013") if pd.notna(s[y]) and s[y] > 0]
        r = {"black_spot_code": s.black_spot_code, "location_text": s.location_text, "nh_no_legacy": s.nh_no_legacy,
             "district_2013": s.district_boundary_name, "total_fatalities_2011_13": int(s.total_fatalities), "morth_priority_tier": int(s.priority_tier),
             "years_with_fatalities": len(yrs), "persistent_multi_year": len(yrs) >= 2, "current_district_ambiguous": bool(s.current_district_ambiguous)}
        cats, basis = {}, {}
        if s.black_spot_code in P.index:
            p = P.loc[s.black_spot_code]
            for c, m in classify(p.reasons_reported, tax).items(): cats[c] = m; basis[c] = "documented cause"
            for c, m in classify(p.treatment_suggested, tax).items(): cats[c] = sorted(set(cats.get(c, []) + m)); basis[c] = "documented treatment" if c not in basis else "documented cause and treatment"
            r["documented_causes"] = p.reasons_reported; r["documented_treatments"] = p.treatment_suggested
            r["evidence_level"] = "Documented (2011 police list)" if cats else "Location and fatalities only"
        else:
            r["documented_causes"] = r["documented_treatments"] = ""; r["evidence_level"] = "Location and fatalities only"
        r["suggested_categories"] = "; ".join(sorted(cats)) if cats else "Detailed road-safety audit to establish causes (no cause data in source)"
        r["category_basis"] = "; ".join(f"{c}: {basis[c]} [{', '.join(cats[c])}]" for c in sorted(cats))
        r["confidence"] = "Low" if s.current_district_ambiguous else "Medium"
        r["status"] = "Historical (fatality data to 2013). Verify against current data before acting."
        rows.append(r)
    D = pd.DataFrame(rows)
    D["engine_rank"] = D.sort_values(["morth_priority_tier", "total_fatalities_2011_13", "years_with_fatalities"], ascending=[True, False, False]).reset_index().reset_index().set_index("index")["level_0"].reindex(D.index) + 1
    return D.sort_values("engine_rank")

# ---------------------------------------------------------------- district recommendations
def recommend_district(r, spotD, state_ctx, cfg, infra_present, hi_access, hi_corridor, extra=None, state_helmet=None):
    acts = []
    grp = spotD[spotD.district_2013 == r.legacy_group]
    if len(grp):
        counts = {}
        for _, s in grp.iterrows():
            for c in [x.split(":")[0] for x in s.category_basis.split("; ") if x]: counts[c] = counts.get(c, 0) + 1
        doc = int((grp.evidence_level != "Location and fatalities only").sum())
        top = ", ".join(f"{c} ({n} of {doc})" for c, n in sorted(counts.items(), key=lambda x: -x[1])) if counts else "none documented"
        ex = extra[extra.district_boundary_name == r.legacy_group] if extra is not None else []
        ex_txt = f" Plus {len(ex)} additional spot(s) listed from 2014 fatalities ({int(ex.fatalities_2014.sum())} fatalities)." if len(ex) else ""
        acts.append({"intervention": "Road-safety audit and treatment of documented NH black spots", "categories": sorted(counts) or ["Detailed audit"],
                     "evidence_level": "Documented" if counts else "Indicated",
                     "evidence": f"{len(grp)} MoRTH-listed spots in {r.legacy_group} (2011-13) with {int(grp.total_fatalities_2011_13.sum())} fatalities; documented causes/treatments for {doc} of them: {top}.{ex_txt}",
                     "source": "MoRTH OM 08-Oct-2015 Annexure I; TN police list 2011",
                     "confidence": "Low" if r.blackspot_attribution_ambiguous else "Medium",
                     "caveat": "Data are 13+ years old and have no coordinates; confirm each spot is still hazardous (e-DAR) before funding."
                                + (" Recorded under a district that was later split: exact current district unknown." if r.blackspot_attribution_ambiguous else "")})
    if r.severity_vs_state.startswith("above"):
        acts.append({"intervention": "Severity review: speed management and enforcement", "categories": ["Speed management", "Enforcement"], "evidence_level": "Indicated (problem) / Hypothesis (cause)",
                     "evidence": f"{r.rate_per_100:.1f} deaths per 100 accidents (95% interval {r.rate_ci_low:.1f}-{r.rate_ci_high:.1f}) vs state {r.state_rate_per_100:.1f}: higher than the state average beyond chance.",
                     "source": "TN district accident table 2021-23 (matches MoRTH 2021 and TN report 2023)", "confidence": r.confidence_level,
                     "caveat": "The data show crashes are unusually deadly here, not why. Crash-cause data (FIR/e-DAR) are needed before choosing speed or enforcement measures."})
    if infra_present and r.severity_vs_state.startswith("above") and pd.notna(r.access_gap_pct) and r.access_gap_pct >= cfg["rules_infra"]["access_gap_min_pct"]:
        acts.append({"intervention": "Emergency-care access improvement (trauma care / ambulance positioning)", "categories": ["Emergency care access"], "evidence_level": "Indicated",
                     "evidence": f"{r.access_gap_pct:.0f}% of major-road length is more than 10 km from any mapped hospital (rule threshold {cfg['rules_infra']['access_gap_min_pct']}%) and severity is above the state average.",
                     "source": "OpenStreetMap hospitals and roads", "confidence": "Low",
                     "caveat": "Straight-line distance to any mapped hospital, not travel time or trauma capability; only about 3% of hospitals carry an emergency tag."})
    if infra_present and pd.notna(r.major_road_km_per_100km2) and r.major_road_km_per_100km2 >= hi_corridor and r.severity_vs_state.startswith("above"):
        acts.append({"intervention": "Corridor-focused heavy-vehicle enforcement and driver training", "categories": ["Heavy-vehicle safety training", "Enforcement"], "evidence_level": "Hypothesis",
                     "evidence": f"Dense major-road network ({r.major_road_km_per_100km2:.1f} km per 100 km2, top quartile) plus above-average severity. Statewide, trucks/lorries were the impacting vehicle in {state_ctx['truck_pct']:.1f}% of deaths in 2025.",
                     "source": "OpenStreetMap roads; MoRTH 2025 Annexure 29", "confidence": "Low",
                     "caveat": "No district-level heavy-vehicle crash or traffic-count data exists. Road density is only a proxy for heavy-vehicle exposure."})
    hb = cfg["rules_hotspots"]
    if pd.notna(r.hotspots_total) and r.hotspots_total > 0:
        unf = int(r.hotspots_total - r.hotspots_funded); fp = r.hotspots_funded / r.hotspots_total * 100
        if unf >= hb["min_unfunded"] and fp <= hb["max_funded_pct"]:
            acts.append({"intervention": "Allocate Road Safety Fund money to the unfunded field-survey hotspots", "categories": ["Road engineering"], "evidence_level": "Documented",
                         "evidence": f"{int(r.hotspots_total)} hotspots identified in the 2023 field surveys, " + ("none funded" if r.hotspots_funded == 0 else f"only {int(r.hotspots_funded)} funded") + f" ({fp:.0f}%; state {state_ctx.get('hotspot_funded_pct', float('nan')):.0f}%); {unf} unfunded.",
                         "source": "TN Road Accident Analysis June 2025 (Provisional), Table-6", "confidence": "Medium",
                         "caveat": "Survey criteria are not stated and counts partly reflect survey effort; some hotspots may have been funded after 2023. Check the current list before allocating."})
    if state_helmet is not None and pd.notna(r.helmet_lower_pct) and r.helmet_lower_pct > state_helmet * 100:
        acts.append({"intervention": "Two-wheeler helmet enforcement", "categories": ["Enforcement"], "evidence_level": "Documented",
                     "evidence": f"{int(r.helmet_deaths_h1_2025)} of {int(r.deaths_h1_2025)} deaths ({r.helmet_share_pct:.1f}%) in Jan-Jun 2025 were due to not wearing a helmet, above the state share of {state_helmet*100:.1f}% beyond chance (95% lower bound {r.helmet_lower_pct:.1f}%).",
                     "source": "TN Road Accident Analysis June 2025 (Provisional), Tables 14 and I", "confidence": "Medium" if r.confidence_level == "High" else r.confidence_level,
                     "caveat": "Provisional six-month data; counts only deaths the report attributes to non-wearing of helmets."})
    if not acts:
        acts.append({"intervention": "No district-specific intervention supported by current evidence", "categories": [], "evidence_level": "n/a",
                     "evidence": ("No documented NH black spots in this district's records" if r.blackspot_count == 0 else "Documented black spots exist but no category is supported") + f"; severity is {r.severity_vs_state}.", "source": "-", "confidence": r.confidence_level,
                     "caveat": "Absence of evidence is not evidence of safety; statewide measures still apply."})
    return acts

def explain(r, acts, rank, n):
    dims = [("fatality burden", r.fatality_burden_pctl, f"{r.mean_annual_deaths:.0f} deaths per year on average (2021-23)"),
            ("crash severity", r.severity_rate_pctl, f"{r.rate_per_100:.1f} deaths per 100 accidents (state {r.state_rate_per_100:.1f}; {r.severity_vs_state})"),
            ("documented hazard locations", r.hazard_locations_pctl, f"{r.blackspot_count} MoRTH black spot(s) with {r.blackspot_fatalities_group} fatalities in 2011-13 in the legacy {r.legacy_group} district"
              + (f" ({r.blackspot_fatalities_2011_13} allocated here pro rata to current deaths, an assumption)" if r.blackspot_allocated else "")
              + (f"; {int(r.hotspots_total)} field-survey hotspots in 2023, {int(r.hotspots_funded)} funded" if pd.notna(r.hotspots_total) else "")),
            ("recent trend", r.trend_pctl, f"deaths {r.trend_recent_pct:+.0f}% Jan-Jun 2025 vs Jan-Jun 2023 (provisional)"),
            ("emergency-care access gap", r.emergency_access_gap_pctl, f"{r.access_gap_pct:.0f}% of major-road length >10 km from a mapped hospital")]
    used = [d for d in dims if pd.notna(d[1])]; used.sort(key=lambda d: -d[1])
    drivers = "; ".join(f"{n_} (percentile {p:.0f}: {txt})" for n_, p, txt in used[:3])
    skipped = [d[0] for d in dims if pd.isna(d[1])]
    s = f"Ranked {rank} of {n} (score {r.priority_score:.1f}; rank range across alternative weightings {r.rank_min}-{r.rank_max}; {r.priority_band} priority band, relative within Tamil Nadu). Main drivers: {drivers}."
    if skipped: s += f" Not used for this district: {', '.join(skipped)} (data unavailable or unreliable)."
    s += f" Confidence: {r.confidence_level}" + (f" (notes: {r.confidence_notes})." if r.confidence_notes else ".")
    s += " This is a relative priority ranking, not a prediction of crash probability."
    return s
