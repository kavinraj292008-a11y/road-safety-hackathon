"""Read-only data access for the API. Everything comes from the processed, validated files; nothing is typed in by hand."""
import json, re, pathlib, functools
import numpy as np, pandas as pd
ROOT = pathlib.Path(__file__).resolve().parents[2]
P = ROOT / "data/processed"; WEB = ROOT / "data/web"; REF = ROOT / "data/reference"
UNIT = lambda d: "Nagapattinam (incl. Mayiladuthurai)" if d in ("Nagapattinam", "Mayiladuthurai") else d
slug = lambda s: re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")
def records(df): return json.loads(df.to_json(orient="records"))            # NaN -> null
def clean(x):
    if isinstance(x, dict): return {k: clean(v) for k, v in x.items()}
    if isinstance(x, list): return [clean(v) for v in x]
    if isinstance(x, (np.floating, float)): return None if pd.isna(x) else float(x)
    if isinstance(x, np.integer): return int(x)
    return x
REQUIRED = {"risk_engine/district_priority.csv": "engine ranking", "risk_engine/district_explanations.json": "explanations",
            "risk_engine/blackspot_priority.csv": "black spots", "risk_engine/state_programmes.json": "statewide programmes",
            "accidents/tn_district_accidents_comparable.csv": "district accidents", "heavy_vehicles/tn_accidents_deaths_by_vehicle_type_2022_2023.csv": "vehicle types",
            "tn_monthly_2025/district_H1_2023_2024_2025.csv": "recent district data", "infrastructure/district_infrastructure_indicators.csv": "infrastructure indicators",
            "../geospatial/tn_districts.geojson": "district boundaries"}
OPTIONAL_LAYERS = {"hospitals": "Hospitals (all mapped, OSM)", "fuel": "Fuel stations (OSM)", "rest_areas": "Rest areas (OSM)", "major_roads": "Motorway / trunk / primary roads (OSM)"}

def file_status(): return {k: (P / k).exists() for k in REQUIRED}
def layers_available(): return [k for k in OPTIONAL_LAYERS if (WEB / f"{k}.geojson").exists()]

@functools.lru_cache(maxsize=1)
def store():
    S = {}
    pr = pd.read_csv(P / "risk_engine/district_priority.csv", dtype={"reporting_break_years": str}); pr["reporting_break_years"] = pr.reporting_break_years.fillna(""); pr["district_id"] = pr.district.map(slug); S["priority"] = pr
    ac = pd.read_csv(P / "accidents/tn_district_accidents_comparable.csv"); S["acc"] = ac
    a23 = ac[ac.year == 2023].set_index("district"); pr["accidents_2023"] = pr.district.map(a23.accidents); pr["deaths_2023"] = pr.district.map(a23.deaths)
    S["explain"] = {e["district"]: e for e in json.load(open(P / "risk_engine/district_explanations.json"))}
    S["programmes"] = json.load(open(P / "risk_engine/state_programmes.json")); S["engine_report"] = json.load(open(P / "risk_engine/engine_run_report.json"))
    S["spots"] = pd.read_csv(P / "risk_engine/blackspot_priority.csv"); S["extra_spots"] = pd.read_csv(P / "blackspots/blackspots_nh_additional_2014.csv")
    S["corridors"] = pd.read_csv(P / "blackspots/nh_black_corridors_by_state_2026.csv")
    tm = P / "tn_monthly_2025"
    S["h1"] = pd.read_csv(tm / "district_H1_2023_2024_2025.csv"); S["hot"] = pd.read_csv(tm / "district_hotspots_rsf_2023.csv"); S["helmet"] = pd.read_csv(tm / "district_helmet_nonwearing_deaths_jan_jun_2025.csv")
    for k, f in [("yearly", "state_table8_yearly_2012_2024.csv"), ("road_type", "state_table15_by_road_type_upto_june_2024_2025.csv"), ("cause", "state_table16_by_cause_jan_jun_2025.csv"),
                 ("licence", "state_table17_licence_suspensions_by_violation.csv"), ("two_wheeler", "state_table13_two_wheeler_helmet_deaths_by_month.csv"), ("veh_h1", "state_table12_by_vehicle_type_upto_june_2024_2025.csv")]:
        S[k] = pd.read_csv(tm / f)
    hv = P / "heavy_vehicles"
    S["veh"] = pd.read_csv(hv / "tn_accidents_deaths_by_vehicle_type_2022_2023.csv"); S["hv_ind"] = pd.read_csv(hv / "tn_heavy_vehicle_indicators.csv"); S["matrix"] = pd.read_csv(hv / "deaths_by_victim_group_and_impacting_vehicle.csv")
    S["infra"] = pd.read_csv(P / "infrastructure/district_infrastructure_indicators.csv")
    S["sources"] = json.load(open(REF / "sources.json"))
    vr = P / "osm/osm_validation_report.json"; S["osm_validation"] = json.load(open(vr)) if vr.exists() else None
    S["map"] = build_map(S)
    return S

def build_map(S):
    """District polygons, simplified for the browser, joined to engine results. Built once at start-up."""
    import geopandas as gpd
    g = gpd.read_file(ROOT / "data/geospatial/tn_districts.geojson")[["district", "dtcode", "geometry"]]
    g["unit"] = g.district.map(UNIT)
    g = g.dissolve(by="unit", as_index=False)                                 # Nagapattinam + Mayiladuthurai polygons are one unit already
    g["geometry"] = g.geometry.simplify(0.002, preserve_topology=True)
    pr = S["priority"].set_index("district")
    cols = ["priority_rank", "priority_score", "priority_band", "confidence_level", "mean_annual_deaths", "rate_per_100", "trend_recent_pct", "severity_vs_state", "hotspots_total", "access_gap_pct"]
    feats = []
    for _, r in g.iterrows():
        props = {"district": r.unit, "district_id": slug(r.unit)}
        if r.unit in pr.index: props.update(clean({c: pr.loc[r.unit, c] for c in cols}))
        feats.append({"type": "Feature", "properties": props, "geometry": json.loads(gpd.GeoSeries([r.geometry]).to_json())["features"][0]["geometry"]})
    return {"type": "FeatureCollection", "features": feats}

def district_row(r):
    f = lambda c, t=float: None if pd.isna(r.get(c)) else t(r[c])
    return dict(district_id=r.district_id, district=r.district, priority_rank=int(r.priority_rank), priority_score=float(r.priority_score), priority_band=r.priority_band,
                rank_min=int(r.rank_min), rank_max=int(r.rank_max), confidence_level=r.confidence_level, mean_annual_deaths=f("mean_annual_deaths"), accidents_2023=f("accidents_2023", int),
                deaths_2023=f("deaths_2023", int), rate_per_100=f("rate_per_100"), severity_vs_state=r.get("severity_vs_state"), trend_recent_pct=f("trend_recent_pct"),
                hotspots_total=f("hotspots_total", int), hotspots_funded=f("hotspots_funded", int), helmet_share_pct=f("helmet_share_pct"), access_gap_pct=f("access_gap_pct"))

def find_district(key):
    pr = store()["priority"]; k = slug(key)
    m = pr[pr.district_id == k]
    return m.iloc[0] if len(m) else None
