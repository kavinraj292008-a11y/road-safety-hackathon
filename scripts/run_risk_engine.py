#!/usr/bin/env python3
"""Run the RoadRisk AI intervention engine on the processed tables.
Inputs : data/processed/{accidents,blackspots,heavy_vehicles}/ ; optional data/processed/infrastructure/district_infrastructure_indicators.csv
Outputs: data/processed/risk_engine/  district_priority.csv, district_explanations.json, blackspot_priority.csv, state_programmes.json, engine_run_report.json"""
import sys, json, pathlib, numpy as np, pandas as pd
ROOT = pathlib.Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT/"backend"))
from app.analytics import risk_engine as E
P = ROOT/"data/processed"; OUT = P/"risk_engine"; OUT.mkdir(parents=True, exist_ok=True)
cfg = json.load(open(ROOT/"backend/app/analytics/risk_config.json"))
acc = pd.read_csv(P/"accidents/tn_district_accidents_comparable.csv")
spots = pd.read_csv(P/"blackspots/blackspots_nh_morth_2015_annexure.csv"); police = pd.read_csv(P/"blackspots/blackspots_tn_2011_police_list.csv")
extra = pd.read_csv(P/"blackspots/blackspots_nh_additional_2014.csv")
ip = P/"infrastructure/district_infrastructure_indicators.csv"; infra = pd.read_csv(ip) if ip.exists() else None
hv = pd.read_csv(P/"heavy_vehicles/tn_heavy_vehicle_indicators.csv"); vt = pd.read_csv(P/"heavy_vehicles/tn_accidents_deaths_by_vehicle_type_2022_2023.csv")
def h(ind, geo="Tamil Nadu"): return float(hv[(hv.year == 2025) & (hv.geography == geo) & (hv.indicator == ind)].share_of_all_deaths_pct.iloc[0])
ctx = {"truck_pct": h("deaths_where_truck_lorry_was_impacting_vehicle"), "bus_pct": h("deaths_where_bus_was_impacting_vehicle")}

tm = P/"tn_monthly_2025"
recent = pd.read_csv(tm/"district_H1_2023_2024_2025.csv").groupby("map_unit")[["deaths_jan_jun_2023","deaths_jan_jun_2024","deaths_jan_jun_2025"]].sum()
hot = pd.read_csv(tm/"district_hotspots_rsf_2023.csv").groupby("map_unit")[["hotspots_total","hotspots_funded_by_RSF","rsf_amount_rs"]].sum()
hel = pd.read_csv(tm/"district_helmet_nonwearing_deaths_jan_jun_2025.csv").groupby("map_unit").total_jan_jun_2025.sum()
state_helmet = float(hel.sum() / recent.deaths_jan_jun_2025.sum()); ctx["hotspot_funded_pct"] = float(hot.hotspots_funded_by_RSF.sum() / hot.hotspots_total.sum() * 100)
t = E.district_table(acc, spots, infra, cfg, recent, hot, hel)
sc = E.dimension_scores(t); w = {k: v["weight"] for k, v in cfg["dimensions"].items()}
t["priority_score"], avail = E.composite(sc, w); t = t.join(sc.add_suffix("_pctl"))
t["dimensions_used"] = avail.apply(lambda r: ", ".join(k for k, v in r.items() if v), axis=1)
t["priority_rank"] = t.priority_score.rank(ascending=False, method="min").astype(int)
t["priority_band"] = np.where(t.priority_rank <= cfg["bands"]["High"], "High", np.where(t.priority_rank <= cfg["bands"]["Medium"], "Medium", "Lower"))
t = t.join(E.confidence(t, cfg, infra is not None))
sens, rmin, rmax = E.sensitivity(sc, cfg); t["rank_min"], t["rank_max"] = rmin, rmax
spotD = E.spot_table(spots, police, extra, cfg)
hi_a = np.nan   # access rule now uses a fixed threshold (config rules_infra.access_gap_min_pct)
hi_c = t.major_road_km_per_100km2.quantile(cfg["rules_infra"]["corridor_exposure_high_percentile"]/100) if infra is not None else np.nan
t = t.sort_values("priority_rank"); expl = []
for d, r in t.iterrows():
    r = r.copy(); r.name = d
    acts = E.recommend_district(r, spotD, ctx, cfg, infra is not None, hi_a, hi_c, extra, state_helmet)
    expl.append({"district": d, "dtcode": None if pd.isna(r.dtcode) else int(r.dtcode), "priority_rank": int(r.priority_rank), "priority_score": round(r.priority_score, 1), "priority_band": r.priority_band,
                 "rank_range_across_weightings": [int(r.rank_min), int(r.rank_max)], "confidence": {"level": r.confidence_level, "score": r.confidence_score, "notes": r.confidence_notes},
                 "dimension_percentiles": {k: (None if pd.isna(r[k+"_pctl"]) else round(r[k+"_pctl"], 1)) for k in cfg["dimensions"]},
                 "evidence": {"deaths_2021_2022_2023": [int(r.deaths_2021), int(r.deaths_2022), int(r.deaths_2023)], "accidents_2021_2022_2023": [int(r.accidents_2021), int(r.accidents_2022), int(r.accidents_2023)],
                              "deaths_per_100_accidents_pooled": round(r.rate_per_100, 2), "rate_95_interval": [round(r.rate_ci_low, 2), round(r.rate_ci_high, 2)], "severity_vs_state": r.severity_vs_state,
                              "blackspots": {"count_in_legacy_district": int(r.blackspot_count), "fatalities_in_legacy_district_2011_13": int(r.blackspot_fatalities_group), "fatalities_used_for_score": int(r.blackspot_fatalities_2011_13), "allocated_pro_rata": bool(r.blackspot_allocated), "legacy_district": r.legacy_group}},
                 "explanation": E.explain(r, acts, int(r.priority_rank), len(t)), "recommendations": acts})
json.dump(expl, open(OUT/"district_explanations.json", "w"), indent=1, default=str)
cols = ["priority_rank","priority_score","priority_band","rank_min","rank_max","confidence_level","confidence_score","dimensions_used","mean_annual_deaths","accidents_pooled","deaths_pooled","rate_per_100","rate_ci_low","rate_ci_high",
        "severity_vs_state","trend_recent_pct","trend_pct_deaths_2021_2023","reporting_break_years","blackspot_count","blackspot_fatalities_group","blackspot_fatalities_2011_13","blackspot_allocated","blackspot_attribution_ambiguous","hotspots_total","hotspots_funded","helmet_deaths_h1_2025","helmet_share_pct","legacy_group","access_gap_pct","major_road_km_per_100km2",
        "fatality_burden_pctl","severity_rate_pctl","hazard_locations_pctl","trend_pctl","emergency_access_gap_pctl","confidence_notes"]
t[cols].round(2).to_csv(OUT/"district_priority.csv"); spotD.to_csv(OUT/"blackspot_priority.csv", index=False)
b = vt[(vt.year == 2023)].set_index("vehicle_type")
prog = [{"programme": "Protect pedestrians, cyclists and two-wheeler riders on routes shared with trucks and buses", "scope": "Statewide (no district-level heavy-vehicle data)", "evidence_level": "Documented",
         "evidence": "In 2025, 83.3% of Tamil Nadu deaths with a truck/lorry as the impacting vehicle and 81.3% with a bus were pedestrians, cyclists or two-wheeler riders (India: 62.3% and 61.6%).", "source": "MoRTH Road Accidents in India 2025, Annexure 29(a)-(i)"},
        {"programme": "Truck/lorry safety: driver training and enforcement", "scope": "Statewide", "evidence_level": "Documented",
         "evidence": f"2023: {int(b.loc['Truck / Lorry','accidents'])} accidents (+20.5% vs 2022) and {int(b.loc['Truck / Lorry','deaths'])} deaths (+19.9%); {b.loc['Truck / Lorry','deaths_per_100_accidents']} deaths per 100 accidents vs {b.loc['TOTAL','deaths_per_100_accidents']} for all vehicles.", "source": "TN Road Accident Analysis 2023 (F), Table-12, p.19 (SCRB)"},
        {"programme": "Government bus safety review", "scope": "Statewide", "evidence_level": "Documented",
         "evidence": f"2023: {b.loc['Bus - Government','deaths_per_100_accidents']} deaths per 100 accidents for government buses vs {b.loc['Bus - Private','deaths_per_100_accidents']} for private buses.", "source": "TN Road Accident Analysis 2023 (F), Table-12, p.19"},
        {"programme": "Two-wheeler helmet enforcement", "scope": "Statewide", "evidence_level": "Documented",
         "evidence": f"Two-wheelers account for {b.loc['Two wheelers','share_of_deaths_pct']}% of deaths (2023). The report states these fatalities are due to non-wearing of helmets.", "source": "TN Road Accident Analysis 2023 (F), pp.1 and 20"}]
json.dump(prog, open(OUT/"state_programmes.json", "w"), indent=1)
rep = {"engine_version": cfg["version"], "districts_ranked": len(t), "infrastructure_indicators_loaded": infra is not None, "dimensions_weights": w,
       "dimension_data_available": {k: int(sc[k].notna().sum()) for k in sc}, "sensitivity_vs_default_weights": sens,
       "spots_scored": len(spotD), "spots_with_documented_causes_or_treatments": int((spotD.evidence_level != "Location and fatalities only").sum()),
       "rank_range_widest": t.assign(rr=t.rank_max-t.rank_min).rr.nlargest(5).to_dict(),
       "warnings": ([] if infra is not None else ["Emergency-access dimension NOT scored: district_infrastructure_indicators.csv not found. Weights re-scaled over the other four dimensions."])}
json.dump(rep, open(OUT/"engine_run_report.json", "w"), indent=1, default=str)
print(json.dumps(rep, indent=1, default=str))
print(t[["priority_rank","priority_score","priority_band","rank_min","rank_max","confidence_level","mean_annual_deaths","rate_per_100","severity_vs_state","blackspot_fatalities_2011_13"]].head(12).round(1).to_string())
